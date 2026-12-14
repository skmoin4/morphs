/**
 * Hospital explorer state (zustand): discrete UI state only. Per-frame values
 * (lift, fades, camera) live in `hospitalFrame` and are animated in useFrame.
 */
import { create } from "zustand";
import {
  deptById,
  SYSTEM_ORDER,
  TIME_START,
  type DeptId,
  type HospitalPreset,
  type LevelId,
  type SystemId,
} from "./hospital";
import type { ClinicalLayer } from "./hospitalClinical";
import { MEP_GROUPS } from "./hospitalMep";
import { TOOL_ORDER, type ToolId } from "./hospitalTools";

/** A MorphLab tool on the opened floor: laying itself out, or done. */
export type ToolState = "running" | "done";

/** Opening build-up stages (the scene moves it on; the caption follows). */
export type IntroStage = "frame" | "wrap" | "done";

/** Bottom navigation tabs. */
export type HospitalMode = "overview" | "departments" | "floors" | "mep" | "structure";

/** An element of the converted MEP models: its level (LEVELS index, then the roof) and its index in that level's table. */
export interface MepRef {
  level: number;
  index: number;
}

export type MepDiscipline = (typeof MEP_GROUPS)[number]["discipline"];

/** Section cuts in the structure tab, 0 = no cut, 1 = cut right through. */
export interface Cuts {
  /** Section A-A: vertical, front to back. */
  section: number;
  /** Plan cut: horizontal, roof down. */
  plan: number;
}

interface HospitalState {
  mode: HospitalMode;
  /** Level opened in the floor explorer (floors above lift away). */
  level: LevelId | null;
  /** Department picked in the departments tab (frames its level). */
  dept: DeptId | null;
  /** Department under the pointer (pins / list), highlights its levels. */
  hoverDept: DeptId | null;
  /** Level under the pointer (3D or the level rail), highlighted in both. */
  hoverLevel: LevelId | null;
  /** Schematic systems (fire, medical gas, electrical: models awaited) and the detailed floors' preview. */
  systems: Record<SystemId, boolean>;
  /** Service groups of the converted MEP models shown (MEP tab and opened floors), by group id. */
  mep: Record<string, boolean>;
  /** MEP element under the pointer (mouse and pen). */
  mepHover: MepRef | null;
  /** MEP element picked: its card shows, its system glows, the rest dims. */
  mepPick: MepRef | null;
  /** Opened floor seen from inside, under its services: the viewpoint index, or null. */
  inside: number | null;
  /** Time of day, hours. */
  time: number;
  /** The camera has reached the current destination (labels show on arrival). */
  arrived: boolean;
  /** Visitor has interacted (stops the idle orbit hint). */
  touched: boolean;
  /** Full-screen layer that takes orbit drags and building clicks. */
  region: HTMLElement | null;
  /** The hospital scene has rendered its first frames (the loader can go). */
  sceneReady: boolean;
  /** Guided tour: current stop, or null when the visitor is in charge. */
  tour: number | null;
  /** A tour stop with its own camera (entrance, helipad), overriding the tab's view. */
  tourPreset: { key: string; preset: HospitalPreset } | null;
  /** Patient journey: current step (lib/hospitalJourney.ts), or null when off. */
  journey: number | null;
  /** The journey moves on by itself until the visitor takes a step or grabs the view. */
  journeyAuto: boolean;
  /** MorphLab tools run on the opened floor (cleared when another floor opens). */
  tools: Partial<Record<ToolId, ToolState>>;
  /** Tools still to run after the current one ("Run all"). */
  toolQueue: ToolId[];
  /** The tool the camera frames (the one running, or the last one run). */
  toolFocus: ToolId | null;
  /** Clinical layer shown on the opened detailed floor (pressure, gas, power), or none. */
  layer: ClinicalLayer | null;
  /** Room whose data sheet is open: index into clinicalLayout(level).rooms, or none. */
  room: number | null;
  /** Structure tab: the section cuts. */
  cuts: Cuts;
  /** Structure tab: the construction sequence is playing (its progress is hospitalFrame.build). */
  building: boolean;
  /** Overview: the facade is off and the real IFC frame stands alone. */
  ifc: boolean;
  /** Opening build-up: the IFC frame rising, the facade wrapping it, or done. */
  intro: IntroStage;
  /** Running as the exhibition kiosk (/kiosk/hospital): no exit, idle goes to the attract loop. */
  kiosk: boolean;
  /** Kiosk attract loop: the tour plays under a "touch to explore" layer. */
  attract: boolean;

  setMode: (mode: HospitalMode) => void;
  openLevel: (level: LevelId | null) => void;
  pickDept: (dept: DeptId | null) => void;
  setHoverDept: (dept: DeptId | null) => void;
  setHoverLevel: (level: LevelId | null) => void;
  toggleSystem: (id: SystemId) => void;
  toggleMep: (group: string) => void;
  /** Every group of a discipline on, or off. */
  setMepDiscipline: (discipline: MepDiscipline, on: boolean) => void;
  setMepHover: (ref: MepRef | null) => void;
  setMepPick: (ref: MepRef | null) => void;
  /** Inside the opened floor at a viewpoint, or back to the plan view (null). */
  setInside: (station: number | null) => void;
  setTime: (time: number) => void;
  setArrived: (arrived: boolean) => void;
  touch: () => void;
  setRegion: (el: HTMLElement | null) => void;
  setSceneReady: (ready: boolean) => void;
  reset: () => void;
  setKiosk: (kiosk: boolean) => void;
  /** Kiosk: back to the whole building, then the tour plays as the attract loop. */
  startAttract: () => void;
  startTour: () => void;
  stopTour: () => void;
  setTourStop: (index: number, preset: { key: string; preset: HospitalPreset } | null) => void;
  /** Starts the journey at a step (from the beginning by default), playing by itself. */
  startJourney: (step?: number) => void;
  setJourneyStep: (step: number) => void;
  pauseJourney: () => void;
  stopJourney: () => void;
  /** Runs (or re-runs) a tool on the opened floor. */
  runTool: (id: ToolId) => void;
  /** Runs every tool, one after the other. */
  runAllTools: () => void;
  /** A tool's layout has finished; the next queued one starts. */
  finishTool: (id: ToolId) => void;
  /** Shows a clinical layer (the same one again turns it off). */
  setLayer: (layer: ClinicalLayer | null) => void;
  /** Opens a room's data sheet on the layered floor (null closes it). */
  pickRoom: (room: number | null) => void;
  setCut: (axis: keyof Cuts, value: number) => void;
  /** Overview: facade off (the IFC frame alone) or back on. */
  setIfc: (ifc: boolean) => void;
  setIntro: (stage: IntroStage) => void;
  /** Plays the construction sequence (from the start when it has finished). */
  playBuild: () => void;
  pauseBuild: () => void;
  /** Scrubs the sequence to a progress 0..1 (pauses it). */
  scrubBuild: (t: number) => void;
}

const ALL_SYSTEMS = Object.fromEntries(SYSTEM_ORDER.map((id) => [id, true])) as Record<SystemId, boolean>;
const ALL_MEP: Record<string, boolean> = Object.fromEntries(MEP_GROUPS.map((g) => [g.id, true]));
const sameRef = (a: MepRef | null, b: MepRef | null) => a === b || (!!a && !!b && a.level === b.level && a.index === b.index);

const INITIAL = {
  mode: "overview" as HospitalMode,
  level: null,
  dept: null,
  hoverDept: null,
  hoverLevel: null,
  systems: ALL_SYSTEMS,
  mep: ALL_MEP,
  mepHover: null as MepRef | null,
  mepPick: null as MepRef | null,
  inside: null as number | null,
  time: TIME_START,
  arrived: false,
  touched: false,
  tour: null as number | null,
  tourPreset: null as { key: string; preset: HospitalPreset } | null,
  journey: null as number | null,
  journeyAuto: false,
  tools: {} as Partial<Record<ToolId, ToolState>>,
  toolQueue: [] as ToolId[],
  toolFocus: null as ToolId | null,
  layer: null as ClinicalLayer | null,
  room: null as number | null,
  cuts: { section: 0, plan: 0 } as Cuts,
  building: false,
  ifc: false,
  attract: false,
};

export const useHospitalStore = create<HospitalState>()((set) => ({
  ...INITIAL,
  region: null,
  sceneReady: false,
  // Not reset with the tabs: the scene drives it (the build-up runs once per visit).
  intro: "frame" as IntroStage,
  kiosk: false,

  // The structure tab opens on the whole frame; the sequence plays on Play.
  setMode: (mode) =>
    set((s) => ({
      mode,
      building: mode === "structure" && s.building,
      ifc: mode === "overview" && s.ifc,
      // Each tab starts from the whole building, except the floor explorer keeps its level.
      level: mode === "floors" ? s.level : null,
      dept: mode === "departments" ? s.dept : null,
      hoverDept: null,
      arrived: false,
      // Any tab ends the journey.
      journey: null,
      layer: mode === "floors" ? s.layer : null,
      room: mode === "floors" ? s.room : null,
      inside: null,
      mepPick: null,
      mepHover: null,
    })),
  openLevel: (level) =>
    set((s) => ({
      level,
      mode: "floors",
      dept: null,
      ifc: false,
      arrived: false,
      journey: null,
      inside: null,
      mepPick: null,
      mepHover: null,
      // Another floor starts clean.
      ...(level !== s.level ? { tools: {}, toolQueue: [], toolFocus: null, layer: null, room: null } : {}),
    })),
  pickDept: (dept) =>
    set(() => {
      if (!dept) return { dept: null, level: null, arrived: false };
      return { dept, level: deptById(dept).levels[0], mode: "departments", ifc: false, arrived: false, journey: null };
    }),
  setHoverDept: (hoverDept) => set({ hoverDept }),
  setHoverLevel: (hoverLevel) => set((s) => (s.hoverLevel === hoverLevel ? s : { hoverLevel })),
  toggleSystem: (id) => set((s) => ({ systems: { ...s.systems, [id]: !s.systems[id] } })),
  toggleMep: (group) => set((s) => ({ mep: { ...s.mep, [group]: !s.mep[group] }, touched: true })),
  setMepDiscipline: (discipline, on) =>
    set((s) => ({
      mep: { ...s.mep, ...Object.fromEntries(MEP_GROUPS.filter((g) => g.discipline === discipline).map((g) => [g.id, on])) },
      touched: true,
    })),
  setMepHover: (mepHover) => set((s) => (sameRef(s.mepHover, mepHover) ? s : { mepHover })),
  setMepPick: (mepPick) => set((s) => (sameRef(s.mepPick, mepPick) ? s : { mepPick, touched: true })),
  setInside: (inside) =>
    set((s) => (s.inside === inside ? s : { inside, arrived: false, touched: true, layer: inside !== null ? null : s.layer, room: null })),
  setTime: (time) => set({ time }),
  setArrived: (arrived) => set({ arrived }),
  touch: () => set((s) => (s.touched ? s : { touched: true })),
  setRegion: (region) => set({ region }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  // Keeps the region: the overlay that owns it stays mounted.
  reset: () => {
    hospitalFrame.build = 1;
    set({ ...INITIAL });
  },
  setKiosk: (kiosk) => set({ kiosk }),
  startAttract: () => {
    hospitalFrame.build = 1;
    set({ ...INITIAL, attract: true, tour: 0, touched: true });
  },
  startTour: () => set({ tour: 0, touched: true, hoverLevel: null, hoverDept: null }),
  // Ends the kiosk attract loop too: the tour is what plays under it.
  stopTour: () =>
    set((s) => (s.tour === null && !s.tourPreset && !s.attract ? s : { tour: null, tourPreset: null, attract: false })),
  setTourStop: (tour, tourPreset) => set({ tour, tourPreset }),
  startJourney: (step = 0) =>
    set({
      journey: step,
      journeyAuto: true,
      mode: "overview",
      ifc: false,
      level: null,
      dept: null,
      hoverDept: null,
      hoverLevel: null,
      arrived: false,
      touched: true,
    }),
  setJourneyStep: (journey) => set({ journey, journeyAuto: false, arrived: false }),
  pauseJourney: () => set((s) => (s.journeyAuto ? { journeyAuto: false } : s)),
  stopJourney: () => set((s) => (s.journey === null ? s : { journey: null, journeyAuto: false, arrived: false })),
  runTool: (id) => {
    hospitalFrame.toolProgress[id] = 0;
    set((s) => ({
      tools: { ...s.tools, [id]: "running" },
      toolQueue: s.toolQueue.filter((t) => t !== id),
      toolFocus: id,
      // The tool's work shows instead of a clinical layer.
      layer: null,
      room: null,
      arrived: false,
      touched: true,
    }));
  },
  runAllTools: () => {
    const [first, ...rest] = TOOL_ORDER;
    for (const t of TOOL_ORDER) hospitalFrame.toolProgress[t] = 0;
    set({ tools: { [first]: "running" }, toolQueue: rest, toolFocus: first, layer: null, room: null, arrived: false, touched: true });
  },
  finishTool: (id) =>
    set((s) => {
      const [next, ...rest] = s.toolQueue;
      if (next) hospitalFrame.toolProgress[next] = 0;
      return {
        tools: { ...s.tools, [id]: "done", ...(next ? { [next]: "running" as const } : {}) },
        toolQueue: rest,
        ...(next ? { toolFocus: next, arrived: false } : {}),
      };
    }),
  setLayer: (layer) =>
    set((s) => {
      const next = s.layer === layer ? null : layer;
      // The sheet stays open from one layer to the next; it closes with the layers.
      return { layer: next, room: next ? s.room : null, arrived: false, touched: true };
    }),
  pickRoom: (room) => set((s) => (s.room === room ? s : { room, touched: true })),
  setCut: (axis, value) => set((s) => ({ cuts: { ...s.cuts, [axis]: value }, touched: true })),
  setIfc: (ifc) => set({ ifc, touched: true, hoverLevel: null }),
  setIntro: (intro) => set((s) => (s.intro === intro ? s : { intro })),
  playBuild: () => {
    if (hospitalFrame.build >= 1) hospitalFrame.build = 0;
    set({ building: true, touched: true });
  },
  pauseBuild: () => set((s) => (s.building ? { building: false } : s)),
  scrubBuild: (t) => {
    hospitalFrame.build = Math.min(1, Math.max(0, t));
    set((s) => (s.building ? { building: false, touched: true } : s.touched ? s : { touched: true }));
  },
}));

/**
 * Per-frame values shared between the hospital scene and its DOM (pins).
 * Plain mutable object: changes every frame, never triggers React renders.
 */
export const hospitalFrame = {
  /** Camera flight progress 0..1 to the current destination. */
  fly: 1,
  /** Bumped on every new destination so the rig restarts its flight. */
  seq: 0,
  /** Last time the visitor orbited / zoomed (ms), pauses the auto orbit. */
  lastOrbit: 0,
  /** Set by the tour: the ambulance should be pulling up at the entrance shortly. */
  ambulanceCue: false,
  /** Set by the tour: the helicopter should be coming in to land. */
  heliCue: false,
  /** Patient journey: how far along the route the patient is, 0..1 by length. */
  journeyProgress: 0,
  /** Each MorphLab tool's layout progress on the opened floor, 0..1. */
  toolProgress: Object.fromEntries(TOOL_ORDER.map((t) => [t, 0])) as Record<ToolId, number>,
  /** Construction sequence progress 0..1 (structure tab); the scene eases its display towards it. */
  build: 1,
  /** The sequence as the scene shows it right now (eased; the quantities follow it). */
  buildShown: 1,
  /** The picked room's centre in world space while its volume shows (phones frame it above the sheet). */
  pickedAt: null as [number, number, number] | null,
  /** MEP element under the last press (read on pointerdown, before the click): storeys leave that click alone. */
  mepDown: null as MepRef | null,
};

/** DOM nodes the 3D scene positions each frame (department pins). */
export const hospitalDom = {
  pins: {} as Partial<Record<DeptId, HTMLElement | null>>,
  /** Patient journey stop labels, by step. */
  journey: [] as (HTMLElement | null)[],
  /** Smart Annotation tags on the opened floor, and the SVG their leaders are drawn in. */
  tags: [] as (HTMLElement | null)[],
  /** Clinical layer labels on the opened floor. */
  clinical: [] as (HTMLElement | null)[],
  leaders: null as SVGSVGElement | null,
};
