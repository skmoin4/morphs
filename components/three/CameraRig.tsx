"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Fog, MathUtils, Spherical, Vector3, type PerspectiveCamera } from "three";
import { CAMERA, distanceFactor } from "@/lib/camera";
import { useReducedMotion } from "@/lib/hooks";
import { clamp01, KEYFRAMES } from "@/lib/journey";
import { planFraming } from "@/lib/plan";
import { applyPose, easeInOutCubic, lerpPose, makePose, poseFromPreset, type Pose } from "@/lib/pose";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";

/** rad/s: one full orbit in a little over two minutes. */
const AUTO_ROTATE = 0.048;
const PARALLAX = { azimuth: 0.16, polar: 0.05 };
/**
 * Intro pose (stageFrame.intro.camera = 0): higher, further and swung round, so
 * the camera sweeps down into the hero view while the building assembles.
 */
const INTRO_POSE = { azimuth: -0.55, polar: -0.32, radius: 0.16 };
/**
 * Chapter drift at full deflection (stageFrame.chapterDrift ±1): a slow orbit
 * and push-in across each pinned build, so every scroll step moves the view.
 * A chapter's camera arrives at -1 and leaves at +1, so moves stay seamless.
 */
const DRIFT = { azimuth: 0.1, dolly: 0.05 };
/** KEYFRAMES index of the first plugin preset (after the axonometric and Level 1). */
const FIRST_CHAPTER_KEY = 2;

/** Journey positions of the first and last plan view keyframes (KEYFRAMES index + 2), or Infinity. */
const PLAN_KEY = KEYFRAMES.findIndex((k) => k.plan);
const J_PLAN = PLAN_KEY < 0 ? Infinity : PLAN_KEY + 2;
const J_PLAN_END = PLAN_KEY < 0 ? Infinity : KEYFRAMES.findLastIndex((k) => k.plan) + 2;
/** 0..1: how far the journey is into the plan view stretch (in from the keyframe before, out after the last). */
const planWeight = (j: number) => clamp01(j - (J_PLAN - 1)) * (1 - clamp01(j - J_PLAN_END));

function withDrift(pose: Pose, key: number): Pose {
  const chapter = key - FIRST_CHAPTER_KEY;
  if (chapter < 0) return pose;
  const d = stageFrame.chapterDrift[chapter] ?? 0;
  // The plan view only pushes in: turning it would skew the drawing.
  if (!KEYFRAMES[key].plan) pose.theta += DRIFT.azimuth * d;
  pose.radius *= 1 - DRIFT.dolly * d;
  return pose;
}

/** Pose of keyframe `key`; plan views take the distance that fits the drawing on screen. */
function keyPose(key: number, width: number, height: number, out: Pose): Pose {
  const preset = KEYFRAMES[key];
  poseFromPreset(preset, width / height, out);
  if (preset.plan) out.radius = planFraming(width, height, "scroll").radius;
  return withDrift(out, key);
}

/**
 * Screen-space framing: shift the projection (not the camera) so the subject
 * sits right of the copy / panel on landscape screens and above it on portrait.
 */
function framingOffset(width: number, height: number, journey: number): [number, number] {
  const inside = clamp01(journey - 1);
  const [x, y] = baseOffset(width, height, inside);
  // Into the plan view: centre the drawing in the free area next to the copy.
  const plan = easeInOutCubic(planWeight(journey));
  if (plan <= 0) return [x, y];
  const p = planFraming(width, height, "scroll");
  return [MathUtils.lerp(x, p.offX, plan), MathUtils.lerp(y, p.offY, plan)];
}

function baseOffset(width: number, height: number, inside: number): [number, number] {
  const aspect = width / height;
  // Phones: subject in the top third; a little lower inside the building so
  // tall content (annotation rails) clears the nav.
  if (aspect < 0.65) return [0, height * (0.3 - 0.1 * inside)];
  if (aspect < 1) return [0, height * 0.2];
  return [-Math.min(360, width * 0.235), height * 0.03];
}

/** Hero sits further back than the explore preset so the whole building breathes. */
function heroDistance(aspect: number): number {
  if (aspect < 0.65) return distanceFactor(aspect) * 1.02;
  return aspect < 1 ? distanceFactor(aspect) * 0.92 : 1.34;
}

/**
 * The scroll camera for the whole journey (lib/journey.ts):
 *   j 0→1   hero: slow auto-orbit, pointer parallax, gentle push-in
 *   j 1→10  keyframes: exploded axonometric, Level 1, then each plugin preset
 *           (reached while its chapter scrolls in, drifting while it builds)
 * Between keyframes it orbits around a moving target (spherical lerp), so moves
 * arc instead of cutting through the building.
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const visible = useAppStore((s) => s.stageVisible);
  const reduced = useReducedMotion();

  const base = useMemo(() => {
    const target = new Vector3(...CAMERA.exterior.target);
    const offset = new Vector3(...CAMERA.exterior.position).sub(target);
    return { target, spherical: new Spherical().setFromVector3(offset) };
  }, []);
  // Mutable per-frame scratch lives in a ref (never React state).
  const rig = useRef({
    azimuth: base.spherical.theta,
    px: 0,
    py: 0,
    a: makePose(),
    b: makePose(),
    out: makePose(),
  });

  const applyFraming = useRef((width: number, height: number, journey: number) => {
    const [x, y] = framingOffset(width, height, journey);
    const view = camera.view;
    if (
      view?.enabled &&
      Math.abs(view.offsetX - x) < 0.5 &&
      Math.abs(view.offsetY - y) < 0.5 &&
      view.fullWidth === width &&
      view.fullHeight === height
    )
      return;
    camera.setViewOffset(width, height, x, y, width, height);
    camera.updateProjectionMatrix();
  });

  useLayoutEffect(() => {
    if (stageFrame.cameraMode === "scroll") {
      applyFraming.current(size.width, size.height, stageFrame.journey);
    }
    return () => {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
  }, [camera, size.width, size.height]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      stageFrame.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      stageFrame.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useFrame(({ camera: cam, size: viewport, scene }, rawDelta) => {
    if (!visible || stageFrame.cameraMode !== "scroll") return;
    const dt = Math.min(rawDelta, 0.1);
    const s = rig.current;
    const j = stageFrame.journey;
    const aspect = viewport.width / viewport.height;

    // The orbit only turns in the hero; it holds still once the story starts.
    if (!reduced) s.azimuth += dt * AUTO_ROTATE * clamp01(1 - j);
    s.px = MathUtils.damp(s.px, reduced ? 0 : stageFrame.pointer.x, 2.2, dt);
    s.py = MathUtils.damp(s.py, reduced ? 0 : stageFrame.pointer.y, 2.2, dt);

    const heroPose = (p: number, out: Pose) => {
      const e = MathUtils.smoothstep(p, 0, 1);
      const intro = 1 - stageFrame.intro.camera;
      out.target.set(base.target.x, base.target.y + 1.5 * e, base.target.z);
      out.radius = base.spherical.radius * heroDistance(aspect) * (1 - 0.2 * e) * (1 + INTRO_POSE.radius * intro);
      out.phi = base.spherical.phi - 0.08 * e + INTRO_POSE.polar * intro;
      out.theta = s.azimuth + INTRO_POSE.azimuth * intro;
      return out;
    };
    let pose: Pose;
    if (j <= 1) {
      pose = heroPose(j, s.out);
    } else {
      const i = Math.min(Math.floor(j), KEYFRAMES.length);
      const f = easeInOutCubic(clamp01(j - i));
      const { width, height } = viewport;
      const a = i === 1 ? heroPose(1, s.a) : keyPose(i - 2, width, height, s.a);
      const b = keyPose(Math.min(i - 1, KEYFRAMES.length - 1), width, height, s.b);
      pose = lerpPose(a, b, f, s.out);
    }

    // Parallax is strongest in the hero and stays subtle inside the building.
    // and nearly stops in the plan view, where turning would skew the drawing.
    const sway = (1 - 0.7 * clamp01(j - 1)) * (1 - 0.85 * planWeight(j));
    const radius = pose.radius;
    const phi = pose.phi + s.py * PARALLAX.polar * sway;
    const theta = pose.theta + s.px * PARALLAX.azimuth * sway;

    // Fog follows the camera distance so nothing drowns close up or far out.
    if (scene.fog instanceof Fog) {
      scene.fog.near = radius * 0.9;
      scene.fog.far = radius * 3;
    }
    applyFraming.current(viewport.width, viewport.height, j);
    applyPose(cam, radius, phi, theta, pose.target);
    stageFrame.lookAt.x = pose.target.x;
    stageFrame.lookAt.y = pose.target.y;
    stageFrame.lookAt.z = pose.target.z;
  });

  return null;
}
