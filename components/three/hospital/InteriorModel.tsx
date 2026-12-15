"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Plane,
  ShaderMaterial,
  Vector3,
  type BufferAttribute as Attribute,
  type Group,
  type Intersection,
  type Material,
  type Raycaster,
} from "three";
import { levelById, levelIndex, type LevelId } from "@/lib/hospital";
import { ARCH_PARTS, type ArchPart } from "@/lib/hospitalArch";
import { featuredRooms, hasInterior, interiorUrl, type ArchRoom } from "@/lib/hospitalArchData";
import { hospitalDom, hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { isScenePointerTarget } from "@/lib/pointer";
import { useArchRooms } from "@/lib/useArchRooms";
import { useEquipment } from "@/lib/useEquipment";
import { forceBlockers, isBlocked, tickBlockers } from "./overlay";
import { scene3d } from "./sceneState";
import { NO_CUT, withCap } from "./storey";
import { walk } from "./walk";
import { withPools } from "./lightPools";
import { clearGlass, withNearFade } from "./nearFade";
import { Walker } from "./Walker";
import { Equipment } from "./Equipment";

/** Pointer travel (px) above which a press is a drag, not a click. */
const CLICK_SLOP = 6;
/** The floors above clear first; then the walls rise out of the slab and the rooms furnish. */
const WALLS_DELAY = 0.35;
const WALLS_SECONDS = 1.1;
const FURNISH_SECONDS = 0.9;
/** Floor finishes, lightened towards a warm white so the plan reads (the model's greys are dark). */
const FLOOR_TINT = new Color("#ece6dc");
const FLOOR_LIGHTEN = 0.55;
const ROOM_ACCENT = new Color("#6FE3FF");
/** Hotspot height above the floor finish, m (on the cut walls' level). */
const PIN_Y = 1.1;
/** Walking: half the width of floor the mini plan shows round the visitor, m. */
const MAP_HALF = 11;

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const noRaycast = () => {};

/**
 * The opened floor's real interior (tools/ifc/arch.mjs from the architectural
 * IFC): walls, doors, glazed screens, floor finishes and the furniture, cut
 * at plan height so it reads like a drawing come to life. Its rooms light up
 * under the pointer and step the visitor inside on a click; the featured
 * ones carry numbered hotspots (RoomPins.tsx). Standing in a room, the cut
 * goes and the ceilings and light fittings come on. Floors explorer only.
 */
export function InteriorModel() {
  const id = useHospitalStore((s) => (s.mode === "floors" ? s.level : null));
  const hover = useHospitalStore((s) => (s.mode === "floors" ? s.hoverLevel : null));
  // A floor held under the pointer in the stack starts loading ahead of the click.
  useEffect(() => {
    if (!hover || hover === id || !hasInterior(hover)) return;
    const t = window.setTimeout(() => useGLTF.preload(interiorUrl(hover)), 350);
    return () => window.clearTimeout(t);
  }, [hover, id]);
  if (!id || !hasInterior(id)) return null;
  return (
    <Suspense fallback={null}>
      <LevelInterior key={id} id={id} />
    </Suspense>
  );
}

type PartMaterials = Record<ArchPart, MeshStandardMaterial>;

/** Linear colour for a door leaf the export left without one. */
const BLANK_DOOR = "vec3(0.55, 0.52, 0.47)";

/**
 * The exported door leaves come out pure black on every floor (no shading colour came through):
 * those are shown in a neutral laminate tone. Any colour the model does give a door is kept.
 */
function withDoorTone<T extends MeshStandardMaterial>(m: T): T {
  const before = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        diffuseColor *= vColor.r + vColor.g + vColor.b < 0.004 ? vec4(${BLANK_DOOR}, vColor.a) : vColor;
      #endif`,
    );
  };
  return m;
}

function makeMaterials(cut: Plane, capMix: { value: number }): PartMaterials {
  const solid = () => ({ vertexColors: true, side: DoubleSide, clippingPlanes: [cut], clipShadows: true });
  return {
    shell: withPools(withCap(new MeshStandardMaterial({ ...solid(), roughness: 0.85 }), capMix, "morph-interior")),
    door: withNearFade(
      withPools(withDoorTone(withCap(new MeshStandardMaterial({ ...solid(), roughness: 0.6, metalness: 0.05 }), capMix, "morph-interior"))),
      "door",
    ),
    glass: withNearFade(new MeshStandardMaterial({
      vertexColors: true,
      side: DoubleSide,
      clippingPlanes: [cut],
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      roughness: 0.08,
      metalness: 0.1,
      envMapIntensity: 1.2,
    }), "glass"),
    finish: withPools(new MeshStandardMaterial({ ...solid(), roughness: 0.78 })),
    furniture: withNearFade(
      withPools(withCap(new MeshStandardMaterial({ ...solid(), roughness: 0.62, metalness: 0.04 }), capMix, "morph-interior")),
      "furniture",
    ),
    // Ceilings face down, away from the sun: a little bounced light keeps them from going grey.
    ceiling: new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.92, emissive: "#5c5a54" }),
    // Light fittings glow: they are the room's light standing inside it.
    lights: new MeshStandardMaterial({ color: "#fff6e8", emissive: "#fff1dc", emissiveIntensity: 1.4, roughness: 0.4 }),
  };
}

/** Lightens a floor finish's vertex colours once (the GLTF cache keeps the geometry between visits). */
function lightenFloor(mesh: Mesh) {
  const g = mesh.geometry as BufferGeometry;
  if (g.userData.lightened) return;
  g.userData.lightened = true;
  const c = g.getAttribute("color") as Attribute | undefined;
  if (!c) return;
  const col = new Color();
  for (let i = 0; i < c.count; i++) {
    col.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(FLOOR_TINT, FLOOR_LIGHTEN);
    c.setXYZ(i, col.r, col.g, col.b);
  }
  c.needsUpdate = true;
}

/** Every room's floor as one mesh, each vertex tagged with its room (picking and highlight). */
function roomGeometry(rooms: readonly ArchRoom[], y: number): BufferGeometry {
  let n = 0;
  for (const r of rooms) n += r.tris.length / 2;
  const pos = new Float32Array(n * 3);
  const tag = new Float32Array(n);
  let v = 0;
  rooms.forEach((r, ri) => {
    for (let k = 0; k + 1 < r.tris.length; k += 2) {
      pos[v * 3] = r.tris[k];
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = r.tris[k + 1];
      tag[v] = ri;
      v++;
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("aRoom", new BufferAttribute(tag, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

function makeRoomMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uHover: { value: -1 },
      uPick: { value: -1 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: ROOM_ACCENT },
    },
    vertexShader: /* glsl */ `
      attribute float aRoom;
      varying float vRoom;
      void main() {
        vRoom = aRoom;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHover;
      uniform float uPick;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uColor;
      varying float vRoom;
      void main() {
        float hover = 1.0 - step(0.5, abs(vRoom - uHover));
        float pick = 1.0 - step(0.5, abs(vRoom - uPick));
        float a = max(hover * (0.34 + 0.08 * sin(uTime * 4.0)), pick * 0.26);
        if (a * uOpacity < 0.004) discard;
        gl_FragColor = vec4(uColor, a * uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

/** Opacity with transparency only while fading (solid, a double-sided material draws once). */
function setFade(m: Material, opacity: number) {
  m.opacity = opacity;
  m.depthWrite = opacity > 0.6;
  const transparent = opacity < 0.999;
  if (m.transparent !== transparent) {
    m.transparent = transparent;
    m.needsUpdate = true;
  }
}

/** The opened floor's rooms take the pointer: furnished view, nothing else on top, seen from above. */
function roomsLive(): boolean {
  const s = useHospitalStore.getState();
  return (
    s.mode === "floors" &&
    s.floorView === "rooms" &&
    s.space === null &&
    s.inside === null &&
    s.layer === null &&
    s.tour === null &&
    scene3d.cutOn > 0.8
  );
}

const pin = new Vector3();
const look = new Vector3();

// A floor's model starts downloading the moment it opens, outside render (a load begun in render
// would update the loader's progress mid-render, and the floor would wait a frame longer).
useHospitalStore.subscribe((s, prev) => {
  if (s.level && s.level !== prev.level && hasInterior(s.level)) useGLTF.preload(interiorUrl(s.level));
});

function LevelInterior({ id }: { id: LevelId }) {
  const level = levelById(id);
  const index = levelIndex(id);
  const gltf = useGLTF(interiorUrl(id));
  const data = useArchRooms(id);
  const rooms = data?.rooms ?? null;
  const featured = useMemo(() => (rooms ? featuredRooms(rooms) : []), [rooms]);
  const equip = useEquipment(id);
  const showEquip = useHospitalStore((s) => s.equipment);

  const cut = useMemo(() => new Plane(new Vector3(0, -1, 0), NO_CUT), []);
  const capMix = useMemo(() => ({ value: 0 }), []);
  const mats = useMemo(() => makeMaterials(cut, capMix), [cut, capMix]);
  const roomMat = useMemo(() => makeRoomMaterial(), []);
  const roomGeo = useMemo(() => (rooms ? roomGeometry(rooms, level.elevation + 0.06) : null), [rooms, level.elevation]);
  const grow = useRef<Group>(null);
  const clock = useRef({ t: 0, walls: 0, furnish: 0 });
  const pins = useRef(false);
  const parts = useRef<Partial<Record<ArchPart, Mesh[]>>>({});

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      roomMat.dispose();
    },
    [mats, roomMat],
  );
  useEffect(() => () => roomGeo?.dispose(), [roomGeo]);

  // The model's materials give way to the page's (cut, cap, fade); each mesh is filed by part.
  useLayoutEffect(() => {
    const found: Partial<Record<ArchPart, Mesh[]>> = {};
    gltf.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // The converter names each node, and its material, by part.
      const part = ARCH_PARTS.find((p) => o.name === p || o.parent?.name === p || o.name.startsWith(`${id}-${p}`));
      if (!part) return;
      if (part === "finish") lightenFloor(o);
      o.material = mats[part];
      o.castShadow = part === "shell" || part === "furniture" || part === "door";
      o.receiveShadow = part !== "lights" && part !== "glass";
      o.renderOrder = part === "glass" ? 2 : 0;
      o.raycast = noRaycast;
      (found[part] ??= []).push(o);
    });
    parts.current = found;
    scene3d.interior = index;
    scene3d.moved = true;
    return () => {
      if (scene3d.interior === index) scene3d.interior = -1;
      scene3d.roomsLive = false;
      scene3d.moved = true;
    };
  }, [gltf, mats, id, index]);

  useFrame(({ camera, size }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const instant = matches(REDUCED_MOTION_QUERY);
    const s = useHospitalStore.getState();
    const c = clock.current;
    c.t += dt;
    const walls = instant ? 1 : easeOut(MathUtils.clamp((c.t - WALLS_DELAY) / WALLS_SECONDS, 0, 1));
    const furnish = instant ? 1 : MathUtils.clamp((c.t - WALLS_DELAY - WALLS_SECONDS * 0.55) / FURNISH_SECONDS, 0, 1);
    if (walls !== c.walls || furnish !== c.furnish) scene3d.moved = true;
    c.walls = walls;
    c.furnish = furnish;

    // Walls rise out of the slab (scaled about the floor finish).
    const g = grow.current;
    if (g) g.scale.y = Math.max(0.002, walls);

    cut.constant = scene3d.cutY;
    capMix.value = scene3d.cutOn;
    const inRoom = s.space !== null;
    const furnished = s.floorView === "rooms" || inRoom || s.inside !== null;
    const p = parts.current;
    const show = (part: ArchPart, on: boolean) => p[part]?.forEach((m) => (m.visible = on));
    show("furniture", furnished && furnish > 0.001);
    // A lifted ceiling (the room card's x-ray) takes its fittings with it: the services show above.
    show("ceiling", inRoom && !s.ceilingXray);
    show("lights", inRoom && !s.ceilingXray);
    clearGlass.value = instant ? (inRoom ? 1 : 0) : MathUtils.damp(clearGlass.value, inRoom ? 1 : 0, 3, dt);
    setFade(mats.furniture, furnish);
    setFade(mats.door, Math.min(1, walls * 1.4));
    mats.lights.emissiveIntensity = 0.9 + 1.4 * scene3d.light.night;

    // Rooms: hover and pick light up their floor.
    const live = roomsLive() && walls >= 1;
    scene3d.roomsLive = live;
    roomMat.uniforms.uTime.value = instant ? 0 : c.t;
    const hover = live || inRoom ? s.spaceHover : null;
    roomMat.uniforms.uHover.value = hover ?? -1;
    roomMat.uniforms.uPick.value = s.space ?? -1;
    const op = roomMat.uniforms.uOpacity;
    op.value = instant ? (live ? 1 : 0) : MathUtils.damp(op.value, live ? 1 : 0, 6, dt);

    // Hotspots on the featured rooms, placed on screen every frame.
    const showPins = live && furnish > 0.6 && rooms !== null;
    if (showPins && !pins.current) forceBlockers();
    pins.current = showPins;
    if (showPins) tickBlockers();
    featured.forEach((ri, k) => {
      const el = hospitalDom.rooms[k];
      const r = rooms?.[ri];
      if (!el || !r) return;
      pin.set(r.x, level.elevation + PIN_Y, r.z).project(camera);
      const sx = ((pin.x + 1) / 2) * size.width;
      const sy = ((1 - pin.y) / 2) * size.height;
      const onScreen = pin.z < 1 && sx > 16 && sx < size.width - 16 && sy > 16 && sy < size.height - 16;
      const visible = showPins && onScreen && !isBlocked(sx, sy);
      const state = visible ? "on" : "off";
      if (el.dataset.state !== state) el.dataset.state = state;
      if (!visible) return;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      const side = sx > size.width * 0.62 ? "left" : "right";
      if (el.dataset.side !== side) el.dataset.side = side;
    });

    // Walking: the mini plan follows the visitor, its cone turns with the view, the path shows.
    const dial = hospitalDom.dial;
    if (inRoom) {
      const { x, z } = camera.position;
      camera.getWorldDirection(look);
      const deg = MathUtils.radToDeg(Math.atan2(look.z, look.x));
      dial.cone?.setAttribute("transform", `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${deg.toFixed(1)})`);
      dial.svg?.setAttribute("viewBox", `${(x - MAP_HALF).toFixed(2)} ${(z - MAP_HALF).toFixed(2)} ${MAP_HALF * 2} ${MAP_HALF * 2}`);
      if (dial.route && dial.routeVersion !== walk.version) {
        dial.routeVersion = walk.version;
        const p = walk.path ?? [];
        let pts = "";
        for (let k = 0; k + 1 < p.length; k += 2) pts += `${p[k].toFixed(2)},${p[k + 1].toFixed(2)} `;
        dial.route.setAttribute("points", pts);
      }
    }
  });

  // Rooms under the pointer (gated: only while they are live, so the storeys below keep theirs).
  const raycast = useMemo(
    () =>
      function gated(this: Mesh, raycaster: Raycaster, hits: Intersection[]) {
        if (scene3d.roomsLive) Mesh.prototype.raycast.call(this, raycaster, hits);
      },
    [],
  );
  const roomAt = (e: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    const tag = roomGeo?.getAttribute("aRoom");
    if (!tag || e.faceIndex == null) return null;
    return tag.getX(e.faceIndex * 3);
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent) || e.pointerType === "touch") return;
    e.stopPropagation();
    const r = roomAt(e);
    useHospitalStore.getState().setSpaceHover(r);
    document.body.style.cursor = r !== null ? "pointer" : "";
  };
  const onOut = () => {
    useHospitalStore.getState().setSpaceHover(null);
    document.body.style.cursor = "";
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent) || e.delta > CLICK_SLOP || hospitalFrame.mepDown) return;
    e.stopPropagation();
    const r = roomAt(e);
    if (r === null) return;
    const st = useHospitalStore.getState();
    st.touch();
    st.setSpaceHover(null);
    document.body.style.cursor = "";
    st.enterSpace(r);
  };

  return (
    <group>
      <group ref={grow} position={[0, level.elevation, 0]} scale-y={0.002}>
        <primitive object={gltf.scene} position={[0, -level.elevation, 0]} />
      </group>
      {roomGeo && (
        <mesh
          geometry={roomGeo}
          material={roomMat}
          renderOrder={3}
          raycast={raycast}
          onPointerMove={onMove}
          onPointerOut={onOut}
          onClick={onClick}
        />
      )}
      {equip && equip.items.length > 0 && <Equipment items={equip.items} cut={cut} clock={clock} />}
      <Walker id={id} interior={gltf.scene} parts={parts} rooms={rooms} featured={featured} equip={showEquip ? (equip?.items ?? null) : null} />
    </group>
  );
}
