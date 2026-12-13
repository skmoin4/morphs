/**
 * Structure tab: the construction sequence (4D) and the section cuts.
 * The order is ILLUSTRATIVE (bottom-up, level by level, the usual frame
 * sequence), not the project's programme: no dates or durations are shown.
 * TODO(client): swap for the contractor's programme if they share one.
 */
import { LEVELS, ROOF_Y, type HospitalPreset, type LevelId, type Zone } from "./hospital";
import { MODEL_LEVELS, MODEL_QUANTITIES } from "./hospitalModel";

/** Steps in the sequence: every level, then the roof. */
export const BUILD_STEPS = LEVELS.length + 1;

/** Seconds the full sequence takes when played. */
export const BUILD_SECONDS = 22;

/** Within one level: slab poured, then walls and columns rise, then the beams (shares of the step). */
export const PHASE = {
  slab: [0, 0.38],
  vertical: [0.26, 0.74],
  beam: [0.58, 1],
} as const;

/** Progress 0..1 of a phase window from a level's own progress. */
export function phaseOf(local: number, [a, b]: readonly [number, number]): number {
  return Math.min(1, Math.max(0, (local - a) / (b - a)));
}

export interface BuildFront {
  /** Index into LEVELS, or LEVELS.length for the roof. */
  index: number;
  /** Progress through that step, 0..1. */
  local: number;
  /** The level being built, or null for the roof / when complete. */
  id: LevelId | null;
  zone: Zone | "roof" | "done";
  /** Height of the working deck, m (crane hook, camera). */
  y: number;
}

/** Where the sequence is at a progress 0..1. */
export function buildFront(t: number): BuildFront {
  const f = Math.min(1, Math.max(0, t)) * BUILD_STEPS;
  if (f >= BUILD_STEPS) return { index: BUILD_STEPS - 1, local: 1, id: null, zone: "done", y: ROOF_Y };
  const index = Math.floor(f);
  const local = f - index;
  if (index >= LEVELS.length) return { index, local, id: null, zone: "roof", y: ROOF_Y };
  const level = LEVELS[index];
  return { index, local, id: level.id, zone: level.zone, y: level.elevation + local * level.height };
}

/** Footprint of everything, for the section planes and their frames. */
export const MODEL_EXTENT = (() => {
  const e = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const l of MODEL_LEVELS) {
    e.x0 = Math.min(e.x0, l.plate.x0);
    e.x1 = Math.max(e.x1, l.plate.x1);
    e.z0 = Math.min(e.z0, l.plate.z0);
    e.z1 = Math.max(e.z1, l.plate.z1);
  }
  return { ...e, y0: LEVELS[0].elevation, y1: ROOF_Y + 8 };
})();

/** Section A-A: a vertical cut travelling front (+Z) to back; 0 = no cut. */
export function sectionZ(cut: number): number {
  const { z0, z1 } = MODEL_EXTENT;
  return z1 + 1 - cut * (z1 - z0 + 2);
}

/** Plan cut: a horizontal cut travelling down from the roof; 0 = no cut. */
export function planY(cut: number): number {
  const { y0, y1 } = MODEL_EXTENT;
  return y1 - cut * (y1 - y0);
}

/** The level a plan cut sits in (for its readout). */
export function levelAtY(y: number): LevelId | null {
  for (let i = LEVELS.length - 1; i >= 0; i--) if (y >= LEVELS[i].elevation) return LEVELS[i].id;
  return null;
}

/** Structure tab camera: the whole frame, basements and crane in view. */
export const STRUCTURE_PRESET: HospitalPreset = {
  // Opens on the whole frame (the sequence plays on demand): back far enough for the tower.
  position: [236, 121, 288],
  target: [14, 47, 2],
  minDistance: 70,
  maxDistance: 560,
};

/** Tower crane: outside the podium on the +X side, jib over the tower. */
export const CRANE = { x: 54, z: 10, jib: 62, counter: 18, minHeight: 34, aboveDeck: 12 } as const;

/* ------------------------------------------------------------------ */
/* Quantities (measured from the model's solids by the converter)     */
/* ------------------------------------------------------------------ */

/** Concrete grades as shown: the model's grades, precast, and elements with no grade set. */
export const GRADES = ["30 MPa", "35 MPa", "40 MPa", "50 MPa", "precast", "unset"] as const;
export type Grade = (typeof GRADES)[number];

export const GRADE_COLOR: Record<Grade, string> = {
  "30 MPa": "#006898",
  "35 MPa": "#1ba3e0",
  "40 MPa": "#6fe3ff",
  "50 MPa": "#ffb547",
  precast: "#9fb3c1",
  unset: "#4a5862",
};

function gradeOf(raw: string): Grade {
  if (/precast/i.test(raw)) return "precast";
  return (GRADES as readonly string[]).includes(raw) ? (raw as Grade) : "unset";
}

export interface Quantities {
  /** Concrete, m³. */
  volume: number;
  /** Slab top surface, m². */
  area: number;
  /** On this level (a column through several levels counts on each). */
  columns: number;
  /** Elements, each once (running totals). */
  columnElements: number;
  beams: number;
  /** Concrete by grade, m³, in GRADES order. */
  grades: number[];
}

const zero = (): Quantities => ({
  volume: 0,
  area: 0,
  columns: 0,
  columnElements: 0,
  beams: 0,
  grades: GRADES.map(() => 0),
});

function quantitiesOf(id: string): Quantities {
  const q = MODEL_QUANTITIES[id];
  const out = zero();
  if (!q) return out;
  out.volume = Object.values(q.volume).reduce((a, b) => a + b, 0);
  out.area = q.slabArea;
  out.columns = q.count.column;
  out.columnElements = q.hosted.column;
  out.beams = q.hosted.beam;
  for (const [raw, v] of Object.entries(q.grades)) out.grades[GRADES.indexOf(gradeOf(raw))] += v;
  return out;
}

/** Each step of the sequence (levels, then the roof), and the running totals before it. */
const STEP_Q: readonly Quantities[] = [...LEVELS.map((l) => quantitiesOf(l.id)), quantitiesOf("roof")];
const BEFORE: readonly Quantities[] = STEP_Q.reduce<Quantities[]>(
  (acc, q, i) => {
    const prev = acc[i];
    acc.push({
      volume: prev.volume + q.volume,
      area: prev.area + q.area,
      columns: prev.columns + q.columns,
      columnElements: prev.columnElements + q.columnElements,
      beams: prev.beams + q.beams,
      grades: prev.grades.map((g, k) => g + q.grades[k]),
    });
    return acc;
  },
  [zero()],
);

/** What is in place at a sequence progress 0..1 (the level going up counts by its progress). */
export function quantitiesAt(t: number, out: Quantities = zero()): Quantities {
  const f = buildFront(t);
  const done = f.zone === "done";
  const base = BEFORE[done ? BUILD_STEPS : f.index];
  const step = done ? zero() : STEP_Q[f.index];
  const k = done ? 0 : f.local;
  out.volume = base.volume + step.volume * k;
  out.area = base.area + step.area * k;
  out.columns = base.columns + Math.floor(step.columns * k);
  out.columnElements = base.columnElements + Math.floor(step.columnElements * k);
  out.beams = base.beams + Math.floor(step.beams * k);
  for (let i = 0; i < GRADES.length; i++) out.grades[i] = base.grades[i] + step.grades[i] * k;
  return out;
}

/** The whole frame. */
export const QUANTITY_TOTAL: Quantities = BEFORE[BUILD_STEPS];

/** One level's quantities (level card). */
export const levelQuantities = (id: LevelId): Quantities => STEP_Q[LEVELS.findIndex((l) => l.id === id)] ?? zero();

/** "79,872" style figures for the panels. */
export const formatQuantity = (n: number): string => Math.round(n).toLocaleString("en-US");
