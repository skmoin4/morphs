import { isoView } from "@/lib/content";
import { isoModel, isoProject, type IsoModel, type P3 } from "@/lib/iso";
import { SPRINKLER, type Level1 } from "@/lib/mep";

/**
 * The isometric sheet Export ISO produces, as SVG markup (1414 × 1000 px,
 * A3 landscape): the pipe run in isometric projection, fittings, dimensions,
 * part balloons, the bill of materials and the title block. Animated parts
 * carry data attributes (IsoExport drives them):
 *   data-seg="i"   pipe segment i (pathLength 1, drawn with stroke-dashoffset)
 *   data-step="n"  fittings of trace step n
 *   data-dims      dimensions and balloons
 *   data-bom="i"   BOM row i
 *   data-stamp     the "Exported" stamp
 */
export const ISO_SVG = { w: 1414, h: 1000 } as const;
/** Where the "Exported" stamp lands: the empty space under the BOM, clear of the title block. */
export const ISO_STAMP_AT = "translate(1190 620) rotate(-8)";

const MINT = "#5FE3B0";
const INK = "rgba(232,244,255,0.92)";
const DIM = "rgba(159,179,193,0.9)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const n = (v: number) => v.toFixed(1);

/* Drawing area, left of the BOM / title column. */
const AREA = { x0: 70, x1: 930, y0: 90, y1: 900 };

function fit(model: IsoModel) {
  const pts = model.segments.flatMap((s) => [isoProject(s.from), isoProject(s.to)]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Room for the dimensions around the run.
  const k = 0.78 * Math.min((AREA.x1 - AREA.x0) / (maxX - minX), (AREA.y1 - AREA.y0) / (maxY - minY));
  const cx = (AREA.x0 + AREA.x1) / 2 - ((minX + maxX) / 2) * k;
  const cy = (AREA.y0 + AREA.y1) / 2 - ((minY + maxY) / 2) * k + 10;
  return (p: P3): [number, number] => {
    const [u, v] = isoProject(p);
    return [cx + u * k, cy + v * k];
  };
}
/** Model → sheet pixels for the run being drawn (set per drawing in isoSvgMarkup). */
let at: (p: P3) => [number, number] = () => [0, 0];

const WIDTH = { main: 5, branch: 3.4, drop: 2.4 } as const;

function text(x: number, y: number, s: string, size: number, fill: string, extra = "") {
  return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" font-family="${MONO}" ${extra}>${s}</text>`;
}

/** Aligned dimension between two model points, pushed out by `off` (model metres). */
function dimension(a: P3, b: P3, off: P3, label: string) {
  const a2: P3 = [a[0] + off[0], a[1] + off[1], a[2] + off[2]];
  const b2: P3 = [b[0] + off[0], b[1] + off[1], b[2] + off[2]];
  const [ax, ay] = at(a);
  const [bx, by] = at(b);
  const [cx, cy] = at(a2);
  const [dx, dy] = at(b2);
  let angle = (Math.atan2(dy - cy, dx - cx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  const mx = (cx + dx) / 2;
  const my = (cy + dy) / 2;
  const tick = (x: number, y: number) =>
    `<path d="M${n(x - 6)} ${n(y + 6)}L${n(x + 6)} ${n(y - 6)}" stroke="${DIM}" stroke-width="2"/>`;
  return [
    `<path d="M${n(ax)} ${n(ay)}L${n(cx)} ${n(cy)}M${n(bx)} ${n(by)}L${n(dx)} ${n(dy)}" stroke="${DIM}" stroke-width="1" stroke-dasharray="4 4"/>`,
    `<path d="M${n(cx)} ${n(cy)}L${n(dx)} ${n(dy)}" stroke="${DIM}" stroke-width="1.4"/>`,
    tick(cx, cy),
    tick(dx, dy),
    `<g transform="translate(${n(mx)} ${n(my)}) rotate(${n(angle)})">${text(0, -10, label, 24, INK, 'text-anchor="middle"')}</g>`,
  ].join("");
}

/** Part balloon with a leader to a model point. */
function balloon(p: P3, dx: number, dy: number, label: string) {
  const [x, y] = at(p);
  return [
    `<path d="M${n(x)} ${n(y)}L${n(x + dx)} ${n(y + dy)}" stroke="${MINT}" stroke-width="1.4"/>`,
    `<circle cx="${n(x + dx)}" cy="${n(y + dy)}" r="17" fill="rgb(5,14,21)" stroke="${MINT}" stroke-width="2"/>`,
    text(x + dx, y + dy + 8, label, 22, MINT, 'text-anchor="middle" font-weight="700"'),
  ].join("");
}

/** The sheet for one layout (the sprinkler rules move the branches and heads). */
export function isoSvgMarkup(L: Level1): string {
  const model = isoModel(L);
  const { segments: ISO_SEGMENTS, tees: ISO_TEES, caps: ISO_CAPS, heads: ISO_HEADS, bom: ISO_BOM } = model;
  at = fit(model);
  const { w, h } = ISO_SVG;
  const out: string[] = [];
  out.push(
    `<svg class="plan-svg" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">`,
  );
  // Sheet and frame.
  out.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="18" fill="rgba(5,14,21,0.94)" stroke="rgba(95,227,176,0.55)" stroke-width="3"/>`);
  out.push(`<rect x="26" y="26" width="${w - 52}" height="${h - 52}" stroke="rgba(232,244,255,0.22)" stroke-width="1.5"/>`);
  out.push(`<path d="M960 26V${h - 26}" stroke="rgba(232,244,255,0.22)" stroke-width="1.5"/>`);

  // Iso compass (top left): N along -z, E along +x.
  const north = isoProject([0, 0, -1]);
  const east = isoProject([1, 0, 0]);
  const c0 = [110, 120];
  out.push(
    `<g stroke="${DIM}" stroke-width="2"><path d="M${c0[0]} ${c0[1]}l${n(north[0] * 44)} ${n(north[1] * 44)}"/><path d="M${c0[0]} ${c0[1]}l${n(east[0] * 44)} ${n(east[1] * 44)}"/></g>`,
    text(c0[0] + north[0] * 56, c0[1] + north[1] * 56, "N", 22, INK, 'text-anchor="middle"'),
    text(c0[0] + east[0] * 60, c0[1] + east[1] * 60 + 8, "E", 22, DIM, 'text-anchor="middle"'),
  );

  // Pipes, in trace order.
  ISO_SEGMENTS.forEach((s, i) => {
    const [x0, y0] = at(s.from);
    const [x1, y1] = at(s.to);
    out.push(
      `<path data-seg="${i}" d="M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" stroke="${MINT}" stroke-width="${WIDTH[s.kind]}" stroke-linecap="round"/>`,
    );
  });

  // Fittings: reducing tees (with the branch), end caps (with the branch), heads (with their drops).
  ISO_TEES.forEach((p, b) => {
    const [x, y] = at(p);
    out.push(`<circle data-step="${1 + 2 * b}" cx="${n(x)}" cy="${n(y)}" r="8" fill="${MINT}" opacity="0"/>`);
  });
  const cap = isoProject([1, 0, 0]);
  ISO_CAPS.forEach((p, i) => {
    const [x, y] = at(p);
    out.push(
      `<path data-step="${1 + 2 * Math.floor(i / 2)}" d="M${n(x - cap[0] * 9)} ${n(y - cap[1] * 9)}L${n(x + cap[0] * 9)} ${n(y + cap[1] * 9)}" stroke="${MINT}" stroke-width="5" opacity="0"/>`,
    );
  });
  ISO_HEADS.forEach((p, i) => {
    const [x, y] = at(p);
    const step = 2 + 2 * Math.floor(i / model.headsPerBranch);
    out.push(
      `<g data-step="${step}" opacity="0"><path d="M${n(x - 9)} ${n(y)}L${n(x + 9)} ${n(y)}" stroke="${MINT}" stroke-width="3"/><circle cx="${n(x)}" cy="${n(y + 7)}" r="5" stroke="${MINT}" stroke-width="2"/></g>`,
    );
  });

  // Dimensions, labels and part balloons (numbers match the BOM).
  const { main } = SPRINKLER;
  const branches = L.sprinkler;
  const headZs = ISO_HEADS.slice(0, model.headsPerBranch).map((p) => p[2]);
  const Y = main.y;
  const [bx0, bx1] = model.branchXs;
  const flowDir = isoProject([1, 0, 0]);
  const [fx, fy] = at([main.x0 + 1.2, Y, main.z]);
  out.push(
    `<g data-dims opacity="0">`,
    dimension([main.x0, Y, main.z], [main.x1, Y, main.z], [0, 0, 3.2], String(Math.round((main.x1 - main.x0) * 1000))),
    dimension([bx1, Y, branches.z0], [bx1, Y, branches.z1], [2.6, 0, 0], String(Math.round((branches.z1 - branches.z0) * 1000))),
    dimension([bx0, Y, main.z], [bx1, Y, main.z], [0, 0, -2.4], String(Math.round((bx1 - bx0) * 1000))),
    dimension([bx0, SPRINKLER.headY, headZs[0]], [bx0, SPRINKLER.headY, headZs[1]], [-1.8, 0, 0], String(Math.round((headZs[1] - headZs[0]) * 1000))),
    // Flow arrow at the start of the main.
    `<g transform="translate(${n(fx)} ${n(fy - 22)}) rotate(${n((Math.atan2(flowDir[1], flowDir[0]) * 180) / Math.PI)})"><path d="M-30 0H22M10 -9L24 0L10 9" stroke="${MINT}" stroke-width="2.4"/></g>`,
    text(fx - 6, fy - 46, isoView.flow, 20, MINT, 'text-anchor="middle" letter-spacing="3"'),
    balloon([main.x0 + 3.5, Y, main.z], -40, 64, "1"),
    balloon([bx0, Y, branches.z1 - 2], -58, 30, "2"),
    balloon(ISO_TEES[1], 46, -58, "3"),
    balloon(ISO_HEADS[ISO_HEADS.length - 1], 52, 40, "4"),
    balloon(ISO_CAPS[2], 46, -48, "5"),
    `</g>`,
  );

  // Bill of materials (right column, top).
  const bx = 990;
  out.push(text(bx, 82, isoView.bomTitle.toUpperCase(), 22, DIM, 'letter-spacing="3"'));
  const cols = [bx, bx + 44, bx + 226, bx + 318];
  const head = isoView.bomHead;
  out.push(`<path d="M${bx} 104H1388" stroke="rgba(232,244,255,0.35)" stroke-width="1.5"/>`);
  head.forEach((c, i) => out.push(text(cols[i], 136, c, 20, DIM)));
  out.push(`<path d="M${bx} 152H1388" stroke="rgba(232,244,255,0.22)" stroke-width="1"/>`);
  ISO_BOM.forEach((row, i) => {
    const y = 196 + i * 50;
    out.push(
      `<g data-bom="${i}" opacity="0">`,
      `<rect data-bom-flash x="${bx - 8}" y="${y - 34}" width="${1396 - bx}" height="46" rx="6" fill="${MINT}" opacity="0"/>`,
      text(cols[0], y, String(i + 1), 22, MINT, 'font-weight="700"'),
      text(cols[1], y, isoView.bomRows[i], 22, INK),
      text(cols[2], y, row.size, 22, INK),
      text(cols[3], y, row.qty, 22, INK),
      `<path d="M${bx} ${y + 14}H1388" stroke="rgba(232,244,255,0.12)" stroke-width="1"/>`,
      `</g>`,
    );
  });

  // Title block (right column, bottom).
  out.push(`<path d="M960 700H${w - 26}" stroke="rgba(232,244,255,0.22)" stroke-width="1.5"/>`);
  out.push(text(990, 748, isoView.generator.toUpperCase(), 18, MINT, 'letter-spacing="2"'));
  out.push(text(990, 806, isoView.number, 46, INK, 'font-weight="700"'));
  out.push(text(990, 846, isoView.title, 22, INK));
  out.push(text(990, 884, isoView.project, 20, DIM));
  out.push(text(990, 940, isoView.meta.join("   ·   "), 20, DIM));
  // "Exported" stamp.
  out.push(
    `<g data-stamp opacity="0" transform="${ISO_STAMP_AT} scale(0)"><rect x="-108" y="-34" width="216" height="62" rx="8" stroke="${MINT}" stroke-width="4"/>${text(0, 10, isoView.exported.toUpperCase(), 30, MINT, 'text-anchor="middle" font-weight="700" letter-spacing="4"')}</g>`,
  );

  out.push("</svg>");
  return out.join("");
}
