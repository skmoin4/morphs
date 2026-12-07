"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { DirectionalLight } from "three";
import { stageFrame } from "@/lib/stage";

/**
 * Night lighting: cool moon key (the ONLY shadow caster), blue rim from behind,
 * sky/ground hemisphere fill. Warm light comes from the emissive interiors.
 *
 * The scene is static (the camera moves, not the building), so the shadow map
 * is rendered once instead of every frame. Call `refreshShadows(gl)` when
 * geometry moves (floor lift in Phase 6).
 */
export function refreshShadows(gl: { shadowMap: { needsUpdate: boolean } }) {
  gl.shadowMap.needsUpdate = true;
}

/**
 * Neutral work light over the Level 1 ceiling void, faded in by
 * stageFrame.work when the floors above lift away. No shadows.
 */
function WorkLight() {
  const light = useRef<DirectionalLight>(null);
  useFrame(() => {
    if (light.current) light.current.intensity = stageFrame.work * 1.15;
  });
  return <directionalLight ref={light} position={[6, 40, 14]} intensity={0} color="#f2f6ff" />;
}

export function Lights({ shadowMapSize = 2048 }: { shadowMapSize?: number }) {
  const moon = useRef<DirectionalLight>(null);
  const shadowsBaked = useRef(false);

  useEffect(() => {
    shadowsBaked.current = false;
  }, [shadowMapSize]);

  // Priority 0: runs before the stage render, without taking over rendering.
  useFrame(({ gl }) => {
    if (shadowsBaked.current) return;
    gl.shadowMap.autoUpdate = false;
    refreshShadows(gl);
    shadowsBaked.current = true;
  });

  return (
    <>
      <hemisphereLight args={["#7fa9c9", "#050d12", 0.5]} />
      <WorkLight />
      <directionalLight
        ref={moon}
        position={[-26, 42, 22]}
        intensity={1.25}
        color="#cfe3ff"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={34}
        shadow-camera-bottom={-34}
        shadow-camera-near={1}
        shadow-camera-far={150}
      />
      <directionalLight position={[30, 18, -34]} intensity={0.9} color="#46aedd" />
    </>
  );
}
