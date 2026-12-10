"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  MathUtils,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type BufferGeometry,
  type Group,
  type InstancedMesh,
  type Mesh,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FOOTPRINT, HELIPAD, LEVELS, ROOF_Y } from "@/lib/hospital";
import { hospitalFrame } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { angleDelta } from "@/lib/pose";
import { scene3d, setEmissive, skinsOff, towerRoofY } from "./sceneState";

/**
 * Life around the hospital: traffic on the ring road, an ambulance that
 * pulls up at the emergency entrance with its lights going, two on standby, and a helicopter that lands
 * on the roof helipad and takes off again. Everything is cheap (instancing,
 * a handful of meshes) and moves in useFrame only.
 */

/* ------------------------------------------------------------------ */
/* Shared                                                             */
/* ------------------------------------------------------------------ */

const { width: PW, depth: PD } = FOOTPRINT.podium;
/** Ring road centre line (matches Site.tsx). */
const RING = { hw: (PW + 70 + 26) / 2, hd: (PD + 70 + 26) / 2 };
const ROAD_Y = 0.11;
const LANE = 3;
const CORNER_R = 9;

const tmp = new Object3D();

/** Ground traffic hides while a basement is opened (the site goes see-through). */
const groundVisible = () => scene3d.groundFade < 0.5;

/** Point and heading on a rounded rectangle loop, by distance travelled. */
interface LoopPoint {
  x: number;
  z: number;
  yaw: number;
}
function roundedLoop(hw: number, hd: number, r: number) {
  const lx = 2 * hw - 2 * r;
  const lz = 2 * hd - 2 * r;
  const arc = (Math.PI / 2) * r;
  const perimeter = 2 * lx + 2 * lz + 4 * arc;
  // Clockwise seen from above: south edge heading +x, east heading -z, north -x, west +z.
  const lines = [
    { x: -hw + r, z: hd, dx: 1, dz: 0, len: lx },
    { x: hw, z: hd - r, dx: 0, dz: -1, len: lz },
    { x: hw - r, z: -hd, dx: -1, dz: 0, len: lx },
    { x: -hw, z: -hd + r, dx: 0, dz: 1, len: lz },
  ];
  const arcs = [
    { cx: hw - r, cz: hd - r, a0: Math.PI / 2 },
    { cx: hw - r, cz: -hd + r, a0: 0 },
    { cx: -hw + r, cz: -hd + r, a0: -Math.PI / 2 },
    { cx: -hw + r, cz: hd - r, a0: Math.PI },
  ];
  return {
    perimeter,
    at(distance: number, out: LoopPoint): LoopPoint {
      let d = ((distance % perimeter) + perimeter) % perimeter;
      for (let i = 0; i < 4; i++) {
        const l = lines[i];
        if (d <= l.len) {
          out.x = l.x + l.dx * d;
          out.z = l.z + l.dz * d;
          out.yaw = Math.atan2(l.dx, l.dz);
          return out;
        }
        d -= l.len;
        if (d <= arc) {
          const c = arcs[i];
          const a = c.a0 - (d / arc) * (Math.PI / 2);
          out.x = c.cx + Math.cos(a) * r;
          out.z = c.cz + Math.sin(a) * r;
          out.yaw = Math.atan2(Math.sin(a), -Math.cos(a));
          return out;
        }
        d -= arc;
      }
      return out;
    },
  };
}

/** A car body: chassis plus cabin, nose along +z. */
function carGeometry(length: number, width: number, height: number): BufferGeometry {
  const body = new BoxGeometry(width, height * 0.5, length);
  body.translate(0, height * 0.25 + 0.25, 0);
  const cabin = new BoxGeometry(width * 0.88, height * 0.45, length * 0.5);
  cabin.translate(0, height * 0.5 + 0.25 + height * 0.2, -length * 0.06);
  const merged = mergeGeometries([body, cabin]);
  body.dispose();
  cabin.dispose();
  return merged;
}

/** Head and tail lights of a car: two small boxes at each end. */
function lampGeometry(length: number, width: number, front: boolean): BufferGeometry {
  const parts = [-1, 1].map((s) => {
    const g = new BoxGeometry(0.42, 0.18, 0.08);
    g.translate(s * width * 0.34, 0.62, (front ? 1 : -1) * (length / 2 + 0.02));
    return g;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/* ------------------------------------------------------------------ */
/* Traffic                                                            */
/* ------------------------------------------------------------------ */

const CAR = { length: 4.4, width: 1.9, height: 1.5 };
const CAR_COLORS = ["#e9ecee", "#b9bfc4", "#1c1f22", "#22324a", "#8a1f22", "#5d6468", "#d8d2c4"];

interface Car {
  lane: 0 | 1;
  start: number;
  speed: number;
}

/** Cars on two lanes going opposite ways, evenly spread so they never pile up. */
function makeCars(count: number): Car[] {
  const cars: Car[] = [];
  const perLane = Math.ceil(count / 2);
  for (let i = 0; i < count; i++) {
    const lane = (i % 2) as 0 | 1;
    const slot = Math.floor(i / 2);
    cars.push({ lane, start: (slot + ((i * 0.37) % 0.4)) / perLane, speed: lane === 0 ? 11 : 9.5 });
  }
  return cars;
}

function Traffic({ count }: { count: number }) {
  const bodies = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const tails = useRef<InstancedMesh>(null);
  const cars = useMemo(() => makeCars(count), [count]);
  const loops = useMemo(
    () => [roundedLoop(RING.hw + LANE, RING.hd + LANE, CORNER_R + LANE), roundedLoop(RING.hw - LANE, RING.hd - LANE, CORNER_R - LANE)],
    [],
  );
  const geos = useMemo(
    () => ({
      body: carGeometry(CAR.length, CAR.width, CAR.height),
      head: lampGeometry(CAR.length, CAR.width, true),
      tail: lampGeometry(CAR.length, CAR.width, false),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      body: new MeshStandardMaterial({ color: "#ffffff", roughness: 0.35, metalness: 0.55 }),
      head: new MeshStandardMaterial({ color: "#333333", emissive: "#fff2d6", emissiveIntensity: 0 }),
      tail: new MeshStandardMaterial({ color: "#330000", emissive: "#ff2a1a", emissiveIntensity: 0 }),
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
    const mesh = bodies.current;
    if (!mesh) return;
    const c = new Color();
    cars.forEach((_, i) => mesh.setColorAt(i, c.set(CAR_COLORS[(i * 5) % CAR_COLORS.length])));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [cars]);

  const p = useMemo<LoopPoint>(() => ({ x: 0, z: 0, yaw: 0 }), []);
  useFrame(({ clock }) => moveTraffic(clock.elapsedTime, cars, loops, p, bodies.current, heads.current, tails.current));

  return (
    <group>
      <instancedMesh ref={bodies} args={[geos.body, mats.body, cars.length]} castShadow frustumCulled={false} />
      <instancedMesh ref={heads} args={[geos.head, mats.head, cars.length]} frustumCulled={false} />
      <instancedMesh ref={tails} args={[geos.tail, mats.tail, cars.length]} frustumCulled={false} />
    </group>
  );
}

function moveTraffic(
  time: number,
  cars: readonly Car[],
  loops: readonly ReturnType<typeof roundedLoop>[],
  p: LoopPoint,
  bodies: InstancedMesh | null,
  heads: InstancedMesh | null,
  tails: InstancedMesh | null,
) {
  if (!bodies || !heads || !tails) return;
  const visible = groundVisible();
  bodies.visible = heads.visible = tails.visible = visible;
  if (!visible) return;
  // Reduced motion: the cars stay parked where they are.
  const t = matches(REDUCED_MOTION_QUERY) ? 0 : time;
  cars.forEach((car, i) => {
    const loop = loops[car.lane];
    const d = car.start * loop.perimeter + car.speed * t;
    // Lane 1 runs the other way round.
    loop.at(car.lane === 0 ? d : loop.perimeter - d, p);
    tmp.position.set(p.x, ROAD_Y, p.z);
    tmp.rotation.set(0, car.lane === 0 ? p.yaw : p.yaw + Math.PI, 0);
    tmp.updateMatrix();
    bodies.setMatrixAt(i, tmp.matrix);
    heads.setMatrixAt(i, tmp.matrix);
    tails.setMatrixAt(i, tmp.matrix);
  });
  bodies.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  tails.instanceMatrix.needsUpdate = true;
  const night = scene3d.light.night;
  setEmissive(heads, 0.3 + 4.5 * night);
  setEmissive(tails, 0.4 + 3 * night);
}

/* ------------------------------------------------------------------ */
/* Ambulance                                                          */
/* ------------------------------------------------------------------ */

const AMBULANCE_SPEED = 13;
/** Seconds parked at the entrance with the lights going. */
const AMBULANCE_STOP = 6;
const FORECOURT_Z = PD / 2 + 11;
const AMBULANCE_ROUTE = new CatmullRomCurve3(
  [
    [34, RING.hd + LANE],
    [36, RING.hd - 12],
    [34, FORECOURT_Z + 3],
    // Drop-off, under the emergency canopy (HospitalBuilding.tsx, ER_X).
    [27, FORECOURT_Z],
    [-10, FORECOURT_Z],
    [-30, FORECOURT_Z + 4],
    [-36, RING.hd - 10],
    [-48, RING.hd + LANE],
    [-RING.hw - LANE, RING.hd - 20],
    [-RING.hw - LANE, -RING.hd + 20],
    [-RING.hw + 20, -RING.hd - LANE],
    [RING.hw - 20, -RING.hd - LANE],
    [RING.hw + LANE, -RING.hd + 20],
    [RING.hw + LANE, RING.hd - 20],
    [RING.hw - 20, RING.hd + LANE],
  ].map(([x, z]) => new Vector3(x, ROAD_Y + 0.05, z)),
  true,
  "centripetal",
);
const ROUTE_LENGTH = AMBULANCE_ROUTE.getLength();
/** Where on the route (0..1 by length) the drop-off is. */
const STOP_U = (() => {
  const target = new Vector3(30, 0, FORECOURT_Z);
  let best = 0;
  let bestD = Infinity;
  const v = new Vector3();
  for (let i = 0; i <= 400; i++) {
    const u = i / 400;
    AMBULANCE_ROUTE.getPointAt(u, v);
    const d = (v.x - target.x) ** 2 + (v.z - target.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
})();
const DRIVE_SECONDS = ROUTE_LENGTH / AMBULANCE_SPEED;
const AMBULANCE_CYCLE = DRIVE_SECONDS + AMBULANCE_STOP;
/** Easing into and out of the stop, in route fraction. */
const BRAKE = 18 / ROUTE_LENGTH;

/** Seconds before the drop-off the ambulance is put when the tour cues it (it brakes in on camera). */
const CUE_LEAD = 4.5;
/** Shifts the ambulance's clock (the tour's cue moves it along its route). */
let ambulanceShift = 0;

/** Route position at a time in the cycle: drive, ease into the drop-off, wait, pull away. */
function ambulanceU(time: number): number {
  const t = ((time % AMBULANCE_CYCLE) + AMBULANCE_CYCLE) % AMBULANCE_CYCLE;
  const stopAt = STOP_U * DRIVE_SECONDS;
  const brakeT = (BRAKE * ROUTE_LENGTH * 2) / AMBULANCE_SPEED;
  if (t < stopAt - brakeT) return (t / DRIVE_SECONDS) % 1;
  if (t < stopAt) {
    // Decelerate over the last stretch (distance covered at half speed on average).
    const k = (t - (stopAt - brakeT)) / brakeT;
    return STOP_U - BRAKE + BRAKE * (1 - (1 - k) ** 2);
  }
  if (t < stopAt + AMBULANCE_STOP) return STOP_U;
  const after = t - AMBULANCE_STOP;
  if (after < stopAt + brakeT) {
    const k = (after - stopAt) / brakeT;
    return STOP_U + BRAKE * k * k;
  }
  return (STOP_U + BRAKE + (after - stopAt - brakeT) / DRIVE_SECONDS) % 1;
}

type AmbulanceMaterials = ReturnType<typeof makeAmbulanceMaterials>;
function makeAmbulanceMaterials() {
  return {
    body: new MeshStandardMaterial({ color: "#f4f6f6", roughness: 0.4, metalness: 0.2 }),
    stripe: new MeshStandardMaterial({ color: "#d91c1c", roughness: 0.5 }),
    glass: new MeshStandardMaterial({ color: "#0d1820", roughness: 0.1, metalness: 0.6 }),
    red: new MeshStandardMaterial({ color: "#400000", emissive: "#ff1f1f", emissiveIntensity: 0 }),
    blue: new MeshStandardMaterial({ color: "#000a40", emissive: "#2f6bff", emissiveIntensity: 0 }),
  };
}

function useAmbulanceMaterials() {
  const mats = useMemo(() => makeAmbulanceMaterials(), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return mats;
}

function Ambulance() {
  const ref = useRef<Group>(null);
  const red = useRef<Mesh>(null);
  const blue = useRef<Mesh>(null);
  const mats = useAmbulanceMaterials();
  const pos = useMemo(() => new Vector3(), []);
  const tangent = useMemo(() => new Vector3(), []);
  useFrame(({ clock }) => driveAmbulance(clock.elapsedTime, ref.current, red.current, blue.current, pos, tangent));
  return (
    <group ref={ref}>
      <AmbulanceBody mats={mats} redRef={red} blueRef={blue} />
    </group>
  );
}

/** Two ambulances on standby in the bays beside the emergency canopy. */
const STANDBY: readonly [number, number][] = [
  [43.2, PD / 2 + 7],
  [46.6, PD / 2 + 7],
];

function ParkedAmbulances() {
  const ref = useRef<Group>(null);
  const mats = useAmbulanceMaterials();
  useFrame(() => {
    if (ref.current) ref.current.visible = groundVisible();
  });
  return (
    <group ref={ref} name="standby-ambulances">
      {STANDBY.map(([x, z]) => (
        <group key={x} position={[x, ROAD_Y + 0.05, z]}>
          <AmbulanceBody mats={mats} />
        </group>
      ))}
    </group>
  );
}

function AmbulanceBody({
  mats,
  redRef,
  blueRef,
}: {
  mats: AmbulanceMaterials;
  redRef?: Ref<Mesh>;
  blueRef?: Ref<Mesh>;
}) {
  return (
    <>
      <mesh material={mats.body} position={[0, 1.55, -0.5]} castShadow>
        <boxGeometry args={[2.3, 2.5, 4.6]} />
      </mesh>
      <mesh material={mats.body} position={[0, 1.05, 2.25]} castShadow>
        <boxGeometry args={[2.2, 1.5, 1.6]} />
      </mesh>
      <mesh material={mats.glass} position={[0, 1.55, 2.62]}>
        <boxGeometry args={[2.0, 0.7, 0.9]} />
      </mesh>
      <mesh material={mats.stripe} position={[0, 1.15, -0.5]}>
        <boxGeometry args={[2.34, 0.32, 4.64]} />
      </mesh>
      <mesh ref={redRef} material={mats.red} position={[-0.55, 2.9, 1.2]}>
        <boxGeometry args={[0.9, 0.22, 0.4]} />
      </mesh>
      <mesh ref={blueRef} material={mats.blue} position={[0.55, 2.9, 1.2]}>
        <boxGeometry args={[0.9, 0.22, 0.4]} />
      </mesh>
    </>
  );
}

function driveAmbulance(
  time: number,
  g: Group | null,
  red: Mesh | null,
  blue: Mesh | null,
  pos: Vector3,
  tangent: Vector3,
) {
  if (!g) return;
  g.visible = groundVisible();
  if (!g.visible) return;
  const still = matches(REDUCED_MOTION_QUERY);
  if (hospitalFrame.ambulanceCue) {
    hospitalFrame.ambulanceCue = false;
    // Put the clock a few seconds before the drop-off, unless it is already there or nearly.
    const stopAt = STOP_U * DRIVE_SECONDS;
    const now = (((time + ambulanceShift) % AMBULANCE_CYCLE) + AMBULANCE_CYCLE) % AMBULANCE_CYCLE;
    if (now < stopAt - CUE_LEAD || now > stopAt + AMBULANCE_STOP * 0.5) {
      ambulanceShift = stopAt - CUE_LEAD - time;
    }
  }
  const u = still ? STOP_U : ambulanceU(time + ambulanceShift);
  AMBULANCE_ROUTE.getPointAt(u, pos);
  AMBULANCE_ROUTE.getTangentAt(u, tangent);
  g.position.copy(pos);
  g.rotation.y = Math.atan2(tangent.x, tangent.z);
  // Alternating double flash, red then blue.
  const phase = (((time * 2.6) % 1) + 1) % 1;
  const flash = (a: number) => (phase > a && phase < a + 0.12) || (phase > a + 0.2 && phase < a + 0.32) ? 1 : 0;
  const boost = 1.5 + 5 * scene3d.light.night;
  setEmissive(red, still ? boost * 0.6 : flash(0) * boost);
  setEmissive(blue, still ? boost * 0.6 : flash(0.5) * boost);
}

/* ------------------------------------------------------------------ */
/* Helicopter                                                         */
/* ------------------------------------------------------------------ */

const HELI_CYCLE = 48;
/** Phases of the loop, seconds: approach, descend, parked, lift off, depart. */
const HELI = { approach: 13, descend: 6, parked: 11, lift: 5, depart: 13 };
const HOVER = 22;
/** Seconds of final approach left when the tour cues a landing. */
const HELI_CUE_LEAD = 4;
let heliShift = 0;

const bezier = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number, out: Vector3) => {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u * u)
    .addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t)
    .addScaledVector(d, t * t * t);
};
const easeInOut = (t: number) => t * t * (3 - 2 * t);

const helipadAt = (out: Vector3) => out.set(HELIPAD.x, towerRoofY(ROOF_Y) + HELIPAD.y + 0.15, HELIPAD.z);

interface HeliState {
  pos: Vector3;
  prev: Vector3;
  a: Vector3;
  b: Vector3;
  c: Vector3;
  d: Vector3;
  pad: Vector3;
  yaw: number;
  pitch: number;
  rotor: number;
  spin: number;
}

/** Where the helicopter is at a time in its loop, and how fast its rotor turns (0..1). */
function heliPose(time: number, s: HeliState): number {
  const t = ((time % HELI_CYCLE) + HELI_CYCLE) % HELI_CYCLE;
  const pad = helipadAt(s.pad);
  const hover = s.d.set(pad.x, pad.y + HOVER, pad.z);
  let rotor = 1;
  const t1 = HELI.approach;
  const t2 = t1 + HELI.descend;
  const t3 = t2 + HELI.parked;
  const t4 = t3 + HELI.lift;
  if (t < t1) {
    s.a.set(-340, 200, 260);
    s.b.set(-150, 130, 150);
    s.c.set(pad.x - 10, pad.y + 60, pad.z + 70);
    bezier(s.a, s.b, s.c, hover, easeInOut(t / t1), s.pos);
  } else if (t < t2) {
    const k = (t - t1) / HELI.descend;
    s.pos.copy(hover).lerp(pad, 1 - (1 - k) ** 2);
  } else if (t < t3) {
    s.pos.copy(pad);
    rotor = 0.35;
  } else if (t < t4) {
    const k = (t - t3) / HELI.lift;
    s.pos.copy(pad).lerp(hover, k * k);
  } else {
    const k = (t - t4) / HELI.depart;
    s.a.set(pad.x + 50, pad.y + 45, pad.z - 90);
    s.b.set(200, 180, -230);
    s.c.set(420, 240, -360);
    bezier(hover, s.a, s.b, s.c, easeInOut(k), s.pos);
  }
  return rotor;
}

function Helicopter() {
  const ref = useRef<Group>(null);
  const body = useRef<Group>(null);
  const rotor = useRef<Group>(null);
  const tailRotor = useRef<Mesh>(null);
  const beacon = useRef<Mesh>(null);
  const mats = useMemo(
    () => ({
      shell: new MeshStandardMaterial({ color: "#f2f4f5", roughness: 0.35, metalness: 0.3 }),
      red: new MeshStandardMaterial({ color: "#c81e1e", roughness: 0.45 }),
      glass: new MeshStandardMaterial({ color: "#0b141b", roughness: 0.05, metalness: 0.7 }),
      dark: new MeshStandardMaterial({ color: "#2b3033", roughness: 0.6, metalness: 0.5 }),
      beacon: new MeshStandardMaterial({ color: "#400000", emissive: "#ff2020", emissiveIntensity: 0 }),
    }),
    [],
  );
  const geos = useMemo(() => ({ blade: new BoxGeometry(11, 0.06, 0.32), hub: new CylinderGeometry(0.25, 0.25, 0.5, 8) }), []);
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
    },
    [mats, geos],
  );
  const state = useMemo<HeliState>(
    () => ({
      pos: new Vector3(),
      prev: new Vector3(),
      a: new Vector3(),
      b: new Vector3(),
      c: new Vector3(),
      d: new Vector3(),
      pad: new Vector3(),
      yaw: 0,
      pitch: 0,
      rotor: 1,
      spin: 0,
    }),
    [],
  );
  useFrame(({ clock }, rawDelta) =>
    flyHelicopter(clock.elapsedTime, Math.min(rawDelta, 0.1), state, {
      root: ref.current,
      body: body.current,
      rotor: rotor.current,
      tailRotor: tailRotor.current,
      beacon: beacon.current,
    }),
  );

  return (
    <group ref={ref}>
      <group ref={body}>
        {/* Cabin and nose */}
        <mesh material={mats.shell} position={[0, 1.6, 0.6]} scale={[1.25, 1.15, 2.1]} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
        <mesh material={mats.glass} position={[0, 1.85, 1.9]} scale={[0.95, 0.7, 0.9]}>
          <sphereGeometry args={[1, 14, 10]} />
        </mesh>
        <mesh material={mats.red} position={[0, 1.25, 0.6]} scale={[1.27, 0.25, 2.0]}>
          <sphereGeometry args={[1, 16, 8]} />
        </mesh>
        {/* Tail boom and fin */}
        <mesh material={mats.shell} position={[0, 2.0, -3.6]} castShadow>
          <boxGeometry args={[0.45, 0.5, 5.2]} />
        </mesh>
        <mesh material={mats.red} position={[0, 2.7, -6.0]}>
          <boxGeometry args={[0.15, 1.5, 0.9]} />
        </mesh>
        <mesh ref={tailRotor} material={mats.dark} position={[0.2, 2.6, -6.0]}>
          <boxGeometry args={[0.04, 1.8, 0.16]} />
        </mesh>
        {/* Skids */}
        {[-1, 1].map((s) => (
          <mesh key={s} material={mats.dark} position={[s * 1.05, 0.12, 0.5]}>
            <boxGeometry args={[0.12, 0.12, 3.8]} />
          </mesh>
        ))}
        {[-0.6, 1.6].map((z) => (
          <mesh key={z} material={mats.dark} position={[0, 0.45, z]}>
            <boxGeometry args={[2.1, 0.08, 0.1]} />
          </mesh>
        ))}
        <mesh ref={beacon} material={mats.beacon} position={[0, 0.5, -0.4]}>
          <sphereGeometry args={[0.16, 8, 6]} />
        </mesh>
        {/* Main rotor */}
        <group position={[0, 2.95, 0.4]}>
          <mesh geometry={geos.hub} material={mats.dark} />
          <group ref={rotor} position={[0, 0.25, 0]}>
            <mesh geometry={geos.blade} material={mats.dark} />
            <mesh geometry={geos.blade} material={mats.dark} rotation-y={Math.PI / 2} />
          </group>
        </group>
      </group>
    </group>
  );
}

interface HeliParts {
  root: Group | null;
  body: Group | null;
  rotor: Group | null;
  tailRotor: Mesh | null;
  beacon: Mesh | null;
}

function flyHelicopter(time: number, dt: number, s: HeliState, parts: HeliParts) {
  const { root, body, rotor, tailRotor, beacon } = parts;
  if (!root || !body) return;
  const top = LEVELS.length - 1;
  // Only once the tower stands, and not while its roof is lifted off or ghosted.
  root.visible = scene3d.grow[top] >= 1 && scene3d.fade[top] < 0.5 && scene3d.xray < 0.5 && !skinsOff();
  if (!root.visible) return;
  const still = matches(REDUCED_MOTION_QUERY);
  s.prev.copy(s.pos);
  // Reduced motion: parked on the pad.
  if (hospitalFrame.heliCue) {
    hospitalFrame.heliCue = false;
    const now = (((time + heliShift) % HELI_CYCLE) + HELI_CYCLE) % HELI_CYCLE;
    // Unless already landing or parked: jump to the end of the approach.
    if (now < HELI.approach - HELI_CUE_LEAD || now > HELI.approach + HELI.descend + HELI.parked * 0.6) {
      heliShift = HELI.approach - HELI_CUE_LEAD - time;
    }
  }
  let rotorTarget = 0;
  if (still) helipadAt(s.pos);
  else rotorTarget = heliPose(time + heliShift, s);
  root.position.copy(s.pos);
  // Face where it is going (horizontal motion), nose down a little when fast.
  const vx = (s.pos.x - s.prev.x) / Math.max(dt, 1e-3);
  const vz = (s.pos.z - s.prev.z) / Math.max(dt, 1e-3);
  const speed = Math.hypot(vx, vz);
  // (A jump of hundreds of m/s is the loop restarting, not flight.)
  if (speed > 2 && speed < 200) {
    const turn = angleDelta(s.yaw, Math.atan2(vx, vz));
    s.yaw += MathUtils.clamp(turn, -dt * 1.6, dt * 1.6);
  }
  s.pitch = MathUtils.damp(s.pitch, speed < 200 ? MathUtils.clamp(speed / 120, 0, 0.18) : 0, 3, dt);
  body.rotation.set(s.pitch, s.yaw, 0, "YXZ");
  s.rotor = MathUtils.damp(s.rotor, rotorTarget, 1.2, dt);
  s.spin += dt * 38 * s.rotor;
  if (rotor) rotor.rotation.y = s.spin;
  if (tailRotor) tailRotor.rotation.x = s.spin * 1.7;
  const blink = (((time * 1.1) % 1) + 1) % 1 < 0.12 ? 1 : 0;
  setEmissive(beacon, blink * (2 + 5 * scene3d.light.night));
}

/* ------------------------------------------------------------------ */

export function Life({ cars }: { cars: number }) {
  return (
    <group name="life">
      <Traffic count={cars} />
      <Ambulance />
      <ParkedAmbulances />
      <Helicopter />
    </group>
  );
}
