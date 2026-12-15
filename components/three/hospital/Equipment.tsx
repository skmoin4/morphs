"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Group as ThreeGroup,
  type Material,
  type Plane,
} from "three";
import type { EquipItem, Kit } from "@/lib/hospitalEquipment";
import { useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { displayTexture, kitGeometry, TRACE_END } from "./equipmentKits";
import { withPools } from "./lightPools";
import { clearGlass, withNearFade } from "./nearFade";

/** Share of the furnishing time over which items start, one after another (the rest is each one's pop). */
const STAGGER = 0.6;
const POP = 0.4;
/** Items drop this far into place, m. */
const DROP = 0.35;
/** Scrolling of the monitors' traces, texture widths per second. */
const SCROLL = 0.11;

const noRaycast = () => {};
const scroll = { value: 0 };
const m4 = new Matrix4();
const q = new Quaternion();
const up = new Vector3(0, 1, 0);
const p3 = new Vector3();
const s3 = new Vector3();

const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** A small overshoot (the "pop" of a placed element). */
const easeBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/**
 * What chrome and steel reflect standing in a room: a lit white room (bright ceiling and walls, a
 * darker floor), linear radiance. The scene's own environment is the night sky round the tower,
 * which in here would turn every rail navy.
 */
const ROOM_REFLECTION = /* glsl */ `
  {
    vec3 rv = inverseTransformDirection( reflect( -geometryViewDir, geometryNormal ), viewMatrix );
    vec3 room = mix( vec3( 0.36, 0.35, 0.33 ), vec3( 1.0, 0.99, 0.96 ), smoothstep( -0.5, 0.7, rv.y ) );
    room = mix( room, vec3( 0.7, 0.69, 0.66 ), material.roughness * material.roughness );
    radiance = mix( radiance, room, uInRoom );
  }`;

/** Painted parts: colour from the kit, roughness and metalness per vertex too (aRM). */
function bodyMaterial(cut: Plane): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, clippingPlanes: [cut], clipShadows: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uInRoom = clearGlass;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aRM;\nvarying vec2 vRM;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRM = aRM;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRM;\nuniform float uInRoom;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vRM.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vRM.y;")
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>\n${ROOM_REFLECTION}`);
  };
  return withNearFade(withPools(m), "equipment");
}

/** Displays: the shared texture, the monitor traces scrolling, bright enough to bloom a little. */
function screenMaterial(cut: Plane): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ map: displayTexture(), toneMapped: false, clippingPlanes: [cut], color: new Color(1.45, 1.45, 1.45) });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uScroll = scroll;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uScroll;").replace(
      "#include <map_fragment>",
      `#ifdef USE_MAP
        vec2 suv = vMapUv;
        if (suv.x < ${TRACE_END.toFixed(3)}) suv.x = fract(suv.x / ${TRACE_END.toFixed(3)} + uScroll) * ${TRACE_END.toFixed(3)};
        diffuseColor *= texture2D(map, suv);
      #endif`,
    );
  };
  m.customProgramCacheKey = () => "equipment-screen";
  return m;
}

interface Group {
  kit: Kit;
  items: EquipItem[];
  /** Each item's start, 0..STAGGER of the furnishing. */
  starts: number[];
  meshes: InstancedMesh[];
}

/** Each item's matrix at a point of the furnishing: dropping in with a small pop, then at rest. */
function assemble(groups: readonly Group[], f: number, instant: boolean) {
  for (const g of groups) {
    g.items.forEach((it, i) => {
      const p = instant ? 1 : Math.min(1, Math.max(0, (f - g.starts[i]) / POP));
      const k = p <= 0 ? 0.0001 : Math.max(0.0001, easeBack(p));
      p3.set(it.x, it.y + (1 - easeOut(p)) * DROP * (it.k === "surgicalLight" || it.k === "pendant" ? -0.4 : 1), it.z);
      m4.compose(p3, q.setFromAxisAngle(up, it.r), s3.set(k, k, k));
      for (const m of g.meshes) m.setMatrixAt(i, m4);
    });
    for (const m of g.meshes) m.instanceMatrix.needsUpdate = true;
  }
}

interface Props {
  items: readonly EquipItem[];
  cut: Plane;
  /** The floor's clock (InteriorModel): items assemble as its furnishing (0..1) runs. */
  clock: RefObject<{ furnish: number }>;
}

/**
 * The opened floor's illustrative medical equipment (lib/hospitalEquipment.ts), one instanced mesh
 * per kit and part. Items assemble room by room as the floor furnishes: each drops in with a small
 * pop. The monitors' traces scroll.
 */
export function Equipment({ items, cut, clock }: Props) {
  const mats = useMemo(
    () => ({
      body: bodyMaterial(cut),
      glow: new MeshBasicMaterial({ vertexColors: true, toneMapped: false, clippingPlanes: [cut] }),
      screen: screenMaterial(cut),
      clear: new MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.24,
        roughness: 0.06,
        metalness: 0,
        depthWrite: false,
        side: DoubleSide,
        clippingPlanes: [cut],
      }),
    }),
    [cut],
  );
  useEffect(() => () => Object.values(mats).forEach((m: Material) => m.dispose()), [mats]);

  const groups = useMemo(() => {
    const byKit = new Map<Kit, EquipItem[]>();
    for (const it of items) byKit.set(it.k, [...(byKit.get(it.k) ?? []), it]);
    // Rooms assemble one after another (in file order, room by room), each item a beat after the last.
    const order = new Map<number, number>();
    for (const it of items) if (!order.has(it.ri)) order.set(it.ri, order.size);
    const rooms = Math.max(1, order.size);
    const out: Group[] = [];
    for (const [kit, list] of byKit) {
      const geo = kitGeometry(kit);
      const meshes: InstancedMesh[] = [];
      const parts: [BufferGeometry | null, Material, boolean][] = [
        [geo.body, mats.body, true],
        [geo.glow, mats.glow, false],
        [geo.screen, mats.screen, false],
        [geo.clear, mats.clear, false],
      ];
      for (const [g, m, shadow] of parts) {
        if (!g) continue;
        const mesh = new InstancedMesh(g, m, list.length);
        mesh.castShadow = shadow;
        mesh.receiveShadow = shadow;
        mesh.raycast = noRaycast;
        mesh.frustumCulled = false;
        if (m === mats.clear) mesh.renderOrder = 2;
        meshes.push(mesh);
      }
      const starts = list.map((it, k) => ((order.get(it.ri) ?? 0) / rooms) * STAGGER * 0.9 + (k % 3) * 0.015);
      out.push({ kit, items: list, starts, meshes });
    }
    return out;
  }, [items, mats]);
  // The frame loop works on these through refs (what a hook returned stays untouched).
  const live = useRef<Group[]>([]);
  const root = useRef<ThreeGroup>(null);
  useEffect(() => {
    live.current = groups;
    return () => groups.forEach((g) => g.meshes.forEach((m) => m.dispose()));
  }, [groups]);

  const state = useRef({ settled: -1 });

  useFrame((_, dt) => {
    const s = useHospitalStore.getState();
    // With the furniture: the rooms view, a room, a viewpoint inside.
    const on = s.equipment && (s.floorView === "rooms" || s.space !== null || s.inside !== null) && clock.current.furnish > 0.001;
    const f = on ? clock.current.furnish : 0;
    const instant = matches(REDUCED_MOTION_QUERY);
    if (on && !instant) scroll.value = (scroll.value + Math.min(dt, 0.1) * SCROLL) % 1;
    // Matrices only change while something is still assembling.
    const settled = on && (f >= 1 || instant) ? 1 : 0;
    const st = state.current;
    if (root.current) root.current.visible = on;
    if (!on || (settled && st.settled === 1)) {
      st.settled = on ? settled : -1;
      return;
    }
    st.settled = settled;
    assemble(live.current, f, instant);
  });

  return (
    <group ref={root} visible={false}>
      {groups.flatMap((g) => g.meshes.map((m, k) => <primitive key={`${g.kit}-${k}`} object={m} />))}
    </group>
  );
}
