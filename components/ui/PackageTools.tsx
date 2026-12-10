"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLenis } from "lenis/react";
import { toolLibrary } from "@/lib/content";
import { useAppStore } from "@/lib/store";
import { categoriesOf, type PackageId } from "@/lib/toolCatalog";
import { CloseButton, pkgAccent, pkgById, ToolDialog, type ListedTool } from "./ToolDialog";

const T = toolLibrary.packageTools;

/**
 * "All 39 tools in MorphLab-Annotation": a plugin panel's way into its whole
 * tool guide package. Opens the package's tools grouped by category; a tool
 * opens its full entry on top (prev / next step through the package). Works
 * the same in the scroll chapters, explore mode and the kiosk, which has no
 * tool library section of its own.
 */
export function PackageTools({ pkg, className = "" }: { pkg: PackageId; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const lenis = useLenis();
  const [open, setOpen] = useState(false);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const attract = useAppStore((s) => s.attract);
  const info = pkgById(pkg);
  const tools: ListedTool[] = info.tools.map((t) => ({ ...t, pkg }));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      lenis?.stop();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, lenis]);

  // Kiosk: the attract loop takes the screen back, so nothing stays open over it
  // (adjusted while rendering, React's pattern for state that follows a prop).
  const [wasAttract, setWasAttract] = useState(attract);
  if (attract !== wasAttract) {
    setWasAttract(attract);
    if (attract) {
      setOpen(false);
      setOpenNo(null);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        style={pkgAccent(pkg)}
        className={`group inline-flex min-h-11 items-center gap-2.5 rounded-full text-sm font-medium text-white/85 transition-colors hover:text-white ${className}`}
      >
        <span aria-hidden className="grid shrink-0 grid-cols-3 gap-[2px]">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="size-[3px] rounded-[1px] bg-(--accent)" />
          ))}
        </span>
        <span className="underline decoration-white/25 underline-offset-4 transition-colors group-hover:decoration-(--accent)">
          {T.open(info.tools.length, info.name)}
        </span>
        <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5">
          →
        </span>
      </button>

      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onClose={() => {
          setOpen(false);
          // Explore mode keeps the page paused under it.
          if (!useAppStore.getState().exploreOpen) lenis?.start();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="video-modal m-auto w-[min(880px,calc(100vw-1.5rem))] max-w-none overflow-visible bg-transparent p-0 text-white"
      >
        {open && (
          <div
            data-lenis-prevent
            style={pkgAccent(pkg)}
            className="glass max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-(--accent) uppercase">
                  <span aria-hidden className="size-2 rounded-full bg-(--accent)" />
                  {toolLibrary.count(info.tools.length, info.tools.length)}
                </p>
                <h3 id={titleId} className="mt-3 text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
                  {info.name}
                </h3>
              </div>
              <CloseButton label={T.close} onClick={() => ref.current?.close()} />
            </div>
            <p className="mt-3 max-w-2xl leading-relaxed text-steel-300">{T.lead}</p>

            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {categoriesOf(info).map((category) => (
                <section key={category} className="min-w-0">
                  <h4 className="font-mono text-[11px] tracking-[0.16em] text-steel-300 uppercase">{category}</h4>
                  <ul className="mt-2 grid grid-cols-1 gap-1">
                    {tools
                      .filter((t) => t.category === category)
                      .map((t) => (
                        <li key={t.no}>
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            onClick={() => setOpenNo(t.no)}
                            className="group flex min-h-11 w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition-colors hover:border-white/10 hover:bg-white/[0.05] focus-visible:border-(--accent)"
                          >
                            <span className="w-6 shrink-0 font-mono text-[11px] text-steel-300 tabular-nums">
                              {String(t.no).padStart(2, "0")}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] leading-snug font-medium">{t.name}</span>
                              <span className="block truncate text-xs text-steel-300">{t.purpose}</span>
                            </span>
                            <span
                              aria-hidden
                              className="text-white/40 transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-(--accent)"
                            >
                              →
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
            </div>
            <p className="mt-8 text-sm text-steel-300/80">{toolLibrary.source}</p>
          </div>
        )}
      </dialog>

      <ToolDialog list={tools} openNo={openNo} onChange={setOpenNo} lockScroll={false} />
    </>
  );
}
