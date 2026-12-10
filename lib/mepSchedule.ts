/**
 * When each element of a plugin's demo build appears, as a function of that
 * build's progress (0..1). Plain numbers, no three.js: the 3D systems animate
 * from it (components/three/mep) and the chapter panels count from it, so the
 * live counters always match what is on screen.
 */
import { DESIGN_ELEMENT_TIMES } from "./design";
import { ISO_BOM_TIMES } from "./iso";
import { SHEET_TIMES } from "./publish";
import { ELECTRICAL, HANGERS, SPRINKLER } from "./mep";
import { PLAN_TAGS } from "./plan";
import type { PluginId } from "./content";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/* ---------- Sprinkler ---------- */

/** Heads in placement order: branch by branch, snaking along each line. */
export const SPRINKLER_HEADS = SPRINKLER.branches.xs.flatMap((x, b) =>
  (b % 2 ? [...SPRINKLER.headZs].reverse() : SPRINKLER.headZs).map((z) => ({ x, z, branch: b })),
);
export const SPRINKLER_MAIN = [0, 0.3] as const;
export const sprinklerBranchWindow = (b: number) => [0.22 + 0.05 * b, 0.4 + 0.05 * b] as const;
export const sprinklerHeadStart = (i: number) =>
  Math.max(sprinklerBranchWindow(SPRINKLER_HEADS[i].branch)[1], 0.45 + 0.5 * (i / SPRINKLER_HEADS.length));
export const SPRINKLER_HEAD_POP = 0.06;
/** A head counts as placed half way through its pop. */
export const sprinklerHeadPlaced = (i: number) => sprinklerHeadStart(i) + SPRINKLER_HEAD_POP / 2;

/* ---------- Hangers ---------- */

export type HangerKind = "duct" | "pipe" | "tray";

/** Every hanger in the scene, grouped by the service it carries (the 3D adds its geometry). */
export const HANGER_PLAN: readonly { kind: HangerKind; x: number }[] = [
  ...HANGERS.duct.map((x) => ({ kind: "duct" as const, x })),
  ...HANGERS.pipe.map((x) => ({ kind: "pipe" as const, x })),
  ...HANGERS.tray.map((x) => ({ kind: "tray" as const, x })),
];
/** Placement sweeps along the building (by x) across all systems at once. */
const HANGER_RANK = new Map(
  HANGER_PLAN.map((_, i) => i)
    .sort((a, b) => HANGER_PLAN[a].x - HANGER_PLAN[b].x || a - b)
    .map((d, r) => [d, r]),
);
export const hangerStart = (i: number) => 0.8 * ((HANGER_RANK.get(i) ?? 0) / (HANGER_PLAN.length - 1));
export const HANGER_ROD = 0.1;
export const HANGER_SNAP = [0.08, 0.16] as const;
/** A hanger counts as placed half way through its snap. */
export const hangerPlaced = (i: number) => hangerStart(i) + (HANGER_SNAP[0] + HANGER_SNAP[1]) / 2;
/** Pipe and tray hangers fade in as their system finishes building (0..1). */
export const hangerGate = (kind: HangerKind, sprinkler: number, electrical: number) =>
  kind === "pipe" ? seg(sprinkler, 0.9, 1) : kind === "tray" ? seg(electrical, 0.9, 1) : 1;

/* ---------- Electrical ---------- */

const { tray, circuits, fixtureZs, wireY, wireStartZ } = ELECTRICAL;
const LAST_Z = Math.min(...fixtureZs);
const RUN_LENGTH = tray.y - wireY + (wireStartZ - LAST_Z);

export const ELECTRICAL_FIXTURES = circuits.flatMap((c, ci) => fixtureZs.map((z) => ({ x: c.x, z, circuit: ci })));
export const ELECTRICAL_TRAY = [0, 0.3] as const;
export const fixtureWindow = (i: number) => [0.24 + 0.018 * i, 0.32 + 0.018 * i] as const;
export const WIRE_DURATION = 0.26;
export const wireStart = (c: number) => 0.45 + 0.08 * c;
/** When circuit c's main run reaches the drop at z. */
export const dropStart = (c: number, z: number) =>
  wireStart(c) + WIRE_DURATION * ((tray.y - wireY + (wireStartZ - z)) / RUN_LENGTH);
export const DROP_DURATION = 0.035;
/** A fixture switches on as its drop connects; it counts as powered half way through. */
export const fixtureOnStart = (i: number) => {
  const f = ELECTRICAL_FIXTURES[i];
  return dropStart(f.circuit, f.z) + DROP_DURATION;
};
export const FIXTURE_SWITCH = 0.03;
export const fixturePowered = (i: number) => fixtureOnStart(i) + FIXTURE_SWITCH / 2;

/* ---------- Smart Annotation ---------- */

/*
 * Before → after: first the tags a person would place by hand pop in where
 * they land (overlapping, leaders crossing), then Smart Annotation moves each
 * one onto its clean rail. A tag counts once it sits on its rail.
 */
export const messyStart = (i: number) => 0.02 + 0.028 * i;
export const MESSY_POP = 0.05;
/** When tag i starts moving onto its rail (the 3D view places it then). */
export const tagStart = (i: number) => 0.36 + 0.07 * i;
export const TAG_MOVE = 0.08;
/** 3D view: the leader draws over the second half of the move. */
export const TAG_LEADER = 0.06;
export const tagPlaced = (i: number) => tagStart(i) + TAG_MOVE;

/* ---------- Counters ---------- */

/** Which other systems are built when hangers run (pipe / tray hangers need them). */
export interface BuiltSystems {
  sprinkler: boolean;
  electrical: boolean;
}

const countAt = (times: readonly number[], p: number) => times.filter((t) => p >= t).length;

const SPRINKLER_TIMES = SPRINKLER_HEADS.map((_, i) => sprinklerHeadPlaced(i));
const FIXTURE_TIMES = ELECTRICAL_FIXTURES.map((_, i) => fixturePowered(i));
const TAG_TIMES = PLAN_TAGS.map((_, i) => tagPlaced(i));

/** Elements placed at build progress p, out of the total the demo places. */
export function placedAt(id: PluginId, p: number, built: BuiltSystems): { placed: number; total: number } {
  switch (id) {
    case "smartdesign":
      return { placed: countAt(DESIGN_ELEMENT_TIMES, p), total: DESIGN_ELEMENT_TIMES.length };
    case "isometric":
      return { placed: countAt(ISO_BOM_TIMES, p), total: ISO_BOM_TIMES.length };
    case "productivity":
      return { placed: countAt(SHEET_TIMES, p), total: SHEET_TIMES.length };
    case "sprinkler":
      return { placed: countAt(SPRINKLER_TIMES, p), total: SPRINKLER_TIMES.length };
    case "electrical":
      return { placed: countAt(FIXTURE_TIMES, p), total: FIXTURE_TIMES.length };
    case "annotation":
      return { placed: countAt(TAG_TIMES, p), total: TAG_TIMES.length };
    case "hangers": {
      const times = HANGER_PLAN.flatMap(({ kind }, i) =>
        kind === "duct" || (kind === "pipe" && built.sprinkler) || (kind === "tray" && built.electrical)
          ? [hangerPlaced(i)]
          : [],
      );
      return { placed: countAt(times, p), total: times.length };
    }
  }
}
