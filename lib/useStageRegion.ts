"use client";

import { useEffect, type RefObject } from "react";
import { useAppStore } from "./store";

/**
 * Marks a section that shows the fixed 3D stage through it. The canvas renders
 * while at least one such section is on screen and pauses otherwise.
 */
export function useStageRegion(ref: RefObject<HTMLElement | null>) {
  const changeStageUsers = useAppStore((s) => s.changeStageUsers);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let counted = false;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === counted) return;
      counted = entry.isIntersecting;
      changeStageUsers(counted ? 1 : -1);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      if (counted) changeStageUsers(-1);
    };
  }, [ref, changeStageUsers]);
}
