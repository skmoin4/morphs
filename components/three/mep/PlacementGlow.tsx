"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, PointsMaterial, type Points } from "three";
import { radialGlowTexture } from "../scene/textures";
import { readProgress, seg } from "./progress";
import type { ProgressInput } from "./types";

export interface GlowItem {
  /** Floor-local position of the element. */
  position: readonly [number, number, number];
  /** Build progress at which the element lands. */
  at: number;
}

/** Flash shape, in build progress: quick rise into the landing, slower fade after it. */
const RISE = 0.015;
const FADE = 0.07;
/** Above 1, so the composer's bloom catches the flash. */
const PEAK = 2.4;

interface PlacementGlowProps {
  items: readonly GlowItem[];
  progress: ProgressInput;
  /** Glow tint, "r,g,b" 0..255. */
  rgb: string;
  /** World-size of each glow. */
  size?: number;
  /** Optional per-item weight read every frame (0 hides that item's flash). */
  weight?: (index: number) => number;
}

/**
 * A short glow on each element as the build places it, so every step of a
 * scrubbed build reads on screen (small parts are only a few pixels from the
 * chapter cameras). One draw call; all flashes are out once the build is done.
 */
export function PlacementGlow({ items, progress, rgb, size = 1.2, weight }: PlacementGlowProps) {
  const ref = useRef<Points>(null);
  const applied = useRef(-1);

  const { geometry, material } = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(
        items.flatMap((it) => [...it.position]),
        3,
      ),
    );
    geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(items.length * 3), 3));
    const material = new PointsMaterial({
      size,
      map: radialGlowTexture(rgb),
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    return { geometry, material };
  }, [items, rgb, size]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(() => {
    const p = readProgress(progress);
    if (p === applied.current && !weight) return;
    applied.current = p;
    const colors = geometry.getAttribute("color");
    let lit = false;
    items.forEach((it, i) => {
      // Ends by the time the build completes, even for the last elements.
      const end = Math.min(it.at + FADE, 1);
      const fade = end > it.at ? seg(p, it.at, end) : p >= it.at ? 1 : 0;
      const f = seg(p, it.at - RISE, it.at) * (1 - fade) * (weight ? weight(i) : 1) * PEAK;
      colors.setXYZ(i, f, f, f);
      if (f > 0) lit = true;
    });
    colors.needsUpdate = true;
    if (ref.current) ref.current.visible = lit;
  });

  return (
    <points
      ref={ref}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={4}
      visible={false}
      // Never a click target (the building handles its own clicks).
      raycast={() => null}
    />
  );
}
