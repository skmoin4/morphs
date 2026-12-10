"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { stills } from "@/lib/content";
import { useAppStore } from "@/lib/store";

type Scene = keyof typeof stills;

/**
 * No WebGL (CLAUDE.md §7): static renders of the stage take the canvas's place
 * behind the page. The night building behind the hero, and Level 1 with every
 * system built behind the plugin story. Portrait screens get their own crops.
 * Images are lazy, so only the ones on screen ever load.
 */
export function StageFallback() {
  // The hospital page shows its own message and lists instead of these renders.
  const unsupported = useAppStore((s) => s.webgl === "unsupported" && s.scene === "office");
  const visible = useAppStore((s) => s.stageVisible);
  const [scene, setScene] = useState<Scene>("exterior");

  // Level 1 once the plugin story reaches the middle of the screen.
  useEffect(() => {
    const story = unsupported ? document.getElementById("plugins") : null;
    if (!story) return;
    const io = new IntersectionObserver(([entry]) => setScene(entry.isIntersecting ? "level1" : "exterior"), {
      rootMargin: "-50% 0px -50% 0px",
    });
    io.observe(story);
    return () => io.disconnect();
  }, [unsupported]);

  if (!unsupported) return null;

  return (
    <div aria-hidden data-on={visible} className="stage-fallback fixed inset-0 z-0">
      {(Object.keys(stills) as Scene[]).map((key) => (
        <div key={key} data-on={key === scene} className="stage-fallback-still absolute inset-0">
          <Image
            src={stills[key].landscape}
            alt=""
            fill
            sizes="100vw"
            className="object-cover portrait:hidden"
          />
          <Image
            src={stills[key].portrait}
            alt=""
            fill
            sizes="100vw"
            className="object-cover object-top landscape:hidden"
          />
        </div>
      ))}
    </div>
  );
}
