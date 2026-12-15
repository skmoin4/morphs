/**
 * The MorphLab tools, run on a detailed hospital floor (P6, FL10): each lays
 * its elements out around the REAL structure of that floor (columns, core
 * walls, beam undersides from the structural model) and on the services
 * already there: the real ducts, pipes and cable trays of the converted MEP
 * models (lib/hospitalMepData.ts; lib/hospitalPreview.ts stands in only until
 * they have decoded). Every figure the page shows about a run (heads placed,
 * rods to beams, circuits per phase) is counted from these layouts, never
 * typed in.
 *
 * The rules (spacings, loop sizes) are sample values for the demo.
 */
import type { HospitalPreset, LevelId, SystemId, Vec3 } from "./hospital";
import { floorContext, previewServices, pushRun, SIZES, voidHeights, type FloorContext, type Run } from "./hospitalPreview";
import { MEP_GROUPS, MEP_LEVELS } from "./hospitalMep";
import { mepRunsNow } from "./hospitalMepData";

export type ToolId = "sprinkler" | "hangers" | "electrical" | "annotation";

export const TOOL_ORDER: readonly ToolId[] = ["sprinkler", "hangers", "electrical", "annotation"];

/** Same accents as the plugins on the main site. */
export const TOOL_ACCENT: Record<ToolId, string> = {
  sprinkler: "#FF4D4D",
  hangers: "#9FB3C1",
  electrical: "#FFB547",
  annotation: "#6FE3FF",
};

// TODO(client): replace with the plugins' default rules.
export const RULES = {
  sprinkler: { spacing: 4.2, column: 0.6 },
  hangers: { duct: 2.4, pipe: 2.7, tray: 1.8 },
  electrical: { across: 2.4, along: 3.6, perCircuit: 8 },
} as const;

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/* ------------------------------------------------------------------ */
/* The services already on the floor                                  */
/* ------------------------------------------------------------------ */

/** Air groups: their runs are ducts (trapeze hangers, BOD tags). */
const AIR_GROUPS: ReadonlySet<string> = new Set(["supply", "return", "exhaust", "fresh", "smoke"]);

/** Tag codes for the real services. */
const GROUP_CODE: Record<string, string> = {
  supply: "SA",
  return: "RA",
  exhaust: "EA",
  fresh: "FA",
  smoke: "SE",
  chw: "CHW",
  heating: "HTG",
  condensate: "CD",
  cold: "CW",
  hot: "HW",
  ro: "RO",
  drain: "D",
  rain: "RW",
  otherPipe: "P",
  pts: "PTS",
  sprinkler: "SP",
  hydrant: "FH",
  o2: "O₂",
  vac: "VAC",
  air: "MA",
  surgicalAir: "SA7",
  n2o: "N₂O",
  agss: "AGSS",
  trayNormal: "CT",
  trayEssential: "CT-E",
  trayLife: "CT-LS",
  lcTray: "ELV",
};

/** Disciplines whose straight runs the tools see, and the system each counts as. */
const RUN_SYSTEM: Partial<Record<string, SystemId>> = {
  hvac: "hvac",
  plumbing: "plumbing",
  fire: "fire",
  medgas: "medgas",
  electrical: "electrical",
  lowcurrent: "electrical",
};
/** Their runs are cable trays (trapeze hangers, BOT tags). */
const TRAY_DISCIPLINES: ReadonlySet<string> = new Set(["electrical", "lowcurrent"]);

/** A straight run of the converted model, in the floor's frame like the preview's. */
interface RealRun extends Run {
  group: string;
  round: boolean;
}

/**
 * The real horizontal runs above this floor's ceiling zone, square to the
 * plate (the site frame lines the building up with x and z). Null until the
 * runs are decoded (they load as soon as the scene is up).
 */
function realRuns(ctx: FloorContext): { ducts: RealRun[]; pipes: RealRun[]; trays: RealRun[] } | null {
  const runs = mepRunsNow();
  const li = MEP_LEVELS.findIndex((l) => l.id === ctx.id);
  if (!runs || li < 0) return null;
  const [first, count] = MEP_LEVELS[li].runs;
  const ducts: RealRun[] = [];
  const pipes: RealRun[] = [];
  const trays: RealRun[] = [];
  for (let i = first; i < first + count; i++) {
    const ax = runs.axis[i * 3];
    const az = runs.axis[i * 3 + 2];
    // Within about 5° of x or z, and level.
    const axis = Math.abs(ax) > 0.996 ? "x" : Math.abs(az) > 0.996 ? "z" : null;
    const length = runs.size[i * 3];
    if (!axis || length < 0.6) continue;
    const y = runs.centre[i * 3 + 1] - ctx.elevation;
    if (y < 1.8 || y > ctx.height) continue;
    const group = MEP_GROUPS[runs.group[i]];
    const system = group ? (group.id === "pts" ? "plumbing" : RUN_SYSTEM[group.discipline]) : undefined;
    if (!group || !system) continue;
    const w = runs.size[i * 3 + 1];
    const round = runs.size[i * 3 + 2] === 0;
    const x = runs.centre[i * 3];
    const z = runs.centre[i * 3 + 2];
    const run: RealRun = {
      system,
      x,
      y,
      z,
      axis,
      length,
      w,
      h: round ? w : runs.size[i * 3 + 2],
      order: ctx.orderAt(x, z),
      group: group.id,
      round,
    };
    (TRAY_DISCIPLINES.has(group.discipline) ? trays : AIR_GROUPS.has(group.id) ? ducts : pipes).push(run);
  }
  return { ducts, pipes, trays };
}

/**
 * What the tools hang from and tag: the real ducts, pipes (fire mains and
 * medical gas included) and cable trays once decoded; the preview's
 * stand-ins only before that.
 */
function baseServices(ctx: FloorContext): { ducts: Run[]; pipes: Run[]; trays: Run[]; real: ReturnType<typeof realRuns> } {
  const real = realRuns(ctx);
  if (!real) {
    const preview = previewServices(ctx.id);
    return { ducts: preview.ducts, pipes: preview.pipes, trays: preview.trays, real };
  }
  return { ducts: real.ducts, pipes: real.pipes, trays: real.trays, real };
}

/* ------------------------------------------------------------------ */
/* Sprinkler Designer                                                 */
/* ------------------------------------------------------------------ */

export interface Head {
  x: number;
  y: number;
  z: number;
  order: number;
}

export interface SprinklerLayout {
  heads: Head[];
  pipes: Run[];
  stats: { heads: number; branches: number; pipe: number; moved: number; perHead: number; spacing: number };
}

/**
 * Heads on a grid no wider than the spacing rule, half a spacing from the
 * facade; none inside a core, any that lands on a column moved clear of it.
 * A main along each corridor, a branch per row of heads, a drop to each.
 */
function sprinkler(ctx: FloorContext): SprinklerLayout {
  const { fp, spines } = ctx;
  const H = voidHeights(ctx);
  const S = RULES.sprinkler.spacing;
  const W = fp.width - 1;
  const D = fp.depth - 1;
  const nx = Math.ceil(W / S);
  const nz = Math.ceil(D / S);
  const sx = W / nx;
  const sz = D / nz;
  const x0 = fp.x - W / 2;
  const z0 = fp.z - D / 2;
  const heads: Head[] = [];
  let moved = 0;
  const columns = ctx.structure.columns;
  const clear = RULES.sprinkler.column;
  const rows = new Map<string, { x: number; spine: number; zs: number[] }>();
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      let x = x0 + sx * (i + 0.5);
      const z = z0 + sz * (k + 0.5);
      // Inside a core or a wall: no head (the core has its own protection).
      if (ctx.structure.walls.some((r) => x > r.x0 - 0.3 && x < r.x1 + 0.3 && z > r.z0 - 0.3 && z < r.z1 + 0.3)) continue;
      const hit = columns.find((r) => x > r.x0 - clear && x < r.x1 + clear && z > r.z0 - clear && z < r.z1 + clear);
      if (hit) {
        // Move along the branch line to the nearer side of the column.
        x = x - hit.x0 < hit.x1 - x ? hit.x0 - clear - 0.05 : hit.x1 + clear + 0.05;
        moved++;
      }
      const spine = spines.reduce((best, s) => (Math.abs(s - z) < Math.abs(best - z) ? s : best), spines[0]);
      heads.push({ x, y: ctx.ceiling - 0.04, z, order: ctx.orderAt(x, z) });
      const key = `${i}|${spine}|${Math.sign(z - spine)}`;
      const row = rows.get(key) ?? { x, spine, zs: [] };
      row.zs.push(z);
      rows.set(key, row);
    }
  }
  const pipes: Run[] = [];
  const xLo = fp.x - fp.width / 2 + 2;
  const xHi = fp.x + fp.width / 2 - 2;
  for (const spine of spines) {
    pushRun(pipes, ctx, "fire", "x", xLo, xHi, spine + 1.6, H.fireMain, 0.16, 0.16);
  }
  let branches = 0;
  for (const row of rows.values()) {
    const main = row.spine + 1.6;
    const far = row.zs.reduce((f, z) => (Math.abs(z - main) > Math.abs(f - main) ? z : f), main);
    if (Math.abs(far - main) < 0.5) continue;
    branches++;
    // Drop from the main to the branch level, then the branch out to the last head.
    pipes.push({
      system: "fire",
      x: row.x,
      y: (H.fireMain + H.fireBranch) / 2,
      z: main,
      axis: "y",
      length: H.fireMain - H.fireBranch,
      w: 0.07,
      h: 0.07,
      order: ctx.orderAt(row.x, main),
    });
    pushRun(pipes, ctx, "fire", "z", main, far, row.x, H.fireBranch, 0.07, 0.07, 0.2);
  }
  heads.sort((a, b) => a.order - b.order);
  pipes.sort((a, b) => a.order - b.order);
  const pipe = pipes.reduce((sum, p) => sum + p.length, 0);
  return {
    heads,
    pipes,
    stats: {
      heads: heads.length,
      branches,
      pipe: Math.round(pipe),
      moved,
      perHead: round((fp.width * fp.depth) / Math.max(1, heads.length)),
      spacing: round(Math.max(sx, sz), 2),
    },
  };
}

/* ------------------------------------------------------------------ */
/* MEP Hangers                                                        */
/* ------------------------------------------------------------------ */

export interface Hanger {
  x: number;
  z: number;
  /** Underside of the run it carries, m above the floor finish. */
  bottom: number;
  /** Where its rods fix: beam underside or slab soffit. */
  top: number;
  beam: boolean;
  /** Trapeze width across the run (0: a single rod and clevis, for a pipe). */
  width: number;
  /** Direction the run goes, so the trapeze lies across it. */
  axis: "x" | "z";
  order: number;
}

export interface HangerLayout {
  hangers: Hanger[];
  stats: { hangers: number; rods: number; toBeams: number; toSlab: number; rod: number; longest: number };
}

/** Supports along every horizontal run at the rule's spacing, each rod cut to the structure above it. */
function hangers(ctx: FloorContext, withFire: boolean): HangerLayout {
  const base = baseServices(ctx);
  const runs: { run: Run; spacing: number; trapeze: boolean }[] = [
    ...base.ducts.map((run) => ({ run, spacing: RULES.hangers.duct, trapeze: true })),
    ...base.trays.map((run) => ({ run, spacing: RULES.hangers.tray, trapeze: true })),
    ...base.pipes.map((run) => ({ run, spacing: RULES.hangers.pipe, trapeze: false })),
    ...(withFire ? sprinklerLayout(ctx.id)?.pipes ?? [] : []).map((run) => ({ run, spacing: RULES.hangers.pipe, trapeze: false })),
  ];
  const out: Hanger[] = [];
  let rodLength = 0;
  let longest = 0;
  let rods = 0;
  // Pipes along a run share an offset so parallel lines don't stack their hangers.
  for (const { run, spacing, trapeze } of runs) {
    if (run.axis === "y") continue;
    const n = Math.max(1, Math.round(run.length / spacing));
    const step = run.length / n;
    for (let i = 0; i < n; i++) {
      const t = -run.length / 2 + step * (i + 0.5);
      const x = run.axis === "x" ? run.x + t : run.x;
      const z = run.axis === "z" ? run.z + t : run.z;
      const width = trapeze ? run.w + 0.2 : 0;
      // Both rods of a trapeze must fix: take the lower structure of the two.
      const off = width / 2;
      const a = ctx.structureAbove(run.axis === "x" ? x : x - off, run.axis === "x" ? z - off : z);
      const b = ctx.structureAbove(run.axis === "x" ? x : x + off, run.axis === "x" ? z + off : z);
      const above = a.y <= b.y ? a : b;
      const bottom = run.y - run.h / 2 - (trapeze ? 0.04 : 0);
      const length = above.y - bottom;
      if (length <= 0.05) continue;
      const count = trapeze ? 2 : 1;
      rods += count;
      rodLength += length * count;
      longest = Math.max(longest, length);
      out.push({ x, z, bottom, top: above.y, beam: above.beam, width, axis: run.axis, order: run.order });
    }
  }
  out.sort((p, q) => p.order - q.order);
  const toBeams = out.filter((h) => h.beam).length;
  return {
    hangers: out,
    stats: {
      hangers: out.length,
      rods,
      toBeams,
      toSlab: out.length - toBeams,
      rod: Math.round(rodLength),
      longest: round(longest, 2),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Electrical Automation                                              */
/* ------------------------------------------------------------------ */

export type Phase = "R" | "Y" | "B";
export const PHASE_COLOR: Record<Phase, string> = { R: "#FF4D4D", Y: "#FFD447", B: "#3D8BFF" };

export interface Circuit {
  phase: Phase;
  /** Panel, then each fixture in loop order, at wire height. */
  points: Vec3[];
  order: number;
}

export interface ElectricalLayout {
  fixtures: { x: number; y: number; z: number; circuit: number; order: number }[];
  circuits: Circuit[];
  panels: Vec3[];
  stats: { fixtures: number; circuits: number; perPhase: Record<Phase, number>; wire: number };
}

/**
 * Light panels on a grid clear of columns and cores; "Smart Loop" strings
 * them into circuits in a snake order across each corridor zone, rotating
 * the phase R, Y, B, back to a board at the nearest core.
 */
function electrical(ctx: FloorContext): ElectricalLayout {
  const { fp, spines } = ctx;
  const H = voidHeights(ctx);
  const { across, along, perCircuit } = RULES.electrical;
  const fixtures: ElectricalLayout["fixtures"] = [];
  const zones: { x: number; z: number }[][] = spines.map(() => []);
  const x0 = fp.x - fp.width / 2 + 1.6;
  const x1 = fp.x + fp.width / 2 - 1.6;
  const z0 = fp.z - fp.depth / 2 + 1.6;
  const z1 = fp.z + fp.depth / 2 - 1.6;
  let col = 0;
  for (let x = x0; x <= x1; x += across, col++) {
    const zs: number[] = [];
    for (let z = z0; z <= z1; z += along) zs.push(z);
    // Snake: every other column runs back, so a loop never jumps across the floor.
    if (col % 2) zs.reverse();
    for (const z of zs) {
      if (ctx.blocked(x, z, 0.7)) continue;
      const zone = spines.reduce((best, s, i) => (Math.abs(s - z) < Math.abs(spines[best] - z) ? i : best), 0);
      zones[zone].push({ x, z });
    }
  }
  const circuits: Circuit[] = [];
  const panels: Vec3[] = [];
  const phases: Phase[] = ["R", "Y", "B"];
  const perPhase: Record<Phase, number> = { R: 0, Y: 0, B: 0 };
  let wire = 0;
  zones.forEach((points, zi) => {
    if (!points.length) return;
    // Board on the corridor, at the end nearest a core.
    const spine = spines[zi];
    const left = ctx.orderAt(x0, spine) < ctx.orderAt(x1, spine);
    const panel: Vec3 = [left ? x0 : x1, H.wire, spine - 2.4];
    panels.push(panel);
    for (let i = 0; i < points.length; i += perCircuit) {
      const group = points.slice(i, i + perCircuit);
      const phase = phases[circuits.length % 3];
      perPhase[phase] += group.length;
      const ci = circuits.length;
      const loop: Vec3[] = [panel];
      // Home run along the corridor, then down the loop (right-angle runs, like the plugin draws).
      let prev = panel;
      for (const p of group) {
        const corner: Vec3 = [p.x, H.wire, prev[2]];
        loop.push(corner, [p.x, H.wire, p.z]);
        wire += Math.abs(corner[0] - prev[0]) + Math.abs(p.z - prev[2]);
        prev = [p.x, H.wire, p.z];
        fixtures.push({ x: p.x, y: ctx.ceiling - 0.02, z: p.z, circuit: ci, order: ctx.orderAt(p.x, p.z) });
      }
      circuits.push({ phase, points: loop, order: ci });
    }
  });
  return {
    fixtures,
    circuits,
    panels,
    stats: { fixtures: fixtures.length, circuits: circuits.length, perPhase, wire: Math.round(wire) },
  };
}

/* ------------------------------------------------------------------ */
/* Smart Annotation                                                   */
/* ------------------------------------------------------------------ */

export interface Tag {
  /** Point the leader runs to (world, before any lift). */
  anchor: Vec3;
  /** Element code, e.g. "SA" (supply air). */
  code: string;
  /** Size, e.g. "1200×500". */
  size: string;
  /** Level callout, e.g. "BOD +38.10". */
  level: string;
  tool: ToolId;
}

const mm = (m: number) => Math.round(m * 1000);
const lvl = (m: number) => `${m >= 0 ? "+" : "−"}${Math.abs(m).toFixed(2)}`;

/**
 * Tags for the services on the floor, with their real levels (floor
 * elevation from the model plus the height in the void): bottom of duct,
 * bottom of pipe, bottom of tray, and the clearance under the deepest beam.
 */
function annotation(ctx: FloorContext, withFire: boolean, withLights: boolean): Tag[] {
  const base = baseServices(ctx);
  const H = voidHeights(ctx);
  const tags: Tag[] = [];
  const at = (x: number, y: number, z: number): Vec3 => [x, ctx.elevation + y, z];
  const { fp, spines } = ctx;
  // The real model: the largest run of each main service, with its size and bottom level.
  if (base.real) {
    const real = base.real;
    const tagGroups = ["supply", "return", "exhaust", "chw", "cold", "hot", "drain", "o2", "vac", "trayNormal", "trayEssential", "lcTray"];
    if (withFire) tagGroups.push("sprinkler", "hydrant");
    for (const group of tagGroups) {
      const duct = AIR_GROUPS.has(group);
      const pool = duct ? real.ducts : real.trays.some((r) => r.group === group) ? real.trays : real.pipes;
      const list = pool.filter((r) => r.group === group);
      if (!list.length) continue;
      const biggest = list.reduce((a, b) => (b.w * b.h * Math.min(b.length, 6) > a.w * a.h * Math.min(a.length, 6) ? b : a));
      const tray = pool === real.trays;
      tags.push({
        anchor: at(biggest.x, biggest.y, biggest.z),
        code: GROUP_CODE[group] ?? group,
        size: biggest.round ? `Ø${mm(biggest.w)}` : `${mm(biggest.w)}×${mm(biggest.h)}`,
        level: `${duct ? "BOD" : tray ? "BOT" : "BOP"} ${lvl(ctx.elevation + biggest.y - biggest.h / 2)}`,
        tool: "annotation",
      });
    }
  }
  spines.forEach((spine, i) => {
    const sideX = fp.x + (i % 2 ? 0.22 : -0.22) * fp.width;
    if (!base.real) {
      tags.push({
        anchor: at(sideX, H.ductMain, spine),
        code: "SA",
        size: `${mm(SIZES.ductMain[0])}×${mm(SIZES.ductMain[1])}`,
        level: `BOD ${lvl(ctx.elevation + H.ductMain - SIZES.ductMain[1] / 2)}`,
        tool: "annotation",
      });
    }
    // The real trays, gas and fire lines are tagged above; their stand-ins only until they decode.
    if (base.real) return;
    tags.push({
      anchor: at(sideX + 9, H.tray, spine - 3.2),
      code: "CT",
      size: `${mm(SIZES.tray[0])}×${mm(SIZES.tray[1])}`,
      level: `BOT ${lvl(ctx.elevation + H.tray - SIZES.tray[1] / 2)}`,
      tool: "annotation",
    });
    tags.push({
      anchor: at(sideX - 9, H.medgas, spine - 1.45),
      code: "O₂ · MA · VAC",
      size: "3 lines",
      level: `BOP ${lvl(ctx.elevation + H.medgas - 0.03)}`,
      tool: "annotation",
    });
    if (withFire) {
      tags.push({
        anchor: at(sideX + 18, H.fireMain, spine + 1.6),
        code: "FP",
        size: "Ø160",
        level: `BOP ${lvl(ctx.elevation + H.fireMain - 0.08)}`,
        tool: "annotation",
      });
    }
  });
  const branch = base.real ? null : base.ducts.find((d) => d.axis === "z");
  if (branch) {
    tags.push({
      anchor: at(branch.x, branch.y, branch.z),
      code: "SA",
      size: `${mm(branch.w)}×${mm(branch.h)}`,
      level: `BOD ${lvl(ctx.elevation + branch.y - branch.h / 2)}`,
      tool: "annotation",
    });
  }
  if (withLights) {
    tags.push({
      anchor: at(fp.x, ctx.ceiling, fp.z + fp.depth * 0.3),
      code: "CLG",
      size: "lights 600×1200",
      level: `FFL ${lvl(ctx.elevation + ctx.ceiling)}`,
      tool: "annotation",
    });
  }
  // Quality check: where a duct passes under a beam, the tightest crossing (or a clash).
  const tight = tightestCrossing(ctx);
  if (tight) {
    tags.push({
      anchor: at(tight.x, tight.beam, tight.z),
      code: "BEAM",
      size: `USB ${lvl(ctx.elevation + tight.beam)}`,
      level: tight.gap >= 0 ? `clear ${mm(tight.gap)} mm` : `clash ${mm(-tight.gap)} mm`,
      tool: "annotation",
    });
  }
  // One tag per distinct callout: the podium's two corridors repeat some.
  const seen = new Set<string>();
  return tags.filter((t) => {
    const key = `${t.code}|${t.size}|${t.level}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every duct segment crossing under a beam: the smallest gap between duct top and beam underside. */
function tightestCrossing(ctx: FloorContext): { x: number; z: number; beam: number; gap: number } | null {
  let best: { x: number; z: number; beam: number; gap: number } | null = null;
  for (const d of baseServices(ctx).ducts) {
    if (d.axis === "y") continue;
    const hx = d.axis === "x" ? d.length / 2 : d.w / 2;
    const hz = d.axis === "z" ? d.length / 2 : d.w / 2;
    for (const b of ctx.structure.beams) {
      const x0 = Math.max(d.x - hx, b.x0);
      const x1 = Math.min(d.x + hx, b.x1);
      const z0 = Math.max(d.z - hz, b.z0);
      const z1 = Math.min(d.z + hz, b.z1);
      if (x0 > x1 || z0 > z1) continue;
      const gap = b.bottom - (d.y + d.h / 2);
      if (!best || gap < best.gap) best = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, beam: b.bottom, gap };
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Camera while a tool runs                                           */
/* ------------------------------------------------------------------ */

const FOCUS: Record<ToolId, { dir: Vec3; reach: number }> = {
  sprinkler: { dir: [0.45, 0.85, 0.7], reach: 46 },
  hangers: { dir: [0.75, 0.42, 0.95], reach: 30 },
  electrical: { dir: [0.5, 0.8, 0.8], reach: 46 },
  annotation: { dir: [0.6, 0.7, 0.95], reach: 62 },
};

/** Closer in on part of the floor, from the angle that shows the tool's work best. */
export function toolPreset(id: LevelId, tool: ToolId): HospitalPreset | null {
  const ctx = floorContext(id);
  if (!ctx) return null;
  const { fp, spines } = ctx;
  const spine = spines[spines.length - 1];
  const target: Vec3 = [fp.x + fp.width * 0.12, ctx.elevation + ctx.ceiling, spine];
  const { dir, reach } = FOCUS[tool];
  const len = Math.hypot(...dir);
  return {
    position: [target[0] + (dir[0] / len) * reach, target[1] + (dir[1] / len) * reach, target[2] + (dir[2] / len) * reach],
    target,
    minDistance: 12,
    maxDistance: 300,
  };
}

/* ------------------------------------------------------------------ */
/* Cached entry points                                                */
/* ------------------------------------------------------------------ */

const cache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

export const sprinklerLayout = (id: LevelId): SprinklerLayout | null => {
  const ctx = floorContext(id);
  return ctx ? memo(`s|${id}`, () => sprinkler(ctx)) : null;
};

export const hangerLayout = (id: LevelId, withFire: boolean): HangerLayout | null => {
  const ctx = floorContext(id);
  return ctx ? memo(`h|${id}|${withFire}|${mepRunsNow() ? 1 : 0}`, () => hangers(ctx, withFire)) : null;
};

export const electricalLayout = (id: LevelId): ElectricalLayout | null => {
  const ctx = floorContext(id);
  return ctx ? memo(`e|${id}`, () => electrical(ctx)) : null;
};

export const annotationTags = (id: LevelId, withFire: boolean, withLights: boolean): Tag[] => {
  const ctx = floorContext(id);
  return ctx ? memo(`a|${id}|${withFire}|${withLights}|${mepRunsNow() ? 1 : 0}`, () => annotation(ctx, withFire, withLights)) : [];
};
