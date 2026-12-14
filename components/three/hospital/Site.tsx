"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  InstancedMesh,
  MathUtils,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { FOOTPRINT, levelIndex } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";
import { openedLevel, scene3d, setEmissive } from "./sceneState";

const GROUND_INDEX = levelIndex("P0");
const { width: PW, depth: PD } = FOOTPRINT.podium;
/** Site plot around the podium, m. */
const PLOT = { w: PW + 70, d: PD + 70 };
/** Ring road centre line, offset from the plot edge. */
const ROAD = { w: PLOT.w + 26, d: PLOT.d + 26, width: 12 };

/** Seeded random, so the trees stand in the same place on every visit. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const gridMaterial = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uGrid: { value: 0 }, uColor: { value: new Color("#1BA3E0") } },
  vertexShader: /* glsl */ `
    varying vec2 vXZ;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vXZ = world.xz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uGrid;
    uniform vec3 uColor;
    varying vec2 vXZ;
    float line(vec2 p, float size, float width) {
      vec2 g = abs(fract(p / size - 0.5) - 0.5) * size;
      vec2 w = fwidth(p) * width;
      vec2 l = 1.0 - smoothstep(vec2(0.0), w, g);
      return max(l.x, l.y);
    }
    void main() {
      float fine = line(vXZ, 8.0, 0.8) * 0.3;
      float major = line(vXZ, 32.0, 1.1);
      // Kept clear of the plot so the building sits on paving, fading into the night.
      float fade = (1.0 - smoothstep(140.0, 560.0, length(vXZ))) * smoothstep(60.0, 110.0, length(vXZ * vec2(0.8, 1.0)));
      float a = max(fine, major) * fade * uGrid;
      gl_FragColor = vec4(uColor * (0.5 + 0.5 * major), a * 0.45);
      #include <colorspace_fragment>
    }`,
});

/**
 * The site: ground tinted by the time of day, the blueprint grid that comes
 * out at night, paving, lawns, the ring road with street lights, and trees.
 * Fades to a ghost when a basement opens, so the levels below show.
 */
export function Site({ trees }: { trees: number }) {
  const mats = useMemo(
    () => ({
      ground: new MeshStandardMaterial({ color: "#8f9792", roughness: 0.95, transparent: true }),
      plaza: new MeshStandardMaterial({ color: "#c8cbc6", roughness: 0.85, transparent: true }),
      lawn: new MeshStandardMaterial({ color: "#6f8a5a", roughness: 0.95, transparent: true }),
      road: new MeshStandardMaterial({ color: "#3a3e40", roughness: 0.9, transparent: true }),
      parking: new MeshStandardMaterial({ color: "#55595b", roughness: 0.9, transparent: true }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const tints = useMemo(
    () => ({
      plazaDay: new Color("#c8cbc6"),
      lawnDay: new Color("#6f8a5a"),
      roadDay: new Color("#3a3e40"),
      parkDay: new Color("#55595b"),
      nightPlaza: new Color("#0d1c24"),
      nightLawn: new Color("#08140f"),
      nightRoad: new Color("#05090c"),
    }),
    [],
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const opened = openedLevel();
    // A basement opened, or the structure and MEP tabs (their basements show under the ghosted ground).
    const mode = useHospitalStore.getState().mode;
    const target = mode === "structure" || mode === "mep" || (opened && levelIndex(opened) < GROUND_INDEX) ? 1 : 0;
    scene3d.groundFade = MathUtils.damp(scene3d.groundFade, target, 5, dt);
    tintSite(mats, tints, 1 - 0.85 * scene3d.groundFade);
  });

  return (
    <group name="site">
      <mesh rotation-x={-Math.PI / 2} material={mats.ground} receiveShadow>
        <planeGeometry args={[3000, 3000]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} material={gridMaterial} renderOrder={1}>
        <planeGeometry args={[1200, 1200]} />
      </mesh>
      {/* Plot paving, lawns either side, forecourt parking */}
      <mesh material={mats.plaza} position={[0, 0.08, 0]} receiveShadow>
        <boxGeometry args={[PLOT.w, 0.16, PLOT.d]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={mats.lawn} position={[s * (PW / 2 + 18), 0.2, -8]} receiveShadow>
          <boxGeometry args={[22, 0.1, PD + 20]} />
        </mesh>
      ))}
      <mesh material={mats.parking} position={[0, 0.19, PD / 2 + 24]} receiveShadow>
        <boxGeometry args={[PW - 10, 0.06, 18]} />
      </mesh>
      <RingRoad material={mats.road} />
      <StreetLights />
      <Trees count={trees} />
    </group>
  );
}

type SiteMaterials = Record<"ground" | "plaza" | "lawn" | "road" | "parking", MeshStandardMaterial>;
type SiteTints = Record<"plazaDay" | "lawnDay" | "roadDay" | "parkDay" | "nightPlaza" | "nightLawn" | "nightRoad", Color>;

/** Time-of-day colours and the basement see-through fade (module-level: the materials are memoised). */
function tintSite(mats: SiteMaterials, tints: SiteTints, solid: number) {
  const l = scene3d.light;
  const n = l.night;
  mats.ground.color.copy(l.ground);
  mats.plaza.color.copy(tints.plazaDay).lerp(tints.nightPlaza, n);
  mats.lawn.color.copy(tints.lawnDay).lerp(tints.nightLawn, n);
  mats.road.color.copy(tints.roadDay).lerp(tints.nightRoad, n);
  mats.parking.color.copy(tints.parkDay).lerp(tints.nightRoad, n);
  for (const m of Object.values(mats)) {
    m.opacity = solid;
    m.depthWrite = solid > 0.6;
  }
  gridMaterial.uniforms.uGrid.value = l.grid * solid;
}

function RingRoad({ material }: { material: MeshStandardMaterial }) {
  const { w, d, width } = ROAD;
  return (
    <group>
      <mesh material={material} position={[0, 0.06, d / 2]} receiveShadow>
        <boxGeometry args={[w + width, 0.1, width]} />
      </mesh>
      <mesh material={material} position={[0, 0.06, -d / 2]} receiveShadow>
        <boxGeometry args={[w + width, 0.1, width]} />
      </mesh>
      <mesh material={material} position={[w / 2, 0.06, 0]} receiveShadow>
        <boxGeometry args={[width, 0.1, d]} />
      </mesh>
      <mesh material={material} position={[-w / 2, 0.06, 0]} receiveShadow>
        <boxGeometry args={[width, 0.1, d]} />
      </mesh>
    </group>
  );
}

/** Street light positions along the ring road (both long sides and ends). */
function streetLightSpots(): [number, number][] {
  const spots: [number, number][] = [];
  const { w, d, width } = ROAD;
  const inset = width / 2 + 1.5;
  for (let x = -w / 2; x <= w / 2; x += 22) {
    spots.push([x, d / 2 - inset], [x, -d / 2 + inset]);
  }
  for (let z = -d / 2 + 22; z < d / 2; z += 22) {
    spots.push([w / 2 - inset, z], [-w / 2 + inset, z]);
  }
  return spots;
}

function StreetLights() {
  const spots = useMemo(() => streetLightSpots(), []);
  const poles = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const geos = useMemo(
    () => ({ pole: new CylinderGeometry(0.12, 0.16, 7, 6), head: new SphereGeometry(0.45, 10, 6) }),
    [],
  );
  const mats = useMemo(
    () => ({
      pole: new MeshStandardMaterial({ color: "#5d6468", roughness: 0.5, metalness: 0.6 }),
      head: new MeshStandardMaterial({ color: "#30261a", emissive: "#ffd39a", emissiveIntensity: 0 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geos, mats],
  );
  useLayoutEffect(() => {
    const o = new Object3D();
    spots.forEach(([x, z], i) => {
      o.position.set(x, 3.5, z);
      o.updateMatrix();
      poles.current?.setMatrixAt(i, o.matrix);
      o.position.set(x, 7.1, z);
      o.updateMatrix();
      heads.current?.setMatrixAt(i, o.matrix);
    });
    if (poles.current) poles.current.instanceMatrix.needsUpdate = true;
    if (heads.current) heads.current.instanceMatrix.needsUpdate = true;
  }, [spots]);
  useFrame(() => {
    setEmissive(heads.current, 4 * scene3d.light.night * (1 - scene3d.groundFade));
  });
  return (
    <group>
      <instancedMesh ref={poles} args={[geos.pole, mats.pole, spots.length]} castShadow />
      <instancedMesh ref={heads} args={[geos.head, mats.head, spots.length]} />
    </group>
  );
}

/**
 * Low-poly trees around the plot (outside the ring road and along the lawns).
 * Two instanced meshes, canopy colour darkened at night.
 */
function Trees({ count }: { count: number }) {
  const trunks = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);
  const geos = useMemo(
    () => ({ trunk: new CylinderGeometry(0.25, 0.35, 3, 5), crown: new ConeGeometry(2.6, 7, 7) }),
    [],
  );
  const mats = useMemo(
    () => ({
      trunk: new MeshStandardMaterial({ color: "#4a3b2d", roughness: 0.9 }),
      crown: new MeshStandardMaterial({ color: "#4f6e45", roughness: 0.85, flatShading: true }),
    }),
    [],
  );
  const day = useMemo(() => new Color("#4f6e45"), []);
  const night = useMemo(() => new Color("#0a1a14"), []);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geos, mats],
  );

  useLayoutEffect(() => {
    const rand = rng(20250);
    const o = new Object3D();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 20) {
      // Ring outside the road, or lawn strips beside the podium.
      const onLawn = rand() < 0.3;
      let x: number;
      let z: number;
      if (onLawn) {
        x = (rand() < 0.5 ? -1 : 1) * (PW / 2 + 9 + rand() * 18);
        z = -8 + (rand() - 0.5) * (PD + 14);
      } else {
        const angle = rand() * Math.PI * 2;
        const r = 1 + rand() * 0.6;
        x = Math.cos(angle) * (ROAD.w / 2 + 16) * r;
        z = Math.sin(angle) * (ROAD.d / 2 + 16) * r;
      }
      const scale = 0.75 + rand() * 0.6;
      o.position.set(x, 1.5 * scale, z);
      o.scale.setScalar(scale);
      o.rotation.y = rand() * Math.PI;
      o.updateMatrix();
      trunks.current?.setMatrixAt(placed, o.matrix);
      o.position.y = 3 * scale + 3.2 * scale;
      o.updateMatrix();
      crowns.current?.setMatrixAt(placed, o.matrix);
      placed++;
    }
    for (const mesh of [trunks.current, crowns.current]) {
      if (!mesh) continue;
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [count]);

  useFrame(() => {
    (crowns.current?.material as MeshStandardMaterial | undefined)?.color.copy(day).lerp(night, scene3d.light.night);
    const visible = scene3d.groundFade < 0.5;
    if (trunks.current) trunks.current.visible = visible;
    if (crowns.current) crowns.current.visible = visible;
  });

  return (
    <group>
      <instancedMesh ref={trunks} args={[geos.trunk, mats.trunk, count]} castShadow />
      <instancedMesh ref={crowns} args={[geos.crown, mats.crown, count]} castShadow />
    </group>
  );
}
