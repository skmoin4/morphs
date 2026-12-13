"use client";

import { useId, type CSSProperties } from "react";
import { runDialog } from "@/lib/content";
import { useLevel1 } from "@/lib/level1";
import { DEFAULT_RULES, K_FACTORS, RULE_OPTIONS, type MepRules } from "@/lib/mep";
import { useAppStore } from "@/lib/store";
import { changeRules } from "./ExploreController";

const R = runDialog.rules;

/** Plugins whose layout follows design rules a visitor can change. */
export type RulePlugin = "sprinkler" | "hangers" | "electrical";
export const isRulePlugin = (id: string): id is RulePlugin => id === "sprinkler" || id === "hangers" || id === "electrical";

/**
 * The design rules in a plugin's dialog (sprinkler spacing and head family,
 * hanger spacing per service, fixtures per circuit). Each change works the
 * layout out again and the plugin places it straight away (changeRules), so
 * the 3D, the plan, the panel schedule and the counts all follow. Read-only
 * rows underneath say what the rules produced.
 */
export function RuleControls({ id }: { id: RulePlugin }) {
  const rules = useAppStore((s) => s.rules);
  const L = useLevel1();
  const set = (update: (r: MepRules) => MepRules) => changeRules(id, update);
  const changed = JSON.stringify(rules[id]) !== JSON.stringify(DEFAULT_RULES[id]);

  return (
    <fieldset className="border-t border-white/10 px-3.5 pt-3">
      <legend className="sr-only">{R.label}</legend>
      <div className="flex items-baseline justify-between gap-3">
        <p aria-hidden className="font-mono text-[10px] tracking-[0.16em] text-white uppercase">
          {R.label}
        </p>
        {changed && (
          <button
            type="button"
            onClick={() => set((r) => ({ ...r, [id]: DEFAULT_RULES[id] }))}
            className="-my-3 inline-flex min-h-11 items-center font-mono text-[11px] text-steel-300 underline-offset-4 transition-colors hover:text-white hover:underline"
          >
            {R.reset}
          </button>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-steel-300 max-sm:hidden">{R.hint}</p>

      <div className="mt-2 grid gap-1">
        {id === "sprinkler" && (
          <>
            <Slider
              label={R.sprinkler.spacing}
              options={RULE_OPTIONS.sprinklerSpacing}
              value={rules.sprinkler.spacing}
              format={R.metres}
              onChange={(v) => set((r) => ({ ...r, sprinkler: { ...r.sprinkler, spacing: v } }))}
            />
            <Segmented
              label={R.sprinkler.family}
              options={K_FACTORS}
              value={rules.sprinkler.k}
              onChange={(k) => set((r) => ({ ...r, sprinkler: { ...r.sprinkler, k } }))}
            />
          </>
        )}
        {id === "hangers" && (
          <>
            <Slider
              label={R.hangers.duct}
              options={RULE_OPTIONS.ductHangers}
              value={rules.hangers.duct}
              format={R.metres}
              onChange={(v) => set((r) => ({ ...r, hangers: { ...r.hangers, duct: v } }))}
            />
            <Slider
              label={R.hangers.tray}
              options={RULE_OPTIONS.trayHangers}
              value={rules.hangers.tray}
              format={R.metres}
              onChange={(v) => set((r) => ({ ...r, hangers: { ...r.hangers, tray: v } }))}
            />
          </>
        )}
        {id === "electrical" && (
          <Slider
            label={R.electrical.perCircuit}
            options={RULE_OPTIONS.perCircuit}
            value={rules.electrical.perCircuit}
            format={R.count}
            onChange={(v) => set((r) => ({ ...r, electrical: { perCircuit: v } }))}
          />
        )}
      </div>

      {/* What the rules produced: announced when it changes. */}
      <dl aria-live="polite" className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-[11px]">
        {(id === "sprinkler"
          ? [
              [R.sprinkler.heads, String(L.sprinkler.heads.length)],
              [R.sprinkler.branches, String(L.sprinkler.branchXs.length)],
              [R.sprinkler.coverage, R.area(L.sprinkler.sx * L.sprinkler.sz)],
            ]
          : id === "hangers"
            ? [
                [R.hangers.pipe, R.hangers.pipeValue],
                [R.hangers.total, String(L.hangers.length)],
                [R.hangers.fittings, R.hangers.fittingsValue],
              ]
            : [
                [R.electrical.circuits, String(L.circuits.length)],
                [R.electrical.balance, R.electrical.balanceValue],
              ]
        ).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-steel-300">{label}</dt>
            <dd className="text-right text-white tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </fieldset>
  );
}

/** A slider over a rule's stops (lib/mep.ts RULE_OPTIONS): it moves by stop, not by unit. */
function Slider({
  label,
  options,
  value,
  format,
  onChange,
}: {
  label: string;
  options: readonly number[];
  value: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const inputId = useId();
  const text = format(value);
  const at = Math.max(0, options.indexOf(value));
  const last = options.length - 1;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3">
      <label htmlFor={inputId} className="font-mono text-[11px] text-steel-300">
        {label}
      </label>
      <output htmlFor={inputId} className="font-mono text-[11px] text-white tabular-nums">
        {text}
      </output>
      <input
        id={inputId}
        type="range"
        min={0}
        max={last}
        step={1}
        value={at}
        aria-valuetext={text}
        onChange={(e) => {
          const v = options[Number(e.target.value)];
          if (v !== undefined && v !== value) onChange(v);
        }}
        className="rule-slider col-span-2 h-11 w-full cursor-pointer"
        style={{ "--fill": `${(at / last) * 100}%` } as CSSProperties}
      />
    </div>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mt-1 flex items-center justify-between gap-3">
      <span aria-hidden className="font-mono text-[11px] text-steel-300">
        {label}
      </span>
      <span className="inline-flex gap-0.5 rounded-full border border-white/15 bg-ink-950/40 p-0.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => value !== o && onChange(o)}
            className="inline-flex min-h-11 min-w-13 items-center justify-center rounded-full px-3 font-mono text-[11px] text-steel-300 transition-colors duration-300 hover:text-white aria-pressed:bg-(--accent)/25 aria-pressed:text-white"
          >
            {o}
          </button>
        ))}
      </span>
    </div>
  );
}
