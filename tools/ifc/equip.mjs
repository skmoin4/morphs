// Places the hospital's illustrative medical equipment, room by room, against the real walls and doors
// of the architectural model (public/models/hospital/arch/<level>.glb and .json, from arch.mjs).
// The Revit model has next to none, so the page fits rooms out by type: ICU beds with their headwall,
// monitor, ventilator and drip stand; theatres with table, lights and pendants; scanners; couches.
//
//   node tools/ifc/equip.mjs            # every level with an interior
//   node tools/ifc/equip.mjs FL10 P6    # some levels
//
// Writes public/models/hospital/arch/<level>.equip.json (lib/hospitalEquipment.ts: EquipFile).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { buildWalkGrid, CELL, rasterLayers } from "../../lib/hospitalWalk.ts";
import { KIT_SPEC } from "../../lib/hospitalEquipment.ts";

const DIR = "public/models/hospital/arch";
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

// ---------------------------------------------------------------- geometry in

function trisOfNode(node) {
  const out = [];
  const walk = (n) => {
    const mesh = n.getMesh();
    if (mesh) {
      const m = n.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute("POSITION");
        const idx = prim.getIndices();
        const count = idx ? idx.getCount() : pos.getCount();
        const e = [0, 0, 0];
        for (let k = 0; k < count; k++) {
          pos.getElement(idx ? idx.getScalar(k) : k, e);
          out.push(
            m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12],
            m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13],
            m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14],
          );
        }
      }
    }
    n.listChildren().forEach(walk);
  };
  walk(node);
  return new Float32Array(out);
}

const cat = (arr) => {
  const o = new Float32Array(arr.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const a of arr) {
    o.set(a, p);
    p += a.length;
  }
  return o;
};

/**
 * Heights of the level's horizontal surfaces per grid cell: the floor finish (highest near the
 * slab) or the ceiling (lowest above head height). NaN where there is none.
 */
function heightMap(L, tris, lo, hi, pick) {
  const map = new Float32Array(L.nx * L.nz).fill(Number.NaN);
  for (let k = 0; k + 8 < tris.length; k += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.subarray(k, k + 9);
    if (Math.max(ay, by, cy) < lo || Math.min(ay, by, cy) > hi) continue;
    // Horizontal-ish only (a floor or a ceiling, not a wall or a skirting).
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || Math.abs(ny) / len < 0.9) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - L.x0) / CELL));
    const i1 = Math.min(L.nx - 1, Math.floor((Math.max(ax, bx, cx) - L.x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - L.z0) / CELL));
    const j1 = Math.min(L.nz - 1, Math.floor((Math.max(az, bz, cz) - L.z0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const pz = L.z0 + (j + 0.5) * CELL;
      for (let i = i0; i <= i1; i++) {
        const px = L.x0 + (i + 0.5) * CELL;
        const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
        const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
        const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
        if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
        // The plane's height at the cell centre.
        const y = ay - (nx * (px - ax) + nz * (pz - az)) / ny;
        const c = j * L.nx + i;
        map[c] = Number.isNaN(map[c]) ? y : pick(map[c], y);
      }
    }
  }
  return map;
}

// ---------------------------------------------------------------- a room's frame

/** The room's walls' direction: the angle (mod 90°) its outline's edges keep to, by length. */
function roomAngle(tris) {
  const edges = new Map();
  const key = (a, b) => `${a[0].toFixed(2)},${a[1].toFixed(2)}|${b[0].toFixed(2)},${b[1].toFixed(2)}`;
  for (let k = 0; k + 5 < tris.length; k += 6) {
    const p = [[tris[k], tris[k + 1]], [tris[k + 2], tris[k + 3]], [tris[k + 4], tris[k + 5]]];
    for (let e = 0; e < 3; e++) {
      const a = p[e], b = p[(e + 1) % 3];
      const kk = key(a, b) < key(b, a) ? key(a, b) : key(b, a);
      const prev = edges.get(kk);
      edges.set(kk, prev ? null : [a, b]);
    }
  }
  const bins = new Float64Array(90);
  for (const e of edges.values()) {
    if (!e) continue; // shared by two triangles: inside the room, not its outline
    const [a, b] = e;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    deg = ((deg % 90) + 90) % 90;
    bins[Math.round(deg) % 90] += len;
  }
  let best = 0;
  for (let d = 1; d < 90; d++) if (bins[d] > bins[best]) best = d;
  return (best * Math.PI) / 180;
}

function inTris(tris, x, z) {
  for (let k = 0; k + 5 < tris.length; k += 6) {
    const [ax, az, bx, bz, cx, cz] = [tris[k], tris[k + 1], tris[k + 2], tris[k + 3], tris[k + 4], tris[k + 5]];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
  }
  return false;
}

// ---------------------------------------------------------------- one level

function placeLevel(id) {
  const glbPath = `${DIR}/${id}.glb`;
  const roomsPath = `${DIR}/${id}.json`;
  if (!existsSync(glbPath) || !existsSync(roomsPath)) return null;
  return io.read(glbPath).then((doc) => {
    const nodes = doc.getRoot().listNodes();
    const part = (p) => cat(nodes.filter((n) => n.getName() === p || n.getName().startsWith(`${id}-${p}`)).map(trisOfNode));
    const shell = part("shell");
    const glass = part("glass");
    const door = part("door");
    const furniture = part("furniture");
    const finish = part("finish");
    const ceiling = part("ceiling");
    const fnode = facade.getRoot().listNodes().find((n) => n.getName() === id);
    const fac = fnode ? trisOfNode(fnode) : new Float32Array();

    const lvl = readFileSync("lib/hospitalModel.ts", "utf8");
    const m = lvl.match(new RegExp(`"id": "${id}",\\s*"elevation": (-?[0-9.]+),\\s*"height": (-?[0-9.]+)`));
    const elev = m ? +m[1] : 0;
    const height = m ? +m[2] : 4;
    const sources = [
      { tris: shell, kind: "hard" },
      { tris: fac, kind: "hard" },
      { tris: glass, kind: "glass" },
      { tris: door, kind: "door" },
      { tris: furniture, kind: "soft" },
    ];
    const L = rasterLayers(elev, sources);
    const G = buildWalkGrid(elev, sources);
    const floorY = heightMap(L, finish, elev - 0.15, elev + 0.3, Math.max);
    const ceilY = heightMap(L, ceiling, elev + 2.2, elev + height - 0.05, Math.min);
    const cellAt = (x, z) => {
      const i = Math.floor((x - L.x0) / CELL), j = Math.floor((z - L.z0) / CELL);
      return i < 0 || j < 0 || i >= L.nx || j >= L.nz ? -1 : j * L.nx + i;
    };
    const near = (layer, x, z, r) => {
      const ci = Math.floor((x - L.x0) / CELL), cj = Math.floor((z - L.z0) / CELL), n = Math.ceil(r / CELL);
      for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
        const i = ci + di, j = cj + dj;
        if (i >= 0 && j >= 0 && i < L.nx && j < L.nz && layer[j * L.nx + i]) return true;
      }
      return false;
    };
    const floorAt = (x, z) => {
      const c = cellAt(x, z);
      const y = c >= 0 ? floorY[c] : Number.NaN;
      return Number.isNaN(y) ? elev : y;
    };
    const ceilingAt = (x, z, fy, roomH) => {
      const c = cellAt(x, z);
      const y = c >= 0 ? ceilY[c] : Number.NaN;
      return Number.isNaN(y) ? fy + Math.min(3.0, roomH - 0.6) : y;
    };

    const rooms = JSON.parse(readFileSync(roomsPath, "utf8")).rooms;
    // Cells already taken by an item placed on this level.
    const taken = new Uint8Array(L.nx * L.nz);
    const items = [];

    for (let ri = 0; ri < rooms.length; ri++) {
      const room = rooms[ri];
      const recipe = RECIPES.find((r) => r.match.test(room.name));
      // Named pods and cupboards are too small for anything; a few outlines span half a floor.
      if (!recipe || room.area < (recipe.minArea ?? 6) || room.area > (recipe.maxArea ?? 400)) continue;
      const a = roomAngle(room.tris);
      const u = [Math.cos(a), Math.sin(a)];
      const v = [-Math.sin(a), Math.cos(a)];
      let o = [room.x, room.z];
      if (!inTris(room.tris, o[0], o[1])) o = [room.tris[0], room.tris[1]];

      // Distance from a point to the room's outline along a direction (its wall face).
      const reach = (px, pz, d) => {
        let s = 0;
        while (s < 40 && inTris(room.tris, px + d[0] * (s + 0.05), pz + d[1] * (s + 0.05))) s += 0.05;
        return s;
      };
      const dirs = [u, [-u[0], -u[1]], v, [-v[0], -v[1]]];
      const d0 = dirs.map((d) => reach(o[0], o[1], d));
      // Recentre between the walls, so a label point near one side still sees the whole room.
      o = [o[0] + u[0] * (d0[0] - d0[1]) / 2 + v[0] * (d0[2] - d0[3]) / 2, o[1] + u[1] * (d0[0] - d0[1]) / 2 + v[1] * (d0[2] - d0[3]) / 2];
      if (!inTris(room.tris, o[0], o[1])) o = [room.x, room.z];

      // Each side: how far, how long, and what it is (a door in it, glazing, the facade, open, or solid wall).
      const sides = dirs.map((d, si) => {
        const t = si < 2 ? v : u;
        const half = [reach(o[0], o[1], t), reach(o[0], o[1], [-t[0], -t[1]])];
        const rays = [];
        for (let f = -0.6; f <= 0.61; f += 0.2) {
          const lat = f > 0 ? f * half[0] : f * half[1];
          const px = o[0] + t[0] * lat, pz = o[1] + t[1] * lat;
          if (inTris(room.tris, px, pz)) rays.push(reach(px, pz, d));
        }
        rays.sort((p, q) => p - q);
        const dist = rays.length ? rays[rays.length >> 1] : d0[si];
        let n = 0, doorN = 0, glassN = 0, outN = 0, solidN = 0;
        for (let lat = -half[1] + 0.3; lat <= half[0] - 0.3; lat += 0.2) {
          const wx = o[0] + d[0] * (dist + 0.12) + t[0] * lat;
          const wz = o[1] + d[1] * (dist + 0.12) + t[1] * lat;
          n++;
          if (near(L.door, wx, wz, 0.3)) doorN++;
          else if (near(L.glass, wx, wz, 0.1)) glassN++;
          else if (near(L.hard, wx, wz, 0.1)) solidN++;
          const c = cellAt(o[0] + d[0] * (dist + 0.9) + t[0] * lat, o[1] + d[1] * (dist + 0.9) + t[1] * lat);
          if (c >= 0 && G.outside[c]) outN++;
        }
        return { d, t, dist, half, len: half[0] + half[1], door: doorN, glass: n ? glassN / n : 0, outside: n ? outN / n : 0, solid: n ? solidN / n : 0 };
      });

      const ctx = { room, ri, o, sides, items, elev, floorAt, ceilingAt, taken, L, G, cellAt, inTris, near };
      const before = items.length;
      recipe.place(ctx);
      if (process.env.DEBUG && items.length === before && new RegExp(process.env.DEBUG).test(room.name)) {
        console.log(`  - ${room.name} (${room.area} m2) at ${room.x},${room.z}`);
        for (const sd of sides) console.log(`      dist ${sd.dist.toFixed(2)} len ${sd.len.toFixed(2)} door ${sd.door} glass ${sd.glass.toFixed(2)} out ${sd.outside.toFixed(2)} solid ${sd.solid.toFixed(2)}`);
      }
    }
    return { id, items };
  });
}

// ---------------------------------------------------------------- placing

/** World position of a point given in an item frame (origin, yaw). */
function at(ox, oz, r, lx, lz) {
  const c = Math.cos(r), s = Math.sin(r);
  return [ox + lx * c + lz * s, oz - lx * s + lz * c];
}
/** The yaw that turns local +z to a world direction. */
const yawOf = (dx, dz) => Math.atan2(dx, dz);

/** How an item's floor footprint sits: in the room and clear of walls (ok), share on furniture, cells. */
function footprint(ctx, k, x, z, r) {
  const spec = KIT_SPEC[k];
  const hw = spec.w / 2, hd = spec.d / 2;
  // The grid marks a wall's whole cell (20 cm): an item may stand that close to one.
  const mx = Math.min(0.2, hw - 0.05), mz = Math.min(0.2, hd - 0.05);
  let total = 0, soft = 0, bad = false;
  const cells = [];
  for (let lx = -hw + 0.05; lx <= hw - 0.05 + 1e-6; lx += 0.1) {
    for (let lz = -hd + 0.05; lz <= hd - 0.05 + 1e-6; lz += 0.1) {
      const [px, pz] = at(x, z, r, lx, lz);
      total++;
      if (!ctx.inTris(ctx.room.tris, px, pz)) { bad = true; continue; }
      const c = ctx.cellAt(px, pz);
      if (c < 0 || ctx.taken[c]) { bad = true; continue; }
      const inner = Math.abs(lx) <= hw - mx + 1e-6 && Math.abs(lz) <= hd - mz + 1e-6;
      if (inner && (ctx.L.hard[c] || ctx.L.glass[c])) { bad = true; continue; }
      if (ctx.L.soft[c]) soft++;
      cells.push(c);
    }
  }
  return { ok: !bad, soft: total ? soft / total : 1, cells };
}

function put(ctx, k, x, z, r, extra = {}) {
  const fy = ctx.floorAt(x, z);
  const y = KIT_SPEC[k].mount === "ceiling" ? ctx.ceilingAt(x, z, fy, ctx.room.h) : fy;
  ctx.items.push({ k, x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), r: +r.toFixed(4), ri: ctx.ri, ...extra });
}

/** Place a floor item if its footprint is clear (furniture share at most maxSoft); mark its cells. */
function tryFloor(ctx, k, x, z, r, maxSoft = 0.12) {
  const f = footprint(ctx, k, x, z, r);
  if (!f.ok || f.soft > maxSoft) return false;
  f.cells.forEach((c) => (ctx.taken[c] = 1));
  put(ctx, k, x, z, r);
  return true;
}

/** Solid walls a bed head (or a couch side) can go against, best first. */
function solidSides(ctx, minLen, minDepth, relaxed = false) {
  // Relaxed: a bay's back wall, part glazed (each spot on it is then checked, see wallBehind).
  const glass = relaxed ? 0.6 : 0.4;
  const solid = relaxed ? 0.3 : 0.45;
  return ctx.sides
    .map((s, i) => ({ s, i, opp: ctx.sides[i ^ 1] }))
    .filter(({ s, opp }) => s.door <= 2 && s.glass < glass && s.outside < 0.3 && s.solid > solid && s.len >= minLen && s.dist + opp.dist >= minDepth)
    .sort((p, q) => p.s.door - q.s.door || q.s.solid - p.s.solid || q.s.len - p.s.len);
}

/** Share of the wall right behind a spot on a side (lat ± half) that is solid: no door, no glass. */
function wallBehind(ctx, s, lat, half) {
  let n = 0;
  let ok = 0;
  for (let l = lat - half; l <= lat + half + 1e-6; l += 0.2) {
    const wx = ctx.o[0] + s.d[0] * (s.dist + 0.12) + s.t[0] * l;
    const wz = ctx.o[1] + s.d[1] * (s.dist + 0.12) + s.t[1] * l;
    n++;
    if (!ctx.near(ctx.L.door, wx, wz, 0.3) && !ctx.near(ctx.L.glass, wx, wz, 0.1) && ctx.near(ctx.L.hard, wx, wz, 0.1)) ok++;
  }
  return n ? ok / n : 0;
}

/** Lateral offsets to try along a wall, nearest the preferred one first. */
function lats(pref, half, margin) {
  const out = [];
  for (let k = 0; k <= 12; k++) for (const sign of k ? [1, -1] : [1]) {
    const l = pref + sign * k * 0.15;
    if (l <= half[0] - margin + 1e-6 && l >= -half[1] + margin - 1e-6) out.push(l);
  }
  return out;
}

/**
 * Beds against a solid wall, each with its own set (headwall, monitor, drip stand, ...), as many
 * as `spacing` fits along the wall (up to `max`). `set` lists items in the bed's frame.
 */
function bedsOnWall(ctx, { kit = "bed", max = 1, spacing = 2.8, set = [], maxSoft = 0.12 }) {
  const spec = KIT_SPEC[kit];
  const gap = kit === "bed" ? 0.2 : 0.12;
  const strict = solidSides(ctx, spec.w + 0.9, spec.d + gap + 0.9);
  const sides = strict.length ? strict : solidSides(ctx, spec.w + 0.9, spec.d + gap + 0.9, true).map((x) => ({ ...x, relaxed: true }));
  for (const { s, relaxed } of sides) {
    const n = Math.max(1, Math.min(max, Math.floor((s.len - 0.4) / spacing)));
    const placed = [];
    const centre = (s.half[0] - s.half[1]) / 2;
    const wants = n === 1 ? [centre] : Array.from({ length: n }, (_, k) => -s.half[1] + 0.2 + spacing * (k + 0.5));
    for (const want of wants) {
      const yaw = yawOf(-s.d[0], -s.d[1]);
      for (const lat of lats(want, s.half, spec.w / 2 + 0.1)) {
        if (relaxed && wallBehind(ctx, s, lat, 0.5) < 0.8) continue;
        const along = s.dist - gap - spec.d / 2;
        const bx = ctx.o[0] + s.d[0] * along + s.t[0] * lat;
        const bz = ctx.o[1] + s.d[1] * along + s.t[1] * lat;
        if (!tryFloor(ctx, kit, bx, bz, yaw, maxSoft)) continue;
        placed.push([bx, bz, yaw]);
        for (const it of set) {
          const z = it.wall ? -(spec.d / 2 + gap) : it.z;
          for (const x of it.x === 0 ? [0] : [it.x, -it.x]) {
            const [px, pz] = at(bx, bz, yaw, x, z);
            const r = yaw + (it.turn ?? 0) * (x < 0 && it.mirrorTurn ? -1 : 1);
            if (KIT_SPEC[it.k].mount !== "floor") {
              put(ctx, it.k, px, pz, r);
              break;
            }
            if (tryFloor(ctx, it.k, px, pz, r, 0.3)) break;
          }
        }
        break;
      }
    }
    if (placed.length) return placed;
  }
  return [];
}

const ICU_SET = [
  { k: "headwall", x: 0, wall: true },
  { k: "monitorArm", x: -0.82, wall: true },
  { k: "ivPole", x: 0.82, z: -0.55 },
  { k: "ventilator", x: -1.0, z: -0.15, turn: Math.PI / 2, mirrorTurn: true },
  { k: "overbed", x: 0.78, z: 0.45 },
];
const BAY_SET = [
  { k: "headwall", x: 0, wall: true },
  { k: "monitorArm", x: -0.82, wall: true },
  { k: "ivPole", x: 0.8, z: -0.5 },
];

/** A theatre: table on the long axis, lights and pendants overhead, anaesthesia at the head. */
function theatre(ctx, { full }) {
  const [su, sv] = [ctx.sides[0].dist + ctx.sides[1].dist, ctx.sides[2].dist + ctx.sides[3].dist];
  const long = su >= sv ? 0 : 2;
  const s = ctx.sides[long];
  // The head away from the door.
  const head = ctx.sides[long].door <= ctx.sides[long + 1].door ? s : ctx.sides[long + 1];
  const yaw = yawOf(-head.d[0], -head.d[1]);
  const [cx, cz] = ctx.o;
  if (!tryFloor(ctx, "orTable", cx, cz, yaw, 0.3)) return;
  put(ctx, "surgicalLight", ...at(cx, cz, yaw, 0, 0.15), yaw);
  if (full) {
    put(ctx, "pendant", ...at(cx, cz, yaw, -1.4, -1.1), yaw);
    put(ctx, "pendant", ...at(cx, cz, yaw, 1.4, -0.7), yaw);
    for (const x of [0.25, -0.25]) if (tryFloor(ctx, "anaesthesia", ...at(cx, cz, yaw, x, -1.75), yaw, 0.3)) break;
    for (const x of [1.1, -1.1]) if (tryFloor(ctx, "trolley", ...at(cx, cz, yaw, x, 1.25), yaw, 0.3)) break;
  } else {
    for (const x of [1.0, -1.0]) if (tryFloor(ctx, "ultrasound", ...at(cx, cz, yaw, x, -0.9), yaw - Math.sign(x) * Math.PI / 2, 0.3)) break;
  }
}

/** An examination couch along a solid wall (backrest towards a corner), a stool beside it. */
function couch(ctx, { scanner = false } = {}) {
  for (const { s } of solidSides(ctx, 2.1, 1.6)) {
    // The couch runs along the wall: its +z along the wall's lateral direction.
    const yaw = yawOf(s.t[0], s.t[1]);
    const along = s.dist - 0.06 - KIT_SPEC.couch.w / 2;
    const corner = s.half[0] - KIT_SPEC.couch.d / 2 - 0.15;
    for (const lat of [corner, -s.half[1] + KIT_SPEC.couch.d / 2 + 0.15, 0]) {
      const x = ctx.o[0] + s.d[0] * along + s.t[0] * lat;
      const z = ctx.o[1] + s.d[1] * along + s.t[1] * lat;
      if (!tryFloor(ctx, "couch", x, z, yaw, 0.15)) continue;
      // Room-ward of the couch: away from the wall.
      const inX = -s.d[0], inZ = -s.d[1];
      const sx = x + inX * 0.65 + s.t[0] * 0.15, sz = z + inZ * 0.65 + s.t[1] * 0.15;
      if (scanner) tryFloor(ctx, "ultrasound", x + inX * 0.75 - s.t[0] * 0.55, z + inZ * 0.75 - s.t[1] * 0.55, yawOf(s.d[0], s.d[1]), 0.3);
      else tryFloor(ctx, "stool", sx, sz, yaw, 0.3);
      return;
    }
  }
}

/** One item standing back against a solid wall, facing the room (an alcove's cart or chair). */
function againstWall(ctx, kits) {
  const order = ctx.sides.map((s, i) => ({ s, i })).sort((p, q) => q.s.solid - p.s.solid);
  for (const { s } of order) {
    if (s.door > 0) continue;
    const yaw = yawOf(-s.d[0], -s.d[1]);
    let lat = -s.half[1] + 0.1;
    let placedAny = false;
    for (const k of kits) {
      const spec = KIT_SPEC[k];
      const along = s.dist - 0.05 - spec.d / 2;
      let done = false;
      for (; lat + spec.w <= s.half[0] + 0.05 && !done; lat += 0.1) {
        const c = lat + spec.w / 2;
        if (tryFloor(ctx, k, ctx.o[0] + s.d[0] * along + s.t[0] * c, ctx.o[1] + s.d[1] * along + s.t[1] * c, yaw, 0.2)) {
          done = true;
          lat += spec.w + 0.1;
          placedAny = true;
        }
      }
    }
    if (placedAny) return;
  }
}

/** A scanner on the room's long axis. */
function scanner(ctx, k) {
  const [su, sv] = [ctx.sides[0].dist + ctx.sides[1].dist, ctx.sides[2].dist + ctx.sides[3].dist];
  const s = ctx.sides[su >= sv ? 0 : 2];
  for (const flip of [1, -1]) {
    const yaw = yawOf(-s.d[0] * flip, -s.d[1] * flip);
    if (tryFloor(ctx, k, ctx.o[0], ctx.o[1], yaw, 0.3)) return;
  }
}

const RECIPES = [
  { match: /^(ICU bed room|CCU bed room|ICU isolation room|Isolation treatment)$/, place: (c) => bedsOnWall(c, { set: ICU_SET }) },
  {
    match: /^(Recovery bay|Pre-op bay|Prep and recovery|Patient holding|Pre-op holding|Recovery room URO|Resuscitation bay|Exam treatment observ VIP|Triage)$/,
    place: (c) => bedsOnWall(c, { max: 6, spacing: 2.6, set: BAY_SET }),
  },
  {
    match: /^Delivery suite$/,
    place: (c) => bedsOnWall(c, { set: [...BAY_SET, { k: "warmer", x: 1.35, z: 0.6, turn: -Math.PI / 2, mirrorTurn: true }] }),
  },
  { match: /^(Neonatal ICU|Neonatal isolation)$/, place: (c) => bedsOnWall(c, { kit: "incubator", max: 8, spacing: 1.5 }) },
  { match: /^(Operating theatre|Caesarean theatre)$/, place: (c) => theatre(c, { full: true }) },
  { match: /^(Endoscopy room|Prcdr room)$/, place: (c) => theatre(c, { full: false }) },
  { match: /^(Ultrasound|Stress test \/ echo)$/, place: (c) => couch(c, { scanner: true }) },
  {
    match: /consult$|^(Consultation room|Exam and treatment|Exam assessment obstetric gynaecology|Fast-track exam|Paediatric treatment|Blood draw|Exam optometrist)$/,
    place: (c) => couch(c),
    maxArea: 120,
  },
  { match: /^CT scanner$/, place: (c) => scanner(c, "ct") },
  { match: /^X-ray room$/, place: (c) => scanner(c, "xray") },
  { match: /^Alcove CPR cart$/, place: (c) => againstWall(c, ["crashCart"]), minArea: 0.3 },
  { match: /^Alcove wheelchair$/, place: (c) => againstWall(c, ["wheelchair", "wheelchair"]), minArea: 0.3 },
  { match: /^Alcove stretcher wheelchair$/, place: (c) => againstWall(c, ["stretcher", "wheelchair"]), minArea: 0.3 },
];

// ---------------------------------------------------------------- run

const facade = await io.read(`${DIR}/facade.glb`);
const asked = process.argv.slice(2);
const ids = asked.length
  ? asked
  : readdirSync(DIR)
      .filter((f) => /^[A-Z0-9]+\.json$/.test(f) && f !== "facade.json")
      .map((f) => f.replace(".json", ""));
let total = 0;
for (const id of ids) {
  const res = await placeLevel(id);
  if (!res) continue;
  const counts = {};
  for (const it of res.items) counts[it.k] = (counts[it.k] ?? 0) + 1;
  writeFileSync(`${DIR}/${id}.equip.json`, JSON.stringify({ id, items: res.items }));
  total += res.items.length;
  console.log(id.padEnd(5), String(res.items.length).padStart(4), JSON.stringify(counts));
}
console.log("items", total);
