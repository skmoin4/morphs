"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { levelById, levelIndex, type LevelId } from "@/lib/hospital";
import { archLevel, featuredRooms, walkStart, type ArchRoom, type ArchRooms } from "@/lib/hospitalArchData";
import { useFinePointer } from "@/lib/hooks";
import { MEP_LEVELS } from "@/lib/hospitalMep";
import { hospitalDom, useHospitalStore } from "@/lib/hospitalStore";
import { useArchRooms } from "@/lib/useArchRooms";
import { useEquipment } from "@/lib/useEquipment";

const c = hospital.rooms;
const ACCENT = "#6FE3FF";
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (n: number) => Math.round(n).toLocaleString("en");
/** Phones: above the level rail (which sits on the bottom navigation); larger screens: on the navigation. */
const ABOVE_NAV =
  "max-md:bottom-[calc(9.25rem+env(safe-area-inset-bottom)+0.75rem)] md:bottom-[calc(4.25rem+1rem)]";

/** The opened floor (floors explorer only). */
const useOpenedFloor = () => useHospitalStore((s) => (s.mode === "floors" ? s.level : null));

/** The featured rooms of a level's rooms file (the numbered hotspots), memoised. */
function useFeatured(data: ArchRooms | null): number[] {
  return useMemo(() => (data ? featuredRooms(data.rooms) : []), [data]);
}

/** A level whose model has walls and rooms but no fit-out (no finishes, next to no furniture). */
export function lacksFitout(id: LevelId): boolean {
  const a = archLevel(id);
  return !!a && a.rooms > 0 && a.triangles.finish === 0 && a.triangles.furniture < 5000;
}

/**
 * Numbered hotspots on the opened floor's featured rooms. Real buttons,
 * placed every frame by the scene (InteriorModel.tsx); the list in the floor
 * card is their keyboard and screen reader twin, so these stay out of the
 * tab order. Hover previews the room, a click steps inside.
 */
export function RoomPins() {
  const id = useOpenedFloor();
  const data = useArchRooms(id);
  const featured = useFeatured(data);
  const hover = useHospitalStore((s) => s.spaceHover);
  const enterSpace = useHospitalStore((s) => s.enterSpace);
  const setSpaceHover = useHospitalStore((s) => s.setSpaceHover);
  const fine = useFinePointer();
  if (!data) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" data-pins data-focus={hover !== null ? "" : undefined}>
      {featured.map((ri, k) => {
        const r = data.rooms[ri];
        return (
          <button
            key={ri}
            type="button"
            tabIndex={-1}
            ref={(el) => {
              hospitalDom.rooms[k] = el;
            }}
            data-state="off"
            data-active={hover === ri || undefined}
            onClick={() => enterSpace(ri)}
            onPointerEnter={() => setSpaceHover(ri)}
            onPointerLeave={() => setSpaceHover(null)}
            style={{ "--accent": ACCENT } as CSSProperties}
            className="hospital-pin hospital-room-pin absolute top-0 left-0"
          >
            <span className="hospital-pin-dot font-mono text-[10px] font-semibold">{pad(k + 1)}</span>
            <span className="hospital-pin-label hospital-room-label">
              <span className="block font-medium">{r.name}</span>
              <span className="mt-0.5 block font-mono text-[10px] tracking-[0.08em] text-cyan-300 uppercase">
                {fmt(r.area)} m² · {fine ? hospital.tip.room : c.inRoom.live}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Opened floor card, rooms view: how many rooms, and the featured ones (the hotspots' twins). */
export function FloorRooms({ id, slim }: { id: LevelId; slim: string }) {
  const data = useArchRooms(id);
  const featured = useFeatured(data);
  const hover = useHospitalStore((s) => s.spaceHover);
  const enterSpace = useHospitalStore((s) => s.enterSpace);
  const setSpaceHover = useHospitalStore((s) => s.setSpaceHover);
  const setWalkTour = useHospitalStore((s) => s.setWalkTour);
  const fine = useFinePointer();
  const arch = archLevel(id);
  const start = data ? walkStart(data.rooms, featured) : null;
  const fitted = (useEquipment(id)?.items.length ?? 0) > 0;
  return (
    <>
      {/* The walkthrough stays on phones too, where the slim card drops the list (the pins stand in for it). */}
      {start !== null && (
        <div className="mt-4 border-t border-white/8 pt-3">
          <button
            type="button"
            onClick={() => setWalkTour(true, start)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-morph-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-morph-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <WalkIcon />
            {c.walk.start}
          </button>
        </div>
      )}
      <div className={start !== null ? `mt-3 ${slim}` : `mt-4 border-t border-white/8 pt-3 ${slim}`}>
        <p className="font-mono text-[10px] tracking-[0.14em] text-steel-300/80 uppercase">{c.title}</p>
        {arch && arch.rooms > 0 && (
          <p className="mt-1 font-mono text-[12px] text-white tabular-nums">{c.summary(arch.rooms, fmt(arch.area))}</p>
        )}
        {lacksFitout(id) && <p className="mt-2 text-xs leading-relaxed text-amber-400/90">{c.noFitout}</p>}
        {fitted && (
          <div className="mt-2 flex items-center gap-3">
            <EquipmentToggle />
            <p className="text-xs leading-relaxed text-steel-300">{c.equipment.floorNote}</p>
          </div>
        )}
        {featured.length > 0 && (
          <>
            <p className="mt-2 text-xs leading-relaxed text-steel-300">{fine ? c.hint.mouse : c.hint.touch}</p>
            <ol className="mt-2 flex flex-col gap-0.5">
              {featured.map((ri, k) => {
                const r = data!.rooms[ri];
                return (
                  <li key={ri}>
                    <button
                      type="button"
                      onClick={() => enterSpace(ri)}
                      onPointerEnter={() => setSpaceHover(ri)}
                      onPointerLeave={() => setSpaceHover(null)}
                      onFocus={() => setSpaceHover(ri)}
                      onBlur={() => setSpaceHover(null)}
                      data-hover={hover === ri || undefined}
                      className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-[13px] text-steel-300 transition-colors hover:bg-white/6 hover:text-white data-hover:bg-cyan-300/10 data-hover:text-white"
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-full border border-cyan-300/60 font-mono text-[10px] text-cyan-300">
                        {pad(k + 1)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{r.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-steel-300/80 tabular-nums">{fmt(r.area)} m²</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </>
  );
}

/** Rooms view or services view of the opened floor. */
export function FloorViewSwitch({ className = "" }: { className?: string }) {
  const view = useHospitalStore((s) => s.floorView);
  const setView = useHospitalStore((s) => s.setFloorView);
  return (
    <div role="group" aria-label={c.view.label} className={`inline-flex rounded-full border border-white/12 p-1 ${className}`}>
      {(["rooms", "services"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => setView(v)}
          className="min-h-9 rounded-full px-4 text-[13px] font-medium text-steel-300 transition-colors hover:text-white aria-pressed:bg-cyan-300/15 aria-pressed:text-white"
        >
          {c.view[v]}
        </button>
      ))}
    </div>
  );
}

/** A person walking, for the walkthrough buttons. */
function WalkIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="2.6" r="1.4" fill="currentColor" stroke="none" />
      <path d="M8.6 5.2 7 9.4l2.6 2.2.8 3.4M7.6 6.6l-2.4 1.6-.6 2.4M9.4 6.4l1.4 2.2 2.2.6M7 9.4l-1.4 2.8-2 2.2" />
    </svg>
  );
}

/** A bed, struck through while the equipment is hidden. */
function BedIcon({ off }: { off: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 3.5v9M1.5 10.5h13v2M14.5 10.5V9a2 2 0 0 0-2-2H7.5v3.5" />
      <circle cx="4.5" cy="8.2" r="1.3" />
      {off && <path d="M2 2l12 12" />}
    </svg>
  );
}

/** Shows or hides the illustrative medical equipment (pressed: shown). */
function EquipmentToggle() {
  const on = useHospitalStore((s) => s.equipment);
  const setEquipment = useHospitalStore((s) => s.setEquipment);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={c.equipment.toggle}
      title={c.equipment.toggle}
      onClick={() => setEquipment(!on)}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-white/15 text-steel-300 transition-colors hover:border-cyan-300/70 hover:text-white aria-pressed:border-cyan-300/40 aria-pressed:bg-cyan-300/10 aria-pressed:text-white"
    >
      <BedIcon off={!on} />
    </button>
  );
}

/** A ceiling grid lifting off a room, ducts and pipes showing above. */
function CeilingIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 3h13M4 5.5h8" />
      <path d="M2 9.5 8 7l6 2.5L8 12z" />
      <path d="M8 12v2.5M2 9.5V12l6 2.5L14 12V9.5" opacity={0.55} />
    </svg>
  );
}

/** Lifts the room's ceiling off to show the floor's services above it (pressed: lifted). */
function CeilingXrayToggle() {
  const on = useHospitalStore((s) => s.ceilingXray);
  const setCeilingXray = useHospitalStore((s) => s.setCeilingXray);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={c.inRoom.xray}
      title={c.inRoom.xray}
      onClick={() => setCeilingXray(!on)}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-white/15 text-steel-300 transition-colors hover:border-cyan-300/70 hover:text-white aria-pressed:border-cyan-300/60 aria-pressed:bg-cyan-300/15 aria-pressed:text-cyan-300"
    >
      <CeilingIcon />
    </button>
  );
}

/** Every room's floor as one SVG path (metres). */
function roomsPath(rooms: readonly ArchRoom[]): string {
  let d = "";
  for (const r of rooms) {
    const t = r.tris;
    for (let k = 0; k + 5 < t.length; k += 6) d += `M${t[k]} ${t[k + 1]}L${t[k + 2]} ${t[k + 3]}L${t[k + 4]} ${t[k + 5]}Z`;
  }
  return d;
}

/**
 * The floor in plan round the visitor (metres; z runs down the page, like the site plan): the
 * room they are in, the path they are walking and which way they look. The scene centres it on
 * them every frame (InteriorModel.tsx), so React only draws the rooms.
 */
function FloorMap({ data, here, from }: { data: ArchRooms; here: number | null; from: ArchRoom }) {
  const all = useMemo(() => roomsPath(data.rooms), [data]);
  const cur = here !== null ? data.rooms[here] : null;
  const curPath = useMemo(() => (cur ? roomsPath([cur]) : ""), [cur]);
  // Set once: the scene moves it from then on.
  const [viewBox] = useState(() => `${from.x - 11} ${from.z - 11} 22 22`);
  return (
    <svg
      ref={(el) => {
        hospitalDom.dial.svg = el;
      }}
      viewBox={viewBox}
      className="size-24 shrink-0 rounded-xl border border-white/10 bg-ink-950/60 sm:size-28"
      role="img"
      aria-label={c.inRoom.plan}
    >
      <path d={all} fill="rgba(111,227,255,0.07)" stroke="rgba(111,227,255,0.07)" strokeWidth={0.08} strokeLinejoin="round" />
      {curPath && <path d={curPath} fill="rgba(111,227,255,0.26)" stroke="rgba(111,227,255,0.26)" strokeWidth={0.08} strokeLinejoin="round" />}
      <polyline
        ref={(el) => {
          hospitalDom.dial.route = el;
          hospitalDom.dial.routeVersion = -1;
        }}
        fill="none"
        stroke={ACCENT}
        strokeWidth={0.18}
        strokeDasharray="0.4 0.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g
        ref={(g) => {
          hospitalDom.dial.cone = g;
        }}
      >
        <path d="M0 0L4.6 -3.6A5.8 5.8 0 0 1 4.6 3.6Z" fill="url(#hospital-cone)" />
        <circle r={0.5} fill={ACCENT} stroke="#04090D" strokeWidth={0.15} />
      </g>
      <defs>
        <radialGradient id="hospital-cone" cx="0" cy="0" r="5.8" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={ACCENT} stopOpacity="0.75" />
          <stop offset="1" stopColor={ACCENT} stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/**
 * Walking the floor: the room the visitor is in now (from the model) and where on the floor
 * they stand, the walkthrough (play / stop), the next and previous featured rooms and the way
 * back to the floor plan. Clicks, taps, keys and drags in the scene do the walking (Walker.tsx).
 */
export function RoomCard() {
  const id = useOpenedFloor();
  const space = useHospitalStore((s) => s.space);
  const here = useHospitalStore((s) => s.here);
  const touring = useHospitalStore((s) => s.walkTour);
  const next = useHospitalStore((s) => (s.walkTour ? s.walkNext : null));
  const enterSpace = useHospitalStore((s) => s.enterSpace);
  const setWalkTour = useHospitalStore((s) => s.setWalkTour);
  const data = useArchRooms(id);
  const featured = useFeatured(data);
  const fine = useFinePointer();
  const equip = useEquipment(id);
  const showEquip = useHospitalStore((s) => s.equipment);
  const fitted = here !== null && !!equip?.items.some((it) => it.ri === here);
  const xray = useHospitalStore((s) => s.ceilingXray);
  const services = id !== null && (MEP_LEVELS[levelIndex(id)]?.triangles ?? 0) > 0;

  const entry = data && space !== null ? (data.rooms[space] ?? null) : null;
  const room = data && here !== null ? (data.rooms[here] ?? null) : null;
  const step = (dir: 1 | -1) => {
    const from = here ?? space;
    if (!data || from === null || !featured.length) return;
    let at = featured.indexOf(from);
    if (at < 0) {
      // From a room off the list, the nearest featured room is the way in.
      const r = data.rooms[from];
      at = featured.reduce(
        (best, ri, k) =>
          Math.hypot(data.rooms[ri].x - r.x, data.rooms[ri].z - r.z) <
          Math.hypot(data.rooms[featured[best]].x - r.x, data.rooms[featured[best]].z - r.z)
            ? k
            : best,
        0,
      );
      if (dir > 0) at -= 1;
    }
    const n = featured.length;
    enterSpace(featured[(at + dir + n) % n]);
  };

  if (!id || !data || !entry) return null;
  const level = levelById(id);
  const k = here !== null ? featured.indexOf(here) : -1;
  return (
    <aside
      aria-labelledby="hospital-room-title"
      aria-live="polite"
      className={`hospital-panel glass absolute inset-x-3 z-10 flex gap-4 rounded-2xl p-4 sm:inset-x-auto sm:left-1/2 sm:w-[36rem] sm:-translate-x-1/2 sm:p-5 ${ABOVE_NAV}`}
    >
      <FloorMap data={data} here={here} from={entry} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-cyan-300 uppercase">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-cyan-300/70 motion-reduce:hidden" />
                <span className="relative size-2 rounded-full bg-cyan-300" />
              </span>
              {k >= 0 ? `${pad(k + 1)} · ` : ""}
              {level.short} · {touring ? c.walk.touring : c.inRoom.live}
            </p>
            <h2 id="hospital-room-title" className="mt-1 font-display text-lg leading-snug font-semibold break-words sm:text-xl">
              {room ? room.name : c.walk.unnamed}
            </h2>
          </div>
          {(services || fitted) && (
            <div className="flex shrink-0 gap-2">
              {services && <CeilingXrayToggle />}
              {fitted && <EquipmentToggle />}
            </div>
          )}
        </div>
        {room ? (
          <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[12px]">
            <div className="flex gap-1.5">
              <dt className="text-steel-300/80">{c.inRoom.area}</dt>
              <dd className="text-white tabular-nums">{fmt(room.area)} m²</dd>
            </div>
            {room.h > 0 && (
              <div className="flex gap-1.5">
                <dt className="text-steel-300/80">{c.inRoom.height}</dt>
                <dd className="text-white tabular-nums">{room.h.toFixed(1)} m</dd>
              </div>
            )}
            <div className="flex min-w-0 gap-1.5 max-sm:hidden">
              <dt className="text-steel-300/80">{c.inRoom.code}</dt>
              <dd className="truncate text-white">{room.code}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-1.5 font-mono text-[12px] text-steel-300/80">{c.walk.unnamedNote}</p>
        )}
        {next !== null && next !== here && data.rooms[next] && (
          <p className="mt-1 truncate font-mono text-[11px] tracking-[0.06em] text-cyan-300">{c.walk.next(data.rooms[next].name)}</p>
        )}
        <p className="mt-1.5 hidden font-mono text-[10px] tracking-[0.1em] text-steel-300/80 uppercase sm:block">
          {fine ? c.walk.hint.mouse : c.walk.hint.touch}
        </p>
        {services && xray && <p className="mt-1 font-mono text-[10px] tracking-[0.1em] text-cyan-300 uppercase">{c.inRoom.xrayOn}</p>}
        {fitted && (
          <p className="mt-1 font-mono text-[10px] tracking-[0.1em] text-amber-400/85 uppercase">{showEquip ? c.equipment.note : c.equipment.hidden}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={touring}
            onClick={() => setWalkTour(!touring)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-morph-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-morph-400 aria-pressed:bg-white/10 aria-pressed:hover:bg-white/15"
          >
            {touring ? <span aria-hidden className="size-2.5 rounded-[2px] bg-current" /> : <WalkIcon />}
            {touring ? c.walk.stop : c.walk.play}
          </button>
          {featured.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label={c.inRoom.prev}
                className="grid size-10 place-items-center rounded-full border border-white/15 text-white transition-colors hover:border-cyan-300/70"
              >
                <span aria-hidden>←</span>
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label={c.inRoom.next}
                className="grid size-10 place-items-center rounded-full border border-white/15 text-white transition-colors hover:border-cyan-300/70"
              >
                <span aria-hidden>→</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => enterSpace(null)}
            className="inline-flex min-h-10 items-center rounded-full border border-white/15 px-4 text-[13px] font-medium text-white transition-colors hover:border-morph-400"
          >
            {c.inRoom.back}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** The room under the pointer, for the pointer card (HoverTip.tsx). */
export function RoomTipBody({ id, index }: { id: LevelId; index: number }) {
  const data = useArchRooms(id);
  const r = data?.rooms[index];
  if (!r) return null;
  return (
    <div className="glass max-w-72 min-w-44 rounded-xl px-4 py-3" style={{ "--accent": ACCENT } as CSSProperties}>
      <p className="font-mono text-[10px] tracking-[0.12em] text-cyan-300 uppercase">
        {levelById(id).short} · {fmt(r.area)} m²
      </p>
      <p className="mt-1 text-[14px] leading-snug font-semibold">{r.name}</p>
      <p className="mt-2 border-t border-white/8 pt-2 font-mono text-[10px] tracking-[0.12em] text-cyan-300 uppercase">
        {hospital.tip.room}
      </p>
    </div>
  );
}

