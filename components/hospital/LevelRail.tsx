"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { DETAILED_LEVELS, LEVELS, levelAccent, deptsOnLevel, type Zone } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";

const ZONES: readonly Zone[] = ["tower", "podium", "basement"];

/**
 * Floors tab: every level, top to bottom, like a lift panel. Pressing one
 * opens it (the floors above lift away); hovering lights it in the model,
 * and hovering a storey in the model lights its row here.
 */
export function LevelRail() {
  const mode = useHospitalStore((s) => s.mode);
  const level = useHospitalStore((s) => s.level);
  const hoverLevel = useHospitalStore((s) => s.hoverLevel);
  const openLevel = useHospitalStore((s) => s.openLevel);
  const setHoverLevel = useHospitalStore((s) => s.setHoverLevel);
  const list = useRef<HTMLDivElement>(null);

  // Keep the opened (or hovered-in-3D) level in view inside the scrolling rail.
  const focusId = level ?? hoverLevel;
  useEffect(() => {
    if (!focusId) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-level="${focusId}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [focusId]);

  if (mode !== "floors") return null;

  return (
    <nav
      aria-label={hospital.floors.railLabel}
      className="hospital-panel glass absolute z-10 rounded-2xl max-md:inset-x-3 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] max-md:p-2 md:top-24 md:right-6 md:bottom-[5.5rem] md:w-24 md:py-3 lg:right-8"
    >
      <div
        ref={list}
        className="hospital-scroll flex h-full gap-1 overflow-auto max-md:items-center md:flex-col md:px-2"
      >
        {ZONES.map((zone) => {
          const levels = LEVELS.filter((l) => l.zone === zone).toReversed();
          return (
            <div key={zone} className="flex shrink-0 gap-1 max-md:items-center md:flex-col">
              <p className="px-1 font-mono text-[9px] tracking-[0.16em] text-steel-300/80 uppercase max-md:[writing-mode:vertical-rl] max-md:rotate-180 md:pt-2 md:pb-1">
                {hospital.floors.zones[zone]}
              </p>
              {levels.map((l) => {
                const detailed = DETAILED_LEVELS.includes(l.id);
                const depts = deptsOnLevel(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    data-level={l.id}
                    aria-pressed={level === l.id}
                    aria-label={`${l.name}${depts.length ? `, ${depts.map((d) => hospital.departments.names[d.id]).join(", ")}` : ""}`}
                    data-hover={hoverLevel === l.id || undefined}
                    onClick={() => openLevel(level === l.id ? null : l.id)}
                    onPointerEnter={() => setHoverLevel(l.id)}
                    onPointerLeave={() => setHoverLevel(null)}
                    style={{ "--accent": levelAccent(l.id) } as CSSProperties}
                    className="relative flex min-h-9 min-w-12 shrink-0 items-center justify-between gap-1.5 rounded-lg px-2 font-mono text-xs text-steel-300 transition-colors hover:bg-white/8 hover:text-white aria-pressed:bg-morph-600 aria-pressed:text-white data-hover:bg-white/8 data-hover:text-white md:w-full"
                  >
                    {l.short}
                    <span className="flex items-center gap-1">
                      {detailed && (
                        <span aria-hidden className="size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_var(--cyan-300)]" />
                      )}
                      {depts.length > 0 && <span aria-hidden className="h-2.5 w-0.5 rounded-full bg-(--accent)" />}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
