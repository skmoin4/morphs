"use client";

import { useEffect } from "react";
import { CAMERA, MODEL_CAMERA, PLUGIN_CAMERA, type CameraPreset } from "@/lib/camera";
import type { PluginId } from "@/lib/content";
import {
  BUILD_DURATION,
  exploreDom,
  exploreFrame,
  FLY,
  IDLE_RESET_MS,
  LEVEL_FADE,
  PREBUILD_SHARE,
  PREREQS,
  TOUR_HOLD,
} from "@/lib/explore";
import { gsap } from "@/lib/gsap";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { CHAPTER_ORDER } from "@/lib/journey";
import type { MepRules } from "@/lib/mep";
import { SPRINKLER_MAIN } from "@/lib/mepSchedule";
import { isPlanPlugin } from "@/lib/plan";
import type { Visible } from "@/lib/properties";
import { stageFrame } from "@/lib/stage";
import { NOTHING_BUILT, useAppStore } from "@/lib/store";

/*
 * Explore mode actions (port of reference/prototype.html: exterior → floor →
 * system). Every navigation can interrupt the previous one: the camera turns
 * from wherever it is, and an older sequence stops at its next step.
 */

const store = () => useAppStore.getState();
const reduced = () => matches(REDUCED_MOTION_QUERY);
/** Durations collapse to 0 with reduced motion: states switch, nothing flies. */
const T = (d: number) => (reduced() ? 0 : d);

/** Navigation token: a sequence keeps going only while it is the latest. */
let nav = 0;
let tourRun = 0;
let lastInput = 0;
let returnFocus: HTMLElement | null = null;

/** gsap tween as a promise: resolves true on completion, false if killed. */
function tween(target: object, vars: gsap.TweenVars): Promise<boolean> {
  return new Promise((resolve) => {
    gsap.to(target, {
      ...vars,
      duration: T(Number(vars.duration ?? 1)),
      onComplete: () => resolve(true),
      onInterrupt: () => resolve(false),
    });
  });
}

const wait = (seconds: number) => new Promise<void>((resolve) => gsap.delayedCall(seconds, resolve));

function flyTo(preset: CameraPreset, duration: number): Promise<boolean> {
  gsap.killTweensOf(exploreFrame.fly);
  exploreFrame.autoRotate = false;
  exploreFrame.dest = preset;
  exploreFrame.seq += 1;
  exploreFrame.fly.t = 0;
  return tween(exploreFrame.fly, { t: 1, duration, ease: "power3.inOut" });
}

/** Upper floors lifted away + work light (1), or the building closed up (0). */
function setLevel(open: 0 | 1) {
  gsap.killTweensOf(stageFrame, "lift,work,explode");
  void tween(stageFrame, { lift: open, work: open, explode: 0, duration: LEVEL_FADE, ease: "power2.inOut" });
}

/** Systems in the model right now (what the visitor can pick). */
export function visibleNow(): Visible {
  const { mep } = stageFrame;
  return {
    sprinkler: mep.sprinkler.current >= 0.999,
    hangers: mep.hangers.current >= 0.999,
    electrical: mep.electrical.current >= 0.999,
  };
}

/**
 * After a rule change the plugin places its layout again from here: what the
 * rule does not move stays (the sprinkler main, the tray and fixtures).
 */
const REBUILD_FROM: Partial<Record<PluginId, number>> = {
  sprinkler: SPRINKLER_MAIN[1],
  hangers: 0,
  // Fixtures are in by 0.44 (lib/mepSchedule.ts fixtureWindow); the wiring starts at 0.45.
  electrical: 0.44,
};
/** A re-placement runs faster than the first Run. */
const REBUILD_SPEED = 0.55;

/**
 * A visitor changed a design rule in the plugin dialog: the layout is worked
 * out again (lib/mep.ts) and the plugin places it straight away.
 */
export function changeRules(id: PluginId, update: (rules: MepRules) => MepRules) {
  stopTour();
  store().setRules(update);
  store().select(null);
  void rebuild(id);
}

async function rebuild(id: PluginId) {
  const { mep } = stageFrame;
  const from = REBUILD_FROM[id] ?? 0;
  gsap.killTweensOf(mep[id]);
  mep[id].current = Math.min(mep[id].current, from);
  store().patchExplore({ running: id });
  const done = await tween(mep[id], {
    current: 1,
    duration: BUILD_DURATION[id] * (1 - mep[id].current) * REBUILD_SPEED,
    ease: "none",
  });
  if (done) store().markBuilt(id);
  if (store().running === id && !gsap.isTweening(mep[id])) store().patchExplore({ running: null });
}

/** Back to the demo rules (a new visitor, or leaving explore). */
function resetRules() {
  store().resetRules();
  store().select(null);
}

/** Plays one plugin's build from scratch; the system stays built afterwards. */
async function runBuild(id: PluginId) {
  const { mep } = stageFrame;
  store().patchExplore({ running: id });
  try {
    // Tags need elements to tag, an isometric needs its pipes: quickly place whatever is not built yet.
    for (const k of PREREQS[id] ?? []) {
      if (mep[k].current >= 1) continue;
      gsap.killTweensOf(mep[k]);
      const done = await tween(mep[k], { current: 1, duration: BUILD_DURATION[k] * PREBUILD_SHARE, ease: "none" });
      if (!done) return;
      store().markBuilt(k);
    }
    gsap.killTweensOf(mep[id]);
    mep[id].current = 0;
    if (await tween(mep[id], { current: 1, duration: BUILD_DURATION[id], ease: "none" })) store().markBuilt(id);
  } finally {
    // A newer run of the same plugin may have taken over.
    if (store().running === id && !gsap.isTweening(mep[id])) store().patchExplore({ running: null });
  }
}

/** Opens explore mode (from the hero CTA, a building click or "See it in 3D"). */
export function enterExplore(dest: "exterior" | "floor" | PluginId = "floor") {
  const s = store();
  if (s.webgl !== "ok") return;
  if (!s.exploreOpen) {
    lastInput = performance.now();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    stageFrame.cameraMode = "explore";
    resetRules();
    s.patchExplore({
      exploreOpen: true,
      exploreState: "exterior",
      currentPlugin: null,
      arrived: false,
      built: NOTHING_BUILT,
      running: null,
      planView: true,
    });
    // Start from an empty ceiling: clear whatever the scroll story had built.
    for (const id of CHAPTER_ORDER) {
      gsap.killTweensOf(stageFrame.mep[id]);
      void tween(stageFrame.mep[id], { current: 0, duration: 0.5, ease: "power2.out" });
    }
  }
  if (dest === "exterior") return goExterior();
  if (dest === "floor") return goFloor();
  return focusPlugin(dest);
}

export async function goExterior() {
  const id = ++nav;
  store().select(null);
  store().patchExplore({ exploreState: "exterior", currentPlugin: null, arrived: false });
  setLevel(0);
  await flyTo(CAMERA.exterior, FLY.exterior);
  if (id !== nav) return;
  exploreFrame.autoRotate = true;
  store().patchExplore({ arrived: true });
}

export async function goFloor() {
  const id = ++nav;
  store().select(null);
  store().patchExplore({ exploreState: "floor", currentPlugin: null, arrived: false });
  setLevel(1);
  await flyTo(CAMERA.floor, FLY.floor);
  if (id === nav) store().patchExplore({ arrived: true });
}

/** Camera for a plugin: electrical and annotation as a plan drawing, or in the 3D model. */
function presetFor(plugin: PluginId): CameraPreset {
  return isPlanPlugin(plugin) && !store().planView ? MODEL_CAMERA[plugin] : PLUGIN_CAMERA[plugin];
}

export async function focusPlugin(plugin: PluginId) {
  const id = ++nav;
  store().select(null);
  store().patchExplore({ exploreState: "system", currentPlugin: plugin, arrived: false });
  setLevel(1);
  await flyTo(presetFor(plugin), FLY.system);
  if (id !== nav) return;
  store().patchExplore({ arrived: true });
  // A visitor presses Run in the plugin dialog (SidePanel); the auto tour presses it for them.
  if (store().tourActive) await runBuild(plugin);
}

/**
 * Plan / 3D toggle (electrical, annotation): the camera rises to the drawing
 * or comes down into the model. The build keeps playing either way.
 */
export async function setPlanView(planView: boolean) {
  const { currentPlugin, exploreState } = store();
  store().patchExplore({ planView });
  if (exploreState !== "system" || !isPlanPlugin(currentPlugin)) return;
  const id = ++nav;
  store().patchExplore({ arrived: false });
  await flyTo(presetFor(currentPlugin), FLY.system * 0.8);
  if (id === nav) store().patchExplore({ arrived: true });
}

/** The plugin dialog's Run button: plays the current plugin's build (again). */
export function runPlugin() {
  const { currentPlugin, running } = store();
  if (currentPlugin && running !== currentPlugin) void runBuild(currentPlugin);
}

export function nextPlugin() {
  const { currentPlugin } = store();
  const i = currentPlugin ? CHAPTER_ORDER.indexOf(currentPlugin) : -1;
  void focusPlugin(CHAPTER_ORDER[(i + 1) % CHAPTER_ORDER.length]);
}

/** Esc / back: system → Level 1 → building → leave explore (never in the kiosk). */
export function back() {
  const { exploreState, kiosk, selected } = store();
  // An open Properties palette closes first.
  if (selected) store().select(null);
  else if (exploreState === "system") void goFloor();
  else if (exploreState === "floor") void goExterior();
  else if (!kiosk) void exitExplore();
}

function curtain(opacity: number, duration: number): Promise<boolean> {
  const el = exploreDom.curtain;
  if (!el) return Promise.resolve(true);
  gsap.killTweensOf(el);
  return tween(el, { opacity, duration, ease: "power2.inOut" });
}

/** Back to the page: a short fade covers the switch to the scroll camera. */
export async function exitExplore() {
  if (!store().exploreOpen) return;
  ++nav;
  stopTour();
  await curtain(1, 0.35);
  gsap.killTweensOf(exploreFrame.fly);
  gsap.killTweensOf(stageFrame, "lift,work,explode");
  for (const id of CHAPTER_ORDER) gsap.killTweensOf(stageFrame.mep[id]);
  exploreFrame.autoRotate = false;
  stageFrame.cameraMode = "scroll";
  // The scroll story always tells the demo layout.
  resetRules();
  store().patchExplore({
    exploreOpen: false,
    exploreState: "exterior",
    currentPlugin: null,
    arrived: false,
    tourActive: false,
    running: null,
  });
  returnFocus?.focus({ preventScroll: true });
  returnFocus = null;
  await curtain(0, 0.5);
}

/**
 * Auto tour: Level 1, then each plugin in turn, looping until any input.
 * The kiosk loop also opens on the closed building, the stand's hook.
 */
export async function startTour() {
  const run = ++tourRun;
  const live = () => run === tourRun;
  // The tour always shows the drawings.
  store().patchExplore({ tourActive: true, planView: true });
  if (!store().exploreOpen) enterExplore("exterior");
  while (live()) {
    if (store().kiosk) {
      await goExterior();
      if (!live()) return;
      await wait(TOUR_HOLD * 1.5);
      if (!live()) return;
    }
    await goFloor();
    if (!live()) return;
    await wait(TOUR_HOLD);
    for (const id of CHAPTER_ORDER) {
      if (!live()) return;
      await focusPlugin(id);
      if (!live()) return;
      await wait(TOUR_HOLD);
    }
  }
}

export function stopTour() {
  if (!store().tourActive) return;
  tourRun += 1;
  store().patchExplore({ tourActive: false });
}

export function toggleTour() {
  if (store().tourActive) stopTour();
  else void startTour();
}

/** Kiosk: back to the attract loop (closes any demo video, restarts the tour). */
export function startAttract() {
  const s = store();
  if (!s.kiosk) return;
  s.closeVideo();
  s.setAttract(true);
  resetRules();
  void startTour();
}

/** Kiosk: a visitor touched the attract screen; keep the current view, hand over control. */
export function wakeFromAttract() {
  lastInput = performance.now();
  stopTour();
  store().setAttract(false);
}

/**
 * Global explore input: any touch, key or wheel stops the tour (except the
 * tour toggle itself) and counts as activity; Esc goes back one level; after
 * a minute without input the explorer returns to the building (the kiosk
 * returns to its attract loop instead).
 */
export function ExploreController() {
  useEffect(() => {
    const onInput = (e: Event) => {
      lastInput = performance.now();
      const target = e.target instanceof Element ? e.target : null;
      if (store().tourActive && !target?.closest("[data-tour-toggle]")) stopTour();
    };
    const onKey = (e: KeyboardEvent) => {
      // A dialog (demo video) handles its own Esc.
      if (e.key !== "Escape" || !store().exploreOpen || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      back();
    };
    const inputs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    inputs.forEach((name) => window.addEventListener(name, onInput, { capture: true, passive: true }));
    window.addEventListener("keydown", onKey);
    const idle = window.setInterval(() => {
      const s = store();
      if (!s.exploreOpen || performance.now() - lastInput <= IDLE_RESET_MS) return;
      if (s.kiosk) {
        if (!s.attract) startAttract();
      } else if (!s.tourActive && s.exploreState !== "exterior") {
        void goExterior();
      }
    }, 2000);
    return () => {
      inputs.forEach((name) => window.removeEventListener(name, onInput, { capture: true }));
      window.removeEventListener("keydown", onKey);
      window.clearInterval(idle);
    };
  }, []);
  return null;
}
