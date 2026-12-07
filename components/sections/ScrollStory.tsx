"use client";

import { useRef } from "react";
import { story } from "@/lib/content";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { MOBILE_QUERY, REDUCED_MOTION_QUERY, STACKED_LAYOUT_QUERY } from "@/lib/hooks";
import { PIN } from "@/lib/journey";
import { stageFrame } from "@/lib/stage";
import { fadeScrimOnExit } from "./scrimExit";

/**
 * Signature moment (CLAUDE.md §5.3): pinned and scrubbed. Scroll takes the
 * camera from the hero into an exploded axonometric of the four storeys, then
 * lifts the floors above Level 1 away and settles above its ceiling.
 * The 3D side reads stageFrame.storyProgress (see ScrollDriver).
 */
export function ScrollStory() {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const capA = el.querySelector("[data-cap=a]");
      const capB = el.querySelector("[data-cap=b]");
      const setProgress = (p: number) => {
        stageFrame.storyProgress = p;
      };
      const mm = gsap.matchMedia();

      // "all" keeps the callback running when neither query matches (gsap needs one true condition).
      mm.add(
        { all: "all", mobile: MOBILE_QUERY, reduce: REDUCED_MOTION_QUERY, stacked: STACKED_LAYOUT_QUERY },
        (ctx) => {
          const { mobile, reduce, stacked } = ctx.conditions as { mobile: boolean; reduce: boolean; stacked: boolean };
          if (reduce) {
            // No scrub: the section shows its end state as soon as it is reached.
            gsap.set([capA, capB], { autoAlpha: 1 });
            ScrollTrigger.create({
              trigger: el,
              start: "top 70%",
              onEnter: () => setProgress(1),
              onLeaveBack: () => setProgress(0),
            });
            if (stacked) fadeScrimOnExit(el);
            return;
          }
          const length = mobile ? PIN.story.mobile : PIN.story.desktop;
          const tl = gsap
            .timeline({
              defaults: { ease: "power2.inOut" },
              scrollTrigger: {
                trigger: el,
                start: "top top",
                end: () => `+=${window.innerHeight * length}`,
                pin: true,
                scrub: true,
                invalidateOnRefresh: true,
                onUpdate: (self) => setProgress(self.progress),
              },
            })
            .to(capA, { autoAlpha: 0, y: -24, duration: 0.08 }, 0.36)
            .fromTo(capB, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.1 }, 0.56)
            // No fade-out: the Level 1 caption scrolls away with the section while the next one comes in.
            .set({}, {}, 1);
          if (stacked) fadeScrimOnExit(el, tl.scrollTrigger);
        },
      );
      return () => {
        mm.revert();
        setProgress(0);
      };
    },
    { scope: ref },
  );

  return (
    <section ref={ref} aria-labelledby="story-title" data-no-3d className="relative h-svh overflow-hidden">
      <div aria-hidden data-scrim className="stage-scrim pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex h-full max-w-7xl items-end px-5 pb-14 md:px-8 md:landscape:items-center md:landscape:pb-0">
        <div className="grid max-w-120 motion-reduce:gap-10">
          <div data-cap="a" className="[grid-area:1/1]">
            <p className="mb-4 font-mono text-[11px] tracking-[0.22em] text-morph-400 uppercase md:text-xs">
              {story.eyebrow}
            </p>
            <h2 id="story-title" className="text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl">
              {story.title}
            </h2>
            <p className="mt-5 text-base leading-relaxed text-steel-300 md:text-lg">{story.lead}</p>
          </div>
          <div data-cap="b" className="invisible [grid-area:1/1] motion-reduce:visible motion-reduce:[grid-area:2/1]">
            <h3 className="text-3xl leading-[1.08] font-semibold tracking-tight md:text-5xl">{story.floorTitle}</h3>
            <p className="mt-5 text-base leading-relaxed text-steel-300 md:text-lg">{story.floorText}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
