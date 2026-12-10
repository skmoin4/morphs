/**
 * The scroll journey (CLAUDE.md §5.3–5.4): hero → dive → exploded floors →
 * Level 1 → seven plugin chapters. Every 3D value is a pure function of the
 * sections' scroll progress, so scrolling back up (or jumping by anchor)
 * always lands in the same state: no stored tweens, no jumps.
 */
import { CAMERA, PLUGIN_CAMERA, type CameraPreset } from "./camera";
import type { PluginId } from "./content";

/** A project's order: the model from the CAD plan first, then the services, then the drawings and sheets. */
export const CHAPTER_ORDER: readonly PluginId[] = [
  "smartdesign",
  "sprinkler",
  "hangers",
  "electrical",
  "annotation",
  "isometric",
  "productivity",
];

/**
 * Pin lengths in viewport heights. Mobile gets shorter pins (PROMPTS.md Phase 5).
 * Each chapter also has its approach (one viewport as it scrolls in), which
 * carries the camera move, so the pin itself is all build.
 */
export const PIN = {
  story: { desktop: 2.6, mobile: 1.6 },
  chapter: { desktop: 1.5, mobile: 1.1 },
} as const;

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Local 0..1 of a step running from a to b. */
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/* ---------- Story section (progress s) ---------- */

// Back to back, with no long holds: every stretch of the pin moves something.
/** Camera: 0→1 reaches the exploded axonometric, 1→2 settles on Level 1. */
export const storyCamera = (s: number) => (s < 0.44 ? seg(s, 0, 0.42) : 1 + seg(s, 0.44, 0.96));
/** Floors separate, then close up again as the upper floors lift away. */
export const storyExplode = (s: number) => seg(s, 0.04, 0.4) - seg(s, 0.46, 0.86);
export const storyLift = (s: number) => seg(s, 0.44, 0.9);
export const storyWork = (s: number) => seg(s, 0.52, 0.96);
/**
 * X-ray: a scanner sweeps through the exploded building and turns it into a
 * see-through blueprint, holds, then a second sweep restores it before the
 * upper floors start to fade (storyLift reaches its fade at s ≈ 0.58).
 */
export const storyXray = (s: number) => ({ enter: seg(s, 0.1, 0.3), exit: seg(s, 0.38, 0.56) });

/* ---------- Plugin chapters (progress c) ---------- */

/*
 * Each chapter has two scroll ranges:
 *   approach a: 0→1 while the section scrolls in (previous one scrolls out),
 *               the camera travels to the plugin's preset;
 *   pin c:      0→1 while pinned, scroll builds the system, the camera drifts.
 */
/** Build window of the pin; the short tail holds the finished system. */
export const CHAPTER_BUILD = [0.02, 0.86] as const;
export const chapterBuild = (c: number) => seg(c, ...CHAPTER_BUILD);
/** Camera drift across the pin, -1 → 1 (see CameraRig), so the view never stands still. */
export const chapterDrift = (c: number) => clamp01(c) * 2 - 1;

/**
 * Journey position j: 0 hero, 1 end of hero push-in, 2 exploded view,
 * 3 Level 1, 4..10 the plugin presets. Monotonic in scroll by construction.
 */
export function journeyPosition(hero: number, story: number, approaches: readonly number[]): number {
  return hero + storyCamera(story) + approaches.reduce((sum, a) => sum + clamp01(a), 0);
}

/** Exploded axonometric: higher than the hero, swung round, whole stretched building in frame. */
export const AXO_PRESET: CameraPreset = {
  position: [58, 56, 39],
  target: [0, 11.5, 0],
  minDistance: 20,
  maxDistance: 110,
  portraitScale: 0.5,
};

/**
 * The explore presets (CLAUDE.md §10) frame a system for a narrow side panel;
 * the scroll story has a wide copy column, so it pulls the camera back a bit.
 */
function widen(preset: CameraPreset, k: number): CameraPreset {
  const [px, py, pz] = preset.position;
  const [tx, ty, tz] = preset.target;
  return { ...preset, position: [tx + (px - tx) * k, ty + (py - ty) * k, tz + (pz - tz) * k] };
}
// Hangers are thin rods: their camera stays closest so each one reads as it lands.
// Plan views (electrical, annotation) are fitted to the screen by the rig instead.
const SCROLL_WIDEN: Partial<Record<PluginId, number>> = { smartdesign: 1.07, sprinkler: 1.35, hangers: 0.98, isometric: 1.12, productivity: 1.16 };

function chapterPreset(id: PluginId): CameraPreset {
  const preset: CameraPreset = PLUGIN_CAMERA[id];
  return preset.plan ? preset : widen(preset, SCROLL_WIDEN[id] ?? 1.3);
}

/**
 * How present a staged chapter's scene is (stageFrame.presence) from the
 * smoothed approaches of its own chapter and of the one after it.
 */
export function chapterPresence(approach: number, nextApproach: number): number {
  const s = (t: number) => t * t * (3 - 2 * t);
  return s(seg(approach, 0.2, 0.85)) * (1 - s(seg(nextApproach, 0.05, 0.6)));
}

/** Fixed keyframes from j = 2 on (j < 2 starts from the live hero orbit). */
export const KEYFRAMES: readonly CameraPreset[] = [
  AXO_PRESET,
  widen(CAMERA.floor, 1.3),
  ...CHAPTER_ORDER.map(chapterPreset),
];
