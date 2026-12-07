import { gsap, ScrollTrigger } from "@/lib/gsap";

/** Share of a viewport the section scrolls out over while its scrim fades. */
const FADE_VIEWPORTS = 0.5;

/**
 * Stacked layouts (phones, portrait) darken the bottom of each stage section
 * for its copy. Scrolling out, that dark band would slide up the screen with a
 * hard edge against the next (clear) section, so it fades as the section leaves.
 * `pin` is the section's own pin, if it has one: the exit starts where it ends.
 */
export function fadeScrimOnExit(section: HTMLElement, pin?: ScrollTrigger) {
  const scrim = section.querySelector("[data-scrim]");
  if (!scrim) return;
  gsap.fromTo(
    scrim,
    { opacity: 1 },
    {
      opacity: 0,
      ease: "none",
      scrollTrigger: pin
        ? {
            trigger: section,
            start: () => pin.end,
            end: () => pin.end + window.innerHeight * FADE_VIEWPORTS,
            scrub: true,
            invalidateOnRefresh: true,
          }
        : {
            trigger: section,
            start: "bottom bottom",
            end: `bottom ${100 - FADE_VIEWPORTS * 100}%`,
            scrub: true,
          },
    },
  );
}
