"use client";

import { useEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { button, useControls } from "leva";
import { CAMERA, PLUGIN_CAMERA, framedPosition, type CameraPreset } from "@/lib/camera";
import { stageFrame } from "@/lib/stage";

/**
 * DEVELOPMENT ONLY (loaded from Stage behind a NODE_ENV check, never shipped).
 * Leva panel to scrub each MEP build and preview Level 1 with the floors lifted.
 *
 * Deep-linkable for testing, e.g. /?mep&view=electrical&s=1&h=1&e=0.7&a=0
 *   mep   preview on (upper floors lifted, work light, orbit camera)
 *   view  floor | sprinkler | hangers | electrical | annotation
 *   s h e a  sprinkler / hangers / electrical / annotation progress 0..1
 */
const VIEWS: Record<string, CameraPreset> = { floor: CAMERA.floor, ...PLUGIN_CAMERA };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function fromUrl() {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => clamp01(Number(q.get(k)) || 0);
  const view = q.get("view") ?? "floor";
  return {
    preview: q.has("mep"),
    view: view in VIEWS ? view : "floor",
    sprinkler: num("s"),
    hangers: num("h"),
    electrical: num("e"),
    annotation: num("a"),
  };
}

const slider = (value: number) => ({ value, min: 0, max: 1, step: 0.001 });
type SetProgress = (values: Partial<Record<"sprinkler" | "hangers" | "electrical" | "annotation", number>>) => void;

export default function MepDev() {
  const [initial] = useState(fromUrl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  // Buttons are declared inside the schema, before leva hands back its setter.
  const setter = useRef<SetProgress>(null);

  const [v, set] = useControls("MEP (dev)", () => ({
    preview: initial.preview,
    view: { value: initial.view, options: Object.keys(VIEWS) },
    sprinkler: slider(initial.sprinkler),
    hangers: slider(initial.hangers),
    electrical: slider(initial.electrical),
    annotation: slider(initial.annotation),
    "build all": button(() => setter.current?.({ sprinkler: 1, hangers: 1, electrical: 1, annotation: 1 })),
    reset: button(() => setter.current?.({ sprinkler: 0, hangers: 0, electrical: 0, annotation: 0 })),
  }));
  useEffect(() => {
    setter.current = set;
  }, [set]);

  useEffect(() => {
    const { mep } = stageFrame;
    mep.sprinkler.current = v.sprinkler;
    mep.hangers.current = v.hangers;
    mep.electrical.current = v.electrical;
    mep.annotation.current = v.annotation;
  }, [v.sprinkler, v.hangers, v.electrical, v.annotation]);

  useEffect(() => {
    stageFrame.cameraMode = v.preview ? "dev" : "scroll";
    stageFrame.lift = v.preview ? 1 : 0;
    stageFrame.work = v.preview ? 1 : 0;
    return () => {
      stageFrame.cameraMode = "scroll";
      stageFrame.lift = 0;
      stageFrame.work = 0;
    };
  }, [v.preview]);

  const preset = VIEWS[v.view] ?? CAMERA.floor;
  useEffect(() => {
    if (!v.preview) return;
    camera.position.set(...framedPosition(preset, size.width / size.height));
  }, [v.preview, preset, camera, size.width, size.height]);

  return v.preview ? <OrbitControls makeDefault enableDamping target={[...preset.target]} /> : null;
}
