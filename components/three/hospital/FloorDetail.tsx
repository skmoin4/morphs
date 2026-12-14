"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  MathUtils,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  type BufferGeometry,
  type Group,
  type InstancedMesh,
} from "three";
import {
  DETAILED_LEVELS,
  levelById,
  SLAB,
  SYSTEM_COLOR,
  SYSTEM_ORDER,
  type LevelId,
  type SystemId,
} from "@/lib/hospital";
import { previewServices, type Fitting, type Run } from "@/lib/hospitalPreview";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { scene3d, setEmissive } from "./sceneState";
import { ClinicalOverlay } from "./ClinicalOverlay";
import { ToolRun } from "./ToolRun";

/** Seconds for the services to grow across the whole floor. */
const BUILD_SECONDS = 3.4;
/** Wait for the floors above to clear before building. */
const BUILD_DELAY = 0.7;

const plateMaterial = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uOpacity: { value: 0 }, uColor: { value: new Color("#1BA3E0") } },
  vertexShader: /* glsl */ `
    varying vec2 vXZ;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vXZ = world.xz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    uniform vec3 uColor;
    varying vec2 vXZ;
    float line(vec2 p, float size, float width) {
      vec2 g = abs(fract(p / size - 0.5) - 0.5) * size;
      vec2 w = fwidth(p) * width;
      vec2 l = 1.0 - smoothstep(vec2(0.0), w, g);
      return max(l.x, l.y);
    }
    void main() {
      float a = max(line(vXZ, 1.6, 1.0) * 0.25, line(vXZ, 8.0, 1.5));
      gl_FragColor = vec4(uColor, (0.08 + a * 0.6) * uOpacity);
      #include <colorspace_fragment>
    }`,
});

/** The level whose plate shows: only the floor explorer opens plates. */
const useOpenedPlate = () => useHospitalStore((s) => (s.mode === "floors" ? s.level : null));

/**
 * Inside the opened storey: a blueprint grid on the slab and, on the detailed
 * levels, the MEP preview growing out from the cores (lib/hospitalPreview.ts),
 * filtered by the systems switched on, and whatever the MorphLab tools have
 * laid out (ToolRun.tsx).
 */
export function FloorDetail() {
  const id = useOpenedPlate();
  if (!id) return null;
  return <Plate key={id} id={id} />;
}

function Plate({ id }: { id: LevelId }) {
  const level = levelById(id);
  const fp = level.fp;
  const group = useRef<Group>(null);
  const opened = useRef(0);
  const detailed = DETAILED_LEVELS.includes(id);

  useEffect(() => {
    scene3d.build = 0;
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const instant = matches(REDUCED_MOTION_QUERY);
    opened.current += dt;
    plateMaterial.uniforms.uOpacity.value = instant ? 1 : MathUtils.damp(plateMaterial.uniforms.uOpacity.value, 1, 4, dt);
    if (detailed) {
      scene3d.build = instant ? 1 : MathUtils.clamp((opened.current - BUILD_DELAY) / BUILD_SECONDS, 0, 1);
    }
  });
  useEffect(() => () => void (plateMaterial.uniforms.uOpacity.value = 0), []);

  return (
    <group ref={group} position={[0, level.elevation, 0]}>
      <mesh material={plateMaterial} rotation-x={-Math.PI / 2} position={[fp.x, SLAB + 0.03, fp.z]} renderOrder={2}>
        <planeGeometry args={[fp.width, fp.depth]} />
      </mesh>
      {detailed && <Services id={id} />}
      {detailed && <ToolRun id={id} />}
      {detailed && <ClinicalOverlay id={id} />}
    </group>
  );
}

/** Systems drawn from the converted IFC models instead of the preview. */
const REAL_SYSTEMS: ReadonlySet<SystemId> = new Set<SystemId>(["hvac", "plumbing"]);

/** Fraction of the farthest item's reveal order reached at build progress t (eased). */
const ease = (t: number) => 1 - (1 - t) ** 3;

function Services({ id }: { id: LevelId }) {
  const services = useMemo(() => previewServices(id), [id]);
  const maxOrder = useMemo(
    () =>
      Math.max(
        1,
        ...services.ducts.map((r) => r.order),
        ...services.pipes.map((r) => r.order),
        ...services.fittings.map((f) => f.order),
      ),
    [services],
  );
  const geos = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      pipe: new CylinderGeometry(0.5, 0.5, 1, 10),
      head: new CylinderGeometry(0.07, 0.11, 0.18, 8),
      diffuser: new BoxGeometry(1.2, 0.05, 0.22),
      light: new BoxGeometry(0.6, 0.05, 1.2),
      pendant: new BoxGeometry(1.4, 0.5, 0.35),
    }),
    [],
  );
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);

  const groups = useMemo(() => {
    const out: { key: string; system: SystemId; geometry: BufferGeometry; runs?: Run[]; fittings?: Fitting[] }[] = [];
    for (const system of SYSTEM_ORDER) {
      // HVAC and plumbing are the real model now (MepModel.tsx); the preview keeps only the systems still awaited.
      if (REAL_SYSTEMS.has(system)) continue;
      const ducts = services.ducts.filter((r) => r.system === system);
      const trays = services.trays.filter((r) => r.system === system);
      const pipes = services.pipes.filter((r) => r.system === system);
      if (ducts.length) out.push({ key: `${system}-duct`, system, geometry: geos.box, runs: ducts });
      if (trays.length) out.push({ key: `${system}-tray`, system, geometry: geos.box, runs: trays });
      if (pipes.length) out.push({ key: `${system}-pipe`, system, geometry: geos.pipe, runs: pipes });
      for (const kind of ["head", "diffuser", "light", "pendant"] as const) {
        const items = services.fittings.filter((f) => f.system === system && f.kind === kind);
        if (items.length) out.push({ key: `${system}-${kind}`, system, geometry: geos[kind], fittings: items });
      }
    }
    return out;
  }, [services, geos]);

  return (
    <group>
      {groups.map((g) => (
        <SystemInstances
          key={g.key}
          system={g.system}
          geometry={g.geometry}
          runs={g.runs}
          fittings={g.fittings}
          maxOrder={maxOrder}
          emissive={g.key.endsWith("light")}
        />
      ))}
    </group>
  );
}

interface SystemInstancesProps {
  system: SystemId;
  geometry: BufferGeometry;
  runs?: Run[];
  fittings?: Fitting[];
  maxOrder: number;
  /** Light panels: glow white, brighter at night. */
  emissive: boolean;
}

/** One system's items of one shape, revealed in order (InstancedMesh.count). */
function SystemInstances({ system, geometry, runs, fittings, maxOrder, emissive }: SystemInstancesProps) {
  const mesh = useRef<InstancedMesh>(null);
  const items = useMemo<(Run | Fitting)[]>(() => runs ?? fittings ?? [], [runs, fittings]);
  const orders = useMemo(() => items.map((i) => i.order), [items]);
  const material = useMemo(() => {
    const color = new Color(SYSTEM_COLOR[system]);
    return emissive
      ? new MeshStandardMaterial({ color: "#f4f7fb", emissive: "#fff6e6", emissiveIntensity: 1.2, roughness: 0.4 })
      : new MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.28,
          roughness: 0.45,
          metalness: system === "fire" || system === "electrical" ? 0.4 : 0.2,
        });
  }, [system, emissive]);
  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new Object3D();
    items.forEach((item, i) => {
      o.position.set(item.x, item.y, item.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      if ("axis" in item) {
        const pipe = geometry instanceof CylinderGeometry;
        if (pipe) {
          // Cylinders stand along Y: lay them along the run's axis.
          if (item.axis === "x") o.rotation.z = Math.PI / 2;
          if (item.axis === "z") o.rotation.x = Math.PI / 2;
          o.scale.set(item.w, item.length, item.w);
        } else if (item.axis === "x") {
          o.scale.set(item.length, item.h, item.w);
        } else if (item.axis === "z") {
          o.scale.set(item.w, item.h, item.length);
        } else {
          o.scale.set(item.w, item.length, item.h);
        }
      }
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.count = 0;
  }, [items, geometry]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const s = useHospitalStore.getState();
    // A clinical layer has the floor to itself.
    const on = s.systems[system] && s.layer === null;
    m.visible = on;
    const reach = ease(scene3d.build) * maxOrder * 1.02;
    // Orders are sorted: count the items already reached.
    let lo = 0;
    let hi = orders.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (orders[mid] <= reach) lo = mid + 1;
      else hi = mid;
    }
    m.count = lo;
    if (emissive) setEmissive(m, 0.5 + 1.4 * scene3d.light.night);
  });

  return <instancedMesh ref={mesh} args={[geometry, material, items.length]} castShadow={false} />;
}
