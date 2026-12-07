import type { ProgressInput } from "./types";

export const readProgress = (p: ProgressInput): number => (typeof p === "number" ? p : p.current);

/** Local 0..1 progress of a sub-step that runs from `a` to `b` of the overall build. */
export const seg = (p: number, a: number, b: number): number => Math.min(1, Math.max(0, (p - a) / (b - a)));

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Small overshoot "pop" for placed elements (the only bouncy motion, CLAUDE.md §4). */
export const backOut = (t: number, s = 2.2): number => (t <= 0 ? 0 : 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2);

/** Never exactly 0: keeps matrices invertible (normals) while hidden. */
export const MIN_SCALE = 1e-4;
export const visibleScale = (k: number): number => Math.max(MIN_SCALE, k);
