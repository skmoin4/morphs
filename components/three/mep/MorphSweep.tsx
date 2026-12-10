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
/** Default band: from just under the ceiling tiles up to the slab above. */
const BAND = { bottom: LEVEL.ceilingY - 0.05, top: LEVEL.slabY + 0.05 } as const;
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
  /** Floor-local height band the curtain covers (default: the services zone above the ceiling). */
  bottom?: number;
  top?: number;
}

/**
 * The visible "morph line" of an MEP build: a thin curtain of light riding
 * the channel's trailing front across Level 1 (floor-local; the front is a
 * world x, and the building sits at x = 0). Only shown while it sweeps.
 */
export function MorphSweep({ channel, progress, color, bottom = BAND.bottom, top = BAND.top }: MorphSweepProps) {
  const ref = useRef<Mesh>(null);
  const geometry = useMemo(() => new PlaneGeometry(DEPTH, top - bottom).rotateY(Math.PI / 2), [bottom, top]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: curtainTexture(color),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        // Additive: draw order is irrelevant, so skip three's two-pass DoubleSide (a program re-check per frame).
        forceSinglePass: true,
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
      geometry={geometry}
      material={material}
      position={[0, (bottom + top) / 2, 0]}
      visible={false}
      frustumCulled={false}
      renderOrder={5}
      raycast={() => null}
    />
  );
}
