/**
 * Picking and properties for explore mode: every element on Level 1 a
 * visitor can click (ducts, diffusers, sprinkler pipes and heads, hangers,
 * cable tray, light fixtures, wires) with a few boxes to hit-test, and its
 * Revit-style property sheet. Everything is measured from the current layout
 * (lib/mep.ts), so a new design rule changes the values too.
 * Plain numbers, no three.js. Floor-local metres (Level 1 slab top = 0).
 */
import { panelSchedule, planView, properties as P, runDialog } from "./content";
import { derive } from "./level1";
import {
  DUCTS,
  ELECTRICAL,
  fixtureMark,
  HANGER_SHAPE,
  LEVEL,
  SPRINKLER,
  type HangerKind,
  type Level1,
} from "./mep";

/** Axis-aligned box: x0, y0, z0, x1, y1, z1. */
export type Box = readonly [number, number, number, number, number, number];

export type PickKind =
  | "duct-main"
  | "duct-branch"
  | "diffuser"
  | "sp-main"
  | "sp-branch"
  | "head"
  | "hanger"
  | "tray"
  | "fixture"
  | "wire";

/** Which build a kind belongs to: it can only be picked once that system is in the model. */
export type PickSystem = "ducts" | "sprinkler" | "hangers" | "electrical";

export interface PickTarget {
  id: string;
  kind: PickKind;
  index: number;
  system: PickSystem;
  /** Hit boxes (thin parts are padded so they are easy to hit). */
  boxes: readonly Box[];
  /** Drawn in the plan view (hangers are not). */
  plan: boolean;
}

/** Systems built right now; pipe / tray hangers also need their own system. */
/** Every system drawn: the whole layout, for while a system is still being placed. */
export const ALL_VISIBLE: Visible = { sprinkler: true, hangers: true, electrical: true };

export interface Visible {
  sprinkler: boolean;
  hangers: boolean;
  electrical: boolean;
}

const MIN = 0.22;

/** Box from centre-ish extents, every side at least MIN thick. */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  const pad = (a: number, b: number): [number, number] => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    if (hi - lo >= MIN) return [lo, hi];
    const c = (lo + hi) / 2;
    return [c - MIN / 2, c + MIN / 2];
  };
  const [ax, bx] = pad(x0, x1);
  const [ay, by] = pad(y0, y1);
  const [az, bz] = pad(z0, z1);
  return [ax, ay, az, bx, by, bz];
}

const id = (kind: PickKind, index: number) => `${kind}:${index}`;

export function parseId(pick: string): { kind: PickKind; index: number } {
  const [kind, index] = pick.split(":");
  return { kind: kind as PickKind, index: Number(index) };
}

/** Every pickable element of a layout, in a stable order (prev / next walk it by kind). */
export const pickTargets = derive((L: Level1): PickTarget[] => {
  const out: PickTarget[] = [];
  const add = (kind: PickKind, index: number, system: PickSystem, boxes: Box[], plan = true) =>
    out.push({ id: id(kind, index), kind, index, system, boxes, plan });

  const { main: dm, branches: db, diffuser } = DUCTS;
  add("duct-main", 0, "ducts", [
    box(dm.x0, dm.y - dm.height / 2, dm.z - dm.width / 2, dm.x1, dm.y + dm.height / 2, dm.z + dm.width / 2),
  ]);
  db.xs.forEach((x, i) => {
    add("duct-branch", i, "ducts", [
      box(x - db.width / 2, db.y - db.height / 2, db.z1, x + db.width / 2, db.y + db.height / 2, db.z0),
    ]);
    const s = diffuser.size / 2;
    add("diffuser", i, "ducts", [box(x - s, LEVEL.ceilingY, diffuser.z - s, x + s, db.y - db.height / 2, diffuser.z + s)]);
  });

  const { main: sm, branchRadius: br, headY } = SPRINKLER;
  const sp = L.sprinkler;
  add("sp-main", 0, "sprinkler", [box(sm.x0, sm.y - sm.radius, sm.z - sm.radius, sm.x1, sm.y + sm.radius, sm.z + sm.radius)]);
  sp.branchXs.forEach((x, b) => add("sp-branch", b, "sprinkler", [box(x - br, sm.y - br, sp.z0, x + br, sm.y + br, sp.z1)]));
  sp.heads.forEach((h, i) => add("head", i, "sprinkler", [box(h.x - 0.12, headY, h.z - 0.12, h.x + 0.12, sm.y, h.z + 0.12)]));

  L.hangers.forEach((h, i) => {
    const shape = HANGER_SHAPE[h.kind];
    const reach = Math.max(shape.bar ?? 0, 0.2) / 2;
    add("hanger", i, "hangers", [box(h.x - 0.08, LEVEL.slabY - shape.rodLength, shape.z - reach, h.x + 0.08, LEVEL.slabY, shape.z + reach)], false);
  });

  const { tray, fixture, wireY, wireStartZ } = ELECTRICAL;
  add("tray", 0, "electrical", [
    box(tray.x0, tray.y, tray.z - tray.width / 2, tray.x1, tray.y + tray.height, tray.z + tray.width / 2),
  ]);
  L.fixtures.forEach((f, i) =>
    add("fixture", i, "electrical", [
      box(f.x - fixture.width / 2, LEVEL.ceilingY, f.z - fixture.depth / 2, f.x + fixture.width / 2, fixture.y + 0.06, f.z + fixture.depth / 2),
    ]),
  );
  L.circuits.forEach((c, ci) => {
    const f = (i: number) => L.fixtures[i];
    const root = f(c.fixtures[0]);
    const boxes = [
      box(root.x, wireY, wireStartZ, root.x, tray.y, wireStartZ),
      box(root.x, wireY, wireStartZ, root.x, wireY, root.z),
      ...c.edges.map((e) => box(f(e.from).x, wireY, f(e.from).z, f(e.to).x, wireY, f(e.to).z)),
    ];
    add("wire", ci, "electrical", boxes);
  });
  return out;
});

const byId = derive((L: Level1) => new Map(pickTargets(L).map((t) => [t.id, t])));
export const targetById = (L: Level1, pick: string): PickTarget | undefined => byId(L).get(pick);

/** Is the element in the model right now? */
export function isVisible(L: Level1, t: PickTarget, v: Visible): boolean {
  switch (t.system) {
    case "ducts":
      return true;
    case "sprinkler":
      return v.sprinkler;
    case "electrical":
      return v.electrical;
    case "hangers": {
      if (!v.hangers) return false;
      const kind = L.hangers[t.index].kind;
      return kind === "duct" || (kind === "pipe" && v.sprinkler) || (kind === "tray" && v.electrical);
    }
  }
}

/** Ray (floor-local) against a box: entry distance, or null when it misses. */
function hit(o: readonly number[], d: readonly number[], b: Box): number | null {
  let t0 = 0;
  let t1 = Infinity;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < b[a] || o[a] > b[a + 3]) return null;
      continue;
    }
    let near = (b[a] - o[a]) / d[a];
    let far = (b[a + 3] - o[a]) / d[a];
    if (near > far) [near, far] = [far, near];
    t0 = Math.max(t0, near);
    t1 = Math.min(t1, far);
    if (t0 > t1) return null;
  }
  return t0;
}

/** The nearest element the ray hits in the 3D model. */
export function pickRay(L: Level1, origin: readonly number[], dir: readonly number[], v: Visible): string | null {
  let best: { id: string; t: number } | null = null;
  for (const t of pickTargets(L)) {
    if (!isVisible(L, t, v)) continue;
    for (const b of t.boxes) {
      const d = hit(origin, dir, b);
      if (d !== null && (!best || d < best.t)) best = { id: t.id, t: d };
    }
  }
  return best?.id ?? null;
}

/** Plan view: the most specific element drawn under the point (smallest footprint wins). */
export function pickPlan(L: Level1, x: number, z: number, v: Visible): string | null {
  let best: { id: string; area: number } | null = null;
  for (const t of pickTargets(L)) {
    if (!t.plan || !isVisible(L, t, v)) continue;
    for (const b of t.boxes) {
      if (x < b[0] || x > b[3] || z < b[2] || z > b[5]) continue;
      const area = (b[3] - b[0]) * (b[5] - b[2]);
      if (!best || area < best.area) best = { id: t.id, area };
    }
  }
  return best?.id ?? null;
}

/** Elements of the same kind that are in the model, for previous / next. */
export function siblings(L: Level1, pick: string, v: Visible): string[] {
  const { kind } = parseId(pick);
  return pickTargets(L)
    .filter((t) => t.kind === kind && isVisible(L, t, v))
    .map((t) => t.id);
}

/**
 * The first element to inspect for a plugin's system (keyboard path into the
 * palette). While the system is still being placed (a rule just changed) it
 * falls back to the new layout: the element appears as the build reaches it.
 */
export function firstOf(L: Level1, system: PickSystem | "annotation", v: Visible): string | null {
  return firstVisible(L, system, v) ?? firstVisible(L, system, ALL_VISIBLE);
}

function firstVisible(L: Level1, system: PickSystem | "annotation", v: Visible): string | null {
  const prefer: Record<string, PickKind[]> = {
    sprinkler: ["head", "sp-branch", "sp-main"],
    hangers: ["hanger"],
    electrical: ["fixture", "wire", "tray"],
    annotation: ["duct-main", "sp-main", "tray"],
    ducts: ["duct-main"],
  };
  for (const kind of prefer[system] ?? []) {
    const t = pickTargets(L).find((p) => p.kind === kind && isVisible(L, p, v));
    if (t) return t.id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Property sheet                                                      */
/* ------------------------------------------------------------------ */

export interface PropertyRow {
  label: string;
  value: string;
}

export interface PropertySheet {
  name: string;
  category: string;
  family: string;
  type: string;
  groups: { title: string; rows: PropertyRow[] }[];
}

const mm = (m: number) => `${Math.round(m * 1000)} mm`;
const G = P.groups;
const Lb = P.labels;
const V = P.values;
const row = (label: string, value: string): PropertyRow => ({ label, value });
const pad2 = (n: number) => String(n).padStart(2, "0");

function hangerName(kind: HangerKind) {
  return kind === "pipe" ? P.types.clevis : P.types.trapeze;
}

/** Revit-style properties of one element on the current layout. */
export function propertySheet(L: Level1, pick: string): PropertySheet | null {
  const t = targetById(L, pick);
  if (!t) return null;
  const level = row(Lb.level, P.level);
  const { index } = t;

  switch (t.kind) {
    case "duct-main":
    case "duct-branch": {
      const isMain = t.kind === "duct-main";
      const d = isMain ? DUCTS.main : DUCTS.branches;
      const length = isMain ? DUCTS.main.x1 - DUCTS.main.x0 : Math.abs(DUCTS.branches.z0 - DUCTS.branches.z1);
      const ty = isMain ? P.types.ductMain : P.types.ductBranch;
      return {
        name: isMain ? P.names.ductMain : P.names.ductBranch,
        ...ty,
        groups: [
          { title: G.constraints, rows: [level, row(Lb.bottom, mm(d.y - d.height / 2)), row(Lb.middle, mm(d.y))] },
          { title: G.mechanical, rows: [row(Lb.system, V.supplyAir)] },
          {
            title: G.dimensions,
            rows: [row(Lb.size, `${Math.round(d.width * 1000)}×${Math.round(d.height * 1000)}`), row(Lb.length, mm(length))],
          },
        ],
      };
    }
    case "diffuser":
      return {
        name: P.names.diffuser,
        ...P.types.diffuser,
        groups: [
          { title: G.constraints, rows: [level, row(Lb.elevation, mm(LEVEL.ceilingY)), row(Lb.host, V.ceiling)] },
          { title: G.mechanical, rows: [row(Lb.system, V.supplyAir)] },
          {
            title: G.dimensions,
            rows: [row(Lb.size, P.types.diffuser.type), row(Lb.width, mm(DUCTS.diffuser.neck))],
          },
        ],
      };
    case "sp-main":
    case "sp-branch": {
      const isMain = t.kind === "sp-main";
      const r = isMain ? SPRINKLER.main.radius : SPRINKLER.branchRadius;
      const sp = L.sprinkler;
      const length = isMain ? SPRINKLER.main.x1 - SPRINKLER.main.x0 : sp.z1 - sp.z0;
      const x = sp.branchXs[index];
      return {
        name: isMain ? P.names.sprinklerMain : P.names.sprinklerBranch(index + 1),
        ...(isMain ? P.types.sprinklerMain : P.types.sprinklerBranch),
        groups: [
          { title: G.constraints, rows: [level, row(Lb.bottom, mm(SPRINKLER.main.y - r)), row(Lb.middle, mm(SPRINKLER.main.y))] },
          { title: G.fire, rows: [row(Lb.system, V.fireWet)] },
          {
            title: G.dimensions,
            rows: [
              row(Lb.diameter, isMain ? "DN65" : "DN25"),
              row(Lb.length, mm(length)),
              ...(isMain ? [] : [row(Lb.headsOnBranch, String(sp.heads.filter((h) => h.x === x).length))]),
            ],
          },
        ],
      };
    }
    case "head": {
      const sp = L.sprinkler;
      const h = sp.heads[index];
      const k = sp.k;
      return {
        name: P.names.head(k, index + 1),
        category: P.types.head.category,
        family: P.types.head.family,
        type: k,
        groups: [
          { title: G.constraints, rows: [level, row(Lb.elevation, mm(SPRINKLER.headY)), row(Lb.host, V.ceiling)] },
          {
            title: G.fire,
            rows: [
              row(Lb.kFactor, `${k.slice(1)} L/min/bar½`),
              row(Lb.coverage, `${(sp.sx * sp.sz).toFixed(1)} m² (${sp.sx.toFixed(2)} × ${sp.sz.toFixed(2)} m)`),
              row(Lb.branch, `BL-${pad2(h.branch + 1)}`),
            ],
          },
          {
            title: G.rules,
            rows: [
              row(Lb.maxSpacing, mm(L.rules.sprinkler.spacing)),
              row(Lb.placement, h.nudged ? V.nudged : V.onGrid),
            ],
          },
          { title: G.identity, rows: [row(Lb.mark, `SPK-${String(index + 1).padStart(3, "0")}`)] },
        ],
      };
    }
    case "hanger": {
      const h = L.hangers[index];
      const shape = HANGER_SHAPE[h.kind];
      const same = L.hangers.filter((o) => o.kind === h.kind).map((o) => o.x).sort((a, b) => a - b);
      const k = same.indexOf(h.x);
      const gap = k < same.length - 1 ? same[k + 1] - h.x : k > 0 ? h.x - same[k - 1] : 0;
      const supports = { duct: P.names.ductMain, pipe: P.names.sprinklerMain, tray: P.names.tray }[h.kind];
      const name = hangerName(h.kind);
      return {
        name: P.names.hanger(h.kind, index + 1),
        category: name.category,
        family: name.family,
        type: shape.bar ? `${Math.round(shape.bar * 1000)} bar` : "Ø65",
        groups: [
          { title: G.constraints, rows: [level, row(Lb.host, V.slab), row(Lb.supports, supports)] },
          { title: G.dimensions, rows: [row(Lb.rodLength, mm(shape.rodLength)), row(Lb.spacing, gap ? mm(gap) : "–")] },
          {
            title: G.rules,
            rows: [
              h.kind === "pipe"
                ? row(Lb.placement, runDialog.rules.hangers.pipeValue)
                : row(Lb.maxSpacing, mm(L.rules.hangers[h.kind])),
            ],
          },
          { title: G.identity, rows: [row(Lb.mark, `HGR-${pad2(index + 1)}`)] },
        ],
      };
    }
    case "tray": {
      const { tray } = ELECTRICAL;
      return {
        name: P.names.tray,
        ...P.types.tray,
        groups: [
          { title: G.constraints, rows: [level, row(Lb.bottom, mm(tray.y))] },
          { title: G.electrical, rows: [row(Lb.serviceType, V.lighting)] },
          {
            title: G.dimensions,
            rows: [row(Lb.width, mm(tray.width)), row(Lb.height, mm(tray.height)), row(Lb.length, mm(tray.x1 - tray.x0))],
          },
        ],
      };
    }
    case "fixture": {
      const f = L.fixtures[index];
      const c = L.circuits[f.circuit];
      const mark = fixtureMark(index);
      return {
        name: P.names.fixture(mark),
        ...P.types.fixture,
        groups: [
          { title: G.constraints, rows: [level, row(Lb.host, V.ceiling)] },
          {
            title: G.electrical,
            rows: [
              row(Lb.panel, planView.panel),
              row(Lb.circuit, planView.circuit(c.number)),
              row(Lb.phase, c.phase),
              row(Lb.load, panelSchedule.watts(panelSchedule.fixtureWatts)),
            ],
          },
          { title: G.identity, rows: [row(Lb.mark, mark)] },
        ],
      };
    }
    case "wire": {
      const c = L.circuits[index];
      const f = (i: number) => L.fixtures[i];
      const { tray, wireY, wireStartZ } = ELECTRICAL;
      const root = f(c.fixtures[0]);
      const length =
        tray.y - wireY +
        Math.abs(wireStartZ - root.z) +
        c.edges.reduce((s, e) => s + Math.abs(f(e.from).x - f(e.to).x) + Math.abs(f(e.from).z - f(e.to).z), 0) +
        c.fixtures.length * (wireY - ELECTRICAL.fixture.y);
      const circuit = planView.circuit(c.number);
      return {
        name: P.names.wire(circuit, c.phase),
        ...P.types.wire,
        groups: [
          {
            title: G.electrical,
            rows: [
              row(Lb.panel, planView.panel),
              row(Lb.circuit, circuit),
              row(Lb.phase, c.phase),
              row(Lb.fixtures, String(c.fixtures.length)),
              row(Lb.load, panelSchedule.watts(c.fixtures.length * panelSchedule.fixtureWatts)),
            ],
          },
          { title: G.dimensions, rows: [row(Lb.length, mm(length))] },
          { title: G.rules, rows: [row(Lb.wiring, V.smartLoop), row(Lb.maxPerCircuit, String(L.rules.electrical.perCircuit))] },
        ],
      };
    }
  }
}

/** Short name for the hover tooltip. */
export const pickName = (L: Level1, pick: string) => propertySheet(L, pick)?.name ?? "";
