"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { useLenis } from "lenis/react";
import { toolLibrary as T } from "@/lib/content";
import { ALL_TOOLS, categoriesOf, TOOL_PACKAGES, type PackageId } from "@/lib/toolCatalog";
import { pkgAccent as accent, pkgById, ToolDialog, type ListedTool as Listed } from "@/components/ui/ToolDialog";

/** Cards shown before "Show all" (a phone would otherwise scroll through 79). */
const LIMIT = 12;

/** Lower-case text a query is matched against. */
const haystack = new Map(
  ALL_TOOLS.map((t) => [
    t.no,
    [t.name, t.category, t.purpose, pkgById(t.pkg).name, ...t.features, ...t.benefits].join(" ").toLowerCase(),
  ]),
);

/**
 * Package tabs, search and category filter over the 79 tools; a card opens
 * the tool's full entry (purpose, features, benefits, workflow) in a dialog.
 */
export function ToolBrowser() {
  const [pkg, setPkg] = useState<PackageId | "all">("all");
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const lenis = useLenis();

  const selected = pkg === "all" ? null : pkgById(pkg);
  const categories = selected ? categoriesOf(selected) : [];

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return ALL_TOOLS.filter(
      (t) =>
        (pkg === "all" || t.pkg === pkg) &&
        (!category || t.category === category) &&
        words.every((w) => haystack.get(t.no)!.includes(w)),
    );
  }, [pkg, category, query]);

  const total = pkg === "all" ? ALL_TOOLS.length : selected!.tools.length;
  const limited = !expanded && list.length > LIMIT;
  const shown = limited ? list.slice(0, LIMIT) : list;

  const choosePkg = (id: PackageId | "all") => {
    setPkg(id);
    setCategory(null);
  };

  const collapse = () => {
    setExpanded(false);
    lenis?.scrollTo("#tools-grid", { offset: -140, duration: 1 });
  };

  return (
    <div>
      {/* Packages */}
      <div role="group" aria-label={T.packagesLabel} className="flex flex-wrap gap-2">
        <PackageButton
          pressed={pkg === "all"}
          onClick={() => choosePkg("all")}
          label={T.all}
          short={T.allShort}
          count={ALL_TOOLS.length}
        />
        {TOOL_PACKAGES.map((p) => (
          <PackageButton
            key={p.id}
            pressed={pkg === p.id}
            onClick={() => choosePkg(p.id)}
            label={p.name}
            short={p.short}
            count={p.tools.length}
            hex={p.hex}
          />
        ))}
      </div>

      {selected && <p className="mt-5 max-w-3xl leading-relaxed text-steel-300">{selected.summary}</p>}

      {/* Search + categories */}
      <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-start">
        <label className="relative block lg:w-96 lg:shrink-0">
          <span className="sr-only">{T.searchLabel}</span>
          <svg
            aria-hidden
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 stroke-steel-300"
            fill="none"
            strokeWidth="1.6"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={T.searchPlaceholder}
            className="min-h-12 w-full rounded-full border border-white/12 bg-ink-800/60 pr-4 pl-11 text-base text-white placeholder:text-steel-300/70 focus:border-morph-400 focus:outline-none"
          />
        </label>
        {categories.length > 1 && (
          <div role="group" aria-label={T.categoriesLabel} className="flex flex-wrap gap-2">
            <Chip pressed={category === null} onClick={() => setCategory(null)} label={T.allCategories} />
            {categories.map((c) => (
              <Chip key={c} pressed={category === c} onClick={() => setCategory(c)} label={c} />
            ))}
          </div>
        )}
      </div>

      <p aria-live="polite" className="mt-6 font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">
        {T.count(list.length, total)}
      </p>

      {/* Cards */}
      {list.length ? (
        <ul id="tools-grid" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((t) => (
            <li key={t.no}>
              <ToolCard tool={t} onOpen={() => setOpenNo(t.no)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-2xl border border-white/10 p-8 text-center">
          <p className="text-steel-300">{T.empty}</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory(null);
            }}
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-white/15 px-5 text-sm font-medium transition-colors hover:border-morph-400"
          >
            {T.clear}
          </button>
        </div>
      )}

      {list.length > LIMIT && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={limited ? () => setExpanded(true) : collapse}
            className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/15 px-6 text-sm font-semibold transition-colors hover:border-morph-400 hover:bg-white/5"
          >
            {limited ? T.showAll(list.length) : T.showLess}
            <svg
              aria-hidden
              viewBox="0 0 16 16"
              className={`size-3.5 stroke-current transition-transform ${limited ? "" : "rotate-180"}`}
              fill="none"
              strokeWidth="1.8"
            >
              <path d="M3.5 6l4.5 4.5L12.5 6" />
            </svg>
          </button>
        </div>
      )}

      <p className="mt-10 text-sm text-steel-300/80">{T.source}</p>

      <ToolDialog list={list} openNo={openNo} onChange={setOpenNo} />
    </div>
  );
}

function PackageButton({
  pressed,
  onClick,
  label,
  short,
  count,
  hex,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  /** Phones: the package name without the "MorphLab-" prefix. */
  short: string;
  count: number;
  hex?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      style={{ "--accent": hex ?? "#1BA3E0" } as CSSProperties}
      className="inline-flex min-h-11 items-center gap-2.5 rounded-full border border-white/12 px-4 text-sm font-medium text-white/85 transition-colors hover:border-white/30 aria-pressed:border-(--accent) aria-pressed:bg-white/8 aria-pressed:text-white"
    >
      {hex && <span aria-hidden className="size-2 rounded-full bg-(--accent)" />}
      <span className="sm:hidden">{short}</span>
      <span className="max-sm:hidden">{label}</span>
      <span className="font-mono text-[11px] text-steel-300 tabular-nums">{count}</span>
    </button>
  );
}

function Chip({ pressed, onClick, label }: { pressed: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="inline-flex min-h-11 items-center rounded-full border border-white/10 px-3.5 font-mono text-[11px] tracking-[0.08em] text-steel-300 uppercase transition-colors hover:border-white/25 hover:text-white aria-pressed:border-morph-400/70 aria-pressed:bg-morph-600/25 aria-pressed:text-white"
    >
      {label}
    </button>
  );
}

function ToolCard({ tool, onOpen }: { tool: Listed; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      style={accent(tool.pkg)}
      className="tool-card group relative flex h-full min-h-44 w-full flex-col overflow-hidden rounded-2xl border border-white/8 bg-ink-800/60 p-5 text-left transition-[border-color,transform,box-shadow] duration-500 ease-expo-out hover:-translate-y-0.5 hover:border-(--accent)/45 hover:shadow-[0_24px_48px_-32px_var(--accent)] focus-visible:border-(--accent)"
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-(--accent) opacity-50" />
      <span className="flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.14em] uppercase">
        <span className="truncate text-(--accent)">{tool.category}</span>
        <span className="shrink-0 text-steel-300 tabular-nums">{String(tool.no).padStart(2, "0")}</span>
      </span>
      <span className="mt-3 text-lg leading-snug font-semibold tracking-tight">{tool.name}</span>
      <span className="mt-2 line-clamp-3 text-sm leading-relaxed text-steel-300">{tool.purpose}</span>
      <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-xs font-medium text-white/70 transition-colors group-hover:text-white">
        {T.details}
        <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5">
          →
        </span>
      </span>
    </button>
  );
}
