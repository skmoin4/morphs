/**
 * Patient journey (/hospital): one patient's route through the building, from
 * the ambulance bay to emergency, imaging, theatres, intensive care and a
 * ward. The departments and their levels come from the model (lib/hospital.ts);
 * the corridors and lifts the route takes are ILLUSTRATIVE, like the massing.
 *
 * Copy lives in lib/content.ts (`hospital.journey`).
 */
import { CurvePath, LineCurve3, Vector3 } from "three";
import { deptAccent, FOOTPRINT, levelById, type DeptId, type HospitalPreset, type LevelId, type Vec3 } from "./hospital";

export type JourneyStepId = "arrival" | "emergency" | "imaging" | "theatres" | "icu" | "ward" | "summary";

export interface JourneyStep {
  id: JourneyStepId;
  /** Department the step stops at (its level glows), if any. */
  dept: DeptId | null;
  level: LevelId | null;
}

export const JOURNEY: readonly JourneyStep[] = [
  { id: "arrival", dept: null, level: null },
  { id: "emergency", dept: "emergency", level: "P1" },
  { id: "imaging", dept: "imaging", level: "P5" },
  { id: "theatres", dept: "theatres", level: "P6" },
  { id: "icu", dept: "icu", level: "FL10" },
  { id: "ward", dept: "inpatient", level: "FL19" },
  { id: "summary", dept: null, level: null },
];

/** Ambulance red for the arrival; every other stop takes its department's colour. */
const ARRIVAL_ACCENT = "#FF4D4D";
export const stepAccent = (i: number): string => {
  const dept = JOURNEY[i]?.dept;
  return dept ? deptAccent(dept) : ARRIVAL_ACCENT;
};

/** Seconds each step holds while the journey plays by itself. */
export const JOURNEY_STEP_SECONDS = 7;

/** Height of the route above each floor, m (about head height). */
const ABOVE_FLOOR = 1.6;
const y = (id: LevelId) => levelById(id).elevation + ABOVE_FLOOR;
const ground = 0.6;
/** Ambulance bay under the emergency canopy (Life.tsx drop-off). */
const BAY_Z = FOOTPRINT.podium.depth / 2 + 11;

/**
 * Corners of the route, in order, and which of them are the stops (index into
 * JOURNEY). Lifts are the vertical runs, just south of the tower cores (the
 * structural model's, at the back of the tower); corridors run between them.
 */
const LIFT_Z = 8;
const CORNERS: readonly { p: Vec3; stop?: number }[] = [
  { p: [30, ground, BAY_Z], stop: 0 },
  { p: [30, ground, 30] },
  { p: [22, ground, 30] },
  { p: [22, y("P1"), 30] },
  { p: [14, y("P1"), 30], stop: 1 },
  { p: [10, y("P1"), 30] },
  { p: [10, y("P1"), LIFT_Z] },
  { p: [10, y("P5"), LIFT_Z] },
  { p: [-26, y("P5"), LIFT_Z] },
  { p: [-26, y("P5"), 24], stop: 2 },
  { p: [-26, y("P6"), 24] },
  { p: [4, y("P6"), 24], stop: 3 },
  { p: [4, y("P6"), LIFT_Z] },
  { p: [-4.5, y("P6"), LIFT_Z] },
  { p: [-4.5, y("FL10"), LIFT_Z] },
  { p: [-24, y("FL10"), LIFT_Z] },
  { p: [-24, y("FL10"), 16], stop: 4 },
  { p: [-18, y("FL10"), 16] },
  { p: [-18, y("FL10"), LIFT_Z] },
  { p: [-18, y("FL19"), LIFT_Z] },
  { p: [16, y("FL19"), LIFT_Z] },
  { p: [16, y("FL19"), 16], stop: 5 },
];

/** The route as one path (straight runs, so it reads like corridors and lifts). */
export const JOURNEY_PATH = (() => {
  const path = new CurvePath<Vector3>();
  for (let i = 1; i < CORNERS.length; i++) {
    path.add(new LineCurve3(new Vector3(...CORNERS[i - 1].p), new Vector3(...CORNERS[i].p)));
  }
  return path;
})();

export const JOURNEY_LENGTH = JOURNEY_PATH.getLength();

/** Where each stop sits on the route, 0..1 by length (summary: the whole route). */
export const STOP_AT: readonly number[] = (() => {
  const out = JOURNEY.map(() => 1);
  let run = 0;
  CORNERS.forEach((c, i) => {
    if (i > 0) run += new Vector3(...c.p).distanceTo(new Vector3(...CORNERS[i - 1].p));
    if (c.stop !== undefined) out[c.stop] = run / JOURNEY_LENGTH;
  });
  return out;
})();

/** Stop positions (world), for the labels. Summary has none. */
export const STOP_POINTS: readonly (Vec3 | null)[] = JOURNEY.map((_, i) => CORNERS.find((c) => c.stop === i)?.p ?? null);

/** Seen from the south-east and above, like the rest of the explorer. */
const VIEW = new Vector3(0.78, 0.6, 1).normalize();

/** Camera for a step: close on its stop, or the whole route for the summary. */
export function journeyPreset(index: number): HospitalPreset {
  const p = STOP_POINTS[index];
  if (!p) return { position: [170, 110, 215], target: [0, 42, 14], minDistance: 60, maxDistance: 420 };
  const reach = index === 0 ? 66 : 125;
  return {
    position: [p[0] + VIEW.x * reach, p[1] + VIEW.y * reach, p[2] + VIEW.z * reach],
    target: [p[0], p[1], p[2]],
    minDistance: 30,
    maxDistance: 320,
  };
}
