"use client";

import type { CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { DEPARTMENTS, GROUP_ACCENT } from "@/lib/hospital";
import { hospitalDom, useHospitalStore } from "@/lib/hospitalStore";
import { DeptIcon } from "./DeptIcon";

/**
 * Department pins on the facade (Departments tab). Real buttons, placed every
 * frame by the 3D scene (components/three/hospital/DeptPins.tsx); the list
 * in the departments panel is their keyboard / screen reader twin, so the
 * pins themselves stay out of the tab order.
 */
export function Pins() {
  const mode = useHospitalStore((s) => s.mode);
  const dept = useHospitalStore((s) => s.dept);
  const hoverDept = useHospitalStore((s) => s.hoverDept);
  const pickDept = useHospitalStore((s) => s.pickDept);
  const setHoverDept = useHospitalStore((s) => s.setHoverDept);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      data-pins={mode === "departments" || undefined}
      data-focus={dept || hoverDept ? "" : undefined}
    >
      {DEPARTMENTS.map((d) => (
        <button
          key={d.id}
          type="button"
          tabIndex={-1}
          ref={(el) => {
            hospitalDom.pins[d.id] = el;
          }}
          data-state="off"
          data-active={dept === d.id || hoverDept === d.id || undefined}
          onClick={() => pickDept(dept === d.id ? null : d.id)}
          onPointerEnter={() => setHoverDept(d.id)}
          onPointerLeave={() => setHoverDept(null)}
          style={{ "--accent": GROUP_ACCENT[d.group] } as CSSProperties}
          className="hospital-pin absolute top-0 left-0"
        >
          <span className="hospital-pin-dot">
            <DeptIcon id={d.id} className="size-[15px]" />
          </span>
          <span className="hospital-pin-label">{hospital.departments.names[d.id]}</span>
        </button>
      ))}
    </div>
  );
}
