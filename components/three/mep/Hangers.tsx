"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BoxGeometry, CylinderGeometry, Matrix4, TorusGeometry, type Group, type InstancedMesh } from "three";
import { useLevel1 } from "@/lib/level1";
import { HANGER_SHAPE, LEVEL, SPRINKLER, type Level1 } from "@/lib/mep";
import {
  HANGER_ROD,
  HANGER_SNAP,
  hangerGate,
  hangerPlaced,
  hangerStart as startOf,
  type HangerKind as Kind,
} from "@/lib/mepSchedule";
import { MORPH_CHANNELS, setSweep } from "../fx/blueprint";
import { MEP_MATERIALS as M } from "./materials";
import { MorphSweep } from "./MorphSweep";
import { PlacementGlow } from "./PlacementGlow";
import { backOut, easeOut, readProgress, seg, visibleScale } from "./progress";
import type { MepBuildProps, ProgressInput } from "./types";

interface HangerDef {
  kind: Kind;
  x: number;
  z: number;
  /** Rod z offsets from the hanger centre and rod length (slab down to the support). */
  rods: readonly number[];
  rodLength: number;
  /** Trapeze bar length along z (duct / tray only). */
  bar?: number;
}

/** Every hanger of a layout with its geometry, and the rods / bars / rings to instance. */
function hangerParts(L: Level1) {
  const defs: HangerDef[] = L.hangers.map(({ kind, x }) => ({ kind, x, ...HANGER_SHAPE[kind] }));
  return {
    defs,
    /** Flash where the support lands: the trapeze bar or the clevis on the pipe. */
    glows: defs.map((d, i) => ({
      position: [d.x, d.kind === "pipe" ? SPRINKLER.main.y : LEVEL.slabY - d.rodLength, d.z] as const,
      at: hangerPlaced(L, i),
    })),
    rods: defs.flatMap((d, i) => d.rods.map((dz) => ({ i, dz }))),
    bars: defs.flatMap((d, i) => (d.bar ? [{ i, length: d.bar }] : [])),
    rings: defs.flatMap((d, i) => (d.kind === "pipe" ? [{ i }] : [])),
  };
}

/** Blueprint → steel: the front trails the placement sweep along x. */
const SWEEP = { start: 0.2, x0: -10, x1: 10.6 } as const;

// Rods hang down from their top anchor; bars / rings are centred.
const rodGeo = new CylinderGeometry(0.016, 0.016, 1, 6).translate(0, -0.5, 0);
const plateGeo = new BoxGeometry(0.16, 0.02, 0.16).translate(0, -0.01, 0);
const barGeo = new BoxGeometry(1, 1, 1);
const ringGeo = new TorusGeometry(SPRINKLER.main.radius + 0.018, 0.012, 6, 20).rotateY(Math.PI / 2);

interface HangersProps extends MepBuildProps {
  /** Pipe and tray hangers only appear once their system is built. */
  sprinkler: ProgressInput;
  electrical: ProgressInput;
}

/**
 * MEP Hangers: threaded rods drop from the slab, then trapeze bars and clevis
 * rings snap in under the duct, the sprinkler main and the cable tray, in one
 * sweep along the building. Only systems that are already built get hangers.
 */
export function Hangers(props: HangersProps) {
  const L = useLevel1();
  return <HangersBuild key={L.keys.hangers} L={L} {...props} />;
}

function HangersBuild({ L, progress, sprinkler, electrical }: HangersProps & { L: Level1 }) {
  const { defs: DEFS, glows: GLOWS, rods: RODS, bars: BARS, rings: RINGS } = useMemo(() => hangerParts(L), [L]);
  const group = useRef<Group>(null);
  const rods = useRef<InstancedMesh>(null);
  const plates = useRef<InstancedMesh>(null);
  const bars = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const state = useRef({ key: "", m: new Matrix4() });

  useFrame(() => {
    const p = readProgress(progress);
    const sp = readProgress(sprinkler);
    const el = readProgress(electrical);
    const s = state.current;
    const key = `${p}|${sp >= 1}|${el >= 1}|${Math.min(sp, 1)}|${Math.min(el, 1)}`;
    if (key === s.key || !group.current) return;
    s.key = key;
    group.current.visible = p > 0;
    setSweep(MORPH_CHANNELS.hangers, p, SWEEP.start, SWEEP.x0, SWEEP.x1);
    if (p <= 0) return;

    // System gate: fades the hangers of a system in as it finishes building.
    const gate = (kind: Kind) => hangerGate(kind, sp, el);
    const rodT = (i: number) => easeOut(seg(p, startOf(L, i), startOf(L, i) + HANGER_ROD)) * gate(DEFS[i].kind);
    const snapT = (i: number) =>
      backOut(seg(p, startOf(L, i) + HANGER_SNAP[0], startOf(L, i) + HANGER_SNAP[1])) * gate(DEFS[i].kind);
    const m = s.m;

    RODS.forEach(({ i, dz }, r) => {
      const d = DEFS[i];
      const t = rodT(i);
      rods.current?.setMatrixAt(
        r,
        m.makeScale(1, visibleScale(d.rodLength * t), 1).setPosition(d.x, LEVEL.slabY, d.z + dz),
      );
      const k = visibleScale(Math.min(1, t * 3));
      plates.current?.setMatrixAt(r, m.makeScale(k, 1, k).setPosition(d.x, LEVEL.slabY, d.z + dz));
    });
    BARS.forEach(({ i, length }, b) => {
      const d = DEFS[i];
      const k = visibleScale(snapT(i));
      const y = LEVEL.slabY - d.rodLength;
      bars.current?.setMatrixAt(b, m.makeScale(0.07 * k, 0.06 * k, length * k).setPosition(d.x, y, d.z));
    });
    RINGS.forEach(({ i }, r) => {
      const d = DEFS[i];
      const k = visibleScale(snapT(i));
      rings.current?.setMatrixAt(r, m.makeScale(k, k, k).setPosition(d.x, SPRINKLER.main.y, d.z));
    });

    for (const mesh of [rods.current, plates.current, bars.current, rings.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} name="hangers" visible={false}>
      <instancedMesh ref={rods} args={[rodGeo, M.steel, RODS.length]} frustumCulled={false} />
      <instancedMesh ref={plates} args={[plateGeo, M.steel, RODS.length]} frustumCulled={false} />
      <instancedMesh ref={bars} args={[barGeo, M.steel, BARS.length]} frustumCulled={false} />
      <instancedMesh ref={rings} args={[ringGeo, M.steel, RINGS.length]} frustumCulled={false} />
      <PlacementGlow
        items={GLOWS}
        progress={progress}
        rgb="200,225,240"
        weight={(i) => hangerGate(DEFS[i].kind, readProgress(sprinkler), readProgress(electrical))}
      />
      <MorphSweep channel={MORPH_CHANNELS.hangers} progress={progress} color="207,227,240" />
    </group>
  );
}
