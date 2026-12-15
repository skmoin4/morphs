"use client";

import type { CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { DETAILED_LEVELS, deptAccent, deptsOnLevel, levelById, levelIndex } from "@/lib/hospital";
import { hasInterior } from "@/lib/hospitalArchData";
import { formatQuantity, levelQuantities } from "@/lib/hospitalBuild";
import { useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";
import { FloorServices } from "./Mep";
import { FloorRooms, FloorViewSwitch } from "./Rooms";
import { ToolPanel } from "./Tools";

const formatElevation = (m: number) => `${m >= 0 ? "+" : "−"}${Math.abs(m).toFixed(2)} m`;

/**
 * The picked level (department or floor): what is on it, and the next step
 * (open it / back to the building). An opened floor shows its rooms (the
 * hotspots' list) or its services, and the MorphLab tools on the tools
 * floors. Standing in a room, the room card takes its place.
 */
export function InfoCard() {
  const mode = useHospitalStore((s) => s.mode);
  const id = useHospitalStore((s) => s.level);
  const openLevel = useHospitalStore((s) => s.openLevel);
  const floorView = useHospitalStore((s) => s.floorView);
  const inRoom = useHospitalStore((s) => s.space !== null);
  const pickDept = useHospitalStore((s) => s.pickDept);
  // Phones: a clinical layer takes the floor, so the services and tools step aside in the card.
  const layered = useHospitalStore((s) => s.layer !== null);
  // Larger screens: an open room data sheet takes this card's place (phones keep the slim card on top).
  const sheetOpen = useHospitalStore((s) => s.room !== null && s.layer !== null);
  // Phones, inside: the viewpoints only, so the view shows.
  const inside = useHospitalStore((s) => s.inside !== null);
  if (!id || (mode !== "floors" && mode !== "departments") || (mode === "floors" && inRoom)) return null;

  const level = levelById(id);
  const quantities = levelQuantities(id);
  const depts = deptsOnLevel(id);
  const detailed = DETAILED_LEVELS.includes(id);
  const opened = mode === "floors";
  const basement = levelIndex(id) < levelIndex("P0");
  // Phones, opened floor: only the level, the view switch and Back, so the plate shows.
  const slim = opened ? "max-md:hidden" : "";
  const interior = opened && hasInterior(id);
  const roomsView = interior && floorView === "rooms";

  return (
    <aside
      aria-labelledby="hospital-info-title"
      aria-live="polite"
      className={`hospital-panel glass hospital-scroll absolute z-10 rounded-2xl p-5 max-md:inset-x-3 max-md:top-20 max-md:p-4 md:top-24 md:max-h-[calc(100dvh-12rem)] md:w-80 md:overflow-y-auto ${opened ? "md:right-[8.5rem] lg:right-[9rem]" : "md:right-6 lg:right-8"} ${sheetOpen ? "md:hidden" : ""}`}
    >
      <p className="font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">{hospital.info.level}</p>
      <h2 id="hospital-info-title" className="mt-1 flex items-baseline gap-3">
        <span className="font-display text-3xl font-semibold">{level.short}</span>
        <span className="text-sm text-steel-300">{level.name}</span>
      </h2>
      <p className={`mt-1 font-mono text-[11px] text-steel-300/80 ${slim}`}>
        {hospital.info.elevation} {formatElevation(level.elevation)}
      </p>
      {interior && <FloorViewSwitch className="mt-3 max-md:mt-2" />}
      <dl
        className={`mt-3 grid grid-cols-3 gap-2 ${slim} ${opened && detailed ? "[@media(max-height:960px)]:hidden" : ""} ${roomsView ? "hidden" : ""}`}
      >
        {(
          [
            [hospital.info.quantities.concrete, `${formatQuantity(quantities.volume)} m³`],
            [hospital.info.quantities.slab, `${formatQuantity(quantities.area)} m²`],
            [hospital.info.quantities.columns, formatQuantity(quantities.columns)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="font-mono text-[9px] tracking-[0.12em] text-steel-300/80 uppercase">{label}</dt>
            <dd className="font-mono text-[13px] text-white tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className={`mt-4 border-t border-white/8 pt-3 ${slim} ${opened ? "[@media(max-height:960px)]:hidden" : ""}`}>
        <p className="font-mono text-[10px] tracking-[0.14em] text-steel-300/80 uppercase">{hospital.info.departments}</p>
        {depts.length ? (
          <ul className="mt-2 flex flex-col gap-1.5">
            {depts.map((d) => (
              <li
                key={d.id}
                className="flex items-center gap-2 text-sm"
                style={{ "--accent": deptAccent(d.id) } as CSSProperties}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-(--accent)/15 text-(--accent)">
                  <DeptIcon id={d.id} className="size-4" />
                </span>
                {hospital.departments.names[d.id]}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-steel-300">{hospital.info.noDepartment}</p>
        )}
      </div>

      {roomsView && !(layered && detailed) && <FloorRooms id={id} slim={slim} />}
      {opened && !roomsView && !(layered && detailed) && <FloorServices id={id} slim={slim} />}

      {detailed ? (
        <div
          className={`mt-4 rounded-xl border border-cyan-300/25 bg-cyan-300/6 p-3 ${opened ? "max-md:mt-3 max-md:border-0 max-md:bg-transparent max-md:p-0" : ""} ${opened && (layered || inside) ? "max-md:hidden" : ""}`}
        >
          <p className={`inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-cyan-300 uppercase ${slim}`}>
            <span aria-hidden className="size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_var(--cyan-300)]" />
            {hospital.info.detailed.badge}
          </p>
          {!opened && <p className="mt-1.5 text-xs leading-relaxed text-steel-300 max-md:hidden">{hospital.info.detailed.body}</p>}
          {opened && <ToolPanel id={id} />}
        </div>
      ) : (
        <p className="mt-4 text-xs leading-relaxed text-steel-300/90 max-md:hidden">{hospital.info.standard}</p>
      )}

      <div className={`mt-4 flex flex-wrap gap-2 ${opened ? "max-md:absolute max-md:top-3 max-md:right-3 max-md:mt-0" : ""}`}>
        {!opened && !basement && (
          <button
            type="button"
            onClick={() => openLevel(id)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-morph-600 px-5 text-sm font-semibold transition-colors hover:bg-morph-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            {hospital.info.open}
            <span aria-hidden>→</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => (opened ? openLevel(null) : pickDept(null))}
          className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-5 text-sm font-medium text-white transition-colors hover:border-morph-400"
        >
          {hospital.info.close}
        </button>
      </div>
    </aside>
  );
}
