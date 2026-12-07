"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { HOTSPOTS, type Vec3 } from "@/lib/camera";
import { exploreDom } from "@/lib/explore";
import { CHAPTER_ORDER } from "@/lib/journey";
import { stageFrame } from "@/lib/stage";

/**
 * Pins the explore hotspot buttons (HTML, in the explore overlay) to their
 * 3D positions on Level 1 every frame. The buttons stay real DOM: crisp,
 * clickable, and mirrored by the HUD buttons for keyboard users.
 */
export function Hotspots() {
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    if (stageFrame.cameraMode !== "explore") return;
    for (const id of CHAPTER_ORDER) {
      const el = exploreDom.hotspots[id];
      if (!el) continue;
      const [hx, hy, hz]: Vec3 = HOTSPOTS[id];
      v.set(hx, hy, hz).project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      // Near the right edge the label opens to the left of its dot, so it is never cut off.
      const side = x > size.width * 0.66 ? "left" : "right";
      if (el.dataset.side !== side) el.dataset.side = side;
    }
  });
  return null;
}
