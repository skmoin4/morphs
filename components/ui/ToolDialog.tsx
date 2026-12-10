"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { useLenis } from "lenis/react";
import { toolLibrary as T } from "@/lib/content";
import { TOOL_PACKAGES, type PackageId, type Tool } from "@/lib/toolCatalog";

export type ListedTool = Tool & { pkg: PackageId };

export const pkgById = (id: PackageId) => TOOL_PACKAGES.find((p) => p.id === id)!;
/** Sets the package accent (`--accent`) for Tailwind `(--accent)` utilities. */
export const pkgAccent = (id: PackageId) => ({ "--accent": pkgById(id).hex }) as CSSProperties;

interface ToolDialogProps {
  /** The tools prev / next steps through (the current filter, or one package). */
  list: readonly ListedTool[];
  openNo: number | null;
  onChange: (no: number | null) => void;
  /**
   * Stops page scrolling while open. Off when opened over another dialog that
   * already did (closing this one must not restart the page under it).
   */
  lockScroll?: boolean;
}

/**
 * One tool's full entry: purpose, features, benefits, workflow. Native
 * <dialog> (focus trap, Esc); arrow keys step through `list`.
 */
export function ToolDialog({ list, openNo, onChange, lockScroll = true }: ToolDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const lenis = useLenis();
  const index = list.findIndex((t) => t.no === openNo);
  const tool = index >= 0 ? list[index] : null;
  const pkg = tool ? pkgById(tool.pkg) : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (tool && !dialog.open) {
      dialog.showModal();
      if (lockScroll) lenis?.stop();
    } else if (!tool && dialog.open) {
      dialog.close();
    }
  }, [tool, lenis, lockScroll]);

  const step = (d: number) => {
    if (index < 0 || list.length < 2) return;
    onChange(list[(index + d + list.length) % list.length].no);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        onChange(null);
        if (lockScroll) lenis?.start();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
      className="video-modal m-auto w-[min(820px,calc(100vw-1.5rem))] max-w-none overflow-visible bg-transparent p-0 text-white"
    >
      {tool && pkg && (
        <div
          data-lenis-prevent
          style={pkgAccent(tool.pkg)}
          className="glass max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 sm:p-8"
        >
          <div className="flex items-start justify-between gap-4">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tracking-[0.14em] uppercase">
              <span className="inline-flex items-center gap-2 text-(--accent)">
                <span aria-hidden className="size-2 rounded-full bg-(--accent)" />
                {pkg.name}
              </span>
              <span className="text-steel-300">
                {tool.category} · {T.toolLabel(tool.no)}
              </span>
            </p>
            <CloseButton label={T.close} onClick={() => ref.current?.close()} />
          </div>

          <h3 id={titleId} className="mt-4 text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            {tool.name}
          </h3>
          <p className="mt-3 text-lg leading-relaxed text-steel-300">{tool.purpose}</p>

          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            <ListCard title={T.features} items={tool.features} />
            <ListCard title={T.benefits} items={tool.benefits} />
          </div>

          <h4 className="mt-7 font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">{T.workflow}</h4>
          <ol className="mt-3 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
            {tool.workflow.map((s, i) => (
              <li key={s} className="relative rounded-xl border border-white/8 bg-white/[0.04] px-4 py-3">
                <span className="font-mono text-[11px] text-(--accent)">0{i + 1}</span>
                <span className="mt-1 block text-sm leading-snug font-medium">{s}</span>
              </li>
            ))}
          </ol>

          {list.length > 1 && (
            <div className="mt-7 flex items-center justify-between gap-3 border-t border-white/10 pt-5">
              <StepButton label={T.prev} onClick={() => step(-1)} dir={-1} />
              <span className="font-mono text-[11px] text-steel-300 tabular-nums">
                {index + 1} / {list.length}
              </span>
              <StepButton label={T.next} onClick={() => step(1)} dir={1} />
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center rounded-full border border-white/15 transition-colors hover:border-(--accent)"
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 stroke-current" fill="none" strokeWidth="1.6">
        <path d="M3 3l10 10M13 3L3 13" />
      </svg>
    </button>
  );
}

function ListCard({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-ink-950/50 p-5">
      <h4 className="font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">{title}</h4>
      <ul className="mt-3 space-y-2">
        {items.map((it) => (
          <li key={it} className="flex gap-2.5 text-[15px] leading-snug text-white/90">
            <span aria-hidden className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-(--accent)" />
            {it}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StepButton({ label, onClick, dir }: { label: string; onClick: () => void; dir: 1 | -1 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 px-4 text-sm font-medium transition-colors hover:border-(--accent)"
    >
      {dir < 0 && <span aria-hidden>←</span>}
      <span className="max-sm:sr-only">{label}</span>
      {dir > 0 && <span aria-hidden>→</span>}
    </button>
  );
}
