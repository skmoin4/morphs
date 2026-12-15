"use client";

import type { CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { DETAILED_LEVELS, type LevelId } from "@/lib/hospital";
import {
  BRANCH_COLOR,
  CLINICAL_LAYERS,
  clinicalLayout,
  clinicalMarks,
  GAS_COLOR,
  GASES,
  PRESSURE_COLOR,
  RULES,
  ZONE_COLORS,
  type Branch,
  type ClinicalLayer,
  type ClinicalMark,
} from "@/lib/hospitalClinical";
import { useFinePointer } from "@/lib/hooks";
import { roomSheets } from "@/lib/hospitalRooms";
import { hospitalDom, useHospitalStore } from "@/lib/hospitalStore";

const copy = hospital.clinical;
/** Phones: above the level rail (which sits on the nav); larger screens: on the nav. */
const ABOVE_NAV = "bottom-[calc(9.25rem+env(safe-area-inset-bottom)+0.75rem)] md:bottom-[calc(4.25rem+1rem)]";
const ACCENT: Record<ClinicalLayer, string> = { pressure: PRESSURE_COLOR[2], gas: GAS_COLOR, power: BRANCH_COLOR.critical };
const BRANCHES: readonly Branch[] = ["critical", "lifeSafety", "equipment", "normal"];

/** What the layer shows on this floor, counted from the layout. */
function resultLine(id: LevelId, layer: ClinicalLayer): string {
  const layout = clinicalLayout(id);
  if (!layout) return "";
  const { pressure, gas, power } = layout.stats;
  if (layer === "pressure") {
    return pressure.or
      ? copy.result.theatres({ ...pressure, ach: RULES.or.ach ?? 0, oa: RULES.or.oa ?? 0 })
      : copy.result.icu({ ...pressure, ach: RULES.aii.ach ?? 0 });
  }
  if (layer === "gas") {
    const outlets = GASES.filter((g) => gas.outlets[g] > 0)
      .map((g) => `${copy.gases[g]} ${gas.outlets[g]}`)
      .join(" · ");
    return copy.result.gas({ zones: gas.zones, total: gas.total, outlets, theatres: pressure.or > 0 });
  }
  return copy.result.power(power);
}

function Legend({ layer }: { layer: ClinicalLayer }) {
  const items: { color: string; label: string }[] =
    layer === "pressure"
      ? copy.legend.pressure.map((l) => ({ color: PRESSURE_COLOR[l.tone], label: l.label }))
      : layer === "power"
        ? BRANCHES.map((b) => ({ color: BRANCH_COLOR[b], label: copy.legend.branches[b] }))
        : [{ color: ZONE_COLORS[0], label: copy.legend.gas }];
  return (
    <ul aria-hidden className="mt-3 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-steel-300 max-md:hidden">
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm" style={{ background: it.color }} />
          {it.label}
        </li>
      ))}
      {layer === "gas" &&
        ZONE_COLORS.slice(1).map((c) => <span key={c} className="size-2 self-center rounded-sm" style={{ background: c }} />)}
    </ul>
  );
}

/** Every room of the layered floor, for keyboards and screen readers as much as for the plan. */
function RoomPicker({ id }: { id: LevelId }) {
  const room = useHospitalStore((s) => s.room);
  const pickRoom = useHospitalStore((s) => s.pickRoom);
  const kiosk = useHospitalStore((s) => s.kiosk);
  const fine = useFinePointer() && !kiosk;
  const sheets = roomSheets(id);
  const sheetCopy = hospital.roomSheet;
  return (
    <div className="mt-2 border-t border-white/8 pt-2 md:mt-3 md:pt-3">
      {/* Phones: just the hint; the sheet opens from a tap on the plan. */}
      <label className="flex flex-col gap-1.5 max-md:hidden">
        <span className="font-mono text-[10px] tracking-[0.14em] text-cyan-300/90 uppercase">{sheetCopy.pick}</span>
        <select
          value={room ?? ""}
          onChange={(e) => pickRoom(e.target.value === "" ? null : Number(e.target.value))}
          className="min-h-10 w-full rounded-lg border border-white/12 bg-ink-900 px-3 text-[13px] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          <option value="">{sheetCopy.pickNone}</option>
          {sheets.map((s) => (
            <option key={s.index} value={s.index}>
              {s.code} · {s.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-steel-300 md:mt-1.5">{fine ? sheetCopy.hint.mouse : sheetCopy.hint.touch}
        <span className="max-md:hidden">{sheetCopy.hint.list}</span>.
      </p>
    </div>
  );
}

/** Clinical layers on the opened detailed floor: air pressure, medical gas, critical power. */
export function ClinicalPanel() {
  const mode = useHospitalStore((s) => s.mode);
  const id = useHospitalStore((s) => s.level);
  const layer = useHospitalStore((s) => s.layer);
  const setLayer = useHospitalStore((s) => s.setLayer);
  // Phones: an open room data sheet takes this panel's place.
  const sheetOpen = useHospitalStore((s) => s.room !== null && s.layer !== null);
  // Inside (under the services or in a room), or with a service picked (its card takes this corner), the plan layers step aside.
  const aside = useHospitalStore((s) => s.inside !== null || s.space !== null || s.mepPick !== null);
  if (mode !== "floors" || !id || !DETAILED_LEVELS.includes(id) || aside) return null;
  return (
    <section
      aria-labelledby="hospital-clinical-title"
      className={`hospital-panel glass absolute inset-x-3 rounded-2xl p-3 md:inset-x-6 md:right-auto md:w-[23rem] md:p-5 lg:left-8 ${ABOVE_NAV} ${sheetOpen ? "max-md:hidden" : ""}`}
    >
      <h2 id="hospital-clinical-title" className="font-display text-base font-semibold max-md:sr-only sm:text-lg">
        {copy.title}
      </h2>
      <p className="mt-1 text-xs text-steel-300 max-md:hidden">{copy.hint}</p>
      <div role="group" aria-label={copy.title} className="hospital-scroll flex gap-2 overflow-x-auto md:mt-3 md:flex-wrap">
        {CLINICAL_LAYERS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={layer === l}
            onClick={() => setLayer(l)}
            style={{ "--accent": ACCENT[l] } as CSSProperties}
            className="group inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-white/12 px-3.5 text-[13px] font-medium text-steel-300 transition-colors hover:text-white aria-pressed:border-(--accent)/60 aria-pressed:bg-(--accent)/12 aria-pressed:text-white"
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full border border-(--accent) group-aria-pressed:bg-(--accent) group-aria-pressed:shadow-[0_0_10px_var(--accent)]"
            />
            {copy.layers[l]}
          </button>
        ))}
      </div>
      {layer && (
        <>
          <Legend layer={layer} />
          <p aria-live="polite" className="mt-2 text-[13px] leading-snug text-white/90 max-md:text-xs">
            {resultLine(id, layer)}
          </p>
          <p className="mt-2 font-mono text-[10px] tracking-[0.04em] text-steel-300/80 max-md:mt-1.5">{copy.note}</p>
          <RoomPicker id={id} />
        </>
      )}
    </section>
  );
}

function markText(mark: ClinicalMark): { code: string; detail: string; tone: string } {
  if (mark.kind === "room") {
    const r = mark.room;
    const rule = RULES[r.type];
    const sign = copy.pressure[rule.pressure];
    const air = rule.ach !== null && rule.oa !== null ? ` · ${copy.ach(rule.ach, rule.oa)}` : "";
    return { code: r.name ?? copy.rooms[r.type], detail: `${sign}${air}`, tone: PRESSURE_COLOR[rule.pressure] };
  }
  if (mark.kind === "zone") {
    const outlets = GASES.filter((g) => mark.zone.outlets[g] > 0)
      .map((g) => `${copy.gases[g]} ${mark.zone.outlets[g]}`)
      .join(" · ");
    const where = mark.room?.type === "or" && mark.room.name ? mark.room.name : copy.zoneRooms(mark.zone.rooms);
    return { code: copy.zvb(mark.index + 1), detail: `${where} · ${outlets}`, tone: GAS_COLOR };
  }
  const p = mark.panel;
  const name = p.kind === "ips" && p.name ? `${copy.panels.ips} · ${p.name}` : copy.panels[p.kind];
  return { code: name, detail: "", tone: p.kind === "lifeSafety" ? BRANCH_COLOR.lifeSafety : BRANCH_COLOR.critical };
}

/** The layer's labels; the scene places them each frame (ClinicalOverlay.tsx). */
export function ClinicalLabels() {
  const mode = useHospitalStore((s) => s.mode);
  const id = useHospitalStore((s) => s.level);
  const layer = useHospitalStore((s) => s.layer);
  if (mode !== "floors" || !id || !layer || !DETAILED_LEVELS.includes(id)) return null;
  const list = clinicalMarks(id, layer);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {list.map((mark, i) => {
        const t = markText(mark);
        return (
          <div
            key={`${layer}-${i}`}
            ref={(el) => {
              hospitalDom.clinical[i] = el;
            }}
            data-state="off"
            className="hospital-tag hospital-clinical absolute top-0 left-0"
            style={{ "--tone": t.tone } as CSSProperties}
          >
            <span className="hospital-tag-code">{t.code}</span>
            {t.detail && <span className="text-steel-300">{t.detail}</span>}
          </div>
        );
      })}
    </div>
  );
}
