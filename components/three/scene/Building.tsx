"use client";

import { useEffect, useMemo, useRef } from "react";
import { MathUtils, MeshStandardMaterial, type Group, type Material, type Mesh } from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { BUILDING } from "@/lib/building";
import { floorAssembly, roofAssembly } from "@/lib/intro";
import { isScenePointerTarget } from "@/lib/pointer";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { enterExplore, goFloor } from "../explore/ExploreController";
import { withXray } from "../fx/blueprint";
import { MepLevel } from "../mep/MepLevel";
import { Floor, type FloorMaterials } from "./Floor";
import { refreshShadows } from "./Lights";

const { width: FW, depth: FD, floorHeight: FH, floors: NF, targetFloor } = BUILDING;

function Roof() {
  const mats = useMemo(
    () =>
      withXray({
        // Transparent at full opacity from the start: the roof fades out when the floors lift.
        slab: new MeshStandardMaterial({ color: "#4c5960", roughness: 0.85, transparent: true }),
        plant: new MeshStandardMaterial({ color: "#56636b", roughness: 0.6, metalness: 0.25, transparent: true }),
        // Morph Blue parapet. HDR emissive (> 1) so only this band crosses the bloom threshold.
        accent: new MeshStandardMaterial({
          color: "#03283a",
          emissive: "#0f8fd6",
          emissiveIntensity: 2.3,
          roughness: 0.35,
          transparent: true,
        }),
      }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  return (
    <group>
      <mesh position={[0, 0.2, 0]} material={mats.slab} castShadow receiveShadow>
        <boxGeometry args={[FW + 0.4, 0.4, FD + 0.4]} />
      </mesh>
      {/* Glowing parapet band */}
      <mesh position={[0, 0.65, FD / 2 + 0.05]} material={mats.accent}>
        <boxGeometry args={[FW + 0.6, 0.5, 0.3]} />
      </mesh>
      <mesh position={[0, 0.65, -FD / 2 - 0.05]} material={mats.accent}>
        <boxGeometry args={[FW + 0.6, 0.5, 0.3]} />
      </mesh>
      <mesh position={[FW / 2 + 0.05, 0.65, 0]} material={mats.accent}>
        <boxGeometry args={[0.3, 0.5, FD + 0.6]} />
      </mesh>
      <mesh position={[-FW / 2 - 0.05, 0.65, 0]} material={mats.accent}>
        <boxGeometry args={[0.3, 0.5, FD + 0.6]} />
      </mesh>
      {/* Rooftop plant */}
      <mesh position={[-6, 1.1, -3]} material={mats.plant} castShadow receiveShadow>
        <boxGeometry args={[3, 1.4, 2]} />
      </mesh>
      <mesh position={[5, 1, 2]} material={mats.plant} castShadow receiveShadow>
        <boxGeometry args={[2.4, 1.2, 2.4]} />
      </mesh>
      <mesh position={[7.6, 0.75, -4.5]} material={mats.plant} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.7, 1.2]} />
      </mesh>
    </group>
  );
}

/** Ground-floor entrance canopy with warm downlight strips: gives the building human scale. */
function Entrance() {
  const mats = useMemo(
    () =>
      withXray({
        frame: new MeshStandardMaterial({ color: "#2a3338", roughness: 0.4, metalness: 0.7 }),
        light: new MeshStandardMaterial({
          color: "#2b1a0a",
          emissive: "#ffc27a",
          emissiveIntensity: 3.2,
        }),
      }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const z = FD / 2 + 1.4;
  return (
    <group name="entrance">
      <mesh position={[0, 3.15, z]} material={mats.frame} castShadow receiveShadow>
        <boxGeometry args={[7.2, 0.2, 2.8]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 3.3, 1.6, z + 1.15]} material={mats.frame} castShadow>
          <boxGeometry args={[0.14, 3.1, 0.14]} />
        </mesh>
      ))}
      {[-0.6, 0.6].map((dz) => (
        <mesh key={dz} position={[0, 3.04, z + dz]} material={mats.light}>
          <boxGeometry args={[6.4, 0.03, 0.1]} />
        </mesh>
      ))}
    </group>
  );
}

/** Cheap invisible box used for pointer picking instead of raycasting every facade mesh. */
/** The building is a click target in the hero (opens explore) and in explore's exterior view. */
function buildingClickable(): boolean {
  const { exploreOpen, exploreState } = useAppStore.getState();
  if (exploreOpen) return exploreState === "exterior";
  return stageFrame.cameraMode === "scroll" && stageFrame.journey < 0.6;
}

/** A press that moved further than this (px) was an orbit drag, not a click. */
const CLICK_SLOP = 8;

function Hitbox() {
  const setHover3d = useAppStore((s) => s.setHover3d);
  const update = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHover3d(isScenePointerTarget(e.nativeEvent) && buildingClickable());
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > CLICK_SLOP || !isScenePointerTarget(e.nativeEvent) || !buildingClickable()) return;
    e.stopPropagation();
    setHover3d(false);
    if (useAppStore.getState().exploreOpen) void goFloor();
    else void enterExplore("floor");
  };
  return (
    <mesh
      position={[0, (NF * FH + 1) / 2, 0]}
      onPointerOver={update}
      onPointerMove={update}
      onPointerOut={() => setHover3d(false)}
      onClick={click}
    >
      <boxGeometry args={[FW + 0.6, NF * FH + 1, FD + 0.6]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
  );
}

/**
 * Grows a storey from its slab. Scale is never exactly 0: meshes keep
 * rendering (tiny) so their shaders compile before the intro, not during it.
 */
function grow(group: Group | null, k: number, y: number) {
  if (!group) return;
  group.scale.y = Math.max(1e-3, k);
  group.position.y = y;
}

/** Unique materials under a group, with their resting opacity (glass is already see-through). */
const fadeCache = new WeakMap<Group, { material: Material; base: number }[]>();
function fade(group: Group | null, f: number) {
  if (!group) return;
  let list = fadeCache.get(group);
  if (!list) {
    const seen = new Set<Material>();
    group.traverse((o) => {
      const m = (o as Mesh).material;
      if (m && !Array.isArray(m) && m.transparent && !seen.has(m)) seen.add(m);
    });
    list = [...seen].map((material) => ({ material, base: material.opacity }));
    fadeCache.set(group, list);
  }
  for (const { material, base } of list) material.opacity = base * f;
  group.visible = f > 0.002;
}

/** How far each upper storey (Level 2, Level 3, roof) rises when lifted away. */
const LIFT_HEIGHT = [14, 22, 30];
/** Gap between storeys in the exploded axonometric. */
const EXPLODE_GAP = 2.6;
const BASE_INTERIOR_GLOW = 1.5;

/**
 * Building state, recomputed only when one of its inputs changes:
 * - assembly (logo intro): storeys extrude bottom-up and stack, roof last
 * - explode (scroll story): storeys pull apart, Level 1 glows brighter
 * - lift (story / explore): everything above Level 1 rises and fades away
 */
function useBuildingState() {
  const floors = useRef<(Group | null)[]>([]);
  const roof = useRef<Group>(null);
  const entrance = useRef<Group>(null);
  const applied = useRef({ assembly: -1, lift: -1, explode: -1 });

  useFrame(({ gl }) => {
    const { assembly: a, lift, explode } = stageFrame;
    const last = applied.current;
    if (a === last.assembly && lift === last.lift && explode === last.explode) return;
    last.assembly = a;
    last.lift = lift;
    last.explode = explode;

    const upperFade = 1 - MathUtils.smoothstep(lift, 0.3, 0.85);
    let height = 0;
    floors.current.forEach((g, i) => {
      const k = floorAssembly(a, i);
      const upper = i - targetFloor - 1;
      grow(g, k, height + explode * i * EXPLODE_GAP + (upper >= 0 ? lift * LIFT_HEIGHT[upper] : 0));
      if (upper >= 0) fade(g, upperFade);
      height += k * FH;
    });
    const roofIndex = NF - targetFloor - 1;
    grow(roof.current, roofAssembly(a), height + explode * NF * EXPLODE_GAP + lift * LIFT_HEIGHT[roofIndex]);
    fade(roof.current, upperFade);
    grow(entrance.current, floorAssembly(a, 0), 0);

    // Level 1 lights up while the floors are apart: "this is the one we open".
    const level1 = floors.current[targetFloor]?.userData.materials as FloorMaterials | undefined;
    if (level1) level1.interior.emissiveIntensity = BASE_INTERIOR_GLOW + 1.6 * explode;

    refreshShadows(gl);
  });

  return { floors, roof, entrance };
}

export function Building() {
  const { floors, roof, entrance } = useBuildingState();
  return (
    <group name="building">
      {Array.from({ length: NF }, (_, i) => (
        <Floor
          key={i}
          ref={(g) => {
            floors.current[i] = g;
          }}
          index={i}
          seed={i + 3}
          fadeable={i > targetFloor}
          interiorHeight={i === targetFloor ? 2.5 : FH - 0.75}
        >
          {i === targetFloor && <MepLevel />}
        </Floor>
      ))}
      <group ref={roof} position={[0, NF * FH, 0]}>
        <Roof />
      </group>
      <group ref={entrance}>
        <Entrance />
      </group>
      <Hitbox />
    </group>
  );
}
