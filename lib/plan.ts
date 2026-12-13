/**
 * Plan view of Level 1 (electrical and Smart Annotation): the camera looks
 * straight down and the services become a 2D drawing, the way a Revit user
 * sees them (wires and tags live in plan views). Coordinates are floor-local
 * metres, x east and z south, so they read straight into SVG (y = z).
 * The drawing itself is built in components/three/plan.
 */
import { CAMERA_FOV } from "./camera";
import { annotationTags, ruleTagText, type PluginId } from "./content";
import { derive } from "./level1";
import { ELECTRICAL, fixtureAt, LEVEL, TAG_FIXTURE, TAG_HEAD, tagAnchorXZ, type PhaseId } from "./mep";

export type PlanPlugin = "electrical" | "annotation";
export const isPlanPlugin = (id: PluginId | null): id is PlanPlugin => id === "electrical" || id === "annotation";

/** The drawing sheet. */
export const SHEET = { x0: -14.6, x1: 14.6, z0: -12.9, z1: 12.2 } as const;
/** Height of the drawing in Level 1 (it lies on the ceiling). */
export const PLAN_Y = LEVEL.ceilingY + 0.02;
/**
 * Kept in view when framing: the building and both tag rails (metres), plus
 * the HTML labels standing out beyond each rail (pixels: they do not scale).
 * Phones show one-line labels, alternate ones stepped out (globals.css).
 */
const FIT = { w: 27.2, h: 20.4 } as const;
const LABEL_PX = { wide: 46, narrow: 52 } as const;

export interface PlanFraming {
  /** Camera distance that fits the drawing into the free screen area. */
  radius: number;
  /** Projection shift (camera.setViewOffset) that centres it there. */
  offX: number;
  offY: number;
}

/**
 * Free screen area for the drawing, next to the copy panel (scroll chapters,
 * panel on the left from md landscape) or the plugin panel (explore, on the
 * right), above the bottom sheet on portrait screens. Pixel sizes follow the
 * panels' Tailwind classes (PluginChapter, SidePanel, HUD).
 */
export function planFraming(width: number, height: number, context: "scroll" | "explore"): PlanFraming {
  const side = width >= 768 && width >= height;
  let x0 = 8;
  let x1 = width - 8;
  let y0: number;
  let y1: number;
  if (context === "scroll") {
    if (side) x0 = (width - Math.min(width, 1280)) / 2 + 32 + 440 + 24;
    if (side) x1 = width - 24;
    y0 = side ? 84 : 64;
    y1 = side ? height - 24 : height * 0.43;
  } else {
    if (side) x0 = 16;
    if (side) x1 = width - 448 - 16;
    y0 = side ? 150 : 76;
    y1 = side ? height - 84 : height * 0.54 - 16;
  }
  const label = width < 768 ? LABEL_PX.narrow : LABEL_PX.wide;
  const scale = Math.max(1, Math.min((x1 - x0) / FIT.w, (y1 - y0 - 2 * label) / FIT.h));
  const radius = height / (2 * Math.tan((CAMERA_FOV * Math.PI) / 360) * scale);
  return { radius, offX: width / 2 - (x0 + x1) / 2, offY: height / 2 - (y0 + y1) / 2 };
}

/* ---------- Architecture (sample layout, TODO(client) if they want their own) ---------- */

export const PLAN_GRID = {
  xs: [-12, -6, 0, 6, 12],
  zs: [-8, 0, 8],
  numbers: ["1", "2", "3", "4", "5"],
  letters: ["A", "B", "C"],
} as const;

export type RoomKey = "stair" | "lift" | "elec" | "meeting1" | "meeting2" | "pantry";

/** Rooms along the north side; the rest of the floor is open office. */
/** `lx`: label x, where the room's centre is taken by a duct. */
export const ROOMS: readonly { key: RoomKey; x0: number; x1: number; z0: number; z1: number; lx?: number }[] = [
  { key: "stair", x0: -12, x1: -9.6, z0: -8, z1: -5.4 },
  { key: "lift", x0: -9.6, x1: -8.2, z0: -8, z1: -6.5 },
  { key: "elec", x0: -9.6, x1: -8.2, z0: -6.5, z1: -5.4 },
  { key: "meeting1", x0: -8.2, x1: -2.6, z0: -8, z1: -5.4 },
  { key: "meeting2", x0: -2.6, x1: 4, z0: -8, z1: -5.4, lx: 2.1 },
  { key: "pantry", x0: 4, x1: 12, z0: -8, z1: -5.4, lx: 10 },
];
/** Doors in the north partition (z = -5.4): hinge x, swing direction along x. */
export const DOORS: readonly { x: number; dir: 1 | -1 }[] = [
  { x: -11.3, dir: 1 },
  { x: -9.45, dir: 1 },
  { x: -4.1, dir: 1 },
  { x: 2.4, dir: -1 },
  { x: 5.2, dir: 1 },
];
/** Door leaf width, metres. */
export const DOOR_WIDTH = 0.9;
export const OPEN_OFFICE_LABEL = { x: 4.5, z: 7.55 } as const;

/* ---------- Electrical plan ---------- */

/** Distribution board in the electrical room. */
export const DB = { x: -8.9, z: -6.32, w: 1, d: 0.22 } as const;
/** Room switches, on the open office side of each meeting room / pantry door. */
export const SWITCHES: readonly [number, number][] = [
  [-4.4, -5.12],
  [2.7, -5.12],
  [4.9, -5.12],
];
export const SOCKETS: readonly [number, number][] = [
  [-9, 7.75],
  [-3, 7.75],
  [3, 7.75],
  [9, 7.75],
  [11.75, -2],
  [11.75, 3],
  [-11.75, 2.5],
];

const half = ELECTRICAL.fixture.depth / 2;
const halfW = ELECTRICAL.fixture.width / 2;
/** Revit-style wire arc: bulges more on longer runs (3 m → 0.75, 6 m → 1.2). */
const bulgeOf = (len: number) => 0.15 * len + 0.3;

export interface PlanArc {
  d: string;
  /** Midpoint on the curve, for the tick marks and the phase tag. */
  mid: readonly [number, number];
  /** The run is along x (ticks stand across it) or along z. */
  alongX: boolean;
  /** Unit direction the arc bulges to (phase tag sits beyond it). */
  out: readonly [number, number];
}

export interface PlanCircuit {
  number: number;
  phase: PhaseId;
  /** Home run arrow from the first fixture (towards the panel). */
  homeRun: string;
  arrowAt: readonly [number, number];
  /** One arc per run, fixture to fixture, in wiring order (lib/mep.ts Circuit.edges). */
  arcs: readonly PlanArc[];
  /** Circuit tag next to the home run arrow. */
  tagAt: readonly [number, number];
}

/**
 * Smart Loop wiring per circuit, in the order the 3D build powers the
 * fixtures (lib/mepSchedule.ts): home run arrow from the first fixture, then
 * Revit-style wire arcs fixture to fixture.
 */
export const planCircuits = derive((L): PlanCircuit[] =>
  L.circuits.map((c) => {
    const root = L.fixtures[c.fixtures[0]];
    const { x } = root;
    const z = root.z + half;
    const arcs = c.edges.map(({ from, to }): PlanArc => {
      const a = L.fixtures[from];
      const b = L.fixtures[to];
      if (Math.abs(a.x - b.x) < 1e-6) {
        const s = Math.sign(b.z - a.z);
        const z0 = a.z + s * half;
        const z1 = b.z - s * half;
        const bulge = bulgeOf(Math.abs(b.z - a.z));
        const mz = (a.z + b.z) / 2;
        return { d: `M${a.x} ${z0} Q${a.x + bulge} ${mz} ${a.x} ${z1}`, mid: [a.x + bulge / 2, mz], alongX: false, out: [1, 0] };
      }
      // Across columns at one row: bulge towards the middle of the floor.
      const s = Math.sign(b.x - a.x);
      const x0 = a.x + s * halfW;
      const x1 = b.x - s * halfW;
      const dir = a.z > 0 ? -1 : 1;
      const bulge = bulgeOf(Math.abs(b.x - a.x)) * dir;
      const mx = (a.x + b.x) / 2;
      return { d: `M${x0} ${a.z} Q${mx} ${a.z + bulge} ${x1} ${a.z}`, mid: [mx, a.z + bulge / 2], alongX: true, out: [0, dir] };
    });
    return {
      number: c.number,
      phase: c.phase,
      homeRun: `M${x} ${z} Q${x + 0.1} ${z + 0.75} ${x + 0.85} ${z + 0.95}`,
      arrowAt: [x + 0.85, z + 0.95] as const,
      arcs,
      tagAt: [x + 1.05, z + 1.25] as const,
    };
  }),
);

/* ---------- Smart Annotation plan ---------- */

/** Tag rails just outside the north and south walls. */
export const PLAN_RAILS = { north: -9.6, south: 9.6 } as const;

/**
 * Tags in placement order (text in content.ts annotationTags, same order).
 * `messy`: where a person tagging by hand dropped the label ("before":
 * labels overlap, leaders cross). `slot`: its place on the rail after Smart
 * Annotation ran. Slots sit midway between grid lines (north labels fall
 * between the bubbles) and are ordered like the anchors, so leaders never cross.
 */
export const PLAN_TAGS: readonly {
  anchor: readonly [number, number];
  messy: readonly [number, number];
  rail: "north" | "south";
  slot: number;
}[] = [
  { anchor: [-4, -1.5], messy: [-5.3, -2.75], rail: "north", slot: -3 },
  { anchor: [0, -4], messy: [-0.9, -2.85], rail: "north", slot: 3 },
  { anchor: [7.5, -6.8], messy: [6.3, -5.75], rail: "north", slot: 9 },
  { anchor: [4.5, 1.5], messy: [5.4, 2.45], rail: "south", slot: 3 },
  { anchor: [-6, -3.8], messy: [-3.8, -3.3], rail: "north", slot: -9 },
  { anchor: [-1.5, 5], messy: [-3.2, 4.1], rail: "south", slot: -3 },
  { anchor: [-4.5, 1.5], messy: [-1.9, 3.7], rail: "south", slot: -9 },
  { anchor: [9, 6.5], messy: [7.8, 5.55], rail: "south", slot: 9 },
];

/** Tag anchors on the current layout: tags on rule-driven elements follow them (lib/mep.ts tagAnchorXZ). */
export const planTagAnchors = derive((L) =>
  PLAN_TAGS.map((t, i) => tagAnchorXZ(L, i, t.anchor[0], t.anchor[1]) as readonly [number, number]),
);

/** Tag text on the current layout (same for the plan and the 3D tags). */
export const tagTexts = derive((L) =>
  annotationTags.map((t, i): { title: string; detail: string } => {
    if (i === TAG_HEAD) return { title: ruleTagText.headTitle(L.sprinkler.k), detail: t.detail };
    if (i === TAG_FIXTURE) {
      const [x, z] = PLAN_TAGS[i].anchor;
      const f = L.fixtures[fixtureAt(L, x, z)];
      return { title: t.title, detail: ruleTagText.fixtureDetail(L.circuits[f.circuit].phase) };
    }
    return { title: t.title, detail: t.detail };
  }),
);
