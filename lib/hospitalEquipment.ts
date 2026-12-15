/**
 * Medical equipment on the hospital's floors. The Revit model has next to none (17 beds in the
 * whole building, no monitors, theatre lights or scanners), so the page adds an illustrative fit-out
 * by room type: placed offline against each room's real walls and doors (tools/ifc/equip.mjs),
 * drawn in the scene (components/three/hospital/Equipment.tsx) and always labelled illustrative.
 * Pure data, shared by the tool and the page.
 */

/**
 * Every kind of item. Local frame: x across, z from the head (-z) to the foot (+z), y up from
 * the floor; a wall item's origin sits on the wall face, a ceiling item's on the ceiling.
 */
export const KITS = [
  "bed",
  "headwall",
  "monitorArm",
  "ivPole",
  "ventilator",
  "overbed",
  "orTable",
  "surgicalLight",
  "pendant",
  "anaesthesia",
  "trolley",
  "couch",
  "stool",
  "ultrasound",
  "ct",
  "xray",
  "crashCart",
  "wheelchair",
  "stretcher",
  "incubator",
  "warmer",
] as const;
export type Kit = (typeof KITS)[number];

export type Mount = "floor" | "wall" | "ceiling";

/** Where each kind stands and how much floor it takes (w across, d along), m. */
export const KIT_SPEC: Record<Kit, { mount: Mount; w: number; d: number }> = {
  bed: { mount: "floor", w: 1.02, d: 2.2 },
  headwall: { mount: "wall", w: 2.2, d: 0.12 },
  monitorArm: { mount: "wall", w: 0.45, d: 0.6 },
  ivPole: { mount: "floor", w: 0.55, d: 0.55 },
  ventilator: { mount: "floor", w: 0.55, d: 0.6 },
  overbed: { mount: "floor", w: 0.45, d: 0.5 },
  orTable: { mount: "floor", w: 0.62, d: 2.05 },
  surgicalLight: { mount: "ceiling", w: 1.6, d: 1.6 },
  pendant: { mount: "ceiling", w: 0.6, d: 0.6 },
  anaesthesia: { mount: "floor", w: 0.75, d: 0.65 },
  trolley: { mount: "floor", w: 0.55, d: 1.0 },
  couch: { mount: "floor", w: 0.7, d: 1.9 },
  stool: { mount: "floor", w: 0.45, d: 0.45 },
  ultrasound: { mount: "floor", w: 0.55, d: 0.7 },
  ct: { mount: "floor", w: 2.2, d: 3.6 },
  xray: { mount: "floor", w: 0.85, d: 2.2 },
  crashCart: { mount: "floor", w: 0.62, d: 0.5 },
  wheelchair: { mount: "floor", w: 0.66, d: 1.0 },
  stretcher: { mount: "floor", w: 0.72, d: 2.0 },
  incubator: { mount: "floor", w: 0.62, d: 1.15 },
  warmer: { mount: "floor", w: 0.75, d: 0.95 },
};

/** One placed item: its kind, where its origin is (site frame, m) and which way its +z faces. */
export interface EquipItem {
  k: Kit;
  x: number;
  y: number;
  z: number;
  /** Turn about +y, radians (three.js: local +z goes to (sin r, 0, cos r)). */
  r: number;
  /** The room (index into the level's rooms file) it furnishes. */
  ri: number;
}

export interface EquipFile {
  id: string;
  items: EquipItem[];
}

export const equipUrl = (id: string) => `/models/hospital/arch/${id}.equip.json`;

/** An item's floor footprint as two triangles (x, y, z per corner) at a height, for the walk grid. */
export function footprintTris(it: EquipItem, y: number, out: number[]): void {
  const spec = KIT_SPEC[it.k];
  if (spec.mount !== "floor") return;
  const c = Math.cos(it.r);
  const s = Math.sin(it.r);
  const hw = spec.w / 2;
  const hd = spec.d / 2;
  const corner = (lx: number, lz: number) => [it.x + lx * c + lz * s, y, it.z - lx * s + lz * c];
  const a = corner(-hw, -hd);
  const b = corner(hw, -hd);
  const d = corner(hw, hd);
  const e = corner(-hw, hd);
  out.push(...a, ...b, ...d, ...a, ...d, ...e);
}

/** The kinds a room's view is framed on, most telling first. */
const HERO: readonly Kit[] = ["orTable", "ct", "xray", "incubator", "warmer", "bed", "couch", "stretcher", "anaesthesia", "ultrasound", "crashCart"];

/** The piece a room's view frames: its most telling one, the nearest the room's middle among equals. */
export function heroItem(items: readonly EquipItem[], ri: number, x: number, z: number): EquipItem | null {
  let best: EquipItem | null = null;
  let bestRank = Infinity;
  let bestDist = Infinity;
  for (const it of items) {
    if (it.ri !== ri) continue;
    const rank = HERO.indexOf(it.k);
    if (rank < 0) continue;
    const dist = Math.hypot(it.x - x, it.z - z);
    if (rank < bestRank || (rank === bestRank && dist < bestDist)) {
      best = it;
      bestRank = rank;
      bestDist = dist;
    }
  }
  return best;
}

/** Whether a point is on a floor item's footprint, or within a margin of it. */
export function onItem(it: EquipItem, x: number, z: number, margin = 0): boolean {
  const spec = KIT_SPEC[it.k];
  if (spec.mount !== "floor") return false;
  const c = Math.cos(it.r);
  const s = Math.sin(it.r);
  const dx = x - it.x;
  const dz = z - it.z;
  return Math.abs(dx * c - dz * s) <= spec.w / 2 + margin && Math.abs(dx * s + dz * c) <= spec.d / 2 + margin;
}

/**
 * Stands round an item, best first: which way from its middle (turn off its +z, the foot; rad) and
 * the gap from its edge that way (m). Three-quarter on from off the foot, then from the long side
 * (an item lying along a wall), then closer and squarer.
 */
const STANDS: readonly (readonly [number, number])[] = [
  [0.6, 1.7], [-0.6, 1.7], [0.6, 1.35], [-0.6, 1.35], [0.3, 1.7], [-0.3, 1.7], [0.6, 2.1], [-0.6, 2.1],
  [1.2, 1.9], [-1.2, 1.9], [1.2, 1.5], [-1.2, 1.5], [1.57, 1.8], [-1.57, 1.8], [1.57, 1.4], [-1.57, 1.4],
  [0.95, 1.35], [-0.95, 1.35], [0.6, 1.05], [-0.6, 1.05], [0, 1.7], [0, 1.05], [1.3, 1.05], [-1.3, 1.05],
  [0.5, 0.75], [-0.5, 0.75], [0, 0.75], [1.2, 0.8], [-1.2, 0.8],
];

/** Where to stand to see an item (site x, z), best first (STANDS). */
export function standsFor(it: EquipItem): [number, number][] {
  const { w, d } = KIT_SPEC[it.k];
  return STANDS.map(([turn, gap]) => {
    const reach = Math.abs(Math.cos(turn)) * (d / 2) + Math.abs(Math.sin(turn)) * (w / 2) + gap;
    const a = it.r + turn;
    return [it.x + Math.sin(a) * reach, it.z + Math.cos(a) * reach];
  });
}

/** The point a view of an item looks at: its middle, a touch towards the head, and how high (m above the floor). */
export function focusOf(it: EquipItem): [number, number, number] {
  const lz = -KIT_SPEC[it.k].d * 0.12;
  return [it.x + Math.sin(it.r) * lz, it.k === "ct" ? 1.0 : 0.85, it.z + Math.cos(it.r) * lz];
}
