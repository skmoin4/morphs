import type { CSSProperties } from "react";

/** Same proportions as the 3D building (24 × 16 m footprint, 4 storeys of 4 m). */
const FLOORS = 4;

/**
 * Slowly turning wireframe of the MorphLab building (Why section background).
 * Pure CSS 3D: no second WebGL view, nothing to load, and it simply holds
 * still with reduced motion. Decorative.
 */
export function WireframeBuilding({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`wire-scene ${className}`}>
      <div className="wire-model">
        <div className="wire-ground" />
        {Array.from({ length: FLOORS }, (_, i) => (
          <div key={i} className="wire-floor" style={{ "--i": i } as CSSProperties}>
            <div className="wire-face wire-front" />
            <div className="wire-face wire-back" />
            <div className="wire-face wire-side wire-right" />
            <div className="wire-face wire-side wire-left" />
            <div className="wire-slab" />
          </div>
        ))}
        <div className="wire-roof" />
      </div>
    </div>
  );
}
