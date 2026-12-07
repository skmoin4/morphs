"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { explore, phases, pluginById, pluginsSection, type PluginId } from "@/lib/content";
import { CHAPTER_ORDER } from "@/lib/journey";
import { hangerCount } from "@/lib/mep";
import { useAppStore } from "@/lib/store";
import { goFloor, nextPlugin, replayPlugin } from "./ExploreController";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Plugin panel in the "system" state: glass panel on the right on landscape
 * screens, bottom sheet on portrait. Slides out with the last plugin's
 * content still in it, so closing never flashes empty.
 */
export function SidePanel() {
  const state = useAppStore((s) => s.exploreState);
  const current = useAppStore((s) => s.currentPlugin);
  const built = useAppStore((s) => s.built);
  const tour = useAppStore((s) => s.tourActive);
  const openVideo = useAppStore((s) => s.openVideo);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Keep showing the last plugin while the panel slides out.
  const [shown, setShown] = useState<PluginId | null>(current);
  if (current && current !== shown) setShown(current);

  const open = state === "system" && current !== null;

  // A visitor who picked a plugin lands in its panel (not during the auto tour).
  useEffect(() => {
    if (open && !tour) headingRef.current?.focus({ preventScroll: true });
  }, [open, current, tour]);

  if (!shown) return null;
  const plugin = pluginById(shown);
  const index = CHAPTER_ORDER.indexOf(shown);
  const next = pluginById(CHAPTER_ORDER[(index + 1) % CHAPTER_ORDER.length]);
  const stat = !built[shown]
    ? null
    : shown === "hangers"
      ? pluginsSection.hangersStat(hangerCount({ sprinkler: built.sprinkler, electrical: built.electrical }))
      : plugin.demoStat;

  return (
    <section
      aria-labelledby="explore-panel-title"
      data-open={open}
      inert={!open}
      className="explore-panel glass absolute inset-x-3 bottom-3 max-h-[46svh] overflow-y-auto overscroll-contain rounded-3xl p-5 sm:inset-x-5 sm:p-6 md:landscape:inset-x-auto md:landscape:top-24 md:landscape:right-6 md:landscape:bottom-auto md:landscape:max-h-[calc(100svh-7.5rem)] md:landscape:w-104 md:landscape:p-7 lg:landscape:right-8"
      style={{ "--accent": plugin.accent.hex } as CSSProperties}
    >
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-white uppercase">
          <span aria-hidden className="size-2 rounded-full bg-(--accent) shadow-[0_0_12px_var(--accent)]" />
          {plugin.chip}
          <span className="text-steel-300">
            · {pad(index + 1)} / {pad(CHAPTER_ORDER.length)}
          </span>
        </span>
        <button
          type="button"
          onClick={goFloor}
          aria-label={explore.system.back}
          className="-mr-1 grid size-11 shrink-0 place-items-center rounded-full border border-white/15 transition-colors hover:border-(--accent)"
        >
          <svg aria-hidden viewBox="0 0 16 16" className="size-4 stroke-current" fill="none" strokeWidth="1.6">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>

      <h3
        ref={headingRef}
        id="explore-panel-title"
        tabIndex={-1}
        className="mt-3 text-2xl leading-tight font-semibold tracking-tight md:landscape:mt-5 md:landscape:text-3xl"
      >
        {plugin.name}
      </h3>
      <p className="mt-3 text-sm leading-relaxed text-steel-300 md:landscape:text-base">{plugin.summary}</p>
      {/* Phones: summary only, so the sheet stays short and its actions stay in view. */}
      <ul className="mt-4 grid gap-1.5 text-sm text-white/90 max-sm:hidden">
        {plugin.bullets.map((b) => (
          <li key={b} className="flex gap-2.5">
            <span aria-hidden className="mt-[0.55em] h-px w-3 shrink-0 bg-(--accent)" />
            {b}
          </li>
        ))}
      </ul>

      {shown === "electrical" && (
        <ul aria-label={explore.system.phasesLabel} className="mt-4 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-steel-300">
          {phases.map((ph) => (
            <li key={ph.id} className="flex items-center gap-1.5">
              <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: ph.hex }} />
              {ph.label}
            </li>
          ))}
        </ul>
      )}

      <p aria-live="polite" className="mt-4 min-h-[1.4em] font-mono text-[11px] text-white/75">
        {stat}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <PanelButton onClick={replayPlugin}>
          <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
            <path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" />
          </svg>
          {explore.system.replay}
        </PanelButton>
        <PanelButton onClick={nextPlugin} accent>
          {explore.system.next}
          <span className="sr-only">: {next.name}</span>
          <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </PanelButton>
        <PanelButton onClick={() => openVideo(shown)}>
          <svg aria-hidden viewBox="0 0 16 16" className="size-3 fill-current">
            <path d="M4 2.5v11l9-5.5z" />
          </svg>
          {pluginsSection.watchDemo}
        </PanelButton>
      </div>
      <p className="mt-4 hidden text-[11px] text-steel-300/70 md:landscape:block">{pluginsSection.sampleNote}</p>
    </section>
  );
}

function PanelButton({
  onClick,
  accent,
  children,
}: {
  onClick: () => void;
  accent?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-300 ${
        accent
          ? "border-(--accent) bg-(--accent)/15 text-white hover:bg-(--accent)/25"
          : "border-white/15 text-white hover:border-(--accent)"
      }`}
    >
      {children}
    </button>
  );
}
