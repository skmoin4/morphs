"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { explore, pluginById } from "@/lib/content";
import { exploreDom } from "@/lib/explore";
import { useFinePointer, useIsMobile } from "@/lib/hooks";
import { CHAPTER_ORDER } from "@/lib/journey";
import { useAppStore } from "@/lib/store";
import { exitExplore, focusPlugin, goExterior, goFloor, toggleTour } from "./ExploreController";

const glassButton =
  "inline-flex min-h-11 items-center gap-2.5 rounded-full border border-white/12 bg-ink-800/70 px-5 text-sm font-medium text-white backdrop-blur-xl transition-colors duration-300 hover:border-(--accent,var(--morph-400)) focus-visible:border-morph-400";

/**
 * Explore HUD: breadcrumbs, state title, the HTML twin of every 3D action
 * (keyboard / screen reader path), auto tour and exit.
 */
export function HUD() {
  const state = useAppStore((s) => s.exploreState);
  const current = useAppStore((s) => s.currentPlugin);
  const arrived = useAppStore((s) => s.arrived);
  const tour = useAppStore((s) => s.tourActive);
  const kiosk = useAppStore((s) => s.kiosk);
  const picked = useAppStore((s) => s.selected !== null);
  const fine = useFinePointer();
  const isMobile = useIsMobile();
  const titleRef = useRef<HTMLHeadingElement>(null);

  // When the control that had focus disappears with the state change, keep focus in the explorer.
  useEffect(() => {
    const active = document.activeElement;
    const lost = !active || active === document.body || !active.isConnected || active.closest("[inert]") !== null;
    if (lost) titleRef.current?.focus({ preventScroll: true });
  }, [state]);

  const copy = state === "exterior" ? explore.exterior : explore.floor;
  // Touch screens (and the kiosk, a touch overlay that may report a mouse) say "tap".
  const touchCopy = kiosk || !fine;
  const sub = state === "exterior" && touchCopy ? explore.exterior.touchSub : copy.sub;
  const showTitle = state !== "system";
  // The Properties palette opens where the floor title sits: the title steps aside (still read out).
  const titleOnScreen = showTitle && !picked;

  return (
    <>
      {/* Top: where you are, and the two global controls. */}
      <div className="explore-hud-top pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-5 md:px-8">
        <div className="pointer-events-auto min-w-0 max-w-md flex-1">
          <nav aria-label={explore.crumbsLabel}>
            <ol className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">
              <Crumb label={explore.exterior.crumb} current={state === "exterior"} onClick={goExterior} />
              {state !== "exterior" && (
                <Crumb label={explore.floor.crumb} current={state === "floor"} onClick={goFloor} />
              )}
              {/* Phones: the panel already names the plugin, keep the trail on one line. */}
              {state === "system" && current && !isMobile && (
                <Crumb label={pluginById(current).name} current onClick={() => {}} />
              )}
            </ol>
          </nav>
          <h2
            ref={titleRef}
            id="explore-title"
            tabIndex={-1}
            className={
              titleOnScreen
                ? "mt-3 text-xl leading-tight font-semibold tracking-tight sm:text-3xl"
                : "sr-only"
            }
          >
            {showTitle ? copy.title : explore.dialogLabel}
          </h2>
          {titleOnScreen && (
            <p className="mt-2 hidden max-w-[38ch] text-sm leading-relaxed text-steel-300 sm:block">{sub}</p>
          )}
        </div>
        <div className="pointer-events-auto flex shrink-0 gap-2">
          <button
            type="button"
            data-tour-toggle
            aria-pressed={tour}
            onClick={toggleTour}
            className={`${glassButton} px-4 max-sm:size-11 max-sm:justify-center max-sm:px-0`}
          >
            <span
              aria-hidden
              className={`size-2 rounded-full max-sm:hidden ${tour ? "animate-pulse bg-cyan-300 shadow-[0_0_10px_var(--cyan-300)]" : "bg-steel-300/60"}`}
            />
            <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-current sm:hidden">
              {tour ? <path d="M4 3h3v10H4zM9 3h3v10H9z" /> : <path d="M4 2.5v11l9-5.5z" />}
            </svg>
            <span className="max-sm:sr-only">{tour ? explore.stopTour : explore.autoTour}</span>
          </button>
          {/* The kiosk has nowhere to exit to. */}
          {!kiosk && (
            <button type="button" onClick={exitExplore} className={`${glassButton} px-4 max-sm:size-11 max-sm:justify-center max-sm:px-0`}>
              <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
              <span className="max-sm:sr-only">{explore.exit}</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom: the actions for this state. In "system" the panel carries them. */}
      <div className="explore-hud-bottom pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-3 px-4 pb-4 sm:px-6 sm:pb-6 md:px-8">
        {state === "exterior" && (
          <>
            <p
              aria-hidden
              className={`rounded-full border border-white/10 bg-ink-900/60 px-4 py-2 font-mono text-[11px] tracking-[0.14em] text-steel-300 uppercase backdrop-blur-md transition-opacity duration-700 ${arrived ? "opacity-100" : "opacity-0"}`}
            >
              {touchCopy ? explore.touchHint : explore.hint}
            </p>
            <button
              type="button"
              onClick={goFloor}
              className="pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-morph-600 px-6 font-medium text-white shadow-[0_8px_32px_-8px_rgba(27,163,224,0.65)] transition-colors hover:bg-morph-400"
            >
              {explore.exterior.cta}
            </button>
          </>
        )}
        {state === "floor" && (
          <ul aria-label={explore.pluginsLabel} className="pointer-events-auto flex flex-wrap gap-2">
            {CHAPTER_ORDER.map((id) => {
              const p = pluginById(id);
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => focusPlugin(id)}
                    className={glassButton}
                    style={{ "--accent": p.accent.hex } as CSSProperties}
                  >
                    <span aria-hidden className="size-2 rounded-full bg-(--accent) shadow-[0_0_10px_var(--accent)]" />
                    {p.name}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {state === "system" && (
          <button type="button" onClick={goFloor} className={`${glassButton} max-md:hidden md:portrait:hidden`}>
            <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.6">
              <path d="M10 3L5 8l5 5" />
            </svg>
            {explore.system.back}
          </button>
        )}
      </div>
    </>
  );
}

function Crumb({ label, current, onClick }: { label: string; current: boolean; onClick: () => void }) {
  return (
    <li className="flex items-center gap-1.5 after:text-white/25 after:content-['/'] last:after:content-none">
      {current ? (
        <span aria-current="location" className="text-white">
          {label}
        </span>
      ) : (
        <button
          type="button"
          onClick={onClick}
          className="-my-2 inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-cyan-300 hover:underline"
        >
          {label}
        </button>
      )}
    </li>
  );
}

/**
 * Pulsing 3D hotspots on Level 1 (positioned each frame by three/explore/
 * Hotspots). Pointer-only shortcuts: the HUD buttons above are the
 * accessible twins, so these stay out of the tab order.
 */
export function HotspotButtons() {
  const state = useAppStore((s) => s.exploreState);
  const arrived = useAppStore((s) => s.arrived);
  const on = state === "floor" && arrived;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {CHAPTER_ORDER.map((id, i) => {
        const p = pluginById(id);
        return (
          <div
            key={id}
            ref={(el) => {
              exploreDom.hotspots[id] = el;
            }}
            className="absolute top-0 left-0 will-change-transform"
          >
            <button
              type="button"
              tabIndex={-1}
              onClick={() => focusPlugin(id)}
              data-on={on}
              className="hotspot"
              style={{ "--accent": p.accent.hex, "--delay": `${on ? 80 + i * 90 : 0}ms` } as CSSProperties}
            >
              <i />
              <span>{p.name}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
