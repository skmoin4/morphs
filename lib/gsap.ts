/**
 * GSAP setup. Import gsap and its plugins from here, never from "gsap" directly,
 * so registration happens exactly once at module level (CLAUDE.md §6).
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);
}

/** Motion defaults from CLAUDE.md §4. */
export const EASE = {
  inOut: "power3.inOut",
  out: "expo.out",
  pop: "back.out(2)",
} as const;

export { gsap, ScrollTrigger, SplitText, useGSAP };
