/**
 * Logo-morph intro: shared timing and the assembly curves used by both the DOM
 * overlay (components/three/intro/LogoMorph.tsx) and the 3D stage
 * (IntroCubes, Building). Whole intro stays under 4 s (PROMPTS.md Phase 3).
 */

/** sessionStorage key: the intro plays once per browser session. */
export const INTRO_SEEN_KEY = "morph-intro-seen";

/**
 * Runs inline in <head> before first paint: marks visits that skip the intro
 * (already seen this session, or reduced motion) so the overlay never flashes.
 */
export const INTRO_HEAD_SCRIPT = `(function(c){c.add('js');try{if(sessionStorage.getItem('${INTRO_SEEN_KEY}')||matchMedia('(prefers-reduced-motion: reduce)').matches)c.add('intro-skip')}catch(e){c.add('intro-skip')}})(document.documentElement.classList)`;

/** Seconds. */
export const INTRO_TIMING = {
  /** Logo stays at least this long, even when everything is cached. */
  minHold: 0.9,
  /** If the 3D stage is not ready by then, skip the morph and just fade. */
  maxWait: 3,
  /** Grid lifts off the logo and lights up. */
  lift: 0.6,
  /** Squares fly from the logo into the building (drives `assembly` 0 → 1). */
  fly: 1.7,
  /** Floors grow without the squares (late-loading stage, after a timeout). */
  assembleOnly: 1.3,
} as const;

/** Per-square flight, in units of the normalised fly progress (0..1). */
export const CUBE_FLIGHT = 0.45;
export const CUBE_FADE = 0.12;

/** When a square bound for `floor` leaves the logo (r is its 0..1 random jitter). */
export function cubeLaunch(floor: number, r: number): number {
  return 0.09 * floor + 0.16 * r;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Floor `index` grows from its slab, bottom floor first. 1 = fully built. */
export function floorAssembly(assembly: number, index: number): number {
  return easeOutCubic(clamp01((assembly - (0.28 + 0.09 * index)) / 0.36));
}

/** Roof and its glowing parapet arrive last. */
export function roofAssembly(assembly: number): number {
  return easeOutCubic(clamp01((assembly - 0.62) / 0.3));
}
