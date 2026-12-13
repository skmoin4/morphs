"use client";

import { hospital } from "@/lib/content";
import { useHospitalStore } from "@/lib/hospitalStore";

/**
 * Says what the opening build-up shows: the real frame from the project's
 * structural IFC rising, then the drawn facade wrapping it. Gone once the
 * tower is clad (the drag hint takes its place).
 */
export function IntroCaption() {
  const stage = useHospitalStore((s) => s.intro);
  // Only over the building as it opens: not once the visitor has moved on or taken the facade off.
  const away = useHospitalStore((s) => s.mode !== "overview" || s.ifc);
  if (stage === "done" || away) return null;
  const frame = stage === "frame";
  return (
    <p
      role="status"
      key={stage}
      className={`hospital-intro-caption pointer-events-none absolute top-[7.5rem] left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border bg-ink-900/70 px-4 py-2 font-mono text-[11px] tracking-[0.12em] whitespace-nowrap uppercase backdrop-blur-md sm:top-auto sm:bottom-28 ${
        frame ? "border-cyan-300/40 text-cyan-300" : "border-amber-400/40 text-amber-400"
      }`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${frame ? "bg-cyan-300" : "bg-amber-400"}`} />
      {frame ? hospital.intro.frame : hospital.intro.wrap}
    </p>
  );
}
