"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderGeometry, Matrix4, SphereGeometry, type Group, type InstancedMesh, type Mesh } from "three";
import { useLevel1 } from "@/lib/level1";
import { SPRINKLER, type KFactor, type Level1 } from "@/lib/mep";
import {
  SPRINKLER_HEAD_POP as HEAD_POP,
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

const { main, branchRadius, headY: HEAD_BASE_Y } = SPRINKLER;
const MAIN_LENGTH = main.x1 - main.x0;
/** Heads hang from the branch down to the ceiling plane. */
const DROP = main.y - HEAD_BASE_Y;

// Pipes are built along +Y and rotated, with the origin where growth starts.
const mainGeo = new CylinderGeometry(main.radius, main.radius, MAIN_LENGTH, 16)
  .translate(0, MAIN_LENGTH / 2, 0)
  .rotateZ(-Math.PI / 2);
const teeGeo = new SphereGeometry(main.radius * 1.35, 12, 8);
const dropGeo = new CylinderGeometry(0.022, 0.022, DROP, 8).translate(0, DROP / 2, 0);
const deflectorGeo = new CylinderGeometry(0.1, 0.1, 0.016, 18).translate(0, 0.012, 0);
const bulbGeo = new SphereGeometry(0.032, 10, 8).translate(0, 0.07, 0);
/** Larger K-factor families have a larger deflector (the family swap reads in the model). */
const DEFLECTOR_SCALE: Record<KFactor, number> = { K80: 1, K160: 1.18, K240: 1.36 };

/**
 * Blueprint → metal: the pipework is laid out as blueprint first, then the
 * morph front sweeps along x just behind the heads, branch by branch.
 */
const SWEEP = { start: 0.5, x0: -11.2, x1: 11.2 } as const;
/** Water charges the pipes once the last heads are in. */
const WATER = [0.93, 1] as const;

/**
 * Sprinkler Designer: the red main grows along the building, the branch
 * lines grow out of their tees, then the heads pop in one by one at the
 * spacing-rule positions (CLAUDE.md §10). The layout comes from the design
 * rules (lib/mep.ts): a new rule remounts the build with the new layout.
 */
export function Sprinkler({ progress }: MepBuildProps) {
  const L = useLevel1();
  return <SprinklerBuild key={L.keys.sprinkler} L={L} progress={progress} />;
}

function SprinklerBuild({ L, progress }: MepBuildProps & { L: Level1 }) {
  const { branchXs, z0, z1, heads, k: family } = L.sprinkler;
  const group = useRef<Group>(null);
  const mainPipe = useRef<Mesh>(null);
  const branchPipes = useRef<InstancedMesh>(null);
  const tees = useRef<InstancedMesh>(null);
  const drops = useRef<InstancedMesh>(null);
  const deflectors = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);
  const state = useRef({ applied: -1, m: new Matrix4() });

  /** Branch geometry spans z0..z1 around a tee on the main, so both ends reach the walls together. */
  const branchGeo = useMemo(
    () =>
      new CylinderGeometry(branchRadius, branchRadius, z1 - z0, 10)
        .translate(0, (z0 + z1) / 2 - main.z, 0)
        .rotateX(Math.PI / 2),
    [z0, z1],
  );
  useEffect(() => () => branchGeo.dispose(), [branchGeo]);

  /** Each head flashes as it lands (lib/mepSchedule.ts has the build timeline). */
  const glows = useMemo(
    () => heads.map(({ x, z }, i) => ({ position: [x, HEAD_BASE_Y, z] as const, at: sprinklerHeadPlaced(L, i) })),
    [L, heads],
  );
  const deflectorK = DEFLECTOR_SCALE[family];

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

    branchXs.forEach((x, b) => {
      const [w0, w1] = branchWindow(L, b);
      const t = easeOut(seg(p, w0, w1));
      branchPipes.current?.setMatrixAt(b, m.makeScale(1, 1, visibleScale(t)).setPosition(x, main.y, main.z));
      const tee = visibleScale(backOut(seg(p, w0 - 0.02, w0 + 0.04)));
      tees.current?.setMatrixAt(b, m.makeScale(tee, tee, tee).setPosition(x, main.y, main.z));
    });

    heads.forEach(({ x, z }, i) => {
      const k = visibleScale(backOut(seg(p, headStart(L, i), headStart(L, i) + HEAD_POP)));
      m.makeScale(k, k, k).setPosition(x, HEAD_BASE_Y, z);
      drops.current?.setMatrixAt(i, m);
      bulbs.current?.setMatrixAt(i, m);
      const d = k * deflectorK;
      deflectors.current?.setMatrixAt(i, m.makeScale(d, k, d).setPosition(x, HEAD_BASE_Y, z));
    });

    for (const mesh of [branchPipes.current, tees.current, drops.current, deflectors.current, bulbs.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} name="sprinkler" visible={false}>
      <mesh ref={mainPipe} geometry={mainGeo} material={M.sprinklerPipe} position={[main.x0, main.y, main.z]} />
      <instancedMesh ref={branchPipes} args={[branchGeo, M.sprinklerPipe, branchXs.length]} frustumCulled={false} />
      <instancedMesh ref={tees} args={[teeGeo, M.sprinklerPipe, branchXs.length]} frustumCulled={false} />
      <instancedMesh ref={drops} args={[dropGeo, M.sprinklerPipe, heads.length]} frustumCulled={false} />
      <instancedMesh ref={deflectors} args={[deflectorGeo, M.chrome, heads.length]} frustumCulled={false} />
      <instancedMesh ref={bulbs} args={[bulbGeo, M.bulb, heads.length]} frustumCulled={false} />
      <PlacementGlow items={glows} progress={progress} rgb="255,120,110" />
      <MorphSweep channel={MORPH_CHANNELS.sprinkler} progress={progress} color="255,110,95" />
    </group>
  );
}
