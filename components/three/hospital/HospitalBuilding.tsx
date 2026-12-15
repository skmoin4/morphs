"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  Color,
  InstancedMesh,
  LineBasicMaterial,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Group,
  type Intersection,
  type Material,
  type Object3D,
  type Raycaster,
} from "three";
import {
  CORES,
  deptById,
  deptAccent,
  deptsOnLevel,
  GROUP_ACCENT,
  FOOTPRINT,
  LEVELS,
  LIFT,
  levelById,
  levelIndex,
  ROOF_Y,
  ROOF_SCREEN,
  PODIUM_LAST,
  PODIUM_TOP,
  HELIPAD,
  stackLift,
  type Level,
  type LevelId,
} from "@/lib/hospital";
import { hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { isScenePointerTarget } from "@/lib/pointer";
import { JOURNEY } from "@/lib/hospitalJourney";
import { MODEL_ROOF } from "@/lib/hospitalModel";
import { FACADE_URL, hasInterior, PLAN_CUT } from "@/lib/hospitalArchData";
import { INTRO_DROP, openedLevel, scene3d, seeThrough, setEmissive, skinsOff } from "./sceneState";
import { signTexture } from "./signs";
import {
  createStoreyMaterials,
  disposeStoreyMaterials,
  GLASS_DAY,
  GLASS_NIGHT,
  NO_CUT,
  OVERHANG,
  storeyGeometry,
  unitBox,
  type StoreyMaterials,
} from "./storey";

const GROUND_INDEX = levelIndex("P0");
/** Pointer travel (px) above which a press is a drag, not a click. */
const CLICK_SLOP = 6;
const DAMP = 5;
const HOVER_ACCENT = "#1BA3E0";
const BUILD_ACCENT = "#6FE3FF";
/** Storeys in flight at once during the opening build-up. */
const INTRO_SPREAD = 4;
/** Storeys' worth of clock the landing glow takes to fade. */
const AFTERGLOW = 3;
const ABOVE_GROUND = LEVELS.length - GROUND_INDEX;
/**
 * Opening build-up: the real IFC frame rises storey by storey (FRAME_SECONDS),
 * stands alone a moment (FRAME_HOLD), then the facade wraps it from the
 * bottom up (WRAP_SECONDS), each storey glowing as it closes.
 */
const FRAME_SECONDS = 3.6;
const FRAME_HOLD = 1.2;
const WRAP_SECONDS = 3.4;
/** Storeys of clock for one pass up the tower. */
const RISE = ABOVE_GROUND + INTRO_SPREAD;
const WRAP_START = FRAME_SECONDS + FRAME_HOLD;
const INTRO_SECONDS = WRAP_START + (WRAP_SECONDS * (RISE + AFTERGLOW)) / RISE;
/** Glass opacity by day (reflective) and at night (the lit rooms show through). */
const GLASS_DAY_OPACITY = 0.52;
const GLASS_NIGHT_OPACITY = 0.22;
/** The real envelope's glazing: a touch clearer, its own tint comes from the model. */
const SKIN_GLASS_DAY = 0.5;
const SKIN_GLASS_NIGHT = 0.26;
/** The plan cut slides down from above the opened storey to its cut height, per second (eased). */
const CUT_DAMP = 3.2;

/** Accent of a level's first department (the exploded stack is colour-coded by them). */
const LEVEL_ACCENT = LEVELS.map((l) => {
  const [first] = deptsOnLevel(l.id);
  return first ? GROUP_ACCENT[first.group] : null;
});

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

interface LevelParts {
  level: Level;
  group: Group | null;
  mats: StoreyMaterials;
  highlight: number;
  /** The real envelope rides in this storey (the drawn band, glass and fins step aside). */
  real: boolean;
}

/** Levels lit by the department in focus (reused every frame). */
const LIT = new Set<number>();
/** Which storeys take the pointer right now (visible, in place, not faded). */
const HIT_ACTIVE = LEVELS.map(() => false);
const accentColor = new Color();
/** Level under the pointer in the scene (the level rail sets hover too, not through here). */
let sceneHover: LevelId | null = null;
function markSceneHover(id: LevelId | null) {
  sceneHover = id;
}

/**
 * Raycast for a storey's pick volume. Three's raycaster ignores `visible`,
 * so hidden, faded or still-landing storeys opt out here.
 */
function gatedRaycast(index: number) {
  return function raycast(this: Mesh, raycaster: Raycaster, hits: Intersection[]) {
    if (HIT_ACTIVE[index]) Mesh.prototype.raycast.call(this, raycaster, hits);
  };
}

/** Opacity, and depth writes only while mostly solid (transparent sorting stays sane). */
function setOpacity(m: Material, opacity: number) {
  m.opacity = opacity;
  m.depthWrite = opacity > 0.6;
}

/**
 * Opacity with transparency only while it fades: solid, a double-sided
 * material is one ordinary opaque draw instead of two sorted ones (both
 * program variants stay cached after the first switch).
 */
function setFade(m: Material, opacity: number) {
  setOpacity(m, opacity);
  const transparent = opacity < 0.999;
  if (m.transparent !== transparent) {
    m.transparent = transparent;
    m.needsUpdate = true;
  }
}

/**
 * The opened floor's plan cut (world y, or NO_CUT): on while its interior is
 * seen from above, sliding down from over the storey when it opens.
 */
let cutRel = 0;
let cutFor = -1;
function updateCut(oi: number, instant: boolean, dt: number) {
  const s = useHospitalStore.getState();
  if (oi < 0 || s.mode !== "floors") {
    cutFor = -1;
    scene3d.cutY = NO_CUT;
    scene3d.cutOn = 0;
    return;
  }
  const level = LEVELS[oi];
  const above = level.height + 0.6;
  if (cutFor !== oi) {
    cutFor = oi;
    cutRel = above;
  }
  const want = hasInterior(level.id) && s.inside === null && s.space === null;
  const target = want ? PLAN_CUT : above;
  cutRel = instant ? target : MathUtils.damp(cutRel, target, CUT_DAMP, dt);
  if (Math.abs(cutRel - target) < 0.002) cutRel = target;
  scene3d.cutOn = MathUtils.clamp((above - cutRel) / (above - PLAN_CUT), 0, 1);
  scene3d.cutY = cutRel >= above - 0.001 ? NO_CUT : level.elevation + cutRel;
}

/**
 * One frame of the storey stack: lift and fade above the opened level,
 * x-ray, highlights, interior lights. Module-level so the memoised
 * materials are only written here, never in render.
 */
function updateStoreys(parts: readonly LevelParts[], edges: LineBasicMaterial, elapsed: number, dt: number) {
  const instant = matches(REDUCED_MOTION_QUERY);
  const state = useHospitalStore.getState();
  const opened = openedLevel();
  const oi = opened ? levelIndex(opened) : -1;
  const basementOpen = oi >= 0 && oi < GROUND_INDEX;
  const xrayTarget = state.mode === "mep" ? 1 : 0;
  scene3d.xray = instant ? xrayTarget : MathUtils.damp(scene3d.xray, xrayTarget, DAMP, dt);
  const ghostTarget = state.journey !== null ? 1 : 0;
  scene3d.ghost = instant ? ghostTarget : MathUtils.damp(scene3d.ghost, ghostTarget, DAMP * 0.7, dt);
  // Structure tab, or the overview's IFC view: the skins go, the real frame stands alone.
  const frameTarget = state.mode === "structure" || (state.ifc && state.mode === "overview") ? 1 : 0;
  scene3d.frame = instant ? frameTarget : MathUtils.damp(scene3d.frame, frameTarget, DAMP, dt);
  if (Math.abs(scene3d.frame - frameTarget) < 0.002) scene3d.frame = frameTarget;
  // Structure tab: the skins fade right out (the real frame stands alone).
  const skin = 1 - scene3d.frame;
  const x = seeThrough();
  const night = scene3d.light.night;
  LIT.clear();
  // The patient journey lights the department the patient is in.
  const journeyDept = state.journey !== null ? JOURNEY[state.journey]?.dept ?? null : null;
  const deptShown = state.hoverDept ?? state.dept ?? journeyDept;
  if (deptShown) deptById(deptShown).levels.forEach((id) => LIT.add(levelIndex(id)));
  const accent = deptShown ? deptAccent(deptShown) : null;
  const hover = state.hoverLevel ? levelIndex(state.hoverLevel) : -1;
  const pulse = 0.78 + 0.22 * Math.sin(elapsed * 3.2);
  // Floors tab with nothing opened: the stack spreads apart, colour-coded by department.
  const stacked = state.mode === "floors" && !state.level;
  // Build-up clocks, in storeys: each one takes INTRO_SPREAD of them to land.
  // The frame rises first; the facade follows once it stands, and its clock
  // runs on until the top storey's glow has faded too.
  const t = scene3d.intro * INTRO_SECONDS;
  const risen = (t / FRAME_SECONDS) * RISE;
  const wrapped = ((t - WRAP_START) / WRAP_SECONDS) * RISE;
  const glassBase = MathUtils.lerp(GLASS_DAY_OPACITY, GLASS_NIGHT_OPACITY, night);

  let moved = false;
  updateCut(oi, instant, dt);
  const skinGlassBase = MathUtils.lerp(SKIN_GLASS_DAY, SKIN_GLASS_NIGHT, night);
  // Inside the opened floor (under its services, or standing in a room): the floors above come
  // back down, so its ceiling is the real slab above.
  const inside = state.mode === "floors" && (state.inside !== null || state.space !== null);
  parts.forEach((p, i) => {
    const above = oi >= 0 && i > oi && !inside;
    const liftTarget = above ? LIFT + (i - oi - 1) * 1.4 : stacked ? stackLift(i) : 0;
    const fadeTarget = above ? 0.86 : 0;
    const prevLift = scene3d.lift[i];
    scene3d.lift[i] = instant ? liftTarget : MathUtils.damp(prevLift, liftTarget, DAMP * 0.8, dt);
    if (Math.abs(scene3d.lift[i] - liftTarget) < 0.01) scene3d.lift[i] = liftTarget;
    scene3d.fade[i] = instant ? fadeTarget : MathUtils.damp(scene3d.fade[i], fadeTarget, DAMP, dt);
    if (Math.abs(scene3d.lift[i] - prevLift) > 1e-4) moved = true;

    // Build-up: frames drop in bottom to top; then the facade closes over each,
    // glowing as it lands, and the rooms light up.
    const k = i - GROUND_INDEX;
    const landing = k < 0 ? 1 : MathUtils.clamp((risen - k) / INTRO_SPREAD, 0, 1);
    const grow = easeOutCubic(landing);
    if (grow !== scene3d.grow[i]) moved = true;
    scene3d.grow[i] = grow;
    const closing = k < 0 ? 1 : MathUtils.clamp((wrapped - k) / INTRO_SPREAD, 0, 1);
    const wrap = easeOutCubic(closing);
    if (wrap !== scene3d.wrap[i]) moved = true;
    scene3d.wrap[i] = wrap;
    const afterglow = k < 0 ? 0 : closing < 1 ? closing * closing : MathUtils.clamp(1 - (wrapped - k - INTRO_SPREAD) / AFTERGLOW, 0, 1);
    // This storey's facade: there once wrapped, gone in the structure tab and the IFC view.
    const clad = skin * wrap;

    const g = p.group;
    if (!g) return;
    const shown = (p.level.zone !== "basement" || basementOpen) && grow > 0.001;
    g.visible = shown && scene3d.fade[i] < 0.995 && clad > 0.005;
    g.position.y = p.level.elevation + scene3d.lift[i] + (1 - grow) * INTRO_DROP;
    g.scale.y = Math.max(0.001, grow);
    // A clinical layer, or the real rooms, on the opened floor: they take the clicks, not the storey.
    // Walking a floor, the storeys take none (a click walks).
    const roomsPickable = i === oi && (state.layer !== null || scene3d.roomsLive);
    HIT_ACTIVE[i] = g.visible && scene3d.fade[i] < 0.5 && grow >= 1 && clad > 0.5 && !roomsPickable && state.space === null;

    const isOpen = i === oi;
    const solid = (1 - scene3d.fade[i]) * clad;
    const { slab, roof, band, glass, fin, interior, skin: skinMat, skinGlass } = p.mats;
    // The real envelope: the drawn band, glass and fins step aside for it.
    band.visible = glass.visible = fin.visible = !p.real;
    // The opened floor's own finishes take the place of the drawn slab once its interior is in.
    slab.visible = !(isOpen && scene3d.interior === i);
    if (p.real) {
      // Opened storey: cut at plan height like a drawing, solid below the cut.
      setFade(skinMat, solid * (1 - 0.85 * x));
      skinGlass.opacity = skinGlassBase * solid * (isOpen ? 0.55 : 1) * (1 - 0.85 * x);
      p.mats.cut.constant = isOpen ? scene3d.cutY : NO_CUT;
      p.mats.capMix.value = isOpen ? scene3d.cutOn : 0;
    }
    // Opened storey: skin almost gone so the plate inside reads. X-ray: a ghost of the frame only.
    setOpacity(slab, solid * (1 - 0.75 * x));
    setOpacity(roof, isOpen ? 0 : solid * (1 - 0.75 * x));
    roof.visible = !isOpen;
    setOpacity(band, solid * (isOpen ? 0.55 : 1) * (1 - 0.8 * x));
    setOpacity(fin, solid * (isOpen ? 0.25 : 1) * (1 - 0.88 * x));
    glass.opacity = glassBase * solid * (isOpen ? 0.2 : 1) * (1 - 0.8 * x);
    glass.color.copy(GLASS_DAY).lerp(GLASS_NIGHT, night);
    // Rooms hide when the floor is open, in x-ray and in the exploded stack (the plates read there).
    interior.visible = !isOpen && !stacked && x < 0.6 && solid > 0.3;
    setOpacity(interior, solid * (1 - x));
    // Rooms light up once the storey is clad; brighter at night.
    const lights = closing >= 1 ? 1 - afterglow * 0.6 : 0;
    interior.emissiveIntensity = (0.45 + 1.15 * night) * lights;

    const ownAccent = LEVEL_ACCENT[i];
    const stackGlow = stacked && ownAccent ? (i === hover ? 1.1 : 0.42) : 0;
    const highlightTarget = LIT.has(i) ? pulse : i === hover && !isOpen ? (stacked ? 1.1 : 0.6) : stackGlow;
    p.highlight = instant ? highlightTarget : MathUtils.damp(p.highlight, highlightTarget, 8, dt);
    const hl = Math.max(p.highlight, afterglow * 1.4);
    accentColor.set(
      afterglow > p.highlight
        ? BUILD_ACCENT
        : LIT.has(i) && accent
          ? accent
          : stacked && ownAccent
            ? ownAccent
            : HOVER_ACCENT,
    );
    band.emissive.copy(accentColor);
    band.emissiveIntensity = hl * 1.6;
    glass.emissive.copy(accentColor);
    glass.emissiveIntensity = hl * 0.7;
    skinMat.emissive.copy(accentColor);
    skinMat.emissiveIntensity = hl * 0.32;
    skinGlass.emissive.copy(accentColor);
    skinGlass.emissiveIntensity = hl * 0.75;
  });
  // A storey hovered in the scene that stops taking the pointer (faded, lifted
  // away) drops its hover, even with the pointer standing still.
  if (sceneHover !== null && !HIT_ACTIVE[levelIndex(sceneHover)]) {
    if (state.hoverLevel === sceneHover) state.setHoverLevel(null);
    document.body.style.cursor = "";
    sceneHover = null;
  }
  edges.opacity = 0.55 * x * skin;
  edges.visible = x > 0.01 && skin > 0.01;
  scene3d.moved = moved;
  // The caption follows the stage (a store write only when it changes).
  const stage = scene3d.intro >= 1 ? "done" : t < WRAP_START ? "frame" : "wrap";
  if (state.intro !== stage) state.setIntro(stage);
}

/** Runs the opening build-up once the loader has lifted (at once with reduced motion). */
function advanceIntro(dt: number) {
  if (scene3d.intro >= 1) return;
  if (matches(REDUCED_MOTION_QUERY)) {
    scene3d.intro = 1;
    return;
  }
  if (!useHospitalStore.getState().sceneReady) return;
  scene3d.intro = Math.min(1, scene3d.intro + dt / INTRO_SECONDS);
}

/** Materials of each faded group, found once. */
const groupMaterials = new WeakMap<Group, Material[]>();

/** Fades every transparent material in a group (opacity, and depth writes while mostly solid). */
function fadeGroup(group: Group, solid: number) {
  let list = groupMaterials.get(group);
  if (!list) {
    const seen = new Set<Material>();
    group.traverse((o) => {
      const m = (o as Mesh).material;
      if (m && !Array.isArray(m) && m.transparent) seen.add(m);
    });
    list = [...seen];
    groupMaterials.set(group, list);
  }
  for (const m of list) setOpacity(m, solid);
  group.visible = solid > 0.01;
}

/** Invisible material of the pick volumes: never drawn, still raycast. */
const hitMaterial = new MeshBasicMaterial({ visible: false });

/**
 * The hospital as a stack of storeys (B6 to FL23), each its own group so the
 * floors above an opened level can lift away. Each storey carries its piece
 * of the real envelope (facade.glb from the architectural IFC: curtain walls,
 * fins, louvres, panels) once it loads; until then, and wherever the model
 * has none, the drawn skin of storey.ts stands in. Lit rooms glow behind the
 * glass. The real structure (StructureModel.tsx) rises first on every visit
 * and the facade wraps it; it shows again when a floor is open, in the
 * stack, in the x-ray and in the overview's IFC view. Clicking a storey
 * opens it; hovering highlights it (and its row in the level rail).
 */
export function HospitalBuilding() {
  const edgeMaterial = useMemo(
    () => new LineBasicMaterial({ color: "#6FE3FF", transparent: true, opacity: 0, depthWrite: false }),
    [],
  );
  // Mutable per storey: the group ref and the eased highlight are written in place.
  const parts = useMemo<LevelParts[]>(
    () => LEVELS.map((level, i) => ({ level, group: null, highlight: 0, real: false, mats: createStoreyMaterials(level, i) })),
    [],
  );
  useEffect(
    () => () => {
      parts.forEach((p) => disposeStoreyMaterials(p.mats));
      edgeMaterial.dispose();
      HIT_ACTIVE.fill(false);
      // Coming back to the page builds the tower again.
      scene3d.intro = 0;
      scene3d.grow.fill(0);
      scene3d.wrap.fill(0);
    },
    [parts, edgeMaterial],
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    advanceIntro(dt);
    updateStoreys(parts, edgeMaterial, clock.elapsedTime, dt);
  });

  return (
    <group name="hospital">
      {parts.map((p, i) => (
        <Storey
          key={p.level.id}
          index={i}
          level={p.level}
          mats={p.mats}
          edges={edgeMaterial}
          groupRef={(g) => {
            p.group = g;
          }}
        />
      ))}
      {/* The real envelope loads on its own: the drawn skin stands in until it has. */}
      <Suspense fallback={null}>
        <Facade parts={parts} />
      </Suspense>
      <PodiumRoof />
      <TowerRoof />
      <Entrance />
    </group>
  );
}

const noRaycast = () => {};

/** Revit's glass colours are flat primaries: toned towards a clear, slightly blue glass. */
const GLASS_TONE = new Color("#9db8c8");
const GLASS_TONE_MIX = 0.7;
const toneColor = new Color();

/** Tones a glass mesh's vertex colours once (the GLTF cache keeps the geometry between visits). */
function toneGlass(mesh: Mesh) {
  const g = mesh.geometry;
  if (g.userData.toned) return;
  g.userData.toned = true;
  const c = g.getAttribute("color");
  if (!c) return;
  for (let i = 0; i < c.count; i++) {
    toneColor.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(GLASS_TONE, GLASS_TONE_MIX);
    c.setXYZ(i, toneColor.r, toneColor.g, toneColor.b);
  }
  c.needsUpdate = true;
}

/**
 * Moves each level's envelope node into its storey's group (so it lifts,
 * fades, glows and builds with it) and gives it that storey's own skin
 * materials; the roof's piece rides on the top storey. Returns the undo.
 * Module-level: the storey parts are only written here and in updateStoreys.
 */
function attachFacade(nodes: readonly Object3D[], parts: readonly LevelParts[], home: Object3D): () => void {
  const top = parts.length - 1;
  const placed: Object3D[] = [];
  for (const node of nodes) {
    const i = node.name === "roof" ? top : levelIndex(node.name);
    const p = parts[i];
    if (!p?.group) continue;
    // The converter bakes each level's elevation into its node; the storey group carries it here.
    node.userData.baseY ??= node.position.y;
    node.position.y = (node.userData.baseY as number) - p.level.elevation;
    node.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.userData.glass ??= (o.material as Material).name === "glass";
      const isGlass = o.userData.glass as boolean;
      if (isGlass) toneGlass(o);
      o.material = isGlass ? p.mats.skinGlass : p.mats.skin;
      o.castShadow = !isGlass;
      o.receiveShadow = !isGlass;
      o.renderOrder = isGlass ? 2 : 0;
      o.raycast = noRaycast;
    });
    p.group.add(node);
    placed.push(node);
    p.real = true;
  }
  scene3d.moved = true;
  return () => {
    for (const node of placed) {
      node.position.y = node.userData.baseY as number;
      home.add(node);
    }
    parts.forEach((p) => (p.real = false));
    scene3d.moved = true;
  };
}

/** The real envelope (tools/ifc/arch.mjs), one node per level, worn by the storeys once it loads. */
function Facade({ parts }: { parts: readonly LevelParts[] }) {
  const gltf = useGLTF(FACADE_URL);
  // The level nodes, read once: they move into the storeys and back to the model on cleanup.
  const nodes = useMemo(() => [...gltf.scene.children], [gltf]);
  useLayoutEffect(() => attachFacade(nodes, parts, gltf.scene), [gltf, nodes, parts]);
  return null;
}

useGLTF.preload(FACADE_URL);

interface StoreyProps {
  index: number;
  level: Level;
  mats: StoreyMaterials;
  edges: LineBasicMaterial;
  groupRef: (g: Group | null) => void;
}

function Storey({ index, level, mats, edges, groupRef }: StoreyProps) {
  const fp = level.fp;
  const geo = storeyGeometry(level);
  const raycast = useMemo(() => gatedRaycast(index), [index]);
  const fins = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = fins.current;
    if (!m) return;
    geo.fins.forEach((matrix, k) => m.setMatrixAt(k, matrix));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [geo]);

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent)) return;
    e.stopPropagation();
    const { mode, setHoverLevel } = useHospitalStore.getState();
    if (mode === "mep") return;
    setHoverLevel(level.id);
    markSceneHover(level.id);
    document.body.style.cursor = "pointer";
  };
  const onOut = () => {
    const { hoverLevel, setHoverLevel } = useHospitalStore.getState();
    if (hoverLevel === level.id) setHoverLevel(null);
    markSceneHover(null);
    document.body.style.cursor = "";
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isScenePointerTarget(e.nativeEvent) || e.delta > CLICK_SLOP) return;
    e.stopPropagation();
    const { mode, openLevel, touch, inside } = useHospitalStore.getState();
    // The press landed on a duct or pipe (its card opens), or the visitor is inside a floor.
    if (mode === "mep" || hospitalFrame.mepDown || inside !== null) return;
    touch();
    openLevel(level.id);
  };

  return (
    <group ref={groupRef} position={[0, level.elevation, 0]} name={level.id}>
      {/* Storey geometry is centred on its plate; cores are placed absolutely. */}
      <group position={[fp.x, 0, fp.z]}>
        <mesh geometry={geo.slab} material={mats.slab} castShadow receiveShadow />
        {geo.roof && <mesh geometry={geo.roof} material={mats.roof} castShadow receiveShadow />}
        <mesh geometry={geo.band} material={mats.band} castShadow receiveShadow />
        {geo.interior && <mesh geometry={geo.interior} material={mats.interior} receiveShadow />}
        {geo.glass && <mesh geometry={geo.glass} material={mats.glass} renderOrder={2} />}
        {geo.fins.length > 0 && (
          <instancedMesh ref={fins} args={[unitBox, mats.fin, geo.fins.length]} castShadow receiveShadow />
        )}
        <lineSegments geometry={geo.edges} material={edges} />
        <mesh
          geometry={geo.hit}
          material={hitMaterial}
          raycast={raycast}
          onPointerOver={onOver}
          onPointerOut={onOut}
          onClick={onClick}
        />
      </group>
    </group>
  );
}
/** Lift overrun above the roof deck, m. */
const MODEL_OVERRUN = MODEL_ROOF.overrun;

/** Rooftop sign size, m (the texture's aspect, 1280 × 224). */
const SIGN_W = 22;
/** Signs sit off-centre (south one east, towards the usual view; north one west), clear of the helipad. */
const SIGN_X = 17;
const SIGN_H = (SIGN_W * 224) / 1280;

/** A sign that reads by day (its colours) and glows at night (the same image, emissive). */
function litSignMaterial(kind: Parameters<typeof signTexture>[0]) {
  const tex = signTexture(kind);
  return new MeshStandardMaterial({
    color: "#ffffff",
    map: tex,
    emissive: "#ffffff",
    emissiveMap: tex,
    emissiveIntensity: 0.3,
    roughness: 0.45,
    transparent: true,
  });
}

/** Sign brightness for the time of day. */
const signGlow = () => 0.3 + 1.5 * scene3d.light.night;

/**
 * Podium terrace: the last podium storey's roof in front of the tower
 * (its deck is that storey's own roof cap), planted beds and plant. Rides
 * on that storey and hides when it is the one opened.
 */
function PodiumRoof() {
  const ref = useRef<Group>(null);
  const last = levelIndex(PODIUM_LAST);
  const mats = useMemo(
    () => ({
      green: new MeshStandardMaterial({ color: "#5b7a52", roughness: 0.95, transparent: true }),
      plant: new MeshStandardMaterial({ color: "#7d8689", roughness: 0.6, metalness: 0.3, transparent: true }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const grow = scene3d.grow[last];
    g.position.y = PODIUM_TOP + scene3d.lift[last] + (1 - grow) * INTRO_DROP;
    g.scale.y = Math.max(0.001, grow);
    const own = openedLevel() === PODIUM_LAST ? 0 : 1;
    fadeGroup(g, own * (1 - scene3d.fade[last]) * (1 - 0.8 * seeThrough()) * (1 - scene3d.frame) * scene3d.wrap[last]);
  });
  // The open strip between the tower's front face and the podium's.
  const podium = levelById(PODIUM_LAST).fp;
  const tower = FOOTPRINT.tower;
  const z0 = tower.z + tower.depth / 2 + OVERHANG;
  const z1 = podium.z + podium.depth / 2 - 1.5;
  const zc = (z0 + z1) / 2;
  const depth = z1 - z0 - 3;
  const x0 = podium.x - podium.width / 2;
  const x1 = podium.x + podium.width / 2;
  return (
    <group ref={ref} position={[0, PODIUM_TOP, 0]}>
      {[x0 + 12, x1 - 12].map((x) => (
        <mesh key={x} material={mats.green} position={[x, 0.15, zc]} receiveShadow>
          <boxGeometry args={[18, 0.3, depth]} />
        </mesh>
      ))}
      {/* Plant (AHUs, chillers) between the terraces */}
      <mesh material={mats.plant} position={[(x0 + x1) / 2, 1.4, zc]} castShadow receiveShadow>
        <boxGeometry args={[16, 2.8, depth * 0.6]} />
      </mesh>
    </group>
  );
}

/**
 * Tower roof: the plant deck inside a screen wall as tall as the model's
 * (with a glowing Morph Blue line on top and the lit HOSPITAL signs on it),
 * the lift overruns over the cores, and the raised helideck. Lifts with the
 * top storey.
 */
function TowerRoof() {
  const ref = useRef<Group>(null);
  const top = LEVELS.length - 1;
  const mats = useMemo(
    () => ({
      slab: new MeshStandardMaterial({ color: "#9aa0a0", roughness: 0.85, transparent: true }),
      screen: new MeshStandardMaterial({ color: "#d9dddd", roughness: 0.55, metalness: 0.25, transparent: true }),
      plant: new MeshStandardMaterial({ color: "#7d8689", roughness: 0.6, metalness: 0.3, transparent: true }),
      // HDR emissive (> 1): the only part that always crosses the bloom threshold.
      band: new MeshStandardMaterial({
        color: "#03283a",
        emissive: "#0f8fd6",
        emissiveIntensity: 2.2,
        roughness: 0.35,
        transparent: true,
      }),
      beacon: new MeshStandardMaterial({ color: "#3a0505", emissive: "#ff2a2a", emissiveIntensity: 0 }),
      sign: litSignMaterial("hospital"),
      signFrame: new MeshStandardMaterial({ color: "#1c252b", roughness: 0.6, metalness: 0.4, transparent: true }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const band = useRef<Mesh>(null);
  const beacon = useRef<Mesh>(null);
  const sign = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const grow = scene3d.grow[top];
    g.position.y = ROOF_Y + scene3d.lift[top] + (1 - grow) * INTRO_DROP;
    g.scale.y = Math.max(0.001, grow);
    fadeGroup(g, (1 - scene3d.fade[top]) * (1 - 0.7 * seeThrough()) * (1 - scene3d.frame) * scene3d.wrap[top]);
    // The band glows harder at night.
    setEmissive(band.current, 0.6 + 1.8 * scene3d.light.night);
    setEmissive(sign.current, signGlow());
    // 1.5 s blink, soft edges.
    const blink = MathUtils.smoothstep(Math.sin(clock.elapsedTime * 4.2), -0.2, 0.4);
    setEmissive(beacon.current, blink * (1.2 + 4 * scene3d.light.night));
  });
  const { width: W, depth: D, x, z } = FOOTPRINT.tower;
  const OW = W + OVERHANG * 2;
  const OD = D + OVERHANG * 2;
  const S = ROOF_SCREEN;
  return (
    <group ref={ref} position={[0, ROOF_Y, 0]}>
      <group position={[x, 0, z]}>
        <mesh material={mats.slab} position={[0, 0.3, 0]} castShadow receiveShadow>
          <boxGeometry args={[OW, 0.6, OD]} />
        </mesh>
        {/* Plant screen around the deck, a glowing line along its top */}
        {[
          [0, OD / 2 - 0.15, OW, 0.3],
          [0, -OD / 2 + 0.15, OW, 0.3],
          [OW / 2 - 0.15, 0, 0.3, OD - 0.6],
          [-OW / 2 + 0.15, 0, 0.3, OD - 0.6],
        ].map(([sx, sz, w, d]) => (
          <mesh key={`${sx}|${sz}`} material={mats.screen} position={[sx, 0.6 + S / 2, sz]} castShadow receiveShadow>
            <boxGeometry args={[w, S, d]} />
          </mesh>
        ))}
        {[
          [0, OD / 2 - 0.15, OW + 0.1, 0.4],
          [0, -OD / 2 + 0.15, OW + 0.1, 0.4],
          [OW / 2 - 0.15, 0, 0.4, OD],
          [-OW / 2 + 0.15, 0, 0.4, OD],
        ].map(([sx, sz, w, d], i) => (
          <mesh key={`${sx}|${sz}`} ref={i === 0 ? band : undefined} material={mats.band} position={[sx, 0.6 + S + 0.2, sz]}>
            <boxGeometry args={[w, 0.4, d]} />
          </mesh>
        ))}
        {/* Plant inside the screen */}
        {[-4, 14].map((px) => (
          <mesh key={px} material={mats.plant} position={[px, 2.4, D / 2 - 8]} castShadow>
            <boxGeometry args={[12, 3.6, 8]} />
          </mesh>
        ))}
        {/* Lit HOSPITAL signs on the screen, facing south and north (clear of the helideck). */}
        {[1, -1].map((s) => (
          <group key={s} position={[s * SIGN_X, 0.6 + S / 2, s * (OD / 2 + 0.05)]} rotation-y={s > 0 ? 0 : Math.PI}>
            <mesh material={mats.signFrame} position={[0, 0, 0.15]} castShadow>
              <boxGeometry args={[SIGN_W + 0.8, SIGN_H + 0.7, 0.3]} />
            </mesh>
            <mesh ref={s > 0 ? sign : undefined} material={mats.sign} position={[0, 0, 0.31]}>
              <planeGeometry args={[SIGN_W, SIGN_H]} />
            </mesh>
          </group>
        ))}
        {/* Aviation obstruction lights on the corners, blinking red. */}
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh
              key={`${sx}|${sz}`}
              ref={sx < 0 && sz < 0 ? beacon : undefined}
              material={mats.beacon}
              position={[sx * (OW / 2 - 0.2), 0.6 + S + 0.65, sz * (OD / 2 - 0.2)]}
            >
              <sphereGeometry args={[0.32, 10, 8]} />
            </mesh>
          )),
        )}
      </group>
      {/* Lift overruns on the cores */}
      {CORES.tower.map((c) => (
        <mesh
          key={`${c.x}|${c.z}`}
          material={mats.screen}
          position={[c.x, 0.6 + MODEL_OVERRUN / 2, c.z]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[c.w, MODEL_OVERRUN, c.d]} />
        </mesh>
      ))}
      <Helipad x={HELIPAD.x} z={HELIPAD.z} y={HELIPAD.y} />
    </group>
  );
}

/** Emergency canopy on the south face, east of the main entrance (the ambulance stops under it). */
const ER_X = 31;
const ER_W = 16;
/** Canopy depth out from the podium face, m. */
const ER_D = 12;

/**
 * Arrivals on the podium's south face: the main entrance canopy with its
 * sign, and the emergency canopy with a red EMERGENCY fascia and a red
 * ambulance bay under it. Warm downlights at night.
 */
function Entrance() {
  const mats = useMemo(
    () => ({
      frame: new MeshStandardMaterial({ color: "#c9cfd1", roughness: 0.4, metalness: 0.5 }),
      light: new MeshStandardMaterial({ color: "#2b1a0a", emissive: "#ffc27a", emissiveIntensity: 0 }),
      erFrame: new MeshStandardMaterial({ color: "#eef0f0", roughness: 0.45, metalness: 0.2 }),
      erBay: new MeshStandardMaterial({ color: "#8e2b2b", roughness: 0.85 }),
      erSign: litSignMaterial("emergency"),
      entranceSign: litSignMaterial("entrance"),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const ref = useRef<Group>(null);
  const light = useRef<Mesh>(null);
  const erSign = useRef<Mesh>(null);
  const entranceSign = useRef<Mesh>(null);
  useFrame(() => {
    setEmissive(light.current, 0.2 + 3 * scene3d.light.night);
    setEmissive(erSign.current, signGlow() + 0.3);
    setEmissive(entranceSign.current, signGlow());
    // Rides with the ground storey (it lifts when a basement opens).
    const g = ref.current;
    if (!g) return;
    g.position.y = scene3d.lift[GROUND_INDEX];
    g.scale.y = Math.max(0.001, scene3d.grow[GROUND_INDEX]);
    g.visible =
      scene3d.fade[GROUND_INDEX] < 0.5 && scene3d.xray < 0.5 && !skinsOff() && scene3d.wrap[GROUND_INDEX] > 0.5;
  });
  const face = FOOTPRINT.podium.depth / 2;
  const z = face + 4.5;
  const erZ = face + ER_D / 2;
  return (
    <group ref={ref} name="entrance">
      {/* Main entrance sign on the canopy */}
      <mesh material={mats.frame} position={[0, 6.15, z + 4.3]} castShadow>
        <boxGeometry args={[13.4, 1.6, 0.3]} />
      </mesh>
      <mesh ref={entranceSign} material={mats.entranceSign} position={[0, 6.15, z + 4.47]}>
        <planeGeometry args={[12.8, 1.4]} />
      </mesh>
      {/* Emergency canopy, fascia and ambulance bay */}
      <group position={[ER_X, 0, erZ]}>
        <mesh material={mats.erFrame} position={[0, 5.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[ER_W, 0.5, ER_D]} />
        </mesh>
        <mesh material={mats.light} position={[0, 4.92, 0]}>
          <boxGeometry args={[ER_W - 3, 0.06, ER_D - 3]} />
        </mesh>
        <mesh material={mats.erFrame} position={[0, 5.55, ER_D / 2]} castShadow>
          <boxGeometry args={[ER_W, 2.1, 0.3]} />
        </mesh>
        <mesh ref={erSign} material={mats.erSign} position={[0, 5.55, ER_D / 2 + 0.16]}>
          <planeGeometry args={[ER_W - 1, (ER_W - 1) * (144 / 1024)]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} material={mats.erFrame} position={[s * (ER_W / 2 - 0.6), 2.5, ER_D / 2 - 0.6]} castShadow>
            <boxGeometry args={[0.5, 5, 0.5]} />
          </mesh>
        ))}
        <mesh material={mats.erBay} position={[0, 0.13, 0.5]} receiveShadow>
          <boxGeometry args={[ER_W - 2, 0.03, ER_D - 1]} />
        </mesh>
      </group>
      <mesh material={mats.frame} position={[0, 5.2, z]} castShadow receiveShadow>
        <boxGeometry args={[26, 0.5, 9]} />
      </mesh>
      <mesh ref={light} material={mats.light} position={[0, 4.92, z]}>
        <boxGeometry args={[22, 0.06, 6]} />
      </mesh>
      {[-12, 12].map((x) => (
        <mesh key={x} material={mats.frame} position={[x, 2.5, z + 3.8]} castShadow>
          <boxGeometry args={[0.5, 5, 0.5]} />
        </mesh>
      ))}
    </group>
  );
}

/** Raised helideck: dark deck on legs, white ring and H, green perimeter lights (the helicopter lands here). */
function Helipad({ x, z, y }: { x: number; z: number; y: number }) {
  const mats = useMemo(
    () => ({
      deck: new MeshStandardMaterial({ color: "#2d3336", roughness: 0.8, transparent: true }),
      paint: new MeshStandardMaterial({ color: "#f2f4f4", roughness: 0.6, transparent: true }),
      light: new MeshStandardMaterial({ color: "#062a12", emissive: "#3dff7a", emissiveIntensity: 0, transparent: true }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const light = useRef<Mesh>(null);
  useFrame(() => setEmissive(light.current, 0.4 + 3.2 * scene3d.light.night));
  const r = HELIPAD.radius;
  return (
    <group position={[x, y, z]}>
      {/* Legs down to the roof deck */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}|${sz}`} material={mats.deck} position={[sx * r * 0.55, -(y - 0.6) / 2, sz * r * 0.55]}>
            <boxGeometry args={[0.4, y - 0.6, 0.4]} />
          </mesh>
        )),
      )}
      <mesh material={mats.deck} position={[0, 0.06, 0]} receiveShadow>
        <cylinderGeometry args={[r, r, 0.12, 40]} />
      </mesh>
      <mesh material={mats.paint} position={[0, 0.125, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[r * 0.78, r * 0.86, 40]} />
      </mesh>
      {/* The H */}
      {[-1, 1].map((sx) => (
        <mesh key={sx} material={mats.paint} position={[sx * 1.3, 0.13, 0]}>
          <boxGeometry args={[0.5, 0.02, 4]} />
        </mesh>
      ))}
      <mesh material={mats.paint} position={[0, 0.13, 0]}>
        <boxGeometry args={[2.6, 0.02, 0.5]} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <mesh
            key={i}
            ref={i === 0 ? light : undefined}
            material={mats.light}
            position={[Math.cos(a) * (r - 0.25), 0.2, Math.sin(a) * (r - 0.25)]}
          >
            <sphereGeometry args={[0.13, 8, 6]} />
          </mesh>
        );
      })}
    </group>
  );
}
