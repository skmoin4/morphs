"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, DoubleSide, MeshBasicMaterial, PlaneGeometry, type Mesh } from "three";
import { BUILDING } from "@/lib/building";
import { LEVEL } from "@/lib/mep";
import { canvasTexture } from "../scene/textures";
import type { MorphChannel } from "../fx/blueprint";
import { readProgress } from "./progress";
import type { ProgressInput } from "./types";

const DEPTH = BUILDING.depth - 0.4;
/** From just under the ceiling tiles up to the slab above. */
const HEIGHT = LEVEL.slabY - LEVEL.ceilingY + 0.1;
const sheetGeo = new PlaneGeometry(DEPTH, HEIGHT).rotateY(Math.PI / 2);
/** Sheet stays inside the building's services zone. */
const X_RANGE = 11.6;

/** Light curtain texture: bright foot on the ceiling, fading up, soft at both ends. */
function curtainTexture(rgb: string) {
  return canvasTexture(256, 64, (ctx) => {
    const up = ctx.createLinearGradient(0, 64, 0, 0);
    up.addColorStop(0, `rgba(${rgb},0.95)`);
    up.addColorStop(0.12, `rgba(${rgb},0.45)`);
    up.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = up;
    ctx.fillRect(0, 0, 256, 64);
    // Fine scan lines across the curtain.
    ctx.fillStyle = `rgba(${rgb},0.18)`;
    for (let y = 4; y < 60; y += 7) ctx.fillRect(0, y, 256, 1);
    // Soft ends (front and back of the building).
    ctx.globalCompositeOperation = "destination-in";
    const ends = ctx.createLinearGradient(0, 0, 256, 0);
    ends.addColorStop(0, "rgba(0,0,0,0)");
    ends.addColorStop(0.08, "rgba(0,0,0,1)");
    ends.addColorStop(0.92, "rgba(0,0,0,1)");
    ends.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, 256, 64);
  });
}

interface MorphSweepProps {
  channel: MorphChannel;
  progress: ProgressInput;
  /** Tint, "r,g,b" 0..255. */
  color: string;
}

/**
 * The visible "morph line" of an MEP build: a thin curtain of light riding
 * the channel's trailing front across Level 1 (floor-local; the front is a
 * world x, and the building sits at x = 0). Only shown while it sweeps.
 */
export function MorphSweep({ channel, progress, color }: MorphSweepProps) {
  const ref = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: curtainTexture(color),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        // Above 1 once bloom's threshold is applied: the foot line glows.
        color: "#ffffff",
      }),
    [color],
  );
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const p = readProgress(progress);
    const x = channel.trail.value;
    const live = p > 0 && p < 1 && Math.abs(x) < X_RANGE;
    mesh.visible = live;
    if (!live) return;
    mesh.position.x = x;
    // Fade in from the first metres and out over the last ones.
    const edge = Math.min(1, (X_RANGE - Math.abs(x)) / 1.5);
    (mesh.material as MeshBasicMaterial).opacity = edge;
  });

  return (
    <mesh
      ref={ref}
      geometry={sheetGeo}
      material={material}
      position={[0, LEVEL.ceilingY + HEIGHT / 2 - 0.05, 0]}
      visible={false}
      frustumCulled={false}
      renderOrder={5}
      raycast={() => null}
    />
  );
}
