"use client";

import { useEffect, useMemo } from "react";
import { AdditiveBlending } from "three";
import { Grid, Line } from "@react-three/drei";
import { BUILDING } from "@/lib/building";
import { footprintAOTexture, radialGlowTexture } from "./textures";

const { width: FW, depth: FD } = BUILDING;
const PAD = { w: 30, d: 22, h: 0.16 };

/** CAD-style site boundary: rectangle offset from the plinth with corner ticks. */
function SiteOutline() {
  const w = PAD.w / 2 + 2;
  const d = PAD.d / 2 + 2;
  const y = 0.02;
  const tick = 1.2;
  return (
    <group>
      <Line
        points={[
          [-w, y, -d],
          [w, y, -d],
          [w, y, d],
          [-w, y, d],
          [-w, y, -d],
        ]}
        color="#1BA3E0"
        lineWidth={1}
        dashed
        dashSize={0.8}
        gapSize={0.5}
        transparent
        opacity={0.55}
      />
      {[
        [-w, -d],
        [w, -d],
        [w, d],
        [-w, d],
      ].map(([x, z]) => (
        <Line
          key={`${x}${z}`}
          points={[
            [x - Math.sign(x) * -tick, y, z],
            [x, y, z],
            [x, y, z - Math.sign(z) * -tick],
          ]}
          color="#6FE3FF"
          lineWidth={1.6}
          transparent
          opacity={0.8}
        />
      ))}
    </group>
  );
}

export function Ground() {
  const textures = useMemo(
    () => ({
      pool: radialGlowTexture("255,186,112"),
      ao: footprintAOTexture((FW + 6) / (FD + 6)),
    }),
    [],
  );
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);

  return (
    <group name="ground">
      {/* Dark ground that receives the moon shadow */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[3000, 3000]} />
        <meshStandardMaterial color="#060f15" roughness={0.92} metalness={0.05} />
      </mesh>

      {/* Blueprint grid fading into the night */}
      <Grid
        position={[0, 0.01, 0]}
        args={[10, 10]}
        infiniteGrid
        cellSize={1}
        cellThickness={0.6}
        cellColor="#0e2c3c"
        sectionSize={4}
        sectionThickness={1.1}
        sectionColor="#17567a"
        fadeDistance={85}
        fadeStrength={1.6}
        fadeFrom={0}
      />

      {/* Site plinth */}
      <mesh position={[0, PAD.h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[PAD.w, PAD.h, PAD.d]} />
        <meshStandardMaterial color="#0d1c24" roughness={0.7} metalness={0.2} />
      </mesh>

      {/* Baked contact shadow under the building */}
      <mesh rotation-x={-Math.PI / 2} position={[0, PAD.h + 0.005, 0]} renderOrder={1}>
        <planeGeometry args={[FW + 6, FD + 6]} />
        <meshBasicMaterial map={textures.ao} transparent opacity={0.8} depthWrite={false} />
      </mesh>

      {/* Warm light spilling from the lit floors onto the ground */}
      <mesh rotation-x={-Math.PI / 2} position={[0, PAD.h + 0.01, 0]} renderOrder={2}>
        <planeGeometry args={[FW * 2.1, FD * 2.4]} />
        <meshBasicMaterial
          map={textures.pool}
          color="#ffc07e"
          transparent
          opacity={0.2}
          blending={AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <SiteOutline />
    </group>
  );
}
