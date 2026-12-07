"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  Float32BufferAttribute,
  Color,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type PerspectiveCamera,
} from "three";
import { BUILDING, GLASS } from "@/lib/building";
import { CUBE_FADE, CUBE_FLIGHT, cubeLaunch } from "@/lib/intro";
import { LOGO_CELLS } from "@/lib/logo";
import { stageFrame } from "@/lib/stage";
import { seeded } from "../scene/textures";

const { width: FW, depth: FD, floorHeight: FH, floors: NF, mullionSpacing } = BUILDING;

/** Squares start this far in front of the camera (metres), where the DOM squares were. */
const START_DEPTH = 10;
/** Panels hover just outside the curtain wall so they never z-fight the glass. */
const PANEL_OUT = 0.16;
const PANEL_SCALE = new Vector3(mullionSpacing - 0.18, GLASS.height - 0.3, 0.07);

/** Matches the lit DOM squares at hand-over (after ACES tone mapping). */
const FLIGHT_COLOR = new Color("#3dbcf2").multiplyScalar(1.35);
/** HDR: crosses the bloom threshold, so landing squares flare. */
const LAND_COLOR = new Color("#6FE3FF").multiplyScalar(3);

/**
 * Unit box with baked per-face shading (vertex colours): the camera-facing +Z
 * face is full brightness, sides darker, so tumbling squares read as solid
 * tiles without any lighting cost.
 */
function shadedBox(): BoxGeometry {
  const geo = new BoxGeometry(1, 1, 1);
  const normals = geo.getAttribute("normal");
  const shade: number[] = [];
  for (let i = 0; i < normals.count; i++) {
    const nx = normals.getX(i);
    const ny = normals.getY(i);
    const nz = normals.getZ(i);
    const k = nz > 0.5 ? 1 : nz < -0.5 ? 0.8 : ny > 0.5 ? 0.72 : ny < -0.5 ? 0.42 : nx > 0 ? 0.6 : 0.5;
    shade.push(k, k, k);
  }
  geo.setAttribute("color", new Float32BufferAttribute(shade, 3));
  return geo;
}

interface Panel {
  position: Vector3;
  rotation: Quaternion;
  floor: number;
  /** Index into LOGO_CELLS this square starts from. */
  cell: number;
  launch: number;
  arc: number;
  spinAxis: Vector3;
  spin: number;
  /** First square to leave its cell: visible from the hand-over frame. */
  lead: boolean;
}

const cellCentres = LOGO_CELLS.map((c) => [c.x + c.w / 2, c.y + c.h / 2] as const);
const dist2 = (ci: number, u: number, y: number) =>
  (cellCentres[ci][0] - u) ** 2 + (cellCentres[ci][1] - y) ** 2;

/**
 * One panel per curtain-wall bay on all four faces. Front and right faces (the
 * hero view) unwrap into one strip so the logo grid maps onto the building:
 * top-left squares end up top-left of the facade.
 */
function buildPanels(): Panel[] {
  const rnd = seeded(29);
  const up = new Vector3(0, 1, 0);
  const span = FW + FD;
  const faces = [
    { bays: FW / mullionSpacing, rotY: 0, place: (s: number) => [s - FW / 2, FD / 2 + PANEL_OUT], u: (s: number) => s / span },
    { bays: FD / mullionSpacing, rotY: Math.PI / 2, place: (s: number) => [FW / 2 + PANEL_OUT, FD / 2 - s], u: (s: number) => (FW + s) / span },
    { bays: FW / mullionSpacing, rotY: Math.PI, place: (s: number) => [FW / 2 - s, -FD / 2 - PANEL_OUT], u: (s: number) => s / span },
    { bays: FD / mullionSpacing, rotY: -Math.PI / 2, place: (s: number) => [-FW / 2 - PANEL_OUT, s - FD / 2], u: (s: number) => (FW + s) / span },
  ];
  const panels: (Panel & { u: number; y: number })[] = [];
  for (let floor = 0; floor < NF; floor++) {
    for (const face of faces) {
      for (let b = 0; b < face.bays; b++) {
        const s = (b + 0.5) * mullionSpacing;
        const [x, z] = face.place(s);
        panels.push({
          position: new Vector3(x, floor * FH + GLASS.centerY, z),
          rotation: new Quaternion().setFromAxisAngle(up, face.rotY),
          floor,
          cell: 0,
          launch: cubeLaunch(floor, rnd()),
          arc: 3 + rnd() * 5,
          spinAxis: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
          spin: (rnd() - 0.5) * 3.2,
          lead: false,
          u: face.u(s),
          y: 1 - (floor + 0.5) / NF,
        });
      }
    }
  }
  // Every logo cell gets one lead square (the logo has 6 rows, the building 4
  // floors, so pick the nearest free panel per cell), then the rest follow the
  // nearest cell.
  LOGO_CELLS.forEach((_, ci) => {
    let lead: (typeof panels)[number] | undefined;
    for (const p of panels) {
      if (!p.lead && (!lead || dist2(ci, p.u, p.y) < dist2(ci, lead.u, lead.y))) lead = p;
    }
    if (lead) {
      lead.lead = true;
      lead.cell = ci;
    }
  });
  for (const p of panels) {
    if (p.lead) continue;
    let best = 0;
    for (let ci = 1; ci < LOGO_CELLS.length; ci++) if (dist2(ci, p.u, p.y) < dist2(best, p.u, p.y)) best = ci;
    p.cell = best;
  }
  return panels;
}

const PANELS = buildPanels();
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Intro squares: each starts glued to the camera exactly where its DOM square
 * was, then arcs into a curtain-wall bay, flares and sinks into the glass as
 * the floor behind it grows.
 */
export function IntroCubes() {
  const ref = useRef<InstancedMesh>(null);
  const seq = useRef(-1);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        vertexColors: true,
        fog: false,
      }),
    [],
  );
  const geometry = useMemo(() => shadedBox(), []);
  useEffect(
    () => () => {
      material.dispose();
      geometry.dispose();
    },
    [material, geometry],
  );

  // Camera-space start transforms per logo cell, refreshed at each hand-over.
  const scratch = useRef({
    starts: LOGO_CELLS.map(() => ({ position: new Vector3(), scale: new Vector3() })),
    m: new Matrix4(),
    p: new Vector3(),
    c: new Vector3(),
    s: new Vector3(),
    q: new Quaternion(),
    spin: new Quaternion(),
    color: new Color(),
  });

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    // Zero-scale and visible at mount: the stage precompile (compileAsync) sees
    // this material, so the hand-over frame never stalls on a shader compile.
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PANELS.length; i++) {
      mesh.setMatrixAt(i, zero);
      mesh.setColorAt(i, FLIGHT_COLOR);
    }
    mesh.frustumCulled = false;
  }, []);

  useFrame(({ camera, size }) => {
    const mesh = ref.current;
    const intro = stageFrame.intro;
    if (!mesh) return;
    mesh.visible = intro.active;
    if (!intro.active) return;

    const cam = camera as PerspectiveCamera;
    cam.updateMatrixWorld();
    const k = scratch.current;

    if (seq.current !== intro.seq) {
      seq.current = intro.seq;
      const worldPerPx = (2 * START_DEPTH * Math.tan(MathUtils.degToRad(cam.fov / 2))) / size.height;
      intro.cells.forEach((rect, i) => {
        const start = k.starts[i];
        if (!start) return;
        const ndcX = ((rect.x + rect.w / 2) / size.width) * 2 - 1;
        const ndcY = -((rect.y + rect.h / 2) / size.height) * 2 + 1;
        // projectionMatrixInverse includes the hero view offset, so this lands
        // exactly under the DOM square on screen.
        start.position.set(ndcX, ndcY, 0.5).applyMatrix4(cam.projectionMatrixInverse);
        start.position.multiplyScalar(START_DEPTH / -start.position.z);
        start.scale.set(rect.w * worldPerPx, rect.h * worldPerPx, Math.min(rect.w, rect.h) * worldPerPx * 0.5);
      });
    }

    const fly = intro.fly;
    for (let i = 0; i < PANELS.length; i++) {
      const panel = PANELS[i];
      const start = k.starts[panel.cell];
      const t = MathUtils.clamp((fly - panel.launch) / CUBE_FLIGHT, 0, 1);
      const e = easeInOut(t);

      // Position: camera-attached start → world bay, along an arc.
      k.p.copy(start.position).applyMatrix4(cam.matrixWorld);
      k.c.lerpVectors(k.p, panel.position, 0.5);
      k.c.y += panel.arc;
      const a = 1 - e;
      k.p.multiplyScalar(a * a).addScaledVector(k.c, 2 * a * e).addScaledVector(panel.position, e * e);

      // Rotation: screen-facing → facade, with a tumble mid-flight.
      k.q.copy(cam.quaternion).slerp(panel.rotation, e);
      k.spin.setFromAxisAngle(panel.spinAxis, Math.sin(Math.PI * e) * panel.spin);
      k.q.multiply(k.spin);

      k.s.lerpVectors(start.scale, PANEL_SCALE, e);

      // Lead squares are there from the hand-over; the rest grow out of their
      // cell as they peel away. Glow builds on approach; on landing the tile
      // flares and sinks into the curtain wall.
      const landed = fly - (panel.launch + CUBE_FLIGHT);
      if (landed >= 0) {
        const f = MathUtils.clamp(landed / CUBE_FADE, 0, 1);
        k.color.copy(LAND_COLOR).multiplyScalar(1 - 0.6 * f);
        k.s.multiplyScalar(1 - f * f);
        k.s.z *= 1 - f;
      } else {
        if (!panel.lead) k.s.multiplyScalar(MathUtils.clamp(t / 0.15, 0, 1));
        k.color.lerpColors(FLIGHT_COLOR, LAND_COLOR, MathUtils.smoothstep(t, 0.75, 1) * 0.3);
      }

      k.m.compose(k.p, k.q, k.s);
      mesh.setMatrixAt(i, k.m);
      mesh.setColorAt(i, k.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[geometry, material, PANELS.length]} />;
}
