/**
 * The Level 1 plan drawing as one SVG string (built once, then animated by
 * PlanView through data attributes). Units are metres in floor-local plan
 * coordinates (lib/plan.ts): x east, y = z south. Colours and line weights
 * live in globals.css (.plan-svg).
 */
import { phases, planView } from "@/lib/content";
import { BUILDING } from "@/lib/building";
import { DUCTS, ELECTRICAL, SPRINKLER, type Level1 } from "@/lib/mep";
import {
  DB,
  DOOR_WIDTH,
  DOORS,
  OPEN_OFFICE_LABEL,
  PLAN_GRID,
  PLAN_TAGS,
  PLAN_RAILS,
  planCircuits,
  planTagAnchors,
  ROOMS,
  SHEET,
  SOCKETS,
  SWITCHES,
} from "@/lib/plan";

/** CSS pixels per metre of the SVG element before its 3D transform (sets raster detail). */
export const PLAN_PX = 40;
export const SHEET_W = SHEET.x1 - SHEET.x0;
export const SHEET_H = SHEET.z1 - SHEET.z0;

const HW = BUILDING.width / 2;
const HD = BUILDING.depth / 2;
const NORTH_WALL = -5.4;

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const line = (x1: number, y1: number, x2: number, y2: number, cls: string) =>
  `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"/>`;
const rect = (x: number, y: number, w: number, h: number, cls: string, extra = "") =>
  `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${extra}/>`;
const text = (x: number, y: number, body: string, cls: string, extra = "") =>
  `<text class="${cls}" x="${n(x)}" y="${n(y)}"${extra}>${body}</text>`;
/** A path that draws itself: dash offset 1 → 0 (PlanView sets it). */
const drawn = (d: string, cls: string, data: string, extra = "") =>
  `<path class="${cls}" d="${d}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" ${data}${extra}/>`;

const phaseHex = (p: string) => phases.find((ph) => ph.id === p)?.hex ?? "#fff";

function defs(): string {
  return `<defs>
<pattern id="pl-minor" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" class="pl-minor"/></pattern>
<pattern id="pl-tiles" x="${-HW}" y="${-HD}" width="0.6" height="0.6" patternUnits="userSpaceOnUse"><path d="M0.6 0H0V0.6" class="pl-tile"/></pattern>
<radialGradient id="pl-glow"><stop offset="0" stop-color="#FFD9A0" stop-opacity="0.85"/><stop offset="0.35" stop-color="#FFB547" stop-opacity="0.35"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>
</defs>`;
}

function architecture(): string {
  const out: string[] = [];
  const { x0, x1, z0, z1 } = SHEET;
  out.push(rect(x0, z0, SHEET_W, SHEET_H, "pl-sheet"));
  out.push(rect(x0, z0, SHEET_W, SHEET_H, "pl-minor-fill"));
  out.push(rect(x0 + 0.35, z0 + 0.35, SHEET_W - 0.7, SHEET_H - 0.7, "pl-frame"));
  // Ceiling grid (600 × 600 tiles) inside the building.
  out.push(rect(-HW + 0.15, -HD + 0.15, BUILDING.width - 0.3, BUILDING.depth - 0.3, "pl-tiles"));

  // Structural grid with bubbles: numbers across the top, letters down the left.
  PLAN_GRID.xs.forEach((x, i) => {
    out.push(line(x, -HD - 2.35, x, HD + 0.9, "pl-axis"));
    out.push(`<circle class="pl-bubble" cx="${n(x)}" cy="${n(-HD - 2.75)}" r="0.4"/>`);
    out.push(text(x, -HD - 2.62, PLAN_GRID.numbers[i], "pl-bubble-t"));
  });
  PLAN_GRID.zs.forEach((z, i) => {
    out.push(line(-HW - 1.15, z, HW + 0.9, z, "pl-axis"));
    out.push(`<circle class="pl-bubble" cx="${n(-HW - 1.6)}" cy="${n(z)}" r="0.4"/>`);
    out.push(text(-HW - 1.6, z + 0.13, PLAN_GRID.letters[i], "pl-bubble-t"));
  });

  // Curtain wall: double line with mullion ticks every 2 m (the logo grid).
  out.push(rect(-HW, -HD, BUILDING.width, BUILDING.depth, "pl-cw"));
  out.push(rect(-HW + 0.18, -HD + 0.18, BUILDING.width - 0.36, BUILDING.depth - 0.36, "pl-cw"));
  for (let x = -HW; x <= HW + 0.001; x += BUILDING.mullionSpacing) {
    out.push(line(x, -HD - 0.06, x, -HD + 0.24, "pl-mull"), line(x, HD - 0.24, x, HD + 0.06, "pl-mull"));
  }
  for (let z = -HD + 2; z <= HD - 1.999; z += BUILDING.mullionSpacing) {
    out.push(line(-HW - 0.06, z, -HW + 0.24, z, "pl-mull"), line(HW - 0.24, z, HW + 0.06, z, "pl-mull"));
  }

  // North partition with door openings, room dividers.
  const openings = DOORS.map((d) => (d.dir === 1 ? [d.x, d.x + DOOR_WIDTH] : [d.x - DOOR_WIDTH, d.x])).sort(
    (a, b) => a[0] - b[0],
  );
  let from = -HW + 0.18;
  for (const [a, b] of openings) {
    out.push(line(from, NORTH_WALL, a, NORTH_WALL, "pl-wall"));
    from = b;
  }
  out.push(line(from, NORTH_WALL, HW - 0.18, NORTH_WALL, "pl-wall"));
  for (const x of [-9.6, -8.2, -2.6, 4]) out.push(line(x, -HD + 0.18, x, NORTH_WALL, "pl-wall"));
  out.push(line(-9.6, -6.5, -8.2, -6.5, "pl-wall"));

  // Door leaves and swings (into the rooms).
  for (const { x, dir } of DOORS) {
    const tip = x + dir * DOOR_WIDTH;
    out.push(line(x, NORTH_WALL, x, NORTH_WALL - DOOR_WIDTH, "pl-door"));
    out.push(
      `<path class="pl-swing" d="M${n(x)} ${n(NORTH_WALL - DOOR_WIDTH)} A${DOOR_WIDTH} ${DOOR_WIDTH} 0 0 ${dir === 1 ? 1 : 0} ${n(tip)} ${n(NORTH_WALL)}"/>`,
    );
  }

  // Stair (two flights), lift, pantry counter.
  out.push(line(-10.8, -7.5, -10.8, -5.9, "pl-fine"));
  for (let z = -7.5; z <= -5.89; z += 0.28) {
    out.push(line(-11.8, z, -10.85, z, "pl-fine"), line(-10.75, z, -9.8, z, "pl-fine"));
  }
  out.push(rect(-9.45, -7.85, 1.1, 1.2, "pl-fine-box"));
  out.push(line(-9.45, -7.85, -8.35, -6.65, "pl-fine"), line(-8.35, -7.85, -9.45, -6.65, "pl-fine"));
  out.push(rect(4.3, -7.82, 7.5, 0.6, "pl-fine-box"));

  // Columns.
  for (const x of PLAN_GRID.xs) for (const z of PLAN_GRID.zs) out.push(rect(x - 0.25, z - 0.25, 0.5, 0.5, "pl-col"));

  // Room names.
  for (const r of ROOMS) {
    const small = r.key === "lift" || r.key === "elec";
    const cy = r.key === "pantry" ? -6.6 : (r.z0 + r.z1) / 2;
    out.push(
      text(r.lx ?? (r.x0 + r.x1) / 2, cy + (small ? 0.1 : 0.13), planView.rooms[r.key], small ? "pl-room pl-room-s" : "pl-room"),
    );
  }
  out.push(text(OPEN_OFFICE_LABEL.x, OPEN_OFFICE_LABEL.z, planView.rooms.office, "pl-room"));

  // North arrow and sheet note.
  out.push(
    `<g class="pl-north" transform="translate(${n(x1 - 1.3)} ${n(z0 + 1.35)})"><circle r="0.5"/><path d="M0 -0.42L0.2 0.25L0 0.12L-0.2 0.25Z"/><text y="-0.6">N</text></g>`,
  );
  out.push(text(x1 - 0.7, z1 - 0.65, planView.sheetNote, "pl-note"));
  out.push(`<g data-layer="title-electrical">${text(x0 + 0.8, z0 + 1.05, planView.titles.electrical, "pl-title")}</g>`);
  out.push(`<g data-layer="title-annotation">${text(x0 + 0.8, z0 + 1.05, planView.titles.annotation, "pl-title")}</g>`);
  return out.join("");
}

function ducts(): string {
  const { main, branches, diffuser } = DUCTS;
  const out = [rect(main.x0, main.z - main.width / 2, main.x1 - main.x0, main.width, "pl-duct")];
  for (const x of branches.xs) {
    out.push(rect(x - branches.width / 2, branches.z1, branches.width, branches.z0 - branches.z1, "pl-duct"));
    const s = diffuser.size / 2;
    out.push(rect(x - s, diffuser.z - s, diffuser.size, diffuser.size, "pl-diff"));
    out.push(line(x - s, diffuser.z - s, x + s, diffuser.z + s, "pl-diff-x"));
    out.push(line(x + s, diffuser.z - s, x - s, diffuser.z + s, "pl-diff-x"));
  }
  out.push(line(main.x0, main.z, main.x1, main.z, "pl-duct-cl"));
  return out.join("");
}

function sprinkler(L: Level1): string {
  const { main } = SPRINKLER;
  const { branchXs, z0, z1, heads } = L.sprinkler;
  const out = [line(main.x0, main.z, main.x1, main.z, "pl-sp-main")];
  for (const x of branchXs) out.push(line(x, z0, x, z1, "pl-sp-branch"));
  for (const h of heads) out.push(`<circle class="pl-head" cx="${n(h.x)}" cy="${n(h.z)}" r="0.17"/>`);
  return out.join("");
}

function fixtures(L: Level1): string {
  const { fixture } = ELECTRICAL;
  const w = fixture.width;
  const d = fixture.depth;
  return L.fixtures
    .map(
      (f, i) =>
        `<g data-fixture="${i}" data-x="${f.x}" data-z="${f.z}" transform="translate(${n(f.x)} ${n(f.z)}) scale(0.001)">${rect(-w / 2, -d / 2, w, d, "pl-fix")}${rect(-w / 2 + 0.07, -d / 2 + 0.07, w - 0.14, d - 0.14, "pl-lens", ' data-lens="" opacity="0"')}${line(-w / 2, -d / 2, w / 2, d / 2, "pl-fix-x")}</g>`,
    )
    .join("");
}

function tray(): string {
  const { tray: t } = ELECTRICAL;
  const a = t.z - t.width / 2;
  const b = t.z + t.width / 2;
  return (
    drawn(`M${t.x0} ${n(a)}H${t.x1}`, "pl-tray", 'data-tray=""') +
    drawn(`M${t.x0} ${n(b)}H${t.x1}`, "pl-tray", 'data-tray=""') +
    drawn(`M${t.x0} ${n(t.z)}H${t.x1}`, "pl-tray-cl", 'data-tray=""')
  );
}

function arrowHead(x: number, z: number, dx: number, dz: number): string {
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  const s = 0.34;
  const bx = x - ux * s;
  const bz = z - uz * s;
  const px = -uz * s * 0.45;
  const pz = ux * s * 0.45;
  return `M${n(x)} ${n(z)}L${n(bx + px)} ${n(bz + pz)}L${n(bx - px)} ${n(bz - pz)}Z`;
}

/** Hot, neutral and earth ticks across a wire arc at its midpoint. */
function ticks([mx, mz]: readonly [number, number], alongX: boolean): string {
  // Drawn for a run along z; a run along x gets them turned a quarter.
  const t = (x1: number, z1: number, x2: number, z2: number) =>
    alongX ? line(mx + z1, mz + x1, mx + z2, mz + x2, "pl-tick") : line(mx + x1, mz + z1, mx + x2, mz + z2, "pl-tick");
  return t(-0.17, -0.13, 0.17, -0.13) + t(-0.17, 0, 0.17, 0) + t(-0.1, 0.13, 0.1, 0.13);
}

function wiring(L: Level1): string {
  const glows = L.fixtures
    .map((f, i) => `<circle data-glow="${i}" cx="${n(f.x)}" cy="${n(f.z)}" r="1.5" fill="url(#pl-glow)" opacity="0"/>`)
    .join("");
  const wires = planCircuits(L).map((c, ci) => {
    const color = phaseHex(c.phase);
    const stroke = ` stroke="${color}"`;
    const [ax, az] = c.arrowAt;
    const marks = c.arcs
      .map((a, k) => `<g data-ticks="${ci}-${k}" opacity="0"${stroke}>${ticks(a.mid, a.alongX)}</g>`)
      .join("");
    const last = c.arcs[c.arcs.length - 1];
    const [px, pz] = last ? [last.mid[0] + 0.62 * last.out[0], last.mid[1] + 0.62 * last.out[1]] : [ax + 0.6, az];
    return (
      drawn(c.homeRun, "pl-wire", `data-wire="${ci}-0"`, stroke) +
      `<path data-arrow="${ci}" class="pl-arrow" d="${arrowHead(ax, az, 0.75, 0.2)}" fill="${color}" opacity="0"/>` +
      c.arcs.map((a, k) => drawn(a.d, "pl-wire", `data-wire="${ci}-${k + 1}"`, stroke)).join("") +
      marks +
      `<g data-phase="${ci}" opacity="0"><circle cx="${n(px)}" cy="${n(pz)}" r="0.3" fill="${color}"/>${text(px, pz + 0.12, c.phase, "pl-phase-t")}</g>` +
      `<circle data-pen="${ci}" class="pl-pen" r="0.13" opacity="0"/>`
    );
  }).join("");
  return `<g data-layer="glow">${glows}</g><g data-layer="wiring">${wires}</g>`;
}

function devices(): string {
  const out = [
    rect(DB.x - DB.w / 2, DB.z - DB.d / 2, DB.w, DB.d, "pl-db"),
    text(DB.x, DB.z + 0.62, planView.panel, "pl-db-t"),
  ];
  for (const [x, z] of SWITCHES) {
    out.push(`<circle class="pl-dev" cx="${n(x)}" cy="${n(z)}" r="0.2"/>${text(x, z + 0.1, "S", "pl-dev-t")}`);
  }
  for (const [x, z] of SOCKETS) {
    out.push(
      `<g class="pl-dev" transform="translate(${n(x)} ${n(z)})"><circle r="0.2"/><path d="M-0.2 -0.07H0.2M-0.2 0.07H0.2"/></g>`,
    );
  }
  return out.join("");
}

function legend(): string {
  const y = HD + 2.55;
  const L = planView.legend;
  let x = -HW;
  const out: string[] = [rect(-HW - 0.3, y - 0.75, BUILDING.width + 0.6, 1.5, "pl-legend-box")];
  const item = (symbol: string, label: string) => {
    out.push(`<g transform="translate(${n(x + 0.35)} ${n(y)})">${symbol}</g>`);
    out.push(text(x + 0.95, y + 0.12, label, "pl-legend-t"));
    x += 0.95 + label.length * 0.2 + 0.9;
  };
  item(`${rect(-0.17, -0.34, 0.34, 0.68, "pl-fix")}${rect(-0.12, -0.29, 0.24, 0.58, "pl-lens")}`, L.fixture);
  item(`<circle class="pl-dev" r="0.2"/>${text(0, 0.1, "S", "pl-dev-t")}`, L.switch);
  item(`<g class="pl-dev"><circle r="0.2"/><path d="M-0.2 -0.07H0.2M-0.2 0.07H0.2"/></g>`, L.socket);
  item(
    `<path class="pl-wire" stroke="#E5484D" d="M-0.4 0.15Q-0.1 0.15 0.1 -0.05"/><path d="${arrowHead(0.3, -0.18, 0.6, -0.4)}" fill="#E5484D"/>`,
    L.homeRun,
  );
  item(
    phases.map((p, i) => `<circle cx="${n(-0.3 + i * 0.32)}" cy="0" r="0.13" fill="${p.hex}"/>`).join(""),
    L.phases,
  );
  return out.join("");
}

function tags(L: Level1): string {
  const anchors = planTagAnchors(L);
  const leaders = PLAN_TAGS.map(({ rail, slot }, i) => {
    const [ax, az] = anchors[i];
    const rz = PLAN_RAILS[rail];
    const end = rz + (rail === "north" ? 0.15 : -0.15);
    return drawn(`M${n(ax)} ${n(az)}L${n(slot)} ${n(end)}`, "pl-leader", `data-leader="${i}"`);
  }).join("");
  const dots = anchors.map(
    ([ax, az], i) =>
      `<circle data-tagdot="${i}" data-x="${n(ax)}" data-z="${n(az)}" class="pl-tagdot" r="0.15" transform="translate(${n(ax)} ${n(az)}) scale(0.001)"/>`,
  ).join("");
  // The two label rails, drawn faintly so the alignment reads.
  const rails = (["north", "south"] as const)
    .map((r) => line(-HW, PLAN_RAILS[r], HW, PLAN_RAILS[r], "pl-rail"))
    .join("");
  return rails + leaders + dots;
}

/** The whole drawing for one layout. Layers PlanView fades: data-layer="…"; "pick" holds the selection outline. */
export function planSvgMarkup(L: Level1): string {
  const { x0, z0 } = SHEET;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="plan-svg" viewBox="${n(x0)} ${n(z0)} ${n(SHEET_W)} ${n(SHEET_H)}" width="${n(SHEET_W * PLAN_PX)}" height="${n(SHEET_H * PLAN_PX)}" preserveAspectRatio="none">
${defs()}
<g data-layer="base">${architecture()}</g>
<g data-layer="ducts">${ducts()}</g>
<g data-layer="sprinkler">${sprinkler(L)}</g>
<g data-layer="devices">${devices()}</g>
${wiring(L)}
<g data-layer="electrical">${tray()}${fixtures(L)}</g>
<g data-layer="legend">${legend()}</g>
<g data-layer="tags">${tags(L)}</g>
<g data-layer="qc">${text(SHEET.x1 - 2.2, SHEET.z0 + 1.05, planView.before, "pl-qc pl-qc-before", ' data-qc="before" style="opacity:0"')}${text(SHEET.x1 - 2.2, SHEET.z0 + 1.05, planView.qc(PLAN_TAGS.length), "pl-qc", ' data-qc="after" style="opacity:0"')}</g>
<g data-layer="pick"></g>
</svg>`;
}
