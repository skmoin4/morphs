"use client";

import dynamic from "next/dynamic";
import { StageFallback } from "./StageFallback";

/**
 * Loads the persistent Canvas in the browser only. Lives in the root layout so
 * the WebGL context survives route changes and is never created twice.
 * Without WebGL, StageFallback shows static renders in its place.
 */
const CanvasRoot = dynamic(() => import("./CanvasRoot").then((m) => m.CanvasRoot), {
  ssr: false,
});

export function CanvasLayer() {
  return (
    <>
      <CanvasRoot />
      <StageFallback />
    </>
  );
}
