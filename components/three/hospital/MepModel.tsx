"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderTarget,
  type BufferGeometry,
  type Camera,
  type Group,
  type PointLight,
  type WebGLRenderer,
} from "three";
import { LEVELS, levelById, levelIndex, type LevelId } from "@/lib/hospital";
import { hasInterior } from "@/lib/hospitalArchData";
import { MEP_GROUPS, MEP_LEVELS } from "@/lib/hospitalMep";
import { loadMepRuns, loadMepTable, type MepLevelTable, type MepRuns, type MepRunSet } from "@/lib/hospitalMepData";
import { hospitalFrame, useHospitalStore, type MepRef } from "@/lib/hospitalStore";
import { matches, REDUCED_MOTION_QUERY, useIsMobile } from "@/lib/hooks";
import { makeElementTexture, makeMepMaterial, makeMepPickMaterial, MEP_NL, mepUniforms, type MepMaterial } from "./mepMaterial";
import { scene3d } from "./sceneState";

/** MEP tab: seconds for the services to grow through the building, basement to roof. */
const RISE_SECONDS = 5;
/** Levels growing at once during the rise. */
const RISE_SPREAD = 4;
/** Opened floor: wait for the floors above to clear, then grow out from the risers. */
const BUILD_DELAY = 0.75;
const BUILD_SECONDS = 3.4;
/** Hover picks at most this often, ms. */
const HOVER_EVERY = 60;
/** Camera within this of the opened plate (m): the small fittings and valves load too. */
const DETAIL_NEAR = 55;

const ease = (t: number) => 1 - (1 - t) ** 3;

/** Everything the pick pass draws (twins of the visible meshes, flat id colours). */
const pickScene = new Scene();

/** Per-frame state of the services, module-level like the rest of the scene. */
const mep = {
  /** MEP tab rise, 0..1. */
  rise: 0,
  /** Opened level (index) and seconds since it opened. */
  opened: -1,
  since: 0,
  /** Displayed dimming of everything but the picked system. */
  dim: 0,
};

/**
 * The converted MEP models (tools/ifc/mep.mjs) in the hospital scene: every
 * straight duct and pipe of the building as instances, grown through the
 * whole tower in the MEP tab and out from the risers on an opened floor, plus
 * that floor's fittings, terminals, valves and equipment. Hover and click pick
 * elements on the GPU; the picked system glows through the floor.
 */
export function MepModel() {
  const ready = useHospitalStore((s) => s.sceneReady);
  const [runs, setRuns] = useState<MepRuns | null>(null);
  // An opened floor's own meshes load once its services are on show (the rooms view keeps them off;
  // a room's lifted ceiling shows them).
  const opened = useHospitalStore((s) =>
    s.mode === "floors" && s.level && (s.floorView === "services" || s.inside !== null || xrayRoom(s) || !hasInterior(s.level))
      ? s.level
      : null,
  );
  const isMobile = useIsMobile();

  // Loads once the scene is up (1.3 MB), so the MEP tab and floors open without a wait.
  useEffect(() => {
    if (!ready || runs) return;
    let live = true;
    loadMepRuns().then(
      (r) => live && setRuns(r),
      (e: unknown) => console.warn("MEP runs", e),
    );
    return () => {
      live = false;
    };
  }, [ready, runs]);

  return (
    <group name="mep-model">
      {runs && <Runs runs={runs} radial={isMobile ? 6 : 10} />}
      {opened && (
        <Suspense fallback={null}>
          <LevelMeshes key={opened} id={opened} />
        </Suspense>
      )}
      <MepDriver />
      <MepPicker />
      <InsideLight />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Straight runs                                                      */
/* ------------------------------------------------------------------ */

function Runs({ runs, radial }: { runs: MepRuns; radial: number }) {
  const geos = useMemo(() => {
    // Cylinders lie along X like the boxes: x is the run, y and z the cross-section.
    const round = new CylinderGeometry(0.5, 0.5, 1, radial, 1, false).rotateZ(-Math.PI / 2);
    return { box: new BoxGeometry(1, 1, 1), round };
  }, [radial]);
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);
  return (
    <>
      <RunSet set={runs.box} geometry={geos.box} />
      <RunSet set={runs.round} geometry={geos.round} />
    </>
  );
}

/** One shape's runs, one instanced mesh per level (only the levels showing are drawn). */
function RunSet({ set, geometry }: { set: MepRunSet; geometry: BufferGeometry }) {
  const built = useMemo(() => {
    const material = makeMepMaterial(true);
    const pickMaterial = makeMepPickMaterial(true);
    const levels: { mesh: InstancedMesh; pick: InstancedMesh; level: number }[] = [];
    for (let l = 0; l < MEP_LEVELS.length; l++) {
      const a = set.levelStart[l];
      const b = set.levelStart[l + 1];
      if (b <= a) continue;
      const geo = geometry.clone();
      geo.setAttribute("aMeta", new InstancedBufferAttribute(set.meta.subarray(a * 4, b * 4), 4));
      geo.setAttribute("aLevel", new InstancedBufferAttribute(set.level.subarray(a, b), 1));
      const matrices = new InstancedBufferAttribute(set.matrices.subarray(a * 16, b * 16), 16);
      const mesh = new InstancedMesh(geo, material, b - a);
      mesh.instanceMatrix = matrices;
      // Lift and reveal happen in the shader: the CPU bounds would be wrong.
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.name = `mep-runs-${MEP_LEVELS[l].id}`;
      mesh.userData.level = l;
      const pick = new InstancedMesh(geo, pickMaterial, b - a);
      pick.instanceMatrix = matrices;
      pick.frustumCulled = false;
      pick.visible = false;
      pick.userData.level = l;
      levels.push({ mesh, pick, level: l });
    }
    return { material, pickMaterial, levels };
  }, [set, geometry]);

  useEffect(() => {
    for (const l of built.levels) pickScene.add(l.pick);
    return () => {
      for (const l of built.levels) {
        pickScene.remove(l.pick);
        l.mesh.geometry.dispose();
      }
      built.material.dispose();
      built.pickMaterial.dispose();
    };
  }, [built]);

  // Only the levels showing are drawn (picked through the group and the pick scene, by level).
  const group = useRef<Group>(null);
  useFrame(() => {
    const reveal = mepUniforms.uLevelReveal.value;
    for (const o of group.current?.children ?? []) o.visible = reveal[o.userData.level as number] >= 0;
  });

  return (
    <group ref={group}>
      {built.levels.map((l) => (
        <primitive key={l.level} object={l.mesh} />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* An opened level's fittings, terminals, valves and equipment        */
/* ------------------------------------------------------------------ */

const detailUrl = (id: LevelId) => `/models/hospital/mep/${id}.detail.glb`;

/** Standing in a room with its ceiling lifted: the floor's services overhead. */
const xrayRoom = (s: { space: number | null; ceilingXray: boolean }) => s.space !== null && s.ceilingXray;

// Stepping inside a floor (or lifting a room's ceiling) needs its small fittings: their download
// starts with the step, outside render.
useHospitalStore.subscribe((s, prev) => {
  const now = s.inside !== null || xrayRoom(s);
  const was = prev.inside !== null || xrayRoom(prev);
  if (!now || was || !s.level) return;
  if (MEP_LEVELS[levelIndex(s.level)]?.detail) useGLTF.preload(detailUrl(s.level));
});

function LevelMeshes({ id }: { id: LevelId }) {
  const li = levelIndex(id);
  const info = MEP_LEVELS[li];
  const [table, setTable] = useState<MepLevelTable | null>(null);
  const [near, setNear] = useState(false);
  const inside = useHospitalStore((s) => s.inside !== null || xrayRoom(s));
  const level = levelById(id);

  useEffect(() => {
    let live = true;
    loadMepTable(id).then(
      (t) => {
        if (!live) return;
        // Downloads start here, outside render (a load begun in render updates the loader mid-render).
        if (info?.triangles) useGLTF.preload(`/models/hospital/mep/${id}.glb`);
        setTable(t);
      },
      (e: unknown) => console.warn("MEP table", e),
    );
    return () => {
      live = false;
    };
  }, [id, info]);


  // Close up (inside, or zoomed in on the plate): the small fittings and valves load too.
  useFrame(({ camera }) => {
    if (near) return;
    const fp = level.fp;
    const d = Math.hypot(camera.position.x - fp.x, camera.position.y - level.elevation, camera.position.z - fp.z);
    if (d < DETAIL_NEAR + Math.max(fp.width, fp.depth) * 0.25) {
      if (info?.detail) useGLTF.preload(detailUrl(id));
      setNear(true);
    }
  });

  const material = useMemo(() => {
    if (!table) return null;
    const m = makeMepMaterial(false);
    m.userData.elements!.value = makeElementTexture(table.group, table.order, table.inst);
    m.userData.level!.value = li;
    return m;
  }, [table, li]);
  useEffect(
    () => () => {
      material?.userData.elements?.value?.dispose();
      material?.dispose();
    },
    [material],
  );

  if (!info || !material) return null;
  return (
    <>
      {info.triangles > 0 && <LevelGlb url={`/models/hospital/mep/${id}.glb`} material={material} />}
      {info.detail > 0 && (near || inside) && (
        <Suspense fallback={null}>
          <LevelGlb url={detailUrl(id)} material={material} />
        </Suspense>
      )}
    </>
  );
}

function LevelGlb({ url, material }: { url: string; material: MepMaterial }) {
  const gltf = useGLTF(url);
  const built = useMemo(() => {
    let source: Mesh | null = null;
    gltf.scene.traverse((o) => {
      if (!source && o instanceof Mesh) source = o;
    });
    if (!source) return null;
    const src = source as Mesh;
    src.updateWorldMatrix(true, false);
    const mesh = new Mesh(src.geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(src.matrixWorld);
    mesh.frustumCulled = false;
    const pickMaterial = makeMepPickMaterial(false, material);
    const pick = new Mesh(src.geometry, pickMaterial);
    pick.matrixAutoUpdate = false;
    pick.matrix.copy(src.matrixWorld);
    pick.frustumCulled = false;
    return { mesh, pick, pickMaterial };
  }, [gltf, material]);

  useEffect(() => {
    if (!built) return;
    pickScene.add(built.pick);
    return () => {
      pickScene.remove(built.pick);
      built.pickMaterial.dispose();
    };
  }, [built]);

  return built ? <primitive object={built.mesh} /> : null;
}

/* ------------------------------------------------------------------ */
/* Per frame: what shows, how far it has grown, lift, highlights      */
/* ------------------------------------------------------------------ */

function MepDriver() {
  const pick = useHospitalStore((s) => s.mepPick);
  const hiInst = useRef(-1);

  // The picked element's system, from its level's table.
  useEffect(() => {
    hiInst.current = -1;
    if (!pick) return;
    let live = true;
    const info = MEP_LEVELS[pick.level];
    if (!info) return;
    loadMepTable(info.id).then((t) => {
      if (live) hiInst.current = t.inst[pick.index] ?? -1;
    });
    return () => {
      live = false;
    };
  }, [pick]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const s = useHospitalStore.getState();
    const instant = matches(REDUCED_MOTION_QUERY);
    const xray = s.mode === "mep";
    const oi = s.mode === "floors" && s.level ? levelIndex(s.level) : -1;
    // An opened floor shows its services in the services view, from under them, or when it has no
    // furnished interior; its rooms view keeps the plan clear. Switching to them builds them again.
    const servicesOn = oi >= 0 && (s.floorView === "services" || s.inside !== null || xrayRoom(s) || !hasInterior(s.level!));
    const building = servicesOn ? oi : -1;

    mep.rise = xray ? (instant ? 1 : Math.min(1, mep.rise + dt / RISE_SECONDS)) : Math.max(0, mep.rise - dt * 1.6);
    if (building !== mep.opened) {
      mep.opened = building;
      mep.since = 0;
    }
    mep.since += dt;
    const build = building < 0 ? 0 : instant ? 1 : MathUtils.clamp((mep.since - BUILD_DELAY) / BUILD_SECONDS, 0, 1);

    const u = mepUniforms;
    const reveal = u.uLevelReveal.value;
    const lift = u.uLevelLift.value;
    const front = mep.rise * (MEP_NL + RISE_SPREAD);
    const top = LEVELS.length - 1;
    for (let l = 0; l < MEP_NL; l++) {
      let r = -1;
      if (oi >= 0) {
        if (l === building && build > 0) r = ease(build) * 1.02;
      } else if (mep.rise > 0) {
        const k = MathUtils.clamp((front - l) / RISE_SPREAD, 0, 1);
        if (k > 0) r = ease(k) * 1.02;
      }
      reveal[l] = r;
      lift[l] = scene3d.lift[Math.min(l, top)];
    }

    // Pick twins of the runs follow their level's reveal; a level's own meshes have no level tag.
    for (const o of pickScene.children) {
      const l = o.userData.level as number | undefined;
      if (l !== undefined) o.visible = reveal[l] >= 0;
    }

    const on = u.uGroupOn.value;
    MEP_GROUPS.forEach((g, i) => (on[i] = s.mep[g.id] ? 1 : 0));

    const hover = s.mepHover;
    u.uHover.value = hover ? hover.index : -1;
    u.uHoverLevel.value = hover ? hover.level : -1;
    u.uHiInst.value = s.mepPick ? hiInst.current : -1;
    const dimTarget = s.mepPick && hiInst.current >= 0 ? 0.8 : 0;
    mep.dim = instant ? dimTarget : MathUtils.damp(mep.dim, dimTarget, 6, dt);
    u.uDim.value = mep.dim;

    u.uTime.value = instant ? 0 : clock.elapsedTime;
    u.uFlow.value = MathUtils.damp(u.uFlow.value, xray && !instant ? 1 : 0, 3, dt);
    const night = scene3d.light.night;
    const insideNow = (s.inside !== null || xrayRoom(s)) && oi >= 0;
    u.uGlow.value = MathUtils.damp(u.uGlow.value, 0.16 + 0.3 * night + (xray ? 0.18 : 0) + (insideNow ? 0.12 : 0), 4, dt);
  });

  return null;
}

/* ------------------------------------------------------------------ */
/* GPU picking                                                        */
/* ------------------------------------------------------------------ */

const pickCam = new PerspectiveCamera();
const pixel = new Uint8Array(4);
const clearColor = new Color();

/** Services can be picked in the MEP tab (once grown) and on an opened floor. */
function pickable(): boolean {
  const s = useHospitalStore.getState();
  if (s.tour !== null || s.journey !== null) return false;
  if (s.mode === "mep") return mep.rise > 0.6;
  return s.mode === "floors" && s.level !== null;
}

/** Renders the pick scene through a 1×1 window at the pointer. */
function renderPick(gl: WebGLRenderer, camera: Camera, rt: WebGLRenderTarget, clientX: number, clientY: number) {
  const cam = camera as PerspectiveCamera;
  const rect = gl.domElement.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  pickCam.copy(cam, false);
  const v = cam.view;
  const fw = v?.fullWidth ?? rect.width;
  const fh = v?.fullHeight ?? rect.height;
  pickCam.setViewOffset(fw, fh, (v?.offsetX ?? 0) + x * (fw / rect.width), (v?.offsetY ?? 0) + y * (fh / rect.height), 1, 1);
  pickCam.updateMatrixWorld();
  const target = gl.getRenderTarget();
  gl.getClearColor(clearColor);
  const alpha = gl.getClearAlpha();
  gl.setRenderTarget(rt);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.render(pickScene, pickCam);
  gl.setRenderTarget(target);
  gl.setClearColor(clearColor, alpha);
}

function decodePick(px: Uint8Array): MepRef | null {
  const id = px[0] + px[1] * 256;
  if (id === 0 || px[2] === 0) return null;
  return { level: px[2] - 1, index: id - 1 };
}

/**
 * Hover (mouse and pen, throttled, read back asynchronously) and click
 * (read at once on press, so the storey under it can leave the click alone).
 */
function MepPicker() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const region = useHospitalStore((s) => s.region);
  const rt = useMemo(() => new WebGLRenderTarget(1, 1), []);
  useEffect(() => () => rt.dispose(), [rt]);
  const want = useRef<{ x: number; y: number } | null>(null);
  const busy = useRef(false);
  const last = useRef(0);

  useEffect(() => {
    if (!region) return;
    let down: { x: number; y: number } | null = null;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      // Dragging the view: no hover.
      if (e.buttons > 0 || e.target !== region) {
        want.current = null;
        if (useHospitalStore.getState().mepHover) useHospitalStore.getState().setMepHover(null);
        return;
      }
      want.current = { x: e.clientX, y: e.clientY };
    };
    const press = (e: PointerEvent) => {
      hospitalFrame.mepDown = null;
      down = { x: e.clientX, y: e.clientY };
      if (!pickable()) return;
      renderPick(gl, camera, rt, e.clientX, e.clientY);
      gl.readRenderTargetPixels(rt, 0, 0, 1, 1, pixel);
      hospitalFrame.mepDown = decodePick(pixel);
    };
    const release = (e: PointerEvent) => {
      if (!down || !pickable()) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      useHospitalStore.getState().setMepPick(hospitalFrame.mepDown);
    };
    const leave = () => {
      want.current = null;
      useHospitalStore.getState().setMepHover(null);
    };
    region.addEventListener("pointerdown", press);
    region.addEventListener("pointerup", release);
    region.addEventListener("pointerleave", leave);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      region.removeEventListener("pointerdown", press);
      region.removeEventListener("pointerup", release);
      region.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointermove", move);
    };
  }, [region, gl, camera, rt]);

  useFrame(() => {
    const s = useHospitalStore.getState();
    if (!pickable()) {
      if (s.mepHover) s.setMepHover(null);
      return;
    }
    const at = want.current;
    const now = performance.now();
    if (!at || busy.current || now - last.current < HOVER_EVERY) return;
    want.current = null;
    last.current = now;
    busy.current = true;
    renderPick(gl, camera, rt, at.x, at.y);
    const out = new Uint8Array(4);
    gl.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1, out).then(
      () => {
        busy.current = false;
        const st = useHospitalStore.getState();
        if (pickable()) st.setMepHover(decodePick(out));
        document.body.style.cursor = st.mepHover ? "pointer" : document.body.style.cursor === "pointer" ? "" : document.body.style.cursor;
      },
      () => (busy.current = false),
    );
  });

  return null;
}

/* ------------------------------------------------------------------ */
/* Inside: a soft work light that travels with the visitor            */
/* ------------------------------------------------------------------ */

function InsideLight() {
  const light = useRef<PointLight>(null);
  useFrame(({ camera }, rawDelta) => {
    const l = light.current;
    if (!l) return;
    const dt = Math.min(rawDelta, 0.1);
    const s = useHospitalStore.getState();
    const on = s.mode === "floors" && s.level !== null && s.inside !== null;
    l.intensity = MathUtils.damp(l.intensity, on ? 26 : 0, 3, dt);
    l.visible = l.intensity > 0.05;
    l.position.copy(camera.position);
    l.position.y += 0.6;
  });
  return <pointLight ref={light} color="#fff4e0" intensity={0} distance={60} decay={1.4} />;
}
