import { MeshStandardMaterial, type Mesh } from "three";
import { LEVELS, levelIndex, makeDaylight, TIME_START, type LevelId } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";

/** Height a storey drops in from during the opening build-up, m. */
export const INTRO_DROP = 14;

/**
 * Per-frame state of the hospital scene, shared by its components. Mutable on
 * purpose: written in useFrame (Daylight first, then Building), never React state.
 */
export const scene3d = {
  /** Displayed time of day (eases towards the slider value). */
  time: TIME_START,
  light: makeDaylight(),
  /** Current lift of each level (index as LEVELS), metres. */
  lift: LEVELS.map(() => 0),
  /** Current fade of each level, 0 = solid, 1 = gone. */
  fade: LEVELS.map(() => 0),
  /** Ground fade (opened basement): 0 = solid, 1 = see-through. */
  groundFade: 0,
  /** MEP x-ray: facade see-through, schematic on, 0..1. */
  xray: 0,
  /** Patient journey: the building goes see-through (no schematic), 0..1. */
  ghost: 0,
  /** Structure tab: the skins go, the real frame stands alone, 0..1. */
  frame: 0,
  /** Construction sequence as displayed (eases towards hospitalFrame.build), 0..1. */
  build4d: 1,
  /** Build progress of the opened floor's services, 0..1. */
  build: 0,
  /** Opening build-up, 0..1: storeys assemble bottom to top. */
  intro: 0,
  /** Eased build-up of each level's real frame, 0 = not there yet, 1 = in place. */
  grow: LEVELS.map(() => 0),
  /**
   * Opening build-up, second half: the illustrative facade wraps each level's
   * real frame, 0 = bare structure, 1 = clad. The IFC frame shows until then.
   */
  wrap: LEVELS.map(() => 0),
  /** Geometry moved this frame (the sun's shadow map needs a refresh). */
  moved: false,
  /** The opened floor's plan cut, world y (1e6: no cut), and how far it has come in, 0..1. */
  cutY: 1e6,
  cutOn: 0,
  /** Level (index as LEVELS) whose real interior is on screen, or -1. */
  interior: -1,
  /** That interior's rooms take the pointer (its storey's pick volume steps aside). */
  roomsLive: false,
};

/** The illustrative skins, site extras and roof life are off (structure tab, IFC view). */
export const skinsOff = () => scene3d.frame > 0.5;

/** How see-through the building is right now (MEP x-ray or the patient journey). */
export const seeThrough = () => Math.max(scene3d.xray, scene3d.ghost);

/** The level whose floors above are lifted, if any: floors tab, or a basement department. */
export function openedLevel(): LevelId | null {
  const { mode, level } = useHospitalStore.getState();
  if (!level) return null;
  if (mode === "floors") return level;
  if (mode === "departments" && levelIndex(level) < levelIndex("P0")) return level;
  return null;
}

/**
 * Sets a mesh's emissive intensity through the mesh. Materials are memoised
 * in the components, so per-frame writes go through here, never in render.
 */
export function setEmissive(mesh: Mesh | null | undefined, intensity: number) {
  const m = mesh?.material;
  if (m instanceof MeshStandardMaterial) m.emissiveIntensity = intensity;
}

/** World height of the tower roof deck right now (lift and build-up included). */
export function towerRoofY(roofY: number): number {
  const top = LEVELS.length - 1;
  return roofY + scene3d.lift[top] + (1 - scene3d.grow[top]) * INTRO_DROP;
}
