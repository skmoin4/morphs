"use client";

import { useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { pluginById, pluginsSection } from "@/lib/content";
import { useAppStore } from "@/lib/store";

/**
 * Plugin demo video (CLAUDE.md §5.4 "Watch demo"). Native <dialog>: focus
 * trap, Esc and inert background come from the browser. Shows a placeholder
 * until the client sends Revit recordings (content.ts demoVideo).
 */
export function VideoModal() {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useAppStore((s) => s.videoPlugin);
  const close = useAppStore((s) => s.closeVideo);
  const lenis = useLenis();
  const plugin = id ? pluginById(id) : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (id && !dialog.open) {
      dialog.showModal();
      lenis?.stop();
    } else if (!id && dialog.open) {
      dialog.close();
    }
  }, [id, lenis]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="video-title"
      onClose={() => {
        close();
        // Explore mode keeps the page paused under it.
        if (!useAppStore.getState().exploreOpen) lenis?.start();
      }}
      // Click on the backdrop (the dialog box itself, outside the content) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="video-modal m-auto w-[min(960px,calc(100vw-2rem))] max-w-none overflow-visible bg-transparent p-0 text-white"
    >
      {plugin && (
        <div className="glass rounded-3xl p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id="video-title" className="text-lg font-semibold sm:text-xl">
              {plugin.name}
              <span aria-hidden className="ml-3 font-mono text-[11px] tracking-[0.18em] text-steel-300 uppercase">
                {pluginsSection.watchDemo}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label={pluginsSection.video.close}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/15 transition-colors hover:border-morph-400"
            >
              <svg aria-hidden viewBox="0 0 16 16" className="size-4 stroke-current" fill="none" strokeWidth="1.6">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </div>
          {plugin.demoVideo ? (
            <video src={plugin.demoVideo} controls autoPlay playsInline className="aspect-video w-full rounded-2xl bg-black" />
          ) : (
            <div
              className="grid aspect-video w-full place-items-center rounded-2xl border border-white/10 bg-ink-900"
              style={{ boxShadow: `inset 0 0 120px -40px ${plugin.accent.hex}` }}
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <span
                  aria-hidden
                  className="grid size-16 place-items-center rounded-full border"
                  style={{ borderColor: plugin.accent.hex, color: plugin.accent.hex }}
                >
                  <svg viewBox="0 0 16 16" className="ml-0.5 size-5 fill-current">
                    <path d="M4 2.5v11l9-5.5z" />
                  </svg>
                </span>
                <p className="font-mono text-xs tracking-[0.18em] text-steel-300 uppercase">
                  {pluginsSection.video.placeholder}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
