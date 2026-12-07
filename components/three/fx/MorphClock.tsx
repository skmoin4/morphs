"use client";

import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { useReducedMotion } from "@/lib/hooks";
import { MORPH_MOTION, MORPH_TIME } from "./blueprint";

/**
 * Drives the morph shaders' shared clock (scanlines, flow pulses). With
 * reduced motion the clock stops and the flow pulses switch off.
 */
export function MorphClock() {
  const reduced = useReducedMotion();
  useEffect(() => {
    MORPH_MOTION.value = reduced ? 0 : 1;
  }, [reduced]);
  useFrame((_, delta) => {
    // Wrapped, so float precision in the shaders never degrades on a long-running kiosk.
    if (!reduced) MORPH_TIME.value = (MORPH_TIME.value + Math.min(delta, 0.1)) % 1000;
  });
  return null;
}
