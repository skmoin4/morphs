"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { LEVELS, type LevelId } from "@/lib/hospital";
import { MEP_GROUPS, MEP_LEVELS, MEP_QUANTITIES, MEP_TOTALS, type MepGroup } from "@/lib/hospitalMep";
import {
  loadMepRuns,
  loadMepTable,
  mepElement,
  mepRunsNow,
  mepSystemOnLevel,
  stationsFor,
  type MepElementInfo,
  type MepLevelTable,
} from "@/lib/hospitalMepData";
import { useFinePointer } from "@/lib/hooks";
import { useHospitalStore, type MepDiscipline, type MepRef } from "@/lib/hospitalStore";

const copy = hospital.mep;
const fmt = (n: number) => Math.round(n).toLocaleString("en");
const levelName = (i: number) => (i < LEVELS.length ? LEVELS[i].short : "Roof");

const DISCIPLINES: readonly MepDiscipline[] = ["hvac", "plumbing", "logistics", "kitchen"];
const GROUPS_BY_DISCIPLINE = DISCIPLINES.map((d) => ({ id: d, groups: MEP_GROUPS.filter((g) => g.discipline === d) }));

/* ------------------------------------------------------------------ */
/* Data hooks                                                         */
/* ------------------------------------------------------------------ */

/** A level's element table (null while it loads). */
export function useMepTable(id: string | null): MepLevelTable | null {
  const [table, setTable] = useState<{ id: string; t: MepLevelTable } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    loadMepTable(id).then(
      (t) => live && setTable({ id, t }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [id]);
  return id && table?.id === id ? table.t : null;
}

/** True once the building's runs are decoded (the inside viewpoints are worked out from them). */
function useMepRunsReady(): boolean {
  const [ready, setReady] = useState(() => mepRunsNow() !== null);
  useEffect(() => {
    if (ready) return;
    let live = true;
    loadMepRuns().then(
      () => live && setReady(true),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [ready]);
  return ready;
}

/** The element a reference points at, with its table, or null. */
function useMepElement(ref: MepRef | null): { info: MepElementInfo; table: MepLevelTable } | null {
  const table = useMepTable(ref ? (MEP_LEVELS[ref.level]?.id ?? null) : null);
  if (!ref || !table) return null;
  const info = mepElement(table, ref.index);
  return info ? { info, table } : null;
}

/* ------------------------------------------------------------------ */
/* Group switches                                                     */
/* ------------------------------------------------------------------ */

function GroupChip({ group, meta, small }: { group: MepGroup; meta?: string; small?: boolean }) {
  const on = useHospitalStore((s) => s.mep[group.id] ?? true);
  const toggle = useHospitalStore((s) => s.toggleMep);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => toggle(group.id)}
      style={{ "--accent": group.color } as CSSProperties}
      className={`group inline-flex shrink-0 items-center rounded-full border border-white/12 font-medium ${small ? "min-h-8 gap-1.5 px-2.5 text-[11px]" : "min-h-10 gap-2 px-3 text-[12px] md:min-h-9"} whitespace-nowrap text-steel-300 transition-colors hover:text-white aria-pressed:border-(--accent)/55 aria-pressed:bg-(--accent)/12 aria-pressed:text-white`}
    >
      <span
        aria-hidden
        className="size-2.5 rounded-full border border-(--accent) bg-transparent group-aria-pressed:bg-(--accent) group-aria-pressed:shadow-[0_0_10px_var(--accent)]"
      />
      {group.label}
      {meta && <span className="font-mono text-[10px] text-steel-300/80 tabular-nums">{meta}</span>}
    </button>
  );
}

function DisciplineRow({
  id,
  groups,
  meta,
  stacked = false,
}: {
  id: MepDiscipline;
  groups: readonly MepGroup[];
  meta?: (g: MepGroup) => string | undefined;
  /** Narrow card: the discipline above its chips. */
  stacked?: boolean;
}) {
  const allOn = useHospitalStore((s) => groups.every((g) => s.mep[g.id] ?? true));
  const setDiscipline = useHospitalStore((s) => s.setMepDiscipline);
  if (!groups.length) return null;
  return (
    <div className={stacked ? "flex flex-col gap-1" : "flex items-center gap-2 max-md:gap-1.5"}>
      <button
        type="button"
        onClick={() => setDiscipline(id, !allOn)}
        aria-label={`${copy.disciplines[id]}: ${allOn ? copy.none : copy.all}`}
        className={`shrink-0 rounded-lg text-left font-mono text-[10px] leading-tight tracking-[0.1em] text-steel-300 uppercase transition-colors hover:text-white ${stacked ? "min-h-6" : "min-h-10 w-24 max-md:w-20"}`}
      >
        {copy.disciplines[id]}
      </button>
      <div className={`hospital-scroll flex min-w-0 gap-1.5 overflow-x-auto pb-0.5 ${stacked ? "flex-wrap" : "md:flex-wrap"}`}>
        {groups.map((g) => (
          <GroupChip key={g.id} group={g} meta={meta?.(g)} small={stacked} />
        ))}
      </div>
    </div>
  );
}

/** The fire, medical gas and electrical models have not come in: say so, never draw them as real. */
function Awaited() {
  return (
    <p className="mt-3 flex items-center gap-2 text-[12px] text-steel-300 max-md:mt-2 max-md:text-[11px]">
      <span aria-hidden className="size-2 rounded-full border border-dashed border-steel-300/70" />
      <span className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-amber-400 uppercase">{copy.awaited.label}</span>
      {copy.awaited.systems}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* MEP tab                                                            */
/* ------------------------------------------------------------------ */

/** Sits just above the bottom navigation. */
const ABOVE_NAV = "bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] sm:bottom-[calc(4.25rem+1rem)]";

/** MEP tab: what the converted models hold, and every group's switch. */
export function MepPanel() {
  const mode = useHospitalStore((s) => s.mode);
  const picked = useHospitalStore((s) => s.mepPick !== null);
  const fine = useFinePointer();
  if (mode !== "mep") return null;
  return (
    <section
      aria-labelledby="hospital-mep-title"
      className={`hospital-panel glass absolute inset-x-3 rounded-2xl p-4 sm:inset-x-6 sm:p-5 lg:inset-x-auto lg:left-8 lg:w-[44rem] ${ABOVE_NAV} ${picked ? "max-md:hidden" : ""}`}
    >
      <h2 id="hospital-mep-title" className="font-display text-base font-semibold sm:text-lg">
        {copy.title}
      </h2>
      <p className="mt-1 hidden text-xs leading-relaxed text-steel-300 sm:block">{fine ? copy.hint : copy.hintTouch}</p>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-y border-white/8 py-2.5 max-md:mt-2 max-md:gap-x-3 max-md:py-2">
        {(
          [
            [MEP_TOTALS.duct, copy.totals.duct],
            [MEP_TOTALS.pipe, copy.totals.pipe],
            [MEP_TOTALS.elements, copy.totals.elements],
          ] as const
        ).map(([value, label]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dd className="font-display text-lg font-semibold tabular-nums max-md:text-[15px]">{fmt(value)}</dd>
            <dt className="font-mono text-[10px] tracking-[0.06em] text-steel-300 uppercase">{label}</dt>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-col gap-1.5 max-md:hidden">
        {GROUPS_BY_DISCIPLINE.map((d) => (
          <DisciplineRow key={d.id} id={d.id} groups={d.groups} />
        ))}
      </div>
      {/* Phones: one scrolling row, so the building keeps the screen. */}
      <div className="hospital-scroll mt-3 flex gap-1.5 overflow-x-auto pb-0.5 md:hidden">
        {MEP_GROUPS.map((g) => (
          <GroupChip key={g.id} group={g} />
        ))}
      </div>
      <Awaited />
      <p className="mt-2 hidden font-mono text-[10px] tracking-[0.06em] text-steel-300/80 sm:block">{copy.source}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Opened floor: its services and the way inside                      */
/* ------------------------------------------------------------------ */

/** The real services of an opened floor (lengths from the model) and the inside viewpoints. */
export function FloorServices({ id, slim }: { id: LevelId; slim: string }) {
  const li = MEP_LEVELS.findIndex((l) => l.id === id);
  const q = MEP_QUANTITIES[li] ?? {};
  const present = GROUPS_BY_DISCIPLINE.map((d) => ({ id: d.id, groups: d.groups.filter((g) => q[g.id]) }));
  const meta = (g: MepGroup) => {
    const v = q[g.id];
    if (!v) return undefined;
    return v.length >= 1 ? `${fmt(v.length)} m` : `${fmt(v.items)}`;
  };
  return (
    <div className="mt-4 border-t border-white/8 pt-3 max-md:mt-3 max-md:border-0 max-md:pt-0">
      <InsideControls id={id} />
      <p className={`mt-3 font-mono text-[10px] tracking-[0.14em] text-steel-300/80 uppercase ${slim}`}>{hospital.info.services}</p>
      <div className={`mt-2 flex flex-col gap-2.5 ${slim}`}>
        {present.map((d) => (
          <DisciplineRow key={d.id} id={d.id} groups={d.groups} meta={meta} stacked />
        ))}
      </div>
    </div>
  );
}

function InsideControls({ id }: { id: LevelId }) {
  const ready = useMepRunsReady();
  const inside = useHospitalStore((s) => s.inside);
  const setInside = useHospitalStore((s) => s.setInside);
  const stations = ready ? stationsFor(id) : [];
  if (!stations.length) return null;
  const c = hospital.info.inside;
  if (inside === null) {
    return (
      <button
        type="button"
        onClick={() => setInside(0)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-300/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-300/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8Z" />
          <circle cx="8" cy="8" r="2" />
        </svg>
        {c.enter}
      </button>
    );
  }
  return (
    <div>
      <p className="hidden text-xs leading-relaxed text-steel-300 md:block">{c.hint}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 max-md:mt-0">
        <span className="sr-only">{c.label}</span>
        {stations.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={inside === i}
            aria-label={`${c.label} ${i + 1}`}
            onClick={() => setInside(i)}
            className="grid size-10 place-items-center rounded-full border border-white/15 font-mono text-[13px] text-steel-300 transition-colors hover:text-white aria-pressed:border-cyan-300/70 aria-pressed:bg-cyan-300/15 aria-pressed:text-white"
          >
            {i + 1}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setInside(null)}
          className="inline-flex min-h-10 items-center rounded-full border border-white/15 px-4 text-[13px] font-medium text-white transition-colors hover:border-morph-400"
        >
          {c.exit}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The picked element                                                 */
/* ------------------------------------------------------------------ */

/** What the clicked duct, pipe or unit is, and how much of its system is on this level. */
export function MepElementCard() {
  const pick = useHospitalStore((s) => s.mepPick);
  const clear = useHospitalStore((s) => s.setMepPick);
  const opened = useHospitalStore((s) => s.mode === "floors" && s.level !== null);
  const fine = useFinePointer();
  const found = useMepElement(pick);
  if (!pick || !found) return null;
  const { info, table } = found;
  const e = copy.element;
  const onLevel = info.inst >= 0 ? mepSystemOnLevel(table, info.inst) : null;
  return (
    <aside
      aria-labelledby="hospital-mep-element"
      aria-live="polite"
      style={{ "--accent": info.group.color } as CSSProperties}
      className={`hospital-panel glass absolute z-20 rounded-2xl p-4 max-md:inset-x-3 md:w-80 md:p-5 ${ABOVE_NAV} ${opened ? "md:left-6 lg:left-8" : "md:right-6 lg:right-8"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-(--accent) uppercase">
            <span aria-hidden className="size-2 rounded-full bg-(--accent) shadow-[0_0_8px_var(--accent)]" />
            {info.group.label} · {e.kinds[info.kind]}
          </p>
          <h2 id="hospital-mep-element" className="mt-1 font-display text-lg leading-snug font-semibold break-words">
            {info.label || e.kinds[info.kind]}
          </h2>
          {info.detail && <p className="mt-0.5 font-mono text-[12px] text-steel-300">{info.detail}</p>}
        </div>
        <button
          type="button"
          onClick={() => clear(null)}
          className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-white/15 px-3.5 text-[13px] font-medium text-white transition-colors hover:border-morph-400"
        >
          {e.clear}
        </button>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/8 pt-3">
        <div className="col-span-2 min-w-0">
          <dt className="font-mono text-[9px] tracking-[0.12em] text-steel-300/80 uppercase">{e.system}</dt>
          <dd className="truncate font-mono text-[13px] text-white">{info.system ?? e.noSystem}</dd>
        </div>
        <div>
          <dt className="font-mono text-[9px] tracking-[0.12em] text-steel-300/80 uppercase">{e.level}</dt>
          <dd className="font-mono text-[13px] text-white">{levelName(pick.level)}</dd>
        </div>
        {info.length > 0 && (
          <div>
            <dt className="font-mono text-[9px] tracking-[0.12em] text-steel-300/80 uppercase">{e.length}</dt>
            <dd className="font-mono text-[13px] text-white tabular-nums">{info.length.toFixed(2)} m</dd>
          </div>
        )}
      </dl>
      {onLevel && (
        <p className="mt-3 text-[12px] leading-relaxed text-steel-300">
          {e.onLevel}:{" "}
          <span className="font-mono text-white tabular-nums">
            {fmt(onLevel.elements)} {e.pieces}
            {onLevel.length >= 1 ? ` · ${fmt(onLevel.length)} m` : ""}
          </span>
        </p>
      )}
      <p className="mt-2 hidden font-mono text-[10px] tracking-[0.1em] text-steel-300/70 uppercase sm:block">
        {fine ? e.hint.mouse : e.hint.touch}
      </p>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Hover                                                              */
/* ------------------------------------------------------------------ */

/** The hovered piece, for the pointer card (HoverTip.tsx). */
export function MepTipBody({ hover }: { hover: MepRef }) {
  const found = useMepElement(hover);
  if (!found) return null;
  const { info } = found;
  return (
    <div className="glass max-w-72 min-w-48 rounded-xl px-4 py-3" style={{ "--accent": info.group.color } as CSSProperties}>
      <p className="flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] text-(--accent) uppercase">
        <span aria-hidden className="size-2 rounded-full bg-(--accent)" />
        {info.group.label} · {levelName(hover.level)}
      </p>
      <p className="mt-1 text-[14px] leading-snug font-semibold">{info.label || copy.element.kinds[info.kind]}</p>
      {(info.detail || info.length > 0) && (
        <p className="mt-0.5 font-mono text-[11px] text-steel-300">
          {[info.detail, info.length > 0 ? `${info.length.toFixed(1)} m` : ""].filter(Boolean).join(" · ")}
        </p>
      )}
      {info.system && <p className="mt-1 font-mono text-[11px] text-steel-300/80">{info.system}</p>}
    </div>
  );
}
