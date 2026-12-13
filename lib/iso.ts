/**
 * Isometric demo (Export ISO) on Level 1, floor-local metres: the sprinkler
 * main and two of its branch lines, the same pipes the Sprinkler chapter
 * built (lib/mep.ts). The 3D traces the run, then the drawing draws it in the
 * same order, so the 3D and the sheet always tell the same story. It follows
 * the current sprinkler layout (design rules, lib/mep.ts).
 * Plain numbers, no three.js: the 3D, the SVG and the counter share them.
 */
import { derive } from "./level1";
import { SPRINKLER, type Level1 } from "./mep";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

export type P3 = readonly [number, number, number];

const { main, headY: HEAD_Y } = SPRINKLER;

export type IsoKind = "main" | "branch" | "drop";

export interface IsoSegment {
  kind: IsoKind;
  from: P3;
  to: P3;
  /** Which trace step it belongs to (0 main, then branch / drops per line). */
  step: number;
}

export interface IsoModel {
  /** The two branch lines on the drawing (nearest x = −3 and x = 3 on the current layout). */
  branchXs: readonly [number, number];
  /** In trace order: the main, then per branch line its two halves and its drops. */
  segments: readonly IsoSegment[];
  tees: readonly P3[];
  caps: readonly P3[];
  heads: readonly P3[];
  /** Heads on each drawn branch. */
  headsPerBranch: number;
  /** Bill of materials, from the model (sizes match the plan tags, "SP main Ø65", "SP branch Ø25"). */
  bom: readonly { size: string; qty: string }[];
}

/** Two trace steps per branch line (the branch, then its drops), after the main. */
const STEPS = 1 + 2 * 2;

const len = (s: IsoSegment) => Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);

/** The isometric of the current sprinkler layout: the main and two of its branch lines. */
export const isoModel = derive((L: Level1): IsoModel => {
  const { branchXs: all, z0, z1, heads: placed } = L.sprinkler;
  const pick = (x: number, not?: number) =>
    all.filter((b) => b !== not).reduce((best, b) => (Math.abs(b - x) < Math.abs(best - x) ? b : best), Infinity);
  const left = pick(-3);
  const right = pick(3, left);
  const branchXs = [Math.min(left, right), Math.max(left, right)] as const;
  const headZs = (x: number) =>
    placed
      .filter((h) => h.x === x)
      .map((h) => h.z)
      .sort((a, b) => a - b);

  const segments: IsoSegment[] = [
    { kind: "main", from: [main.x0, main.y, main.z], to: [main.x1, main.y, main.z], step: 0 },
    ...branchXs.flatMap((x, b): IsoSegment[] => [
      { kind: "branch", from: [x, main.y, main.z], to: [x, main.y, z0], step: 1 + 2 * b },
      { kind: "branch", from: [x, main.y, main.z], to: [x, main.y, z1], step: 1 + 2 * b },
      ...headZs(x).map((z) => ({ kind: "drop" as const, from: [x, main.y, z] as P3, to: [x, HEAD_Y, z] as P3, step: 2 + 2 * b })),
    ]),
  ];
  const tees = branchXs.map((x): P3 => [x, main.y, main.z]);
  const caps = branchXs.flatMap((x): P3[] => [
    [x, main.y, z0],
    [x, main.y, z1],
  ]);
  const heads = branchXs.flatMap((x) => headZs(x).map((z): P3 => [x, HEAD_Y, z]));
  const total = (kinds: IsoKind[]) => segments.filter((s) => kinds.includes(s.kind)).reduce((sum, s) => sum + len(s), 0);
  return {
    branchXs,
    segments,
    tees,
    caps,
    heads,
    headsPerBranch: heads.length / 2,
    bom: [
      { size: "DN65", qty: `${total(["main"]).toFixed(1)} m` },
      { size: "DN25", qty: `${total(["branch", "drop"]).toFixed(1)} m` },
      { size: "65 × 25", qty: String(tees.length) },
      { size: L.sprinkler.k, qty: String(heads.length) },
      { size: "DN25", qty: String(caps.length) },
    ],
  };
});

/** BOM lines on the sheet (fixed: the rows are the same for every layout). */
export const ISO_BOM_ROWS = 5;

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
export const ISO_BOM_TIMES: readonly number[] = Array.from({ length: ISO_BOM_ROWS }, (_, i) => bomRowWindow(i)[0] + 0.02);
