/**
 * Loads the converted MEP models (tools/ifc/mep.mjs): every straight duct and
 * pipe of the building (runs.bin, decoded once and shared), and each level's
 * element table (labels, sizes, systems) on demand. Browser only.
 */
import { Matrix4, Vector3 } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { LEVELS, levelById, type HospitalPreset } from "./hospital";
import { MEP_GROUPS, MEP_KIND, MEP_LEVELS, MEP_RUNS } from "./hospitalMep";

/** Level index as the MEP data counts it: LEVELS order, then the roof. */
export const MEP_ROOF_INDEX = LEVELS.length;
export const mepLevelIndex = (id: string): number => MEP_LEVELS.findIndex((l) => l.id === id);

/** One shape's instances (boxes: rectangular ducts; round: round ducts and pipes). */
export interface MepRunSet {
  count: number;
  /** Instance matrices, 16 floats each. */
  matrices: Float32Array;
  /** Per instance: group, reveal order 0..1, system instance (-1: none), element index in its level's table. */
  meta: Float32Array;
  /** Per instance: level index (LEVELS order, MEP_ROOF_INDEX for the roof). */
  level: Float32Array;
  /** First instance of each level, and the count after the last (instances run level by level). */
  levelStart: Uint32Array;
}

export interface MepRuns {
  box: MepRunSet;
  round: MepRunSet;
  /** Per run: centre (m, site frame), 3 floats. */
  centre: Float32Array;
  /** Per run: unit direction, 3 floats. */
  axis: Float32Array;
  /** Per run: length, width or diameter, height (0 for round), m. */
  size: Float32Array;
  /** Per run: level index. */
  level: Uint8Array;
  /** Per run: group index. */
  group: Uint8Array;
}

let runs: Promise<MepRuns> | null = null;
/** The runs once decoded (camera presets and panels read them synchronously). */
let decoded: MepRuns | null = null;
export const mepRunsNow = (): MepRuns | null => decoded;

/** Every straight run of the building, decoded once. */
export function loadMepRuns(): Promise<MepRuns> {
  runs ??= fetch(MEP_RUNS.url)
    .then((r) => {
      if (!r.ok) throw new Error(`${MEP_RUNS.url}: ${r.status}`);
      return r.arrayBuffer();
    })
    .then(async (buf) => {
      await MeshoptDecoder.ready;
      const raw = new Uint8Array(MEP_RUNS.count * MEP_RUNS.stride);
      MeshoptDecoder.decodeVertexBuffer(raw, MEP_RUNS.count, MEP_RUNS.stride, new Uint8Array(buf));
      decoded = decodeRuns(raw);
      return decoded;
    });
  // A failed load can be retried (the next visit to the tab).
  runs.catch(() => (runs = null));
  return runs;
}

const m4 = new Matrix4();
const vx = new Vector3();
const vy = new Vector3();
const vz = new Vector3();

function decodeRuns(raw: Uint8Array): MepRuns {
  const n = MEP_RUNS.count;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const [ox, oy, oz] = MEP_RUNS.origin;
  const k = 1 / MEP_RUNS.scale;
  const centre = new Float32Array(n * 3);
  const axis = new Float32Array(n * 3);
  const size = new Float32Array(n * 3);
  const level = new Uint8Array(n);
  const group = new Uint8Array(n);
  const shape = new Uint8Array(n);
  let rounds = 0;
  for (let i = 0; i < n; i++) {
    const o = i * MEP_RUNS.stride;
    shape[i] = dv.getUint8(o + 21);
    if (shape[i] === 1) rounds++;
  }
  const make = (count: number): MepRunSet => ({
    count,
    matrices: new Float32Array(count * 16),
    meta: new Float32Array(count * 4),
    level: new Float32Array(count),
    levelStart: new Uint32Array(MEP_LEVELS.length + 1),
  });
  const box = make(n - rounds);
  const round = make(rounds);
  let b = 0;
  let r = 0;
  for (let i = 0; i < n; i++) {
    const o = i * MEP_RUNS.stride;
    const cx = ox + dv.getInt16(o, true) * k;
    const cy = oy + dv.getInt16(o + 2, true) * k;
    const cz = oz + dv.getInt16(o + 4, true) * k;
    // Run vector in 2 mm units, width vector and height in mm.
    vx.set(dv.getInt16(o + 6, true), dv.getInt16(o + 8, true), dv.getInt16(o + 10, true)).multiplyScalar(0.002);
    vz.set(dv.getInt16(o + 12, true), dv.getInt16(o + 14, true), dv.getInt16(o + 16, true)).multiplyScalar(0.001);
    const height = dv.getUint16(o + 18, true) * 0.001;
    const g = dv.getUint8(o + 20);
    const order = dv.getUint16(o + 22, true) / 65535;
    const inst = dv.getUint16(o + 24, true);
    const lvl = dv.getUint8(o + 26);
    const len = vx.length();
    const width = vz.length();
    centre.set([cx, cy, cz], i * 3);
    axis.set([vx.x / (len || 1), vx.y / (len || 1), vx.z / (len || 1)], i * 3);
    size.set([len, width, height], i * 3);
    level[i] = lvl;
    group[i] = g;
    // Columns: x along the run, z across it (width), y = z × x scaled to the height (round: the diameter).
    vy.crossVectors(vz, vx).normalize().multiplyScalar(shape[i] === 1 ? width : height);
    m4.makeBasis(vx, vy, vz).setPosition(cx, cy, cz);
    const set = shape[i] === 1 ? round : box;
    const j = shape[i] === 1 ? r++ : b++;
    m4.toArray(set.matrices, j * 16);
    // A level's table opens with its runs, in runs.bin order.
    set.meta.set([g, order, inst === 0xffff ? -1 : inst, i - (MEP_LEVELS[lvl]?.runs[0] ?? 0)], j * 4);
    set.level[j] = lvl;
  }
  // runs.bin is sorted by level, so each set's instances are too.
  for (const set of [box, round]) {
    let i = 0;
    for (let l = 0; l <= MEP_LEVELS.length; l++) {
      while (i < set.count && set.level[i] < l) i++;
      set.levelStart[l] = i;
    }
  }
  return { box, round, centre, axis, size, level, group };
}

/** Where to stand inside a level: the densest patches of services, spread over the plate. */
export interface MepStation {
  x: number;
  z: number;
  /** Height of the services there, m above the floor finish. */
  y: number;
}

export function mepStations(runs: MepRuns, level: number, elevation: number, height: number, max = 5): MepStation[] {
  const CELL = 6;
  const cells = new Map<string, { x: number; z: number; y: number; w: number }>();
  for (let i = 0; i < runs.level.length; i++) {
    if (runs.level[i] !== level) continue;
    const y = runs.centre[i * 3 + 1] - elevation;
    // Ceiling services only (not risers, not drains in the slab).
    if (y < 2 || y > height || Math.abs(runs.axis[i * 3 + 1]) > 0.5) continue;
    const x = runs.centre[i * 3];
    const z = runs.centre[i * 3 + 2];
    const key = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
    const c = cells.get(key) ?? { x: 0, z: 0, y: 0, w: 0 };
    const w = runs.size[i * 3] * (0.4 + runs.size[i * 3 + 1]);
    c.x += x * w;
    c.z += z * w;
    c.y += y * w;
    c.w += w;
    cells.set(key, c);
  }
  const ranked = [...cells.values()].sort((a, b) => b.w - a.w).map((c) => ({ x: c.x / c.w, z: c.z / c.w, y: c.y / c.w }));
  const out: MepStation[] = [];
  for (const c of ranked) {
    if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > 16)) out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Level tables                                                       */
/* ------------------------------------------------------------------ */

/** A level's elements: its runs first (in runs.bin order), then its meshes. Columns, one entry per element. */
export interface MepLevelTable {
  id: string;
  /** How many of the elements are runs. */
  runs: number;
  strings: string[];
  /** System names by global system index. */
  systems: Record<string, string>;
  kind: number[];
  group: number[];
  label: number[];
  detail: number[];
  /** Straight runs: length, cm (0 otherwise). */
  length: number[];
  /** Global system index, -1: none. */
  inst: number[];
  /** Reveal order, 0..1000. */
  order: number[];
}

const tables = new Map<string, Promise<MepLevelTable>>();

export function loadMepTable(id: string): Promise<MepLevelTable> {
  let t = tables.get(id);
  if (!t) {
    t = fetch(`/models/hospital/mep/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`${id}.json: ${r.status}`);
      return r.json() as Promise<MepLevelTable>;
    });
    t.catch(() => tables.delete(id));
    tables.set(id, t);
  }
  return t;
}

export type MepKindName = keyof typeof MEP_KIND;
const KIND_NAMES = Object.fromEntries(Object.entries(MEP_KIND).map(([k, v]) => [v, k])) as Record<number, MepKindName>;

/** What the page says about one element. */
export interface MepElementInfo {
  index: number;
  kind: MepKindName;
  label: string;
  /** Size and type data ("600 × 300", "VAV-1 · 243 L/s"), may be empty. */
  detail: string;
  groupIndex: number;
  group: (typeof MEP_GROUPS)[number];
  /** Straight runs: length, m. */
  length: number;
  /** Revit system name ("SAD 575"), or null. */
  system: string | null;
  inst: number;
}

export function mepElement(table: MepLevelTable, index: number): MepElementInfo | null {
  if (index < 0 || index >= table.kind.length) return null;
  const inst = table.inst[index];
  return {
    index,
    kind: KIND_NAMES[table.kind[index]] ?? "equipment",
    label: table.strings[table.label[index]] ?? "",
    detail: table.strings[table.detail[index]] ?? "",
    groupIndex: table.group[index],
    group: MEP_GROUPS[table.group[index]],
    length: table.length[index] / 100,
    system: inst >= 0 ? (table.systems[inst] ?? null) : null,
    inst,
  };
}

/** A system on one level: how many of its elements, and its straight length, m. */
export function mepSystemOnLevel(table: MepLevelTable, inst: number): { elements: number; length: number } {
  let elements = 0;
  let length = 0;
  for (let i = 0; i < table.inst.length; i++) {
    if (table.inst[i] !== inst) continue;
    elements++;
    length += table.length[i] / 100;
  }
  return { elements, length };
}

const stationCache = new Map<string, MepStation[]>();

/** The inside viewpoints of a level (none until the runs have loaded). */
export function stationsFor(id: string): MepStation[] {
  if (!decoded) return [];
  let s = stationCache.get(id);
  if (!s) {
    const li = mepLevelIndex(id);
    const level = LEVELS[li];
    s = level ? mepStations(decoded, li, level.elevation, level.height) : [];
    stationCache.set(id, s);
  }
  return s;
}

/**
 * Inside the opened level at one of its viewpoints: standing at eye height a
 * few metres from the services, towards the middle of the plate, looking up
 * and out at them.
 */
export function insidePreset(id: string, station: number): HospitalPreset | null {
  const st = stationsFor(id)[station];
  if (!st) return null;
  const level = levelById(id);
  let dx = level.fp.x - st.x;
  let dz = level.fp.z - st.z;
  let d = Math.hypot(dx, dz);
  if (d < 2) [dx, dz, d] = [1, 1, Math.SQRT2];
  const back = 7.5;
  return {
    position: [st.x + (dx / d) * back, level.elevation + 1.65, st.z + (dz / d) * back],
    target: [st.x, level.elevation + Math.max(2.4, st.y - 0.2), st.z],
    minDistance: 2.5,
    maxDistance: 34,
    inside: true,
  };
}
