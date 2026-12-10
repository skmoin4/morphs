"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import {
  buildFront,
  formatQuantity,
  GRADE_COLOR,
  GRADES,
  levelAtY,
  MODEL_EXTENT,
  planY,
  QUANTITY_TOTAL,
  quantitiesAt,
  sectionZ,
} from "@/lib/hospitalBuild";
import { hospitalFrame, useHospitalStore, type Cuts } from "@/lib/hospitalStore";

const copy = hospital.structure;
const ABOVE_NAV = "bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] sm:bottom-[calc(4.25rem+1rem)]";
const STEPS = 1000;

/** "FL12 · Tower frame" for a sequence progress. */
function stageLabel(t: number): string {
  const f = buildFront(t);
  const stage = copy.stages[f.zone];
  return f.id ? `${f.id} · ${stage}` : stage;
}

function cutLabel(axis: keyof Cuts, v: number): string {
  if (v <= 0.001) return copy.off;
  if (axis === "plan") return levelAtY(planY(v)) ?? copy.off;
  return `${Math.round(MODEL_EXTENT.z1 - sectionZ(v))} m`;
}

function PlayIcon({ state }: { state: "play" | "pause" | "replay" }) {
  if (state === "pause")
    return (
      <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
        <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
      </svg>
    );
  if (state === "replay")
    return (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
        <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  );
}

/**
 * The construction sequence: play / pause and a scrubber. The scene owns the
 * progress (hospitalFrame.build, advanced per frame); this follows it on its
 * own animation frame, never through React state.
 */
function Sequence() {
  const building = useHospitalStore((s) => s.building);
  const play = useHospitalStore((s) => s.playBuild);
  const pause = useHospitalStore((s) => s.pauseBuild);
  const scrub = useHospitalStore((s) => s.scrubBuild);
  const id = useId();
  const slider = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const [done, setDone] = useState(true);

  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = hospitalFrame.build;
      if (t === shown) return;
      shown = t;
      const el = slider.current;
      if (el) {
        el.value = String(Math.round(t * STEPS));
        el.style.setProperty("--fill", `${t * 100}%`);
        el.setAttribute("aria-valuetext", stageLabel(t));
      }
      if (readout.current) readout.current.textContent = stageLabel(t);
      setDone(t >= 1);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const state = building ? "pause" : done ? "replay" : "play";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-mono text-[10px] tracking-[0.14em] text-steel-300 uppercase">
          {copy.sequence}
        </label>
        <output ref={readout} htmlFor={id} className="truncate font-mono text-[11px] text-amber-400" aria-live="off" />
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <button
          type="button"
          onClick={building ? pause : play}
          aria-label={state === "pause" ? copy.pause : state === "replay" ? copy.replay : copy.play}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-amber-400/50 bg-amber-400/12 text-amber-400 transition-colors hover:bg-amber-400/25 hover:text-white"
        >
          <PlayIcon state={state} />
        </button>
        <input
          ref={slider}
          id={id}
          type="range"
          min={0}
          max={STEPS}
          step={1}
          defaultValue={STEPS}
          onChange={(e) => scrub(Number(e.target.value) / STEPS)}
          className="hospital-range hospital-range-warm min-w-0 flex-1"
          style={{ "--fill": "100%" } as CSSProperties}
        />
      </div>
    </div>
  );
}

const q = copy.quantities;
const scratch = quantitiesAt(1);
/** Grades the model has, in order (the legend and the bar). */
const SHOWN_GRADES = GRADES.map((g, i) => ({ g, i })).filter(({ i }) => QUANTITY_TOTAL.grades[i] > 0);
const gradeSummary = `${q.gradesLabel}: ${SHOWN_GRADES.map(({ g, i }) => `${q.grades[g]} ${formatQuantity(QUANTITY_TOTAL.grades[i])} m³`).join(", ")}`;

/**
 * Concrete in place, slab area, columns and beams, and the concrete by
 * grade, ticking up with the sequence (follows the scene on its own frame).
 */
function QuantityBlock() {
  const volume = useRef<HTMLSpanElement>(null);
  const area = useRef<HTMLElement>(null);
  const columns = useRef<HTMLElement>(null);
  const beams = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = hospitalFrame.buildShown;
      if (t === shown) return;
      shown = t;
      const now = quantitiesAt(t, scratch);
      if (volume.current) volume.current.textContent = formatQuantity(now.volume);
      if (area.current) area.current.textContent = `${formatQuantity(now.area)} m²`;
      if (columns.current) columns.current.textContent = formatQuantity(now.columnElements);
      if (beams.current) beams.current.textContent = formatQuantity(now.beams);
      bar.current?.querySelectorAll<HTMLElement>("[data-grade]").forEach((el) => {
        el.style.width = `${(now.grades[Number(el.dataset.grade)] / QUANTITY_TOTAL.volume) * 100}%`;
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div>
      <p className="font-mono text-[10px] tracking-[0.14em] text-steel-300 uppercase max-md:sr-only">{q.title}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span ref={volume} className="font-display text-2xl font-semibold tabular-nums">
          {formatQuantity(QUANTITY_TOTAL.volume)}
        </span>
        <span className="text-xs text-steel-300">m³ {q.concrete}</span>
        <span className="ml-auto font-mono text-[10px] whitespace-nowrap text-steel-300/80">
          {q.of(formatQuantity(QUANTITY_TOTAL.volume))}
        </span>
      </p>
      <div ref={bar} role="img" aria-label={gradeSummary} className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/8">
        {SHOWN_GRADES.map(({ g, i }) => (
          <span key={g} data-grade={i} className="h-full" style={{ background: GRADE_COLOR[g], width: "0%" }} />
        ))}
      </div>
      <ul aria-hidden className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-steel-300 max-sm:hidden">
        {SHOWN_GRADES.map(({ g }) => (
          <li key={g} className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ background: GRADE_COLOR[g] }} />
            {q.grades[g]}
          </li>
        ))}
      </ul>
      <dl className="mt-2.5 grid grid-cols-3 gap-2">
        {(
          [
            [q.slab, area, `${formatQuantity(QUANTITY_TOTAL.area)} m²`],
            [q.columns, columns, formatQuantity(QUANTITY_TOTAL.columnElements)],
            [q.beams, beams, formatQuantity(QUANTITY_TOTAL.beams)],
          ] as const
        ).map(([label, ref, initial]) => (
          <div key={label}>
            <dt className="font-mono text-[9px] tracking-[0.12em] text-steel-300/80 uppercase">{label}</dt>
            <dd ref={ref} className="font-mono text-[13px] text-white tabular-nums">
              {initial}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CutSlider({ axis }: { axis: keyof Cuts }) {
  const value = useHospitalStore((s) => s.cuts[axis]);
  const setCut = useHospitalStore((s) => s.setCut);
  const id = useId();
  const label = cutLabel(axis, value);
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="w-24 shrink-0 text-[13px] text-steel-300">
        {axis === "section" ? copy.section : copy.plan}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={STEPS}
        step={1}
        value={Math.round(value * STEPS)}
        aria-valuetext={label}
        onChange={(e) => setCut(axis, Number(e.target.value) / STEPS)}
        className="hospital-range min-w-0 flex-1"
        style={{ "--fill": `${value * 100}%` } as CSSProperties}
      />
      <output htmlFor={id} className="w-12 shrink-0 text-right font-mono text-[11px] text-cyan-300">
        {label}
      </output>
    </div>
  );
}

/** Structure tab: the IFC frame on its own, its construction sequence and the section box. */
export function StructurePanel() {
  const mode = useHospitalStore((s) => s.mode);
  const cut = useHospitalStore((s) => s.cuts.section > 0 || s.cuts.plan > 0);
  const setCut = useHospitalStore((s) => s.setCut);
  // Phones show one of the two lower blocks at a time, so the frame stays in view.
  const [pane, setPane] = useState<"quantities" | "cuts">("quantities");
  if (mode !== "structure") return null;
  const paneClass = (p: typeof pane) =>
    `mt-3 border-t border-white/8 pt-3 sm:mt-4 sm:pt-4 ${pane === p ? "" : "max-md:hidden"}`;
  return (
    <section
      aria-labelledby="hospital-structure-title"
      className={`hospital-panel glass absolute inset-x-3 rounded-2xl p-4 sm:inset-x-6 sm:p-5 md:right-auto md:w-[25rem] lg:left-8 ${ABOVE_NAV}`}
    >
      <h2 id="hospital-structure-title" className="font-display text-base font-semibold max-md:sr-only sm:text-lg">
        {copy.title}
      </h2>
      <p className="mt-1 hidden text-xs text-steel-300 sm:block">{copy.hint}</p>
      <div className="md:mt-4">
        <Sequence />
      </div>
      <div role="group" aria-label={copy.title} className="mt-3 flex gap-1 rounded-full bg-white/6 p-1 md:hidden">
        {(["quantities", "cuts"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pane === p}
            onClick={() => setPane(p)}
            className="min-h-9 flex-1 rounded-full text-xs font-medium text-steel-300 transition-colors aria-pressed:bg-white/12 aria-pressed:text-white"
          >
            {p === "quantities" ? copy.quantitiesTab : copy.cuts}
          </button>
        ))}
      </div>
      <div className={paneClass("quantities")}>
        <QuantityBlock />
      </div>
      <div className={paneClass("cuts")}>
        <div className="flex min-h-7 items-center justify-between gap-3">
          <p className="font-mono text-[10px] tracking-[0.14em] text-steel-300 uppercase">{copy.cuts}</p>
          {cut && (
            <button
              type="button"
              onClick={() => {
                setCut("section", 0);
                setCut("plan", 0);
              }}
              className="min-h-7 rounded-full px-2.5 text-[11px] font-medium text-cyan-300 transition-colors hover:bg-white/8 hover:text-white"
            >
              {copy.clear}
            </button>
          )}
        </div>
        <div className="mt-1 flex flex-col gap-1">
          <CutSlider axis="section" />
          <CutSlider axis="plan" />
        </div>
      </div>
      <p className="mt-3 font-mono text-[10px] tracking-[0.06em] text-steel-300/80 max-md:hidden">{copy.note}</p>
      <p className="mt-2.5 font-mono text-[10px] tracking-[0.04em] text-steel-300/80 md:hidden">{copy.noteShort}</p>
    </section>
  );
}
