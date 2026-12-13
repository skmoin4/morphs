"use client";

import type { CSSProperties } from "react";
import { hospital } from "@/lib/content";
import {
  DEPARTMENTS,
  GROUP_ACCENT,
  GROUP_ORDER,
  LEVELS,
  SYSTEM_COLOR,
  SYSTEM_ORDER,
} from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";
import { JourneyButton } from "./Journey";

/** Sits just above the bottom navigation. */
const ABOVE_NAV = "bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] sm:bottom-[calc(4.25rem+1rem)]";

/** Overview tab: what the model holds, counted from the data, and the way in. */
export function OverviewCard() {
  const mode = useHospitalStore((s) => s.mode);
  const setMode = useHospitalStore((s) => s.setMode);
  const journey = useHospitalStore((s) => s.journey);
  const ifc = useHospitalStore((s) => s.ifc);
  if (mode !== "overview" || journey !== null) return null;
  const stats = [
    { value: LEVELS.length, label: hospital.overview.stats.levels },
    { value: DEPARTMENTS.length, label: hospital.overview.stats.departments },
    { value: SYSTEM_ORDER.length, label: hospital.overview.stats.systems },
  ];
  return (
    <section
      aria-labelledby="hospital-overview-title"
      className={`hospital-panel glass absolute left-4 w-[min(92vw,24rem)] rounded-2xl p-5 sm:left-6 sm:p-6 lg:left-8 ${ABOVE_NAV}`}
    >
      <h2 id="hospital-overview-title" className="font-display text-lg leading-snug font-semibold sm:text-xl">
        {hospital.overview.title}
      </h2>
      <p className="mt-2 hidden text-sm leading-relaxed text-steel-300 sm:block">{hospital.overview.body}</p>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-white/8 pt-4">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="sr-only">{s.label}</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums">{s.value}</dd>
            <dd aria-hidden className="font-mono text-[9px] leading-tight tracking-[0.06em] break-words text-steel-300 uppercase">
              {s.label}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("departments")}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-morph-600 px-5 text-sm font-semibold transition-colors hover:bg-morph-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          {hospital.overview.cta}
          <span aria-hidden>→</span>
        </button>
        <JourneyButton />
        <IfcToggle />
      </div>
      {ifc && <p className="mt-3 text-xs leading-relaxed text-cyan-300">{hospital.overview.ifc.on}</p>}
    </section>
  );
}

/** Overview: takes the drawn facade off so the real structural IFC stands alone (and back). */
function IfcToggle() {
  const ifc = useHospitalStore((s) => s.ifc);
  const setIfc = useHospitalStore((s) => s.setIfc);
  return (
    <button
      type="button"
      aria-pressed={ifc}
      onClick={() => setIfc(!ifc)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
        ifc
          ? "border-cyan-300/70 bg-cyan-300/15 text-cyan-300"
          : "border-white/15 text-white hover:border-cyan-300/60 hover:text-cyan-300"
      }`}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path d="M4 20V8l8-4 8 4v12M4 14h16M4 8h16M9 20V8m6 12V8" />
      </svg>
      {hospital.overview.ifc.label}
    </button>
  );
}

/** Departments tab: grouped like the reference app's category columns. Hover lights the floors. */
export function DepartmentsPanel() {
  const mode = useHospitalStore((s) => s.mode);
  const dept = useHospitalStore((s) => s.dept);
  const hoverDept = useHospitalStore((s) => s.hoverDept);
  const pickDept = useHospitalStore((s) => s.pickDept);
  const setHoverDept = useHospitalStore((s) => s.setHoverDept);
  if (mode !== "departments") return null;
  return (
    <section
      aria-labelledby="hospital-depts-title"
      className={`hospital-panel glass absolute inset-x-3 rounded-2xl p-4 sm:inset-x-6 sm:p-5 lg:inset-x-8 ${ABOVE_NAV}`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="hospital-depts-title" className="font-display text-base font-semibold sm:text-lg">
          {hospital.departments.title}
        </h2>
        <p className="hidden text-xs text-steel-300 md:block">{hospital.departments.hint}</p>
      </div>
      <div className="hospital-scroll mt-3 flex gap-4 overflow-x-auto pb-1 max-lg:mask-[linear-gradient(90deg,#000_82%,transparent)] lg:grid lg:grid-cols-5 lg:overflow-visible">
        {GROUP_ORDER.map((group) => (
          <div
            key={group}
            className="min-w-[12.5rem] shrink-0 lg:min-w-0"
            style={{ "--accent": GROUP_ACCENT[group] } as CSSProperties}
          >
            <h3 className="flex items-center gap-2 border-b border-white/10 pb-2 font-mono text-[11px] tracking-[0.14em] text-white uppercase">
              <span aria-hidden className="h-3 w-1 rounded-full bg-(--accent)" />
              {hospital.departments.groups[group]}
            </h3>
            <ul className="mt-1.5 flex flex-col">
              {DEPARTMENTS.filter((d) => d.group === group).map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    aria-pressed={dept === d.id}
                    onClick={() => pickDept(dept === d.id ? null : d.id)}
                    onPointerEnter={() => setHoverDept(d.id)}
                    onPointerLeave={() => hoverDept === d.id && setHoverDept(null)}
                    onFocus={() => setHoverDept(d.id)}
                    onBlur={() => setHoverDept(null)}
                    className="flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-[13px] text-steel-300 transition-colors hover:bg-white/6 hover:text-white aria-pressed:bg-(--accent)/15 aria-pressed:text-white"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <DeptIcon id={d.id} className="size-4 shrink-0 text-(--accent)" />
                      <span className="truncate">{hospital.departments.names[d.id]}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-steel-300/80">
                      {d.levels.length > 2 ? `${d.levels[0]}–${d.levels[d.levels.length - 1]}` : d.levels.join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** MEP tab: switch each system's schematic on and off. */
export function MepPanel() {
  const mode = useHospitalStore((s) => s.mode);
  const systems = useHospitalStore((s) => s.systems);
  const toggle = useHospitalStore((s) => s.toggleSystem);
  if (mode !== "mep") return null;
  return <SystemToggles systems={systems} toggle={toggle} className={`absolute inset-x-3 sm:inset-x-6 lg:inset-x-auto lg:left-8 lg:w-[44rem] ${ABOVE_NAV}`} />;
}

/** System switches, shared by the MEP tab and the opened detailed floor. */
export function SystemToggles({
  systems,
  toggle,
  className = "",
  compact = false,
}: {
  systems: Record<(typeof SYSTEM_ORDER)[number], boolean>;
  toggle: (id: (typeof SYSTEM_ORDER)[number]) => void;
  className?: string;
  compact?: boolean;
}) {
  return (
    <section
      aria-labelledby={compact ? undefined : "hospital-mep-title"}
      aria-label={compact ? hospital.mep.title : undefined}
      className={`hospital-panel ${compact ? "" : "glass rounded-2xl p-4 sm:p-5"} ${className}`}
    >
      {!compact && (
        <>
          <h2 id="hospital-mep-title" className="font-display text-base font-semibold sm:text-lg">
            {hospital.mep.title}
          </h2>
          <p className="mt-1 hidden text-xs text-steel-300 sm:block">{hospital.mep.hint}</p>
        </>
      )}
      <ul className={`hospital-scroll flex gap-2 overflow-x-auto ${compact ? "pb-0.5 md:flex-wrap" : "mt-3 pb-1"}`}>
        {SYSTEM_ORDER.map((id) => (
          <li key={id} className="shrink-0">
            <button
              type="button"
              aria-pressed={systems[id]}
              onClick={() => toggle(id)}
              style={{ "--accent": SYSTEM_COLOR[id] } as CSSProperties}
              className="group inline-flex min-h-10 items-center gap-2 rounded-full border border-white/12 px-3.5 text-[13px] font-medium text-steel-300 transition-colors hover:text-white aria-pressed:border-(--accent)/60 aria-pressed:bg-(--accent)/12 aria-pressed:text-white"
            >
              <span
                aria-hidden
                className="size-2.5 rounded-full border border-(--accent) bg-transparent group-aria-pressed:bg-(--accent) group-aria-pressed:shadow-[0_0_10px_var(--accent)]"
              />
              {hospital.mep.systems[id]}
            </button>
          </li>
        ))}
      </ul>
      {!compact && <p className="mt-3 font-mono text-[10px] tracking-[0.06em] text-steel-300/80">{hospital.mep.schematic}</p>}
    </section>
  );
}
