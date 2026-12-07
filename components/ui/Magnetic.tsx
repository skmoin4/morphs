"use client";

import { useRef, type ReactNode } from "react";
import { EASE, gsap, useGSAP } from "@/lib/gsap";
import { FINE_POINTER_QUERY, REDUCED_MOTION_QUERY, matches } from "@/lib/hooks";

interface MagneticProps {
  children: ReactNode;
  /** How far the element follows the pointer, as a fraction of the offset. */
  strength?: number;
  className?: string;
}

/**
 * Pulls its child toward the pointer while hovered. Elements marked
 * `data-magnetic-inner` inside move a little further for a parallax feel.
 * Off for touch devices and reduced motion.
 */
export function Magnetic({ children, strength = 0.35, className = "" }: MagneticProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || !matches(FINE_POINTER_QUERY) || matches(REDUCED_MOTION_QUERY)) return;

      const inner = el.querySelector<HTMLElement>("[data-magnetic-inner]");
      const opts = { duration: 0.6, ease: "power3.out" };
      const x = gsap.quickTo(el, "x", opts);
      const y = gsap.quickTo(el, "y", opts);
      const ix = inner ? gsap.quickTo(inner, "x", opts) : null;
      const iy = inner ? gsap.quickTo(inner, "y", opts) : null;

      const onMove = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        x(dx * strength);
        y(dy * strength);
        ix?.(dx * strength * 0.4);
        iy?.(dy * strength * 0.4);
      };
      const onLeave = () => {
        const targets = inner ? [el, inner] : [el];
        gsap.to(targets, { x: 0, y: 0, duration: 0.9, ease: EASE.out, overwrite: true });
      };

      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", onLeave);
      return () => {
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerleave", onLeave);
      };
    },
    { scope: ref, dependencies: [strength] },
  );

  return (
    <span ref={ref} className={`inline-block will-change-transform ${className}`.trim()}>
      {children}
    </span>
  );
}
