/**
 * When each element of a plugin's demo build appears, as a function of that
 * build's progress (0..1). Plain numbers, no three.js: the 3D systems animate
 * from it (components/three/mep) and the chapter panels count from it, so the
 * live counters always match what is on screen. Rule-driven systems take the
 * layout (lib/mep.ts Level1) they are building.
 */
import { DESIGN_ELEMENT_TIMES } from "./design";
import { ISO_BOM_TIMES } from "./iso";
import { SHEET_TIMES } from "./publish";
import { derive } from "./level1";
import { ELECTRICAL, hangerCount, type HangerKind, type Level1 } from "./mep";
import { PLAN_TAGS } from "./plan";
import { pluginById, pluginsSection, type PluginId } from "./content";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
/** Position of item i of n spread over 0..1 (0 when there is only one). */
const spread = (i: number, n: number) => (n > 1 ? i / (n - 1) : 0);

/* ---------- Sprinkler ---------- */

export const SPRINKLER_MAIN = [0, 0.3] as const;
export const sprinklerBranchWindow = (L: Level1, b: number) => {
  const k = 0.3 * spread(b, L.sprinkler.branchXs.length);
  return [0.22 + k, 0.4 + k] as const;
};
export const sprinklerHeadStart = (L: Level1, i: number) => {
  const heads = L.sprinkler.heads;
  return Math.max(sprinklerBranchWindow(L, heads[i].branch)[1], 0.45 + 0.5 * (i / heads.length));
};
export const SPRINKLER_HEAD_POP = 0.06;
/** A head counts as placed half way through its pop. */
export const sprinklerHeadPlaced = (L: Level1, i: number) => sprinklerHeadStart(L, i) + SPRINKLER_HEAD_POP / 2;

/* ---------- Hangers ---------- */

export type { HangerKind };

/** Placement sweeps along the building (by x) across all systems at once. */
const hangerRank = derive(
  (L) =>
    new Map(
      L.hangers
        .map((_, i) => i)
        .sort((a, b) => L.hangers[a].x - L.hangers[b].x || a - b)
        .map((d, r) => [d, r]),
    ),
);
export const hangerStart = (L: Level1, i: number) =>
  0.8 * spread(hangerRank(L).get(i) ?? 0, L.hangers.length);
export const HANGER_ROD = 0.1;
export const HANGER_SNAP = [0.08, 0.16] as const;
/** A hanger counts as placed half way through its snap. */
export const hangerPlaced = (L: Level1, i: number) => hangerStart(L, i) + (HANGER_SNAP[0] + HANGER_SNAP[1]) / 2;
/** Pipe and tray hangers fade in as their system finishes building (0..1). */
export const hangerGate = (kind: HangerKind, sprinkler: number, electrical: number) =>
  kind === "pipe" ? seg(sprinkler, 0.9, 1) : kind === "tray" ? seg(electrical, 0.9, 1) : 1;

/* ---------- Electrical ---------- */

export const ELECTRICAL_TRAY = [0, 0.3] as const;
/** Fixtures are all in before the wiring starts, so re-wiring for a new rule leaves them in place. */
export const fixtureWindow = (i: number) => [0.24 + 0.0105 * i, 0.32 + 0.0105 * i] as const;
/** Smart Loop wiring of one circuit, home run and every run, takes this share of the build. */
export const WIRE_DURATION = 0.26;
export const DROP_DURATION = 0.035;
export const FIXTURE_SWITCH = 0.03;

/** One wire run of a circuit: the home run (from = -1, out of the tray) or fixture to fixture. */
export interface WireRun {
  from: number;
  to: number;
  /** Build window. */
  t0: number;
  t1: number;
}

/**
 * Smart Loop timeline: circuits start one after another; each draws its
 * home run, then its runs fixture to fixture, at one speed. A fixture's drop
 * connects the moment the run reaching it arrives.
 */
export const electricalSchedule = derive((L) => {
  const { tray, wireY, wireStartZ } = ELECTRICAL;
  const f = L.fixtures;
  const drop = new Array<number>(f.length).fill(1);
  const circuits = L.circuits.map((c, ci) => {
    const start = 0.45 + 0.24 * spread(ci, L.circuits.length);
    const root = f[c.fixtures[0]];
    const parts = [
      { from: -1, to: c.fixtures[0], len: tray.y - wireY + Math.abs(wireStartZ - root.z) },
      ...c.edges.map((e) => ({ ...e, len: Math.abs(f[e.from].x - f[e.to].x) + Math.abs(f[e.from].z - f[e.to].z) })),
    ];
    const total = parts.reduce((s, r) => s + r.len, 0);
    let at = start;
    const runs: WireRun[] = parts.map((r) => {
      const t0 = at;
      at += (WIRE_DURATION * r.len) / total;
      drop[r.to] = at;
      return { from: r.from, to: r.to, t0, t1: at };
    });
    return { start, runs };
  });
  return { circuits, drop };
});

export const wireStart = (L: Level1, c: number) => electricalSchedule(L).circuits[c].start;
/** When fixture i's drop starts (the run reaching it has arrived). */
export const dropStart = (L: Level1, i: number) => electricalSchedule(L).drop[i];
/** When circuit c's home run reaches its first fixture (the circuit is numbered on the panel). */
export const circuitNumbered = (L: Level1, c: number) => electricalSchedule(L).circuits[c].runs[0].t1;
/** A fixture switches on as its drop connects; it counts as powered half way through. */
export const fixtureOnStart = (L: Level1, i: number) => dropStart(L, i) + DROP_DURATION;
export const fixturePowered = (L: Level1, i: number) => fixtureOnStart(L, i) + FIXTURE_SWITCH / 2;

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

const sprinklerTimes = derive((L) => L.sprinkler.heads.map((_, i) => sprinklerHeadPlaced(L, i)));
const fixtureTimes = derive((L) => L.fixtures.map((_, i) => fixturePowered(L, i)));
const TAG_TIMES = PLAN_TAGS.map((_, i) => tagPlaced(i));

/** Elements placed at build progress p, out of the total the demo places. */
export function placedAt(
  L: Level1,
  id: PluginId,
  p: number,
  built: BuiltSystems,
): { placed: number; total: number } {
  const count = (times: readonly number[]) => ({ placed: countAt(times, p), total: times.length });
  switch (id) {
    case "smartdesign":
      return count(DESIGN_ELEMENT_TIMES);
    case "isometric":
      return count(ISO_BOM_TIMES);
    case "productivity":
      return count(SHEET_TIMES);
    case "sprinkler":
      return count(sprinklerTimes(L));
    case "electrical":
      return count(fixtureTimes(L));
    case "annotation":
      return count(TAG_TIMES);
    case "hangers":
      return count(
        L.hangers.flatMap(({ kind }, i) =>
          kind === "duct" || (kind === "pipe" && built.sprinkler) || (kind === "tray" && built.electrical)
            ? [hangerPlaced(L, i)]
            : [],
        ),
      );
  }
}

/** Stat line under a plugin panel, from the layout it built (rule-driven systems count what is there). */
export function demoStat(L: Level1, id: PluginId, built: BuiltSystems): string | null {
  switch (id) {
    case "sprinkler":
      return pluginsSection.sprinklerStat(L.sprinkler.heads.length, L.sprinkler.branchXs.length);
    case "electrical":
      return pluginsSection.electricalStat(L.fixtures.length, L.circuits.length);
    case "hangers":
      return pluginsSection.hangersStat(hangerCount(L, built));
    default:
      return pluginById(id).demoStat;
  }
}
