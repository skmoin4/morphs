"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type Ref } from "react";
import {
  BoxGeometry,
  DoubleSide,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Group,
  type InstancedMesh,
} from "three";
import { BUILDING, GLASS } from "@/lib/building";
import { withXray } from "../fx/blueprint";
import { windowBaysTexture } from "./textures";

const { width: FW, depth: FD, floorHeight: FH, mullionSpacing } = BUILDING;

/**
 * One material set per floor so floors can fade / lift independently.
 * `fadeable` floors (above Level 1) are transparent from the start, at full
 * opacity: switching `transparent` later would recompile shaders mid-scroll.
 */
export function createFloorMaterials(seed: number, fadeable = false) {
  const bays = windowBaysTexture(seed);
  const mats = {
    slab: new MeshStandardMaterial({ color: "#7d8a92", roughness: 0.78, metalness: 0.02 }),
    spandrel: new MeshStandardMaterial({ color: "#e4eaee", roughness: 0.45, metalness: 0.05 }),
    frame: new MeshStandardMaterial({ color: "#252c31", roughness: 0.32, metalness: 0.75 }),
    glass: new MeshPhysicalMaterial({
      color: "#3f6f88",
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      side: DoubleSide,
      // One pass for both faces: three otherwise draws transparent DoubleSide in two passes,
      // flipping `side` and re-resolving the shader program every frame. A flat pane looks the same.
      forceSinglePass: true,
      envMapIntensity: 1.1,
      clearcoat: 0.7,
      clearcoatRoughness: 0.05,
      ior: 1.5,
    }),
    interior: new MeshStandardMaterial({
      color: "#05090c",
      emissive: "#ffc68a",
      emissiveMap: bays,
      emissiveIntensity: 1.5,
      roughness: 0.9,
    }),
  };
  if (fadeable) for (const m of Object.values(mats)) m.transparent = true;
  // Scroll story X-ray (scene/XRay.tsx). Glass is faint: boost it so its edges read in the wireframe.
  return withXray(mats, { glass: 1 / mats.glass.opacity });
}
export type FloorMaterials = ReturnType<typeof createFloorMaterials>;

/** Mullion transforms for one storey: [x, z, sx, sz]. Vertical every 2 m (matches the logo grid). */
function mullionLayout(): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let x = -FW / 2; x <= FW / 2 + 0.001; x += mullionSpacing) {
    out.push([x, FD / 2, 0.12, 0.2], [x, -FD / 2, 0.12, 0.2]);
  }
  for (let z = -FD / 2 + mullionSpacing; z <= FD / 2 - mullionSpacing + 0.001; z += mullionSpacing) {
    out.push([FW / 2, z, 0.2, 0.12], [-FW / 2, z, 0.2, 0.12]);
  }
  return out;
}
const MULLIONS = mullionLayout();
const unitBox = new BoxGeometry(1, 1, 1);

function Mullions({ material }: { material: MeshStandardMaterial }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    MULLIONS.forEach(([x, z, sx, sz], i) => {
      m.makeScale(sx, GLASS.height, sz).setPosition(x, GLASS.centerY, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <instancedMesh
      ref={ref}
      args={[unitBox, material, MULLIONS.length]}
      castShadow
      receiveShadow
    />
  );
}

interface FloorProps {
  index: number;
  /** Height of the lit interior volume. Level 1 is lower: services sit above its ceiling. */
  interiorHeight: number;
  seed: number;
  /** Can fade out when the floors above Level 1 lift away. */
  fadeable?: boolean;
  ref?: Ref<Group>;
  /** Floor-local content (Level 1: ceiling and services). */
  children?: ReactNode;
}

export function Floor({ index, interiorHeight, seed, fadeable = false, ref, children }: FloorProps) {
  const mats = useMemo(() => createFloorMaterials(seed, fadeable), [seed, fadeable]);
  useEffect(
    () => () => {
      mats.interior.emissiveMap?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );

  const gh = GLASS.height;
  const gy = GLASS.centerY;

  return (
    <group ref={ref} position={[0, index * FH, 0]} userData={{ materials: mats }}>
      {/* Slab */}
      <mesh position={[0, 0.15, 0]} material={mats.slab} castShadow receiveShadow>
        <boxGeometry args={[FW + 0.4, 0.3, FD + 0.4]} />
      </mesh>

      {/* Lit interior volume (emissive window bays) */}
      <mesh name="interior" position={[0, 0.32 + interiorHeight / 2, 0]} material={mats.interior}>
        <boxGeometry args={[FW - 1.4, interiorHeight, FD - 1.4]} />
      </mesh>

      {/* Curtain wall glass */}
      <mesh position={[0, gy, FD / 2]} material={mats.glass} renderOrder={2}>
        <boxGeometry args={[FW, gh, 0.04]} />
      </mesh>
      <mesh position={[0, gy, -FD / 2]} material={mats.glass} renderOrder={2}>
        <boxGeometry args={[FW, gh, 0.04]} />
      </mesh>
      <mesh position={[FW / 2, gy, 0]} material={mats.glass} renderOrder={2}>
        <boxGeometry args={[0.04, gh, FD]} />
      </mesh>
      <mesh position={[-FW / 2, gy, 0]} material={mats.glass} renderOrder={2}>
        <boxGeometry args={[0.04, gh, FD]} />
      </mesh>

      <Mullions material={mats.frame} />

      {/* White spandrel band at slab edge */}
      <mesh position={[0, 0.55, FD / 2]} material={mats.spandrel} castShadow receiveShadow>
        <boxGeometry args={[FW + 0.3, 0.5, 0.26]} />
      </mesh>
      <mesh position={[0, 0.55, -FD / 2]} material={mats.spandrel} castShadow receiveShadow>
        <boxGeometry args={[FW + 0.3, 0.5, 0.26]} />
      </mesh>
      <mesh position={[FW / 2, 0.55, 0]} material={mats.spandrel} castShadow receiveShadow>
        <boxGeometry args={[0.26, 0.5, FD + 0.3]} />
      </mesh>
      <mesh position={[-FW / 2, 0.55, 0]} material={mats.spandrel} castShadow receiveShadow>
        <boxGeometry args={[0.26, 0.5, FD + 0.3]} />
      </mesh>
      {children}
    </group>
  );
}
