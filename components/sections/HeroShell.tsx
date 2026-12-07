"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { EASE, gsap, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";
import { REDUCED_MOTION_QUERY, matches } from "@/lib/hooks";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { useStageRegion } from "@/lib/useStageRegion";

/**
 * Client wrapper for the hero:
 * - tells the canvas when the stage is on screen (rendering pauses otherwise)
 * - feeds hero scroll progress to the camera rig
 * - reveals the copy once the intro is done: headline lines slide up through a
 *   mask (SplitText), the rest fades up
 */
export function HeroShell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const introDone = useAppStore((s) => s.introDone);
  useStageRegion(ref);
  useEffect(
    () => () => {
      stageFrame.heroProgress = 0;
    },
    [],
  );

  // Hero scroll progress feeds the camera push-in.
  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      ScrollTrigger.create({
        trigger: el,
        start: "top top",
        end: "bottom top",
        onUpdate: (self) => {
          stageFrame.heroProgress = self.progress;
        },
      });
    },
    { scope: ref },
  );

  // Copy reveal waits for the logo intro to hand over (introDone).
  useGSAP(
    () => {
      const copy = ref.current?.querySelector<HTMLElement>("[data-reveal]");
      if (!introDone || !copy) return;
      gsap.set(copy, { autoAlpha: 1 });
      if (matches(REDUCED_MOTION_QUERY)) return;

      const headline = copy.querySelector<HTMLElement>("[data-split]");
      if (headline) {
        SplitText.create(headline, {
          type: "lines",
          mask: "lines",
          linesClass: "split-line",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.lines, {
              yPercent: 115,
              duration: 1.4,
              ease: EASE.out,
              stagger: 0.09,
              delay: 0.1,
            }),
        });
      }
      gsap.from(copy.querySelectorAll("[data-fade]"), {
        y: 28,
        autoAlpha: 0,
        duration: 1.2,
        ease: EASE.out,
        stagger: 0.09,
        delay: 0.5,
      });
    },
    { scope: ref, dependencies: [introDone] },
  );

  return (
    <section
      ref={ref}
      id="hero"
      data-3d-region
      aria-labelledby="hero-title"
      className="relative h-svh min-h-160 overflow-hidden"
    >
      {children}
    </section>
  );
}
