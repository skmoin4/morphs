"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { kiosk, site } from "@/lib/content";
import { useAppStore } from "@/lib/store";
import { ExploreOverlay } from "@/components/three/explore/ExploreOverlay";
import { enterExplore, startAttract } from "@/components/three/explore/ExploreController";
import { VideoModal } from "@/components/ui/VideoModal";
import { AttractScreen } from "./AttractScreen";

/** A lost GPU context that three does not restore by then reloads the page. */
const CONTEXT_RELOAD_MS = 4000;
/** Long runs reload once (in the attract loop, when nobody is using it) to start fresh. */
const FRESH_START_MS = 6 * 60 * 60 * 1000;

/**
 * Exhibition kiosk (CLAUDE.md §5 "/kiosk"): the explorer only, full screen,
 * starting in the attract loop. Built to run unattended all day on the stand
 * PC: screen kept awake, no context menu or zoom, GPU loss recovered.
 */
export function KioskApp() {
  const webgl = useAppStore((s) => s.webgl);
  const stageReady = useAppStore((s) => s.stageReady);
  const open = useAppStore((s) => s.exploreOpen);
  const attract = useAppStore((s) => s.attract);
  const setKiosk = useAppStore((s) => s.setKiosk);
  const changeStageUsers = useAppStore((s) => s.changeStageUsers);
  const started = useRef(false);

  // Kiosk mode on: the stage renders behind the start-up screen while it compiles.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kiosk = "";
    setKiosk(true);
    changeStageUsers(1);

    const block = (e: Event) => e.preventDefault();
    // Ctrl + wheel is browser zoom (and touchpad pinch); the explorer zooms the camera itself.
    const noZoom = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    window.addEventListener("contextmenu", block);
    window.addEventListener("wheel", noZoom, { passive: false });

    let lock: WakeLockSentinel | null = null;
    const keepAwake = () => {
      if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => (lock = sentinel))
        .catch(() => undefined);
    };
    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);

    // webglcontextlost does not bubble: listen in the capture phase.
    let reload = 0;
    const lost = () => {
      window.clearTimeout(reload);
      reload = window.setTimeout(() => window.location.reload(), CONTEXT_RELOAD_MS);
    };
    const restored = () => window.clearTimeout(reload);
    window.addEventListener("webglcontextlost", lost, true);
    window.addEventListener("webglcontextrestored", restored, true);

    return () => {
      delete root.dataset.kiosk;
      setKiosk(false);
      changeStageUsers(-1);
      window.removeEventListener("contextmenu", block);
      window.removeEventListener("wheel", noZoom);
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release().catch(() => undefined);
      window.clearTimeout(reload);
      window.removeEventListener("webglcontextlost", lost, true);
      window.removeEventListener("webglcontextrestored", restored, true);
    };
  }, [setKiosk, changeStageUsers]);

  // First frames are on screen: open the explorer straight into the attract loop.
  useEffect(() => {
    if (webgl !== "ok" || !stageReady || started.current) return;
    started.current = true;
    enterExplore("exterior");
    startAttract();
  }, [webgl, stageReady]);

  useEffect(() => {
    const root = document.documentElement;
    if (!attract) {
      delete root.dataset.attract;
      return;
    }
    root.dataset.attract = "";
    if (performance.now() > FRESH_START_MS) window.location.reload();
  }, [attract]);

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
