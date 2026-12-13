"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { explore, phases, planView as planCopy, pluginById, pluginsSection, properties, type PluginId } from "@/lib/content";
import { useFinePointer } from "@/lib/hooks";
import { CHAPTER_ORDER } from "@/lib/journey";
import { useLevel1 } from "@/lib/level1";
import { demoStat } from "@/lib/mepSchedule";
import { isPlanPlugin } from "@/lib/plan";
import { firstOf } from "@/lib/properties";
import { useAppStore } from "@/lib/store";
import { PanelSchedule } from "@/components/ui/PanelSchedule";
import { goFloor, nextPlugin, setPlanView, visibleNow } from "./ExploreController";
import { inspect } from "./PropertiesPanel";
import { PackageTools } from "@/components/ui/PackageTools";
import { RunDialog } from "./RunDialog";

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
  const kiosk = useAppStore((s) => s.kiosk);
  const L = useLevel1();
  const fine = useFinePointer();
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
  const stat = !built[shown] ? null : demoStat(L, shown, { sprinkler: built.sprinkler, electrical: built.electrical });
  // Systems whose elements can be inspected once they are in the model.
  const inspectable = (shown === "sprinkler" || shown === "hangers" || shown === "electrical" || shown === "annotation") && built[shown];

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

      {plugin.toolPackage && <PackageTools pkg={plugin.toolPackage} className="mt-2" />}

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

      {isPlanPlugin(shown) && <ViewToggle />}

      <RunDialog id={shown} />

      {shown === "electrical" && <PanelSchedule className="mt-4" />}

      <p aria-live="polite" className="mt-4 min-h-[1.4em] font-mono text-[11px] text-white/75">
        {stat}
      </p>
      {inspectable && (
        <p className="mt-1 flex items-center gap-2 font-mono text-[11px] text-cyan-300/90">
          <span aria-hidden className="size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_var(--cyan-300)]" />
          {kiosk || !fine ? explore.pickTouchHint : explore.pickHint}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <PanelButton onClick={nextPlugin} accent>
          {explore.system.next}
          <span className="sr-only">: {next.name}</span>
          <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </PanelButton>
        {inspectable && (
          <PanelButton onClick={() => inspect(firstOf(L, shown === "annotation" ? "annotation" : shown, visibleNow()))}>
            <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.5">
              <path d="M2.5 2.5h11v11h-11zM5 6h6M5 8.5h6M5 11h3.5" />
            </svg>
            {properties.inspect}
          </PanelButton>
        )}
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

/** Plan drawing or 3D model, for the two plugins Revit users see in plan views. */
function ViewToggle() {
  const planView = useAppStore((s) => s.planView);
  const options = [
    {
      value: true,
      label: planCopy.toggle.plan,
      icon: "M2.5 2.5h11v11h-11zM2.5 7h6.5M9 2.5v11M9 10h4.5",
    },
    {
      value: false,
      label: planCopy.toggle.model,
      icon: "M8 1.5l5.5 3.2v6.6L8 14.5l-5.5-3.2V4.7zM8 8l5.5-3.3M8 8v6.5M8 8L2.5 4.7",
    },
  ];
  return (
    <div
      role="group"
      aria-label={planCopy.toggle.label}
      className="mt-4 inline-flex gap-1 rounded-full border border-white/15 bg-ink-950/40 p-1"
    >
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={planView === o.value}
          onClick={() => void setPlanView(o.value)}
          className="inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-steel-300 transition-colors duration-300 hover:text-white aria-pressed:bg-(--accent)/25 aria-pressed:text-white"
        >
          <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.5">
            <path d={o.icon} />
          </svg>
          {o.label}
        </button>
      ))}
    </div>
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
