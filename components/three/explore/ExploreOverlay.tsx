"use client";

import { useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { explore } from "@/lib/content";
import { exploreDom } from "@/lib/explore";
import { useAppStore } from "@/lib/store";
import { ExploreController } from "./ExploreController";
import { HotspotButtons, HUD } from "./HUD";
import { PickTooltip, PropertiesPanel } from "./PropertiesPanel";
import { SidePanel } from "./SidePanel";

/**
 * Full-screen explore mode over the persistent stage (CLAUDE.md §5). While it
 * is open the page behind is hidden and inert, scrolling is paused and focus
 * stays inside; leaving restores focus to whatever opened it.
 */
export function ExploreOverlay() {
  const open = useAppStore((s) => s.exploreOpen);
  const setRegion = useAppStore((s) => s.setExploreRegion);
  const changeStageUsers = useAppStore((s) => s.changeStageUsers);
  const lenis = useLenis();
  const curtain = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    exploreDom.curtain = curtain.current;
    return () => {
      exploreDom.curtain = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const chrome = [...document.querySelectorAll<HTMLElement>("[data-site-chrome]")];
    root.classList.add("explore-open");
    chrome.forEach((el) => (el.inert = true));
    changeStageUsers(1);
    dialog.current?.focus({ preventScroll: true });
    return () => {
      root.classList.remove("explore-open");
      chrome.forEach((el) => (el.inert = false));
      changeStageUsers(-1);
    };
  }, [open, changeStageUsers]);

  useEffect(() => {
    if (!open || !lenis) return;
    lenis.stop();
    return () => lenis.start();
  }, [open, lenis]);

  return (
    <>
      {open && (
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label={explore.dialogLabel}
          tabIndex={-1}
          className="explore-overlay fixed inset-0 z-60"
        >
          {/* Takes orbit drags and building clicks (the canvas raycasts through it). */}
          <div ref={setRegion} data-3d-region className="absolute inset-0 touch-none" />
          <HotspotButtons />
          <HUD />
          <SidePanel />
          <PropertiesPanel />
          <PickTooltip />
          <ExploreController />
        </div>
      )}
      {/* Covers the hand-back to the page camera on exit. */}
      <div ref={curtain} aria-hidden className="pointer-events-none fixed inset-0 z-70 bg-ink-950 opacity-0" />
    </>
  );
}
