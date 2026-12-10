/**
 * MEP preview for the detailed levels (P6, FL10): what goes where in the
 * ceiling void, laid out around the REAL structure of the floor (columns,
 * core walls and beam undersides from the structural model, see
 * lib/hospitalModel.ts). It is a schematic in the right places, not the
 * design: the converted Revit services replace it.
 *
 * The services the MorphLab tools add (sprinklers, lighting circuits,
 * hangers, tags) are laid out in lib/hospitalTools.ts, on top of these.
 *
 * Every item carries a reveal order (distance from the cores), so the floor
 * "builds itself" outwards when it opens.
 */
import { CORES, levelById, type Footprint, type LevelId, type SystemId } from "./hospital";
import { MODEL_FLOORS, type ModelFloor, type ModelRect } from "./hospitalModel";

/** An oriented box or pipe run: centre, length along `axis`, cross-section size. */
export interface Run {
  system: SystemId;
  x: number;
  y: number;
  z: number;
  axis: "x" | "y" | "z";
  length: number;
  /** Width / height of a box, or the diameter of a pipe. */
  w: number;
  h: number;
  order: number;
}

/** A point item: sprinkler head, diffuser, light panel, medical gas pendant. */
export interface Fitting {
  system: SystemId;
  kind: "head" | "diffuser" | "light" | "pendant";
  x: number;
  y: number;
  z: number;
  order: number;
}

export interface PreviewServices {
  ducts: Run[];
  pipes: Run[];
  trays: Run[];
  fittings: Fitting[];
  /** Ceiling height above the floor finish, m. */
  ceiling: number;
}

/* ------------------------------------------------------------------ */
/* The floor: plate, structure, ceiling void                          */
/* ------------------------------------------------------------------ */

export interface FloorContext {
  id: LevelId;
  elevation: number;
  height: number;
  fp: Footprint;
  structure: ModelFloor;
  /** False ceiling, m above the floor finish. */
  ceiling: number;
  /** Top of the services zone (under the typical beam), m above the floor finish. */
  top: number;
  /** Corridor lines the mains run along (z), clear of columns and walls. */
  spines: number[];
  /** Distance from the nearest core: the reveal order. */
  orderAt: (x: number, z: number) => number;
  /** Whether a point is inside a column or wall, grown by `margin`. */
  blocked: (x: number, z: number, margin: number) => boolean;
  /** Where a run along z from `from` towards `to` at `x` meets the first obstacle (or `to`). */
  reachZ: (x: number, from: number, to: number, margin: number) => number;
  /** The structure above a point: underside of the beam over it, or the slab soffit. */
  structureAbove: (x: number, z: number) => { y: number; beam: boolean };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

const inside = (r: ModelRect, x: number, z: number, m: number) =>
  x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;

const contexts = new Map<LevelId, FloorContext>();

/** The detailed floor's context (null for levels without element-level structure). */
export function floorContext(id: LevelId): FloorContext | null {
  const cached = contexts.get(id);
  if (cached) return cached;
  const structure = MODEL_FLOORS[id];
  if (!structure) return null;
  const level = levelById(id);
  const fp = level.fp;
  const cores = CORES[level.zone];
  const obstacles = [...structure.columns, ...structure.walls];
  // Services run under the typical beam; the false ceiling sits about 0.95 m below that.
  const top = Math.min(structure.soffit, median(structure.beams.map((b) => b.bottom))) - 0.05;
  const ceiling = Math.min(level.height - 1.2, Math.max(2.7, top - 0.95));

  const blocked = (x: number, z: number, m: number) => obstacles.some((r) => inside(r, x, z, m));
  const lineClear = (z: number, x0: number, x1: number, m: number) =>
    !obstacles.some((r) => z >= r.z0 - m && z <= r.z1 + m && r.x1 >= x0 && r.x0 <= x1);

  // Corridor lines: the tower has one along its middle, the deeper podium two; each nudged
  // to the nearest line that no column or wall crosses.
  const x0 = fp.x - fp.width / 2 + 2.5;
  const x1 = fp.x + fp.width / 2 - 2.5;
  const wanted = level.zone === "tower" ? [fp.z + 2] : [fp.z - 11, fp.z + 11];
  const spines = wanted.map((z) => {
    for (let d = 0; d <= 8; d += 0.2) {
      for (const s of [1, -1]) {
        const c = z + s * d;
        if (lineClear(c, x0, x1, 1.2)) return c;
      }
    }
    return z;
  });

  const reachZ = (x: number, from: number, to: number, m: number) => {
    const dir = Math.sign(to - from);
    let end = to;
    for (const r of obstacles) {
      if (x < r.x0 - m || x > r.x1 + m) continue;
      const near = dir > 0 ? r.z0 - m : r.z1 + m;
      if (dir > 0 ? near > from && near < end : near < from && near > end) end = near;
    }
    return end;
  };

  const structureAbove = (x: number, z: number) => {
    let y = structure.soffit;
    let beam = false;
    for (const b of structure.beams) {
      if (inside(b, x, z, 0.05) && b.bottom < y) {
        y = b.bottom;
        beam = true;
      }
    }
    return { y, beam };
  };

  const ctx: FloorContext = {
    id,
    elevation: level.elevation,
    height: level.height,
    fp,
    structure,
    ceiling,
    top,
    spines,
    orderAt: (x, z) => Math.min(...cores.map((c) => Math.hypot(x - c.x, z - c.z))),
    blocked,
    reachZ,
    structureAbove,
  };
  contexts.set(id, ctx);
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Layout helpers                                                     */
/* ------------------------------------------------------------------ */

/** Long runs are split into segments of about this length, so they grow piece by piece. */
export const SEGMENT = 4.8;

/** A straight run from `from` to `to` along one axis at `fixed`, split into segments. */
export function pushRun(
  out: Run[],
  ctx: FloorContext,
  system: SystemId,
  axis: "x" | "z",
  from: number,
  to: number,
  fixed: number,
  y: number,
  w: number,
  h: number,
  orderBias = 0,
) {
  const length = Math.abs(to - from);
  if (length < 0.3) return;
  const n = Math.max(1, Math.round(length / SEGMENT));
  const step = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const c = from + step * (i + 0.5);
    const [x, z] = axis === "x" ? [c, fixed] : [fixed, c];
    out.push({ system, x, y, z, axis, length: Math.abs(step) - 0.02, w, h, order: ctx.orderAt(x, z) + orderBias });
  }
}

/** The x of a branch near `x` whose run along z (from `from` to `to`) stays clear of columns. */
export function clearBranchX(ctx: FloorContext, x: number, from: number, to: number, margin: number): number | null {
  for (const dx of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
    const bx = x + dx;
    if (Math.abs(ctx.reachZ(bx, from, to, margin) - to) < 0.01) return bx;
  }
  return null;
}

/** Heights in the ceiling void, m above the floor finish (all under the typical beam). */
export function voidHeights(ctx: FloorContext) {
  const c = ctx.ceiling;
  return {
    ductMain: c + 0.4,
    ductBranch: c + 0.3,
    tray: c + 0.78,
    medgas: c + 0.84,
    plumbing: c + 0.86,
    fireMain: c + 0.8,
    fireBranch: c + 0.1,
    wire: c + 0.06,
  };
}

/** Width / height of the services the hangers and tags read. */
export const SIZES = {
  ductMain: [1.2, 0.5],
  ductBranch: [0.6, 0.35],
  tray: [0.45, 0.1],
} as const;

/* ------------------------------------------------------------------ */
/* Base services (what the coordinated model already carries)         */
/* ------------------------------------------------------------------ */

const services = new Map<LevelId, PreviewServices>();

export function previewServices(id: LevelId): PreviewServices {
  const cached = services.get(id);
  if (cached) return cached;
  const ctx = floorContext(id);
  const empty: PreviewServices = { ducts: [], pipes: [], trays: [], fittings: [], ceiling: levelById(id).height - 1.3 };
  if (!ctx) return empty;
  const { fp, ceiling, spines } = ctx;
  const H = voidHeights(ctx);
  const x0 = fp.x - fp.width / 2 + 2.5;
  const x1 = fp.x + fp.width / 2 - 2.5;
  const zMin = fp.z - fp.depth / 2 + 2.5;
  const zMax = fp.z + fp.depth / 2 - 2.5;

  const ducts: Run[] = [];
  const pipes: Run[] = [];
  const trays: Run[] = [];
  const fittings: Fitting[] = [];

  // Edges of the zone each spine serves: to the facade, or halfway to the other spine.
  const reach = (spine: number, side: 1 | -1) => {
    if (spines.length === 1) return side > 0 ? zMax : zMin;
    const mid = (spines[0] + spines[1]) / 2;
    if (side > 0) return spine > mid ? zMax : mid - 0.8;
    return spine < mid ? zMin : mid + 0.8;
  };

  for (const spine of spines) {
    // HVAC: main duct along the corridor, branches every 7.2 m (clear of columns), linear diffusers.
    pushRun(ducts, ctx, "hvac", "x", x0, x1, spine, H.ductMain, SIZES.ductMain[0], SIZES.ductMain[1]);
    for (let x = x0 + 3.6; x < x1; x += 7.2) {
      for (const side of [1, -1] as const) {
        const start = spine + side * 0.6;
        const end = ctx.reachZ(x, start, reach(spine, side), 0.5);
        const bx = clearBranchX(ctx, x, start, end, 0.5);
        if (bx === null || Math.abs(end - start) < 2) continue;
        pushRun(ducts, ctx, "hvac", "z", start, end, bx, H.ductBranch, SIZES.ductBranch[0], SIZES.ductBranch[1]);
        for (let z = spine + side * 3.2; side > 0 ? z < end : z > end; z += side * 3.6) {
          fittings.push({ system: "hvac", kind: "diffuser", x: bx, y: ceiling, z, order: ctx.orderAt(bx, z) + 1 });
        }
      }
    }

    // Medical gas: three lines (O2, air, vacuum) along the corridor, drops to bed-head pendants.
    [-1.2, -1.45, -1.7].forEach((dz) => pushRun(pipes, ctx, "medgas", "x", x0, x1, spine + dz, H.medgas, 0.06, 0.06));
    for (let x = x0 + 2.4; x < x1; x += 4.8) {
      for (const side of [1, -1] as const) {
        const start = spine - 1.45;
        const end = ctx.reachZ(x, start, reach(spine, side), 0.4);
        const bed = end - side * 3.2;
        if (side * (bed - start) < 1.5 || ctx.blocked(x, bed, 0.6)) continue;
        pushRun(pipes, ctx, "medgas", "z", start, bed, x, H.medgas, 0.05, 0.05);
        fittings.push({ system: "medgas", kind: "pendant", x, y: ceiling - 0.35, z: bed, order: ctx.orderAt(x, bed) + 2 });
      }
    }

    // Electrical containment: cable tray along the corridor (the lighting circuits are a MorphLab tool).
    pushRun(trays, ctx, "electrical", "x", x0, x1, spine - 3.2, H.tray, SIZES.tray[0], SIZES.tray[1]);
  }

  // Plumbing: from each core on this plate, a cold / hot pair along the slab towards the wet rooms.
  const cores = CORES[levelById(id).zone].filter((c) => Math.abs(c.x - fp.x) < fp.width / 2);
  for (const c of cores) {
    const dir = c.x < fp.x ? 1 : -1;
    const z = c.z + c.d / 2 + 0.8;
    [0, 0.3].forEach((dz) =>
      pushRun(pipes, ctx, "plumbing", "x", c.x + dir * (c.w / 2), c.x + dir * (c.w / 2 + 16), z + dz, H.plumbing, 0.09, 0.09),
    );
    pipes.push({
      system: "plumbing",
      x: c.x + dir * (c.w / 2 + 0.6),
      y: ctx.height / 2,
      z: z + 0.15,
      axis: "y",
      length: ctx.height,
      w: 0.14,
      h: 0.14,
      order: 0,
    });
  }

  const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;
  ducts.sort(byOrder);
  pipes.sort(byOrder);
  trays.sort(byOrder);
  fittings.sort(byOrder);
  const out = { ducts, pipes, trays, fittings, ceiling };
  services.set(id, out);
  return out;
}
