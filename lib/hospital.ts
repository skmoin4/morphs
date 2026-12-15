/**
 * Hospital explorer (/hospital): levels, departments, MEP systems, camera
 * presets and time-of-day maths. Metres, Y up, ground floor finish at y = 0.
 *
 * Massing comes from the project's structural model (Revit IFC export, see
 * tools/ifc/hospital.mjs → lib/hospitalModel.ts): real level elevations,
 * floor plates and cores. The department of each level is read from the room
 * names of the architectural models (tools/ifc/arch.mjs → lib/hospitalArch.ts).
 *
 * Copy (titles, descriptions) lives in lib/content.ts (`hospital`).
 */
import { Color } from "three";
import { MODEL_CORES, MODEL_LEVELS, MODEL_ROOF, type ModelRect } from "./hospitalModel";

export type Vec3 = readonly [number, number, number];

/* ------------------------------------------------------------------ */
/* Massing                                                            */
/* ------------------------------------------------------------------ */

export type Zone = "basement" | "podium" | "tower";

/** A floor plate: width along X, depth along Z, centre x / z. */
export interface Footprint {
  width: number;
  depth: number;
  x: number;
  z: number;
}

const toFootprint = (r: ModelRect): Footprint => ({
  width: r.x1 - r.x0,
  depth: r.z1 - r.z0,
  x: (r.x0 + r.x1) / 2,
  z: (r.z0 + r.z1) / 2,
});

function plateOf(id: string): Footprint {
  const level = MODEL_LEVELS.find((l) => l.id === id);
  if (!level) throw new Error(`No plate for ${id}`);
  return toFootprint(level.plate);
}

/**
 * One plate per zone, for whatever is laid out around the building (site,
 * forecourt, roofs): the basement box, the ground floor (the widest podium
 * plate) and the tower. Storeys use their own plate (`Level.fp`).
 */
export const FOOTPRINT: Record<Zone, Footprint> = {
  basement: plateOf("B1"),
  podium: plateOf("P0"),
  tower: plateOf("FL10"),
};

/** A vertical core (stairs, lifts, risers): centre x / z and size, m. */
export interface Core {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** The tower's cores, from the structural model; they run from B6 to the roof. */
const TOWER_CORES: readonly Core[] = MODEL_CORES.map((r) => ({
  x: (r.x0 + r.x1) / 2,
  z: (r.z0 + r.z1) / 2,
  w: r.x1 - r.x0,
  d: r.z1 - r.z0,
}));

export const CORES: Record<Zone, readonly Core[]> = {
  basement: TOWER_CORES,
  podium: TOWER_CORES,
  tower: TOWER_CORES,
};

/** Slab thickness at the bottom of every storey, m. */
export const SLAB = 0.4;

/** Facade module: mullion spacing (m), same rhythm as the logo grid. */
export const BAY = 1.6;

export type LevelId = string;

export interface Level {
  id: LevelId;
  /** Short label for the level rail, e.g. "P6", "FL10", "B1". */
  short: string;
  /** Level name (architectural naming; the structural model calls P0 "GF" and P1 to FL23 "F1" to "F23"). */
  name: string;
  zone: Zone;
  /** Floor finish level, m (P0 = 0). */
  elevation: number;
  /** Floor-to-floor height, m. */
  height: number;
  /** This storey's floor plate. */
  fp: Footprint;
}

/** Basements, the podium up to FL9 (its plate is still the podium's), the tower above. */
function zoneOf(id: string): Zone {
  if (id.startsWith("B")) return "basement";
  if (id.startsWith("P") || id === "FL9") return "podium";
  return "tower";
}

function nameOf(id: string): string {
  if (id.startsWith("B")) return `Basement 0${id.slice(1)}`;
  if (id === "P0") return "Level P0 - Ground";
  if (id === "P1") return "Level P1 - Upper Ground";
  return `Level ${id}`;
}

/** Every level, bottom (B6) to top (FL23). The tower has no FL13 (the model skips it). */
export const LEVELS: readonly Level[] = MODEL_LEVELS.map((m) => ({
  id: m.id,
  short: m.id,
  name: nameOf(m.id),
  zone: zoneOf(m.id),
  elevation: m.elevation,
  height: m.height,
  fp: toFootprint(m.plate),
}));

const LEVEL_INDEX = new Map(LEVELS.map((l, i) => [l.id, i]));

export const levelIndex = (id: LevelId): number => LEVEL_INDEX.get(id) ?? -1;

export function levelById(id: LevelId): Level {
  const level = LEVELS[levelIndex(id)];
  if (!level) throw new Error(`Unknown level ${id}`);
  return level;
}

/** The tower roof (its plant deck, inside the screen walls). */
export const ROOF_Y = MODEL_ROOF.elevation;

/** Height of the roof's plant screen, m. */
export const ROOF_SCREEN = MODEL_ROOF.screenHeight;

const lastOfZone = (zone: Zone): Level => LEVELS.findLast((l) => l.zone === zone) ?? LEVELS[LEVELS.length - 1];

/** Last podium storey (its roof is the podium terrace) and the first tower storey. */
export const PODIUM_LAST: LevelId = lastOfZone("podium").id;
export const TOWER_FIRST: LevelId = LEVELS[levelIndex(PODIUM_LAST) + 1].id;

/** Top of the podium (its last storey's ceiling). */
export const PODIUM_TOP = lastOfZone("podium").elevation + lastOfZone("podium").height;

/** Whether a storey's plate pokes out beyond the one above it (that part of its top is open roof). */
export function hasOpenRoof(index: number): boolean {
  const a = LEVELS[index].fp;
  const above = LEVELS[index + 1];
  if (!above) return true;
  const b = above.fp;
  const m = 0.5;
  return (
    a.x - a.width / 2 < b.x - b.width / 2 - m ||
    a.x + a.width / 2 > b.x + b.width / 2 + m ||
    a.z - a.depth / 2 < b.z - b.depth / 2 - m ||
    a.z + a.depth / 2 > b.z + b.depth / 2 + m
  );
}

/**
 * Helideck: raised on legs above the roof's plant screen, in the front half
 * of the tower, clear of the cores (centre x / z, radius, deck height above
 * the roof, m).
 */
// TODO(client): the structural model has no helideck; confirm whether the hospital has one.
export const HELIPAD = {
  x: -18,
  z: FOOTPRINT.tower.z + FOOTPRINT.tower.depth / 2 - 9,
  radius: 6.4,
  y: ROOF_SCREEN + 0.4,
};

/** Levels with a detailed MEP model (P6 operating theatres, FL10 ICU). */
export const DETAILED_LEVELS: readonly LevelId[] = ["P6", "FL10"];

/* ------------------------------------------------------------------ */
/* Departments                                                        */
/* ------------------------------------------------------------------ */

export type DeptGroup = "critical" | "surgery" | "diagnostics" | "inpatient" | "services";

export type DeptId =
  | "emergency"
  | "icu"
  | "ccu"
  | "nicu"
  | "theatres"
  | "endoscopy"
  | "cssd"
  | "imaging"
  | "labs"
  | "outpatient"
  | "inpatient"
  | "suites"
  | "therapy"
  | "entrance"
  | "kitchen"
  | "plant"
  | "admin"
  | "parking";

export interface Department {
  id: DeptId;
  group: DeptGroup;
  /** Levels it occupies; the first one is where the camera goes. */
  levels: readonly LevelId[];
}

export const GROUP_ACCENT: Record<DeptGroup, string> = {
  critical: "#FF4D4D",
  surgery: "#6FE3FF",
  diagnostics: "#5FE3B0",
  inpatient: "#FFB547",
  services: "#9FB3C1",
};

export const GROUP_ORDER: readonly DeptGroup[] = ["critical", "surgery", "diagnostics", "inpatient", "services"];

/**
 * Departments by level, read from the room names of the architectural models (AR-0002 podium,
 * AR-0003 tower): ICU beds on FL10, CCU and cath labs on FL11, delivery suites and NICU on FL14,
 * the maternity ward on FL15, wards on FL16 and FL18 to FL21, VIP suites on FL22, plant on FL17
 * and FL23.
 */
export const DEPARTMENTS: readonly Department[] = [
  { id: "emergency", group: "critical", levels: ["P1"] },
  { id: "icu", group: "critical", levels: ["FL10"] },
  { id: "ccu", group: "critical", levels: ["FL11"] },
  { id: "nicu", group: "critical", levels: ["FL14", "FL15"] },
  { id: "theatres", group: "surgery", levels: ["P6"] },
  { id: "endoscopy", group: "surgery", levels: ["P3"] },
  { id: "cssd", group: "surgery", levels: ["P7"] },
  { id: "imaging", group: "diagnostics", levels: ["P5"] },
  { id: "labs", group: "diagnostics", levels: ["P8", "P5"] },
  { id: "outpatient", group: "diagnostics", levels: ["P2", "P3", "P4"] },
  { id: "inpatient", group: "inpatient", levels: ["FL18", "FL19", "FL20", "FL21", "FL16"] },
  { id: "suites", group: "inpatient", levels: ["FL22"] },
  { id: "therapy", group: "inpatient", levels: ["FL9"] },
  { id: "entrance", group: "services", levels: ["P0"] },
  { id: "kitchen", group: "services", levels: ["B1"] },
  { id: "admin", group: "services", levels: ["FL12"] },
  { id: "plant", group: "services", levels: ["B1", "FL17", "FL23"] },
  { id: "parking", group: "services", levels: ["B2", "B3", "B4", "B5", "B6"] },
];

const DEPT_BY_ID = new Map(DEPARTMENTS.map((d) => [d.id, d]));

export function deptById(id: DeptId): Department {
  const dept = DEPT_BY_ID.get(id);
  if (!dept) throw new Error(`Unknown department ${id}`);
  return dept;
}

/** Departments on a level, in DEPARTMENTS order. */
export const deptsOnLevel = (id: LevelId): Department[] => DEPARTMENTS.filter((d) => d.levels.includes(id));

export const deptAccent = (id: DeptId): string => GROUP_ACCENT[deptById(id).group];

/** Accent of a level: its first department's group colour, or Morph Blue. */
export function levelAccent(id: LevelId): string {
  const [first] = deptsOnLevel(id);
  return first ? GROUP_ACCENT[first.group] : "#1BA3E0";
}

/** Pin x on the south facade, spread so pins on nearby levels do not overlap. */
const PIN_X: Record<DeptId, number> = {
  entrance: -6,
  kitchen: -30,
  plant: 6,
  parking: 30,
  emergency: 22,
  outpatient: -26,
  endoscopy: 8,
  imaging: -12,
  theatres: 18,
  cssd: -30,
  labs: 2,
  therapy: -16,
  icu: 12,
  ccu: -12,
  nicu: 10,
  inpatient: -8,
  suites: 8,
  admin: -20,
};

/**
 * Where a department's pin sits (world, before any lift): on the south facade
 * of its first level's plate, at mid-height. Basement departments sit on the forecourt.
 */
export function pinPosition(id: DeptId): Vec3 {
  const dept = deptById(id);
  const level = levelById(dept.levels[0]);
  const podium = FOOTPRINT.podium;
  if (level.zone === "basement") return [PIN_X[id], 1.2, podium.z + podium.depth / 2 + 16];
  const fp = level.fp;
  const half = fp.width / 2 - 3;
  const x = Math.min(fp.x + half, Math.max(fp.x - half, PIN_X[id]));
  return [x, level.elevation + level.height * 0.55, fp.z + fp.depth / 2 + 0.6];
}

/* ------------------------------------------------------------------ */
/* MEP systems                                                        */
/* ------------------------------------------------------------------ */

export type SystemId = "hvac" | "plumbing" | "fire" | "medgas" | "electrical";

export const SYSTEM_ORDER: readonly SystemId[] = ["hvac", "plumbing", "fire", "medgas", "electrical"];

/** Colours follow common MEP drawing conventions (supply air blue, fire red, ...). */
export const SYSTEM_COLOR: Record<SystemId, string> = {
  hvac: "#1BA3E0",
  plumbing: "#2DD4BF",
  fire: "#FF4D4D",
  medgas: "#B98CFF",
  electrical: "#FFB547",
};

/* ------------------------------------------------------------------ */
/* Camera                                                             */
/* ------------------------------------------------------------------ */

export interface HospitalPreset {
  position: Vec3;
  target: Vec3;
  minDistance: number;
  maxDistance: number;
  /** Inside a storey: no portrait push-back, and the view may look up (camera below its target). */
  inside?: boolean;
  /** Vertical field of view for this view, degrees (the page's own when unset). */
  fov?: { landscape: number; portrait: number };
}

export const OVERVIEW: HospitalPreset = {
  position: [205, 128, 258],
  target: [0, 50, 6],
  minDistance: 90,
  maxDistance: 520,
};

/** Seen from the south-east and above, so the slab of the level reads. */
export function levelPreset(id: LevelId, opened: boolean): HospitalPreset {
  const level = levelById(id);
  const fp = level.fp;
  const y = level.elevation + level.height * 0.5;
  const reach = Math.max(fp.width, fp.depth * 1.6);
  // Opened (floors above lifted): look down onto the plate. Closed: a facade view.
  const [dx, dy, dz] = opened ? [0.62, 0.78, 0.82] : [0.9, 0.42, 1.12];
  return {
    position: [fp.x + reach * dx, y + reach * dy, fp.z + reach * dz],
    target: [fp.x, y + (opened ? 0 : 2), fp.z],
    minDistance: 30,
    maxDistance: 300,
  };
}

/** Portrait screens need the camera further back so the building fits. */
export function hospitalDistanceFactor(aspect: number): number {
  if (aspect < 0.6) return 2.2;
  if (aspect < 0.8) return 1.8;
  if (aspect < 1) return 1.35;
  return 1;
}

/** How far the levels above an opened level lift away, m. */
export const LIFT = 46;

/** Floors tab, nothing opened: the storeys above ground spread apart by this much each, m. */
export const STACK_GAP = 3.4;

const GROUND_LEVEL = levelIndex("P0");

/** Exploded stack: extra height of a level (basements stay put, hidden). */
export const stackLift = (index: number): number => Math.max(0, index - GROUND_LEVEL) * STACK_GAP;

/** Camera for the exploded stack: further back and higher, the whole spread in view. */
export const STACK_PRESET: HospitalPreset = {
  position: [292, 200, 376],
  target: [0, 92, 6],
  minDistance: 120,
  maxDistance: 620,
};

/* ------------------------------------------------------------------ */
/* Time of day                                                        */
/* ------------------------------------------------------------------ */

/** Slider range (hours) and the time the page opens at. */
export const TIME_MIN = 6;
export const TIME_MAX = 23.5;
export const TIME_START = 18.75;

const SUNRISE = 6.2;
const SUNSET = 18.6;

export interface DaylightState {
  /** Unit vector towards the sun (may point below the horizon). */
  sun: [number, number, number];
  /** Sun elevation, -1..1 (sine of the angle above the horizon). */
  elevation: number;
  /** 0 = full day, 1 = full night (window lights, glow). */
  night: number;
  zenith: Color;
  horizon: Color;
  sunColor: Color;
  sunIntensity: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  envIntensity: number;
  /** Ground tint and how much the blueprint grid shows. */
  ground: Color;
  grid: number;
}

/** Palettes keyed by sun elevation (sine), interpolated in between. */
const KEYS = [
  { e: -0.35, zenith: "#02070b", horizon: "#0a1e2a", sun: "#9fb8ff", ground: "#060f15" },
  { e: -0.08, zenith: "#06121f", horizon: "#1d3350", sun: "#9fb8ff", ground: "#0a1620" },
  { e: 0.0, zenith: "#1b2f4f", horizon: "#e58c5a", sun: "#ff9a55", ground: "#2a2a2c" },
  { e: 0.12, zenith: "#3d6593", horizon: "#f2c89a", sun: "#ffc98a", ground: "#5d6260" },
  { e: 0.4, zenith: "#4f8fc4", horizon: "#cfe2ee", sun: "#fff4e2", ground: "#8f9792" },
  { e: 1.0, zenith: "#3f86c4", horizon: "#d6e7f1", sun: "#ffffff", ground: "#9aa29d" },
] as const;

const KEY_COLORS = KEYS.map((k) => ({
  e: k.e,
  zenith: new Color(k.zenith),
  horizon: new Color(k.horizon),
  sun: new Color(k.sun),
  ground: new Color(k.ground),
}));

const HEMI_DAY = new Color("#b9d6ee");
const HEMI_NIGHT = new Color("#7fa9c9");

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Daylight for a time of day (hours). Writes into `out` (no allocation per frame). */
export function daylight(hours: number, out: DaylightState): DaylightState {
  // Sun path: rises in the east (+X), peaks south (+Z, behind the camera side), sets west.
  const day = (hours - SUNRISE) / (SUNSET - SUNRISE); // 0 sunrise, 1 sunset
  const angle = day * Math.PI; // 0..PI over the day
  const elev = Math.max(-1, Math.min(1, Math.sin(angle) * 0.92));
  const az = Math.cos(angle);
  const horiz = Math.sqrt(Math.max(0, 1 - elev * elev));
  out.sun[0] = az * horiz;
  out.sun[1] = elev;
  out.sun[2] = 0.55 * horiz;
  out.elevation = elev;

  // Interpolate the palette.
  let i = 0;
  while (i < KEY_COLORS.length - 2 && elev > KEY_COLORS[i + 1].e) i++;
  const a = KEY_COLORS[i];
  const b = KEY_COLORS[i + 1];
  const f = Math.min(1, Math.max(0, (elev - a.e) / (b.e - a.e)));
  out.zenith.copy(a.zenith).lerp(b.zenith, f);
  out.horizon.copy(a.horizon).lerp(b.horizon, f);
  out.sunColor.copy(a.sun).lerp(b.sun, f);
  out.ground.copy(a.ground).lerp(b.ground, f);

  const night = 1 - smooth(-0.1, 0.08, elev);
  out.night = night;
  // Daylight key, moon key at night (dimmer, cool).
  out.sunIntensity = elev > 0 ? 0.6 + 2.4 * smooth(0, 0.35, elev) : 0.9 * smooth(-0.08, -0.3, elev) + 0.15;
  out.hemiSky.copy(HEMI_DAY).lerp(HEMI_NIGHT, night);
  out.hemiGround.copy(out.ground).multiplyScalar(0.6);
  out.hemiIntensity = 0.45 + 0.5 * (1 - night);
  out.envIntensity = 0.42 * 6 * (0.55 + 0.9 * (1 - night));
  out.grid = smooth(0.25, 0.85, night);
  return out;
}

export function makeDaylight(): DaylightState {
  return {
    sun: [0, 1, 0],
    elevation: 1,
    night: 0,
    zenith: new Color(),
    horizon: new Color(),
    sunColor: new Color(),
    sunIntensity: 1,
    hemiSky: new Color(),
    hemiGround: new Color(),
    hemiIntensity: 1,
    envIntensity: 1,
    ground: new Color(),
    grid: 0,
  };
}

/** "18:45" for a time in hours. */
export function formatTime(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  const hh = m === 60 ? h + 1 : h;
  return `${String(hh % 24).padStart(2, "0")}:${String(m === 60 ? 0 : m).padStart(2, "0")}`;
}
