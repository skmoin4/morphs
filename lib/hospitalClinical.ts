/**
 * Clinical layers on the detailed floors: room pressure and airflow, medical
 * gas zones, essential power branches.
 *
 * The structural IFC has no rooms, so the room layout is ILLUSTRATIVE: rooms
 * sit on the real column grid between the real cores and corridor lines
 * (theatre suite on P6, intensive care on FL10). Every count shown is counted
 * from this layout and its rules.
 *
 * TODO(client): the rules are sample design values (pressure and air changes
 * after ASHRAE 170, outlets and branches typical of NFPA 99 / HTM 02-01
 * practice). Replace with the engineer of record's values and the real room
 * layout once the architectural model is shared.
 */
import { CORES, levelById, type LevelId } from "./hospital";
import { floorContext, type FloorContext } from "./hospitalPreview";

export type ClinicalLayer = "pressure" | "gas" | "power";
export const CLINICAL_LAYERS: readonly ClinicalLayer[] = ["pressure", "gas", "power"];

export type RoomType =
  | "or"
  | "sterileCore"
  | "sterileStore"
  | "clean"
  | "soiled"
  | "pacu"
  | "staff"
  | "icu"
  | "aii"
  | "pe"
  | "nurse"
  | "support"
  | "plant"
  | "corridor";

export type Branch = "critical" | "lifeSafety" | "equipment" | "normal";
export type Gas = "o2" | "ma" | "vac" | "agss";
export const GASES: readonly Gas[] = ["o2", "ma", "vac", "agss"];

interface Rule {
  /** Relative pressure: +2 most positive (theatres), 0 neutral, -1 negative. */
  pressure: -1 | 0 | 1 | 2;
  /** Minimum total and outdoor air changes per hour, where the standard sets them. */
  ach: number | null;
  oa: number | null;
  outlets: Partial<Record<Gas, number>>;
  branch: Branch;
  /** Isolated power (theatres). */
  ips?: boolean;
}

/** TODO(client): sample rules, see the header. */
export const RULES: Record<RoomType, Rule> = {
  or: { pressure: 2, ach: 20, oa: 4, outlets: { o2: 2, ma: 2, vac: 3, agss: 1 }, branch: "critical", ips: true },
  sterileCore: { pressure: 1, ach: 4, oa: 2, outlets: {}, branch: "normal" },
  sterileStore: { pressure: 1, ach: 4, oa: 2, outlets: {}, branch: "normal" },
  clean: { pressure: 1, ach: 4, oa: 2, outlets: {}, branch: "normal" },
  soiled: { pressure: -1, ach: 10, oa: 2, outlets: {}, branch: "normal" },
  pacu: { pressure: 0, ach: 6, oa: 2, outlets: { o2: 2, ma: 2, vac: 2 }, branch: "critical" },
  staff: { pressure: 0, ach: null, oa: null, outlets: {}, branch: "normal" },
  icu: { pressure: 0, ach: 6, oa: 2, outlets: { o2: 2, ma: 2, vac: 3 }, branch: "critical" },
  aii: { pressure: -1, ach: 12, oa: 2, outlets: { o2: 2, ma: 2, vac: 3 }, branch: "critical" },
  pe: { pressure: 1, ach: 12, oa: 2, outlets: { o2: 2, ma: 2, vac: 3 }, branch: "critical" },
  nurse: { pressure: 0, ach: null, oa: null, outlets: {}, branch: "critical" },
  support: { pressure: 0, ach: null, oa: null, outlets: {}, branch: "normal" },
  plant: { pressure: 0, ach: null, oa: null, outlets: {}, branch: "equipment" },
  corridor: { pressure: 0, ach: null, oa: null, outlets: {}, branch: "lifeSafety" },
};

/** Beds (outlet sets) per room: recovery rooms hold two bays. */
const BAYS: Partial<Record<RoomType, number>> = { pacu: 2 };

export interface Door {
  /** Door centre on the room edge (world x / z, floor-relative). */
  x: number;
  z: number;
  /** Which way the neighbour lies along z (+1 or -1). */
  dir: 1 | -1;
  /** The neighbour's pressure. */
  to: number;
}

export interface Room {
  type: RoomType;
  /** Shown name, e.g. "OR 3" (numbered rooms only). */
  name: string | null;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  doors: Door[];
  /** Gas zone (index into zones), or -1. */
  zone: number;
}

export interface GasZone {
  /** Zone valve box: on the corridor wall outside the zone. */
  x: number;
  z: number;
  outlets: Record<Gas, number>;
  rooms: number;
}

export interface Panel {
  kind: "critical" | "lifeSafety" | "ips";
  x: number;
  z: number;
  /** Feed from the riser: polyline in plan. */
  feed: [number, number][];
  name: string | null;
}

export interface ClinicalLayout {
  rooms: Room[];
  zones: GasZone[];
  panels: Panel[];
  stats: {
    pressure: { or: number; positive: number; negative: number; doors: number; aii: number; pe: number; icu: number };
    gas: { zones: number; outlets: Record<Gas, number>; total: number };
    power: { critical: number; ips: number; lifeSafety: number; normal: number; equipment: number };
  };
}

/** Column grid lines along x (clustered column centres), inside the plate. */
function gridX(ctx: FloorContext, x0: number, x1: number): number[] {
  const xs = ctx.structure.columns.map((c) => (c.x0 + c.x1) / 2).sort((a, b) => a - b);
  const lines: number[] = [];
  for (const x of xs) {
    const last = lines[lines.length - 1];
    if (last === undefined || x - last > 2) lines.push(x);
  }
  const inner = lines.filter((x) => x > x0 + 2.5 && x < x1 - 2.5);
  return [x0, ...inner, x1];
}

/** Free spans of [x0, x1] once the cores' x ranges are taken out. */
function freeSpans(x0: number, x1: number, min = 2.6): [number, number][] {
  const blocks = CORES.tower.map((c) => [c.x - c.w / 2, c.x + c.w / 2] as const).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = x0;
  for (const [a, b] of blocks) {
    if (b <= cur || a >= x1) continue;
    if (a - cur >= min) out.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (x1 - cur >= min) out.push([cur, x1]);
  return out;
}

const room = (type: RoomType, x0: number, x1: number, z0: number, z1: number, name: string | null = null): Room => ({
  type,
  name,
  x0,
  x1,
  z0,
  z1,
  doors: [],
  zone: -1,
});

/** A door in the middle of the room's edge towards a neighbour at `edgeZ`. */
function door(r: Room, edgeZ: number, to: number) {
  const dir: 1 | -1 = edgeZ > (r.z0 + r.z1) / 2 ? 1 : -1;
  r.doors.push({ x: (r.x0 + r.x1) / 2, z: edgeZ, dir, to });
}

const CORRIDOR = 2.6;
const CORE_BAND_END = Math.max(...CORES.tower.map((c) => c.z + c.d / 2));

/** P6: theatres in two rows either side of a sterile core, recovery to the south, support among the cores. */
function theatreFloor(ctx: FloorContext): Room[] {
  const { fp } = ctx;
  const x0 = fp.x - fp.width / 2;
  const x1 = fp.x + fp.width / 2;
  const z0 = fp.z - fp.depth / 2;
  const z1 = fp.z + fp.depth / 2;
  const [sa, sb] = ctx.spines;
  const aN = sa - CORRIDOR / 2;
  const aS = sa + CORRIDOR / 2;
  const bN = sb - CORRIDOR / 2;
  const bS = sb + CORRIDOR / 2;
  const rooms: Room[] = [room("corridor", x0, x1, aN, aS), room("corridor", x0, x1, bN, bS)];
  const grid = gridX(ctx, x0, x1);
  const bays = grid.slice(0, -1).map((a, i) => [a, grid[i + 1]] as const);

  // Middle band: theatres either side of the sterile core; the end bays hold stores and soiled utility.
  const coreW = 4.2;
  const mid = (aS + bN) / 2;
  const c0 = mid - coreW / 2;
  const c1 = mid + coreW / 2;
  let or = 0;
  bays.forEach(([a, b], i) => {
    const end = i === 0 || i === bays.length - 1;
    if (end) {
      const west = i === 0;
      const top = room(west ? "sterileStore" : "soiled", a, b, aS, mid);
      const bottom = room(west ? "clean" : "soiled", a, b, mid, bN);
      door(top, aS, 0);
      door(bottom, bN, 0);
      rooms.push(top, bottom);
      return;
    }
    const north = room("or", a, b, aS, c0, `OR ${++or}`);
    door(north, aS, 0);
    door(north, c0, RULES.sterileCore.pressure);
    rooms.push(north);
  });
  bays.slice(1, -1).forEach(([a, b]) => {
    const south = room("or", a, b, c1, bN, `OR ${++or}`);
    door(south, c1, RULES.sterileCore.pressure);
    door(south, bN, 0);
    rooms.push(south);
  });
  const core = room("sterileCore", bays[1][0], bays[bays.length - 2][1], c0, c1, "Sterile core");
  rooms.push(core);

  // South band: recovery, with a staff base and soiled holding at the ends.
  bays.forEach(([a, b], i) => {
    const type: RoomType = i === 0 ? "staff" : i === bays.length - 1 ? "soiled" : "pacu";
    const r = room(type, a, b, bS, z1);
    door(r, bS, 0);
    rooms.push(r);
  });

  // North band, among the cores: support rooms off corridor A.
  const northTypes: RoomType[] = ["staff", "clean", "support", "soiled", "plant"];
  freeSpans(x0, x1).forEach(([a, b], i) => {
    const r = room(northTypes[i % northTypes.length], a, b, z0, aN);
    door(r, aN, 0);
    rooms.push(r);
  });
  return rooms;
}

/** FL10: intensive care rooms along the south facade, isolation at the ends, support among the cores. */
function intensiveCareFloor(ctx: FloorContext): Room[] {
  const { fp } = ctx;
  const x0 = fp.x - fp.width / 2;
  const x1 = fp.x + fp.width / 2;
  const z0 = fp.z - fp.depth / 2;
  const z1 = fp.z + fp.depth / 2;
  const [s] = ctx.spines;
  const cN = s - CORRIDOR / 2;
  const cS = s + CORRIDOR / 2;
  const rooms: Room[] = [room("corridor", x0, x1, cN, cS)];

  // Facade rooms, two per structural bay; a staff zone between them and the corridor.
  const roomDepth = 6.8;
  const inner = z1 - roomDepth;
  rooms.push(room("nurse", x0, x1, cS, inner, "Staff zone"));
  const grid = gridX(ctx, x0, x1);
  const spans: [number, number][] = [];
  grid.slice(0, -1).forEach((a, i) => {
    const b = grid[i + 1];
    if (b - a > 7) spans.push([a, (a + b) / 2], [(a + b) / 2, b]);
    else spans.push([a, b]);
  });
  const numbers: Partial<Record<RoomType, number>> = {};
  const prefix: Partial<Record<RoomType, string>> = { icu: "ICU", aii: "AII", pe: "PE" };
  spans.forEach(([a, b], i) => {
    const last = spans.length - 1;
    // Isolation at both ends (negative), one protective room next to the first (positive).
    const type: RoomType = i === 0 || i === last ? "aii" : i === 1 ? "pe" : "icu";
    numbers[type] = (numbers[type] ?? 0) + 1;
    const r = room(type, a, b, inner, z1, `${prefix[type]} ${numbers[type]}`);
    door(r, inner, 0);
    rooms.push(r);
  });

  // North: nurse base between the cores and the corridor; support rooms among the cores.
  rooms.push(room("nurse", x0, x1, CORE_BAND_END, cN, "Nurse base"));
  const northTypes: RoomType[] = ["clean", "soiled", "support", "staff", "plant"];
  freeSpans(x0, x1).forEach(([a, b], i) => {
    const r = room(northTypes[i % northTypes.length], a, b, z0, CORE_BAND_END);
    door(r, CORE_BAND_END, 0);
    rooms.push(r);
  });
  return rooms;
}

const emptyOutlets = (): Record<Gas, number> => ({ o2: 0, ma: 0, vac: 0, agss: 0 });

/** Patient bays (outlet sets) in a room. */
export const roomBays = (r: Room): number => BAYS[r.type] ?? 1;

/** A room's outlets by gas: the rule's set times its bays. */
export function roomOutlets(r: Room): Record<Gas, number> {
  const out = emptyOutlets();
  addOutlets(out, r);
  return out;
}

function addOutlets(into: Record<Gas, number>, r: Room) {
  const bays = roomBays(r);
  for (const g of GASES) into[g] += (RULES[r.type].outlets[g] ?? 0) * bays;
}

/** Zones: one per theatre (each its own valve), recovery and intensive care in runs of up to eight beds. */
function gasZones(rooms: Room[]): GasZone[] {
  const zones: GasZone[] = [];
  const served = rooms.filter((r) => GASES.some((g) => (RULES[r.type].outlets[g] ?? 0) > 0));
  const make = (members: Room[]) => {
    const d = members[0].doors[0];
    const z: GasZone = {
      x: members.reduce((s, r) => s + (r.x0 + r.x1) / 2, 0) / members.length,
      z: d ? d.z + d.dir * 0.4 : members[0].z0,
      outlets: emptyOutlets(),
      rooms: members.length,
    };
    for (const r of members) {
      addOutlets(z.outlets, r);
      r.zone = zones.length;
    }
    zones.push(z);
  };
  for (const r of served.filter((r) => r.type === "or")) make([r]);
  const rest = served.filter((r) => r.type !== "or").sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < rest.length; ) {
    let beds = 0;
    const group: Room[] = [];
    while (i < rest.length && beds + (BAYS[rest[i].type] ?? 1) <= 8) {
      beds += BAYS[rest[i].type] ?? 1;
      group.push(rest[i++]);
    }
    if (!group.length) group.push(rest[i++]);
    make(group);
  }
  return zones;
}

/** Branch panels by the core nearest the middle; an isolated power panel outside every theatre. */
function powerPanels(ctx: FloorContext, rooms: Room[]): Panel[] {
  const corridor = rooms.find((r) => r.type === "corridor")!;
  const cz = (corridor.z0 + corridor.z1) / 2;
  const core = [...CORES.tower].sort((a, b) => Math.abs(a.x - ctx.fp.x) - Math.abs(b.x - ctx.fp.x))[0];
  const riserZ = core.z + core.d / 2 + 0.3;
  const panels: Panel[] = [
    { kind: "critical", x: core.x - 1.2, z: riserZ, feed: [], name: null },
    { kind: "lifeSafety", x: core.x + 1.2, z: riserZ, feed: [], name: null },
  ];
  for (const r of rooms) {
    if (!RULES[r.type].ips) continue;
    const d = r.doors[0];
    const x = (r.x0 + r.x1) / 2 + 2;
    const z = d.z - d.dir * 0.3;
    panels.push({
      kind: "ips",
      x,
      z,
      name: r.name,
      // Riser, down the corridor, into the room.
      feed: [
        [core.x - 1.2, riserZ],
        [core.x - 1.2, cz],
        [x, cz],
        [x, z],
      ],
    });
  }
  return panels;
}

function build(ctx: FloorContext): ClinicalLayout {
  const level = levelById(ctx.id);
  const rooms = level.zone === "tower" ? intensiveCareFloor(ctx) : theatreFloor(ctx);
  const zones = gasZones(rooms);
  const panels = powerPanels(ctx, rooms);
  const count = (t: RoomType) => rooms.filter((r) => r.type === t).length;
  const outlets = emptyOutlets();
  for (const z of zones) for (const g of GASES) outlets[g] += z.outlets[g];
  const branch = (b: Branch) => rooms.filter((r) => r.type !== "corridor" && RULES[r.type].branch === b).length;
  return {
    rooms,
    zones,
    panels,
    stats: {
      pressure: {
        or: count("or"),
        positive: rooms.filter((r) => RULES[r.type].pressure > 0).length,
        negative: rooms.filter((r) => RULES[r.type].pressure < 0).length,
        doors: rooms.reduce((s, r) => s + r.doors.filter((d) => d.to !== RULES[r.type].pressure).length, 0),
        aii: count("aii"),
        pe: count("pe"),
        icu: count("icu"),
      },
      gas: { zones: zones.length, outlets, total: GASES.reduce((s, g) => s + outlets[g], 0) },
      power: {
        critical: branch("critical"),
        ips: rooms.filter((r) => RULES[r.type].ips).length,
        lifeSafety: count("corridor"),
        normal: branch("normal"),
        equipment: branch("equipment"),
      },
    },
  };
}

const cache = new Map<LevelId, ClinicalLayout | null>();

/** The detailed floor's clinical layout (null for other levels). */
export function clinicalLayout(id: LevelId): ClinicalLayout | null {
  if (!cache.has(id)) {
    const ctx = floorContext(id);
    cache.set(id, ctx ? build(ctx) : null);
  }
  return cache.get(id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Colours                                                            */
/* ------------------------------------------------------------------ */

export const PRESSURE_COLOR: Record<number, string> = {
  2: "#6fe3ff",
  1: "#1ba3e0",
  0: "#7890a0",
  [-1]: "#ff4d4d",
};
export const BRANCH_COLOR: Record<Branch, string> = {
  critical: "#ffb547",
  lifeSafety: "#ff4d4d",
  equipment: "#9fb3c1",
  normal: "#3c4c58",
};
/** Gas zones alternate through medical-gas purples. */
export const ZONE_COLORS = ["#b98cff", "#8f6bff", "#d6b3ff", "#7a55e0"] as const;
export const GAS_COLOR = "#b98cff";

/** Plan-like view of the floor for the layers. */
export function clinicalPreset(id: LevelId) {
  const level = levelById(id);
  const fp = level.fp;
  const reach = Math.max(fp.width * 1.15, fp.depth * 1.5) * 1.4;
  const target: [number, number, number] = [fp.x, level.elevation, fp.z + 1];
  return {
    position: [target[0] + reach * 0.16, target[1] + reach * 1.0, target[2] + reach * 0.5] as [number, number, number],
    target,
    minDistance: 20,
    maxDistance: 300,
  };
}

/* ------------------------------------------------------------------ */
/* Labels                                                             */
/* ------------------------------------------------------------------ */

export type ClinicalMark =
  | { kind: "room"; anchor: [number, number, number]; room: Room }
  | { kind: "zone"; anchor: [number, number, number]; zone: GasZone; index: number; room: Room | null }
  | { kind: "panel"; anchor: [number, number, number]; panel: Panel };

/** Label height above the floor finish, m. */
const LABEL_Y = 2.6;

const marks = new Map<string, ClinicalMark[]>();

/** A few labelled points per layer: one of each kind of room, some zone valves, the panels. */
export function clinicalMarks(id: LevelId, layer: ClinicalLayer): ClinicalMark[] {
  const key = `${id}|${layer}`;
  const cached = marks.get(key);
  if (cached) return cached;
  const layout = clinicalLayout(id);
  const out: ClinicalMark[] = [];
  if (layout) {
    const y = levelById(id).elevation + LABEL_Y;
    const centre = (r: Room): [number, number, number] => [(r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2];
    if (layer === "pressure") {
      const ors = layout.rooms.filter((r) => r.type === "or");
      const picks: Room[] = [];
      if (ors.length) picks.push(ors[0], ors[Math.floor(ors.length * 0.75)]);
      for (const t of ["sterileCore", "soiled", "pacu", "aii", "pe", "icu"] as RoomType[]) {
        const all = layout.rooms.filter((r) => r.type === t);
        const r = t === "icu" ? all[Math.floor(all.length / 2)] : all[0];
        if (r) picks.push(r);
      }
      for (const r of picks) out.push({ kind: "room", anchor: centre(r), room: r });
    } else if (layer === "gas") {
      layout.zones.forEach((zone, index) => {
        const room = layout.rooms.find((r) => r.zone === index) ?? null;
        const isOr = room?.type === "or";
        // Every non-theatre zone, and two of the theatres' own valves.
        const orIndex = isOr ? layout.rooms.filter((r) => r.type === "or").indexOf(room) : -1;
        if (isOr && orIndex !== 0 && orIndex !== 7) return;
        out.push({ kind: "zone", anchor: [zone.x, y - 1, zone.z], zone, index, room });
      });
    } else {
      const ips = layout.panels.filter((p) => p.kind === "ips");
      const picks = [...layout.panels.filter((p) => p.kind !== "ips"), ips[0], ips[ips.length - 1]].filter(Boolean);
      for (const p of picks) out.push({ kind: "panel", anchor: [p.x, y - 1, p.z], panel: p });
    }
  }
  marks.set(key, out);
  return out;
}
