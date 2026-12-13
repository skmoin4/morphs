import { phases, publishView } from "@/lib/content";
import { DESIGN_DOORS, DESIGN_WALLS } from "@/lib/design";
import { isoModel, isoProject } from "@/lib/iso";
import { DUCTS, ELECTRICAL, SPRINKLER, type Level1 } from "@/lib/mep";
import { PLAN_RAILS, PLAN_TAGS, planTagAnchors } from "@/lib/plan";
import { WARNINGS } from "@/lib/publish";

/**
 * Markup for the Productivity demo: the six published sheets (A3 landscape,
 * 1414 × 1000 px, each a small drawing of the Level 1 model by discipline)
 * and the Warning Manager card. Animated parts carry data attributes
 * (ProSheets drives them): data-stamp (PDF / DWG badges and file names),
 * data-count / data-clear (the card's total), data-type="i" (count per type),
 * data-bar (resolved share).
 */
export const SHEET_SVG = { w: 1414, h: 1000 } as const;
export const CARD_SVG = { w: 1000, h: 600 } as const;

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const INK = "rgba(232,244,255,0.92)";
const DIM = "rgba(159,179,193,0.9)";
const PAPER = "#F5F8FA";
const AMBER = "#FFB547";
const MINT = "#5FE3B0";
const n = (v: number) => v.toFixed(2);
const text = (x: number, y: number, s: string, size: number, fill: string, extra = "") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="${MONO}" ${extra}>${s}</text>`;

/* ---------- Sheet drawings (metres, floor plan: x east, z south) ---------- */

const line = (x0: number, z0: number, x1: number, z1: number, stroke: string, w: number) =>
  `<path d="M${n(x0)} ${n(z0)}L${n(x1)} ${n(z1)}" stroke="${stroke}" stroke-width="${w}"/>`;
const rect = (x0: number, z0: number, x1: number, z1: number, stroke: string, w: number, fill = "none") =>
  `<rect x="${n(x0)}" y="${n(z0)}" width="${n(x1 - x0)}" height="${n(z1 - z0)}" stroke="${stroke}" stroke-width="${w}" fill="${fill}"/>`;

function architecture(strong: boolean): string {
  const c = strong ? "rgba(232,244,255,0.95)" : "rgba(232,244,255,0.32)";
  const out = [rect(-12, -8, 12, 8, c, strong ? 0.22 : 0.14)];
  for (const w of DESIGN_WALLS) {
    out.push(w.axis === "x" ? line(w.a, w.at, w.b, w.at, c, 0.14) : line(w.at, w.a, w.at, w.b, c, 0.14));
  }
  if (strong) {
    for (const d of DESIGN_DOORS) {
      out.push(
        `<path d="M${n(d.hinge)} -5.4L${n(d.hinge)} -6.3A0.9 0.9 0 0 ${d.dir === 1 ? 1 : 0} ${n(d.hinge + d.dir * 0.9)} -5.4" stroke="${AMBER}" stroke-width="0.08"/>`,
      );
    }
    for (const x of [-12, -6, 0, 6, 12]) out.push(line(x, -9.6, x, 9, "rgba(255,96,96,0.7)", 0.06));
  }
  return out.join("");
}

function sprinkler(L: Level1): string {
  const red = "#FF4D4D";
  const { main } = SPRINKLER;
  const { branchXs, z0, z1, heads } = L.sprinkler;
  const out = [line(main.x0, main.z, main.x1, main.z, red, 0.22)];
  for (const x of branchXs) out.push(line(x, z0, x, z1, red, 0.12));
  for (const h of heads) out.push(`<circle cx="${h.x}" cy="${h.z}" r="0.28" stroke="${red}" stroke-width="0.1"/>`);
  return out.join("");
}

function ducts(): string {
  const blue = "#1BA3E0";
  const { main, branches, diffuser } = DUCTS;
  const out = [rect(main.x0, main.z - main.width / 2, main.x1, main.z + main.width / 2, blue, 0.12, "rgba(27,163,224,0.25)")];
  for (const x of branches.xs) {
    out.push(rect(x - branches.width / 2, branches.z1, x + branches.width / 2, branches.z0, blue, 0.1, "rgba(27,163,224,0.2)"));
    out.push(rect(x - diffuser.size / 2, diffuser.z - diffuser.size / 2, x + diffuser.size / 2, diffuser.z + diffuser.size / 2, blue, 0.1));
  }
  return out.join("");
}

function hangers(L: Level1): string {
  const steel = "#9FB3C1";
  return L.hangers
    .filter((h) => h.kind === "duct")
    .map(({ x }) => line(x, DUCTS.main.z - 0.85, x, DUCTS.main.z + 0.85, steel, 0.16))
    .join("");
}

function electrical(L: Level1): string {
  const amber = AMBER;
  const { tray, fixture } = ELECTRICAL;
  const out = [rect(tray.x0, tray.z - tray.width / 2, tray.x1, tray.z + tray.width / 2, amber, 0.1, "rgba(255,181,71,0.2)")];
  const phase = Object.fromEntries(phases.map((p) => [p.id, p.hex])) as Record<string, string>;
  // Wiring beside the fixtures: home run from the tray, then fixture to fixture.
  for (const c of L.circuits) {
    const f = (i: number) => L.fixtures[i];
    const root = f(c.fixtures[0]);
    out.push(line(root.x + 0.6, tray.z, root.x + 0.6, root.z, phase[c.phase], 0.09));
    for (const e of c.edges) out.push(line(f(e.from).x + 0.6, f(e.from).z, f(e.to).x + 0.6, f(e.to).z, phase[c.phase], 0.09));
  }
  for (const { x, z } of L.fixtures) {
    out.push(rect(x - fixture.width / 2, z - fixture.depth / 2, x + fixture.width / 2, z + fixture.depth / 2, amber, 0.1, "rgba(255,181,71,0.35)"));
  }
  return out.join("");
}

function tags(L: Level1): string {
  const cyan = "#6FE3FF";
  const anchors = planTagAnchors(L);
  return PLAN_TAGS.map((t, i) => {
    const z = PLAN_RAILS[t.rail];
    const dz = t.rail === "north" ? 0.4 : -0.4;
    return (
      line(anchors[i][0], anchors[i][1], t.slot, z + dz, cyan, 0.06) +
      rect(t.slot - 1.6, z - 0.4, t.slot + 1.6, z + 0.4, cyan, 0.08, "rgba(111,227,255,0.18)")
    );
  }).join("");
}

function isometric(L: Level1): string {
  // Iso units are metres too; centred and scaled into the plan box.
  const ISO_SEGMENTS = isoModel(L).segments;
  const pts = ISO_SEGMENTS.flatMap((s) => [isoProject(s.from), isoProject(s.to)]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const k = Math.min(22 / (Math.max(...xs) - Math.min(...xs)), 16 / (Math.max(...ys) - Math.min(...ys)));
  const cx = -((Math.max(...xs) + Math.min(...xs)) / 2) * k;
  const cy = -((Math.max(...ys) + Math.min(...ys)) / 2) * k;
  const w = { main: 0.24, branch: 0.16, drop: 0.11 } as const;
  return ISO_SEGMENTS.map((s) => {
    const [x0, y0] = isoProject(s.from);
    const [x1, y1] = isoProject(s.to);
    return line(cx + x0 * k, cy + y0 * k, cx + x1 * k, cy + y1 * k, MINT, w[s.kind]);
  }).join("");
}

/** Drawing per sheet, in publishView.sheets order. */
const DRAWINGS: ((L: Level1) => string)[] = [
  () => architecture(true),
  (L: Level1) => architecture(false) + sprinkler(L),
  (L: Level1) => architecture(false) + ducts() + hangers(L),
  (L: Level1) => architecture(false) + electrical(L),
  (L: Level1) => architecture(false) + ducts() + sprinkler(L) + tags(L),
  (L: Level1) => isometric(L),
];

/* Drawing box: model metres x -13..13, z -10.5..10.5 → sheet px. */
const BOX = { x0: 40, x1: 1374, y0: 40, y1: 800 };
const K = Math.min((BOX.x1 - BOX.x0) / 26, (BOX.y1 - BOX.y0) / 21);

export function sheetMarkup(i: number, L: Level1): string {
  const { w, h } = SHEET_SVG;
  const sheet = publishView.sheets[i];
  const files = publishView.formats.map((f) => `${sheet.number}.${f.toLowerCase()}`).join("  ·  ");
  return [
    `<svg class="plan-svg" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">`,
    `<rect x="0" y="0" width="${w}" height="${h}" rx="16" fill="rgba(16,34,46,0.97)" stroke="rgba(245,248,250,0.8)" stroke-width="10"/>`,
    `<rect x="26" y="26" width="${w - 52}" height="${h - 52}" stroke="rgba(232,244,255,0.28)" stroke-width="4"/>`,
    `<g transform="translate(${(BOX.x0 + BOX.x1) / 2} ${(BOX.y0 + BOX.y1) / 2}) scale(${K.toFixed(3)})" stroke-linecap="round">${DRAWINGS[i](L)}</g>`,
    `<path d="M22 820H${w - 22}" stroke="rgba(232,244,255,0.3)" stroke-width="2"/>`,
    text(60, 920, sheet.number, 92, INK, 'font-weight="700"'),
    text(470, 886, sheet.name, 46, INK),
    text(470, 944, `${publishView.level} · ${publishView.project}`, 32, DIM),
    // Stamped on export: format badges (top right) and file names.
    `<g data-stamp opacity="0">`,
    ...publishView.formats.map(
      (f, k) =>
        `<g transform="translate(${w - 60 - (publishView.formats.length - k) * 190} 56)"><rect width="170" height="84" rx="42" fill="${PAPER}"/>${text(85, 58, f, 46, "rgb(5,14,21)", 'text-anchor="middle" font-weight="700"')}</g>`,
    ),
    text(w - 60, 980 - 12, files, 30, PAPER, 'text-anchor="end"'),
    `</g>`,
    `</svg>`,
  ].join("");
}

/** Warning Manager card: total, count per warning type, resolved bar. */
export function cardMarkup(): string {
  const { w, h } = CARD_SVG;
  const types = publishView.warningTypes;
  const counts = types.map((_, t) => WARNINGS.filter((x) => x.type === t).length);
  return [
    `<svg class="plan-svg" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">`,
    `<rect x="0" y="0" width="${w}" height="${h}" rx="28" fill="rgba(5,14,21,0.92)" stroke="rgba(255,181,71,0.6)" stroke-width="4" data-frame/>`,
    `<path d="M56 88l26 -46l26 46z" fill="${AMBER}"/>`,
    text(82, 82, "!", 34, "rgb(5,14,21)", 'text-anchor="middle" font-weight="700"'),
    text(130, 82, publishView.warnings.toUpperCase(), 34, DIM, 'letter-spacing="5"'),
    text(56, 200, publishView.warningCount(WARNINGS.length), 96, AMBER, 'font-weight="700" data-count'),
    ...types.map((t, k) => {
      const y = 290 + k * 62;
      return [
        text(56, y, t, 38, INK),
        text(w - 56, y, String(counts[k]), 38, AMBER, `text-anchor="end" font-weight="700" data-type="${k}"`),
      ].join("");
    }),
    `<rect x="56" y="${h - 64}" width="${w - 112}" height="14" rx="7" fill="rgba(232,244,255,0.12)"/>`,
    `<rect data-bar x="56" y="${h - 64}" width="0" height="14" rx="7" fill="${MINT}"/>`,
    `</svg>`,
  ].join("");
}
