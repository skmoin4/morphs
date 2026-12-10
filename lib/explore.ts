/**
 * Explore mode (CLAUDE.md §5 "Explore mode"): timings, framing and the
 * per-frame values shared between the DOM controller and the 3D camera rig.
 * Discrete state (open, exterior/floor/system, plugin, tour) is in the store.
 */
import type { CameraPreset } from "./camera";
import { isPlanPlugin, planFraming } from "./plan";
import type { PluginId } from "./content";
import type { ExploreState } from "./store";

export const exploreFrame = {
  /** Where the camera is flying to; null until explore opens. */
  dest: null as CameraPreset | null,
  /** Bumped for each new destination: the rig then starts from wherever the camera is. */
  seq: 0,
  /** Flight progress 0..1, tweened by the controller (eased there). */
  fly: { t: 1 },
  /** Slow orbit in the exterior state. */
  autoRotate: false,
  /** performance.now() of the last drag / zoom: auto-rotate waits after it. */
  lastOrbit: 0,
};

/** DOM nodes the 3D side positions or the controller animates. */
export const exploreDom = {
  hotspots: {} as Partial<Record<PluginId, HTMLElement | null>>,
  curtain: null as HTMLElement | null,
};

/** Seconds. */
export const FLY = { exterior: 1.8, floor: 1.7, system: 1.5 } as const;
export const LEVEL_FADE = 1.3;
export const BUILD_DURATION: Record<PluginId, number> = {
  smartdesign: 6,
  sprinkler: 4.6,
  hangers: 3.4,
  electrical: 5,
  // Before (tags dropped by hand) then after (each moved onto its rail).
  annotation: 6.4,
  isometric: 6,
  productivity: 6.5,
};
/** Systems a plugin needs on Level 1 before it can run (placed first, quickly, in explore). */
export const PREREQS: Partial<Record<PluginId, readonly PluginId[]>> = {
  annotation: ["sprinkler", "electrical", "hangers"],
  isometric: ["sprinkler"],
};
/** Annotation needs elements to tag: missing systems are placed first at this share of their time. */
export const PREBUILD_SHARE = 0.35;
export const TOUR_HOLD = 2.6;
export const IDLE_RESET_MS = 60_000;
/** Auto-rotate resumes this long after the last drag. */
export const ORBIT_RESUME_MS = 8000;

/**
 * Projection shift per state, so the subject is never under the HUD or the
 * panel: system panel sits right on landscape, as a bottom sheet on portrait.
 */
export function exploreOffset(
  width: number,
  height: number,
  state: ExploreState,
  plugin: PluginId | null = null,
  planView = true,
): [number, number] {
  const portrait = width / height < 1 || width < 768;
  if (state === "system") {
    if (planView && isPlanPlugin(plugin)) {
      const { offX, offY } = planFraming(width, height, "explore");
      return [offX, offY];
    }
    // Annotation's 3D label rails stand tall: keep them clear of the HUD on portrait.
    const lift = plugin === "annotation" ? 0.14 : 0.24;
    return portrait ? [0, height * lift] : [Math.min(230, width * 0.15), 0];
  }
  if (state === "floor") return portrait ? [0, height * 0.06] : [0, 0];
  return portrait ? [0, height * 0.1] : [-Math.min(170, width * 0.11), 0];
}
