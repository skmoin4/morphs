/**
 * Camera presets per explore state / plugin, in metres (CLAUDE.md §10).
 * Ported from reference/prototype.html.
 */
import type { PluginId } from "./content";

export type Vec3 = readonly [number, number, number];

export interface CameraPreset {
  position: Vec3;
  target: Vec3;
  /** OrbitControls distance limits once the camera has arrived. */
  minDistance: number;
  maxDistance: number;
  /** Share of the portrait push-back (distanceFactor) to apply; 1 = all of it. For presets already framed wide. */
  portraitScale?: number;
  /**
   * Plan view: straight down on Level 1 (lib/plan.ts). The rigs replace the
   * preset distance with one that fits the drawing to the free screen area.
   */
  plan?: boolean;
}

/** Vertical field of view of the stage camera, degrees. */
export const CAMERA_FOV = 38;

/** Level 1 ceiling in world space: the plane the plan drawing lies on. */
const PLAN_Y = 6.9;
/**
 * Top-down view of Level 1, north (−z) up. The small tilt (≈ 0.03 rad) keeps
 * lookAt well defined and gives the arc in a direction to come from.
 */
const PLAN_VIEW: CameraPreset = {
  position: [0, PLAN_Y + 50, 1.5],
  target: [0, PLAN_Y, 0],
  minDistance: 14,
  maxDistance: 140,
  plan: true,
};

export const CAMERA = {
  exterior: { position: [31, 21, 35], target: [0, 7, 0], minDistance: 22, maxDistance: 80 },
  floor: { position: [18, 23, 22], target: [0, 6.9, 0.5], minDistance: 10, maxDistance: 50 },
} as const satisfies Record<string, CameraPreset>;

export const PLUGIN_CAMERA = {
  // The whole floor from the south-east, high enough to read the CAD plan, low enough to see walls stand.
  smartdesign: { position: [15, 35, 24.5], target: [-0.5, 4.4, -1.5], minDistance: 8, maxDistance: 80 },
  sprinkler: { position: [7, 16, 15], target: [-1.5, 7.2, 1.5], minDistance: 4, maxDistance: 40 },
  // A true isometric direction (35.26° down, 45° round): the model reads like the drawing above it.
  isometric: { position: [21, 33, 21], target: [-1, 10.5, -2], minDistance: 10, maxDistance: 80 },
  // The sheet set floats above Level 1, the warnings below it.
  productivity: { position: [16, 26, 33], target: [0, 10, -1], minDistance: 10, maxDistance: 80 },
  hangers: { position: [-1.2, 9.8, 4.8], target: [-5.5, 7.4, -1], minDistance: 4, maxDistance: 40 },
  // Wires and tags live in plan views in Revit: these two are shown as a drawing.
  electrical: PLAN_VIEW,
  annotation: PLAN_VIEW,
} as const satisfies Record<PluginId, CameraPreset>;

/** The two plan view plugins seen in the 3D model instead (explore "3D" toggle). */
export const MODEL_CAMERA = {
  electrical: { position: [10.5, 14, 15], target: [1.5, 7, 3], minDistance: 4, maxDistance: 40 },
  annotation: { position: [2, 22, 17], target: [0, 6.8, 0], minDistance: 4, maxDistance: 40 },
} as const satisfies Record<"electrical" | "annotation", CameraPreset>;

/** 3D hotspot positions (world space) for each plugin on Level 1. */
export const HOTSPOTS = {
  smartdesign: [-9, 8.3, 5],
  sprinkler: [-3, 8.35, 1.5],
  hangers: [-6.5, 8.55, -1.5],
  electrical: [4.5, 8.25, 5],
  annotation: [9, 8.6, -4],
  isometric: [7, 8.45, 1.5],
  productivity: [1.5, 8.6, -5.5],
} as const satisfies Record<PluginId, Vec3>;

/**
 * Portrait screens need the camera further back so the building fits.
 * Multiplies the camera→target offset (CLAUDE.md §10: 1.5–2.6 on portrait).
 */
export function distanceFactor(aspect: number): number {
  if (aspect < 0.6) return 2.6;
  if (aspect < 0.8) return 2;
  if (aspect < 1) return 1.5;
  return 1;
}

/** Camera position for a preset after applying the aspect-based distance factor. */
export function framedPosition(preset: CameraPreset, aspect: number): Vec3 {
  const f = 1 + (distanceFactor(aspect) - 1) * (preset.portraitScale ?? 1);
  const [px, py, pz] = preset.position;
  const [tx, ty, tz] = preset.target;
  return [tx + (px - tx) * f, ty + (py - ty) * f, tz + (pz - tz) * f];
}
