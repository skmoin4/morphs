"use client";

import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { AdaptiveDpr, PerformanceMonitor, useProgress, View } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, Effect, EffectComposer as EffectComposerImpl, Pass, ToneMappingMode } from "postprocessing";
import { useIsMobile } from "@/lib/hooks";
import { useAppStore } from "@/lib/store";
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  Material,
  Mesh,
  MeshDepthMaterial,
  Scene,
  WebGLRenderTarget,
  type Object3D,
  type WebGLRenderer,
} from "three";
import { CAMERA, CAMERA_FOV } from "@/lib/camera";
import { Stage } from "./Stage";

/** The /hospital scene: its own chunk, loaded only when that page opens. */
const HospitalStage = lazy(() => import("./hospital/HospitalStage").then((m) => ({ default: m.HospitalStage })));

/**
 * Render order inside the ONE persistent canvas (all useFrame priorities):
 *   1    StageRenderer : the full-screen stage scene (building, story, explore),
 *                        through EffectComposer on capable desktops, plain otherwise
 *   1.5  ClearDepth    : so section Views never depth-fight with the stage
 *   2+   drei <View>s  : small section widgets, scissored on top (see SectionView)
 *
 * Any useFrame with priority > 0 turns off R3F's automatic render, so the stage
 * is always rendered explicitly here. View priority lives in CanvasRoot.constants.ts.
 */

const MIN_DPR = 0.75;

/**
 * No WebGL (or a crash inside the 3D tree): R3F rethrows from <Canvas>, this
 * catches it and the page switches to the static renders (StageFallback).
 * Cheaper than probing with a throwaway context first (~90 ms on start-up).
 */
class StageBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Phone path: renderer tone mapping (ACES) straight to the screen, no postprocessing. */
function PlainRender({ visible }: { visible: boolean }) {
  useFrame(({ gl, scene, camera }) => {
    if (visible) gl.render(scene, camera);
  }, 1);
  return null;
}

/**
 * Desktop path. EffectComposer switches renderer tone mapping off, so ACES is
 * applied as an effect AFTER bloom: HDR emissives bloom first, then get mapped.
 * Low quality (weak GPU) keeps the composer but drops MSAA, bloom and grain:
 * the scene still renders into the composer's target, so every material keeps
 * its compiled program and the switch costs no shader recompiles.
 */
function Effects({ visible, full }: { visible: boolean; full: boolean }) {
  const composer = useRef<EffectComposerImpl>(null);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const hospital = useAppStore((s) => s.scene === "hospital");
  const interiorAO = useAppStore((s) => s.interiorAO);

  // The passes' own shaders (bloom levels, the final effect pass) would compile
  // on the first composer frame and stall it. The composer builds its passes a
  // few frames after mount: compile them once they exist, in parallel with the
  // stage's precompile (which then warms them with everything else).
  const compiledFor = useRef<EffectComposerImpl | null>(null);
  useFrame(() => {
    const c = composer.current;
    // RenderPass + at least one EffectPass.
    if (!c || compiledFor.current === c || c.passes.length < 2) return;
    compiledFor.current = c;
    const quad = new Mesh(fullscreenTriangle());
    const target = new WebGLRenderTarget(1, 1);
    const previous = gl.getRenderTarget();
    for (const material of passMaterials(c)) {
      quad.material = material;
      // Intermediate passes draw into targets, the last one to the screen.
      gl.setRenderTarget(target);
      gl.compile(quad, camera);
      gl.setRenderTarget(null);
      gl.compile(quad, camera);
    }
    gl.setRenderTarget(previous);
    target.dispose();
    quad.geometry.dispose();
  });

  const effects = full
    ? [
        // Inside a hospital room: contact shadow in the corners and under the furniture, the depth a
        // walkthrough needs. Mounted with the scene and only switched (no recompile of the effects).
        ...(hospital
          ? [
              <N8AO
                key="ao"
                enabled={interiorAO}
                aoRadius={1.5}
                distanceFalloff={1}
                intensity={3}
                quality="medium"
                halfRes
                color="#1a1712"
              />,
            ]
          : []),
        // Threshold 1: only HDR emissives (roof band, brightest windows) glow.
        <Bloom key="bloom" mipmapBlur intensity={0.85} radius={0.75} luminanceThreshold={1} luminanceSmoothing={0.3} />,
        <ToneMapping key="tone" mode={ToneMappingMode.ACES_FILMIC} />,
        <Vignette key="vignette" offset={0.3} darkness={0.6} />,
        // Grain shows most on bright surfaces: a lit room's white walls get much less of it.
        <Noise key="noise" premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={interiorAO ? 0.1 : 0.3} />,
      ]
    : [<ToneMapping key="tone" mode={ToneMappingMode.ACES_FILMIC} />];
  return (
    <EffectComposer ref={composer} multisampling={full ? 4 : 0} renderPriority={1} enabled={visible}>
      {effects}
    </EffectComposer>
  );
}

/** Same attributes as postprocessing's own fullscreen triangle (no normals), so program keys match. */
function fullscreenTriangle(): BufferGeometry {
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    .setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
}

/** Every material inside the composer's passes and effects (nested passes included). */
function passMaterials(composer: EffectComposerImpl): Material[] {
  const found = new Set<Material>();
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number) => {
    if (typeof value !== "object" || value === null || seen.has(value) || depth > 4) return;
    seen.add(value);
    if (value instanceof Material) {
      found.add(value);
      return;
    }
    // fullscreenMaterial is an accessor, not an own property.
    if (value instanceof Pass && value.fullscreenMaterial) found.add(value.fullscreenMaterial);
    for (const child of Object.values(value)) {
      if (child instanceof Material || child instanceof Pass || child instanceof Effect || Array.isArray(child)) {
        visit(child, depth + 1);
      } else if (typeof child === "object" && child !== null && "material" in child && child.material instanceof Material) {
        // A pass's own full-screen quads (the ambient occlusion pass keeps its shaders on those).
        found.add(child.material);
      }
    }
  };
  composer.passes.forEach((pass) => visit(pass, 0));
  return [...found];
}

/** When the stage leaves the screen: clear it once so no stale frame shows through. */
function ClearWhenHidden({ visible }: { visible: boolean }) {
  const cleared = useRef(false);
  useFrame(({ gl }) => {
    if (visible) {
      cleared.current = false;
    } else if (!cleared.current) {
      gl.setRenderTarget(null);
      gl.clear(true, true, true);
      cleared.current = true;
    }
  }, 0.9);
  return null;
}

/**
 * Stops the render loop entirely when neither the stage nor any section View is
 * on screen (CLAUDE.md §7: pause rendering off-screen). Two frames of grace let
 * ClearWhenHidden wipe the canvas first.
 */
function FrameloopController({ active }: { active: boolean }) {
  const setFrameloop = useThree((s) => s.setFrameloop);
  useEffect(() => {
    if (active) {
      setFrameloop("always");
      return;
    }
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setFrameloop("never"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [active, setFrameloop]);
  return null;
}

/**
 * Compiles every stage shader up front with KHR_parallel_shader_compile
 * (compileAsync), so the first frame does not freeze the main thread and the
 * intro's progress keeps moving. The stage is not drawn until this resolves.
 *
 * All in one call, on purpose: the GPU compiles a whole queue in parallel.
 * Small batches a frame apart (tried) cut no main-thread time and pushed
 * "stage ready" past the intro's wait limit, which skips the logo morph.
 *
 * A program only matches if it was compiled for the same output: the
 * composer's render target on desktop (no tone mapping, linear), the screen on
 * phones (ACES, sRGB). Compile exactly that variant; extra ones would only
 * queue up in the GPU process and stall the first draw behind them.
 * three also skips hidden objects (MEP systems before their build, intro
 * cubes): they are shown for the synchronous part of the call, otherwise each
 * would stall a frame the first time it appears.
 */
/**
 * The shadow pass swaps every material for three's MeshDepthMaterial, drawn
 * back-faces (FLIP_SIDED), in three program variants: plain, instanced, and
 * instanced with colours. Compiling stand-ins for those means the one-off
 * shadow bake does not compile them mid-frame.
 */
function shadowDepthVariants() {
  const geometry = new BoxGeometry();
  const material = new MeshDepthMaterial({ side: BackSide });
  const instanced = new InstancedMesh(geometry, material, 1);
  const coloured = new InstancedMesh(geometry, material, 1);
  coloured.setColorAt(0, new Color());
  const scene = new Scene().add(new Mesh(geometry, material), instanced, coloured);
  return {
    scene,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * A compiled program still asks the GPU process for every uniform location on
 * its first draw (synchronous round trips, ~10-30 ms per program). Do that a
 * few programs per frame ahead of time, so the first stage frame stays short.
 * Only programs the GPU reports as linked (KHR_parallel_shader_compile, a
 * non-blocking query): asking a program still linking blocks the main thread
 * until the GPU process is done with it. A few frames on, ask anyway.
 */
const WARM_PATIENCE = 30;
/** three's WebGLProgram has isReady() (r15x+); @types/three does not declare it yet. */
type ProgramWithStatus = NonNullable<WebGLRenderer["info"]["programs"]>[number] & { isReady(): boolean };
function warmPrograms(gl: WebGLRenderer, live: () => boolean): Promise<void> {
  const programs = [...(gl.info.programs ?? [])] as ProgramWithStatus[];
  let frames = 0;
  return new Promise((resolve) => {
    const step = () => {
      if (!live()) return resolve();
      const start = performance.now();
      const patient = frames++ < WARM_PATIENCE;
      for (let i = programs.length - 1; i >= 0 && performance.now() - start < 8; i--) {
        if (patient && !programs[i].isReady()) continue;
        programs[i].getUniforms();
        programs.splice(i, 1);
      }
      if (programs.length > 0) requestAnimationFrame(step);
      else resolve();
    };
    step();
  });
}

function Precompile({ onDone, composer }: { onDone: () => void; composer: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  // Programs bake in the environment map: compile once it is on the scene.
  const envReady = useAppStore((s) => s.envReady);
  useEffect(() => {
    if (!envReady) return;
    let alive = true;
    const hidden: Object3D[] = [];
    scene.traverse((o) => {
      if (o.visible) return;
      hidden.push(o);
      o.visible = true;
    });
    const target = composer ? new WebGLRenderTarget(1, 1) : null;
    const depthTarget = new WebGLRenderTarget(1, 1);
    const depth = shadowDepthVariants();
    const previous = gl.getRenderTarget();
    let compiling: Promise<unknown>;
    try {
      gl.setRenderTarget(target);
      const stage = gl.compileAsync(scene, camera);
      // The shadow pass draws into a depth target, with the stage's lights.
      gl.setRenderTarget(depthTarget);
      compiling = Promise.all([stage, gl.compileAsync(depth.scene, camera, scene)]);
    } finally {
      hidden.forEach((o) => (o.visible = false));
      gl.setRenderTarget(previous);
    }
    compiling
      .catch(() => undefined)
      .then(() => warmPrograms(gl, () => alive))
      .finally(() => {
        target?.dispose();
        depthTarget.dispose();
        depth.dispose();
        if (alive) onDone();
      });
    return () => {
      alive = false;
    };
    // Runs once: `composer` is the device class at load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, onDone, envReady]);
  return null;
}

/**
 * Feeds the intro preloader: real asset progress (drei useProgress, three's
 * loading manager) and "stage ready" once compiled frames have rendered
 * (shadow map baked).
 */
function LoadReporter({ compiled }: { compiled: boolean }) {
  const active = useProgress((s) => s.active);
  const progress = useProgress((s) => s.progress);
  const setLoadProgress = useAppStore((s) => s.setLoadProgress);
  const setStageReady = useAppStore((s) => s.setStageReady);
  const frames = useRef(0);

  useEffect(() => {
    setLoadProgress(active ? progress : 100);
  }, [active, progress, setLoadProgress]);

  useFrame(() => {
    if (!compiled || frames.current > 2) return;
    frames.current += 1;
    if (frames.current === 3) setStageReady(true);
  });
  return null;
}

function ClearDepth() {
  useFrame(({ gl }) => gl.clearDepth(), 1.5);
  return null;
}

export function CanvasRoot() {
  // This module only ever runs in the browser (loaded with ssr: false).
  const [initialMobile] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [screenDpr] = useState(() => window.devicePixelRatio || 1);
  const isMobile = useIsMobile();
  const quality = useAppStore((s) => s.quality);
  const stageVisible = useAppStore((s) => s.stageVisible);
  const loopActive = useAppStore((s) => s.stageVisible || s.activeViews > 0);
  const setQuality = useAppStore((s) => s.setQuality);
  const setWebgl = useAppStore((s) => s.setWebgl);
  const scene = useAppStore((s) => s.scene);

  const onFailed = useCallback(() => setWebgl("unsupported"), [setWebgl]);

  const [compiled, setCompiled] = useState(false);
  const onCompiled = useCallback(() => setCompiled(true), []);
  const drawStage = stageVisible && compiled;

  // Capped at the screen's own density: R3F takes a number as-is, so a 1x monitor
  // would otherwise render four times the pixels it can show.
  const maxDpr = Math.min(screenDpr, isMobile ? 1.5 : 2);
  const [dprFactor, setDprFactor] = useState(1);
  const dpr = Math.max(MIN_DPR, Math.round((MIN_DPR + dprFactor * (maxDpr - MIN_DPR)) * 4) / 4);

  const composer = !isMobile;
  const [px, py, pz] = CAMERA.exterior.position;

  return (
    <StageBoundary onError={onFailed}>
      <Canvas
        aria-hidden
        eventSource={document.body}
        eventPrefix="client"
        style={{ position: "fixed", inset: 0, zIndex: 0 }}
        dpr={dpr}
        // PCF, not R3F's default PCFSoft: three r18x dropped PCFSoft and swaps it for PCF at the
        // first shadow render, which changes every program key and recompiles all shaders mid-frame.
        shadows="percentage"
        // Composer does its own MSAA; the default framebuffer only needs AA on the plain (mobile) path.
        gl={{
          antialias: initialMobile,
          alpha: true,
          powerPreference: "high-performance",
        }}
        camera={{ fov: CAMERA_FOV, near: 0.1, far: 1500, position: [px, py, pz] }}
        onCreated={({ gl }) => {
          setWebgl("ok");
          // Shader error checks are synchronous GPU round trips on every program's first use.
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
        }}
      >
        <PerformanceMonitor
          flipflops={3}
          onChange={({ factor }) => setDprFactor(factor)}
          onDecline={() => setQuality("low")}
          onIncline={() => setQuality("high")}
          onFallback={() => setQuality("low")}
        />
        <AdaptiveDpr pixelated />

        <FrameloopController active={loopActive} />
        <LoadReporter compiled={compiled} />
        {scene === "hospital" ? (
          <Suspense fallback={null}>
            <HospitalStage />
          </Suspense>
        ) : (
          <Stage />
        )}
        <Precompile onDone={onCompiled} composer={!initialMobile} />

        {composer ? <Effects visible={drawStage} full={quality === "high"} /> : <PlainRender visible={drawStage} />}
        <ClearWhenHidden visible={drawStage} />
        <ClearDepth />
        <View.Port />
      </Canvas>
    </StageBoundary>
  );
}
