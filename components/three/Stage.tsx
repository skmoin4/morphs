"use client";

import { lazy, Suspense } from "react";
import { useIsMobile } from "@/lib/hooks";
import { Building } from "./scene/Building";
import { SceneEnvironment } from "./scene/Environment";
import { Ground } from "./scene/Ground";
import { Lights } from "./scene/Lights";
import { Trees } from "./scene/Trees";
import { XRay } from "./scene/XRay";
import { MorphClock } from "./fx/MorphClock";
import { CameraRig } from "./CameraRig";
import { ScrollDriver } from "./ScrollDriver";
import { IntroCubes } from "./intro/IntroCubes";
import { ExploreCameraRig } from "./explore/CameraRig";
import { Hotspots } from "./explore/Hotspots";
import { PlanView } from "./plan/PlanView";

/** Leva MEP panel: development builds only (the import is dropped from production). */
const MepDev = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/MepDev")) : null;

/**
 * The full-screen stage scene: the MorphLab building at night on a blueprint grid.
 * One scene for the whole journey (hero → story → chapters → explore).
 */
export function Stage() {
  const isMobile = useIsMobile();
  return (
    <>
      {/* First: derives this frame's stage state from scroll before anything reads it. */}
      <ScrollDriver />
      <SceneEnvironment />
      <Lights shadowMapSize={isMobile ? 1024 : 2048} />
      <Ground />
      <Trees count={isMobile ? 8 : undefined} />
      <Building />
      <XRay />
      <MorphClock />
      <CameraRig />
      <ExploreCameraRig />
      <Hotspots />
      {/* After both camera rigs: the drawing is mapped with this frame's camera. */}
      <PlanView />
      {/* After CameraRig: the squares start glued to this frame's camera. */}
      <IntroCubes />
      {MepDev && (
        <Suspense fallback={null}>
          <MepDev />
        </Suspense>
      )}
    </>
  );
}
