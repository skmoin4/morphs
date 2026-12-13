/**
 * Level 1 services layout, in metres, floor-local (Level 1 slab top = 0).
 * Single source for the 3D systems, the plan drawing, hotspots and stats
 * (CLAUDE.md §10, ported from reference/prototype.html).
 *
 * The ducts are fixed. The sprinklers, hangers and lighting circuits are laid
 * out from design rules (MepRules), the way the plugins work in Revit: in
 * explore mode a visitor changes a rule and the whole layout is recomputed
 * (buildLevel1). DEFAULT_RULES give the demo layout the copy describes.
 * Plain numbers, no three.js.
 */
export type Vec3 = readonly [number, number, number];
export type PhaseId = "R" | "Y" | "B";
export const PHASE_ORDER: readonly PhaseId[] = ["R", "Y", "B"];

export const LEVEL = {
  ceilingY: 2.9,
  /** Underside of the slab above (hanger anchors). */
  slabY: 4,
} as const;

export const DUCTS = {
  main: { x0: -10.5, x1: 10.5, z: -1.5, y: 3.45, width: 1, height: 0.45 },
  branches: { xs: [-7.5, 0, 7.5], z0: -2, z1: -7, y: 3.5, width: 0.5, height: 0.35 },
  diffuser: { z: -6.8, size: 0.62, neck: 0.32 },
} as const;

/** Fixed parts of the sprinkler system: the main and the pipe sizes. */
export const SPRINKLER = {
  main: { x0: -10.5, x1: 10.5, z: 1.5, y: 3.75, radius: 0.07 },
  branchRadius: 0.035,
  /** Deflector height (heads hang from the branch down to the ceiling). */
  headY: 2.9,
  /** Area the heads cover: the open office, wall to wall less the clearances. */
  zone: { x0: -10.5, x1: 10.5, z0: -7, z1: 8 },
  /** Branch lines run this far past their end heads. */
  branchOverrun: 0.5,
} as const;

export const ELECTRICAL = {
  tray: { x0: -11, x1: 11, z: 5, y: 3.35, width: 0.45, height: 0.1 },
  /** LED panels: four columns of three (column-major order gives marks L-01…L-12). */
  fixtureXs: [-10.5, -4.5, 1.5, 7.5],
  fixtureZs: [4.5, 1.5, -4.5],
  fixture: { width: 0.6, depth: 1.2, y: 2.93 },
  wireY: 3.05,
  /** Wires leave the tray on its inner (−z) side. */
  wireStartZ: 4.78,
} as const;

/* ------------------------------------------------------------------ */
/* Design rules                                                        */
/* ------------------------------------------------------------------ */

/** Built-in sprinkler head families (CLAUDE.md §3). */
export const K_FACTORS = ["K80", "K160", "K240"] as const;
export type KFactor = (typeof K_FACTORS)[number];

export interface MepRules {
  sprinkler: { spacing: number; k: KFactor };
  hangers: { duct: number; pipe: number; tray: number };
  electrical: { perCircuit: number };
}

/** The demo layout: 35 heads on 7 branches, 21 hangers, 12 fixtures on 4 circuits. */
export const DEFAULT_RULES: MepRules = {
  sprinkler: { spacing: 3, k: "K80" },
  hangers: { duct: 2.5, pipe: 3, tray: 3 },
  electrical: { perCircuit: 3 },
};

/**
 * Slider stops in the demo dialog, picked so every stop changes the layout
 * (a stop that moves nothing would read as broken). They describe this demo
 * model only, not the plugins' limits (the client sends the real defaults,
 * CLIENT-TODO §2). Pipe hangers have no slider: on the main they sit between
 * the branch tees, so they follow the sprinkler spacing.
 */
export const RULE_OPTIONS = {
  sprinklerSpacing: [2.4, 2.7, 3, 3.6, 3.9, 4.2],
  ductHangers: [1.2, 1.5, 2, 2.5],
  trayHangers: [1.5, 2, 2.5, 3],
  perCircuit: [2, 3, 4, 5, 6],
} as const satisfies Record<string, readonly number[]>;

/** Clearances the layout keeps (shown in the dialog as fixed rules). */
export const CLEARANCE = {
  /** Sprinkler head to the edge of a light fitting or duct. */
  head: 0.3,
} as const;

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export interface SprinklerHead {
  x: number;
  z: number;
  branch: number;
  /** Moved along its branch to keep clear of a light fitting or the duct. */
  nudged: boolean;
}

export interface SprinklerLayout {
  k: KFactor;
  branchXs: readonly number[];
  /** Branch line extent along z (every branch spans the same run). */
  z0: number;
  z1: number;
  /** Actual spacing used (at most the rule's), across and along the branches. */
  sx: number;
  sz: number;
  /** Placement order: branch by branch, snaking along each line. */
  heads: readonly SprinklerHead[];
}

export type HangerKind = "duct" | "pipe" | "tray";

export interface Hanger {
  kind: HangerKind;
  x: number;
}

/** Hanger geometry per service: rod offsets across the run, rod length from the slab, trapeze bar length. */
export const HANGER_SHAPE: Record<HangerKind, { z: number; rods: readonly number[]; rodLength: number; bar?: number }> =
  {
    duct: {
      z: DUCTS.main.z,
      rods: [-0.62, 0.62],
      // Bar sits just under the duct.
      rodLength: LEVEL.slabY - (DUCTS.main.y - DUCTS.main.height / 2) + 0.04,
      bar: 1.5,
    },
    pipe: { z: SPRINKLER.main.z, rods: [0], rodLength: LEVEL.slabY - SPRINKLER.main.y - 0.08 },
    tray: { z: ELECTRICAL.tray.z, rods: [-0.32, 0.32], rodLength: LEVEL.slabY - ELECTRICAL.tray.y + 0.03, bar: 0.8 },
  };

export interface Fixture {
  x: number;
  z: number;
  column: number;
  row: number;
  circuit: number;
}

export interface Circuit {
  /** 1-based circuit number on DB-L1. */
  number: number;
  phase: PhaseId;
  /** Fixture indices in wiring order: the home run reaches fixtures[0] first. */
  fixtures: readonly number[];
  /** Wire runs fixture to fixture in wiring order (parent → child of a spanning tree). */
  edges: readonly { from: number; to: number }[];
}

export interface Level1 {
  rules: MepRules;
  sprinkler: SprinklerLayout;
  /** Grouped by service: duct, then pipe, then tray. */
  hangers: readonly Hanger[];
  fixtures: readonly Fixture[];
  circuits: readonly Circuit[];
  /** Changes whenever that system's layout changes (React keys, DOM rebuilds). */
  keys: { sprinkler: string; hangers: string; electrical: string; all: string };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** n equal bays of at most `spacing` across [a, b]; returns the bay centres. */
function bays(a: number, b: number, spacing: number): { centres: number[]; size: number } {
  const n = Math.max(1, Math.ceil((b - a) / spacing - 1e-6));
  const size = (b - a) / n;
  return { centres: Array.from({ length: n }, (_, i) => round(a + size * (i + 0.5))), size };
}

/** Footprints (x0, x1, z0, z1) a head must keep clear of. */
function headObstacles(): [number, number, number, number][] {
  const { fixture, fixtureXs, fixtureZs } = ELECTRICAL;
  const c = CLEARANCE.head;
  const out: [number, number, number, number][] = [];
  for (const x of fixtureXs)
    for (const z of fixtureZs)
      out.push([
        x - fixture.width / 2 - c,
        x + fixture.width / 2 + c,
        z - fixture.depth / 2 - c,
        z + fixture.depth / 2 + c,
      ]);
  // The main duct runs right across the branches: no drop through it.
  const m = DUCTS.main;
  out.push([m.x0, m.x1, m.z - m.width / 2 - 0.15, m.z + m.width / 2 + 0.15]);
  return out;
}

function sprinklerLayout(rules: MepRules["sprinkler"]): SprinklerLayout {
  const { zone, branchOverrun } = SPRINKLER;
  const across = bays(zone.x0, zone.x1, rules.spacing);
  const along = bays(zone.z0, zone.z1, rules.spacing);
  const obstacles = headObstacles();

  // Slide a head along its branch to the nearest clear spot (the rule a designer applies by hand).
  const clearZ = (x: number, z: number): number => {
    const hits = obstacles.filter(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
    if (!hits.length) return z;
    const options = hits.flatMap(([, , z0, z1]) => [z0, z1]).filter((c) => c >= zone.z0 && c <= zone.z1);
    const free = options.filter(
      (c) => !obstacles.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && c > z0 + 1e-6 && c < z1 - 1e-6),
    );
    if (!free.length) return z;
    return free.reduce((best, c) => (Math.abs(c - z) < Math.abs(best - z) ? c : best));
  };

  const heads: SprinklerHead[] = across.centres.flatMap((x, b) => {
    const zs = b % 2 ? [...along.centres].reverse() : along.centres;
    return zs.map((z) => {
      const cz = round(clearZ(x, z));
      return { x, z: cz, branch: b, nudged: cz !== z };
    });
  });
  const zsAll = heads.map((h) => h.z);
  return {
    k: rules.k,
    branchXs: across.centres,
    z0: round(Math.min(...zsAll) - branchOverrun),
    z1: round(Math.max(...zsAll) + branchOverrun),
    sx: across.size,
    sz: along.size,
    heads,
  };
}

/**
 * Hangers along a run from x0 to x1 at no more than `spacing`, kept clear of
 * the fittings on it (tees, take-offs, wire drop-outs): each bay between two
 * fittings gets evenly spaced hangers, half a pitch from each fitting, so no
 * gap (across a fitting too) is over the spacing. An end bay starts half a
 * pitch from its fitting and needs none while it is under half the spacing.
 */
function runHangers(x0: number, x1: number, fittings: readonly number[], spacing: number): number[] {
  const stops = [x0, ...[...new Set(fittings)].filter((f) => f > x0 && f < x1).sort((a, b) => a - b), x1];
  const out: number[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    const g = b - a;
    const first = i === 0;
    const last = i === stops.length - 2;
    if (stops.length > 2 && (first || last)) {
      const n = Math.max(0, Math.ceil(g / spacing - 0.5 - 1e-6));
      const pitch = g / (n + 0.5);
      // Measured from the fitting end of the bay.
      for (let j = 0; j < n; j++) out.push(round(first ? b - pitch * (j + 0.5) : a + pitch * (j + 0.5)));
      continue;
    }
    const n = Math.max(1, Math.ceil(g / spacing - 1e-6));
    for (let j = 0; j < n; j++) out.push(round(a + (g * (j + 0.5)) / n));
  }
  return out;
}

/** Smart Loop: fixtures in a snake through the columns, cut into circuits, phases balanced. */
function electricalLayout(rules: MepRules["electrical"]): { fixtures: Fixture[]; circuits: Circuit[] } {
  const { fixtureXs, fixtureZs, tray } = ELECTRICAL;
  const fixtures: Fixture[] = fixtureXs.flatMap((x, column) =>
    fixtureZs.map((z, row) => ({ x, z, column, row, circuit: 0 })),
  );
  const index = (column: number, row: number) => column * fixtureZs.length + row;
  const snake = fixtureXs.flatMap((_, column) =>
    (column % 2 ? [...fixtureZs.keys()].reverse() : [...fixtureZs.keys()]).map((row) => index(column, row)),
  );
  const n = Math.max(1, Math.round(rules.perCircuit));
  const groups: number[][] = [];
  for (let i = 0; i < snake.length; i += n) groups.push(snake.slice(i, i + n));

  // Each circuit goes to the phase carrying the least load so far (R, Y, B on a tie).
  const load: Record<PhaseId, number> = { R: 0, Y: 0, B: 0 };
  const distToTray = (i: number) => Math.abs(tray.z - fixtures[i].z);

  const circuits = groups.map((group, c): Circuit => {
    const phase = PHASE_ORDER.reduce((best, p) => (load[p] < load[best] ? p : best), PHASE_ORDER[0]);
    load[phase] += group.length;
    group.forEach((i) => (fixtures[i].circuit = c));

    // Home run to the fixture nearest the tray, then a shortest wiring tree (Prim).
    const root = group.reduce((best, i) => (distToTray(i) < distToTray(best) - 1e-6 ? i : best), group[0]);
    const inTree = [root];
    const edges: { from: number; to: number }[] = [];
    const dist = (a: number, b: number) => Math.hypot(fixtures[a].x - fixtures[b].x, fixtures[a].z - fixtures[b].z);
    while (inTree.length < group.length) {
      let best: { from: number; to: number; d: number } | null = null;
      for (const from of inTree)
        for (const to of group) {
          if (inTree.includes(to)) continue;
          const d = dist(from, to);
          if (!best || d < best.d - 1e-6) best = { from, to, d };
        }
      if (!best) break;
      edges.push({ from: best.from, to: best.to });
      inTree.push(best.to);
    }
    return { number: c + 1, phase, fixtures: inTree, edges };
  });
  return { fixtures, circuits };
}

export function buildLevel1(rules: MepRules): Level1 {
  const sprinkler = sprinklerLayout(rules.sprinkler);
  const { fixtures, circuits } = electricalLayout(rules.electrical);
  const wireExits = circuits.map((c) => fixtures[c.fixtures[0]].x);
  const { main } = SPRINKLER;
  const hangers: Hanger[] = [
    ...runHangers(DUCTS.main.x0, DUCTS.main.x1, DUCTS.branches.xs, rules.hangers.duct).map((x) => ({
      kind: "duct" as const,
      x,
    })),
    ...runHangers(main.x0, main.x1, sprinkler.branchXs, rules.hangers.pipe).map((x) => ({ kind: "pipe" as const, x })),
    ...runHangers(ELECTRICAL.tray.x0, ELECTRICAL.tray.x1, wireExits, rules.hangers.tray).map((x) => ({
      kind: "tray" as const,
      x,
    })),
  ];
  const s = rules.sprinkler;
  const keys = {
    sprinkler: `${s.spacing}|${s.k}`,
    electrical: String(rules.electrical.perCircuit),
    hangers: `${rules.hangers.duct}|${rules.hangers.pipe}|${rules.hangers.tray}|${s.spacing}|${rules.electrical.perCircuit}`,
    all: "",
  };
  keys.all = `${keys.sprinkler}|${keys.electrical}|${keys.hangers}`;
  return { rules, sprinkler, hangers, fixtures, circuits, keys };
}

/** Hangers placed in the scene for the systems that are built. */
export function hangerCount(L: Level1, built: { sprinkler: boolean; electrical: boolean }): number {
  return L.hangers.filter(
    (h) => h.kind === "duct" || (h.kind === "pipe" && built.sprinkler) || (h.kind === "tray" && built.electrical),
  ).length;
}

/**
 * Where a circuit's wiring runs beside the fixture line (metres, x and z):
 * circuits that share a column or a row never lie on top of each other.
 */
export const wireOffset = (circuit: number) => ((circuit % 3) - 1) * 0.1;

/** Fixture mark as tagged on the drawings, e.g. "L-05". */
export const fixtureMark = (i: number) => `L-${String(i + 1).padStart(2, "0")}`;

/* ------------------------------------------------------------------ */
/* Smart Annotation                                                    */
/* ------------------------------------------------------------------ */

/**
 * Smart Annotation tags in the 3D view (explore "3D" toggle, and Level 1 once
 * tagged). Each label sits on a rail at (slot, rail.y, rail.z); slots are
 * ordered like the anchors along x so leaders never cross. Text lives in
 * content.ts (annotationTags), same order. The plan view uses lib/plan.ts.
 * Tags on rule-driven elements follow them: `anchorOf` finds the element.
 */
export const TAG_LAYOUT: readonly { anchor: Vec3; rail: 0 | 1; slot: number }[] = [
  { anchor: [-5, 3.45, -1.5], rail: 1, slot: -3.6 },
  { anchor: [0, 3.5, -4.5], rail: 1, slot: 2 },
  { anchor: [7.5, 2.94, -6.8], rail: 1, slot: 7.6 },
  { anchor: [4.5, 3.75, 1.5], rail: 0, slot: 4.6 },
  { anchor: [-6, 3.75, -4], rail: 1, slot: -9.2 },
  { anchor: [-2, 3.45, 5], rail: 0, slot: -1.6 },
  { anchor: [-4.5, 2.96, 1.5], rail: 0, slot: -8.2 },
  { anchor: [9, 3, 6.5], rail: 0, slot: 9.8 },
];
/** Tags whose element moves with the rules: the sprinkler branch (4), the fixture (6) and the head (7). */
export const TAG_BRANCH = 4;
export const TAG_FIXTURE = 6;
export const TAG_HEAD = 7;

/** Label rails (floor-local): front rail over the sprinkler/tray zone, back rail over the ducts. */
export const TAG_RAILS = [
  { y: 5.2, z: 6.2 },
  { y: 5.8, z: -5.2 },
] as const;

const nearest = <T>(items: readonly T[], d: (t: T) => number): T =>
  items.reduce((best, t) => (d(t) < d(best) ? t : best), items[0]);

/** Branch line nearest x (the tag's branch). */
export const branchNear = (L: Level1, x: number) => nearest(L.sprinkler.branchXs, (b) => Math.abs(b - x));
/** Index of the head nearest (x, z). */
export const headNear = (L: Level1, x: number, z: number) =>
  nearest([...L.sprinkler.heads.keys()], (i) => Math.hypot(L.sprinkler.heads[i].x - x, L.sprinkler.heads[i].z - z));
/** Index of the fixture at (x, z) (fixtures do not move). */
export const fixtureAt = (L: Level1, x: number, z: number) =>
  nearest([...L.fixtures.keys()], (i) => Math.hypot(L.fixtures[i].x - x, L.fixtures[i].z - z));

/** Plan / 3D anchor (x, z) of a tag, following the element it names. */
export function tagAnchorXZ(L: Level1, tag: number, x: number, z: number): [number, number] {
  if (tag === TAG_BRANCH) {
    const bx = branchNear(L, x);
    return [bx, Math.min(L.sprinkler.z1 - 0.3, Math.max(L.sprinkler.z0 + 0.3, z))];
  }
  if (tag === TAG_HEAD) {
    const h = L.sprinkler.heads[headNear(L, x, z)];
    return [h.x, h.z];
  }
  return [x, z];
}
