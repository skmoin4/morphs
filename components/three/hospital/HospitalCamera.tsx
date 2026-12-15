"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Fog, MathUtils, Vector3, type PerspectiveCamera } from "three";
import { CAMERA_FOV } from "@/lib/camera";
import { archRoomsNow } from "@/lib/hospitalArchData";
import {
  DETAILED_LEVELS,
  hospitalDistanceFactor,
  levelIndex,
  levelPreset,
  OVERVIEW,
  STACK_PRESET,
  type HospitalPreset,
} from "@/lib/hospital";
import { STRUCTURE_PRESET } from "@/lib/hospitalBuild";
import { clinicalPreset } from "@/lib/hospitalClinical";
import { insidePreset } from "@/lib/hospitalMepData";
import { journeyPreset } from "@/lib/hospitalJourney";
import { toolPreset } from "@/lib/hospitalTools";
import { hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { angleDelta, applyPose, copyPose, lerpPose, makePose, type Pose } from "@/lib/pose";
import { inWalk, walkGrab, walking, walkLook, walkPreset, walkWheel } from "./walk";

/** Share of the camera's far plane the fog may reach. */
const FOG_FAR_SHARE = 0.92;
/** First visit: the camera arrives like a drone from far out while the tower builds. */
const ARRIVAL_SECONDS = 4.2;
/** Flight time grows with how far the camera travels. */
const FLIGHT = { min: 1.3, max: 2.6, base: 1.1, perUnit: 0.55 };
const AUTO_ROTATE = 0.045;
/** Idle time before the slow orbit resumes, ms. */
const ORBIT_RESUME_MS = 5000;
const PHI_MIN = 0.16;
const PHI_MAX = 1.47;
/** Inside a storey the view may look up at the services (camera below its target). */
const INSIDE_PHI: readonly [number, number] = [0.3, 2.45];
/** Radians per pixel dragged. */
const DRAG = { theta: 0.0055, phi: 0.0045 };
/** How fast the view follows the hand (higher = tighter). */
const FOLLOW = 11;
const ZOOM_FOLLOW = 7;
/** Momentum after release: decay rate per second. */
const INERTIA_DECAY = 3.6;
/** Pan: metres per pixel per metre of distance; furthest the target may wander. */
const PAN_RATE = 0.0011;
const PAN_MAX = 90;
const OFFSET_DAMPING = 4;

const offset = new Vector3();
const right = new Vector3();
const up = new Vector3();

/** Smooth, unhurried in and out: quintic for long flights reads calmer than cubic. */
const easeFlight = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);

function poseOf(preset: HospitalPreset, aspect: number, out: Pose): Pose {
  out.target.set(...preset.target);
  const f = preset.inside ? 1 : hospitalDistanceFactor(aspect);
  offset.set(...preset.position).sub(out.target).multiplyScalar(f);
  const r = offset.length();
  out.radius = r;
  out.phi = Math.acos(MathUtils.clamp(offset.y / r, -1, 1));
  out.theta = Math.atan2(offset.x, offset.z);
  return out;
}

/** Where the camera should be for the current UI state, and a key that changes with it. */
function destination(): { key: string; preset: HospitalPreset } {
  const { mode, level, tourPreset, journey, toolFocus, layer, inside, space } = useHospitalStore.getState();
  if (tourPreset) return { key: `tour:${tourPreset.key}`, preset: tourPreset.preset };
  if (journey !== null) return { key: `journey:${journey}`, preset: journeyPreset(journey) };
  // Standing on the opened floor, in the room picked (then wherever the visitor walks).
  const room = level && mode === "floors" && space !== null ? archRoomsNow(level)?.rooms[space] : undefined;
  if (level && room) return { key: `space:${level}:${space}`, preset: walkPreset(level, room) };
  // Inside the opened floor, under its services.
  const within = level && mode === "floors" && inside !== null ? insidePreset(level, inside) : null;
  if (within) return { key: `inside:${level}:${inside}`, preset: within };
  // A clinical layer: a plan-like view of the whole floor.
  if (level && mode === "floors" && layer && DETAILED_LEVELS.includes(level)) {
    return { key: `clinical:${level}`, preset: clinicalPreset(level) };
  }
  // A MorphLab tool on the opened floor: closer in on its work.
  const focus = level && mode === "floors" && toolFocus ? toolPreset(level, toolFocus) : null;
  if (focus) return { key: `tool:${level}:${toolFocus}`, preset: focus };
  if (level && (mode === "floors" || mode === "departments")) {
    const opened = mode === "floors" || levelIndex(level) < levelIndex("P0");
    return { key: `${opened ? "open" : "face"}:${level}`, preset: levelPreset(level, opened) };
  }
  if (mode === "floors") return { key: "stack", preset: STACK_PRESET };
  if (mode === "mep") return { key: "mep", preset: { ...OVERVIEW, position: [128, 70, 150] } };
  if (mode === "structure") return { key: "structure", preset: STRUCTURE_PRESET };
  return { key: "overview", preset: OVERVIEW };
}

/** Free screen area: the scene shifts away from the panels. */
function viewOffset(width: number, height: number): [number, number] {
  const { mode, level, tour, journey, space } = useHospitalStore.getState();
  // Touring or following the patient: only the caption card (bottom left) is up.
  if (tour !== null || journey !== null) return width < 768 ? [0, height * 0.16] : [-150, 30];
  // Standing in a room: the room card sits at the bottom; the view stays centred, a touch high.
  if (level && mode === "floors" && space !== null) return [0, width < 768 ? height * 0.14 : 70];
  // Structure tab: its panel sits bottom left.
  if (mode === "structure") return width < 768 ? [0, height * 0.2] : [-170, 40];
  // Phones: the level card sits on top (scene moves down), other panels at the bottom.
  if (width < 768) {
    // A clinical layer: the slim card on top, the layers panel at the bottom.
    if (level && mode === "floors" && useHospitalStore.getState().layer) return [0, height * 0.02];
    return [0, height * (level ? (mode === "floors" ? -0.13 : -0.18) : 0.12)];
  }
  const right = level ? (mode === "floors" ? 230 : 190) : mode === "floors" ? 60 : 0;
  // Detailed opened floors carry the clinical layers panel bottom left.
  const layers = level && mode === "floors" && DETAILED_LEVELS.includes(level);
  const bottom = mode === "departments" || mode === "mep" || layers ? 90 : 40;
  return [right, bottom];
}

const picked = new Vector3();
/** Phones: the level card's foot and the room sheet's top (RoomSheet.tsx PLACE: 9.25rem + 0.75rem up, 36dvh tall). */
const PHONE_CARD_FOOT = 170;
const phoneSheetTop = (height: number) => height - 160 - height * 0.36;

/**
 * Phones with a room data sheet open: the sheet covers the plan's lower half,
 * so the scene shifts to put the picked room in the free strip above it.
 * Worked out without the current offset, so it settles instead of chasing itself.
 */
function phonePickOffset(cam: PerspectiveCamera, width: number, height: number, offX: number, offY: number): [number, number] | null {
  const at = hospitalFrame.pickedAt;
  if (width >= 768 || !at || useHospitalStore.getState().room === null) return null;
  picked.set(at[0], at[1], at[2]).project(cam);
  if (picked.z > 1) return null;
  const x = ((picked.x + 1) / 2) * width + offX;
  const y = ((1 - picked.y) / 2) * height + offY;
  const want = (PHONE_CARD_FOOT + phoneSheetTop(height)) / 2;
  return [MathUtils.clamp(x - width / 2, -width * 0.3, width * 0.3), MathUtils.clamp(y - want, -height * 0.3, height * 0.35)];
}

/** How long a flight between two poses should take. */
function flightSeconds(a: Pose, b: Pose): number {
  const travel =
    a.target.distanceTo(b.target) / 60 +
    Math.abs(angleDelta(a.theta, b.theta)) +
    Math.abs(a.phi - b.phi) +
    Math.abs(Math.log(b.radius / a.radius));
  return MathUtils.clamp(FLIGHT.base + FLIGHT.perUnit * travel, FLIGHT.min, FLIGHT.max);
}

interface Offsets {
  theta: number;
  phi: number;
  zoom: number;
  pan: Vector3;
}
const makeOffsets = (): Offsets => ({ theta: 0, phi: 0, zoom: 1, pan: new Vector3() });
function zeroOffsets(o: Offsets) {
  o.theta = 0;
  o.phi = 0;
  o.zoom = 1;
  o.pan.set(0, 0, 0);
}

/**
 * Hospital camera: flies along an arc to each destination (department,
 * opened floor, MEP view, overview, tour stop), then lets the visitor orbit,
 * zoom and pan. Input sets a goal; the view eases towards it and keeps some
 * momentum after release, so it never jumps. Grabbing mid-flight takes over
 * from wherever the camera is.
 */
export function HospitalCamera() {
  const region = useHospitalStore((s) => s.region);
  const rig = useRef({
    key: "",
    first: true,
    from: makePose(),
    to: makePose(),
    out: makePose(),
    duration: FLIGHT.min,
    /** Displayed offsets from the destination pose (eased). */
    user: makeOffsets(),
    /** Where input wants the offsets to be. */
    goal: makeOffsets(),
    /** Orbit momentum, rad/s. */
    vel: { theta: 0, phi: 0 },
    dragging: false,
    /** A grab during a flight: the next frame hands the camera to the visitor. */
    takeOver: false,
    autoSpeed: 0,
    offX: 0,
    offY: 0,
  });

  useEffect(() => {
    if (!region) return;
    const s = rig.current;
    const points = new Map<number, { x: number; y: number; button: number }>();
    let pinch = 0;
    let mid = { x: 0, y: 0 };
    let lastMove = 0;
    const spread = () => {
      const [a, b] = [...points.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const middle = () => {
      const [a, b] = [...points.values()];
      return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 0, y: 0 };
    };
    const engage = () => {
      hospitalFrame.lastOrbit = performance.now();
      const st = useHospitalStore.getState();
      st.touch();
      st.stopTour();
      st.pauseJourney();
      st.setWalkTour(false);
      // Walking, the view belongs to the visitor's eye: no orbit to take over.
      if (hospitalFrame.fly < 1 && !inWalk()) s.takeOver = true;
    };
    const pan = (dx: number, dy: number) => {
      const r = s.out.radius;
      s.goal.pan.addScaledVector(right, -dx * PAN_RATE * r).addScaledVector(up, dy * PAN_RATE * r);
      s.goal.pan.clampLength(0, PAN_MAX);
    };
    const down = (e: PointerEvent) => {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      pinch = spread();
      mid = middle();
      s.dragging = true;
      s.vel.theta = 0;
      s.vel.phi = 0;
      lastMove = performance.now();
      if (inWalk()) walkGrab(true);
      engage();
    };
    const move = (e: PointerEvent) => {
      const p = points.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (dx === 0 && dy === 0) return;
      hospitalFrame.lastOrbit = performance.now();
      if (inWalk()) {
        // Walking: a one-finger or mouse drag looks round; nothing orbits.
        const now = performance.now();
        const step = Math.max(1, now - lastMove) / 1000;
        lastMove = now;
        if (points.size === 1 && walking()) {
          document.body.style.cursor = "grabbing";
          walkLook(dx, dy, step);
        }
        return;
      }
      if (hospitalFrame.fly < 1) s.takeOver = true;
      document.body.style.cursor = "grabbing";
      if (points.size >= 2) {
        const d = spread();
        if (pinch > 0 && d > 0) s.goal.zoom *= pinch / d;
        pinch = d;
        const m = middle();
        pan(m.x - mid.x, m.y - mid.y);
        mid = m;
        return;
      }
      if (p.button === 2 || e.shiftKey) {
        pan(dx, dy);
        return;
      }
      const now = performance.now();
      const step = Math.max(1, now - lastMove) / 1000;
      lastMove = now;
      const dTheta = -dx * DRAG.theta;
      const dPhi = -dy * DRAG.phi;
      s.goal.theta += dTheta;
      s.goal.phi += dPhi;
      // Velocity for the release fling (smoothed over the last moves).
      s.vel.theta = MathUtils.lerp(s.vel.theta, dTheta / step, 0.5);
      s.vel.phi = MathUtils.lerp(s.vel.phi, dPhi / step, 0.5);
    };
    const up_ = (e: PointerEvent) => {
      if (!points.delete(e.pointerId)) return;
      pinch = spread();
      mid = middle();
      if (points.size === 0) {
        s.dragging = false;
        walkGrab(false, performance.now() - lastMove);
        document.body.style.cursor = "";
        // A hand that stopped before letting go does not fling.
        if (performance.now() - lastMove > 80) {
          s.vel.theta = 0;
          s.vel.phi = 0;
        }
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      engage();
      // Walking: the wheel steps forward and back.
      if (inWalk()) {
        if (walking()) walkWheel(e.deltaY);
        return;
      }
      s.goal.zoom *= Math.exp(MathUtils.clamp(e.deltaY, -120, 120) * 0.0016);
    };
    const menu = (e: Event) => e.preventDefault();
    region.addEventListener("pointerdown", down);
    region.addEventListener("contextmenu", menu);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up_);
    window.addEventListener("pointercancel", up_);
    region.addEventListener("wheel", wheel, { passive: false });
    return () => {
      region.removeEventListener("pointerdown", down);
      region.removeEventListener("contextmenu", menu);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up_);
      window.removeEventListener("pointercancel", up_);
      region.removeEventListener("wheel", wheel);
    };
  }, [region]);

  const cameraRef = useRef<PerspectiveCamera | null>(null);
  // Leaving the page: the camera keeps the site's own lens.
  useEffect(
    () => () => {
      const cam = cameraRef.current;
      if (!cam) return;
      cam.fov = CAMERA_FOV;
      cam.updateProjectionMatrix();
    },
    [],
  );

  useFrame(({ camera, size, scene }, rawDelta) => {
    const s = rig.current;
    const cam = camera as PerspectiveCamera;
    cameraRef.current = cam;
    const dt = Math.min(rawDelta, 0.1);
    const aspect = size.width / size.height;
    const instant = matches(REDUCED_MOTION_QUERY);
    const dest = destination();

    if (dest.key !== s.key) {
      const fresh = s.first;
      s.first = false;
      s.key = dest.key;
      poseOf(dest.preset, aspect, s.to);
      if (fresh) {
        // Arrival: start far out, high and swung round, then glide in.
        poseOf(OVERVIEW, aspect, s.from);
        s.from.radius *= 2.3;
        s.from.phi *= 0.62;
        s.from.theta -= 1.25;
        s.duration = ARRIVAL_SECONDS;
      } else {
        // The pose on screen (the visitor's orbit included) is where the flight starts.
        copyPose(s.out, s.from);
        s.duration = flightSeconds(s.from, s.to);
      }
      zeroOffsets(s.user);
      zeroOffsets(s.goal);
      s.vel.theta = 0;
      s.vel.phi = 0;
      s.takeOver = false;
      hospitalFrame.fly = instant ? 1 : 0;
      hospitalFrame.seq += 1;
      useHospitalStore.getState().setArrived(instant);
    }

    poseOf(dest.preset, aspect, s.to);

    if (s.takeOver && hospitalFrame.fly < 1) {
      // Hand over mid-flight: keep the pose on screen, as offsets from the destination.
      const o = s.out;
      s.user.theta = s.goal.theta = angleDelta(s.to.theta, o.theta);
      s.user.phi = s.goal.phi = o.phi - s.to.phi;
      s.user.zoom = s.goal.zoom = o.radius / s.to.radius;
      s.user.pan.subVectors(o.target, s.to.target);
      s.goal.pan.copy(s.user.pan);
      hospitalFrame.fly = 1;
      useHospitalStore.getState().setArrived(true);
    }
    s.takeOver = false;

    // The arrival waits for the loader to lift, so it plays with the build-up.
    const waiting = !useHospitalStore.getState().sceneReady;
    if (hospitalFrame.fly < 1 && !waiting) {
      hospitalFrame.fly = Math.min(1, hospitalFrame.fly + dt / s.duration);
      if (hospitalFrame.fly >= 1) useHospitalStore.getState().setArrived(true);
    }
    const t = easeFlight(hospitalFrame.fly);
    const pose = t >= 1 ? copyPose(s.to, s.out) : lerpPose(s.from, s.to, t, s.out);

    if (hospitalFrame.fly >= 1) {
      const { goal, user, vel } = s;
      // Momentum after a fling, fading out.
      if (!s.dragging && (vel.theta !== 0 || vel.phi !== 0)) {
        goal.theta += vel.theta * dt;
        goal.phi += vel.phi * dt;
        const k = Math.exp(-INERTIA_DECAY * dt);
        vel.theta *= k;
        vel.phi *= k;
        if (Math.abs(vel.theta) + Math.abs(vel.phi) < 0.002) vel.theta = vel.phi = 0;
      }
      // Slow showcase orbit when nobody touches it: eases in, never snaps.
      const idle = performance.now() - hospitalFrame.lastOrbit > ORBIT_RESUME_MS;
      const { mode, level, tourPreset } = useHospitalStore.getState();
      const wantAuto = idle && !instant && !level && (mode !== "floors" || !!tourPreset) ? AUTO_ROTATE : 0;
      s.autoSpeed = MathUtils.damp(s.autoSpeed, wantAuto, 1.5, dt);
      goal.theta += s.autoSpeed * dt;
      user.theta += s.autoSpeed * dt;

      // Limits, written back into the goal so nothing pushes past them.
      const maxR = dest.preset.maxDistance * (dest.preset.inside ? 1 : hospitalDistanceFactor(aspect));
      goal.zoom = MathUtils.clamp(pose.radius * goal.zoom, dest.preset.minDistance, maxR) / pose.radius;
      const [phiMin, phiMax] = dest.preset.inside ? INSIDE_PHI : [PHI_MIN, PHI_MAX];
      goal.phi = MathUtils.clamp(pose.phi + goal.phi, phiMin, phiMax) - pose.phi;

      if (instant) {
        user.theta = goal.theta;
        user.phi = goal.phi;
        user.zoom = goal.zoom;
        user.pan.copy(goal.pan);
      } else {
        user.theta = MathUtils.damp(user.theta, goal.theta, FOLLOW, dt);
        user.phi = MathUtils.damp(user.phi, goal.phi, FOLLOW, dt);
        // Zoom eases in log space, so in and out feel the same.
        user.zoom = Math.exp(MathUtils.damp(Math.log(user.zoom), Math.log(goal.zoom), ZOOM_FOLLOW, dt));
        user.pan.lerp(goal.pan, 1 - Math.exp(-FOLLOW * dt));
      }
      pose.radius *= user.zoom;
      pose.phi += user.phi;
      pose.theta += user.theta;
      pose.target.add(user.pan);
    }

    // A room view opens the lens up (wider still on portrait screens); everywhere else, the page's own.
    const lens = dest.preset.fov ? (aspect < 1 ? dest.preset.fov.portrait : dest.preset.fov.landscape) : CAMERA_FOV;
    const fov = instant ? lens : MathUtils.damp(cam.fov, lens, 3.5, dt);
    if (Math.abs(fov - cam.fov) > 1e-3) cam.fov = Math.abs(fov - lens) < 0.01 ? lens : fov;
    applyPose(cam, pose.radius, pose.phi, pose.theta, pose.target);
    // Screen axes for panning (read by the input handlers).
    cam.updateMatrixWorld();
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    if (scene.fog instanceof Fog) {
      // Fog must reach full density inside the far plane, or the ground's
      // clipped edge shows as a hard horizon (portrait screens sit far back).
      // Inside a storey: the fog stays out at the far end of the plate.
      const reach = dest.preset.inside ? Math.max(pose.radius, 24) : pose.radius;
      scene.fog.far = Math.min(reach * 4.2, cam.far * FOG_FAR_SHARE);
      scene.fog.near = Math.min(reach * 0.9, scene.fog.far * 0.45);
    }

    const [ox, oy] = phonePickOffset(cam, size.width, size.height, s.offX, s.offY) ?? viewOffset(size.width, size.height);
    s.offX = instant ? ox : MathUtils.damp(s.offX, ox, OFFSET_DAMPING, dt);
    s.offY = instant ? oy : MathUtils.damp(s.offY, oy, OFFSET_DAMPING, dt);
    cam.setViewOffset(size.width, size.height, s.offX, s.offY, size.width, size.height);
    cam.updateProjectionMatrix();
  });

  return null;
}
