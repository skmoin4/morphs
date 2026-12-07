"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderGeometry, Matrix4, SphereGeometry, type Group, type InstancedMesh, type Mesh } from "three";
import { SPRINKLER } from "@/lib/mep";
import {
  SPRINKLER_HEAD_POP as HEAD_POP,
  SPRINKLER_HEADS as HEADS,
  SPRINKLER_MAIN as MAIN,
  sprinklerBranchWindow as branchWindow,
  sprinklerHeadPlaced,
  sprinklerHeadStart as headStart,
} from "@/lib/mepSchedule";
import { MORPH_CHANNELS, setSweep } from "../fx/blueprint";
import { FLOW, MEP_MATERIALS as M } from "./materials";
import { MorphSweep } from "./MorphSweep";
import { PlacementGlow } from "./PlacementGlow";
import { backOut, easeInOut, easeOut, readProgress, seg, visibleScale } from "./progress";
import type { MepBuildProps } from "./types";

const { main, branches } = SPRINKLER;
const MAIN_LENGTH = main.x1 - main.x0;
/** Heads hang from the branch down to the ceiling plane. */
const HEAD_BASE_Y = 2.9;
const DROP = main.y - HEAD_BASE_Y;

// Pipes are built along +Y and rotated, with the origin where growth starts.
const mainGeo = new CylinderGeometry(main.radius, main.radius, MAIN_LENGTH, 16)
  .translate(0, MAIN_LENGTH / 2, 0)
  .rotateZ(-Math.PI / 2);
/** Branch geometry spans z0..z1 around a tee on the main, so both ends reach the walls together. */
const branchGeo = new CylinderGeometry(branches.radius, branches.radius, branches.z1 - branches.z0, 10)
  .translate(0, (branches.z0 + branches.z1) / 2 - main.z, 0)
  .rotateX(Math.PI / 2);
const teeGeo = new SphereGeometry(main.radius * 1.35, 12, 8);
const dropGeo = new CylinderGeometry(0.022, 0.022, DROP, 8).translate(0, DROP / 2, 0);
const deflectorGeo = new CylinderGeometry(0.1, 0.1, 0.016, 18).translate(0, 0.012, 0);
const bulbGeo = new SphereGeometry(0.032, 10, 8).translate(0, 0.07, 0);

/**
 * Blueprint → metal: the pipework is laid out as blueprint first, then the
 * morph front sweeps along x just behind the heads, branch by branch.
 */
const SWEEP = { start: 0.5, x0: -11.2, x1: 11.2 } as const;
/** Water charges the pipes once the last heads are in. */
const WATER = [0.93, 1] as const;

/** Each head flashes as it lands (lib/mepSchedule.ts has the build timeline). */
const HEAD_GLOWS = HEADS.map(({ x, z }, i) => ({ position: [x, HEAD_BASE_Y, z] as const, at: sprinklerHeadPlaced(i) }));

/**
 * Sprinkler Designer: the red main grows along the building, the seven branch
 * lines grow out of their tees, then 35 heads pop in one by one at the
 * spacing-rule positions (CLAUDE.md §10).
 */
export function Sprinkler({ progress }: MepBuildProps) {
  const group = useRef<Group>(null);
  const mainPipe = useRef<Mesh>(null);
  const branchPipes = useRef<InstancedMesh>(null);
  const tees = useRef<InstancedMesh>(null);
  const drops = useRef<InstancedMesh>(null);
  const deflectors = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);
  const state = useRef({ applied: -1, m: new Matrix4() });

  useFrame(() => {
    const p = readProgress(progress);
    const s = state.current;
    if (p === s.applied || !group.current) return;
    s.applied = p;
    group.current.visible = p > 0;
    setSweep(MORPH_CHANNELS.sprinkler, p, SWEEP.start, SWEEP.x0, SWEEP.x1);
    FLOW.sprinkler.value = seg(p, ...WATER);
    if (p <= 0) return;

    const m = s.m;
    if (mainPipe.current) mainPipe.current.scale.x = visibleScale(easeInOut(seg(p, ...MAIN)));

    branches.xs.forEach((x, b) => {
      const t = easeOut(seg(p, ...branchWindow(b)));
      branchPipes.current?.setMatrixAt(b, m.makeScale(1, 1, visibleScale(t)).setPosition(x, main.y, main.z));
      const tee = visibleScale(backOut(seg(p, branchWindow(b)[0] - 0.02, branchWindow(b)[0] + 0.04)));
      tees.current?.setMatrixAt(b, m.makeScale(tee, tee, tee).setPosition(x, main.y, main.z));
    });

    HEADS.forEach(({ x, z }, i) => {
      const k = visibleScale(backOut(seg(p, headStart(i), headStart(i) + HEAD_POP)));
      m.makeScale(k, k, k).setPosition(x, HEAD_BASE_Y, z);
      drops.current?.setMatrixAt(i, m);
      deflectors.current?.setMatrixAt(i, m);
      bulbs.current?.setMatrixAt(i, m);
    });

    for (const mesh of [branchPipes.current, tees.current, drops.current, deflectors.current, bulbs.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} name="sprinkler" visible={false}>
      <mesh ref={mainPipe} geometry={mainGeo} material={M.sprinklerPipe} position={[main.x0, main.y, main.z]} />
      <instancedMesh ref={branchPipes} args={[branchGeo, M.sprinklerPipe, branches.xs.length]} frustumCulled={false} />
      <instancedMesh ref={tees} args={[teeGeo, M.sprinklerPipe, branches.xs.length]} frustumCulled={false} />
      <instancedMesh ref={drops} args={[dropGeo, M.sprinklerPipe, HEADS.length]} frustumCulled={false} />
      <instancedMesh ref={deflectors} args={[deflectorGeo, M.chrome, HEADS.length]} frustumCulled={false} />
      <instancedMesh ref={bulbs} args={[bulbGeo, M.bulb, HEADS.length]} frustumCulled={false} />
      <PlacementGlow items={HEAD_GLOWS} progress={progress} rgb="255,120,110" />
      <MorphSweep channel={MORPH_CHANNELS.sprinkler} progress={progress} color="255,110,95" />
    </group>
  );
}
