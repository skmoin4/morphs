"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Group,
  type InstancedMesh,
} from "three";
import { BUILDING } from "@/lib/building";
import { PLUGIN_CAMERA } from "@/lib/camera";
import {
  bomRowWindow,
  ISO_BOM_ROWS,
  ISO_DIMS,
  ISO_DRAW,
  ISO_SHEET,
  ISO_STAMP,
  ISO_TRACE,
  isoModel,
  stepEnd,
  stepT,
} from "@/lib/iso";
import { useLevel1 } from "@/lib/level1";
import type { Level1 } from "@/lib/mep";
import { stageFrame } from "@/lib/stage";
import {
  useLazyDomLayer,
  dash,
  facingCorners,
  flatCorners,
  makeCorners,
  mapQuad,
  setAttr,
  setOpacity,
  setVisible,
} from "../fx/domQuad";
import { isoSvgMarkup, ISO_STAMP_AT, ISO_SVG } from "../iso/isoSvg";
import { planAnchor } from "../plan/PlanView";
import { PlacementGlow, type GlowItem } from "./PlacementGlow";
import { easeInOut, easeOut, readProgress, seg } from "./progress";
import type { MepBuildProps } from "./types";

/** The sheet: A3 landscape, 15 m wide, floating above the north half of Level 1 (floor-local). */
const SHEET = { w: 15, h: 15 / Math.SQRT2, center: new Vector3(-1.5, 11.2, -4.5) } as const;
/** It rises from the ceiling, lying over the run it documents. */
const SOURCE = new Vector3(0, 3.0, 0.5);
/** Faces the chapter camera (preset position, Level 1 → floor-local). */
const LEVEL_Y = BUILDING.floorHeight * BUILDING.targetFloor;
const NORMAL = new Vector3(...PLUGIN_CAMERA.isometric.position).sub(new Vector3(0, LEVEL_Y, 0)).sub(SHEET.center);
const TARGET = facingCorners(SHEET.center, NORMAL, SHEET.w, SHEET.h, makeCorners());
const FLAT = flatCorners(SOURCE, SHEET.w, SHEET.h, makeCorners());

const RADIUS = { main: 0.12, branch: 0.075, drop: 0.05 } as const;
/** Unit pipe along +Y from its base: scaled to each segment's length. */
const traceGeo = new CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0);
const UP = new Vector3(0, 1, 0);
/** The 3D trace segments and fitting flashes for one layout's isometric. */
function traceOf(L: Level1) {
  const { segments, tees, caps, heads, headsPerBranch } = isoModel(L);
  const segs = segments.map((s) => {
    const from = new Vector3(...s.from);
    const dir = new Vector3(...s.to).sub(from);
    const length = dir.length();
    return { from, length, q: new Quaternion().setFromUnitVectors(UP, dir.normalize()), r: RADIUS[s.kind], step: s.step };
  });
  /** Fittings flash as the trace reaches them. */
  const glows: readonly GlowItem[] = [
    ...tees.map((position, b) => ({ position, at: stepEnd(ISO_TRACE, 1 + 2 * b) - 0.02 })),
    ...caps.map((position, i) => ({ position, at: stepEnd(ISO_TRACE, 1 + 2 * Math.floor(i / 2)) })),
    ...heads.map((position, i) => ({ position, at: stepEnd(ISO_TRACE, 2 + 2 * Math.floor(i / headsPerBranch)) })),
  ];
  return { segs, glows };
}

interface Dom {
  svg: SVGSVGElement;
  segs: SVGElement[];
  steps: { el: SVGElement; step: number }[];
  dims: SVGElement;
  bom: { row: SVGElement; flash: SVGElement }[];
  stamp: SVGElement;
}

function readDom(layer: HTMLElement): Dom {
  const svg = layer.querySelector("svg") as SVGSVGElement;
  const all = (sel: string) => [...svg.querySelectorAll<SVGElement>(sel)];
  setVisible(svg, false);
  return {
    svg,
    segs: all("[data-seg]"),
    steps: all("[data-step]").map((el) => ({ el, step: Number(el.dataset.step) })),
    dims: svg.querySelector("[data-dims]") as SVGElement,
    bom: all("[data-bom]").map((row) => ({ row, flash: row.querySelector("[data-bom-flash]") as SVGElement })),
    stamp: svg.querySelector("[data-stamp]") as SVGElement,
  };
}

/**
 * Isometric (Export ISO): the sprinkler main and two branches light up along
 * the run in the 3D model; a sheet lifts off the ceiling, turns to face the
 * camera and the same run draws itself as an isometric (same order), then its
 * dimensions, part balloons, bill of materials and title block fill in.
 * Timeline in lib/iso.ts; shown while the chapter is present
 * (stageFrame.presence.isometric).
 */
export function IsoExport({ progress }: MepBuildProps) {
  const L = useLevel1();
  return <IsoBuild key={L.keys.sprinkler} L={L} progress={progress} />;
}

function IsoBuild({ L, progress }: MepBuildProps & { L: Level1 }) {
  const { segs: SEG, glows: GLOWS } = useMemo(() => traceOf(L), [L]);
  const group = useRef<Group>(null);
  const trace = useRef<InstancedMesh>(null);
  const state = useRef({ p: -1, presence: -1, m: new Matrix4(), v: new Vector3(), corners: makeCorners() });
  const traceMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: new Color("#5FE3B0").multiplyScalar(1.3),
        transparent: true,
        opacity: 0.85,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  const markup = useCallback(() => isoSvgMarkup(L), [L]);
  const getDom = useLazyDomLayer(markup, readDom, L.keys.sprinkler);

  useEffect(() => () => traceMaterial.dispose(), [traceMaterial]);

  useFrame(({ camera, size }) => {
    const p = readProgress(progress);
    const presence = stageFrame.presence.isometric;
    const s = state.current;
    const g = group.current;
    if (!g) return;
    const live = presence > 0.001 && p > 0;
    g.visible = live;
    const d = getDom(live);
    if (!d) return;

    // 3D trace along the run.
    if (live && (p !== s.p || presence !== s.presence)) {
      if (trace.current) (trace.current.material as MeshBasicMaterial).opacity = 0.85 * presence;
      SEG.forEach((sg, i) => {
        const t = easeOut(stepT(p, ISO_TRACE, sg.step));
        const r = t > 0 ? sg.r : 1e-4;
        s.m.compose(sg.from, sg.q, s.v.set(r, Math.max(1e-4, sg.length * t), r));
        trace.current?.setMatrixAt(i, s.m);
      });
      if (trace.current) trace.current.instanceMatrix.needsUpdate = true;
    }

    // The sheet: follows the camera every frame (drift, orbit), redraws only when progress changes.
    const rise = easeInOut(seg(p, ...ISO_SHEET));
    const shown = live && p >= ISO_SHEET[0];
    const anchor = planAnchor.current;
    if (!shown || !anchor) {
      setVisible(d.svg, false);
    } else {
      s.corners.forEach((c, i) => c.lerpVectors(FLAT[i], TARGET[i], rise));
      camera.updateMatrixWorld();
      anchor.updateWorldMatrix(true, false);
      const mapped = mapQuad(d.svg, ISO_SVG.w, ISO_SVG.h, s.corners, anchor.matrixWorld, camera, size);
      setVisible(d.svg, mapped);
      setOpacity(d.svg, presence * seg(p, ISO_SHEET[0], ISO_SHEET[0] + 0.05));
    }

    if (p === s.p && presence === s.presence) return;
    s.p = p;
    s.presence = presence;
    if (!shown) return;

    SEG.forEach((sg, i) => dash(d.segs[i], easeInOut(stepT(p, ISO_DRAW, sg.step))));
    for (const { el, step } of d.steps) {
      const end = stepEnd(ISO_DRAW, step);
      setAttr(el, "opacity", seg(p, end - 0.02, end + 0.02).toFixed(3));
    }
    setAttr(d.dims, "opacity", easeOut(seg(p, ...ISO_DIMS)).toFixed(3));
    Array.from({ length: ISO_BOM_ROWS }).forEach((_, i) => {
      const [a, b] = bomRowWindow(i);
      const t = seg(p, a, b);
      setAttr(d.bom[i].row, "opacity", easeOut(t).toFixed(3));
      // A short highlight as the row lands.
      setAttr(d.bom[i].flash, "opacity", (0.22 * Math.sin(Math.PI * t)).toFixed(3));
    });
    const stamp = seg(p, ...ISO_STAMP);
    const k = stamp <= 0 ? 0 : 1 + 0.35 * (1 - easeOut(stamp));
    setAttr(d.stamp, "opacity", easeOut(stamp).toFixed(3));
    setAttr(d.stamp, "transform", `${ISO_STAMP_AT} scale(${k.toFixed(3)})`);
  });

  return (
    <group ref={group} name="isometric" visible={false}>
      <instancedMesh
        ref={trace}
        args={[traceGeo, traceMaterial, SEG.length]}
        frustumCulled={false}
        renderOrder={4}
        raycast={() => null}
      />
      <PlacementGlow items={GLOWS} progress={progress} rgb="95,227,176" size={1.3} />
    </group>
  );
}
