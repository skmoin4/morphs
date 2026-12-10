"use client";

import type { ReactNode } from "react";
import { hospital } from "@/lib/content";
import { useHospitalStore, type HospitalMode } from "@/lib/hospitalStore";

const ICONS: Record<HospitalMode, ReactNode> = {
  overview: <path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" />,
  departments: (
    <>
      <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  floors: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />,
  mep: <path d="M4 7h10a3 3 0 0 1 3 3v10M4 12h6a2 2 0 0 1 2 2v6M17 4v3M20 4v3" />,
  structure: <path d="M3 20h18M6 20V5M18 20V5M3 5h18M3 12.5h18M6 5l6 7.5L18 5M12 12.5V20" />,
};

const MODES: readonly HospitalMode[] = ["overview", "departments", "floors", "mep", "structure"];

/** The tabs (like the reference app's bottom bar): what the visitor is looking at. */
export function BottomNav() {
  const mode = useHospitalStore((s) => s.mode);
  const setMode = useHospitalStore((s) => s.setMode);
  const touch = useHospitalStore((s) => s.touch);
  return (
    <nav
      aria-label={hospital.nav.label}
      className="absolute inset-x-0 bottom-0 z-20 border-t border-white/8 bg-ink-950/75 backdrop-blur-xl"
    >
      <ul className="mx-auto flex max-w-4xl items-stretch justify-between px-2 pb-[env(safe-area-inset-bottom)] sm:px-4">
        {MODES.map((m) => (
          <li key={m} className="flex-1">
            <button
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                touch();
                setMode(m);
              }}
              className="hospital-tab group relative flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium tracking-[0.06em] text-steel-300 uppercase transition-colors hover:text-white aria-pressed:text-white sm:min-h-[4.25rem] sm:flex-row sm:gap-2.5 sm:text-xs"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5 text-steel-300 transition-colors group-hover:text-white group-aria-pressed:text-cyan-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {ICONS[m]}
              </svg>
              <span className="sm:hidden">{hospital.nav.short[m]}</span>
              <span className="max-sm:hidden">{hospital.nav.tabs[m]}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
