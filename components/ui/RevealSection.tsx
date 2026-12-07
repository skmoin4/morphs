"use client";

import { useRef, type ComponentProps } from "react";
import { EASE, gsap, SplitText, useGSAP } from "@/lib/gsap";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";

/** Plays once, as the element comes into view. */
const onEnter = (trigger: Element, start = "top 82%") => ({
  trigger,
  start,
  once: true,
});

/**
 * A <section> whose content reveals as it scrolls into view (CLAUDE.md §4):
 *   [data-split]       heading lines slide up through a mask (SplitText)
 *   [data-fade]        fades up, in document order
 *   [data-stagger]     its children enter one after another (cards)
 *   [data-count]       counts up to its number, keeping any suffix ("40+")
 *   [data-draw]        scales in along X (connector lines)
 * Server-rendered content stays readable without JS; nothing moves with
 * reduced motion. Hidden states use opacity, not autoAlpha, so links and form
 * fields stay in the Tab order; keyboard focus inside completes every reveal.
 */
export function RevealSection({ children, ...rest }: ComponentProps<"section">) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    (_, contextSafe) => {
      const root = ref.current;
      if (!root || !contextSafe || matches(REDUCED_MOTION_QUERY)) return;
      const tweens: gsap.core.Animation[] = [];
      // Set up only when the section is a screen away: keeps page load free of
      // work for content far below (SplitText + triggers for every section).
      const setup = contextSafe(() => reveal(root, tweens));
      const io = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          io.disconnect();
          setup();
        },
        { rootMargin: "100% 0px" },
      );
      io.observe(root);
      const onFocus = () => tweens.forEach((t) => t.progress(1));
      root.addEventListener("focusin", onFocus);
      return () => {
        io.disconnect();
        root.removeEventListener("focusin", onFocus);
      };
    },
    { scope: ref },
  );

  return (
    <section ref={ref} {...rest}>
      {children}
    </section>
  );
}

/** Builds every reveal inside `root` (see RevealSection), collecting the tweens in `tweens`. */
function reveal(root: HTMLElement, tweens: gsap.core.Animation[]) {
  const add = <T extends gsap.core.Animation>(tween: T) => {
    tweens.push(tween);
    return tween;
  };

  root.querySelectorAll<HTMLElement>("[data-split]").forEach((el) => {
    SplitText.create(el, {
      type: "lines",
      mask: "lines",
      linesClass: "split-line",
      autoSplit: true,
      onSplit: (self) =>
        add(
          gsap.from(self.lines, {
            yPercent: 115,
            duration: 1.2,
            ease: EASE.out,
            stagger: 0.08,
            scrollTrigger: onEnter(el),
          }),
        ),
    });
  });

  root.querySelectorAll<HTMLElement>("[data-fade]").forEach((el) => {
    add(
      gsap.from(el, {
        y: 24,
        opacity: 0,
        duration: 1,
        ease: EASE.out,
        delay: 0.15,
        scrollTrigger: onEnter(el),
      }),
    );
  });

  root.querySelectorAll<HTMLElement>("[data-stagger]").forEach((group) => {
    add(
      gsap.from(group.children, {
        y: 44,
        opacity: 0,
        duration: 1.1,
        ease: EASE.out,
        stagger: 0.12,
        scrollTrigger: onEnter(group, "top 85%"),
      }),
    );
  });

  root.querySelectorAll<HTMLElement>("[data-draw]").forEach((el) => {
    add(
      gsap.from(el, {
        scaleX: 0,
        duration: 1.6,
        ease: EASE.inOut,
        scrollTrigger: onEnter(el, "top 85%"),
      }),
    );
  });

  root.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    const text = el.textContent ?? "";
    const match = text.match(/^(\d+)(.*)$/);
    if (!match) return;
    const target = Number(match[1]);
    const suffix = match[2];
    const counter = { v: 0 };
    add(
      gsap.to(counter, {
        v: target,
        duration: 1.6,
        ease: "power2.out",
        scrollTrigger: onEnter(el, "top 90%"),
        onUpdate: () => {
          el.textContent = `${Math.round(counter.v)}${suffix}`;
        },
        onStart: () => {
          el.textContent = `0${suffix}`;
        },
      }),
    );
  });
}
