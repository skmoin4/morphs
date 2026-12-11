"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Camera,
  type Group,
  type Intersection,
  type Raycaster,
} from "three";
import { SLAB, type LevelId } from "@/lib/hospital";
import {
  BRANCH_COLOR,
  clinicalLayout,
  clinicalMarks,
  GASES,
  PRESSURE_COLOR,
  RULES,
  ZONE_COLORS,
  type ClinicalLayer,
  type ClinicalLayout,
  type Gas,
  type Room,
} from "@/lib/hospitalClinical";
import { floorContext } from "@/lib/hospitalPreview";
import { hospitalDom, hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { isScenePointerTarget } from "@/lib/pointer";
import { forceBlockers, isBlocked, tickBlockers } from "./overlay";

/** Heights above the storey's floor, m. */
const TILE_Y = SLAB + 0.07;
const LINE_Y = SLAB + 0.16;
const FLOW_Y = SLAB + 1.1;

/** HDR tints (past the bloom threshold) for the bright bits. */
const hdr = (hex: string, k: number) => new Color(hex).multiplyScalar(k);
const CLEAN_AIR = new Color(1.1, 2.1, 2.6);
const OUTLET: Record<Gas, Color> = {
  o2: new Color(2.2, 2.2, 2.2),
  ma: hdr("#9fb3c1", 1.6),
  vac: hdr("#ffd23f", 2),
  agss: hdr("#b98cff", 2),
};
const NEUTRAL = new Color("#24313a");
const WHITE = new Color("#ffffff");
const PICKED = new Color(1.2, 2.6, 3.2);
/** Pointer travel (px) above which a press is a drag, not a click. */
const CLICK_SLOP = 6;

/* ------------------------------------------------------------------ */
/* Geometry built from the layout                                     */
/* ------------------------------------------------------------------ */

/** Room outlines at floor level. */
function outlineGeometry(rooms: readonly Room[]): BufferGeometry {
  const p: number[] = [];
  const y = TILE_Y + 0.03;
  for (const r of rooms) {
    const a = [r.x0 + 0.08, r.z0 + 0.08];
    const b = [r.x1 - 0.08, r.z1 - 0.08];
    p.push(a[0], y, a[1], b[0], y, a[1], b[0], y, a[1], b[0], y, b[1]);
    p.push(b[0], y, b[1], a[0], y, b[1], a[0], y, b[1], a[0], y, a[1]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  return g;
}

/** Polylines as line segments, with the distance along each line (for the flowing dashes). */
function flowGeometry(lines: readonly [number, number][][], y: number): BufferGeometry {
  const pos: number[] = [];
  const dist: number[] = [];
  for (const line of lines) {
    let d = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      pos.push(ax, y, az, bx, y, bz);
      dist.push(d, d + len);
      d += len;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("aDist", new Float32BufferAttribute(dist, 1));
  return g;
}

function flowMaterial(color: Color): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: color } },
    vertexShader: /* glsl */ `
      attribute float aDist;
      varying float vDist;
      void main() {
        vDist = aDist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vDist;
      void main() {
        float d = fract(vDist * 0.35 - uTime * 0.9);
        float dash = smoothstep(0.0, 0.12, d) * (1.0 - smoothstep(0.32, 0.5, d));
        gl_FragColor = vec4(uColor, (0.22 + 0.78 * dash) * uOpacity);
      }`,
  });
}

interface Particle {
  a: Vector3;
  b: Vector3;
  c: Vector3;
  phase: number;
  speed: number;
  color: Color;
}

/** Air moving clean to dirty through every door between rooms at different pressures, and down over each theatre table. */
function airParticles(layout: ClinicalLayout, ceiling: number): Particle[] {
  const out: Particle[] = [];
  for (const r of layout.rooms) {
    const p = RULES[r.type].pressure;
    for (const d of r.doors) {
      if (d.to === p) continue;
      const outward = p > d.to;
      const inside = new Vector3(d.x, FLOW_Y, d.z - d.dir * 2.2);
      const beyond = new Vector3(d.x, FLOW_Y, d.z + d.dir * 2.2);
      const color = hdr(PRESSURE_COLOR[Math.max(p, d.to)], 1.8);
      for (let k = 0; k < 7; k++) {
        const lane = (k - 3) * 0.32;
        const from = (outward ? inside : beyond).clone().setX(d.x + lane);
        const to = (outward ? beyond : inside).clone().setX(d.x + lane * 1.8);
        out.push({ a: from, b: new Vector3(d.x + lane * 0.6, FLOW_Y, d.z), c: to, phase: k / 7, speed: 0.5, color });
      }
    }
    if (r.type !== "or") continue;
    // Laminar flow: down from the ceiling canopy over the table, out low to the walls.
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    for (let i = 0; i < 16; i++) {
      const gx = ((i % 4) - 1.5) * 0.8;
      const gz = (Math.floor(i / 4) - 1.5) * 0.8;
      const side = gx < 0 ? -1 : 1;
      out.push({
        a: new Vector3(cx + gx, SLAB + ceiling - 0.1, cz + gz),
        b: new Vector3(cx + gx, SLAB + 1.2, cz + gz),
        c: new Vector3(cx + side * ((r.x1 - r.x0) / 2 - 0.5), SLAB + 0.4, cz + gz * 1.4),
        phase: ((i * 7) % 16) / 16,
        speed: 0.38,
        color: CLEAN_AIR,
      });
    }
  }
  return out;
}

interface Dot {
  x: number;
  y: number;
  z: number;
  color: Color;
}

/** Outlets: a ring on each theatre's pendant, a row on every other bed head wall. */
function outletDots(layout: ClinicalLayout): Dot[] {
  const out: Dot[] = [];
  for (const r of layout.rooms) {
    const rule = RULES[r.type];
    const list: Gas[] = [];
    const bays = r.type === "pacu" ? 2 : 1;
    for (let b = 0; b < bays; b++) for (const g of GASES) for (let k = 0; k < (rule.outlets[g] ?? 0); k++) list.push(g);
    if (!list.length) continue;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    if (r.type === "or") {
      list.forEach((g, i) => {
        const a = (i / list.length) * Math.PI * 2;
        out.push({ x: cx + Math.cos(a) * 0.55, y: SLAB + 2.1, z: cz + Math.sin(a) * 0.55, color: OUTLET[g] });
      });
      continue;
    }
    // The head wall faces the door.
    const d = r.doors[0];
    const wallZ = d ? (d.dir > 0 ? r.z0 + 0.25 : r.z1 - 0.25) : r.z0 + 0.25;
    const step = 0.34;
    list.forEach((g, i) => {
      out.push({ x: cx + (i - (list.length - 1) / 2) * step, y: SLAB + 1.45, z: wallZ, color: OUTLET[g] });
    });
  }
  return out;
}

/** Gas feeds: zone valve, along the corridor, into each room of the zone. */
function gasLines(layout: ClinicalLayout): [number, number][][] {
  const lines: [number, number][][] = [];
  layout.rooms.forEach((r) => {
    if (r.zone < 0) return;
    const z = layout.zones[r.zone];
    const d = r.doors[0];
    const tx = (r.x0 + r.x1) / 2;
    lines.push([
      [z.x, z.z],
      [tx, z.z],
      [tx, d ? d.z - d.dir * 1.6 : (r.z0 + r.z1) / 2],
    ]);
  });
  return lines;
}

/** Power feeds: riser to every isolated power panel; with none, to each critical-care room. */
function powerLines(layout: ClinicalLayout): [number, number][][] {
  const ips = layout.panels.filter((p) => p.kind === "ips" && p.feed.length);
  if (ips.length) return ips.map((p) => p.feed);
  const crit = layout.panels.find((p) => p.kind === "critical");
  const corridor = layout.rooms.find((r) => r.type === "corridor");
  if (!crit || !corridor) return [];
  const cz = (corridor.z0 + corridor.z1) / 2;
  return layout.rooms
    .filter((r) => r.type !== "nurse" && RULES[r.type].branch === "critical" && r.doors.length)
    .map((r) => {
      const d = r.doors[0];
      const x = (r.x0 + r.x1) / 2;
      return [
        [crit.x, crit.z],
        [crit.x, cz],
        [x, cz],
        [x, d.z - d.dir * 1.2],
      ];
    });
}

function tileColor(layer: ClinicalLayer, r: Room, out: Color): Color {
  const rule = RULES[r.type];
  if (layer === "pressure") return out.set(PRESSURE_COLOR[rule.pressure]);
  if (layer === "gas") return r.zone >= 0 ? out.set(ZONE_COLORS[r.zone % ZONE_COLORS.length]) : out.copy(NEUTRAL);
  return out.set(BRANCH_COLOR[rule.branch]);
}

const paint = new Color();

/** Tile colours: the layer's, lifted under the pointer and on the room whose sheet is open. */
function paintTiles(
  mesh: InstancedMesh | null,
  rooms: readonly Room[],
  layer: ClinicalLayer | null,
  hover: number | null,
  picked: number | null,
) {
  if (!mesh || !layer) return;
  rooms.forEach((r, i) => {
    tileColor(layer, r, paint);
    if (i === picked) paint.lerp(WHITE, 0.45);
    else if (i === hover) paint.lerp(WHITE, 0.25);
    mesh.setColorAt(i, paint);
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** The picked room's volume: floor to ceiling, just inside its walls. */
function placeSelection(group: Group | null, room: Room | null, ceiling: number) {
  if (!group || !room) return;
  group.scale.set(Math.max(0.2, room.x1 - room.x0 - 0.16), ceiling - 0.1, Math.max(0.2, room.z1 - room.z0 - 0.16));
  group.position.set((room.x0 + room.x1) / 2, SLAB + 0.05 + (ceiling - 0.1) / 2, (room.z0 + room.z1) / 2);
}

/** Rooms take the pointer only while a layer shows them (three's raycaster ignores `visible`). */
function tileRaycast(this: InstancedMesh, raycaster: Raycaster, hits: Intersection[]) {
  if (layerShown.k > 0.5) InstancedMesh.prototype.raycast.call(this, raycaster, hits);
}

const tileHover = { index: null as number | null };

/** Edges of a unit box (the box itself is only needed to find them). */
function boxEdges(): EdgesGeometry {
  const box = new BoxGeometry(1, 1, 1);
  const edges = new EdgesGeometry(box);
  box.dispose();
  return edges;
}

/** Leaving the floor: no room stays under the pointer. */
function clearTileHover() {
  if (tileHover.index === null) return;
  tileHover.index = null;
  document.body.style.cursor = "";
}

/* ------------------------------------------------------------------ */
/* Per-frame                                                          */
/* ------------------------------------------------------------------ */

const m4 = new Matrix4();
const v3 = new Vector3();
const layerShown = { k: 0, clock: 0 };

function moveParticles(mesh: InstancedMesh, particles: readonly Particle[], t: number, k: number) {
  particles.forEach((p, i) => {
    const u = (t * p.speed + p.phase) % 1;
    if (u < 0.5) v3.lerpVectors(p.a, p.b, u * 2);
    else v3.lerpVectors(p.b, p.c, (u - 0.5) * 2);
    const s = Math.max(0.001, Math.sin(Math.PI * u) * 0.11 * k);
    mesh.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(v3));
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function fadeMaterials(
  mats: {
    tile: MeshBasicMaterial;
    edge: LineBasicMaterial;
    canopy: MeshBasicMaterial;
    pickFill: MeshBasicMaterial;
    pickEdge: LineBasicMaterial;
  },
  flows: ShaderMaterial[],
  k: number,
  t: number,
) {
  mats.tile.opacity = 0.42 * k;
  mats.edge.opacity = 0.55 * k;
  mats.canopy.opacity = 0.32 * k;
  mats.pickFill.opacity = 0.09 * k;
  // A slow breath on the picked room's outline.
  mats.pickEdge.opacity = (0.7 + 0.3 * Math.sin(t * 2.4)) * k;
  for (const f of flows) {
    f.uniforms.uOpacity.value = k;
    f.uniforms.uTime.value = t;
  }
}

const pickWorld = new Vector3();

/** Shows the picked room's volume and shares where it is (HospitalCamera frames it on phones). */
function trackPick(group: Group | null, on: boolean) {
  if (!group) return;
  group.visible = on;
  if (!on) {
    hospitalFrame.pickedAt = null;
    return;
  }
  group.getWorldPosition(pickWorld);
  const at = hospitalFrame.pickedAt ?? [0, 0, 0];
  at[0] = pickWorld.x;
  at[1] = pickWorld.y;
  at[2] = pickWorld.z;
  hospitalFrame.pickedAt = at;
}

const anchor = new Vector3();
const placed: { l: number; r: number; t: number; b: number }[] = [];

/** Labels: projected each frame, hidden under panels, stepped up off each other. */
function placeLabels(id: LevelId, layer: ClinicalLayer | null, k: number, camera: Camera, w: number, h: number) {
  tickBlockers();
  placed.length = 0;
  const list = layer ? clinicalMarks(id, layer) : [];
  hospitalDom.clinical.forEach((el, i) => {
    if (!el) return;
    const mark = list[i];
    let visible = false;
    let sx = 0;
    let sy = 0;
    if (mark && k > 0.6) {
      anchor.set(...mark.anchor).project(camera);
      sx = ((anchor.x + 1) / 2) * w;
      sy = ((1 - anchor.y) / 2) * h;
      visible = anchor.z < 1 && sx > 16 && sx < w - 16 && sy > 16 && sy < h - 16 && !isBlocked(sx, sy);
    }
    const state = visible ? "on" : "off";
    if (el.dataset.state !== state) el.dataset.state = state;
    if (!visible) return;
    const ew = el.offsetWidth;
    const eh = el.offsetHeight + 4;
    // Centred on its point: a label that would run off the screen edge waits.
    if (sx - ew / 2 < 8 || sx + ew / 2 > w - 8) {
      el.dataset.state = "off";
      return;
    }
    for (let tries = 0; tries < 4; tries++) {
      const hit = placed.find((r) => sx - ew / 2 < r.r && sx + ew / 2 > r.l && sy - eh < r.b && sy > r.t);
      if (!hit) break;
      sy = hit.t;
    }
    placed.push({ l: sx - ew / 2, r: sx + ew / 2, t: sy - eh, b: sy });
    el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
  });
}

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

/**
 * The clinical layers on an opened detailed floor (lib/hospitalClinical.ts):
 * rooms tinted by pressure, gas zone or power branch; air streaming clean to
 * dirty through the doors and down over every theatre table; zone valves and
 * outlets; branch panels with power flowing out to the theatres.
 */
export function ClinicalOverlay({ id }: { id: LevelId }) {
  const layout = useMemo(() => clinicalLayout(id), [id]);
  if (!layout) return null;
  return <Layers id={id} layout={layout} />;
}

function Layers({ id, layout }: { id: LevelId; layout: ClinicalLayout }) {
  const layer = useHospitalStore((s) => s.layer);
  const ceiling = floorContext(id)?.ceiling ?? 3;
  const mats = useMemo(
    () => ({
      tile: new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      edge: new LineBasicMaterial({ color: "#d8eef8", transparent: true, opacity: 0 }),
      bright: new MeshBasicMaterial({ toneMapped: false }),
      canopy: new MeshBasicMaterial({ color: CLEAN_AIR, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      gasFlow: flowMaterial(hdr("#b98cff", 2.2)),
      powerFlow: flowMaterial(hdr("#ffb547", 2.4)),
      pickFill: new MeshBasicMaterial({ color: PICKED, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      pickEdge: new LineBasicMaterial({ color: PICKED, transparent: true, opacity: 0, toneMapped: false }),
    }),
    [],
  );
  const geo = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      dot: new SphereGeometry(1, 8, 6),
      outline: outlineGeometry(layout.rooms),
      gas: flowGeometry(gasLines(layout), LINE_Y),
      power: flowGeometry(powerLines(layout), LINE_Y + 0.02),
      pickEdges: boxEdges(),
    }),
    [layout],
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
    },
    [mats, geo],
  );
  useEffect(() => clearTileHover, []);
  const particles = useMemo(() => airParticles(layout, ceiling), [layout, ceiling]);
  const dots = useMemo(() => outletDots(layout), [layout]);
  const ors = useMemo(() => layout.rooms.filter((r) => r.type === "or"), [layout]);

  const root = useRef<Group>(null);
  const tiles = useRef<InstancedMesh>(null);
  const air = useRef<InstancedMesh>(null);
  const canopies = useRef<InstancedMesh>(null);
  const outlets = useRef<InstancedMesh>(null);
  const valves = useRef<InstancedMesh>(null);
  const panels = useRef<InstancedMesh>(null);
  const pressureGroup = useRef<Group>(null);
  const gasGroup = useRef<Group>(null);
  const powerGroup = useRef<Group>(null);
  const pick = useRef<Group>(null);
  const room = useHospitalStore((s) => s.room);

  // Static instances, laid out once.
  useLayoutEffect(() => {
    const t = tiles.current;
    if (t) {
      layout.rooms.forEach((r, i) => {
        m4.makeScale(Math.max(0.2, r.x1 - r.x0 - 0.2), 0.04, Math.max(0.2, r.z1 - r.z0 - 0.2));
        t.setMatrixAt(i, m4.setPosition((r.x0 + r.x1) / 2, TILE_Y, (r.z0 + r.z1) / 2));
        // Colours exist from the start (one shader program), the layer sets them.
        t.setColorAt(i, NEUTRAL);
      });
      t.instanceMatrix.needsUpdate = true;
    }
    const c = canopies.current;
    if (c) {
      ors.forEach((r, i) => {
        m4.makeScale(3, 0.06, 3).setPosition((r.x0 + r.x1) / 2, SLAB + ceiling, (r.z0 + r.z1) / 2);
        c.setMatrixAt(i, m4);
      });
      c.instanceMatrix.needsUpdate = true;
    }
    const o = outlets.current;
    if (o) {
      dots.forEach((d, i) => {
        o.setMatrixAt(i, m4.makeScale(0.09, 0.09, 0.09).setPosition(d.x, d.y, d.z));
        o.setColorAt(i, d.color);
      });
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
    const v = valves.current;
    if (v) {
      layout.zones.forEach((z, i) => {
        v.setMatrixAt(i, m4.makeScale(0.9, 0.7, 0.9).setPosition(z.x, SLAB + 1.5, z.z));
        v.setColorAt(i, hdr("#b98cff", 2.4));
      });
      v.instanceMatrix.needsUpdate = true;
      if (v.instanceColor) v.instanceColor.needsUpdate = true;
    }
    const p = panels.current;
    if (p) {
      layout.panels.forEach((pn, i) => {
        const big = pn.kind !== "ips";
        p.setMatrixAt(i, m4.makeScale(big ? 1.2 : 0.7, big ? 1.8 : 1.1, big ? 1.2 : 0.7).setPosition(pn.x, SLAB + (big ? 0.9 : 1.4), pn.z));
        p.setColorAt(i, hdr(pn.kind === "lifeSafety" ? "#ff4d4d" : "#ffb547", 2.4));
      });
      p.instanceMatrix.needsUpdate = true;
      if (p.instanceColor) p.instanceColor.needsUpdate = true;
    }
    const a = air.current;
    if (a) {
      particles.forEach((pt, i) => a.setColorAt(i, pt.color));
      if (a.instanceColor) a.instanceColor.needsUpdate = true;
    }
  }, [layout, ors, dots, particles, ceiling]);

  // Tile colours follow the layer and the picked room; the picked room's volume lights up.
  useLayoutEffect(() => {
    paintTiles(tiles.current, layout.rooms, layer, tileHover.index, room);
    placeSelection(pick.current, room === null ? null : (layout.rooms[room] ?? null), ceiling);
    forceBlockers();
  }, [layer, layout, room, ceiling]);

  // A room on the plan opens its data sheet (RoomSheet.tsx); the same room again closes it.
  const hover = (index: number | null) => {
    if (tileHover.index === index) return;
    tileHover.index = index;
    const s = useHospitalStore.getState();
    paintTiles(tiles.current, layout.rooms, s.layer, index, s.room);
    document.body.style.cursor = index === null ? "" : "pointer";
  };
  const onTileMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent) || e.instanceId === undefined) return;
    e.stopPropagation();
    hover(e.instanceId);
  };
  const onTileClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent) || e.delta > CLICK_SLOP || e.instanceId === undefined) return;
    e.stopPropagation();
    const s = useHospitalStore.getState();
    s.pickRoom(s.room === e.instanceId ? null : e.instanceId);
  };

  useFrame(({ camera, size }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const instant = matches(REDUCED_MOTION_QUERY);
    const current = useHospitalStore.getState().layer;
    layerShown.k = instant ? (current ? 1 : 0) : MathUtils.damp(layerShown.k, current ? 1 : 0, 5, dt);
    if (!instant) layerShown.clock += dt;
    const k = layerShown.k;
    const g = root.current;
    if (g) g.visible = k > 0.01;
    if (pressureGroup.current) pressureGroup.current.visible = current === "pressure";
    if (gasGroup.current) gasGroup.current.visible = current === "gas";
    if (powerGroup.current) powerGroup.current.visible = current === "power";
    trackPick(pick.current, useHospitalStore.getState().room !== null);
    fadeMaterials(mats, [mats.gasFlow, mats.powerFlow], k, layerShown.clock);
    if (current === "pressure" && air.current) moveParticles(air.current, particles, layerShown.clock, k);
    placeLabels(id, current, k, camera, size.width, size.height);
  });

  return (
    <group ref={root} name="clinical-layers" visible={false}>
      <instancedMesh
        ref={tiles}
        args={[geo.box, mats.tile, layout.rooms.length]}
        renderOrder={3}
        frustumCulled={false}
        raycast={tileRaycast}
        onPointerMove={onTileMove}
        onPointerOut={() => hover(null)}
        onClick={onTileClick}
      />
      <group ref={pick} visible={false}>
        <mesh geometry={geo.box} material={mats.pickFill} renderOrder={6} />
        <lineSegments geometry={geo.pickEdges} material={mats.pickEdge} renderOrder={6} />
      </group>
      <lineSegments geometry={geo.outline} material={mats.edge} renderOrder={4} />
      <group ref={pressureGroup}>
        <instancedMesh ref={air} args={[geo.dot, mats.bright, Math.max(1, particles.length)]} frustumCulled={false} />
        <instancedMesh ref={canopies} args={[geo.box, mats.canopy, Math.max(1, ors.length)]} count={ors.length} />
      </group>
      <group ref={gasGroup}>
        <instancedMesh ref={outlets} args={[geo.box, mats.bright, Math.max(1, dots.length)]} count={dots.length} />
        <instancedMesh ref={valves} args={[geo.box, mats.bright, Math.max(1, layout.zones.length)]} count={layout.zones.length} />
        <lineSegments geometry={geo.gas} material={mats.gasFlow} renderOrder={5} />
      </group>
      <group ref={powerGroup}>
        <instancedMesh ref={panels} args={[geo.box, mats.bright, Math.max(1, layout.panels.length)]} count={layout.panels.length} />
        <lineSegments geometry={geo.power} material={mats.powerFlow} renderOrder={5} />
      </group>
    </group>
  );
}
