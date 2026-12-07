"use client";

import { useLenis } from "lenis/react";
import { useAppStore } from "@/lib/store";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { enterExplore } from "@/components/three/explore/ExploreController";

/**
 * "Step inside the building": opens explore mode on Level 1. Without WebGL it
 * falls back to scrolling down to the plugins.
 */
export function HeroCta({ label }: { label: string }) {
  const lenis = useLenis();
  return (
    <MagneticButton
      onClick={() => {
        if (useAppStore.getState().webgl === "ok") enterExplore("floor");
        else lenis?.scrollTo("#plugins", { duration: 1.6 });
      }}
    >
      {label}
    </MagneticButton>
  );
}
