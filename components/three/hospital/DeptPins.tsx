"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { DEPARTMENTS, pinPosition } from "@/lib/hospital";
import { hospitalDom, useHospitalStore } from "@/lib/hospitalStore";
import { forceBlockers, isBlocked, tickBlockers } from "./overlay";

/**
 * Pins the department buttons (real DOM, in the page overlay) to their spots
 * on the facade every frame. Pins facing away from the camera (behind the
 * building), off screen, or under a panel are hidden.
 */
export function DeptPins() {
  const v = useMemo(() => new Vector3(), []);
  const positions = useMemo(() => DEPARTMENTS.map((d) => ({ id: d.id, p: pinPosition(d.id) })), []);
  const shown = useRef(false);
  useFrame(({ camera, size }) => {
    const { mode } = useHospitalStore.getState();
    const show = mode === "departments";
    if (show && !shown.current) forceBlockers();
    shown.current = show;
    if (show) tickBlockers();
    for (const { id, p } of positions) {
      const el = hospitalDom.pins[id];
      if (!el) continue;
      const [x, y, z] = p;
      // South facade pins only read from the south half.
      const facing = camera.position.z - z > -10;
      v.set(x, y, z).project(camera);
      const sx = ((v.x + 1) / 2) * size.width;
      const sy = ((1 - v.y) / 2) * size.height;
      const onScreen = v.z < 1 && sx > 12 && sx < size.width - 12 && sy > 12 && sy < size.height - 12;
      const visible = show && facing && onScreen && !isBlocked(sx, sy);
      const state = visible ? "on" : "off";
      if (el.dataset.state !== state) el.dataset.state = state;
      if (!visible) continue;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      const side = sx > size.width * 0.62 ? "left" : "right";
      if (el.dataset.side !== side) el.dataset.side = side;
    }
  });
  return null;
}
