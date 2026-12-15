/**
 * Walking the opened floor: where the visitor stands and looks, the path they are on, and the
 * floor's walkthrough. Plain module state, read and written every frame (never React state):
 * the camera (HospitalCamera.tsx) stands where this says, the Walker (Walker.tsx) moves it.
 */
import { levelById, type HospitalPreset, type LevelId } from "@/lib/hospital";
import { archRoomsNow, EYE, inRoom, ROOM_FOV, roomEye, roomFacing, roomPreset, type ArchRoom } from "@/lib/hospitalArchData";
import { focusOf, heroItem, onItem, standsFor } from "@/lib/hospitalEquipment";
import { hospitalFrame, useHospitalStore } from "@/lib/hospitalStore";
import { canStand, canStep, findPath, nearestStand, pathLength, pointAlong, type WalkGrid } from "@/lib/hospitalWalk";
import { equipmentNow, loadEquipment } from "@/lib/useEquipment";

/** Radians per pixel dragged (a drag moves the view with the hand, like a panorama). */
const LOOK = 0.0028;
/** How far the view may tip down / up, rad. */
const PITCH: readonly [number, number] = [-1.0, 0.75];
/** A walking eye looks a touch down. */
const REST_PITCH = -0.08;
/** Walking speeds, m/s. */
export const SPEED = { click: 1.5, tour: 1.7, keys: 1.6, strafe: 1.1 } as const;
const ACCEL = 1.8;
const TURN_KEYS = 1.7;
/** How tightly the view follows a drag, and how it eases round to face the way on a path. */
const LOOK_FOLLOW = 14;
const PATH_FOLLOW = 3.4;
/** The eye eases after the point on the path, which rounds its corners. */
const LAG = 9;
/** On a path, the view faces a point this far ahead, m. */
const AHEAD = 1.4;
/** Momentum after a drag, decay per second. */
const LOOK_DECAY = 4.5;
/** A drag lets the view off the path's facing for this long, ms. */
const LOOK_HOLD = 1400;
/** The camera's pivot, just ahead of the eye (HospitalCamera orbits round it), m. */
const PIVOT = 0.35;
/** Walkthrough: how long the view pans round each room, s, and how far either way, rad. */
const LOOK_SECONDS = 5;
const LOOK_SWING = 0.55;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

export const walk = {
  /** The floor being walked (null: not walking). */
  level: null as LevelId | null,
  /** Eye position on the floor (site frame, m). */
  x: 0,
  z: 0,
  yaw: 0,
  pitch: REST_PITCH,
  yawGoal: 0,
  pitchGoal: REST_PITCH,
  yawVel: 0,
  pitchVel: 0,
  dragging: false,
  lookedAt: 0,
  /** Corner points of the path being walked, and how far along it the walk is. */
  path: null as number[] | null,
  owner: "user" as "user" | "tour",
  s: 0,
  length: 0,
  speed: 0,
  maxSpeed: SPEED.click as number,
  /** Which way to face on arriving (rad), or keep the walking direction. */
  endYaw: null as number | null,
  /** Forward push from the wheel, m/s (fades). */
  push: 0,
  keys: new Set<string>(),
  /** The walked floor's grid (Walker.tsx builds it). */
  grid: null as WalkGrid | null,
  /** Bumped when the path changes, so the mini plan redraws it. */
  version: 0,
};

const at = { x: 0, z: 0 };
const ahead = { x: 0, z: 0 };
/** The walkthrough's stops (room indices), the one it is on, and whether it is walking there or looking round. */
const tour = { on: false, stops: [] as number[], i: 0, phase: "walk" as "walk" | "look", t: 0, base: 0 };

function clearPath() {
  if (!walk.path) return;
  walk.path = null;
  walk.speed = 0;
  walk.endYaw = null;
  walk.version++;
}

/** Clear floor round a stand, m: the eye keeps this far off the room's walls, else (a small bay) this. */
const STAND_CLEAR = [0.4, 0.2] as const;
const round = (r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const;

/** Points along the line from a stand to what it frames that must lie on the room's floor. */
const SIGHT = [0.2, 0.4, 0.6, 0.8];

/**
 * Where to stand in a room and which way to look. A fitted room is framed on its main piece (the
 * theatre table, the scanner, the bed), seen three-quarter on from off its foot; any other room
 * from back against the wall away from the window, looking out over it.
 */
function roomStand(level: LevelId, room: ArchRoom, ri: number) {
  const items = useHospitalStore.getState().equipment ? equipmentNow(level)?.items : undefined;
  const hero = items ? heroItem(items, ri, room.x, room.z) : null;
  if (items && hero) {
    const grid = walk.grid && walk.level === level ? walk.grid : null;
    const [fx, fy, fz] = focusOf(hero);
    const stands = standsFor(hero);
    for (const clear of STAND_CLEAR) {
      for (const [x, z] of stands) {
        if (!round(clear).every(([dx, dz]) => inRoom(room, x + dx, z + dz))) continue;
        if (items.some((it) => it.ri === ri && onItem(it, x, z, 0.25))) continue;
        if (grid && !canStand(grid, x, z)) continue;
        // In sight: the room's floor runs all the way to the piece (no column or nib wall between).
        if (!SIGHT.every((t) => inRoom(room, x + (fx - x) * t, z + (fz - z) * t))) continue;
        const pitch = Math.atan2(fy - EYE, Math.hypot(fx - x, fz - z));
        return { x, z, yaw: Math.atan2(fz - z, fx - x), pitch: Math.min(-0.04, Math.max(-0.35, pitch)) };
      }
    }
  }
  const [x, z] = roomEye(level, room);
  const [dx, dz] = roomFacing(level, room);
  return { x, z, yaw: Math.atan2(dz, dx), pitch: REST_PITCH };
}

/** Stands the visitor in a room (roomStand says where). */
function placeInRoom(level: LevelId, room: ArchRoom, ri: number) {
  const stand = roomStand(level, room, ri);
  const snapped = walk.grid && walk.level === level ? nearestStand(walk.grid, stand.x, stand.z, 0.8) : null;
  walk.level = level;
  [walk.x, walk.z] = snapped ?? [stand.x, stand.z];
  walk.yaw = walk.yawGoal = stand.yaw;
  walk.pitch = walk.pitchGoal = stand.pitch;
  walk.yawVel = walk.pitchVel = walk.push = 0;
  walk.keys.clear();
  clearPath();
  tour.on = false;
}

/** Lifting a room's ceiling tips the view up to the services, this far (rad); dropping it, back. */
const XRAY_PITCH = 0.42;
const XRAY_WALK_PITCH = 0.2;

// A room picked by hand (hotspot, list, next / previous) puts the visitor in it; leaving the room
// view, the floor or the explorer ends the walk.
useHospitalStore.subscribe((s, prev) => {
  if (s.ceilingXray !== prev.ceilingXray && walk.level !== null) {
    walk.pitchGoal = s.ceilingXray ? Math.max(walk.pitchGoal, XRAY_PITCH) : Math.min(walk.pitchGoal, REST_PITCH);
  }
  if (s.space === prev.space && s.level === prev.level && s.mode === prev.mode) return;
  const room = s.level && s.mode === "floors" && s.space !== null ? archRoomsNow(s.level)?.rooms[s.space] : undefined;
  if (s.level && s.space !== null && room) {
    const { level, space } = s;
    placeInRoom(level, room, space);
    // The floor's equipment still loading: frame the room on it once it's in, if the visitor hasn't moved.
    if (equipmentNow(level) === undefined) {
      const [x, z, yaw] = [walk.x, walk.z, walk.yawGoal];
      loadEquipment(level).then(() => {
        const now = useHospitalStore.getState();
        const still = walk.x === x && walk.z === z && walk.yawGoal === yaw && !walk.path;
        if (still && walk.level === level && now.level === level && now.space === space) placeInRoom(level, room, space);
      });
    }
  } else {
    walk.level = null;
    clearPath();
    tour.on = false;
  }
});

/** The room view's camera: at the visitor's eye, looking their way (the plain room view until a walk is set). */
export function walkPreset(level: LevelId, room: ArchRoom): HospitalPreset {
  if (walk.level !== level) return roomPreset(level, room);
  const y = levelById(level).elevation + EYE;
  const c = Math.cos(walk.pitch) * PIVOT;
  return {
    position: [walk.x, y, walk.z],
    target: [walk.x + Math.cos(walk.yaw) * c, y + Math.sin(walk.pitch) * PIVOT, walk.z + Math.sin(walk.yaw) * c],
    minDistance: PIVOT,
    maxDistance: PIVOT,
    inside: true,
    fov: ROOM_FOV,
  };
}

/** Standing on the floor (the camera may still be flying in). */
export const inWalk = () => walk.level !== null && useHospitalStore.getState().space !== null;
/** Standing on the floor with the camera there: input moves the visitor, not the orbit. */
export const walking = () => inWalk() && hospitalFrame.fly >= 1;

/** A drag looks round (the view moves with the hand). */
export function walkLook(dx: number, dy: number, seconds: number) {
  const dYaw = -dx * LOOK;
  const dPitch = dy * LOOK;
  walk.yawGoal += dYaw;
  walk.pitchGoal = Math.min(PITCH[1], Math.max(PITCH[0], walk.pitchGoal + dPitch));
  walk.yawVel = walk.yawVel + (dYaw / seconds - walk.yawVel) * 0.5;
  walk.pitchVel = walk.pitchVel + (dPitch / seconds - walk.pitchVel) * 0.5;
  walk.lookedAt = performance.now();
}

export function walkGrab(on: boolean, stillMs = 0) {
  walk.dragging = on;
  if (on || stillMs > 80) walk.yawVel = walk.pitchVel = 0;
}

/** The wheel walks forward and back. */
export function walkWheel(deltaY: number) {
  walk.push = Math.min(2.4, Math.max(-2.4, walk.push - Math.max(-120, Math.min(120, deltaY)) * 0.01));
}

/** Walks to a point of the floor, round the walls; false if it can't be reached. */
export function walkTo(x: number, z: number, opts: { speed?: number; endYaw?: number | null; owner?: "user" | "tour" } = {}): boolean {
  const g = walk.grid;
  if (!g || walk.level === null) return false;
  const pts = findPath(g, walk.x, walk.z, x, z);
  if (!pts) return false;
  walk.path = pts;
  walk.length = pathLength(pts);
  walk.s = 0;
  walk.maxSpeed = opts.speed ?? SPEED.click;
  walk.endYaw = opts.endYaw ?? null;
  walk.owner = opts.owner ?? "user";
  walk.push = 0;
  walk.version++;
  return true;
}

/** The goal of the path being walked, or null. */
export function walkGoal(): [number, number] | null {
  const p = walk.path;
  return p && p.length >= 2 ? [p[p.length - 2], p[p.length - 1]] : null;
}

/** One frame of walking: the path, the keys and the wheel, the view easing after its goal. */
export function stepWalk(dt: number, instant: boolean) {
  if (walk.level === null) return;
  const g = walk.grid;

  // Momentum after a drag.
  if (!walk.dragging && (walk.yawVel !== 0 || walk.pitchVel !== 0)) {
    walk.yawGoal += walk.yawVel * dt;
    walk.pitchGoal = Math.min(PITCH[1], Math.max(PITCH[0], walk.pitchGoal + walk.pitchVel * dt));
    const k = Math.exp(-LOOK_DECAY * dt);
    walk.yawVel *= k;
    walk.pitchVel *= k;
    if (Math.abs(walk.yawVel) + Math.abs(walk.pitchVel) < 0.003) walk.yawVel = walk.pitchVel = 0;
  }

  // Keys: W A S D / arrows walk and turn, Q E turn.
  const keys = walk.keys;
  const fwd = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
  const turn = (keys.has("ArrowRight") || keys.has("KeyE") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("KeyQ") ? 1 : 0);
  if (turn !== 0) walk.yawGoal += turn * TURN_KEYS * dt;
  const manual = fwd !== 0 || side !== 0 || Math.abs(walk.push) > 0.02;
  if (manual) {
    if (walk.path) clearPath();
    if (g) {
      const vf = fwd * SPEED.keys + walk.push;
      const vs = side * SPEED.strafe;
      const c = Math.cos(walk.yaw);
      const s = Math.sin(walk.yaw);
      const dx = (c * vf - s * vs) * dt;
      const dz = (s * vf + c * vs) * dt;
      // Slides along a wall instead of stopping dead.
      if (canStep(g, walk.x, walk.z, walk.x + dx, walk.z + dz)) {
        walk.x += dx;
        walk.z += dz;
      } else if (canStep(g, walk.x, walk.z, walk.x + dx, walk.z)) walk.x += dx;
      else if (canStep(g, walk.x, walk.z, walk.x, walk.z + dz)) walk.z += dz;
    }
  }
  walk.push *= Math.exp(-3 * dt);
  if (Math.abs(walk.push) < 0.02) walk.push = 0;

  // A path: speed up, cruise, slow into the goal; the eye eases after the path, facing ahead.
  const path = walk.path;
  if (path) {
    const remain = walk.length - walk.s;
    const want = Math.min(walk.maxSpeed, Math.sqrt(2 * ACCEL * Math.max(remain, 0)) + 0.05);
    walk.speed = Math.min(want, walk.speed + ACCEL * dt);
    walk.s = instant ? walk.length : Math.min(walk.length, walk.s + walk.speed * dt);
    pointAlong(path, walk.s, at);
    const k = instant ? 1 : 1 - Math.exp(-LAG * dt);
    walk.x += (at.x - walk.x) * k;
    walk.z += (at.z - walk.z) * k;
    const free = performance.now() - walk.lookedAt > LOOK_HOLD;
    if (free && walk.length - walk.s > 0.3) {
      pointAlong(path, walk.s + AHEAD, ahead);
      if (Math.hypot(ahead.x - walk.x, ahead.z - walk.z) > 0.1) {
        walk.yawGoal = walk.yaw + wrap(Math.atan2(ahead.z - walk.z, ahead.x - walk.x) - walk.yaw);
        // Walking under a lifted ceiling, the eye stays a little up on the services.
        walk.pitchGoal = damp(walk.pitchGoal, useHospitalStore.getState().ceilingXray ? XRAY_WALK_PITCH : REST_PITCH, 2, dt);
      }
    }
    if (walk.s >= walk.length && Math.hypot(at.x - walk.x, at.z - walk.z) < 0.03) {
      if (walk.endYaw !== null && free) walk.yawGoal = walk.yaw + wrap(walk.endYaw - walk.yaw);
      clearPath();
    }
  }

  const follow = path && performance.now() - walk.lookedAt > LOOK_HOLD ? PATH_FOLLOW : LOOK_FOLLOW;
  walk.yaw = instant ? walk.yawGoal : damp(walk.yaw, walk.yawGoal, follow, dt);
  walk.pitch = instant ? walk.pitchGoal : damp(walk.pitch, walk.pitchGoal, LOOK_FOLLOW, dt);
}

/* ------------------------------------------------------------------ */
/* Walkthrough                                                        */
/* ------------------------------------------------------------------ */

/** Where the walkthrough is: stop number (1-based) and how many, or null. */
export const walkTourStep = (): [number, number] | null => (tour.on ? [Math.min(tour.i + 1, tour.stops.length), tour.stops.length] : null);

function goToStop(level: LevelId, rooms: readonly ArchRoom[]): boolean {
  while (tour.i < tour.stops.length) {
    const ri = tour.stops[tour.i];
    const stand = roomStand(level, rooms[ri], ri);
    if (walkTo(stand.x, stand.z, { speed: SPEED.tour, endYaw: stand.yaw, owner: "tour" })) {
      tour.phase = "walk";
      useHospitalStore.getState().setWalkNext(tour.stops[tour.i]);
      return true;
    }
    tour.i++;
  }
  useHospitalStore.getState().setWalkNext(null);
  return false;
}

/**
 * One frame of the walkthrough: walks to each featured room in turn (nearest next), pans slowly
 * round it, then on to the next; ends in the last. Any hand on the page stops it (the store's
 * walkTour goes false) and the visitor carries on from where they stand.
 */
export function stepTour(dt: number, instant: boolean, rooms: readonly ArchRoom[], featured: readonly number[]) {
  const st = useHospitalStore.getState();
  const level = walk.level;
  if (!st.walkTour || level === null || !walk.grid) {
    if (tour.on) {
      tour.on = false;
      if (walk.owner === "tour") clearPath();
    }
    return;
  }
  if (!tour.on) {
    // Nearest room next, from where the visitor stands.
    const left = featured.filter((ri) => ri !== st.here);
    const stops: number[] = [];
    let [x, z] = [walk.x, walk.z];
    while (left.length) {
      let best = 0;
      for (let k = 1; k < left.length; k++) {
        if (Math.hypot(rooms[left[k]].x - x, rooms[left[k]].z - z) < Math.hypot(rooms[left[best]].x - x, rooms[left[best]].z - z)) best = k;
      }
      const [ri] = left.splice(best, 1);
      stops.push(ri);
      [x, z] = [rooms[ri].x, rooms[ri].z];
    }
    Object.assign(tour, { on: true, stops, i: 0, t: 0 });
    if (!goToStop(level, rooms)) {
      tour.on = false;
      st.setWalkTour(false);
    }
    return;
  }
  if (tour.phase === "walk") {
    if (walk.path) return;
    tour.phase = "look";
    tour.t = 0;
    tour.base = walk.yawGoal;
    return;
  }
  tour.t += dt;
  if (!instant) walk.yawGoal = tour.base + LOOK_SWING * Math.sin((2 * Math.PI * tour.t) / LOOK_SECONDS);
  if (tour.t < LOOK_SECONDS) return;
  tour.i++;
  if (!goToStop(level, rooms)) {
    tour.on = false;
    st.setWalkTour(false);
  }
}
