/**
 * Global app / 3D state (zustand). Only discrete state lives here;
 * per-frame values are driven through refs and useFrame, never React state.
 */
import { create } from "zustand";
import type { PluginId } from "./content";
import { DEFAULT_RULES, type MepRules } from "./mep";

export type ExploreState = "exterior" | "floor" | "system";

/** "low" is set by PerformanceMonitor on weak devices: no postprocessing, lower DPR. */
export type Quality = "high" | "low";

/** Which scene the one persistent canvas shows: the MorphLab building, or the /hospital explorer. */
export type StageScene = "office" | "hospital";

/** Routes that open on the hospital scene (read once, so the canvas never mounts the wrong one first). */
const initialScene = (): StageScene =>
  typeof window !== "undefined" && window.location.pathname.replace(/(\/index\.html|\.html|\/)$/, "").endsWith("/hospital")
    ? "hospital"
    : "office";

interface AppState {
  quality: Quality;
  scene: StageScene;
  /** The hospital visitor is inside a room: contact shadows (ambient occlusion) on, where the composer runs. */
  interiorAO: boolean;
  /** Pointer is over a clickable 3D object (grows the custom cursor). */
  hover3d: boolean;
  /** The full-screen stage scene is on screen (hero, story, explore, kiosk). */
  stageVisible: boolean;
  /** Sections that show the stage and are on screen; stageVisible = stageUsers > 0. */
  stageUsers: number;
  /** Plugin whose demo video modal is open. */
  videoPlugin: PluginId | null;
  /** Section Views currently on screen. Canvas stops its loop when 0 and no stage. */
  activeViews: number;
  /** Intro (logo morph) finished and the hero is live. */
  introDone: boolean;
  /** WebGL probe result from the canvas ("pending" until the canvas chunk loads). */
  webgl: "pending" | "ok" | "unsupported";
  /** drei useProgress: 0..100 of any assets loading through three's loaders. */
  loadProgress: number;
  /** The baked lighting map is on the stage (or failed to load): shaders can compile. */
  envReady: boolean;
  /** The stage has rendered its first frames (shaders compiled, shadows baked). */
  stageReady: boolean;
  /** Full-screen explore mode is open. */
  exploreOpen: boolean;
  exploreState: ExploreState;
  currentPlugin: PluginId | null;
  /** The camera has arrived at the current state's view (hotspots show on arrival). */
  arrived: boolean;
  /** Plugins whose build has completed in this explore session. */
  built: Record<PluginId, boolean>;
  /** Plugin whose build is playing right now (after Run, or pressed by the tour). */
  running: PluginId | null;
  /** Electrical and Smart Annotation show as a plan drawing (true) or in the 3D model. */
  planView: boolean;
  tourActive: boolean;
  /** Full-screen layer that takes orbit drags and building clicks in explore mode. */
  exploreRegion: HTMLElement | null;
  /** Running as the exhibition kiosk (/kiosk): no exit, idle goes to the attract loop. */
  kiosk: boolean;
  /** Kiosk attract loop: auto tour under a "Touch to explore" prompt. */
  attract: boolean;
  /** Design rules the visitor set in the plugin dialogs (lib/mep.ts); the Level 1 layout follows them. */
  rules: MepRules;
  /** Element shown in the Properties palette (lib/properties.ts id, e.g. "head:12"). */
  selected: string | null;
  /** Element under the pointer (hover highlight and tooltip). */
  hovered: string | null;

  setQuality: (quality: Quality) => void;
  setScene: (scene: StageScene) => void;
  setInteriorAO: (on: boolean) => void;
  setHover3d: (hover: boolean) => void;
  changeStageUsers: (delta: 1 | -1) => void;
  openVideo: (id: PluginId) => void;
  closeVideo: () => void;
  changeActiveViews: (delta: 1 | -1) => void;
  setIntroDone: (done: boolean) => void;
  setWebgl: (webgl: AppState["webgl"]) => void;
  setLoadProgress: (progress: number) => void;
  setEnvReady: (ready: boolean) => void;
  setStageReady: (ready: boolean) => void;
  patchExplore: (patch: Partial<ExplorePatch>) => void;
  markBuilt: (id: PluginId) => void;
  setExploreRegion: (el: HTMLElement | null) => void;
  setKiosk: (kiosk: boolean) => void;
  setAttract: (attract: boolean) => void;
  setRules: (update: (rules: MepRules) => MepRules) => void;
  resetRules: () => void;
  select: (id: string | null) => void;
  setHovered: (id: string | null) => void;
}

type ExplorePatch = Pick<
  AppState,
  "exploreOpen" | "exploreState" | "currentPlugin" | "arrived" | "built" | "tourActive" | "running" | "planView"
>;

export const NOTHING_BUILT: Record<PluginId, boolean> = {
  smartdesign: false,
  sprinkler: false,
  hangers: false,
  electrical: false,
  annotation: false,
  isometric: false,
  productivity: false,
};

export const useAppStore = create<AppState>()((set) => ({
  quality: "high",
  scene: initialScene(),
  interiorAO: false,
  hover3d: false,
  stageVisible: false,
  stageUsers: 0,
  videoPlugin: null,
  activeViews: 0,
  introDone: false,
  webgl: "pending",
  loadProgress: 0,
  envReady: false,
  stageReady: false,
  exploreOpen: false,
  exploreState: "exterior",
  currentPlugin: null,
  arrived: false,
  built: NOTHING_BUILT,
  running: null,
  planView: true,
  tourActive: false,
  exploreRegion: null,
  kiosk: false,
  attract: false,
  rules: DEFAULT_RULES,
  selected: null,
  hovered: null,

  setQuality: (quality) => set({ quality }),
  setScene: (scene) => set({ scene }),
  setInteriorAO: (interiorAO) => set({ interiorAO }),
  setHover3d: (hover3d) => set({ hover3d }),
  changeStageUsers: (delta) =>
    set((s) => {
      const stageUsers = Math.max(0, s.stageUsers + delta);
      return { stageUsers, stageVisible: stageUsers > 0 };
    }),
  openVideo: (videoPlugin) => set({ videoPlugin }),
  closeVideo: () => set({ videoPlugin: null }),
  changeActiveViews: (delta) => set((s) => ({ activeViews: Math.max(0, s.activeViews + delta) })),
  setIntroDone: (introDone) => set({ introDone }),
  setWebgl: (webgl) => set({ webgl }),
  setLoadProgress: (loadProgress) => set({ loadProgress }),
  setEnvReady: (envReady) => set({ envReady }),
  setStageReady: (stageReady) => set({ stageReady }),
  patchExplore: (patch) => set(patch),
  markBuilt: (id) => set((s) => ({ built: { ...s.built, [id]: true } })),
  setExploreRegion: (exploreRegion) => set({ exploreRegion }),
  setKiosk: (kiosk) => set({ kiosk }),
  setAttract: (attract) => set({ attract }),
  setRules: (update) => set((s) => ({ rules: update(s.rules) })),
  resetRules: () => set((s) => (s.rules === DEFAULT_RULES ? s : { rules: DEFAULT_RULES })),
  select: (selected) => set({ selected }),
  setHovered: (hovered) => set((s) => (s.hovered === hovered ? s : { hovered })),
}));
