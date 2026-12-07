import { useCallback, useSyncExternalStore } from "react";

/**
 * Subscribes to a CSS media query. Returns `serverFallback` during SSR and the
 * first client render, then the live value.
 */
export function useMediaQuery(query: string, serverFallback = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverFallback,
  );
}

export const MOBILE_QUERY = "(max-width: 767px)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
export const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
/** Copy stacked under the 3D with a bottom scrim (globals.css .stage-scrim): everything but wide landscape. */
export const STACKED_LAYOUT_QUERY = "not all and (min-width: 768px) and (orientation: landscape)";

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
export const useReducedMotion = () => useMediaQuery(REDUCED_MOTION_QUERY);
export const useFinePointer = () => useMediaQuery(FINE_POINTER_QUERY);

/** Non-hook check for use inside effects / event handlers. */
export const matches = (query: string): boolean => typeof window !== "undefined" && window.matchMedia(query).matches;
