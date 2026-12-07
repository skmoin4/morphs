"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { View } from "@react-three/drei";
import { useAppStore } from "@/lib/store";
import { VIEW_PRIORITY } from "./CanvasRoot.constants";

interface SectionViewProps {
  /** Positions / sizes the 3D box (the wrapper). */
  className?: string;
  children: ReactNode;
  index?: number;
}

/**
 * A DOM box whose 3D children render into the persistent canvas (drei View),
 * after the stage scene. The box must stay transparent: the canvas sits behind
 * the page content. `data-3d-region` lets the custom cursor trust 3D hover state
 * only while the pointer is really over this box. While on screen it keeps the
 * canvas render loop running.
 *
 * Note: with the desktop EffectComposer active, Views render after it and are
 * not tone-mapped or bloomed. Keep View content simple (icons, wireframes).
 *
 * WARNING (currently unused, see Phase 7): drei <View> re-points the canvas
 * event source (`events.connected`) to its own element while mounted, which
 * would stop the stage's body-level events (building hover / click). It also
 * renders with autoClear off, so content trails unless the canvas is cleared
 * every frame. Solve both before using this.
 */
export function SectionView({ className = "", children, index = VIEW_PRIORITY }: SectionViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const changeActiveViews = useAppStore((s) => s.changeActiveViews);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let onScreen = false;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === onScreen) return;
      onScreen = entry.isIntersecting;
      changeActiveViews(onScreen ? 1 : -1);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      if (onScreen) changeActiveViews(-1);
    };
  }, [changeActiveViews]);

  return (
    <div ref={ref} data-3d-region className={className}>
      <View index={index} className="absolute inset-0">
        {children}
      </View>
    </div>
  );
}
