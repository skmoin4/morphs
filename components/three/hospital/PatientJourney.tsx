"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  MathUtils,
  MeshBasicMaterial,
  ShaderMaterial,
  SpriteMaterial,
  TubeGeometry,
  Vector3,
  type Group,
  type Mesh,
  type Camera,
  type Sprite,
} from "three";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { JOURNEY_LENGTH, JOURNEY_PATH, STOP_AT, STOP_POINTS, stepAccent } from "@/lib/hospitalJourney";
import { hospitalDom, hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { radialGlowTexture } from "../scene/textures";
import { forceBlockers, isBlocked, tickBlockers } from "./overlay";
import { scene3d } from "./sceneState";

/** Patient speed along the route, m/s: eases out over the last metres of each leg. */
const SPEED = { min: 7, max: 42, ease: 1.7 };
const TUBE_RADIUS = 0.42;

/** Route colours: each leg blends from one stop's colour to the next. */
function colourRoute(geo: TubeGeometry) {
  const uv = geo.getAttribute("uv");
  const colors = new Float32Array(uv.count * 3);
  const stops = STOP_POINTS.map((p, i) => (p ? { at: STOP_AT[i], c: new Color(stepAccent(i)) } : null)).filter(
    (s): s is { at: number; c: Color } => s !== null,
  );
  const c = new Color();
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    let k = stops.findIndex((s) => s.at >= u);
    if (k === -1) k = stops.length - 1;
    if (k === 0) k = 1;
    const a = stops[k - 1];
    const b = stops[k];
    c.copy(a.c).lerp(b.c, MathUtils.clamp((u - a.at) / Math.max(1e-6, b.at - a.at), 0, 1));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new BufferAttribute(colors, 3));
}

const routeMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uDashes: { value: JOURNEY_LENGTH / 3 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vColor;
      varying float vAlong;
      void main() {
        vColor = color;
        vAlong = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDashes;
      varying vec3 vColor;
      varying float vAlong;
      void main() {
        // Pulses flowing towards the patient.
        float flow = 0.55 + 0.45 * smoothstep(0.35, 0.5, fract(vAlong * uDashes - uTime * 1.6));
        if (vAlong > uProgress) {
          // The way ahead: a faint dashed preview.
          float dash = step(0.5, fract(vAlong * uDashes * 0.5));
          gl_FragColor = vec4(vColor * 0.6, 0.16 * dash * uOpacity);
        } else {
          // Brightest at the head, HDR so the bloom picks the trail up.
          float head = smoothstep(uProgress - 0.05, uProgress, vAlong);
          gl_FragColor = vec4(vColor * (1.3 + 2.4 * head) * flow, uOpacity);
        }
        #include <colorspace_fragment>
      }`,
  });

const point = new Vector3();
/** Label boxes placed this frame (screen px), and the order labels are placed in. */
const placed: { l: number; r: number; t: number; b: number }[] = [];
const LABEL_ORDER: number[] = [];

function makeMaterials() {
  return {
    route: routeMaterial(),
    patient: new MeshBasicMaterial({
      color: new Color(3, 3, 3),
      transparent: true,
      depthTest: false,
    }),
    glow: new SpriteMaterial({
      map: radialGlowTexture("150,235,255"),
      blending: AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
    rings: STOP_POINTS.map(
      (_, i) =>
        new MeshBasicMaterial({
          color: new Color(stepAccent(i)).multiplyScalar(2.2),
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
    ),
  };
}

type JourneyMaterials = ReturnType<typeof makeMaterials>;

interface JourneyRefs {
  group: Group | null;
  patient: Mesh | null;
  glow: Sprite | null;
  rings: (Mesh | null)[];
  prevStep: { current: number | null };
  shown: { current: boolean };
  mats: JourneyMaterials;
}

/** One frame of the journey. Module-level so the memoised materials are only written here. */
function updateJourney(
  ctx: JourneyRefs,
  camera: Camera,
  size: { width: number; height: number },
  elapsed: number,
  dt: number,
) {
  const g = ctx.group;
  if (!g) return;
  const { journey } = useHospitalStore.getState();
  // A fresh journey starts the patient at the ambulance bay.
  if (journey !== null && ctx.prevStep.current === null) hospitalFrame.journeyProgress = 0;
  ctx.prevStep.current = journey;

  const fade = scene3d.ghost;
  g.visible = fade > 0.02;
  const showLabels = journey !== null && fade > 0.5;
  if (showLabels && !ctx.shown.current) forceBlockers();
  ctx.shown.current = showLabels;
  if (showLabels) tickBlockers();
  if (!g.visible) {
    for (const el of hospitalDom.journey) if (el && el.dataset.state !== "off") el.dataset.state = "off";
    return;
  }

  // Patient: towards the current step's stop, quick on the long runs, settling in.
  if (journey !== null) {
    const target = STOP_AT[journey] ?? 1;
    const p = hospitalFrame.journeyProgress;
    if (matches(REDUCED_MOTION_QUERY)) hospitalFrame.journeyProgress = target;
    else {
      const metres = (target - p) * JOURNEY_LENGTH;
      const speed = MathUtils.clamp(Math.abs(metres) * SPEED.ease, SPEED.min, SPEED.max);
      const step = Math.min(Math.abs(metres), speed * dt) * Math.sign(metres);
      hospitalFrame.journeyProgress = p + step / JOURNEY_LENGTH;
    }
  }
  const progress = hospitalFrame.journeyProgress;
  const u = ctx.mats.route.uniforms;
  u.uProgress.value = progress;
  u.uTime.value = elapsed;
  u.uOpacity.value = fade;

  JOURNEY_PATH.getPointAt(MathUtils.clamp(progress, 0, 1), point);
  const pulse = 1 + 0.18 * Math.sin(elapsed * 5);
  ctx.patient?.position.copy(point);
  ctx.patient?.scale.setScalar(pulse);
  ctx.mats.patient.opacity = fade;
  if (ctx.glow) {
    ctx.glow.position.copy(point);
    ctx.glow.scale.setScalar(6.5 * pulse);
  }
  ctx.mats.glow.opacity = fade;

  // Stop rings pop as the patient reaches them; the current one breathes.
  STOP_POINTS.forEach((_, i) => {
    const ring = ctx.rings[i];
    if (!ring) return;
    const reached = MathUtils.clamp((progress - STOP_AT[i]) * JOURNEY_LENGTH * 0.25 + 1, 0, 1);
    const current = journey === i;
    const s = reached * (current ? 1 + 0.12 * Math.sin(elapsed * 3) : 0.75);
    ring.scale.setScalar(Math.max(0.001, s));
    ring.visible = reached > 0.01;
    ctx.mats.rings[i].opacity = fade * (current ? 1 : 0.7);
  });

  // Labels on the stops reached so far. The current one is placed first; any
  // other that would cover a placed label steps up above it.
  placed.length = 0;
  LABEL_ORDER.length = 0;
  if (journey !== null && STOP_POINTS[journey]) LABEL_ORDER.push(journey);
  STOP_POINTS.forEach((_, i) => i !== journey && LABEL_ORDER.push(i));
  for (const i of LABEL_ORDER) {
    const el = hospitalDom.journey[i];
    const p = STOP_POINTS[i];
    if (!el || !p) continue;
    point.set(p[0], p[1] + 2.4, p[2]).project(camera);
    const sx = ((point.x + 1) / 2) * size.width;
    let sy = ((1 - point.y) / 2) * size.height;
    const onScreen = point.z < 1 && sx > 12 && sx < size.width - 12 && sy > 12 && sy < size.height - 12;
    const reached = progress >= STOP_AT[i] - 0.002;
    const visible = showLabels && reached && onScreen && !isBlocked(sx, sy);
    const state = visible ? (journey === i ? "now" : "on") : "off";
    if (el.dataset.state !== state) el.dataset.state = state;
    if (!visible) continue;
    const w = el.offsetWidth;
    const h = el.offsetHeight + 4;
    for (let tries = 0; tries < 4; tries++) {
      const hit = placed.find((r) => sx - w / 2 < r.r && sx + w / 2 > r.l && sy - h < r.b && sy > r.t);
      if (!hit) break;
      sy = hit.t;
    }
    placed.push({ l: sx - w / 2, r: sx + w / 2, t: sy - h, b: sy });
    el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
  }
}

/**
 * The patient journey in the scene: a glowing route through the see-through
 * building that draws itself up to the current step, the patient (a bright
 * dot) travelling along it, a ring at each stop as the patient reaches it,
 * and the stop labels (DOM, components/hospital/Journey.tsx) pinned on top.
 */
export function PatientJourney() {
  const geo = useMemo(() => {
    const g = new TubeGeometry(JOURNEY_PATH, Math.ceil(JOURNEY_LENGTH * 5), TUBE_RADIUS, 8, false);
    colourRoute(g);
    return g;
  }, []);
  const mats = useMemo(() => makeMaterials(), []);
  useEffect(
    () => () => {
      geo.dispose();
      mats.route.dispose();
      mats.patient.dispose();
      mats.glow.map?.dispose();
      mats.glow.dispose();
      mats.rings.forEach((m) => m.dispose());
    },
    [geo, mats],
  );

  const group = useRef<Group>(null);
  const patient = useRef<Mesh>(null);
  const glow = useRef<Sprite>(null);
  const rings = useRef<(Mesh | null)[]>([]);
  const prevStep = useRef<number | null>(null);
  const shown = useRef(false);

  useFrame(({ camera, size, clock }, rawDelta) =>
    updateJourney(
      {
        group: group.current,
        patient: patient.current,
        glow: glow.current,
        rings: rings.current,
        prevStep,
        shown,
        mats,
      },
      camera,
      size,
      clock.elapsedTime,
      Math.min(rawDelta, 0.1),
    ),
  );

  return (
    <group ref={group} name="patient-journey" visible={false}>
      <mesh geometry={geo} material={mats.route} renderOrder={20} />
      {STOP_POINTS.map((p, i) =>
        p ? (
          <mesh
            key={i}
            ref={(m) => {
              rings.current[i] = m;
            }}
            material={mats.rings[i]}
            position={p}
            rotation-x={-Math.PI / 2}
            renderOrder={21}
          >
            <ringGeometry args={[2.2, 2.9, 40]} />
          </mesh>
        ) : null,
      )}
      <sprite ref={glow} material={mats.glow} renderOrder={22} />
      <mesh ref={patient} material={mats.patient} renderOrder={23}>
        <sphereGeometry args={[0.95, 20, 14]} />
      </mesh>
    </group>
  );
}
