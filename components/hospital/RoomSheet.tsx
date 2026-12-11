"use client";

import { hospital } from "@/lib/content";
import { DETAILED_LEVELS, levelById, type LevelId } from "@/lib/hospital";
import { PRESSURE_COLOR } from "@/lib/hospitalClinical";
import { roomSheet, roomSheets, scheduleCsv, sheetSections, sheetSvg, type RoomSheet as Sheet } from "@/lib/hospitalRooms";
import { useHospitalStore } from "@/lib/hospitalStore";

const copy = hospital.roomSheet;
/** Phones: above the level rail (like the clinical panel it replaces); larger screens: the level card's place. */
const PLACE =
  "max-md:inset-x-3 max-md:bottom-[calc(9.25rem+env(safe-area-inset-bottom)+0.75rem)] max-md:max-h-[36dvh] md:top-24 md:right-[8.5rem] md:max-h-[calc(100dvh-12rem)] md:w-80 lg:right-[9rem]";

/** Saves a file made in the page (no server: works offline too). */
function save(name: string, type: string, data: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadSheet(s: Sheet) {
  save(copy.file.sheet(s.code), "image/svg+xml", sheetSvg(s, new Date().toISOString().slice(0, 10)));
}

function downloadSchedule(id: LevelId) {
  save(copy.file.schedule(levelById(id).short), "text/csv;charset=utf-8", scheduleCsv(id));
}

/**
 * The room data sheet of the room picked on a layered detailed floor: space,
 * air, medical gas and power, all worked out from the layout and the rules
 * (lib/hospitalRooms.ts). Steps through the floor's rooms; downloads the
 * sheet (SVG) and the floor's room schedule (CSV), except on the kiosk.
 */
export function RoomSheet() {
  const mode = useHospitalStore((s) => s.mode);
  const id = useHospitalStore((s) => s.level);
  const layer = useHospitalStore((s) => s.layer);
  const room = useHospitalStore((s) => s.room);
  const kiosk = useHospitalStore((s) => s.kiosk);
  const pickRoom = useHospitalStore((s) => s.pickRoom);
  if (mode !== "floors" || !id || !layer || room === null || !DETAILED_LEVELS.includes(id)) return null;
  const sheet = roomSheet(id, room);
  if (!sheet) return null;

  const all = roomSheets(id);
  const at = all.findIndex((s) => s.index === room);
  const step = (by: number) => pickRoom(all[(at + by + all.length) % all.length].index);
  // The kiosk makes every button 56px tall (globals.css): keep these round.
  const round = kiosk ? "size-14" : "size-9";

  return (
    <section
      aria-labelledby="hospital-room-title"
      aria-live="polite"
      data-label-blocker
      className={`hospital-panel glass hospital-scroll absolute z-20 overflow-y-auto rounded-2xl p-5 max-md:p-4 ${PLACE}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] tracking-[0.16em] text-cyan-300 uppercase">
            {copy.eyebrow} · {sheet.code}
          </p>
          <h2 id="hospital-room-title" className="mt-1 font-display text-2xl leading-tight font-semibold">
            {sheet.name}
          </h2>
          <p className="mt-0.5 text-[13px] text-steel-300">
            {hospital.clinical.rooms[sheet.type]} · {levelById(id).name}
          </p>
        </div>
        <button
          type="button"
          onClick={() => pickRoom(null)}
          aria-label={copy.close}
          className={`grid ${kiosk ? "size-14" : "size-10"} shrink-0 place-items-center rounded-full border border-white/15 text-lg leading-none text-white transition-colors hover:border-morph-400`}
        >
          <span aria-hidden>×</span>
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label={copy.prev}
          className={`grid ${round} place-items-center rounded-full border border-white/12 text-steel-300 transition-colors hover:border-morph-400 hover:text-white`}
        >
          <span aria-hidden>‹</span>
        </button>
        <span className="font-mono text-[11px] text-steel-300 tabular-nums">{copy.of(at + 1, all.length)}</span>
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={copy.next}
          className={`grid ${round} place-items-center rounded-full border border-white/12 text-steel-300 transition-colors hover:border-morph-400 hover:text-white`}
        >
          <span aria-hidden>›</span>
        </button>
        <span
          aria-hidden
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 font-mono text-[10px] text-steel-300"
        >
          <span className="size-2 rounded-full" style={{ background: PRESSURE_COLOR[sheet.pressure] }} />
          {hospital.clinical.pressure[sheet.pressure]}
        </span>
      </div>

      <div className="mt-2 grid gap-x-5 sm:max-md:grid-cols-2">
        {sheetSections(sheet).map((section) => (
          <div key={section.title} className="mt-3">
            <h3 className="border-b border-white/8 pb-1 font-mono text-[10px] tracking-[0.14em] text-cyan-300/90 uppercase">
              {section.title}
            </h3>
            <dl className="mt-1.5 flex flex-col gap-1">
              {section.rows.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 text-[13px]">
                  <dt className="text-steel-300">{label}</dt>
                  <dd className="text-right font-mono text-[12px] text-white tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <p className="mt-4 font-mono text-[10px] leading-relaxed tracking-[0.02em] text-steel-300/80">{copy.source}</p>

      {/* The kiosk has nowhere to save files. */}
      {!kiosk && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
          <span className="sr-only">{copy.download.label}</span>
          <button
            type="button"
            onClick={() => downloadSheet(sheet)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-morph-600 px-4 text-[13px] font-semibold transition-colors hover:bg-morph-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <span aria-hidden>↓</span>
            {copy.download.sheet}
          </button>
          <button
            type="button"
            onClick={() => downloadSchedule(id)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-4 text-[13px] font-medium text-white transition-colors hover:border-morph-400"
          >
            <span aria-hidden>↓</span>
            {copy.download.schedule}
          </button>
        </div>
      )}
    </section>
  );
}
