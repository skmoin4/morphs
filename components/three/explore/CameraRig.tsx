"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Fog, MathUtils, Vector3, type PerspectiveCamera } from "three";
import { CAMERA, distanceFactor, type CameraPreset } from "@/lib/camera";
import { exploreFrame, exploreOffset, ORBIT_RESUME_MS } from "@/lib/explore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { planFraming } from "@/lib/plan";
import { applyPose, copyPose, lerpPose, makePose, poseFromPoints, poseFromPreset } from "@/lib/pose";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";

const AUTO_ROTATE = 0.05;
/** Orbit limits: never under the ground, never straight down. */
const PHI_MIN = 0.2;
const PHI_MAX = 1.42;
const DRAG = { theta: 0.006, phi: 0.005 };
const OFFSET_DAMPING = 4;

/**
 * Explore-mode camera (CLAUDE.md §5 "Explore mode"). Flies to each state's
 * preset along an arc (spherical blend from wherever the camera is, so an
 * interrupted flight just turns), then lets the visitor orbit and zoom within
 * the preset's limits. The projection shifts so the subject clears the panel.
 */
export function ExploreCameraRig() {
  const region = useAppStore((s) => s.exploreRegion);
  const rig = useRef({
    seq: -1,
    active: false,
    from: makePose(),
    to: makePose(),
    out: makePose(),
    look: new Vector3(),
    /** Visitor orbit on top of the arrived pose. */
    user: { theta: 0, phi: 0, zoom: 1 },
    offX: 0,
    offY: 0,
  });

  // Drag to orbit, wheel / pinch to zoom, on the explore region only.
  useEffect(() => {
    if (!region) return;
    const points = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const user = rig.current.user;
    const settled = () => exploreFrame.fly.t >= 1;
    const spread = () => {
      const [a, b] = [...points.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    const down = (e: PointerEvent) => {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = spread();
    };
    const move = (e: PointerEvent) => {
      const p = points.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!settled()) return;
      exploreFrame.lastOrbit = performance.now();
      if (points.size >= 2) {
        const d = spread();
        if (pinch > 0 && d > 0) user.zoom *= pinch / d;
        pinch = d;
      } else {
        user.theta -= dx * DRAG.theta;
        user.phi -= dy * DRAG.phi;
      }
    };
    const up = (e: PointerEvent) => {
      points.delete(e.pointerId);
      pinch = spread();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!settled()) return;
      exploreFrame.lastOrbit = performance.now();
      user.zoom *= Math.exp(e.deltaY * 0.0012);
    };

    region.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    region.addEventListener("wheel", wheel, { passive: false });
    return () => {
      region.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      region.removeEventListener("wheel", wheel);
    };
  }, [region]);

  useFrame(({ camera, size, scene }, rawDelta) => {
    const s = rig.current;
    const cam = camera as PerspectiveCamera;
    if (stageFrame.cameraMode !== "explore") {
      s.active = false;
      return;
    }
    const dt = Math.min(rawDelta, 0.1);
    const aspect = size.width / size.height;

    if (!s.active) {
      // Taking over from the scroll camera: keep its framing as the start.
      s.active = true;
      s.offX = cam.view?.enabled ? cam.view.offsetX : 0;
      s.offY = cam.view?.enabled ? cam.view.offsetY : 0;
    }
    if (exploreFrame.seq !== s.seq) {
      // New destination: start from exactly where the camera is now.
      s.seq = exploreFrame.seq;
      s.look.set(stageFrame.lookAt.x, stageFrame.lookAt.y, stageFrame.lookAt.z);
      poseFromPoints(cam.position, s.look, s.from);
      s.user.theta = 0;
      s.user.phi = 0;
      s.user.zoom = 1;
    }

    const dest: CameraPreset = exploreFrame.dest ?? CAMERA.exterior;
    poseFromPreset(dest, aspect, s.to);
    if (dest.plan) s.to.radius = planFraming(size.width, size.height, "explore").radius;
    const t = exploreFrame.fly.t;
    const pose = t >= 1 ? copyPose(s.to, s.out) : lerpPose(s.from, s.to, t, s.out);

    if (t >= 1) {
      const resting = performance.now() - exploreFrame.lastOrbit > ORBIT_RESUME_MS;
      if (exploreFrame.autoRotate && resting && !matches(REDUCED_MOTION_QUERY)) {
        s.user.theta += dt * AUTO_ROTATE;
      }
      // Clamp the visitor's orbit to the preset limits (and keep the clamp, so it never winds up).
      const radius = MathUtils.clamp(
        pose.radius * s.user.zoom,
        dest.minDistance,
        dest.maxDistance * distanceFactor(aspect),
      );
      s.user.zoom = radius / pose.radius;
      // Plan view: zoom only; turning or tilting would skew the drawing.
      if (dest.plan) s.user.theta = s.user.phi = 0;
      const phi = dest.plan ? pose.phi : MathUtils.clamp(pose.phi + s.user.phi, PHI_MIN, PHI_MAX);
      s.user.phi = phi - pose.phi;
      pose.radius = radius;
      pose.phi = phi;
      pose.theta += s.user.theta;
    }

    applyPose(cam, pose.radius, pose.phi, pose.theta, pose.target);
    stageFrame.lookAt.x = pose.target.x;
    stageFrame.lookAt.y = pose.target.y;
    stageFrame.lookAt.z = pose.target.z;
    if (scene.fog instanceof Fog) {
      scene.fog.near = pose.radius * 0.9;
      scene.fog.far = pose.radius * 3;
    }

    // Projection shift eases with the panel opening / closing.
    const { exploreState, currentPlugin, planView } = useAppStore.getState();
    const [ox, oy] = exploreOffset(size.width, size.height, exploreState, currentPlugin, planView);
    s.offX = MathUtils.damp(s.offX, ox, OFFSET_DAMPING, dt);
    s.offY = MathUtils.damp(s.offY, oy, OFFSET_DAMPING, dt);
    cam.setViewOffset(size.width, size.height, s.offX, s.offY, size.width, size.height);
    cam.updateProjectionMatrix();
  });

  return null;
}
