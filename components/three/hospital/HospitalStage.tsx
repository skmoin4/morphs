"use client";

import { Suspense, useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useIsMobile } from "@/lib/hooks";
import { useHospitalStore } from "@/lib/hospitalStore";
import { useAppStore } from "@/lib/store";
import { Daylight } from "./Daylight";
import { Construction } from "./Construction";
import { DeptPins } from "./DeptPins";
import { FloorDetail } from "./FloorDetail";
import { HospitalBuilding } from "./HospitalBuilding";
import { HospitalCamera } from "./HospitalCamera";
import { InteriorModel } from "./InteriorModel";
import { Life } from "./Life";
import { MepModel } from "./MepModel";
import { PatientJourney } from "./PatientJourney";
import { Site } from "./Site";
import { StructureModel } from "./StructureModel";

/** Frames drawn after the environment is on before the loader lifts (shaders compiled, shadows baked). */
const READY_FRAMES = 4;

/** Contact shadows (the composer's ambient occlusion) while the visitor stands inside a room. */
function InteriorShade() {
  useEffect(() => {
    const setAO = useAppStore.getState().setInteriorAO;
    setAO(useHospitalStore.getState().space !== null);
    const off = useHospitalStore.subscribe((s) => setAO(s.space !== null));
    return () => {
      off();
      setAO(false);
    };
  }, []);
  return null;
}

/** Tells the page when the scene is really on screen. */
function ReadyReporter() {
  const envReady = useAppStore((s) => s.envReady);
  const setSceneReady = useHospitalStore((s) => s.setSceneReady);
  const frames = useRef(0);
  useEffect(() => () => setSceneReady(false), [setSceneReady]);
  useFrame(() => {
    if (!envReady || frames.current > READY_FRAMES) return;
    frames.current += 1;
    if (frames.current > READY_FRAMES) setSceneReady(true);
  });
  return null;
}

/**
 * The /hospital scene in the one persistent canvas (CanvasRoot swaps it in
 * for the MorphLab building): time of day, site, the storey stack, the opened
 * floor, the real MEP model, department pins and the camera.
 */
export function HospitalStage() {
  const isMobile = useIsMobile();
  return (
    <>
      {/* First: this frame's light, read by everything after it. */}
      <Daylight shadowMapSize={isMobile ? 1024 : 2048} />
      <Site trees={isMobile ? 70 : 160} />
      <HospitalBuilding />
      {/* The real structure loads on its own: the building never waits for it. */}
      <Suspense fallback={null}>
        <StructureModel />
      </Suspense>
      <Construction />
      <Life cars={isMobile ? 10 : 18} />
      <FloorDetail />
      <HospitalCamera />
      {/* After the camera: its hotspots and the room view's mini plan follow this frame's view. */}
      <InteriorModel />
      {/* After the camera: picking reads this frame's view. */}
      <MepModel />
      {/* After the camera, like the pins: its stop labels follow this frame's view. */}
      <PatientJourney />
      {/* After the camera: pins follow this frame's view. */}
      <DeptPins />
      <ReadyReporter />
      <InteriorShade />
    </>
  );
}
