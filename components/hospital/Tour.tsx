"use client";

import { useEffect } from "react";
import { hospital } from "@/lib/content";
import { useHospitalStore } from "@/lib/hospitalStore";
import { TOUR } from "@/lib/hospitalTour";

/** A minute without input starts the tour (exhibition stand, unattended screens). */
const IDLE_MS = 60_000;

/**
 * Runs the guided tour: applies each stop, moves on when its time is up,
 * loops. Any input elsewhere on the page stops it (see HospitalApp). Also
 * starts it after a quiet minute (the kiosk resets to the building and shows
 * its attract layer).
 */
export function useTourDriver() {
  const tour = useHospitalStore((s) => s.tour);

  useEffect(() => {
    if (tour === null) return;
    const stop = TOUR[tour % TOUR.length];
    stop.apply();
    const st = useHospitalStore.getState();
    st.setTourStop(tour, stop.preset ? { key: stop.id, preset: stop.preset } : null);
    const id = window.setTimeout(() => {
      const s = useHospitalStore.getState();
      if (s.tour === tour) s.setTourStop((tour + 1) % TOUR.length, s.tourPreset);
    }, stop.seconds * 1000);
    return () => window.clearTimeout(id);
  }, [tour]);

  useEffect(() => {
    let last = performance.now();
    const seen = () => {
      last = performance.now();
    };
    const events = ["pointerdown", "pointermove", "wheel", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, seen, { passive: true }));
    const id = window.setInterval(() => {
      const s = useHospitalStore.getState();
      // A floor's walkthrough playing is the page in use, not idle.
      if (s.walkTour) last = performance.now();
      if (s.tour !== null || !s.sceneReady || performance.now() - last <= IDLE_MS) return;
      // The kiosk goes back to the whole building first (CLAUDE.md §5 idle reset).
      if (s.kiosk) s.startAttract();
      else s.startTour();
    }, 2000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, seen));
      window.clearInterval(id);
    };
  }, []);
}

/** Header button: start / stop the tour. */
export function TourButton() {
  const tour = useHospitalStore((s) => s.tour);
  const start = useHospitalStore((s) => s.startTour);
  const stop = useHospitalStore((s) => s.stopTour);
  const on = tour !== null;
  return (
    <button
      type="button"
      data-tour-keep
      aria-pressed={on}
      onClick={() => (on ? stop() : start())}
      className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-white/12 bg-ink-950/70 px-4 text-[13px] font-medium text-white backdrop-blur-xl transition-colors hover:border-morph-400 aria-pressed:border-cyan-300/60"
    >
      <span aria-hidden className="grid size-5 place-items-center rounded-full bg-morph-600 text-[9px]">
        {on ? "■" : "▶"}
      </span>
      {on ? hospital.tour.stop : hospital.tour.start}
    </button>
  );
}

/** Caption of the current stop, with progress for every stop. Replaces the panels while touring. */
export function TourCaption() {
  const tour = useHospitalStore((s) => s.tour);
  const stop = useHospitalStore((s) => s.stopTour);
  if (tour === null) return null;
  const index = tour % TOUR.length;
  const current = TOUR[index];
  const copy = hospital.tour.stops[current.id];
  return (
    <section
      data-tour-keep
      aria-live="polite"
      aria-label={hospital.tour.label}
      className="hospital-tour glass absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.75rem)] left-3 z-20 w-[min(calc(100vw-1.5rem),26rem)] rounded-2xl p-5 sm:bottom-24 sm:left-6 lg:left-8"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="font-mono text-[11px] tracking-[0.16em] text-cyan-300 uppercase">
          {hospital.tour.label} · {index + 1}/{TOUR.length}
        </p>
        <button
          type="button"
          onClick={stop}
          className="inline-flex min-h-9 items-center rounded-full border border-white/15 px-3 text-xs font-medium text-white transition-colors hover:border-morph-400"
        >
          {hospital.tour.stop}
        </button>
      </div>
      {/* Keyed by stop: the text slides in fresh each time. */}
      <div key={current.id} className="hospital-tour-copy">
        <h2 className="mt-3 font-display text-xl leading-tight font-semibold sm:text-2xl">{copy.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-steel-300">{copy.body}</p>
      </div>
      <ol className="mt-4 flex gap-1.5" aria-hidden>
        {TOUR.map((t, i) => (
          <li key={t.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/12">
            <span
              key={i === index ? `${t.id}-${tour}` : t.id}
              className="hospital-tour-bar block h-full rounded-full bg-cyan-300"
              data-state={i < index ? "done" : i === index ? "now" : "next"}
              style={{ animationDuration: `${t.seconds}s` }}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}
