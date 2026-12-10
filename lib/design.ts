/**
 * SmartDesign demo (CAD2BIM + AHU Zoning) on Level 1, in floor-local metres
 * (slab top = 0.3, ceiling = 2.9). The walls, doors and windows follow the
 * same sample office layout as the plan view (lib/plan.ts), so the model the
 * plugin builds is the one every later chapter works in.
 *
 * Build timeline (progress p, 0..1) and the counter live here too: plain
 * numbers, no three.js, so the 3D and the panel counter always agree.
 */
import { BUILDING } from "./building";
import { LEVEL } from "./mep";
import { DOOR_WIDTH, DOORS } from "./plan";

/** Wall heights: slab top to the ceiling, door and window heads, window sill. */
export const WALL = { base: 0.3, top: LEVEL.ceilingY, thick: 0.12, head: 2.4, sill: 1.05 } as const;

/** Inner face of the curtain wall (the CAD plan's outline). */
const IN_X = BUILDING.width / 2 - 0.18;
const IN_Z = BUILDING.depth / 2 - 0.18;
/** North partition: meeting rooms, stair, lift and pantry behind it (lib/plan.ts ROOMS). */
const NORTH = -5.4;
const CROSS_XS = [-9.6, -8.2, -2.6, 4] as const;

/** Glazed vision panels in the north partition, one per room facing the office. */
export const WINDOWS: readonly { x0: number; x1: number }[] = [
  { x0: -7.4, x1: -5.0 },
  { x0: -1.6, x1: 0.8 },
  { x0: 7.0, x1: 10.0 },
];

export const DESIGN_DOORS = DOORS.map(({ x, dir }) => ({
  hinge: x,
  dir,
  x0: dir === 1 ? x : x - DOOR_WIDTH,
  x1: dir === 1 ? x + DOOR_WIDTH : x,
}));

/** One wall as Revit would create it from a CAD line pair: runs along x or z. */
export interface DesignWall {
  axis: "x" | "z";
  /** Start and end along the axis, and the fixed coordinate across it. */
  a: number;
  b: number;
  at: number;
}

/** North partition split at the cross walls, then the cross walls and the lift / electrical split. */
const NORTH_STOPS = [-IN_X, ...CROSS_XS, IN_X];
export const DESIGN_WALLS: readonly DesignWall[] = [
  ...NORTH_STOPS.slice(0, -1).map((a, i) => ({ axis: "x" as const, a, b: NORTH_STOPS[i + 1], at: NORTH })),
  ...CROSS_XS.map((x) => ({ axis: "z" as const, a: -IN_Z, b: NORTH, at: x })),
  { axis: "x", a: -9.6, b: -8.2, at: -6.5 },
];

/**
 * Solid pieces of the walls (boxes, floor-local): full height between
 * openings, a lintel over each door, sill and lintel at each window.
 * `wall` is the DesignWall the piece belongs to.
 */
export interface WallPiece {
  x: number;
  z: number;
  /** Size along x and z. */
  sx: number;
  sz: number;
  y0: number;
  y1: number;
  wall: number;
}

function pieces(): WallPiece[] {
  const out: WallPiece[] = [];
  const t = WALL.thick;
  const openings = [
    ...DESIGN_DOORS.map((d) => ({ x0: d.x0, x1: d.x1, sill: WALL.base })),
    ...WINDOWS.map((w) => ({ ...w, sill: WALL.sill })),
  ];
  DESIGN_WALLS.forEach((w, wall) => {
    if (w.axis === "z") {
      out.push({ x: w.at, z: (w.a + w.b) / 2, sx: t, sz: w.b - w.a, y0: WALL.base, y1: WALL.top, wall });
      return;
    }
    const along = (a: number, b: number, y0: number, y1: number) =>
      b - a > 0.01 && out.push({ x: (a + b) / 2, z: w.at, sx: b - a, sz: t, y0, y1, wall });
    // Only the north partition has openings.
    const holes = w.at === NORTH ? openings.filter((o) => o.x1 > w.a && o.x0 < w.b).sort((p, q) => p.x0 - q.x0) : [];
    let from = w.a;
    for (const o of holes) {
      along(from, o.x0, WALL.base, WALL.top);
      if (o.sill > WALL.base) along(o.x0, o.x1, WALL.base, o.sill);
      along(o.x0, o.x1, WALL.head, WALL.top);
      from = o.x1;
    }
    along(from, w.b, WALL.base, WALL.top);
  });
  return out;
}
export const WALL_PIECES = pieces();

/** Centre of a wall along x, for the west → east build order. */
const wallX = (w: DesignWall) => (w.axis === "x" ? (w.a + w.b) / 2 : w.at);

/* ---------- AHU zones (AHU Zoning, TODO(client): sample names) ---------- */

export const AHU_ZONES: readonly { name: string; x0: number; x1: number; z0: number; z1: number; rgb: string }[] = [
  { name: "AHU-01", x0: -IN_X, x1: -0.6, z0: NORTH, z1: IN_Z, rgb: "27,163,224" },
  { name: "AHU-02", x0: -0.6, x1: IN_X, z0: NORTH, z1: IN_Z, rgb: "111,227,255" },
  { name: "AHU-03", x0: -8.2, x1: IN_X, z0: -IN_Z, z1: NORTH, rgb: "159,179,193" },
];

/* ---------- Build timeline ---------- */

/** The CAD drawing wipes in, west to east. */
export const CAD_DRAW = [0.02, 0.26] as const;
/** The CAD underlay fades once the model is solid (the zones then lie on the bare slab). */
export const CAD_FADE = [0.7, 0.84] as const;

/** Each wall rises in its own window, staggered west → east. */
const SPAN = 2 * IN_X;
export const wallWindow = (w: number): readonly [number, number] => {
  const s = 0.28 + 0.24 * ((wallX(DESIGN_WALLS[w]) + IN_X) / SPAN);
  return [s, s + 0.12];
};
/** Doors, then windows pop in (west → east) once the walls around them stand. */
export const doorStart = (i: number) => 0.5 + 0.03 * i;
export const windowStart = (i: number) => 0.55 + 0.035 * i;
export const OPENING_POP = 0.06;
/** Blueprint → solid: the morph front sweeps the walls once they stand. */
export const DESIGN_SWEEP = { from: 0.52, to: 0.8, x0: -12, x1: 12 } as const;
/** Zones fill one after another. */
export const zoneWindow = (i: number) => [0.76 + 0.06 * i, 0.86 + 0.06 * i] as const;

/** Building elements created (walls, doors, windows) at build progress p. */
export const DESIGN_ELEMENT_TIMES: readonly number[] = [
  ...DESIGN_WALLS.map((_, w) => wallWindow(w)[1]),
  ...DESIGN_DOORS.map((_, i) => doorStart(i) + OPENING_POP / 2),
  ...WINDOWS.map((_, i) => windowStart(i) + OPENING_POP / 2),
];
