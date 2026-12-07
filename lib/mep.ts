/**
 * Level 1 services layout, in metres, floor-local (Level 1 slab top = 0).
 * Single source for the 3D systems, hotspots and stats (CLAUDE.md §10, ported
 * from reference/prototype.html).
 */
export type Vec3 = readonly [number, number, number];
export type PhaseId = "R" | "Y" | "B";

export const LEVEL = {
  ceilingY: 2.9,
  /** Underside of the slab above (hanger anchors). */
  slabY: 4,
} as const;

export const DUCTS = {
  main: { x0: -10.5, x1: 10.5, z: -1.5, y: 3.45, width: 1, height: 0.45 },
  branches: { xs: [-7.5, 0, 7.5], z0: -2, z1: -7, y: 3.5, width: 0.5, height: 0.35 },
  diffuser: { z: -6.8, size: 0.62, neck: 0.32 },
} as const;

export const SPRINKLER = {
  main: { x0: -10.5, x1: 10.5, z: 1.5, y: 3.75, radius: 0.07 },
  branches: { xs: [-9, -6, -3, 0, 3, 6, 9], z0: -6, z1: 7, radius: 0.035 },
  headZs: [-5.5, -2.5, 0.5, 3.5, 6.5],
} as const;

export const ELECTRICAL = {
  tray: { x0: -11, x1: 11, z: 5, y: 3.35, width: 0.45, height: 0.1 },
  /** One lighting circuit per column, phases R, Y, B, R. */
  circuits: [
    { x: -10.5, phase: "R" },
    { x: -4.5, phase: "Y" },
    { x: 1.5, phase: "B" },
    { x: 7.5, phase: "R" },
  ] as const satisfies readonly { x: number; phase: PhaseId }[],
  fixtureZs: [4.5, 1.5, -4.5],
  fixture: { width: 0.6, depth: 1.2, y: 2.93 },
  wireY: 3.05,
  /** Wires leave the tray on its inner (−z) side. */
  wireStartZ: 4.78,
} as const;

export const HANGERS = {
  duct: [-9, -6.5, -4, -1.5, 1, 3.5, 6, 8.5],
  pipe: [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5],
  tray: [-9, -6, -3, 0, 3, 6, 9],
} as const;

/** Hangers placed in the scene for the systems that are built. */
export function hangerCount(built: { sprinkler: boolean; electrical: boolean }): number {
  return (
    HANGERS.duct.length +
    (built.sprinkler ? HANGERS.pipe.length : 0) +
    (built.electrical ? HANGERS.tray.length : 0)
  );
}

/**
 * Smart Annotation tags in the 3D view (explore "3D" toggle, and Level 1 once
 * tagged). Each label sits on a rail at (slot, rail.y, rail.z); slots are
 * ordered like the anchors along x so leaders never cross. Text lives in
 * content.ts (annotationTags), same order. The plan view uses lib/plan.ts.
 */
export const TAG_LAYOUT: readonly { anchor: Vec3; rail: 0 | 1; slot: number }[] = [
  { anchor: [-5, 3.45, -1.5], rail: 1, slot: -3.6 },
  { anchor: [0, 3.5, -4.5], rail: 1, slot: 2 },
  { anchor: [7.5, 2.94, -6.8], rail: 1, slot: 7.6 },
  { anchor: [4.5, 3.75, 1.5], rail: 0, slot: 4.6 },
  { anchor: [-6, 3.75, -4], rail: 1, slot: -9.2 },
  { anchor: [-2, 3.45, 5], rail: 0, slot: -1.6 },
  { anchor: [-4.5, 2.96, 1.5], rail: 0, slot: -8.2 },
  { anchor: [9, 3, 6.5], rail: 0, slot: 9.8 },
];

/** Label rails (floor-local): front rail over the sprinkler/tray zone, back rail over the ducts. */
export const TAG_RAILS = [
  { y: 5.2, z: 6.2 },
  { y: 5.8, z: -5.2 },
] as const;
