"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { deptAccent, deptsOnLevel, levelAccent, levelById } from "@/lib/hospital";
import { useFinePointer } from "@/lib/hooks";
import { useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";
import { MepTipBody } from "./Mep";

/** Gap between the pointer and the card, px; the card flips left near the right edge. */
const GAP = 18;
const FLIP_AT = 300;

/**
 * Card that follows the pointer over the building: which level, what is on
 * it, and that a click opens it. Mouse and pen only (touch has no hover).
 * Moved with a transform on pointermove, never through React state.
 */
export function HoverTip() {
  const id = useHospitalStore((s) => s.hoverLevel);
  const mode = useHospitalStore((s) => s.mode);
  const opened = useHospitalStore((s) => (s.mode === "floors" ? s.level : null));
  const touring = useHospitalStore((s) => s.tour !== null);
  const mepHover = useHospitalStore((s) => s.mepHover);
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
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  if (!fine) return null;
  const element = !touring ? mepHover : null;
  const level = id && mode !== "mep" && !touring && !element ? levelById(id) : null;
  const depts = level ? deptsOnLevel(level.id) : [];
  return (
    <div
      ref={ref}
      aria-hidden
      data-on={level || element ? "" : undefined}
      className="hospital-tip pointer-events-none fixed top-0 left-0 z-30"
      style={{ "--accent": level ? levelAccent(level.id) : "#1BA3E0" } as CSSProperties}
    >
      {element && <MepTipBody hover={element} />}
      {level && (
        <div className="glass min-w-48 rounded-xl px-4 py-3">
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
          <p className="mt-2 border-t border-white/8 pt-2 font-mono text-[10px] tracking-[0.12em] text-(--accent) uppercase">
            {opened === level.id ? hospital.tip.opened : hospital.tip.open}
          </p>
        </div>
      )}
    </div>
  );
}
