"use client";

import { useEffect, useRef } from "react";
import { panelSchedule as T, phases, planView } from "@/lib/content";
import { derive, useLevel1 } from "@/lib/level1";
import type { Level1 } from "@/lib/mep";
import { circuitNumbered, fixturePowered } from "@/lib/mepSchedule";
import { stageFrame } from "@/lib/stage";

const PHASES = phases.map((p) => p.id);

/** Fixed per layout: powering times, and the heaviest phase once all is wired (bars are drawn against it). */
const scheduleBasis = derive((L: Level1) => {
  const full = PHASES.map((ph) =>
    L.circuits.filter((c) => c.phase === ph).reduce((sum, c) => sum + c.fixtures.length * T.fixtureWatts, 0),
  );
  return { max: Math.max(...full), poweredAt: L.fixtures.map((_, i) => fixturePowered(L, i)) };
});

/** What the schedule shows at electrical build progress p. */
function scheduleAt(L: Level1, p: number) {
  const { poweredAt } = scheduleBasis(L);
  const rows = L.circuits.map((c, ci) => {
    const fixtures = c.fixtures.filter((i) => p >= poweredAt[i]).length;
    return { numbered: p >= circuitNumbered(L, ci), fixtures, of: c.fixtures.length, load: fixtures * T.fixtureWatts };
  });
  const totals = PHASES.map((ph) => rows.reduce((sum, r, ci) => sum + (L.circuits[ci].phase === ph ? r.load : 0), 0));
  return { rows, totals };
}

/**
 * DB-L1 panel schedule, the way Revit lists a panel's circuits: it fills in
 * live while Smart Loop wires the lighting (same build progress as the 3D and
 * the plan, lib/mepSchedule.ts), with the load per phase underneath. Values
 * are written straight to the DOM, only while the table is on screen.
 */
export function PanelSchedule({ className = "" }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  // A new "fixtures per circuit" rule changes the rows: the table re-renders and repaints.
  const L = useLevel1();

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const rows = [...el.querySelectorAll<HTMLTableRowElement>("[data-row]")];
    const bars = [...el.querySelectorAll<HTMLElement>("[data-bar]")];
    const sums = [...el.querySelectorAll<HTMLElement>("[data-sum]")];
    let raf = 0;
    let last = -1;
    const paint = () => {
      const p = stageFrame.mep.electrical.current;
      if (p !== last) {
        last = p;
        const { rows: data, totals } = scheduleAt(L, p);
        const { max } = scheduleBasis(L);
        data.forEach((r, i) => {
          const row = rows[i];
          row.dataset.on = String(r.numbered);
          const [fixtures, load] = row.querySelectorAll<HTMLElement>("[data-cell]");
          fixtures.textContent = r.numbered ? `${r.fixtures} / ${r.of}` : T.pending;
          load.textContent = r.numbered ? T.watts(r.load) : T.pending;
        });
        totals.forEach((w, i) => {
          bars[i].style.transform = `scaleX(${max > 0 ? w / max : 0})`;
          sums[i].textContent = T.watts(w);
        });
      }
      raf = requestAnimationFrame(paint);
    };
    // Only follow the build while the table is on screen.
    const io = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      if (entry.isIntersecting) paint();
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [L]);

  return (
    <div ref={root} className={`panel-schedule rounded-2xl border border-white/10 bg-ink-950/55 font-mono text-[11px] ${className}`}>
      <p aria-hidden className="border-b border-white/10 bg-white/[0.04] px-3.5 py-2 text-[10px] tracking-[0.16em] text-white uppercase">
        {T.title}
      </p>
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{T.caption}</caption>
        <thead className="text-steel-300">
          <tr>
            <th scope="col" className="py-1.5 pl-3.5 font-normal">
              {T.cols.circuit}
            </th>
            <th scope="col" className="py-1.5 font-normal">
              {T.cols.phase}
            </th>
            <th scope="col" className="py-1.5 font-normal">
              {T.cols.fixtures}
            </th>
            <th scope="col" className="py-1.5 pr-3.5 text-right font-normal">
              {T.cols.load}
            </th>
          </tr>
        </thead>
        <tbody>
          {L.circuits.map((c) => {
            const hex = phases.find((p) => p.id === c.phase)?.hex;
            return (
              <tr key={c.number} data-row data-on="false" className="panel-schedule-row border-t border-white/5 text-white/90">
                <th scope="row" className="py-1 pl-3.5 font-normal">
                  {planView.circuit(c.number)}
                </th>
                <td className="py-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: hex }} />
                    {c.phase}
                  </span>
                </td>
                <td data-cell className="py-1 tabular-nums">
                  {T.pending}
                </td>
                <td data-cell className="py-1 pr-3.5 text-right tabular-nums">
                  {T.pending}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="border-t border-white/10 px-3.5 pt-2 pb-3">
        <p className="text-[10px] tracking-[0.16em] text-steel-300 uppercase">{T.balance}</p>
        <ul className="mt-1.5 grid grid-cols-3 gap-3">
          {phases.map((ph) => (
            <li key={ph.id}>
              <span className="flex justify-between gap-1 text-white/90">
                <span>{ph.id}</span>
                <span data-sum className="tabular-nums">
                  {T.watts(0)}
                </span>
              </span>
              <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10">
                <span
                  data-bar
                  className="block h-full origin-left rounded-full"
                  style={{ background: ph.hex, transform: "scaleX(0)" }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
