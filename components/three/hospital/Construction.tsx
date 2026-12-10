"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Group,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFront, CRANE, MODEL_EXTENT, planY, sectionZ } from "@/lib/hospitalBuild";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { scene3d } from "./sceneState";

/* ------------------------------------------------------------------ */
/* Section planes                                                     */
/* ------------------------------------------------------------------ */

const CUT_FILL = new Color("#6fe3ff");
/** HDR outline: crosses the bloom threshold so the cut reads as a glowing frame. */
const CUT_EDGE = new Color(0.45, 1.7, 2.2);

/** A unit square outline in the XY plane, centred. */
function squareLoop(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  return g;
}

function setCutOpacity(fill: MeshBasicMaterial, edge: LineBasicMaterial, k: number) {
  fill.opacity = 0.04 * k;
  edge.opacity = k;
}

const cutShown = { section: 0, plan: 0 };

/**
 * Where the structure tab's cuts are: a faint fill and a glowing frame on
 * each cut plane, so the visitor sees the section box they are driving.
 */
function SectionPlanes() {
  const mats = useMemo(
    () => ({
      fill: new MeshBasicMaterial({ color: CUT_FILL, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
      planFill: new MeshBasicMaterial({ color: CUT_FILL, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }),
      edge: new LineBasicMaterial({ color: CUT_EDGE, transparent: true, opacity: 0, toneMapped: false }),
      planEdge: new LineBasicMaterial({ color: CUT_EDGE, transparent: true, opacity: 0, toneMapped: false }),
    }),
    [],
  );
  const loop = useMemo(() => squareLoop(), []);
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      loop.dispose();
    },
    [mats, loop],
  );
  const section = useRef<Group>(null);
  const plan = useRef<Group>(null);
  const { x0, x1, z0, z1, y0, y1 } = MODEL_EXTENT;
  const w = x1 - x0 + 4;
  const cx = (x0 + x1) / 2;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const { mode, cuts } = useHospitalStore.getState();
    const on = mode === "structure";
    const instant = matches(REDUCED_MOTION_QUERY);
    for (const axis of ["section", "plan"] as const) {
      const v = cuts[axis];
      const target = on && v > 0.001 && v < 0.999 ? 1 : 0;
      cutShown[axis] = instant ? target : MathUtils.damp(cutShown[axis], target, 6, dt);
    }
    // The two planes stop at each other, so together they draw the corner of the box.
    const sz = sectionZ(cuts.section);
    const py = planY(cuts.plan);
    const top = cuts.plan > 0.001 ? py : y1 + 2;
    const front = cuts.section > 0.001 ? sz : z1 + 2;
    if (section.current) {
      section.current.visible = cutShown.section > 0.01;
      section.current.position.set(cx, (top + y0 - 2) / 2, sz);
      section.current.scale.set(w, Math.max(0.1, top - y0 + 2), 1);
    }
    if (plan.current) {
      plan.current.visible = cutShown.plan > 0.01;
      plan.current.position.set(cx, py, (front + z0 - 2) / 2);
      plan.current.scale.set(w, 1, Math.max(0.1, front - z0 + 2));
    }
    setCutOpacity(mats.fill, mats.edge, cutShown.section);
    setCutOpacity(mats.planFill, mats.planEdge, cutShown.plan);
  });

  return (
    <>
      {/* Unit squares, sized every frame to the cut. */}
      <group ref={section} visible={false}>
        <mesh material={mats.fill} renderOrder={5}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <lineLoop geometry={loop} material={mats.edge} renderOrder={6} />
      </group>
      <group ref={plan} visible={false}>
        <group rotation-x={-Math.PI / 2}>
          <mesh material={mats.planFill} renderOrder={5}>
            <planeGeometry args={[1, 1]} />
          </mesh>
          <lineLoop geometry={loop} material={mats.planEdge} renderOrder={6} />
        </group>
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Tower crane                                                        */
/* ------------------------------------------------------------------ */

const UP = new Vector3(0, 1, 0);
const tmpA = new Vector3();
const tmpQ = new Quaternion();

/** A square-section steel member from a to b. */
function strut(a: Vector3, b: Vector3, t: number): BoxGeometry {
  const len = a.distanceTo(b);
  const g = new BoxGeometry(t, len, t);
  tmpA.subVectors(b, a).normalize();
  tmpQ.setFromUnitVectors(UP, tmpA);
  g.applyQuaternion(tmpQ);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Height of one mast section, m. */
const SECTION_H = 3;
const MAST_W = 1.8;
const MAX_SECTIONS = 50;

/** One lattice mast section: four chords, a ring at the foot, a diagonal on each face. */
function mastSection(): BufferGeometry {
  const r = MAST_W / 2;
  const c = [v(-r, 0, -r), v(r, 0, -r), v(r, 0, r), v(-r, 0, r)];
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i];
    const b = c[(i + 1) % 4];
    parts.push(strut(a, v(a.x, SECTION_H, a.z), 0.16));
    parts.push(strut(a, b, 0.09));
    parts.push(strut(a, v(b.x, SECTION_H, b.z), 0.07));
  }
  return mergeGeometries(parts)!;
}

/** Triangular lattice jib along +X (or a flat counter-jib along -X), with its walkway. */
function jibGeometry(length: number, dir: 1 | -1, deep: boolean): BufferGeometry {
  const step = 2.5;
  const hw = 0.75;
  const hgt = deep ? 1.6 : 0.6;
  const parts: BufferGeometry[] = [];
  const end = dir * length;
  parts.push(strut(v(0, 0, -hw), v(end, 0, -hw), 0.14));
  parts.push(strut(v(0, 0, hw), v(end, 0, hw), 0.14));
  if (deep) parts.push(strut(v(0, hgt, 0), v(end * 0.98, hgt * 0.25, 0), 0.12));
  for (let s = 0; s < length; s += step) {
    const xa = dir * s;
    const xb = dir * Math.min(length, s + step);
    parts.push(strut(v(xa, 0, -hw), v(xa, 0, hw), 0.06));
    if (deep) {
      const topA = hgt * (1 - (0.75 * s) / length);
      const topB = hgt * (1 - (0.75 * Math.min(length, s + step)) / length);
      const mid = (xa + xb) / 2;
      const topM = (topA + topB) / 2;
      parts.push(strut(v(xa, 0, -hw), v(mid, topM, 0), 0.06));
      parts.push(strut(v(xa, 0, hw), v(mid, topM, 0), 0.06));
      parts.push(strut(v(mid, topM, 0), v(xb, 0, -hw), 0.06));
      parts.push(strut(v(mid, topM, 0), v(xb, 0, hw), 0.06));
    } else {
      parts.push(strut(v(xa, 0, -hw), v(xb, hgt, -hw), 0.06));
      parts.push(strut(v(xa, 0, hw), v(xb, hgt, hw), 0.06));
    }
  }
  return mergeGeometries(parts)!;
}

/** Tower head: four chords up to the apex, and the pendant ties out to the jibs. */
function headGeometry(apex: number, jib: number, counter: number): BufferGeometry {
  const r = MAST_W / 2;
  const top = v(0, apex, 0);
  const parts: BufferGeometry[] = [];
  for (const [x, z] of [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ])
    parts.push(strut(v(x, 0, z), top, 0.14));
  parts.push(strut(top, v(jib * 0.62, 1.2, 0), 0.05));
  parts.push(strut(top, v(jib * 0.3, 1.4, 0), 0.05));
  parts.push(strut(top, v(-counter * 0.92, 0.6, 0), 0.05));
  // Slewing ring and platform.
  const ring = new BoxGeometry(3.2, 0.6, 3.2);
  ring.translate(0, -0.3, 0);
  parts.push(ring);
  return mergeGeometries(parts)!;
}

/** Crane steel, ballast, cab glass and the red aircraft-warning lamps. */
function craneMaterials() {
  return {
    steel: new MeshStandardMaterial({ color: "#f0b323", roughness: 0.55, metalness: 0.25, transparent: true }),
    ballast: new MeshStandardMaterial({ color: "#8c9396", roughness: 0.9, transparent: true }),
    cab: new MeshStandardMaterial({ color: "#eef2f3", roughness: 0.5, transparent: true }),
    glass: new MeshStandardMaterial({
      color: "#1b3a4a",
      roughness: 0.15,
      emissive: "#ffd28a",
      emissiveIntensity: 0,
      transparent: true,
    }),
    cable: new MeshBasicMaterial({ color: "#2b3236", transparent: true }),
    lamp: new MeshStandardMaterial({ color: "#3a0b0b", emissive: "#ff2a2a", emissiveIntensity: 0, transparent: true }),
  };
}
type CraneMaterials = ReturnType<typeof craneMaterials>;

/** Warning lamps blink (brighter at night); the cab glows after dark. */
function lightCrane(mats: CraneMaterials, night: number, blink: number) {
  mats.lamp.emissiveIntensity = (0.6 + 5 * night) * blink;
  mats.glass.emissiveIntensity = 1.4 * night;
}

function fadeCrane(mats: CraneMaterials, k: number) {
  for (const m of Object.values(mats) as Material[]) {
    m.opacity = k;
    m.depthWrite = k > 0.6;
  }
}

/** Every mast section stacked once; the frame only changes how many draw. */
function stackSections(mesh: InstancedMesh) {
  const m = new Matrix4();
  for (let i = 0; i < MAX_SECTIONS; i++) mesh.setMatrixAt(i, m.makeTranslation(0, i * SECTION_H, 0));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.count = 0;
}

const crane = { presence: 0, top: CRANE.minHeight as number, clock: 0 };

/**
 * A tower crane beside the frame while it goes up: the mast climbs a section
 * at a time with the working deck, the jib slews over the tower and the hook
 * drops to the level being built. Gone once the frame is topped out.
 */
function TowerCrane() {
  const mats = useMemo(() => craneMaterials(), []);
  const geo = useMemo(
    () => ({
      section: mastSection(),
      jib: jibGeometry(CRANE.jib, 1, true),
      counter: jibGeometry(CRANE.counter, -1, false),
      head: headGeometry(9, CRANE.jib, CRANE.counter),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
    },
    [mats, geo],
  );
  const root = useRef<Group>(null);
  const mast = useRef<InstancedMesh>(null);
  const head = useRef<Group>(null);
  const trolley = useRef<Group>(null);
  const cable = useRef<Mesh>(null);
  const hook = useRef<Mesh>(null);
  useLayoutEffect(() => {
    if (mast.current) stackSections(mast.current);
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const g = root.current;
    if (!g) return;
    const instant = matches(REDUCED_MOTION_QUERY);
    const { mode } = useHospitalStore.getState();
    const build = scene3d.build4d;
    const target = mode === "structure" && build < 0.999 ? 1 : 0;
    crane.presence = instant ? target : MathUtils.damp(crane.presence, target, 4, dt);
    g.visible = crane.presence > 0.01;
    if (!g.visible) return;
    fadeCrane(mats, crane.presence);
    if (!instant) crane.clock += dt;
    const t = crane.clock;

    // The mast climbs with the deck; sections are added as it passes each one.
    const front = buildFront(build);
    const want = Math.max(CRANE.minHeight, front.y + CRANE.aboveDeck);
    crane.top = instant ? want : MathUtils.damp(crane.top, want, 3, dt);
    const sections = Math.min(MAX_SECTIONS, Math.ceil(crane.top / SECTION_H));
    if (mast.current) mast.current.count = sections;
    const top = sections * SECTION_H;

    if (head.current) {
      head.current.position.y = top;
      // Slews over the tower (the jib points to -X at rest), never sweeping out over the road.
      head.current.rotation.y = Math.PI + 0.42 * Math.sin(t * 0.19) + 0.12 * Math.sin(t * 0.47);
    }
    const reach = 16 + 34 * (0.5 + 0.5 * Math.sin(t * 0.31 + 1.2));
    if (trolley.current) trolley.current.position.x = reach;
    const hookY = Math.max(front.y + 3.5 + 2.5 * Math.sin(t * 0.7), -18);
    const drop = Math.max(2, top - hookY);
    if (cable.current) {
      cable.current.scale.y = drop;
      cable.current.position.y = -drop / 2;
    }
    if (hook.current) hook.current.position.y = -drop;

    lightCrane(mats, scene3d.light.night, Math.sin(t * 3.1) > 0.35 ? 1 : 0.08);
  });

  return (
    <group ref={root} name="tower-crane" position={[CRANE.x, 0, CRANE.z]} visible={false}>
      {/* Foundation pad */}
      <mesh material={mats.ballast} position={[0, 0.5, 0]} receiveShadow castShadow>
        <boxGeometry args={[6, 1, 6]} />
      </mesh>
      <instancedMesh ref={mast} args={[geo.section, mats.steel, MAX_SECTIONS]} castShadow frustumCulled={false} />
      <group ref={head}>
        <mesh geometry={geo.head} material={mats.steel} castShadow />
        <mesh geometry={geo.jib} material={mats.steel} position={[0, 0.3, 0]} castShadow />
        <mesh geometry={geo.counter} material={mats.steel} position={[0, 0.3, 0]} castShadow />
        {/* Ballast on the counter-jib */}
        <mesh material={mats.ballast} position={[-CRANE.counter + 2.4, -0.6, 0]} castShadow>
          <boxGeometry args={[3.6, 2.6, 2]} />
        </mesh>
        {/* Cab */}
        <group position={[1.6, -1.4, 1.9]}>
          <mesh material={mats.cab} castShadow>
            <boxGeometry args={[2.4, 2.4, 1.8]} />
          </mesh>
          <mesh material={mats.glass} position={[1.21, 0.2, 0]}>
            <boxGeometry args={[0.04, 1.4, 1.5]} />
          </mesh>
        </group>
        {/* Trolley, hoist rope and hook block */}
        <group ref={trolley} position={[30, 0.1, 0]}>
          <mesh material={mats.steel}>
            <boxGeometry args={[1.6, 0.5, 1.7]} />
          </mesh>
          <mesh ref={cable} material={mats.cable}>
            <boxGeometry args={[0.05, 1, 0.05]} />
          </mesh>
          <mesh ref={hook} material={mats.steel} castShadow>
            <boxGeometry args={[0.7, 1, 0.5]} />
          </mesh>
        </group>
        <group>
          <mesh material={mats.lamp} position={[0, 9.3, 0]}>
            <sphereGeometry args={[0.35, 10, 8]} />
          </mesh>
          <mesh material={mats.lamp} position={[CRANE.jib, 0.6, 0]}>
            <sphereGeometry args={[0.3, 10, 8]} />
          </mesh>
          <mesh material={mats.lamp} position={[-CRANE.counter, 0.9, 0]}>
            <sphereGeometry args={[0.3, 10, 8]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Structure tab extras: the section box frames and the tower crane. */
export function Construction() {
  return (
    <>
      <SectionPlanes />
      <TowerCrane />
    </>
  );
}
