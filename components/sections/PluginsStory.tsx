"use client";

import { useRef, type ReactNode } from "react";
import { useStageRegion } from "@/lib/useStageRegion";

/**
 * The 3D part of the page after the hero: scroll story + plugin chapters.
 * Transparent, so the fixed stage shows through; keeps the canvas rendering
 * while on screen. Ends in a fade to ink before the light "How it works".
 */
export function PluginsStory({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useStageRegion(ref);
  return (
    <section ref={ref} id="plugins" aria-labelledby="story-title" className="relative">
      {children}
      <div aria-hidden className="h-[30vh] bg-linear-to-b from-transparent to-ink-950" />
    </section>
  );
}
