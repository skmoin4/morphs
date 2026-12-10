"use client";

import { useEffect, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { levelById } from "@/lib/hospital";
import { JOURNEY, JOURNEY_STEP_SECONDS, STOP_POINTS, stepAccent } from "@/lib/hospitalJourney";
import { hospitalDom, hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";

/**
 * Plays the patient journey: moves on every few seconds until the visitor
 * takes a step or grabs the view (then it waits for them), stops on the
 * summary. The arrival cues the ambulance.
 */
export function useJourneyDriver() {
  const journey = useHospitalStore((s) => s.journey);
  const auto = useHospitalStore((s) => s.journeyAuto);
  const touring = useHospitalStore((s) => s.tour !== null);

  useEffect(() => {
    if (journey === 0) hospitalFrame.ambulanceCue = true;
  }, [journey]);

  useEffect(() => {
    if (journey === null || !auto || touring || journey >= JOURNEY.length - 1) return;
    const id = window.setTimeout(() => {
      const s = useHospitalStore.getState();
      if (s.journey === journey && s.journeyAuto) useHospitalStore.setState({ journey: journey + 1, arrived: false });
    }, JOURNEY_STEP_SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [journey, auto, touring]);
}

/** Small ambulance pictogram for the arrival stop. */
function AmbulanceIcon({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M2.5 16.5V7h11v9.5M13.5 10h4l3 3.5v3h-2M2.5 16.5h2M9.5 16.5h5M8 9.5v4M6 11.5h4M7 18a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM16.5 18a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" />
    </svg>
  );
}

function StepIcon({ index, className }: { index: number; className: string }) {
  const dept = JOURNEY[index].dept;
  return dept ? <DeptIcon id={dept} className={className} /> : <AmbulanceIcon className={className} />;
}

/** Stop labels pinned on the route (placed every frame by the scene's PatientJourney). */
export function JourneyLabels() {
  const journey = useHospitalStore((s) => s.journey);
  const setStep = useHospitalStore((s) => s.setJourneyStep);
  if (journey === null) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {JOURNEY.map((step, i) =>
        STOP_POINTS[i] ? (
          <button
            key={step.id}
            type="button"
            tabIndex={-1}
            ref={(el) => {
              hospitalDom.journey[i] = el;
            }}
            data-state="off"
            onClick={() => setStep(i)}
            style={{ "--accent": stepAccent(i) } as CSSProperties}
            className="hospital-jstop absolute top-0 left-0"
          >
            {i > 0 && <span className="hospital-jstop-num">{i}</span>}
            <StepIcon index={i} className="size-4 shrink-0 text-(--accent)" />
            <span className="whitespace-nowrap">{hospital.journey.stops[step.id].short}</span>
            {step.level && <span className="font-mono text-[10px] text-steel-300">{levelById(step.level).short}</span>}
          </button>
        ) : null,
      )}
    </div>
  );
}

/** Caption card of the journey: where the patient is, back / next, and the steps. */
export function JourneyCaption() {
  const journey = useHospitalStore((s) => s.journey);
  const touring = useHospitalStore((s) => s.tour !== null);
  const setStep = useHospitalStore((s) => s.setJourneyStep);
  const start = useHospitalStore((s) => s.startJourney);
  const stop = useHospitalStore((s) => s.stopJourney);
  if (journey === null || touring) return null;
  const step = JOURNEY[journey];
  const copy = hospital.journey.stops[step.id];
  const last = journey === JOURNEY.length - 1;
  return (
    <section
      aria-live="polite"
      aria-label={hospital.journey.label}
      style={{ "--accent": stepAccent(journey) } as CSSProperties}
      className="hospital-tour glass absolute bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.75rem)] left-3 z-20 w-[min(calc(100vw-1.5rem),26rem)] rounded-2xl p-5 sm:bottom-24 sm:left-6 lg:left-8"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="font-mono text-[11px] tracking-[0.16em] text-cyan-300 uppercase">
          {hospital.journey.label} · {journey + 1}/{JOURNEY.length}
        </p>
        <button
          type="button"
          onClick={stop}
          className="inline-flex min-h-9 items-center rounded-full border border-white/15 px-3 text-xs font-medium text-white transition-colors hover:border-morph-400"
        >
          {hospital.journey.close}
        </button>
      </div>
      <div key={step.id} className="hospital-tour-copy mt-3 flex gap-3">
        {!last && (
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-(--accent)/15 text-(--accent)">
            <StepIcon index={journey} className="size-5" />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="font-display text-xl leading-tight font-semibold sm:text-2xl">{copy.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-steel-300">{copy.body}</p>
        </div>
      </div>
      <ol className="mt-4 flex gap-1.5">
        {JOURNEY.map((s, i) => (
          <li key={s.id} className="flex-1">
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-label={hospital.journey.stops[s.id].title}
              aria-current={i === journey ? "step" : undefined}
              style={{ "--dot": stepAccent(i) } as CSSProperties}
              className="group block w-full py-2"
            >
              <span
                className={`block h-1 rounded-full transition-colors ${i <= journey ? "bg-(--dot)" : "bg-white/12 group-hover:bg-white/30"}`}
              />
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={journey === 0}
          onClick={() => setStep(journey - 1)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-steel-300 transition-colors hover:text-white disabled:opacity-30"
        >
          <span aria-hidden>←</span>
          {hospital.journey.back}
        </button>
        <button
          type="button"
          onClick={() => (last ? start(0) : setStep(journey + 1))}
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-morph-600 px-4 text-[13px] font-semibold transition-colors hover:bg-morph-400"
        >
          {last ? hospital.journey.replay : hospital.journey.next}
          <span aria-hidden>{last ? "↺" : "→"}</span>
        </button>
      </div>
      <p className="mt-3 hidden font-mono text-[10px] tracking-[0.06em] text-steel-300/80 sm:block">{hospital.journey.note}</p>
    </section>
  );
}

/** The way in, from the overview card. */
export function JourneyButton({ className = "" }: { className?: string }) {
  const start = useHospitalStore((s) => s.startJourney);
  return (
    <button
      type="button"
      onClick={() => start(0)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 px-4 text-sm font-semibold text-white transition-colors hover:border-red-500/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${className}`}
    >
      <AmbulanceIcon className="size-4 text-red-500" />
      {hospital.journey.start}
    </button>
  );
}
