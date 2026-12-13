"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  Matrix4,
  MeshBasicMaterial,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { exploreFrame } from "@/lib/explore";
import { level1, useLevel1 } from "@/lib/level1";
import { PLAN_Y } from "@/lib/plan";
import { pickPlan, pickRay, targetById, type Box } from "@/lib/properties";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { planAnchor } from "../plan/PlanView";
import { visibleNow } from "./ExploreController";

/** A press that moved further than this (px) was an orbit drag, not a click. */
const CLICK_SLOP = 8;

/** Elements can be picked on Level 1 (floor and plugin views), not while a staged scene covers it. */
function pickable(): boolean {
  const s = useAppStore.getState();
  if (!s.exploreOpen || s.attract || s.exploreState === "exterior") return false;
  if (exploreFrame.fly.t < 1) return false;
  const { smartdesign, isometric, productivity } = stageFrame.presence;
  return Math.max(smartdesign, isometric, productivity) < 0.3;
}

/**
 * Click (or tap) an element on Level 1 to see its properties; hover shows
 * which one is under the pointer. Hit tests run against simple boxes per
 * element (lib/properties.ts), in Level 1's own frame: through the 3D model,
 * or on the plan drawing when the plan view is up. Listens on the explore
 * region, next to the orbit controls (a press that moves is a drag).
 */
export function ElementPicker() {
  const region = useAppStore((s) => s.exploreRegion);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const tmp = useMemo(
    () => ({ ray: new Raycaster(), ndc: new Vector2(), inv: new Matrix4(), o: new Vector3(), d: new Vector3() }),
    [],
  );

  useEffect(() => {
    if (!region) return;
    const store = useAppStore.getState;

    const pickAt = (clientX: number, clientY: number): string | null => {
      const anchor = planAnchor.current;
      if (!anchor || !pickable()) return null;
      const rect = gl.domElement.getBoundingClientRect();
      tmp.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      camera.updateMatrixWorld();
      tmp.ray.setFromCamera(tmp.ndc, camera);
      anchor.updateWorldMatrix(true, false);
      tmp.inv.copy(anchor.matrixWorld).invert();
      const o = tmp.o.copy(tmp.ray.ray.origin).applyMatrix4(tmp.inv);
      const d = tmp.d.copy(tmp.ray.ray.direction).transformDirection(tmp.inv);
      const L = level1();
      const visible = visibleNow();
      if (stageFrame.plan.sheet > 0.5) {
        // The drawing lies on the ceiling: where the ray meets it.
        if (Math.abs(d.y) < 1e-6) return null;
        const t = (PLAN_Y - o.y) / d.y;
        if (t < 0) return null;
        return pickPlan(L, o.x + d.x * t, o.z + d.z * t, visible);
      }
      return pickRay(L, [o.x, o.y, o.z], [d.x, d.y, d.z], visible);
    };

    let down: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    };
    const onUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || start.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_SLOP || !pickable()) return;
      const hit = pickAt(e.clientX, e.clientY);
      // An empty click clears the selection, like Revit.
      store().select(hit);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const hit = down ? null : pickAt(e.clientX, e.clientY);
      store().setHovered(hit);
      store().setHover3d(hit !== null);
    };
    const onLeave = () => {
      store().setHovered(null);
      store().setHover3d(false);
    };
    region.addEventListener("pointerdown", onDown);
    region.addEventListener("pointerup", onUp);
    region.addEventListener("pointermove", onMove);
    region.addEventListener("pointerleave", onLeave);
    return () => {
      region.removeEventListener("pointerdown", onDown);
      region.removeEventListener("pointerup", onUp);
      region.removeEventListener("pointermove", onMove);
      region.removeEventListener("pointerleave", onLeave);
      onLeave();
    };
  }, [region, camera, gl, tmp]);

  return null;
}

const unitBox = new BoxGeometry(1, 1, 1);
const unitEdges = new EdgesGeometry(unitBox);
/** Above 1: the outline blooms a little, like Revit's selection glow. */
const SELECT = new Color("#6FE3FF").multiplyScalar(1.6);
/** Shared for the app's lifetime, like the MEP materials (Level 1 lives as long as the canvas). */
const MATS = {
  fill: new MeshBasicMaterial({ color: SELECT, transparent: true, opacity: 0.14, depthWrite: false, blending: AdditiveBlending }),
  edge: new LineBasicMaterial({ color: SELECT, transparent: true, opacity: 0.95, depthWrite: false }),
  hoverFill: new MeshBasicMaterial({ color: SELECT, transparent: true, opacity: 0.06, depthWrite: false, blending: AdditiveBlending }),
  hoverEdge: new LineBasicMaterial({ color: SELECT, transparent: true, opacity: 0.45, depthWrite: false }),
};

/**
 * Selection and hover outlines in the 3D model (inside the services group,
 * so they flatten and hide with it when the plan view takes over; the plan
 * draws its own, PlanView).
 */
export function SelectionBoxes() {
  const L = useLevel1();
  const selected = useAppStore((s) => s.selected);
  const hovered = useAppStore((s) => s.hovered);
  const mats = MATS;

  // A slow breath on the selection outline.
  useFrame(({ clock }) => {
    MATS.edge.opacity = 0.7 + 0.25 * Math.sin(clock.elapsedTime * 3.2);
  });

  const sel = selected ? targetById(L, selected) : undefined;
  const hov = hovered && hovered !== selected ? targetById(L, hovered) : undefined;
  const render = (boxes: readonly Box[], fill: MeshBasicMaterial, edge: LineBasicMaterial, key: string) =>
    boxes.map((b, i) => {
      const pad = 0.03;
      const position: [number, number, number] = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      const scale: [number, number, number] = [b[3] - b[0] + pad, b[4] - b[1] + pad, b[5] - b[2] + pad];
      return (
        <group key={`${key}-${i}`} position={position} scale={scale}>
          <mesh geometry={unitBox} material={fill} renderOrder={6} raycast={() => null} />
          <lineSegments geometry={unitEdges} material={edge} renderOrder={6} raycast={() => null} />
        </group>
      );
    });

  if (!sel && !hov) return null;
  return (
    <group name="selection">
      {sel && render(sel.boxes, mats.fill, mats.edge, "sel")}
      {hov && render(hov.boxes, mats.hoverFill, mats.hoverEdge, "hov")}
    </group>
  );
}
