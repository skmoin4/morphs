/**
 * The current Level 1 layout, from the design rules in the store. One layout
 * object per rules object (memoised), so per-frame code can call level1()
 * every frame and React code can key on it.
 */
import { useAppStore } from "./store";
import { buildLevel1, DEFAULT_RULES, type Level1, type MepRules } from "./mep";

const cache = new WeakMap<MepRules, Level1>();

export function layoutFor(rules: MepRules): Level1 {
  let L = cache.get(rules);
  if (!L) {
    L = buildLevel1(rules);
    cache.set(rules, L);
  }
  return L;
}

/** The layout with the demo's default rules (scroll story, static copy). */
export const defaultLevel1 = () => layoutFor(DEFAULT_RULES);

/** Current layout, outside React (useFrame, DOM paint loops). */
export const level1 = () => layoutFor(useAppStore.getState().rules);

/** Current layout in React: re-renders when a rule changes. */
export function useLevel1(): Level1 {
  return layoutFor(useAppStore((s) => s.rules));
}

/** Memoise a value derived from a layout (one per layout object). */
export function derive<T>(fn: (L: Level1) => T): (L: Level1) => T {
  const memo = new WeakMap<Level1, T>();
  return (L) => {
    let v = memo.get(L);
    if (v === undefined) {
      v = fn(L);
      memo.set(L, v);
    }
    return v;
  };
}
