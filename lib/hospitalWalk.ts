/**
 * Walking a floor of the hospital: where a visitor can stand, and the way from one point to
 * another. Built once per floor from the architectural model's walls, glazing and envelope (hard)
 * and its furniture (soft: a path goes round it when it can), on a grid of 20 cm cells. Pure
 * functions, no three.js or React.
 *
 * The model's transparent pieces all sit in its glass part, door leaves and their swings among
 * them (tools/ifc/arch.mjs files anything see-through as glass), so glass only blocks away from
 * the door frames: a doorway stays open, a glazed screen still stands.
 */

/** Cell size, m. */
export const CELL = 0.2;
/** Heights above the floor finish where something blocks the way, m (door heads sit above). */
const HARD_BAND: readonly [number, number] = [0.25, 1.9];
const SOFT_BAND: readonly [number, number] = [0.2, 1.1];
/** A goal nobody can reach (outside a window, behind a locked door): the walk ends this close to it, or not at all, m. */
const FALLBACK = 4;
/** What crossing a furnished cell costs against a free one. */
const SOFT_COST = 6;
/** Glass this close to a door frame is the door's own (its leaf, its swing), m. */
const DOOR_REACH = 1.3;
/** Room left round the margin of the model's extent, m. */
const MARGIN = 1;

const BLOCKED = 0;
const FREE = 1;
const SOFT = 2;

export interface WalkGrid {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  /** Per cell: 0 blocked (a wall or too close to one), 1 free, 2 furnished. */
  cells: Uint8Array;
  /** Per cell: 1 where a wall itself stands (before the clearance round it). */
  walls: Uint8Array;
  /** Per cell: 1 for open ground the grid's margin reaches, outside the envelope. */
  outside: Uint8Array;
}

/**
 * Triangles in the site frame (x, y, z per corner, three corners each), by what they are: walls
 * and the envelope (hard), glazing (hard away from doors), door frames (open the glass round
 * them) and furniture (soft: passable at a cost).
 */
export interface WalkSource {
  tris: Float32Array;
  kind: "hard" | "glass" | "door" | "soft";
}

export const cellOf = (g: WalkGrid, x: number, z: number): number => {
  const i = Math.floor((x - g.x0) / CELL);
  const j = Math.floor((z - g.z0) / CELL);
  return i < 0 || j < 0 || i >= g.nx || j >= g.nz ? -1 : j * g.nx + i;
};
const centreX = (g: WalkGrid, c: number) => g.x0 + ((c % g.nx) + 0.5) * CELL;
const centreZ = (g: WalkGrid, c: number) => g.z0 + (Math.floor(c / g.nx) + 0.5) * CELL;

/** Whether a visitor may stand at a point: free floor, clear of walls and furniture. */
export function canStand(g: WalkGrid, x: number, z: number): boolean {
  const c = cellOf(g, x, z);
  return c >= 0 && g.cells[c] === FREE;
}

/**
 * Whether a step from one point to the next is allowed: onto free floor, or, for a visitor
 * caught too close to a wall or among furniture, anywhere that is not a wall itself.
 */
export function canStep(g: WalkGrid, fromX: number, fromZ: number, toX: number, toZ: number): boolean {
  const to = cellOf(g, toX, toZ);
  if (to < 0) return false;
  if (g.cells[to] === FREE) return true;
  const from = cellOf(g, fromX, fromZ);
  return from >= 0 && g.cells[from] !== FREE && g.walls[to] === 0;
}

/** A floor's sources drawn on the grid, one layer per kind, before any clearance (1 where something stands). */
export interface WalkLayers {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  hard: Uint8Array;
  soft: Uint8Array;
  glass: Uint8Array;
  door: Uint8Array;
}

export function rasterLayers(floorY: number, sources: readonly WalkSource[]): WalkLayers {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const s of sources) {
    if (s.kind !== "hard") continue;
    const t = s.tris;
    for (let k = 0; k < t.length; k += 3) {
      x0 = Math.min(x0, t[k]);
      x1 = Math.max(x1, t[k]);
      z0 = Math.min(z0, t[k + 2]);
      z1 = Math.max(z1, t[k + 2]);
    }
  }
  if (!Number.isFinite(x0)) [x0, x1, z0, z1] = [-1, 1, -1, 1];
  x0 -= MARGIN;
  z0 -= MARGIN;
  const nx = Math.ceil((x1 + MARGIN - x0) / CELL);
  const nz = Math.ceil((z1 + MARGIN - z0) / CELL);
  const walls = new Uint8Array(nx * nz);
  const soft = new Uint8Array(nx * nz);
  const glass = new Uint8Array(nx * nz);
  const doors = new Uint8Array(nx * nz);
  const layer = { hard: walls, soft, glass, door: doors } as const;

  const mark = (out: Uint8Array, x: number, z: number) => {
    const i = Math.floor((x - x0) / CELL);
    const j = Math.floor((z - z0) / CELL);
    if (i >= 0 && j >= 0 && i < nx && j < nz) out[j * nx + i] = 1;
  };
  const line = (out: Uint8Array, ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5)));
    for (let s = 0; s <= n; s++) mark(out, ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n);
  };

  for (const src of sources) {
    const [lo, hi] = src.kind === "soft" ? SOFT_BAND : HARD_BAND;
    const yLo = floorY + lo;
    const yHi = floorY + hi;
    const out = layer[src.kind];
    const t = src.tris;
    for (let k = 0; k + 8 < t.length; k += 9) {
      const ay = t[k + 1];
      const by = t[k + 4];
      const cy = t[k + 7];
      if (Math.max(ay, by, cy) < yLo || Math.min(ay, by, cy) > yHi) continue;
      const [ax, az, bx, bz, cx, cz] = [t[k], t[k + 2], t[k + 3], t[k + 5], t[k + 6], t[k + 8]];
      // Edges first: a wall stands edge-on in plan, a thin line of cells.
      line(out, ax, az, bx, bz);
      line(out, bx, bz, cx, cz);
      line(out, cx, cz, ax, az);
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(area) < CELL * CELL) continue;
      // Then whatever the triangle covers in plan (a worktop, a bed).
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CELL));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / CELL));
      for (let j = j0; j <= j1; j++) {
        const pz = z0 + (j + 0.5) * CELL;
        for (let i = i0; i <= i1; i++) {
          const px = x0 + (i + 0.5) * CELL;
          const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
          const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
          const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
          if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) out[j * nx + i] = 1;
        }
      }
    }
  }
  return { x0, z0, nx, nz, hard: walls, soft, glass, door: doors };
}

export function buildWalkGrid(floorY: number, sources: readonly WalkSource[]): WalkGrid {
  const { x0, z0, nx, nz, hard, soft, glass, door: doors } = rasterLayers(floorY, sources);
  const walls = hard.slice();

  // Glass stands except where a door is: round each door frame, it is the door's leaf or swing.
  const reach = Math.ceil(DOOR_REACH / CELL);
  const nearDoor = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!doors[j * nx + i]) continue;
      for (let dj = -reach; dj <= reach; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= nz) continue;
        for (let di = -reach; di <= reach; di++) {
          const ii = i + di;
          if (ii >= 0 && ii < nx && di * di + dj * dj <= reach * reach) nearDoor[jj * nx + ii] = 1;
        }
      }
    }
  }
  for (let c = 0; c < walls.length; c++) if (glass[c] && !nearDoor[c]) walls[c] = 1;

  // Clearance: a visitor keeps a cell (20 cm) off any wall; the grid's own edge is a wall.
  const cells = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      let near = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      for (let dj = -1; dj <= 1 && !near; dj++) {
        for (let di = -1; di <= 1 && !near; di++) near = walls[c + dj * nx + di] === 1;
      }
      cells[c] = near ? BLOCKED : soft[c] ? SOFT : FREE;
    }
  }

  // Outside: the open ground reached from the margin round the model, which the envelope keeps out.
  const outside = new Uint8Array(nx * nz);
  const stack: number[] = [];
  const reachOut = (c: number) => {
    if (cells[c] === BLOCKED || outside[c]) return;
    outside[c] = 1;
    stack.push(c);
  };
  for (let i = 1; i < nx - 1; i++) {
    reachOut(nx + i);
    reachOut((nz - 2) * nx + i);
  }
  for (let j = 1; j < nz - 1; j++) {
    reachOut(j * nx + 1);
    reachOut(j * nx + nx - 2);
  }
  while (stack.length) {
    const c = stack.pop()!;
    reachOut(c + 1);
    reachOut(c - 1);
    reachOut(c + nx);
    reachOut(c - nx);
  }
  return { x0, z0, nx, nz, cells, walls, outside };
}

/**
 * Whether a point is out of doors, seen from where the visitor stands (an envelope with a gap in
 * it lets the outside in: then, with the visitor in it too, nothing counts as out of doors).
 */
export function outdoors(g: WalkGrid, x: number, z: number, fromX: number, fromZ: number): boolean {
  const c = cellOf(g, x, z);
  if (c < 0) return true;
  const here = cellOf(g, fromX, fromZ);
  return g.outside[c] === 1 && here >= 0 && g.outside[here] === 0;
}

/** The nearest cell a visitor may stand on (free floor, or furnished if `soft`) within `reach` m. */
function nearestCell(g: WalkGrid, x: number, z: number, reach: number, soft: boolean): number {
  const c = cellOf(g, x, z);
  const ok = (k: number) => g.cells[k] === FREE || (soft && g.cells[k] === SOFT);
  if (c >= 0 && ok(c)) return c;
  const ci = Math.floor((x - g.x0) / CELL);
  const cj = Math.floor((z - g.z0) / CELL);
  const r = Math.ceil(reach / CELL);
  let best = -1;
  let bestD = Infinity;
  for (let dj = -r; dj <= r; dj++) {
    for (let di = -r; di <= r; di++) {
      const i = ci + di;
      const j = cj + dj;
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) continue;
      const k = j * g.nx + i;
      const d = di * di + dj * dj;
      if (d < bestD && d <= r * r && ok(k)) {
        best = k;
        bestD = d;
      }
    }
  }
  return best;
}

/** The nearest point a visitor may stand on, within `reach` m, or null. */
export function nearestStand(g: WalkGrid, x: number, z: number, reach = 1.2): [number, number] | null {
  const c = nearestCell(g, x, z, reach, false);
  return c < 0 ? null : c === cellOf(g, x, z) ? [x, z] : [centreX(g, c), centreZ(g, c)];
}

/** Clear line between two points over free floor (no walls, no furniture). */
function lineOfSight(g: WalkGrid, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.4)));
  for (let s = 0; s <= n; s++) {
    const c = cellOf(g, ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n);
    if (c < 0 || g.cells[c] !== FREE) return false;
  }
  return true;
}

/** Binary min-heap of cells keyed by score. */
class Heap {
  private keys: number[] = [];
  private items: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    const { keys, items } = this;
    let i = items.length;
    items.push(item);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      items[i] = items[p];
      keys[i] = keys[p];
      i = p;
    }
    items[i] = item;
    keys[i] = key;
  }
  pop(): number {
    const { keys, items } = this;
    const top = items[0];
    const lastItem = items.pop()!;
    const lastKey = keys.pop()!;
    if (items.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= items.length) break;
        const r = l + 1;
        const m = r < items.length && keys[r] < keys[l] ? r : l;
        if (keys[m] >= lastKey) break;
        items[i] = items[m];
        keys[i] = keys[m];
        i = m;
      }
      items[i] = lastItem;
      keys[i] = lastKey;
    }
    return top;
  }
}

const NEIGHBOURS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * The way from one point to another round walls (and furniture where it can), as corner points
 * x0, z0, x1, z1, ... from the start to the goal. A goal that can't be reached is walked up to
 * (the nearest point that can, if within a few metres); otherwise null.
 */
export function findPath(g: WalkGrid, fromX: number, fromZ: number, toX: number, toZ: number): number[] | null {
  const start = nearestCell(g, fromX, fromZ, 1.2, true);
  if (start < 0) return null;
  const target = nearestCell(g, toX, toZ, 1.2, false);
  const gx = Math.min(g.nx - 1, Math.max(0, Math.floor((toX - g.x0) / CELL)));
  const gz = Math.min(g.nz - 1, Math.max(0, Math.floor((toZ - g.z0) / CELL)));
  const n = g.nx * g.nz;
  const cost = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new Heap();
  const h = (c: number) => {
    const dx = Math.abs((c % g.nx) - gx);
    const dz = Math.abs(Math.floor(c / g.nx) - gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  cost[start] = 0;
  heap.push(start, h(start));
  // The cell nearest the goal reached so far (the walk ends there if the goal itself can't be).
  let best = start;
  let bestD = h(start);
  while (heap.size) {
    const c = heap.pop();
    if (c === target) break;
    if (done[c]) continue;
    done[c] = 1;
    const d = h(c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
    const ci = c % g.nx;
    const cj = Math.floor(c / g.nx);
    for (const [di, dj, step] of NEIGHBOURS) {
      const i = ci + di;
      const j = cj + dj;
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) continue;
      const k = j * g.nx + i;
      if (g.cells[k] === BLOCKED || done[k]) continue;
      // No cutting a corner past a wall.
      if (di && dj && (g.cells[cj * g.nx + i] === BLOCKED || g.cells[j * g.nx + ci] === BLOCKED)) continue;
      const next = cost[c] + step * (g.cells[k] === SOFT ? SOFT_COST : 1);
      if (next < cost[k]) {
        cost[k] = next;
        from[k] = c;
        heap.push(k, next + h(k));
      }
    }
  }
  const reached = target >= 0 && (target === start || from[target] >= 0);
  if (!reached && bestD * CELL > FALLBACK) return null;
  const goal = reached ? target : best;

  // Back from the goal, then pulled taut: keep only the corners a straight walk can't skip.
  const cells: number[] = [];
  for (let c = goal; c >= 0; c = c === start ? -1 : from[c]) cells.push(c);
  cells.reverse();
  const pts: number[] = [fromX, fromZ];
  let ax = fromX;
  let az = fromZ;
  for (let k = 1; k < cells.length; k++) {
    const bx = centreX(g, cells[k]);
    const bz = centreZ(g, cells[k]);
    if (!lineOfSight(g, ax, az, bx, bz)) {
      ax = centreX(g, cells[k - 1]);
      az = centreZ(g, cells[k - 1]);
      pts.push(ax, az);
    }
  }
  const [ex, ez] = cellOf(g, toX, toZ) === goal ? [toX, toZ] : [centreX(g, goal), centreZ(g, goal)];
  pts.push(ex, ez);
  return pts;
}

/** Total length of a path of corner points, m. */
export function pathLength(pts: readonly number[]): number {
  let len = 0;
  for (let k = 2; k + 1 < pts.length; k += 2) len += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
  return len;
}

/** The point at a distance along a path of corner points (clamped to its ends). */
export function pointAlong(pts: readonly number[], s: number, out: { x: number; z: number }): { x: number; z: number } {
  let left = Math.max(0, s);
  for (let k = 2; k + 1 < pts.length; k += 2) {
    const dx = pts[k] - pts[k - 2];
    const dz = pts[k + 1] - pts[k - 1];
    const len = Math.hypot(dx, dz);
    if (left <= len || k + 2 >= pts.length) {
      const t = len > 1e-6 ? Math.min(1, left / len) : 1;
      out.x = pts[k - 2] + dx * t;
      out.z = pts[k - 1] + dz * t;
      return out;
    }
    left -= len;
  }
  out.x = pts[0] ?? 0;
  out.z = pts[1] ?? 0;
  return out;
}
