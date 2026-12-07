"use client";

import { useEffect, useMemo } from "react";
import { MeshStandardMaterial, RepeatWrapping } from "three";
import { BUILDING } from "@/lib/building";
import { LEVEL } from "@/lib/mep";
import { canvasTexture, seeded } from "./textures";

const { width: FW, depth: FD } = BUILDING;
/** Standard 600 × 600 suspended ceiling tiles. */
const TILE = 0.6;

/** Level 1 suspended ceiling, seen from above once the floors lift: the canvas the services sit on. */
export function Ceiling() {
  const material = useMemo(() => {
    const s = 128;
    const rnd = seeded(5);
    const map = canvasTexture(s, s, (ctx) => {
      ctx.fillStyle = "#a3b0b8";
      ctx.fillRect(0, 0, s, s);
      // Subtle tile mottling so the plane does not read as flat plastic.
      for (let i = 0; i < 220; i++) {
        const v = 150 + Math.floor(rnd() * 30);
        ctx.fillStyle = `rgba(${v},${v + 10},${v + 16},0.25)`;
        ctx.fillRect(rnd() * s, rnd() * s, 2, 2);
      }
      // T-bar grid
      ctx.strokeStyle = "#6c7a83";
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, s, s);
    });
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set((FW - 0.3) / TILE, (FD - 0.3) / TILE);
    return new MeshStandardMaterial({ map, roughness: 0.92, metalness: 0 });
  }, []);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );

  return (
    <mesh name="ceiling" position={[0, LEVEL.ceilingY, 0]} rotation-x={-Math.PI / 2} material={material} receiveShadow>
      <planeGeometry args={[FW - 0.3, FD - 0.3]} />
    </mesh>
  );
}
