"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { kiosk, site } from "@/lib/content";
import { useAppStore } from "@/lib/store";
import { ExploreOverlay } from "@/components/three/explore/ExploreOverlay";
import { enterExplore, startAttract } from "@/components/three/explore/ExploreController";
import { VideoModal } from "@/components/ui/VideoModal";
import { AttractScreen } from "./AttractScreen";
import { useKioskShell } from "./useKioskShell";

/**
 * Exhibition kiosk (CLAUDE.md §5 "/kiosk"): the explorer only, full screen,
 * starting in the attract loop. The stand-PC shell (wake lock, no zoom, GPU
 * loss recovery) is shared with the hospital kiosk: useKioskShell.
 */
export function KioskApp() {
  const webgl = useAppStore((s) => s.webgl);
  const stageReady = useAppStore((s) => s.stageReady);
  const open = useAppStore((s) => s.exploreOpen);
  const attract = useAppStore((s) => s.attract);
  const setKiosk = useAppStore((s) => s.setKiosk);
  const changeStageUsers = useAppStore((s) => s.changeStageUsers);
  const started = useRef(false);

  useKioskShell(attract);

  // Kiosk mode on: the stage renders behind the start-up screen while it compiles.
  useEffect(() => {
    setKiosk(true);
    changeStageUsers(1);
    return () => {
      setKiosk(false);
      changeStageUsers(-1);
    };
  }, [setKiosk, changeStageUsers]);

  // First frames are on screen: open the explorer straight into the attract loop.
  useEffect(() => {
    if (webgl !== "ok" || !stageReady || started.current) return;
    started.current = true;
    enterExplore("exterior");
    startAttract();
  }, [webgl, stageReady]);

  const unsupported = webgl === "unsupported";
  const loading = !unsupported && !open;

  return (
    <main className="kiosk relative h-svh overflow-hidden">
      <h1 className="sr-only">{kiosk.title}</h1>
      <ExploreOverlay />
      <AttractScreen />
      <VideoModal />

      {/* Start-up screen: covers the canvas while shaders compile. */}
      <div
        aria-hidden={!loading && !unsupported}
        data-done={!loading && !unsupported}
        className="kiosk-boot fixed inset-0 z-80 grid place-items-center bg-ink-950 px-8 text-center"
      >
        <div className="flex max-w-xl flex-col items-center gap-8">
          <Image
            src={site.logo.src}
            alt={site.logo.alt}
            width={site.logo.width}
            height={site.logo.height}
            priority
            className="h-14 w-auto"
          />
          {unsupported ? (
            <div role="alert" className="flex flex-col gap-3">
              <p className="font-display text-2xl font-semibold">{kiosk.unsupported.title}</p>
              <p className="text-steel-300">{kiosk.unsupported.body}</p>
            </div>
          ) : (
            <div role="status" className="flex flex-col items-center gap-4">
              <span aria-hidden className="kiosk-boot-bar" />
              <span className="font-mono text-xs tracking-[0.18em] text-steel-300 uppercase">{kiosk.loading}</span>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
