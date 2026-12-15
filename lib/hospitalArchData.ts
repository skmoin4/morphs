/**
 * The architectural models on the page (tools/ifc/arch.mjs): the envelope, each level's interior
 * and its rooms. Loaders are cached per level; nothing here touches React.
 */
import { ARCH_LEVELS } from "./hospitalArch";
import { levelById, type LevelId, type Vec3 } from "./hospital";
import type { HospitalPreset } from "./hospital";

/** The envelope: one node per level (named by its id), each with a solid and a glass primitive. */
export const FACADE_URL = "/models/hospital/arch/facade.glb";

/** A level's interior GLB: nodes shell, door, glass, finish, furniture, ceiling, lights. */
export const interiorUrl = (id: LevelId) => `/models/hospital/arch/${id}.glb`;

/** Whether a level has a converted interior (and rooms). */
export function hasInterior(id: LevelId): boolean {
  const l = ARCH_LEVELS.find((a) => a.id === id);
  return !!l && (l.triangles.shell > 0 || l.rooms > 0);
}

export const archLevel = (id: LevelId) => ARCH_LEVELS.find((a) => a.id === id) ?? null;

export interface ArchRoom {
  /** Readable name ("ICU bed room"), expanded from the model's code. */
  name: string;
  /** The model's room code ("INPATIENT ICU"). */
  code: string;
  /** Net floor area, m². */
  area: number;
  /** Label point (inside the room), site frame. */
  x: number;
  z: number;
  /** Room height (floor to the room's top), m. */
  h: number;
  /** Floor outline as triangles: x0, z0, x1, z1, x2, z2, ... */
  tris: number[];
}

export interface ArchRooms {
  id: LevelId;
  rooms: ArchRoom[];
}

const roomCache = new Map<LevelId, Promise<ArchRooms>>();
const roomsLoaded = new Map<LevelId, ArchRooms>();

/** A level's rooms (largest first). */
export function loadArchRooms(id: LevelId): Promise<ArchRooms> {
  let p = roomCache.get(id);
  if (!p) {
    p = fetch(`/models/hospital/arch/${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`rooms ${id}: ${r.status}`);
        return r.json() as Promise<ArchRooms>;
      })
      .then((data) => {
        roomsLoaded.set(id, data);
        return data;
      });
    p.catch(() => roomCache.delete(id));
    roomCache.set(id, p);
  }
  return p;
}

/** A level's rooms if they have loaded (the camera reads them every frame), else null. */
export const archRoomsNow = (id: LevelId): ArchRooms | null => roomsLoaded.get(id) ?? null;

/** Rooms nobody tours: circulation, toilets, stores, shafts. */
const PLAIN =
  /Corridor|corridor|toilet|Toilet|store|Store|closet|chute|Housekeeping|Lift|lift|Waste|waste|Disposal|Alcove|alcove|Anteroom|anteroom|Tube station|data room|Electrical|electrical|mechanical|Mechanical|Shower|shower|Lockers|lockers|Changing|changing|En-suite|en-suite|Ablution|ablution|Scrub|Stair|stair|Shaft|shaft|Riser|riser|Pantry|Dirty utility|Clean utility|Isolated power|Gowning|gowning|Linen|linen|Drinking|Janitor|janitor|Cleaning|cleaning|Agent|agent|Gsm|GSM|IPTV|Demarc|demarc|Fan room|pump|Pump|Tank|tank|Sump|Gen str|Str gen|Lobby|lobby|Vestibule|vest/;

/** Clinical rooms that lead the tour of a floor, in order of interest. */
const KEY =
  /theatre|Theatre|ICU|CCU|Neonatal|Delivery|Caesarean|Cath lab|MRI|CT scanner|Angiography|X-ray|Mammography|Endoscopy|ERCP|Resuscitation|Recovery|Pre-op|Triage|Treatment|treatment|Consultation|consult|lab\b|Lab\b|Sterilisation|autoclave|Decontamination|Nurse station|VIP|Restaurant|Physiotherapy|Kitchen|Canteen|Main entrance|Emergency|Conference|Living room|Delivery suite|Bed room|bed room|Infant|Blood|Ultrasound|Hybrid|command|Family lounge|Patient lounge|Patient holding|Interview|Overnight bedroom|Exam|On-call room|Prayer/;

/**
 * The rooms a floor's hotspots point at: the clinical rooms first, then the largest of the rest,
 * spread over the plate (no two within 7 m) and no more than two of a kind.
 */
export function featuredRooms(rooms: readonly ArchRoom[], max = 8): number[] {
  const scored = rooms
    .map((r, i) => ({ i, r, s: (KEY.test(r.name) ? 1000 : 0) + Math.min(r.area, 300) }))
    .filter(({ r }) => !PLAIN.test(r.name) && r.area >= 9)
    .sort((a, b) => b.s - a.s);
  const out: number[] = [];
  const kinds = new Map<string, number>();
  for (const { i, r } of scored) {
    if (out.length >= max) break;
    if ((kinds.get(r.name) ?? 0) >= 2) continue;
    if (out.some((j) => Math.hypot(rooms[j].x - r.x, rooms[j].z - r.z) < 7)) continue;
    out.push(i);
    kinds.set(r.name, (kinds.get(r.name) ?? 0) + 1);
  }
  return out;
}

/** The room a floor's walkthrough starts in: the lift lobby, else the reception, else its first featured room. */
export function walkStart(rooms: readonly ArchRoom[], featured: readonly number[]): number | null {
  const biggest = (re: RegExp) =>
    rooms.reduce<number | null>((best, r, i) => (re.test(r.name) && (best === null || r.area > rooms[best].area) ? i : best), null);
  return biggest(/Lift lobby/i) ?? biggest(/^Lobby|Elev lobby/i) ?? biggest(/^Reception$/) ?? featured[0] ?? null;
}

/** Eye height in a room, m above its floor finish. */
export const EYE = 1.5;
/** Vertical field of view standing in a room, degrees (portrait screens need more). */
export const ROOM_FOV = { landscape: 62, portrait: 80 } as const;

/** Where an opened floor is cut to be seen from above like a plan, m above its floor finish. */
export const PLAN_CUT = 2.3;

/** Whether a point lies on a room's floor (its triangles). */
export function inRoom(room: ArchRoom, x: number, z: number): boolean {
  const t = room.tris;
  for (let k = 0; k + 5 < t.length; k += 6) {
    const [ax, az, bx, bz, cx, cz] = [t[k], t[k + 1], t[k + 2], t[k + 3], t[k + 4], t[k + 5]];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    const neg = d1 < 0 || d2 < 0 || d3 < 0;
    const pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

/** The way a room's view faces: out towards the facade, away from the plate's middle. */
export function roomFacing(level: LevelId, room: ArchRoom): [number, number] {
  const fp = levelById(level).fp;
  const dx = room.x - fp.x;
  const dz = room.z - fp.z;
  const len = Math.hypot(dx, dz);
  return len < 0.5 ? [0, 1] : [dx / len, dz / len];
}

/** Where the eye stands in a room: back against the wall away from the window, so the room is in view. */
export function roomEye(level: LevelId, room: ArchRoom): [number, number] {
  const [dx, dz] = roomFacing(level, room);
  let back = 0;
  for (let k = 0; k + 1 < room.tris.length; k += 2) {
    back = Math.min(back, (room.tris[k] - room.x) * dx + (room.tris[k + 1] - room.z) * dz);
  }
  // A step in from that wall, never more than 7 m behind the label point.
  const t = Math.max(-7, Math.min(0, back + 0.55));
  for (const k of [1, 0.66, 0.33]) {
    const x = room.x + dx * t * k;
    const z = room.z + dz * t * k;
    if (inRoom(room, x, z)) return [x, z];
  }
  return [room.x, room.z];
}

/**
 * Standing in a room: the eye back against the wall away from the window, looking out over the
 * room towards the facade. The pivot sits just in front of the eye, so a drag turns the head
 * like a panorama instead of swinging round the room.
 */
export function roomPreset(level: LevelId, room: ArchRoom): HospitalPreset {
  const l = levelById(level);
  const [dx, dz] = roomFacing(level, room);
  const [ex, ez] = roomEye(level, room);
  const y = l.elevation + EYE;
  const position: Vec3 = [ex, y, ez];
  const target: Vec3 = [ex + dx * 0.35, y - 0.04, ez + dz * 0.35];
  return { position, target, minDistance: 0.2, maxDistance: 1.4, inside: true, fov: ROOM_FOV };
}
