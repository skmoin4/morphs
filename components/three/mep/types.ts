import type { ProgressRef } from "@/lib/stage";

/**
 * Build progress: a plain number (leva, tests) or a ref read every frame
 * (scroll / explore tweens write stageFrame.mep.*.current, no React renders).
 */
export type ProgressInput = number | ProgressRef;

/** Every MEP system exposes its build animation as a single 0..1 progress value. */
export interface MepBuildProps {
  /** 0 = nothing placed, 1 = fully built. */
  progress: ProgressInput;
}
