"use client";

import type { ReactNode } from "react";
import { useAppStore } from "@/lib/store";
import { enterExplore } from "@/components/three/explore/ExploreController";
import { Button, type ButtonVariant } from "./Button";

/** Opens the 3D explorer at the building. Not shown when the device has no WebGL. */
export function ExploreButton({ children, variant = "ghost" }: { children: ReactNode; variant?: ButtonVariant }) {
  const unsupported = useAppStore((s) => s.webgl === "unsupported");
  if (unsupported) return null;
  return (
    <Button variant={variant} onClick={() => enterExplore("exterior")} aria-haspopup="dialog">
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 stroke-current" fill="none" strokeWidth="1.4">
        <path d="M8 1.5l5.5 3.2v6.6L8 14.5l-5.5-3.2V4.7zM8 8l5.5-3.3M8 8v6.5M8 8L2.5 4.7" />
      </svg>
      {children}
    </Button>
  );
}
