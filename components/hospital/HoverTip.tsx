"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { deptAccent, deptsOnLevel, levelAccent, levelById } from "@/lib/hospital";
import { archLevel } from "@/lib/hospitalArchData";
import { useFinePointer } from "@/lib/hooks";
import { useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";
import { MepTipBody } from "./Mep";
import { RoomTipBody } from "./Rooms";

const fmt = (n: number) => Math.round(n).toLocaleString("en");

/** Gap between the pointer and the card, px; the card flips left near the right edge. */
const GAP = 18;
const FLIP_AT = 300;

/**
 * Card that follows the pointer over the building: which level, what is on
 * it (departments, the main room types and how high it is, from the models),
 * and that a click opens it; on an opened floor, the room under the pointer.
 * Mouse and pen only (touch has no hover). Moved with a transform on
 * pointermove, never through React state.
 */
export function HoverTip() {
  const id = useHospitalStore((s) => s.hoverLevel);
  const mode = useHospitalStore((s) => s.mode);
  const opened = useHospitalStore((s) => (s.mode === "floors" ? s.level : null));
  const touring = useHospitalStore((s) => s.tour !== null);
  const mepHover = useHospitalStore((s) => s.mepHover);
  const spaceHover = useHospitalStore((s) => (s.space === null ? s.spaceHover : null));
  const fine = useFinePointer();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const left = e.clientX > window.innerWidth - FLIP_AT;
      el.style.transform = `translate3d(${e.clientX + (left ? -GAP : GAP)}px, ${e.clientY + GAP}px, 0) translateX(${left ? "-100%" : "0"})`;
      // Hidden while dragging the view.
      if (e.buttons > 0) el.dataset.drag = "";
      else delete el.dataset.drag;
      // A room's card is for the plan in the scene (its hotspots and list rows show their own).
      if (e.target instanceof Element && e.target.closest("[data-3d-region]")) delete el.dataset.away;
      else el.dataset.away = "";
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  if (!fine) return null;
  const element = !touring ? mepHover : null;
  const room = opened && spaceHover !== null && !touring && !element ? spaceHover : null;
  // The opened floor has its own panel: its card would only cover it.
  const level =
    id && id !== opened && mode !== "mep" && !touring && !element && room === null ? levelById(id) : null;
  const depts = level ? deptsOnLevel(level.id) : [];
  const arch = level ? archLevel(level.id) : null;
  const programme = arch?.programme.slice(0, 3) ?? [];
  return (
    <div
      ref={ref}
      aria-hidden
      data-on={level || element || room !== null ? "" : undefined}
      data-kind={room !== null ? "room" : undefined}
      className="hospital-tip pointer-events-none fixed top-0 left-0 z-30"
      style={{ "--accent": level ? levelAccent(level.id) : "#1BA3E0" } as CSSProperties}
    >
      {element && <MepTipBody hover={element} />}
      {room !== null && opened && <RoomTipBody id={opened} index={room} />}
      {level && (
        <div className="glass max-w-80 min-w-56 rounded-xl px-4 py-3">
          <p className="flex items-baseline gap-2">
            <span className="font-display text-xl font-semibold">{level.short}</span>
            <span className="text-xs text-steel-300">{level.name}</span>
          </p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {depts.length ? (
              depts.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center gap-2 text-[13px]"
                  style={{ "--dot": deptAccent(d.id) } as CSSProperties}
                >
                  <DeptIcon id={d.id} className="size-4 shrink-0 text-(--dot)" />
                  {hospital.departments.names[d.id]}
                </li>
              ))
            ) : (
              <li className="text-[13px] text-steel-300">{hospital.info.noDepartment}</li>
            )}
          </ul>
          {programme.length > 0 && (
            <p className="mt-2 text-[12px] leading-snug text-steel-300">
              {programme.map((p) => (p.count > 1 ? `${p.name} ×${p.count}` : p.name)).join(" · ")}
            </p>
          )}
          <p className="mt-1.5 font-mono text-[11px] text-white/85 tabular-nums">
            {[
              arch && arch.rooms > 0 ? `${arch.rooms} ${hospital.tip.rooms}` : null,
              arch && arch.area > 0 ? `${fmt(arch.area)} ${hospital.tip.area}` : null,
              level.elevation >= 0
                ? `${level.elevation.toFixed(1)} ${hospital.tip.up}`
                : `${Math.abs(level.elevation).toFixed(1)} ${hospital.tip.down}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-2 border-t border-white/8 pt-2 font-mono text-[10px] tracking-[0.12em] text-(--accent) uppercase">
            {hospital.tip.open}
          </p>
        </div>
      )}
    </div>
  );
}
