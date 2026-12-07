"use client";

import Image from "next/image";
import { explore, kiosk, site } from "@/lib/content";
import { useAppStore } from "@/lib/store";
import { wakeFromAttract } from "@/components/three/explore/ExploreController";

/**
 * Kiosk attract loop (CLAUDE.md §5 "/kiosk"): the auto tour plays underneath
 * while this layer catches the first touch anywhere on screen. That touch only
 * wakes the explorer (keeping the current view); it never fires a 3D action.
 */
export function AttractScreen() {
  const attract = useAppStore((s) => s.attract);
  const state = useAppStore((s) => s.exploreState);

  return (
    <button
      type="button"
      aria-label={kiosk.attractLabel}
      onClick={wakeFromAttract}
      data-on={attract}
      data-state={state}
      inert={!attract}
      className="attract fixed inset-0 z-65 block w-full"
    >
      <span className="attract-prompt">
        <span aria-hidden className="attract-touch">
          <i />
          <i />
        </span>
        <span className="flex flex-col items-start gap-1.5 text-left">
          <span className="font-display text-4xl leading-none font-semibold tracking-tight">{explore.attract}</span>
          <span className="font-mono text-sm tracking-[0.14em] text-steel-300 uppercase">{kiosk.attractSub}</span>
        </span>
        <Image
          src={site.logo.src}
          alt=""
          width={site.logo.width}
          height={site.logo.height}
          className="ml-4 h-9 w-auto border-l border-white/12 pl-6 max-md:hidden"
        />
      </span>
    </button>
  );
}
