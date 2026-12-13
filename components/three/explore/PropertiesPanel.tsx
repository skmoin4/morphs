"use client";

import { useEffect, useRef } from "react";
import { properties as P } from "@/lib/content";
import { useFinePointer } from "@/lib/hooks";
import { level1, useLevel1 } from "@/lib/level1";
import { ALL_VISIBLE, parseId, pickName, propertySheet, siblings } from "@/lib/properties";
import { useAppStore } from "@/lib/store";
import { visibleNow } from "./ExploreController";

/** The palette's heading, focused when it opens from the keyboard ("Inspect elements"). */
export const PROPERTIES_TITLE_ID = "explore-properties-title";

/** Opens the palette on the first element of a system and moves focus into it. */
export function inspect(pick: string | null) {
  if (!pick) return;
  useAppStore.getState().select(pick);
  requestAnimationFrame(() => document.getElementById(PROPERTIES_TITLE_ID)?.focus({ preventScroll: true }));
}

/** Tag swatch per category, like the small icon in Revit's type selector. */
const SWATCH: Record<string, string> = {
  "duct-main": "#1BA3E0",
  "duct-branch": "#1BA3E0",
  diffuser: "#1BA3E0",
  "sp-main": "#FF4D4D",
  "sp-branch": "#FF4D4D",
  head: "#FF4D4D",
  hanger: "#9FB3C1",
  tray: "#FFB547",
  fixture: "#FFB547",
  wire: "#FFB547",
};

/**
 * Revit-style Properties palette for the element picked on Level 1 (click
 * or tap in the 3D or on the plan; "Inspect elements" from the keyboard).
 * Type selector, then the parameters grouped as Revit groups them, measured
 * from the demo model (lib/properties.ts). Previous / next walk the other
 * elements of the same kind, so every element is reachable without a pointer.
 * Left on landscape screens (the plugin panel is on the right), under the
 * top bar on portrait.
 */
export function PropertiesPanel() {
  const selected = useAppStore((s) => s.selected);
  const select = useAppStore((s) => s.select);
  const L = useLevel1();
  const sheet = selected ? propertySheet(L, selected) : null;

  // The element went away (its system was cleared, or a rule removed it): close.
  useEffect(() => {
    if (selected && !sheet) select(null);
  }, [selected, sheet, select]);

  if (!selected || !sheet) return null;
  const drawn = siblings(L, selected, visibleNow());
  // Picked while its system is still being placed: walk the whole new layout.
  const list = drawn.includes(selected) ? drawn : siblings(L, selected, ALL_VISIBLE);
  const at = list.indexOf(selected);
  const step = (d: 1 | -1) => {
    if (list.length < 2) return;
    select(list[(at + d + list.length) % list.length]);
  };
  const swatch = SWATCH[parseId(selected).kind] ?? "#6FE3FF";

  return (
    <section
      aria-labelledby={PROPERTIES_TITLE_ID}
      className="properties-panel glass absolute inset-x-3 top-16 z-10 flex max-h-[40svh] flex-col overflow-hidden rounded-2xl sm:inset-x-5 md:landscape:inset-x-auto md:landscape:top-24 md:landscape:left-6 md:landscape:max-h-[calc(100svh-12rem)] md:landscape:w-80 lg:landscape:left-8"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.04] py-1 pr-1 pl-3.5">
        <h3
          id={PROPERTIES_TITLE_ID}
          tabIndex={-1}
          className="font-mono text-[11px] tracking-[0.16em] text-white uppercase outline-none"
        >
          {P.title}
        </h3>
        <button
          type="button"
          onClick={() => select(null)}
          aria-label={P.close}
          className="grid size-11 place-items-center rounded-full text-steel-300 transition-colors hover:text-white"
        >
          <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>

      <div className="overflow-y-auto overscroll-contain">
        {/* Type selector */}
        <div className="flex items-center gap-3 border-b border-white/10 px-3.5 py-3">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/15 bg-ink-950/60"
          >
            <span className="size-3 rounded-sm" style={{ background: swatch, boxShadow: `0 0 10px ${swatch}` }} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{sheet.family}</p>
            <p className="truncate font-mono text-[11px] text-steel-300">{sheet.type}</p>
          </div>
        </div>

        {/* Which element, and the walk through its kind */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 py-1 pr-1 pl-3.5">
          <p aria-live="polite" className="min-w-0 font-mono text-[11px] leading-snug">
            <span className="block truncate text-white">{sheet.name}</span>
            <span className="text-steel-300">
              {sheet.category}
              {list.length > 1 && ` · ${P.position(at + 1, list.length)}`}
            </span>
          </p>
          {list.length > 1 && (
            <span className="flex shrink-0">
              <StepButton label={P.prev} d="M10 3L5 8l5 5" onClick={() => step(-1)} />
              <StepButton label={P.next} d="M6 3l5 5-5 5" onClick={() => step(1)} />
            </span>
          )}
        </div>

        {sheet.groups.map((g) => (
          <div key={g.title}>
            <p className="bg-white/[0.05] px-3.5 py-1 font-mono text-[10px] tracking-[0.14em] text-steel-300 uppercase">
              {g.title}
            </p>
            <dl className="divide-y divide-white/5 font-mono text-[11px]">
              {g.rows.map((r) => (
                <div key={r.label} className="grid grid-cols-[1fr_1.1fr] gap-3 px-3.5 py-1.5">
                  <dt className="text-steel-300">{r.label}</dt>
                  <dd className="text-white tabular-nums">{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        <p className="px-3.5 py-2 text-[10px] text-steel-300/70">{P.note}</p>
      </div>
    </section>
  );
}

function StepButton({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-11 place-items-center rounded-full text-steel-300 transition-colors hover:text-white"
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
        <path d={d} />
      </svg>
    </button>
  );
}

/**
 * The element under the mouse, named next to the pointer (mouse only: touch
 * has no hover). Positioned straight from pointer events, no React renders
 * per move.
 */
export function PickTooltip() {
  const hovered = useAppStore((s) => s.hovered);
  const kiosk = useAppStore((s) => s.kiosk);
  const fine = useFinePointer();
  const ref = useRef<HTMLDivElement>(null);
  const on = fine && !kiosk;

  useEffect(() => {
    if (!on) return;
    const move = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 18}px, 0)`;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [on]);

  const name = hovered ? pickName(level1(), hovered) : "";
  return (
    <div
      ref={ref}
      aria-hidden
      data-on={on && name !== ""}
      className="pick-tooltip pointer-events-none fixed top-0 left-0 z-20 rounded-full border border-cyan-300/40 bg-ink-900/85 px-3 py-1 font-mono text-[11px] whitespace-nowrap text-white backdrop-blur-md"
    >
      {name}
    </div>
  );
}
