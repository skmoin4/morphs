/**
 * Isometric demo (Export ISO) on Level 1, floor-local metres: the sprinkler
 * main and two of its branch lines, the same pipes the Sprinkler chapter
 * built (lib/mep.ts). The 3D traces the run, then the drawing draws it in the
 * same order, so the 3D and the sheet always tell the same story.
 * Plain numbers, no three.js: the 3D, the SVG and the counter share them.
 */
import { SPRINKLER } from "./mep";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

export type P3 = readonly [number, number, number];

const { main, branches, headZs } = SPRINKLER;
/** Heads hang from the branch to the ceiling (as in components/three/mep/Sprinkler.tsx). */
const HEAD_Y = 2.9;
/** The two branch lines on the drawing. */
export const ISO_BRANCH_XS = [-3, 3] as const;

export type IsoKind = "main" | "branch" | "drop";

export interface IsoSegment {
  kind: IsoKind;
  from: P3;
  to: P3;
  /** Which trace step it belongs to (0 main, then branch / drops per line). */
  step: number;
}

/** In trace order: the main, then per branch line its two halves and its drops. */
export const ISO_SEGMENTS: readonly IsoSegment[] = [
  { kind: "main", from: [main.x0, main.y, main.z], to: [main.x1, main.y, main.z], step: 0 },
  ...ISO_BRANCH_XS.flatMap((x, b): IsoSegment[] => [
    { kind: "branch", from: [x, main.y, main.z], to: [x, main.y, branches.z0], step: 1 + 2 * b },
    { kind: "branch", from: [x, main.y, main.z], to: [x, main.y, branches.z1], step: 1 + 2 * b },
    ...headZs.map((z) => ({ kind: "drop" as const, from: [x, main.y, z] as P3, to: [x, HEAD_Y, z] as P3, step: 2 + 2 * b })),
  ]),
];
const STEPS = 1 + 2 * ISO_BRANCH_XS.length;

export const ISO_TEES: readonly P3[] = ISO_BRANCH_XS.map((x) => [x, main.y, main.z]);
export const ISO_CAPS: readonly P3[] = ISO_BRANCH_XS.flatMap((x) => [
  [x, main.y, branches.z0] as P3,
  [x, main.y, branches.z1] as P3,
]);
export const ISO_HEADS: readonly P3[] = ISO_BRANCH_XS.flatMap((x) => headZs.map((z) => [x, HEAD_Y, z] as P3));

const len = (s: IsoSegment) => Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
const total = (kinds: IsoKind[]) =>
  ISO_SEGMENTS.filter((s) => kinds.includes(s.kind)).reduce((sum, s) => sum + len(s), 0);

/** Bill of materials, from the model (sizes match the plan tags, "SP main Ø65", "SP branch Ø25"). */
export const ISO_BOM: readonly { size: string; qty: string }[] = [
  { size: "DN65", qty: `${total(["main"]).toFixed(1)} m` },
  { size: "DN25", qty: `${total(["branch", "drop"]).toFixed(1)} m` },
  { size: "65 × 25", qty: String(ISO_TEES.length) },
  { size: "K80", qty: String(ISO_HEADS.length) },
  { size: "DN25", qty: String(ISO_CAPS.length) },
];

/* ---------- Isometric projection ---------- */

const C30 = Math.cos(Math.PI / 6);
const S30 = Math.sin(Math.PI / 6);
/**
 * Seen from the south-east like the 3D camera: +x runs right-down, +z
 * left-down, +y up. Drawing units are metres (the SVG scales them).
 */
export const isoProject = ([x, y, z]: P3): [number, number] => [(x - z) * C30, (x + z) * S30 - y];

/* ---------- Build timeline (progress p) ---------- */

/** The 3D trace runs along the pipes in step order. */
export const ISO_TRACE = [0.02, 0.3] as const;
/** The sheet rises off the ceiling and turns to face the camera. */
export const ISO_SHEET = [0.06, 0.32] as const;
/** The drawing draws in, same order as the trace. */
export const ISO_DRAW = [0.32, 0.6] as const;
export const ISO_DIMS = [0.56, 0.68] as const;
export const bomRowWindow = (i: number) => [0.64 + 0.05 * i, 0.68 + 0.05 * i] as const;
export const ISO_STAMP = [0.9, 0.96] as const;

/** Local 0..1 of segment i inside a window that runs the steps one after another. */
export function stepT(p: number, window: readonly [number, number], step: number): number {
  const [a, b] = window;
  const d = (b - a) / STEPS;
  return seg(p, a + d * step, a + d * (step + 1));
}
/** When the step's fittings land (end of that step). */
export const stepEnd = (window: readonly [number, number], step: number) =>
  window[0] + ((window[1] - window[0]) / STEPS) * (step + 1);

/** BOM lines filled at build progress p (the chapter counter). */
export const ISO_BOM_TIMES: readonly number[] = ISO_BOM.map((_, i) => bomRowWindow(i)[0] + 0.02);
