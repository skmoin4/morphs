"use client";

import { useEffect } from "react";

/** A lost GPU context that three does not restore by then reloads the page. */
const CONTEXT_RELOAD_MS = 4000;
/** Long runs reload once (in the attract loop, when nobody is using it) to start fresh. */
const FRESH_START_MS = 6 * 60 * 60 * 1000;

/**
 * Shared shell of every exhibition kiosk (/kiosk, /kiosk/hospital): built to
 * run unattended all day on the stand PC. Marks the page as a kiosk (big touch
 * targets, no cursor: globals.css), keeps the screen awake, blocks the context
 * menu and browser zoom, reloads after a GPU loss three cannot recover, and
 * mirrors the attract loop onto <html data-attract> (reloading once after a
 * long run, while nobody is using it).
 */
export function useKioskShell(attract: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kiosk = "";

    const block = (e: Event) => e.preventDefault();
    // Ctrl + wheel is browser zoom (and touchpad pinch); the explorers zoom the camera themselves.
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
      window.removeEventListener("contextmenu", block);
      window.removeEventListener("wheel", noZoom);
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release().catch(() => undefined);
      window.clearTimeout(reload);
      window.removeEventListener("webglcontextlost", lost, true);
      window.removeEventListener("webglcontextrestored", restored, true);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (!attract) {
      delete root.dataset.attract;
      return;
    }
    root.dataset.attract = "";
    if (performance.now() > FRESH_START_MS) window.location.reload();
    return () => {
      delete root.dataset.attract;
    };
  }, [attract]);
}
