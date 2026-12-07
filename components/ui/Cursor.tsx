"use client";

import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";
import { REDUCED_MOTION_QUERY, matches, useFinePointer } from "@/lib/hooks";
import { useAppStore } from "@/lib/store";

const INTERACTIVE =
  'a[href], button:not(:disabled), [role="button"], label, summary, select, input[type="checkbox"], input[type="radio"], input[type="submit"], [data-cursor="hover"]';

/** Custom dot + ring cursor. Rendered only for fine pointers (hidden on touch). */
export function Cursor() {
  const fine = useFinePointer();
  return fine ? <CursorInner /> : null;
}

function CursorInner() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dot = dotRef.current;
    const ring = ringRef.current;
    if (!dot || !ring) return;

    const root = document.documentElement;
    root.classList.add("has-custom-cursor");

    const reduced = matches(REDUCED_MOTION_QUERY);
    const dx = gsap.quickTo(dot, "x", { duration: reduced ? 0 : 0.12, ease: "power3.out" });
    const dy = gsap.quickTo(dot, "y", { duration: reduced ? 0 : 0.12, ease: "power3.out" });
    const rx = gsap.quickTo(ring, "x", { duration: reduced ? 0 : 0.45, ease: "power3.out" });
    const ry = gsap.quickTo(ring, "y", { duration: reduced ? 0 : 0.45, ease: "power3.out" });

    let domHover = false;
    // 3D hover only counts while the pointer is over a 3D area (stale R3F hover
    // state can linger after a View scrolls away without the pointer moving).
    let over3d = false;
    let last: { x: number; y: number } | null = null;

    const sync = () =>
      root.classList.toggle(
        "cursor-hover",
        domHover || (over3d && useAppStore.getState().hover3d),
      );

    const evaluate = (target: Element | null) => {
      domHover = target?.closest(INTERACTIVE) != null;
      over3d = target?.closest("[data-3d-region]") != null;
      sync();
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      root.classList.add("cursor-visible");
      last = { x: e.clientX, y: e.clientY };
      dx(e.clientX);
      dy(e.clientY);
      rx(e.clientX);
      ry(e.clientY);
      evaluate(e.target instanceof Element ? e.target : null);
    };

    // Content moves under a still pointer while scrolling: re-check what is below it.
    let scrollFrame = 0;
    const onScroll = () => {
      if (!last || scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        if (last) evaluate(document.elementFromPoint(last.x, last.y));
      });
    };
    const onLeave = () => root.classList.remove("cursor-visible");

    const unsubscribe = useAppStore.subscribe((s, prev) => {
      if (s.hover3d !== prev.hover3d) sync();
    });

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      unsubscribe();
      cancelAnimationFrame(scrollFrame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerleave", onLeave);
      root.classList.remove("has-custom-cursor", "cursor-visible", "cursor-hover");
    };
  }, []);

  return (
    <>
      <div ref={ringRef} className="cursor-ring" aria-hidden />
      <div ref={dotRef} className="cursor-dot" aria-hidden />
    </>
  );
}
