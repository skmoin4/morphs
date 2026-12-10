"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  CylinderGeometry,
  InstancedBufferAttribute,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
} from "three";
import type { LevelId, SystemId } from "@/lib/hospital";
import { floorContext, type Run } from "@/lib/hospitalPreview";
import { hospitalDom, hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import {
  annotationTags,
  electricalLayout,
  hangerLayout,
  PHASE_COLOR,
  sprinklerLayout,
  TOOL_ORDER,
  type ToolId,
} from "@/lib/hospitalTools";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { blockerRects, forceBlockers, tickBlockers } from "./overlay";
import { scene3d } from "./sceneState";

/** Seconds each tool takes to lay itself out. */
const SECONDS: Record<ToolId, number> = { sprinkler: 4.2, hangers: 4.6, electrical: 4.4, annotation: 2.6 };
/** Share of the order range over which a new item pops to full size. */
const POP = 0.06;

const ease = (t: number) => 1 - (1 - t) ** 3;
/** Small overshoot: placed elements "pop" in. */
const easeOutBack = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

/** Advances the running tools and hands over to the next queued one. */
function ToolDriver() {
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const { tools, finishTool } = useHospitalStore.getState();
    const instant = matches(REDUCED_MOTION_QUERY);
    for (const t of TOOL_ORDER) {
      if (tools[t] !== "running") continue;
      const p = instant ? 1 : Math.min(1, hospitalFrame.toolProgress[t] + dt / SECONDS[t]);
      hospitalFrame.toolProgress[t] = p;
      if (p >= 1) finishTool(t);
    }
  });
  return null;
}

/** Shown while the tool has run (or runs) and its system is switched on. */
function toolShown(tool: ToolId, system: SystemId | null): boolean {
  const s = useHospitalStore.getState();
  // A clinical layer replaces the tools' work on the floor.
  return s.tools[tool] !== undefined && s.layer === null && (system === null || s.systems[system]);
}

/* ------------------------------------------------------------------ */
/* Instances revealed in order, popping in                            */
/* ------------------------------------------------------------------ */

interface Item {
  matrix: Matrix4;
  order: number;
}

interface RevealProps {
  tool: ToolId;
  system: SystemId | null;
  geometry: BufferGeometry;
  material: Material;
  items: readonly Item[];
  /** Pop to size (heads, hangers) rather than just appear (pipes). */
  pop?: boolean;
  /** Per-instance colour, called as items appear (switched-on lights). */
  colorAt?: (index: number, on: boolean, out: Color) => void;
}

const tmpPos = new Vector3();
const tmpQuat = new Quaternion();
const tmpScale = new Vector3();
const tmpMatrix = new Matrix4();
const tmpColor = new Color();

function Reveal({ tool, system, geometry, material, items, pop = false, colorAt }: RevealProps) {
  const mesh = useRef<InstancedMesh>(null);
  const maxOrder = useMemo(() => Math.max(1e-3, ...items.map((i) => i.order)), [items]);
  /** First item still popping last frame. */
  const prevFirst = useRef(0);
  const lastCount = useRef(-1);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    items.forEach((item, i) => m.setMatrixAt(i, item.matrix));
    if (colorAt) {
      m.instanceColor = new InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
      items.forEach((_, i) => {
        colorAt(i, false, tmpColor);
        m.setColorAt(i, tmpColor);
      });
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.count = 0;
    lastCount.current = -1;
    prevFirst.current = 0;
  }, [items, colorAt]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    m.visible = toolShown(tool, system);
    if (!m.visible) return;
    const reach = ease(hospitalFrame.toolProgress[tool]) * maxOrder * (1 + POP * 1.5);
    let lo = 0;
    let hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid].order <= reach) lo = mid + 1;
      else hi = mid;
    }
    const count = lo;
    if (count === lastCount.current && prevFirst.current >= count) return;
    m.count = count;
    if (pop) {
      // Items still growing: those reached within the last POP of the range.
      const span = POP * maxOrder;
      let first = count;
      while (first > 0 && reach - items[first - 1].order < span) first--;
      for (let i = Math.min(first, prevFirst.current); i < count; i++) {
        const t = i < first ? 1 : Math.min(1, (reach - items[i].order) / span);
        items[i].matrix.decompose(tmpPos, tmpQuat, tmpScale);
        tmpScale.multiplyScalar(Math.max(0.001, easeOutBack(t)));
        m.setMatrixAt(i, tmpMatrix.compose(tmpPos, tmpQuat, tmpScale));
      }
      prevFirst.current = first;
      m.instanceMatrix.needsUpdate = true;
    }
    if (colorAt && count !== lastCount.current) {
      for (let i = Math.max(0, Math.min(lastCount.current, count)); i < items.length; i++) {
        colorAt(i, i < count, tmpColor);
        m.setColorAt(i, tmpColor);
      }
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    lastCount.current = count;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, Math.max(1, items.length)]} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* Shared geometry and helpers                                        */
/* ------------------------------------------------------------------ */

const geo = {
  box: new BoxGeometry(1, 1, 1),
  pipe: new CylinderGeometry(0.5, 0.5, 1, 10),
  head: new CylinderGeometry(0.06, 0.16, 0.2, 10),
  rod: new CylinderGeometry(0.5, 0.5, 1, 6),
};

/** Matrix of a run (pipe: a cylinder laid along its axis; box: scaled). */
function runMatrix(r: Run, pipe: boolean): Matrix4 {
  const q = new Quaternion();
  const s = new Vector3();
  if (pipe) {
    if (r.axis === "x") q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
    if (r.axis === "z") q.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    s.set(r.w, r.length, r.w);
  } else if (r.axis === "x") s.set(r.length, r.h, r.w);
  else if (r.axis === "z") s.set(r.w, r.h, r.length);
  else s.set(r.w, r.length, r.h);
  return new Matrix4().compose(new Vector3(r.x, r.y, r.z), q, s);
}

function useMaterial<T extends Material>(make: () => T): T {
  const m = useMemo(() => make(), [make]);
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/* ------------------------------------------------------------------ */
/* Sprinkler Designer                                                 */
/* ------------------------------------------------------------------ */

const makePipeMat = () =>
  new MeshStandardMaterial({ color: "#d33a3a", emissive: "#ff3b3b", emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.4 });
const makeHeadMat = () =>
  new MeshStandardMaterial({ color: "#ffd6d6", emissive: "#ff4d4d", emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.6 });

function SprinklerRun({ id }: { id: LevelId }) {
  const layout = useMemo(() => sprinklerLayout(id), [id]);
  const pipeMat = useMaterial(makePipeMat);
  const headMat = useMaterial(makeHeadMat);
  const pipes = useMemo<Item[]>(() => (layout?.pipes ?? []).map((p) => ({ matrix: runMatrix(p, true), order: p.order })), [layout]);
  const heads = useMemo<Item[]>(
    () =>
      (layout?.heads ?? []).map((h) => ({
        matrix: new Matrix4().compose(new Vector3(h.x, h.y, h.z), new Quaternion(), new Vector3(1.4, 1.4, 1.4)),
        order: h.order,
      })),
    [layout],
  );
  return (
    <>
      <Reveal tool="sprinkler" system="fire" geometry={geo.pipe} material={pipeMat} items={pipes} />
      <Reveal tool="sprinkler" system="fire" geometry={geo.head} material={headMat} items={heads} pop />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* MEP Hangers                                                        */
/* ------------------------------------------------------------------ */

const makeSteelMat = () =>
  new MeshStandardMaterial({ color: "#c6d3dc", emissive: "#9fb3c1", emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.8 });
// HDR: fixings on beams glow cyan (the rod was cut to the beam), on the slab a quiet grey.
const makeBeamFixMat = () => new MeshBasicMaterial({ color: new Color(0.6, 2.4, 3) });
const makeSlabFixMat = () => new MeshBasicMaterial({ color: "#8f9ba3" });

function HangerRun({ id }: { id: LevelId }) {
  const fireDone = useHospitalStore((s) => s.tools.sprinkler !== undefined);
  const layout = useMemo(() => hangerLayout(id, fireDone), [id, fireDone]);
  const steel = useMaterial(makeSteelMat);
  const beamFix = useMaterial(makeBeamFixMat);
  const slabFix = useMaterial(makeSlabFixMat);
  const parts = useMemo(() => {
    const rods: Item[] = [];
    const bars: Item[] = [];
    const onBeam: Item[] = [];
    const onSlab: Item[] = [];
    const q = new Quaternion();
    for (const h of layout?.hangers ?? []) {
      const len = h.top - h.bottom;
      const offsets = h.width > 0 ? [-h.width / 2, h.width / 2] : [0];
      for (const o of offsets) {
        const x = h.axis === "x" ? h.x : h.x + o;
        const z = h.axis === "x" ? h.z + o : h.z;
        rods.push({ matrix: new Matrix4().compose(new Vector3(x, h.bottom + len / 2, z), q, new Vector3(0.05, len, 0.05)), order: h.order });
        const fix = new Matrix4().compose(new Vector3(x, h.top - 0.02, z), q, new Vector3(0.22, 0.04, 0.22));
        (h.beam ? onBeam : onSlab).push({ matrix: fix, order: h.order });
      }
      // Trapeze bar across the run, or a clevis under a pipe.
      const across = h.width > 0 ? h.width + 0.12 : 0.18;
      const scale = h.axis === "x" ? new Vector3(0.09, 0.06, across) : new Vector3(across, 0.06, 0.09);
      bars.push({ matrix: new Matrix4().compose(new Vector3(h.x, h.bottom - 0.03, h.z), q, scale), order: h.order });
    }
    return { rods, bars, onBeam, onSlab };
  }, [layout]);
  return (
    <>
      <Reveal tool="hangers" system={null} geometry={geo.rod} material={steel} items={parts.rods} pop />
      <Reveal tool="hangers" system={null} geometry={geo.box} material={steel} items={parts.bars} pop />
      <Reveal tool="hangers" system={null} geometry={geo.box} material={beamFix} items={parts.onBeam} pop />
      <Reveal tool="hangers" system={null} geometry={geo.box} material={slabFix} items={parts.onSlab} pop />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Electrical Automation                                              */
/* ------------------------------------------------------------------ */

const makeFixtureMat = () => new MeshBasicMaterial({ color: "#ffffff" });
const makeWireMat = () => new MeshBasicMaterial({ color: "#ffffff" });
const makePanelMat = () =>
  new MeshStandardMaterial({ color: "#2a3137", emissive: "#ffb547", emissiveIntensity: 0.6, roughness: 0.5, metalness: 0.5 });

const LIGHT_ON = new Color(2.2, 2.1, 1.85);
const LIGHT_OFF = new Color(0.16, 0.17, 0.18);

function ElectricalRun({ id }: { id: LevelId }) {
  const layout = useMemo(() => electricalLayout(id), [id]);
  const fixtureMat = useMaterial(makeFixtureMat);
  const wireMat = useMaterial(makeWireMat);
  const panelMat = useMaterial(makePanelMat);
  const built = useMemo(() => {
    const fixtures: Item[] = [];
    const wires: Item[] = [];
    const wireColors: Color[] = [];
    const panels: Item[] = [];
    if (!layout) return { fixtures, wires, wireColors, panels };
    // Each circuit draws itself from its board at the same time: order = share of its own loop.
    const fixtureT = new Map<string, number>();
    for (const c of layout.circuits) {
      const pts = c.points;
      const lens = pts.slice(1).map((p, i) => Math.abs(p[0] - pts[i][0]) + Math.abs(p[2] - pts[i][2]));
      const total = lens.reduce((a, b) => a + b, 0) || 1;
      let run = 0;
      const color = new Color(PHASE_COLOR[c.phase]).multiplyScalar(2.4);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const len = lens[i - 1];
        run += len;
        if (len < 0.01) continue;
        const along = Math.abs(b[0] - a[0]) > 0.01 ? "x" : "z";
        const mid = new Vector3((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2);
        const scale = along === "x" ? new Vector3(len, 0.05, 0.05) : new Vector3(0.05, 0.05, len);
        wires.push({ matrix: new Matrix4().compose(mid, new Quaternion(), scale), order: run / total });
        wireColors.push(color);
        if (i % 2 === 0) fixtureT.set(`${b[0]}|${b[2]}`, run / total);
      }
    }
    for (const f of layout.fixtures) {
      fixtures.push({
        matrix: new Matrix4().compose(new Vector3(f.x, f.y, f.z), new Quaternion(), new Vector3(0.6, 0.05, 1.2)),
        order: fixtureT.get(`${f.x}|${f.z}`) ?? 1,
      });
    }
    for (const p of layout.panels) {
      panels.push({ matrix: new Matrix4().compose(new Vector3(p[0], 1.0, p[2]), new Quaternion(), new Vector3(0.7, 1.8, 0.3)), order: 0 });
    }
    const byOrder = (a: Item, b: Item) => a.order - b.order;
    // Wires keep their colour through the sort.
    const wiresSorted = wires.map((w, i) => ({ w, c: wireColors[i] })).sort((a, b) => a.w.order - b.w.order);
    fixtures.sort(byOrder);
    return { fixtures, wires: wiresSorted.map((x) => x.w), wireColors: wiresSorted.map((x) => x.c), panels };
  }, [layout]);
  const wireColor = useMemo(
    () => (i: number, on: boolean, out: Color) => void out.copy(on ? built.wireColors[i] : LIGHT_OFF),
    [built],
  );
  const lightColor = useMemo(
    () => (_: number, on: boolean, out: Color) =>
      void out.copy(on ? LIGHT_ON : LIGHT_OFF).multiplyScalar(on ? 0.65 + 0.5 * scene3d.light.night : 1),
    [],
  );
  return (
    <>
      <Reveal tool="electrical" system="electrical" geometry={geo.box} material={panelMat} items={built.panels} />
      <Reveal tool="electrical" system="electrical" geometry={geo.box} material={wireMat} items={built.wires} colorAt={wireColor} />
      <Reveal
        tool="electrical"
        system="electrical"
        geometry={geo.box}
        material={fixtureMat}
        items={built.fixtures}
        pop
        colorAt={lightColor}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Smart Annotation: tags in clean rails (DOM, placed every frame)    */
/* ------------------------------------------------------------------ */

const LABEL_GAP = 8;
/** Leader: horizontal run into the rail, px. */
const ELBOW = 18;
const anchorV = new Vector3();

function TagProjector({ id }: { id: LevelId }) {
  const fireDone = useHospitalStore((s) => s.tools.sprinkler === "done");
  const lightsDone = useHospitalStore((s) => s.tools.electrical === "done");
  const tags = useMemo(() => annotationTags(id, fireDone, lightsDone), [id, fireDone, lightsDone]);
  useEffect(() => forceBlockers(), [tags]);
  useFrame(({ camera, size }) => {
    const shown = toolShown("annotation", null);
    const svg = hospitalDom.leaders;
    const n = shown ? Math.ceil(ease(hospitalFrame.toolProgress.annotation) * tags.length) : 0;
    tickBlockers();
    // Free area for the rails: between the panels on either side, below the header (and on
    // phones the level card), above the bottom panels.
    let left = 12;
    let right = size.width - 12;
    let top = size.width < 768 ? 120 : 200;
    let bottom = size.height - 96;
    for (const r of blockerRects()) {
      const wide = r.r - r.l > size.width * 0.5;
      if (wide && r.t < size.height * 0.4) top = Math.max(top, r.b);
      else if (wide && r.t > size.height * 0.55) bottom = Math.min(bottom, r.t);
      else if (r.b - r.t < size.height * 0.3) continue;
      else if (r.r < size.width / 2) left = Math.max(left, r.r);
      else if (r.l > size.width / 2) right = Math.min(right, r.l);
    }
    const narrow = size.width < 768;
    const pts: { i: number; x: number; y: number; ok: boolean }[] = [];
    let sum = 0;
    tags.forEach((t, i) => {
      anchorV.set(...t.anchor).project(camera);
      const ok = i < n && anchorV.z < 1;
      const x = (anchorV.x * 0.5 + 0.5) * size.width;
      const y = (-anchorV.y * 0.5 + 0.5) * size.height;
      pts.push({ i, x, y, ok });
      if (ok) sum += x;
    });
    const live = pts.filter((p) => p.ok);
    const cx = live.length ? sum / live.length : size.width / 2;
    // Phones: one rail down the left edge (two would collide).
    const sides = narrow ? [live, []] : [live.filter((p) => p.x < cx), live.filter((p) => p.x >= cx)];
    const paths: string[] = tags.map(() => "");
    sides.forEach((group, side) => {
      if (!group.length) return;
      group.sort((a, b) => a.y - b.y);
      const els = group.map((p) => hospitalDom.tags[p.i]);
      const widths = els.map((el) => el?.offsetWidth ?? 160);
      const h = els[0]?.offsetHeight ?? 36;
      const extreme = side === 0 ? Math.min(...group.map((p) => p.x)) : Math.max(...group.map((p) => p.x));
      // The rail: just outside the outermost anchor on its side, kept inside the free band.
      const maxW = Math.max(...widths);
      const rail = narrow
        ? left + maxW
        : side === 0
          ? Math.max(left + maxW + 8, extreme - 40)
          : Math.min(right - maxW - 8, extreme + 40);
      let y = top + h / 2 + 8 - h - LABEL_GAP;
      const ys = group.map((p) => (y = Math.max(p.y, y + h + LABEL_GAP)));
      // Pushed off the bottom: slide the whole rail up (never above the top).
      const overflow = Math.min(ys[0] - (top + h / 2 + 8), ys[ys.length - 1] + h / 2 - (bottom - 8));
      group.forEach((p, k) => {
        const el = els[k];
        if (!el) return;
        const ly = ys[k] - Math.max(0, overflow);
        const lx = side === 0 ? rail - widths[k] : rail;
        el.style.transform = `translate3d(${lx.toFixed(1)}px, ${(ly - h / 2).toFixed(1)}px, 0)`;
        el.dataset.state = "on";
        const ex = side === 0 ? rail + ELBOW : rail - ELBOW;
        paths[p.i] = `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${ex.toFixed(1)} ${ly.toFixed(1)}L${rail.toFixed(1)} ${ly.toFixed(1)}`;
      });
    });
    pts.forEach((p) => {
      if (!p.ok) {
        const el = hospitalDom.tags[p.i];
        if (el) el.dataset.state = "off";
      }
    });
    if (svg) {
      svg.querySelectorAll("path").forEach((path, i) => {
        path.setAttribute("d", paths[i] ?? "");
      });
    }
  });
  return null;
}

/* ------------------------------------------------------------------ */
/* The beams above (their storey has lifted away): outlines           */
/* ------------------------------------------------------------------ */

/**
 * The beams under the slab above, from the structural model, drawn as
 * outlines: the storey they belong to lifts away when this floor opens, and
 * the hangers fix to them.
 */
function BeamsAbove({ id }: { id: LevelId }) {
  const geometry = useMemo(() => {
    const ctx = floorContext(id);
    if (!ctx || !ctx.structure.beams.length) return null;
    const boxes = ctx.structure.beams.map((b) => {
      const h = ctx.structure.soffit - b.bottom;
      return new BoxGeometry(b.x1 - b.x0, Math.max(0.05, h), b.z1 - b.z0).translate(
        (b.x0 + b.x1) / 2,
        b.bottom + h / 2,
        (b.z0 + b.z1) / 2,
      );
    });
    const merged = mergeGeometries(boxes);
    boxes.forEach((g) => g.dispose());
    const edges = new EdgesGeometry(merged);
    merged.dispose();
    return edges;
  }, [id]);
  const material = useMaterial(makeBeamLineMat);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry ? <lineSegments geometry={geometry} material={material} raycast={() => {}} /> : null;
}

const makeBeamLineMat = () => new LineBasicMaterial({ color: "#9fd8ee", transparent: true, opacity: 0.55, depthWrite: false });

/* ------------------------------------------------------------------ */

/**
 * What the MorphLab tools lay out on the opened detailed floor, inside its
 * group (heights from the floor finish), plus the driver and the tags.
 */
export function ToolRun({ id }: { id: LevelId }) {
  return (
    <>
      <ToolDriver />
      <BeamsAbove id={id} />
      <SprinklerRun id={id} />
      <HangerRun id={id} />
      <ElectricalRun id={id} />
      <TagProjector id={id} />
    </>
  );
}

