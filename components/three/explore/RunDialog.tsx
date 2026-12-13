"use client";

import { useEffect, useRef } from "react";
import { pluginById, runDialog, type PluginId } from "@/lib/content";
import { level1 } from "@/lib/level1";
import { placedAt } from "@/lib/mepSchedule";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { runPlugin } from "./ExploreController";
import { isRulePlugin, RuleControls } from "./RuleControls";

/** Systems the hangers can hang from right now (pipe / tray hangers need them built). */
const builtNow = () => ({
  sprinkler: stageFrame.mep.sprinkler.current >= 1,
  electrical: stageFrame.mep.electrical.current >= 1,
});

/**
 * Stand-in for the plugin's own dialog in Revit: the demo settings, a Run
 * button and a progress bar with a live element count. Pressing Run plays
 * the build in the 3D scene; the auto tour presses it by itself. The bar and
 * count follow the same build progress the scene uses (lib/mepSchedule.ts),
 * written straight to the DOM every frame while running (no React renders).
 */
export function RunDialog({ id }: { id: PluginId }) {
  const running = useAppStore((s) => s.running === id);
  const built = useAppStore((s) => s.built[id]);
  // A rule change re-places the layout: repaint the count for the new total.
  const rulesKey = useAppStore((s) => s.rules);
  const plugin = pluginById(id);
  const bar = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let raf = 0;
    // null, not "": the first paint must always write, or the previous plugin's count would stay.
    let shown: string | null = null;
    const paint = () => {
      const p = stageFrame.mep[id].current;
      if (bar.current) bar.current.style.transform = `scaleX(${running || built ? p : 0})`;
      const { placed, total } = placedAt(level1(), id, p, builtNow());
      const text = running || built ? runDialog.count(plugin.counterLabel, placed, total) : "";
      if (text !== shown && count.current) {
        shown = text;
        count.current.textContent = text;
      }
      if (running) raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [id, running, built, plugin.counterLabel, rulesKey]);

  const status = running ? runDialog.running : built ? runDialog.done : runDialog.ready;

  return (
    <div
      role="group"
      aria-label={`${runDialog.label}: ${plugin.name}`}
      className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-ink-950/55"
    >
      {/* Title bar, like an add-in window */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.04] px-3.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-white">
          <span aria-hidden className="grid shrink-0 grid-cols-2 gap-[2px]">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="size-[5px] rounded-[1px] bg-(--accent)" />
            ))}
          </span>
          <span className="truncate">
            morph <span className="text-steel-300">›</span> {plugin.name}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] tracking-[0.14em] text-steel-300 uppercase">
          {runDialog.host}
        </span>
      </div>

      <dl
        aria-label={runDialog.settingsLabel}
        className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 px-3.5 py-3 font-mono text-[11px] max-sm:hidden"
      >
        {runDialog.settings[id].map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-steel-300">{row.label}</dt>
            <dd className="text-right text-white/90">{row.value}</dd>
          </div>
        ))}
      </dl>

      {isRulePlugin(id) && <RuleControls id={id} />}

      <div className="px-3.5 pt-3 pb-3.5">
        {/* Visual only: the status line and the panel's stat carry the same information. */}
        <div aria-hidden className="h-1 overflow-hidden rounded-full bg-white/10">
          {/* Inline transform, not Tailwind's scale-x (that is the CSS `scale` property and would stack). */}
          <div
            ref={bar}
            style={{ transform: "scaleX(0)" }}
            className="h-full origin-left rounded-full bg-(--accent) shadow-[0_0_10px_var(--accent)]"
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0 font-mono text-[11px] leading-snug">
            {/* Only the state is announced; the count changes too often to read out. */}
            <p aria-live="polite" className="text-white/75">
              {status}
            </p>
            <p ref={count} aria-hidden className="text-white/55" />
          </div>
          <button
            type="button"
            onClick={runPlugin}
            disabled={running}
            data-idle={!running && !built}
            className="run-button inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-(--accent) bg-(--accent)/20 px-5 text-sm font-semibold text-white transition-colors duration-300 hover:bg-(--accent)/35 disabled:cursor-progress disabled:opacity-60"
          >
            {running ? (
              <span
                aria-hidden
                className="size-3.5 animate-spin rounded-full motion-reduce:animate-none border-2 border-white/30 border-t-white"
              />
            ) : (
              <svg aria-hidden viewBox="0 0 16 16" className="size-3 fill-current">
                <path d="M4 2.5v11l9-5.5z" />
              </svg>
            )}
            {running ? runDialog.running : built ? runDialog.again : runDialog.run}
          </button>
        </div>
      </div>
    </div>
  );
}
