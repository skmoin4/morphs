"use client";

import { useId, type CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { formatTime, TIME_MAX, TIME_MIN } from "@/lib/hospital";
import { useHospitalStore } from "@/lib/hospitalStore";

const NOON = 12.5;
const NIGHT = 21.5;

/** Sun by day, moon by night. */
function SkyIcon({ night }: { night: boolean }) {
  return night ? (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

/**
 * Time of day: a slider from morning to late evening that drives the sun,
 * the sky and the lights in the windows (the scene eases to the new time).
 */
export function TimeControl() {
  const time = useHospitalStore((s) => s.time);
  const setTime = useHospitalStore((s) => s.setTime);
  const touch = useHospitalStore((s) => s.touch);
  const id = useId();
  const night = time < 6.4 || time > 18.9;
  const fill = ((time - TIME_MIN) / (TIME_MAX - TIME_MIN)) * 100;

  const quick = (value: number) => {
    touch();
    setTime(value);
  };

  return (
    <div className="pointer-events-auto glass flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 max-sm:gap-2 max-sm:pl-3">
      <label htmlFor={id} className="sr-only">
        {hospital.time.label}
      </label>
      <span className={night ? "text-cyan-300" : "text-amber-400"}>
        <SkyIcon night={night} />
      </span>
      <input
        id={id}
        type="range"
        min={TIME_MIN}
        max={TIME_MAX}
        step={0.25}
        value={time}
        aria-valuetext={formatTime(time)}
        onChange={(e) => {
          touch();
          setTime(Number(e.target.value));
        }}
        className="hospital-range w-28 sm:w-44 lg:w-56"
        style={{ "--fill": `${fill}%` } as CSSProperties}
      />
      <output htmlFor={id} className="w-12 font-mono text-sm tabular-nums text-white">
        {formatTime(time)}
      </output>
      <div className="flex gap-1 max-sm:hidden">
        <button
          type="button"
          onClick={() => quick(NOON)}
          aria-pressed={!night}
          className="min-h-9 rounded-full px-3 text-xs font-medium text-steel-300 transition-colors hover:text-white aria-pressed:bg-white/10 aria-pressed:text-white"
        >
          {hospital.time.day}
        </button>
        <button
          type="button"
          onClick={() => quick(NIGHT)}
          aria-pressed={night}
          className="min-h-9 rounded-full px-3 text-xs font-medium text-steel-300 transition-colors hover:text-white aria-pressed:bg-white/10 aria-pressed:text-white"
        >
          {hospital.time.night}
        </button>
      </div>
    </div>
  );
}
