"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CylinderGeometry,
  MathUtils,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Group,
  type InstancedMesh,
} from "three";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { derive, useLevel1 } from "@/lib/level1";
import { TAG_LAYOUT, TAG_RAILS, tagAnchorXZ, type Level1 } from "@/lib/mep";
import { tagTexts } from "@/lib/plan";
import { TAG_LEADER as LEADER, tagStart } from "@/lib/mepSchedule";
import { MEP_MATERIALS as M } from "./materials";
import { backOut, easeOut, readProgress, seg, visibleScale } from "./progress";
import type { MepBuildProps } from "./types";

const dotGeo = new SphereGeometry(0.09, 12, 8);
/** Leader segment: unit length along +Y from its base, scaled per instance. */
const leaderGeo = new CylinderGeometry(0.018, 0.018, 1, 6).translate(0, 0.5, 0);
const UP = new Vector3(0, 1, 0);

/**
 * Leader: rise from the element to its rail, then run along to the label slot.
 * Tags on rule-driven elements (a sprinkler branch, a head, a fixture's
 * circuit) follow the current layout.
 */
const tagsOf = derive((L: Level1) => TAG_LAYOUT.map((t, i) => {
  const rail = TAG_RAILS[t.rail];
  const [ax, az] = tagAnchorXZ(L, i, t.anchor[0], t.anchor[2]);
  const anchor = new Vector3(ax, t.anchor[1], az);
  const elbow = new Vector3(anchor.x, rail.y, anchor.z);
  const label = new Vector3(t.slot, rail.y, rail.z);
  const rise = anchor.distanceTo(elbow);
  const run = elbow.distanceTo(label);
  const runDir = label.clone().sub(elbow).normalize();
  return {
    ...tagTexts(L)[i],
    anchor,
    elbow,
    label,
    rise,
    run,
    /** Share of the leader length taken by the vertical riser. */
    split: rise / (rise + run),
    runRotation: new Quaternion().setFromUnitVectors(UP, runDir),
  };
}));

/**
 * Every other label along a rail (by slot order) can lift a step on narrow
 * screens, where perspective packs the far rail tighter than the label width.
 */
const LIFTED = new Set(
  TAG_RAILS.flatMap((_, r) =>
    TAG_LAYOUT.map((t, i) => ({ ...t, i }))
      .filter((t) => t.rail === r)
      .sort((a, b) => a.slot - b.slot)
      .filter((_, k) => k % 2 === 1)
      .map((t) => t.i),
  ),
);

/**
 * Smart Annotation in the 3D model (explore's "3D" toggle, and Level 1 once
 * tagged): one tag at a time, a cyan dot lands on the element, its leader
 * draws up to the label rail and the label pops in. Labels are real HTML
 * (crisp text, JetBrains Mono) on two clean rails, so leaders never cross.
 * Same progress as the plan view (components/three/plan), which takes over
 * whenever the drawing shows (stageFrame.plan.sheet).
 *
 * Labels live in one plain DOM layer over the canvas, projected each frame
 * while annotation is visible (no React root per label, unlike drei <Html>).
 */
export function Annotation({ progress }: MepBuildProps) {
  const L = useLevel1();
  return <AnnotationBuild key={`${L.keys.sprinkler}|${L.keys.electrical}`} L={L} progress={progress} />;
}

function AnnotationBuild({ L, progress }: MepBuildProps & { L: Level1 }) {
  const TAGS = useMemo(() => tagsOf(L), [L]);
  const group = useRef<Group>(null);
  const dots = useRef<InstancedMesh>(null);
  const leaders = useRef<InstancedMesh>(null);
  const labels = useRef<{ wrap: HTMLDivElement; tag: HTMLDivElement }[]>([]);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const state = useRef({ applied: -1, m: new Matrix4(), v: new Vector3(), s: new Vector3(), q: new Quaternion() });
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const host = gl.domElement.parentElement;
    if (!host) return;
    const layer = document.createElement("div");
    layer.className = "plan-layer";
    layer.setAttribute("aria-hidden", "true");
    const rail = document.createElement("div");
    rail.className = "plan-labels";
    layer.append(rail);
    labels.current = TAGS.map(({ title, detail }, i) => {
      const wrap = document.createElement("div");
      // Label above its point (globals.css .plan-tag); alternate ones step up on phones.
      wrap.dataset.side = "north";
      if (LIFTED.has(i)) wrap.dataset.lift = "";
      const tag = document.createElement("div");
      const b = document.createElement("b");
      const span = document.createElement("span");
      tag.className = "plan-tag";
      tag.dataset.on = "false";
      b.textContent = title;
      span.textContent = detail;
      tag.append(b, span);
      wrap.append(tag);
      rail.append(wrap);
      return { wrap, tag };
    });
    host.append(layer);
    layerRef.current = layer;
    // Shown straight away if the scene is already tagged (a rule changed after the run).
    state.current.applied = -1;
    const hide = () => {
      layer.hidden = !useAppStore.getState().stageVisible;
    };
    hide();
    const unsubscribe = useAppStore.subscribe(hide);
    return () => {
      unsubscribe();
      layer.remove();
      layerRef.current = null;
      labels.current = [];
    };
  }, [gl, TAGS]);

  useFrame(({ camera, size }) => {
    const p = readProgress(progress);
    const s = state.current;
    const g = group.current;
    if (!g) return;

    // HTML labels are not occluded by the model: show them only while the floors above are lifted
    // away, and not while the plan drawing is up (it has its own tags), nor while the isometric
    // or the sheet set floats over the model (they would draw over those drawings).
    const layer = layerRef.current;
    const { isometric, productivity } = stageFrame.presence;
    const inModel = (1 - stageFrame.plan.sheet) * (1 - Math.max(isometric, productivity));
    if (layer) {
      const shown = MathUtils.smoothstep(stageFrame.lift, 0.55, 0.9) * inModel;
      const value = shown >= 1 ? "" : shown.toFixed(3);
      if (layer.style.opacity !== value) layer.style.opacity = value;
    }

    // Labels follow the camera every frame while any are showing.
    if (p > 0 && stageFrame.lift > 0.55 && inModel > 0.001) {
      labels.current.forEach(({ wrap }, i) => {
        const v = s.v.copy(TAGS[i].label).applyMatrix4(g.matrixWorld).project(camera);
        const behind = v.z > 1;
        wrap.style.visibility = behind ? "hidden" : "";
        wrap.style.transform = `translate3d(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px, 0)`;
      });
    }

    if (p === s.applied) return;
    s.applied = p;
    g.visible = p > 0;

    TAGS.forEach((tag, i) => {
      const start = tagStart(i);
      const k = visibleScale(p > 0 ? backOut(seg(p, start, start + 0.04)) : 0);
      dots.current?.setMatrixAt(i, s.m.makeScale(k, k, k).setPosition(tag.anchor.x, tag.anchor.y, tag.anchor.z));

      // Leader draws itself: riser first, then the run along to the label.
      const t = easeOut(seg(p, start + 0.02, start + 0.02 + LEADER));
      const riseT = seg(t, 0, tag.split);
      const runT = seg(t, tag.split, 1);
      s.q.identity();
      s.m.compose(tag.anchor, s.q, s.s.set(1, Math.max(1e-4, tag.rise * riseT), 1));
      leaders.current?.setMatrixAt(i * 2, s.m);
      s.m.compose(tag.elbow, tag.runRotation, s.s.set(1, Math.max(1e-4, tag.run * runT), 1));
      leaders.current?.setMatrixAt(i * 2 + 1, s.m);
      const label = labels.current[i];
      if (label) label.tag.dataset.on = String(p > 0 && t >= 1);
    });
    if (dots.current) dots.current.instanceMatrix.needsUpdate = true;
    if (leaders.current) leaders.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={group} name="annotation" visible={false}>
      <instancedMesh ref={dots} args={[dotGeo, M.tagDot, TAGS.length]} frustumCulled={false} />
      <instancedMesh ref={leaders} args={[leaderGeo, M.tagDot, TAGS.length * 2]} frustumCulled={false} />
    </group>
  );
}
