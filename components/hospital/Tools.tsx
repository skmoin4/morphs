"use client";

import type { CSSProperties } from "react";
import { hospital } from "@/lib/content";
import { DETAILED_LEVELS, type LevelId } from "@/lib/hospital";
import { hospitalDom, useHospitalStore } from "@/lib/hospitalStore";
import {
  annotationTags,
  electricalLayout,
  hangerLayout,
  sprinklerLayout,
  TOOL_ACCENT,
  TOOL_ORDER,
  type ToolId,
} from "@/lib/hospitalTools";

const copy = hospital.tools;

/** What a finished run did on this floor, counted from its layout. */
function resultLine(tool: ToolId, id: LevelId, fireDone: boolean, lightsDone: boolean): string {
  switch (tool) {
    case "sprinkler": {
      const s = sprinklerLayout(id)?.stats;
      return s ? copy.result.sprinkler(s) : "";
    }
    case "hangers": {
      const s = hangerLayout(id, fireDone)?.stats;
      return s ? copy.result.hangers(s) : "";
    }
    case "electrical": {
      const s = electricalLayout(id)?.stats;
      return s ? copy.result.electrical(s) : "";
    }
    case "annotation":
      return copy.result.annotation(annotationTags(id, fireDone, lightsDone).length);
  }
}

/**
 * The opened detailed floor's MorphLab tools: one button each (run / replay),
 * "Run all", and what each finished run laid out. Inside the info card.
 */
export function ToolPanel({ id }: { id: LevelId }) {
  const tools = useHospitalStore((s) => s.tools);
  const run = useHospitalStore((s) => s.runTool);
  const runAll = useHospitalStore((s) => s.runAllTools);
  const busy = TOOL_ORDER.some((t) => tools[t] === "running");
  const fireDone = tools.sprinkler === "done";
  const lightsDone = tools.electrical === "done";
  const done = TOOL_ORDER.filter((t) => tools[t] === "done");
  const latest = done[done.length - 1];

  return (
    <section aria-labelledby="hospital-tools-title" className="mt-4 border-t border-white/8 pt-3 max-md:mt-3 max-md:pt-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="hospital-tools-title" className="font-mono text-[10px] tracking-[0.14em] text-steel-300/80 uppercase">
          {copy.title}
        </h3>
        <button
          type="button"
          onClick={runAll}
          disabled={busy}
          className="min-h-8 rounded-full px-2 text-[11px] font-semibold text-cyan-300 transition-colors hover:text-white disabled:opacity-40"
        >
          {copy.runAll}
        </button>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-steel-300 max-md:hidden [@media(max-height:960px)]:hidden">{copy.hint}</p>
      <ul className="hospital-scroll mt-2 grid grid-cols-2 gap-1.5 max-md:flex max-md:overflow-x-auto">
        {TOOL_ORDER.map((t) => {
          const state = tools[t];
          return (
            <li key={t} className="max-md:shrink-0">
              <button
                type="button"
                onClick={() => run(t)}
                aria-pressed={state === "done"}
                data-state={state ?? "idle"}
                style={{ "--accent": TOOL_ACCENT[t] } as CSSProperties}
                className="hospital-tool group relative flex min-h-11 w-full items-center gap-2 overflow-hidden rounded-xl border border-white/12 px-2.5 text-left text-[12px] leading-tight font-medium text-steel-300 transition-colors hover:border-(--accent)/60 hover:text-white data-[state=done]:border-(--accent)/50 data-[state=done]:text-white data-[state=running]:border-(--accent) data-[state=running]:text-white"
              >
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full border border-(--accent) group-data-[state=done]:bg-(--accent) group-data-[state=running]:bg-(--accent) group-data-[state=running]:shadow-[0_0_10px_var(--accent)]"
                />
                <span className="min-w-0 flex-1">
                  {copy.names[t]}
                  <span className="block font-mono text-[9.5px] tracking-[0.08em] text-steel-300/80 uppercase">
                    {state === "running" ? copy.running : state === "done" ? copy.replay : copy.run}
                  </span>
                </span>
                {state === "running" && <span aria-hidden className="hospital-tool-bar" />}
              </button>
            </li>
          );
        })}
      </ul>
      {latest && (
        <p aria-live="polite" className="mt-2 text-[11.5px] leading-snug text-white/90">
          <span className="font-semibold" style={{ color: TOOL_ACCENT[latest] }}>
            {copy.names[latest]}:
          </span>{" "}
          {resultLine(latest, id, fireDone, lightsDone)}
        </p>
      )}
      <p className="mt-1.5 font-mono text-[10px] leading-snug text-steel-300/70 max-md:hidden [@media(max-height:960px)]:hidden">{copy.note}</p>
    </section>
  );
}

/** Smart Annotation's tags and leaders on the opened floor (placed every frame by the scene). */
export function ToolTags() {
  const id = useHospitalStore((s) => (s.mode === "floors" ? s.level : null));
  const on = useHospitalStore((s) => s.tools.annotation !== undefined);
  const fireDone = useHospitalStore((s) => s.tools.sprinkler === "done");
  const lightsDone = useHospitalStore((s) => s.tools.electrical === "done");
  if (!id || !on || !DETAILED_LEVELS.includes(id)) return null;
  const tags = annotationTags(id, fireDone, lightsDone);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <svg
        ref={(el) => {
          hospitalDom.leaders = el;
        }}
        className="absolute inset-0 size-full overflow-visible"
      >
        {tags.map((t, i) => (
          <path key={i} className="hospital-leader" data-clash={t.level.startsWith("clash") || undefined} />
        ))}
      </svg>
      {tags.map((t, i) => (
        <div
          key={i}
          ref={(el) => {
            hospitalDom.tags[i] = el;
          }}
          data-state="off"
          data-clash={t.level.startsWith("clash") || undefined}
          className="hospital-tag absolute top-0 left-0"
        >
          <span className="hospital-tag-code">{t.code}</span>
          <span>{t.size}</span>
          <span className="hospital-tag-level">{t.level}</span>
        </div>
      ))}
    </div>
  );
}

