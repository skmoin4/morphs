/**
 * Guided tour of the hospital (/hospital): an ordered list of stops. Each stop
 * puts the explorer in a state (tab, level, time of day) and may bring its
 * own camera. Copy for each stop: lib/content.ts (`hospital.tour.stops`).
 */
import { FOOTPRINT, HELIPAD, ROOF_Y, type HospitalPreset } from "./hospital";
import { JOURNEY } from "./hospitalJourney";
import { hospitalFrame, useHospitalStore } from "./hospitalStore";

export type TourStopId = "night" | "arrival" | "roof" | "journey" | "theatres" | "icu" | "stack" | "mep" | "day";

export interface TourStop {
  id: TourStopId;
  seconds: number;
  /** Explorer state for the stop. */
  apply: () => void;
  /** A camera of its own (otherwise the tab's view). */
  preset?: HospitalPreset;
}

const NIGHT = 21.5;
const DAY = 12.5;
const ENTRANCE_Z = FOOTPRINT.podium.depth / 2 + 6;

const store = () => useHospitalStore.getState();

export const TOUR: readonly TourStop[] = [
  {
    id: "night",
    seconds: 8,
    apply: () => {
      store().setMode("overview");
      store().setTime(NIGHT);
    },
  },
  {
    id: "arrival",
    seconds: 8,
    apply: () => {
      store().setMode("overview");
      // The ambulance arrives while the camera is there.
      hospitalFrame.ambulanceCue = true;
    },
    preset: { position: [100, 32, ENTRANCE_Z + 80], target: [20, 5, ENTRANCE_Z + 6], minDistance: 30, maxDistance: 300 },
  },
  {
    id: "roof",
    seconds: 9,
    apply: () => {
      store().setMode("overview");
      hospitalFrame.heliCue = true;
    },
    preset: {
      position: [HELIPAD.x + 62, ROOF_Y + HELIPAD.y + 38, HELIPAD.z + 64],
      target: [HELIPAD.x, ROOF_Y + HELIPAD.y, HELIPAD.z],
      minDistance: 30,
      maxDistance: 300,
    },
  },
  {
    id: "journey",
    seconds: 11,
    // The whole route draws itself, ambulance bay to ward (journey camera, labels on).
    apply: () => store().startJourney(JOURNEY.length - 1),
  },
  { id: "theatres", seconds: 9, apply: () => store().openLevel("P6") },
  { id: "icu", seconds: 9, apply: () => store().openLevel("FL10") },
  {
    id: "stack",
    seconds: 8,
    apply: () => {
      store().openLevel(null);
      store().setMode("floors");
    },
  },
  { id: "mep", seconds: 8, apply: () => store().setMode("mep") },
  {
    id: "day",
    seconds: 8,
    apply: () => {
      store().setMode("overview");
      store().setTime(DAY);
    },
  },
];
