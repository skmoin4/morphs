/**
 * Per-frame values shared between DOM and the 3D stage. Plain mutable object on
 * purpose: these change every frame / pointer move and must never trigger React renders.
 */

/** A lifted logo square at the moment it hands over from DOM to 3D (CSS px, viewport). */
export interface IntroCellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A progress value read every frame (React-ref shaped, so components can take one as a prop). */
export interface ProgressRef {
  current: number;
}

/**
 * Who drives the stage camera and the building state:
 * scroll (hero, story, chapters), explore (full-screen explorer) or dev (leva preview).
 */
export type CameraMode = "scroll" | "explore" | "dev";

export const stageFrame = {
  /** Pointer in normalised device coords (-1..1), updated on pointermove. */
  pointer: { x: 0, y: 0 },
  /** 0 at the top of the hero, 1 once the hero has scrolled out. */
  heroProgress: 0,
  /** Scroll story (dive → exploded floors → Level 1), 0..1. */
  storyProgress: 0,
  /** One 0..1 per plugin chapter, in CHAPTER_ORDER: the section scrolling in (camera move). */
  chapterApproach: [0, 0, 0, 0, 0, 0, 0],
  /** One 0..1 per plugin chapter, in CHAPTER_ORDER: the pinned build. */
  chapterProgress: [0, 0, 0, 0, 0, 0, 0],
  /** Smoothed camera drift per chapter, -1..1 (lib/journey.ts chapterDrift), written by ScrollDriver. */
  chapterDrift: [-1, -1, -1, -1, -1, -1, -1],
  /** Smoothed journey position for the camera (lib/journey.ts), written by ScrollDriver. */
  journey: 0,
  /**
   * Building assembly, 0 = only the site, 1 = complete. Stays 1 unless the
   * intro plays (kiosk and returning visitors never see it below 1).
   */
  assembly: 1,
  intro: {
    /** The 3D squares are live (they replace the DOM squares). */
    active: false,
    /** Screen rects of the logo squares at hand-over. Bumping `seq` re-reads them. */
    cells: [] as IntroCellRect[],
    seq: 0,
    /** Normalised flight progress 0..1 (see lib/intro.ts). */
    fly: 0,
    /** Hero camera: 0 = intro pose (closer, swung round), 1 = settled hero pose. */
    camera: 1,
  },
  /** Plugin build progress 0..1, driven by scroll chapters / explore tweens. */
  mep: {
    smartdesign: { current: 0 },
    sprinkler: { current: 0 },
    hangers: { current: 0 },
    electrical: { current: 0 },
    annotation: { current: 0 },
    isometric: { current: 0 },
    productivity: { current: 0 },
  } satisfies Record<string, ProgressRef>,
  /** Upper floors (Level 2, 3, roof) lifted away: 0 = in place, 1 = gone. */
  lift: 0,
  /** Exploded axonometric: storeys pulled apart vertically, 0..1. */
  explode: 0,
  /** Work light over the Level 1 ceiling void, 0..1. */
  work: 0,
  /**
   * Scroll story X-ray (components/three/scene/XRay.tsx): the scanner sweep that
   * turns the facade into a blueprint wireframe (enter), then the one that
   * restores it (exit). Each 0..1; only read in the scroll camera mode.
   */
  xray: { enter: 0, exit: 0 },
  /**
   * Plan view (components/three/plan/PlanView.tsx), written there each frame:
   * `sheet` is how far the drawing has replaced the 3D services (0..1);
   * `electrical` / `annotation` are which drawing shows (they sum to ≤ 1).
   */
  plan: { sheet: 0, electrical: 0, annotation: 0 },
  /**
   * How present each "staged" chapter's scene is, 0..1: it rises as the
   * chapter is reached and falls as the next one is (or explore leaves it).
   * - smartdesign: Level 1 opened up (ceiling and services rolled back,
   *   lit interior sunk) so the walls rise on the bare slab;
   * - isometric: the traced pipe run and the isometric sheet;
   * - productivity: the warning markers and the sheet set.
   * Written by ScrollDriver (scroll), MepLevel's Presence (explore) or MepDev (dev).
   */
  presence: { smartdesign: 0, isometric: 0, productivity: 0 },
  cameraMode: "scroll" as CameraMode,
  /** Where the camera is looking (world), written by whichever rig drives it. */
  lookAt: { x: 0, y: 7, z: 0 },
};
