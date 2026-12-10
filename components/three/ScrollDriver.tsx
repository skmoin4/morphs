"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MathUtils } from "three";
import { useIsMobile, useReducedMotion } from "@/lib/hooks";
import {
  CHAPTER_ORDER,
  chapterBuild,
  chapterDrift,
  chapterPresence,
  journeyPosition,
  storyExplode,
  storyLift,
  storyWork,
  storyXray,
} from "@/lib/journey";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";

const PRESENCE_KEYS = Object.keys(stageFrame.presence) as (keyof typeof stageFrame.presence)[];

/** Smoothing on top of Lenis, so pinned scrubs feel weighted, not mechanical. */
const DAMPING = 7;

/**
 * Turns the sections' scroll progress into stage state every frame: camera
 * journey position, exploded / lifted floors, work light, each plugin's
 * build progress and the chapter camera drift. Pure functions of scroll
 * (lib/journey.ts), so the scene is identical whichever way you arrive.
 * Idle unless the camera mode is "scroll".
 */
export function ScrollDriver() {
  const isMobile = useIsMobile();
  const reduced = useReducedMotion();
  const visible = useAppStore((s) => s.stageVisible);
  const smooth = useRef({ hero: 0, story: 0, approaches: CHAPTER_ORDER.map(() => 0), chapters: CHAPTER_ORDER.map(() => 0), live: false });

  // Coming back on screen (after the footer, or an anchor jump): snap, don't sweep.
  useEffect(() => {
    if (!visible) smooth.current.live = false;
  }, [visible]);

  useFrame((_, rawDelta) => {
    if (stageFrame.cameraMode !== "scroll") return;
    const s = smooth.current;
    const snap = reduced || !s.live;
    s.live = true;
    const dt = Math.min(rawDelta, 0.1);
    const follow = (from: number, to: number) => (snap ? to : MathUtils.damp(from, to, DAMPING, dt));

    s.hero = follow(s.hero, stageFrame.heroProgress);
    s.story = follow(s.story, stageFrame.storyProgress);
    s.approaches = s.approaches.map((a, i) => follow(a, stageFrame.chapterApproach[i]));
    s.chapters = s.chapters.map((c, i) => follow(c, stageFrame.chapterProgress[i]));

    stageFrame.journey = journeyPosition(s.hero, s.story, s.approaches);
    // Mobile: simpler move, no exploded view (PROMPTS.md Phase 5).
    stageFrame.explode = isMobile ? 0 : storyExplode(s.story);
    stageFrame.lift = storyLift(s.story);
    stageFrame.work = storyWork(s.story);
    const xray = storyXray(s.story);
    stageFrame.xray.enter = xray.enter;
    stageFrame.xray.exit = xray.exit;
    for (const key of PRESENCE_KEYS) {
      const i = CHAPTER_ORDER.indexOf(key);
      stageFrame.presence[key] = chapterPresence(s.approaches[i] ?? 0, s.approaches[i + 1] ?? 0);
    }
    CHAPTER_ORDER.forEach((id, i) => {
      stageFrame.mep[id].current = chapterBuild(s.chapters[i]);
      // Reduced motion: the camera holds the preset itself.
      stageFrame.chapterDrift[i] = reduced ? 0 : chapterDrift(s.chapters[i]);
    });
  });

  return null;
}
