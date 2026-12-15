"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  BackSide,
  CircleGeometry,
  MeshStandardMaterial,
  PlaneGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Quaternion,
  Raycaster,
  RingGeometry,
  Vector2,
  Vector3,
  type BufferAttribute,
  type Group,
  type Object3D,
} from "three";
import { levelById, type LevelId } from "@/lib/hospital";
import type { ArchPart } from "@/lib/hospitalArch";
import { FACADE_URL, inRoom, type ArchRoom } from "@/lib/hospitalArchData";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY, FINE_POINTER_QUERY } from "@/lib/hooks";
import { isScenePointerTarget } from "@/lib/pointer";
import { buildWalkGrid, canStand, CELL, outdoors, type WalkGrid, type WalkSource } from "@/lib/hospitalWalk";
import { footprintTris, KIT_SPEC, onItem, type EquipItem } from "@/lib/hospitalEquipment";
import { buildPools, clearPools } from "./lightPools";
import { stepTour, stepWalk, walk, walkGoal, walking, walkTo } from "./walk";

/** Pointer travel (px) and press time (ms) under which a press on the floor is a step, not a look. */
const CLICK_SLOP = 6;
const CLICK_MS = 650;
/** Furthest a click may send the visitor, m. */
const REACH = 45;
/** Leaving every room the model names counts after this long (a doorway's wall is not a room), s. */
const BETWEEN_ROOMS = 0.6;
/** The floor's grid waits until the walls have risen, ms. */
const GRID_DELAY = 2600;
const ACCENT = "#6FE3FF";
/** The slab above is about this thick: the lid sits at its underside, m. */
const SLAB = 0.35;

const noRaycast = () => {};
const site = new Matrix4();
const v = new Vector3();

/** An object's transform up to (not including) an ancestor. */
function chain(o: Object3D, stop: Object3D | null, out: Matrix4): Matrix4 {
  out.identity();
  for (let n: Object3D | null = o; n && n !== stop; n = n.parent) {
    n.updateMatrix();
    out.premultiply(n.matrix);
  }
  return out;
}

/** Every triangle of some meshes in the site frame, flat (x, y, z per corner). */
function trianglesOf(meshes: readonly { mesh: Mesh; matrix: Matrix4 }[]): Float32Array {
  let n = 0;
  for (const { mesh } of meshes) {
    const g = mesh.geometry;
    n += (g.index ? g.index.count : g.getAttribute("position").count) * 3;
  }
  const out = new Float32Array(n);
  let o = 0;
  for (const { mesh, matrix } of meshes) {
    const g = mesh.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const idx = g.index;
    const count = idx ? idx.count : pos.count;
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(matrix);
      out[o++] = v.x;
      out[o++] = v.y;
      out[o++] = v.z;
    }
  }
  return out;
}

/**
 * The floor's grid: its walls and glazing, the level's own piece of the envelope (the interior
 * model has no outside walls), and its furniture as soft ground.
 */
function floorGrid(
  id: LevelId,
  parts: Partial<Record<ArchPart, Mesh[]>>,
  interior: Object3D,
  facade: Object3D | undefined,
  equip: readonly EquipItem[] | null,
): WalkGrid {
  const of = (list: Mesh[] | undefined) => (list ?? []).map((mesh) => ({ mesh, matrix: chain(mesh, interior, new Matrix4()) }));
  const sources: WalkSource[] = [
    { tris: trianglesOf(of(parts.shell)), kind: "hard" },
    { tris: trianglesOf(of(parts.glass)), kind: "glass" },
    { tris: trianglesOf(of(parts.door)), kind: "door" },
    { tris: trianglesOf(of(parts.furniture)), kind: "soft" },
  ];
  if (facade) {
    // The envelope's level node sits in its storey; where it stood in the model is kept in baseY.
    const baseY = (facade.userData.baseY as number | undefined) ?? facade.position.y;
    site.compose(v.set(facade.position.x, baseY, facade.position.z), new Quaternion().copy(facade.quaternion), facade.scale);
    const meshes: { mesh: Mesh; matrix: Matrix4 }[] = [];
    facade.traverse((o) => {
      if (o instanceof Mesh) meshes.push({ mesh: o, matrix: chain(o, facade, new Matrix4()).premultiply(site) });
    });
    sources.push({ tris: trianglesOf(meshes), kind: "hard" });
  }
  // The illustrative equipment stands in the way too (a bed, a scanner): the walk goes round it.
  if (equip?.length) {
    const y = levelById(id).elevation + 0.6;
    const tris: number[] = [];
    for (const it of equip) footprintTris(it, y, tris);
    sources.push({ tris: new Float32Array(tris), kind: "hard" });
  }
  return buildWalkGrid(levelById(id).elevation, sources);
}

/**
 * The floor's grid, and the light pools of its fittings spread through the same walls
 * (lightPools.ts). Light goes over the illustrative equipment, which the walk goes round.
 */
function litFloorGrid(
  id: LevelId,
  parts: Partial<Record<ArchPart, Mesh[]>>,
  interior: Object3D,
  facade: Object3D | undefined,
  equip: readonly EquipItem[] | null,
  rooms: readonly ArchRoom[] | null,
): WalkGrid {
  const grid = floorGrid(id, parts, interior, facade, equip);
  const fittings = trianglesOf((parts.lights ?? []).map((mesh) => ({ mesh, matrix: chain(mesh, interior, new Matrix4()) })));
  const under = new Uint8Array(grid.nx * grid.nz);
  for (const it of equip ?? []) {
    const spec = KIT_SPEC[it.k];
    if (spec.mount !== "floor") continue;
    const r = Math.hypot(spec.w, spec.d) / 2 + CELL;
    for (let j = Math.floor((it.z - r - grid.z0) / CELL); j <= (it.z + r - grid.z0) / CELL; j++) {
      for (let i = Math.floor((it.x - r - grid.x0) / CELL); i <= (it.x + r - grid.x0) / CELL; i++) {
        if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) continue;
        if (onItem(it, grid.x0 + (i + 0.5) * CELL, grid.z0 + (j + 0.5) * CELL, CELL)) under[j * grid.nx + i] = 1;
      }
    }
  }
  buildPools(grid, fittings, rooms, levelById(id).elevation, (c) => under[c] === 1);
  return grid;
}

interface Props {
  id: LevelId;
  /** The interior model's root (gltf.scene) and its meshes by part. */
  interior: Object3D;
  parts: RefObject<Partial<Record<ArchPart, Mesh[]>>>;
  rooms: readonly ArchRoom[] | null;
  featured: readonly number[];
  /** The floor's illustrative equipment, once loaded. */
  equip: readonly EquipItem[] | null;
}

/**
 * Walking the opened floor: a click or tap on the floor walks there round the walls, W A S D or
 * the arrows walk and turn, the wheel steps forward and back; a ring on the floor shows where a
 * click would go. Plays the floor's walkthrough, and keeps the room the visitor is in up to date.
 */
export function Walker({ id, interior, parts, rooms, featured, equip }: Props) {
  const level = levelById(id);
  const facade = useGLTF(FACADE_URL);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const region = useHospitalStore((s) => s.region);
  const grid = useRef<WalkGrid | null>(null);
  const cursor = useRef<Group>(null);
  const lid = useRef<Mesh>(null);
  const cursorRing = useRef<Mesh>(null);
  const marker = useRef<Group>(null);
  const hover = useRef({ on: false, x: 0, z: 0, ok: false });
  const track = useRef({ away: 0 });
  const floor = useMemo(() => new Plane(new Vector3(0, 1, 0), -(level.elevation + 0.02)), [level.elevation]);
  const geo = useMemo(
    () => ({
      ring: new RingGeometry(0.17, 0.24, 48),
      disc: new CircleGeometry(0.24, 48),
      dot: new CircleGeometry(0.05, 24),
      lid: new PlaneGeometry(1, 1),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      ring: new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      cursor: new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      disc: new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }),
      // The slab above, seen from below where the model has no suspended ceiling (the floors above have lifted away).
      lid: new MeshStandardMaterial({ color: "#dcdad4", roughness: 0.95, side: BackSide, emissive: "#77746c" }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geo, mats],
  );

  const boxes = useMemo(() => {
    if (!rooms) return [];
    return rooms.map((r) => {
      let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let k = 0; k + 1 < r.tris.length; k += 2) {
        x0 = Math.min(x0, r.tris[k]);
        x1 = Math.max(x1, r.tris[k]);
        z0 = Math.min(z0, r.tris[k + 1]);
        z1 = Math.max(z1, r.tris[k + 1]);
      }
      return [x0, x1, z0, z1] as const;
    });
  }, [rooms]);

  // The floor's light goes with it.
  useEffect(() => () => clearPools(), []);

  // The grid is made once the floor has settled (or at once, if a walk starts first).
  useEffect(() => {
    let idle = 0;
    // New equipment (it loads after the walls) means a new grid.
    if (walk.grid && walk.grid === grid.current) walk.grid = null;
    grid.current = null;
    const make = () => {
      if (grid.current) return;
      grid.current = litFloorGrid(id, parts.current ?? {}, interior, facade.nodes[id], equip, rooms);
      if (walk.level === id) walk.grid = grid.current;
    };
    const t = window.setTimeout(() => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(make, { timeout: 2000 }) : window.setTimeout(make, 0);
    }, GRID_DELAY);
    return () => {
      window.clearTimeout(t);
      if (idle && window.cancelIdleCallback) window.cancelIdleCallback(idle);
      if (walk.grid === grid.current) walk.grid = null;
    };
  }, [id, interior, facade, parts, equip, rooms]);

  // Pointer: a ring on the floor where a click would go; a click (or tap) walks there.
  useEffect(() => {
    if (!region) return;
    const ray = new Raycaster();
    const ndc = new Vector2();
    const hit = new Vector3();
    let down: { x: number; y: number; t: number; id: number } | null = null;
    const floorAt = (cx: number, cy: number): Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(floor, hit)) return null;
      return Math.hypot(hit.x - walk.x, hit.z - walk.z) > REACH ? null : hit;
    };
    const onDown = (e: PointerEvent) => {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
    };
    const onMove = (e: PointerEvent) => {
      const h = hover.current;
      h.on = false;
      if (e.pointerType === "touch" || !walking() || e.buttons > 0 || !isScenePointerTarget(e)) return;
      const p = floorAt(e.clientX, e.clientY);
      // Not on the ground out of a window: a click there walks up to the glass, the ring would float in the air.
      if (!p || (walk.grid && outdoors(walk.grid, p.x, p.z, walk.x, walk.z))) return;
      h.on = true;
      h.x = p.x;
      h.z = p.z;
      h.ok = !!walk.grid && canStand(walk.grid, p.x, p.z);
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || d.id !== e.pointerId || !walking() || !isScenePointerTarget(e)) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP || performance.now() - d.t > CLICK_MS) return;
      const p = floorAt(e.clientX, e.clientY);
      if (!p) return;
      if (!walk.grid) {
        grid.current ??= litFloorGrid(id, parts.current ?? {}, interior, facade.nodes[id], equip, rooms);
        walk.grid = grid.current;
      }
      walkTo(p.x, p.z);
    };
    const onLeave = () => {
      hover.current.on = false;
    };
    region.addEventListener("pointerdown", onDown);
    region.addEventListener("pointermove", onMove);
    region.addEventListener("pointerup", onUp);
    region.addEventListener("pointerleave", onLeave);
    return () => {
      region.removeEventListener("pointerdown", onDown);
      region.removeEventListener("pointermove", onMove);
      region.removeEventListener("pointerup", onUp);
      region.removeEventListener("pointerleave", onLeave);
    };
  }, [region, camera, gl, floor, id, interior, facade, parts, equip, rooms]);

  // Keys walk and turn (not while typing, not with a modifier held).
  useEffect(() => {
    const WALK_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    const onKey = (e: KeyboardEvent) => {
      if (!WALK_KEYS.has(e.code)) return;
      if (e.type === "keyup") {
        walk.keys.delete(e.code);
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey || !walking()) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      if (!walk.keys.has(e.code)) {
        walk.keys.add(e.code);
        const st = useHospitalStore.getState();
        st.touch();
        st.setWalkTour(false);
      }
    };
    const clear = () => walk.keys.clear();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const instant = matches(REDUCED_MOTION_QUERY);
    const on = walking() && walk.level === id;
    if (on && !walk.grid) {
      grid.current ??= litFloorGrid(id, parts.current ?? {}, interior, facade.nodes[id], equip, rooms);
      walk.grid = grid.current;
    }
    // The lid covers the floor's grid while the visitor is on it (flying in included).
    const l = lid.current;
    const g = grid.current;
    if (l) {
      l.visible = walk.level === id && useHospitalStore.getState().space !== null && !!g;
      if (l.visible && g) {
        l.scale.set(g.nx * CELL, g.nz * CELL, 1);
        l.position.set(g.x0 + (g.nx * CELL) / 2, level.elevation + level.height - SLAB, g.z0 + (g.nz * CELL) / 2);
      }
    }
    if (on) {
      stepWalk(dt, instant);
      if (rooms) stepTour(dt, instant, rooms, featured);
    }

    // The room the visitor is in: a new one at once, none only after a moment between rooms.
    const st = useHospitalStore.getState();
    if (on && rooms) {
      const cur = st.here;
      if (cur === null || !rooms[cur] || !inRoom(rooms[cur], walk.x, walk.z)) {
        let found: number | null = null;
        for (let k = 0; k < rooms.length && found === null; k++) {
          const b = boxes[k];
          if (walk.x >= b[0] && walk.x <= b[1] && walk.z >= b[2] && walk.z <= b[3] && inRoom(rooms[k], walk.x, walk.z)) found = k;
        }
        if (found !== null) {
          track.current.away = 0;
          st.setHere(found);
        } else if (cur !== null) {
          track.current.away += dt;
          if (track.current.away > BETWEEN_ROOMS) st.setHere(null);
        }
      } else track.current.away = 0;
    }

    // The ring under the pointer, and the goal of the walk.
    const c = cursor.current;
    const h = hover.current;
    if (c) {
      const show = on && h.on && matches(FINE_POINTER_QUERY);
      c.visible = show;
      if (show) {
        c.position.set(h.x, level.elevation + 0.02, h.z);
        // Dim where nobody can stand (a wall, the furniture).
        const ring = cursorRing.current;
        if (ring) (ring.material as MeshBasicMaterial).opacity = h.ok ? 0.9 : 0.3;
      }
    }
    const m = marker.current;
    if (m) {
      const goal = on ? walkGoal() : null;
      m.visible = !!goal;
      if (goal) {
        m.position.set(goal[0], level.elevation + 0.025, goal[1]);
        m.scale.setScalar(instant ? 1 : 1 + 0.12 * Math.sin(performance.now() / 180));
      }
    }
  });

  return (
    <>
      <mesh ref={lid} geometry={geo.lid} material={mats.lid} rotation-x={-Math.PI / 2} raycast={noRaycast} visible={false} />
      <group ref={cursor} visible={false} renderOrder={5}>
        <mesh geometry={geo.disc} material={mats.disc} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={5} />
        <mesh ref={cursorRing} geometry={geo.ring} material={mats.cursor} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={5} />
      </group>
      <group ref={marker} visible={false} renderOrder={5}>
        <mesh geometry={geo.ring} material={mats.ring} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={5} />
        <mesh geometry={geo.dot} material={mats.ring} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={5} />
      </group>
    </>
  );
}
