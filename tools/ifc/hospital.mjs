#!/usr/bin/env node
/**
 * Hospital structural model (IFC from Revit) → assets for /hospital.
 *
 *   node tools/ifc/hospital.mjs [path/to/model.ifc]
 *
 * Writes:
 *   public/models/hospital/structure.glb   slabs, walls, columns, beams and stairs, one node per
 *                                          level (named by level id), Meshopt-compressed
 *   lib/hospitalModel.ts                   generated: level elevations, floor plates, cores,
 *                                          quantities per level (counts, concrete volume by grade,
 *                                          slab area)
 *
 * The IFC itself stays local (gitignored). No names or properties from the model go into the
 * outputs: only geometry, level ids, numbers and concrete grades parsed from material names.
 *
 * Winding: every placed solid is turned outward (signed volume > 0); mirrored Revit instances
 * and the IFC's own handedness otherwise leave some inside out. The same volumes give the
 * quantities.
 *
 * Site frame: metres, Y up, ground floor finish at y = 0. The model's grid is turned onto the
 * X / Z axes (tower length along X), the podium faces +Z (towards the usual camera), and the
 * ground floor plate is centred on the origin.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as WebIFC from "web-ifc";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { weld, quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_GLB = path.join(ROOT, "public/models/hospital/structure.glb");
const OUT_TS = path.join(ROOT, "lib/hospitalModel.ts");
const file = process.argv[2] ?? path.join(ROOT, readdirSync(ROOT).find((f) => f.toLowerCase().endsWith(".ifc")) ?? "");

/** Element types kept, and the mesh they go into. */
const CATEGORY = {
  IFCSLAB: "slab",
  IFCWALL: "wall",
  IFCWALLSTANDARDCASE: "wall",
  IFCCOLUMN: "column",
  IFCBEAM: "beam",
  IFCSTAIRFLIGHT: "stair",
  IFCSTAIR: "stair",
};
const CATEGORIES = ["slab", "wall", "column", "beam", "stair"];
const COLOURS = {
  slab: [0.62, 0.65, 0.66],
  wall: [0.78, 0.8, 0.8],
  column: [0.85, 0.86, 0.86],
  beam: [0.55, 0.58, 0.6],
  stair: [0.7, 0.72, 0.72],
};

/* ------------------------------------------------------------------ */
/* Read                                                               */
/* ------------------------------------------------------------------ */

const api = new WebIFC.IfcAPI();
await api.Init();
const model = api.OpenModel(new Uint8Array(readFileSync(file)));

/** Revit level name → level id used by the site (architectural naming: GF = P0, F1–F8 = P1–P8, F9+ = FL9+). */
function levelId(name) {
  if (/ELEVATOR PIT/i.test(name)) return null;
  const b = name.match(/-B(\d)-/);
  if (b) return `B${b[1]}`;
  if (/-GF-/.test(name)) return "P0";
  if (/-RF-/.test(name)) return "roof";
  const f = name.match(/-F(\d+)-/);
  if (!f) return null;
  const n = Number(f[1]);
  return n <= 8 ? `P${n}` : `FL${n}`;
}

const storeys = [];
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCBUILDINGSTOREY)) {
  const s = api.GetLine(model, id);
  storeys.push({ express: id, name: s.Name.value, elevation: s.Elevation.value / 1000 });
}
storeys.sort((a, b) => a.elevation - b.elevation);
const storeyById = new Map(storeys.map((s) => [s.express, s]));

const containedIn = new Map();
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
  const rel = api.GetLine(model, id);
  for (const e of rel.RelatedElements) containedIn.set(e.value, rel.RelatingStructure.value);
}
const parentOf = new Map();
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELAGGREGATES)) {
  const rel = api.GetLine(model, id);
  for (const e of rel.RelatedObjects) parentOf.set(e.value, rel.RelatingObject.value);
}
function storeyOf(id) {
  for (let cur = id, n = 0; cur && n < 8; cur = parentOf.get(cur), n++) {
    if (containedIn.has(cur)) return storeyById.get(containedIn.get(cur)) ?? null;
  }
  return null;
}

/** Structural material of an element: the first layer / profile / constituent, by name. */
function materialName(ref, depth = 0) {
  const id = ref?.value ?? ref;
  if (!id || depth > 5) return null;
  const m = api.GetLine(model, id);
  if (!m) return null;
  switch (api.GetNameFromTypeCode(m.type).toUpperCase()) {
    case "IFCMATERIAL":
      return m.Name?.value ?? null;
    case "IFCMATERIALLAYERSETUSAGE":
      return materialName(m.ForLayerSet, depth + 1);
    case "IFCMATERIALLAYERSET":
      return materialName(m.MaterialLayers?.[0], depth + 1);
    case "IFCMATERIALPROFILESETUSAGE":
      return materialName(m.ForProfileSet, depth + 1);
    case "IFCMATERIALPROFILESET":
      return materialName(m.MaterialProfiles?.[0], depth + 1);
    case "IFCMATERIALCONSTITUENTSET":
      return materialName(m.MaterialConstituents?.[0], depth + 1);
    case "IFCMATERIALLAYER":
    case "IFCMATERIALPROFILE":
    case "IFCMATERIALCONSTITUENT":
      return materialName(m.Material, depth + 1);
    case "IFCMATERIALLIST":
      return materialName(m.Materials?.[0], depth + 1);
    default:
      return null;
  }
}
const materialById = new Map();
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELASSOCIATESMATERIAL)) {
  const rel = api.GetLine(model, id);
  const name = materialName(rel.RelatingMaterial);
  if (name) for (const o of rel.RelatedObjects) materialById.set(o.value, name);
}
/** Concrete grade from a material name ("Concrete_CIP_40MPa" → "40 MPa"); only the grade leaves. */
function gradeOf(id) {
  let name = null;
  for (let cur = id, n = 0; cur && !name && n < 8; cur = parentOf.get(cur), n++) name = materialById.get(cur) ?? null;
  if (!name) return "unknown";
  const mpa = name.match(/(\d{2,3})\s*MPa/i);
  if (mpa) return `${mpa[1]} MPa${/precast/i.test(name) ? " precast" : ""}`;
  return /concrete/i.test(name) ? "concrete" : "other";
}

/** Every kept element: category, storey, grade, volume (m³) and world triangles (flat xyz triples, metres, Y up). */
const elements = [];
let solids = 0;
let flippedSolids = 0;
api.StreamAllMeshes(model, (mesh) => {
  const type = api.GetNameFromTypeCode(api.GetLineType(model, mesh.expressID)).toUpperCase();
  const category = CATEGORY[type];
  if (!category) return;
  const storey = storeyOf(mesh.expressID);
  if (!storey) return;
  const tris = [];
  let volume = 0;
  for (let g = 0; g < mesh.geometries.size(); g++) {
    const pg = mesh.geometries.get(g);
    const geom = api.GetGeometry(model, pg.geometryExpressID);
    const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
    const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
    const m = pg.flatTransformation;
    const part = [];
    for (let t = 0; t < idx.length; t++) {
      const i = idx[t] * 6;
      const x = v[i],
        y = v[i + 1],
        z = v[i + 2];
      part.push(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      );
    }
    geom.delete();
    if (part.length < 9) continue;
    // Signed volume (from the first vertex, for precision far from the origin): its sign is the winding.
    const [ox, oy, oz] = part;
    let six = 0;
    for (let i = 0; i < part.length; i += 9) {
      const ax = part[i] - ox,
        ay = part[i + 1] - oy,
        az = part[i + 2] - oz;
      const bx = part[i + 3] - ox,
        by = part[i + 4] - oy,
        bz = part[i + 5] - oz;
      const cx = part[i + 6] - ox,
        cy = part[i + 7] - oy,
        cz = part[i + 8] - oz;
      six += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }
    solids++;
    if (six < 0) {
      flippedSolids++;
      for (let i = 0; i < part.length; i += 9) {
        for (let k = 0; k < 3; k++) {
          const tmp = part[i + 3 + k];
          part[i + 3 + k] = part[i + 6 + k];
          part[i + 6 + k] = tmp;
        }
      }
    }
    volume += Math.abs(six) / 6;
    for (let i = 0; i < part.length; i++) tris.push(part[i]);
  }
  elements.push({ category, storey, tris, volume, grade: gradeOf(mesh.expressID) });
});
api.CloseModel(model);

/* ------------------------------------------------------------------ */
/* Site frame                                                         */
/* ------------------------------------------------------------------ */

/** Grid angle: length-weighted mode of horizontal wall / beam edge directions (mod 90°). */
function gridAngle() {
  const bins = new Float64Array(900);
  for (const el of elements) {
    if (el.category !== "wall" && el.category !== "beam") continue;
    const t = el.tris;
    for (let i = 0; i < t.length; i += 9) {
      for (const [a, b] of [
        [0, 3],
        [3, 6],
        [6, 0],
      ]) {
        if (Math.abs(t[i + a + 1] - t[i + b + 1]) > 0.01) continue;
        const dx = t[i + b] - t[i + a];
        const dz = t[i + b + 2] - t[i + a + 2];
        const len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const deg = (((Math.atan2(dz, dx) * 180) / Math.PI) % 90 + 90) % 90;
        bins[Math.min(899, Math.round(deg * 10))] += len;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 900; i++) if (bins[i] > bins[best]) best = i;
  // Weighted mean in a ±0.3° window around the peak.
  let sum = 0;
  let w = 0;
  for (let k = -3; k <= 3; k++) {
    const i = (best + k + 900) % 900;
    sum += (best + k) * bins[i];
    w += bins[i];
  }
  return sum / w / 10;
}

const ANGLE = gridAngle();
// Turn the grid onto the axes, then half a turn so the podium faces +Z.
const A = (-ANGLE * Math.PI) / 180;
const cosA = Math.cos(A);
const sinA = Math.sin(A);
/** Ground floor finish (the GF storey's elevation is the structural level, -0.1 m). */
const GF = storeys.find((s) => levelId(s.name) === "P0");
const FINISH_OFFSET = -GF.elevation;
// Elevations in the IFC are relative to a base that the geometry sits 643.0 m above
// (checked: every storey's slab tops sit at elevation + base).
const BASE_Y = detectBase();
let OX = 0;
let OZ = 0;

function detectBase() {
  // The tallest histogram peak of upward slab faces in each storey, minus its elevation.
  const votes = new Map();
  for (const el of elements) {
    if (el.category !== "slab") continue;
    const t = el.tris;
    for (let i = 0; i < t.length; i += 9) {
      const ux = t[i + 3] - t[i];
      const uy = t[i + 4] - t[i + 1];
      const uz = t[i + 5] - t[i + 2];
      const vx = t[i + 6] - t[i];
      const vy = t[i + 7] - t[i + 1];
      const vz = t[i + 8] - t[i + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (!len || Math.abs(ny) / len < 0.98) continue;
      const y = (t[i + 1] + t[i + 4] + t[i + 7]) / 3;
      const k = Math.round((y - el.storey.elevation) * 20) / 20;
      votes.set(k, (votes.get(k) ?? 0) + len / 2);
    }
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** World → site frame (before recentring). */
function toSite(x, y, z, out) {
  const rx = x * cosA - z * sinA;
  const rz = x * sinA + z * cosA;
  out[0] = -rx - OX;
  out[1] = y - BASE_Y + FINISH_OFFSET;
  out[2] = -rz - OZ;
  return out;
}

// Recentre on the ground floor plate (slabs at its finish level).
{
  const p = [0, 0, 0];
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const el of elements) {
    if (el.category !== "slab" || el.storey !== GF) continue;
    for (let i = 0; i < el.tris.length; i += 3) {
      toSite(el.tris[i], el.tris[i + 1], el.tris[i + 2], p);
      if (Math.abs(p[1]) > 0.7) continue;
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
  }
  OX = (x0 + x1) / 2;
  OZ = (z0 + z1) / 2;
}

/* ------------------------------------------------------------------ */
/* Levels                                                             */
/* ------------------------------------------------------------------ */

const levels = storeys
  .map((s) => ({ id: levelId(s.name), elevation: round(s.elevation + FINISH_OFFSET, 2), storey: s }))
  .filter((l) => l.id);
levels.forEach((l, i) => {
  const next = levels[i + 1];
  l.height = next ? round(next.elevation - l.elevation, 2) : 0;
});
// F24 is the tower roof (plant deck with screen walls); RF is the lift overrun on top of it.
const roofIndex = levels.findIndex((l) => l.id === "FL24");
const storeyLevels = levels.slice(0, roofIndex);
const roofTop = levels.find((l) => l.id === "roof");

function round(n, d = 2) {
  const k = 10 ** d;
  return Math.round(n * k) / k;
}

/** Which output group a y belongs to: storey k covers [elevation_k, elevation_k+1). */
function bandOf(y) {
  if (y >= levels[roofIndex].elevation - 0.02) return "roof";
  for (let k = storeyLevels.length - 1; k >= 0; k--) if (y >= storeyLevels[k].elevation - 0.02) return storeyLevels[k].id;
  return storeyLevels[0].id;
}
const groupOfStorey = (storey) => {
  const id = levelId(storey.name);
  if (!id) return storeyLevels[0].id; // the lift pit goes with B6
  if (id === "roof" || id === "FL24") return "roof";
  return id;
};
const elevationOf = (id) => (id === "roof" ? levels[roofIndex].elevation : storeyLevels.find((l) => l.id === id).elevation);

/* ------------------------------------------------------------------ */
/* Triangles per (group, category), tall elements cut at each level   */
/* ------------------------------------------------------------------ */

/** Clip a triangle (site frame) to y in [lo, hi]; returns a polygon. */
function clip(poly, lo, hi) {
  const cut = (pts, keep, at) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ka = keep(a[1]);
      const kb = keep(b[1]);
      if (ka) out.push(a);
      if (ka !== kb) {
        const t = (at - a[1]) / (b[1] - a[1]);
        out.push([a[0] + (b[0] - a[0]) * t, at, a[2] + (b[2] - a[2]) * t]);
      }
    }
    return out;
  };
  let p = cut(poly, (y) => y >= lo, lo);
  if (p.length) p = cut(p, (y) => y <= hi, hi);
  return p;
}

// Refine: the tower centred on x = 0 (the camera orbits it), the ground floor plate centred on z = 0.
{
  const first = plates();
  const tower = first.get("FL10");
  const ground = first.get("P0");
  OX += (tower[0] + tower[1]) / 2;
  OZ += (ground[2] + ground[3]) / 2;
}

// The site frame, for the MEP models (tools/ifc/mep.mjs): they share the structure's coordinates.
writeFileSync(
  path.join(ROOT, "tools/ifc/frame.json"),
  JSON.stringify({ angle: ANGLE, baseY: BASE_Y, finishOffset: FINISH_OFFSET, ox: OX, oz: OZ }, null, 2) + "\n",
);

const buckets = new Map(); // `${group}|${category}` -> number[]
const push = (group, category, pts) => {
  const key = `${group}|${category}`;
  if (!buckets.has(key)) buckets.set(key, []);
  const arr = buckets.get(key);
  const y0 = elevationOf(group);
  for (let i = 1; i + 1 < pts.length; i++) {
    for (const p of [pts[0], pts[i], pts[i + 1]]) arr.push(p[0], p[1] - y0, p[2]);
  }
};

/** Quantities per output group: element counts (by home level), concrete volume by category and grade, slab top area. */
const quantities = new Map();
function quantity(group) {
  if (!quantities.has(group)) {
    quantities.set(group, {
      count: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
      hosted: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
      volume: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
      grades: {},
      slabArea: 0,
    });
  }
  return quantities.get(group);
}
function addVolume(group, el, v) {
  const q = quantity(group);
  q.volume[el.category] += v;
  q.grades[el.grade] = (q.grades[el.grade] ?? 0) + v;
}

const cuts = levels.slice(0, roofIndex + 1).map((l) => l.elevation);
for (const el of elements) {
  const pts = [];
  const tmp = [0, 0, 0];
  let ylo = Infinity,
    yhi = -Infinity;
  for (let i = 0; i < el.tris.length; i += 3) {
    toSite(el.tris[i], el.tris[i + 1], el.tris[i + 2], tmp);
    pts.push([tmp[0], tmp[1], tmp[2]]);
    ylo = Math.min(ylo, tmp[1]);
    yhi = Math.max(yhi, tmp[1]);
  }
  const home = groupOfStorey(el.storey);
  quantity(home).hosted[el.category] += 1;
  if (el.category === "slab") {
    // Top surface, projected: upward faces (the winding is outward now).
    for (let i = 0; i < pts.length; i += 3) {
      const [a, b, c] = [pts[i], pts[i + 1], pts[i + 2]];
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      if (ny > 0) quantity(home).slabArea += ny / 2;
    }
  }
  // Walls and columns running through several levels are cut at every level they cross,
  // so each storey lifts away with its own piece. Slabs, beams and stairs stay whole.
  const vertical = el.category === "wall" || el.category === "column";
  const crosses = cuts.filter((c) => c > ylo + 0.3 && c < yhi - 0.3);
  if (!vertical || crosses.length === 0) {
    quantity(home).count[el.category] += 1;
    addVolume(home, el, el.volume);
    for (let i = 0; i < pts.length; i += 3) push(home, el.category, [pts[i], pts[i + 1], pts[i + 2]]);
    continue;
  }
  const edges = [ylo - 1, ...crosses, yhi + 1];
  for (let k = 0; k + 1 < edges.length; k++) {
    const lo = edges[k];
    const hi = edges[k + 1];
    const group = k === 0 ? bandOf(crosses[0] - 0.1) : bandOf(lo + 0.01);
    // A prismatic piece: its share of the volume is its share of the height; it counts on each level it stands on.
    const share = Math.min(hi, yhi) - Math.max(lo, ylo);
    addVolume(group, el, (el.volume * share) / (yhi - ylo));
    if (share > 0.3) quantity(group).count[el.category] += 1;
    for (let i = 0; i < pts.length; i += 3) {
      const poly = clip([pts[i], pts[i + 1], pts[i + 2]], lo, hi);
      if (poly.length >= 3) push(group, el.category, poly);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Plates and cores (for the generated data file)                     */
/* ------------------------------------------------------------------ */

/** Floor plate of each level: extent of the slabs at its finish level (pieces over 30 m²). */
function plates() {
  const out = new Map();
  for (const el of elements) {
    if (el.category !== "slab") continue;
    const group = groupOfStorey(el.storey);
    const y0 = elevationOf(group);
    const b = [Infinity, -Infinity, Infinity, -Infinity];
    let top = -Infinity;
    const p = [0, 0, 0];
    for (let i = 0; i < el.tris.length; i += 3) {
      toSite(el.tris[i], el.tris[i + 1], el.tris[i + 2], p);
      top = Math.max(top, p[1]);
      b[0] = Math.min(b[0], p[0]);
      b[1] = Math.max(b[1], p[0]);
      b[2] = Math.min(b[2], p[2]);
      b[3] = Math.max(b[3], p[2]);
    }
    if (Math.abs(top - y0) > 0.7 || (b[1] - b[0]) * (b[3] - b[2]) < 30) continue;
    const cur = out.get(group) ?? [Infinity, -Infinity, Infinity, -Infinity];
    out.set(group, [Math.min(cur[0], b[0]), Math.max(cur[1], b[1]), Math.min(cur[2], b[2]), Math.max(cur[3], b[3])]);
  }
  return out;
}

/** Tower cores: walls running the tower's full height, merged where they touch (within 1.2 m). */
function cores() {
  const fl10 = elevationOf("FL10");
  const rects = [];
  const p = [0, 0, 0];
  for (const el of elements) {
    if (el.category !== "wall") continue;
    const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < el.tris.length; i += 3) {
      toSite(el.tris[i], el.tris[i + 1], el.tris[i + 2], p);
      b[0] = Math.min(b[0], p[0]);
      b[1] = Math.max(b[1], p[0]);
      b[2] = Math.min(b[2], p[2]);
      b[3] = Math.max(b[3], p[2]);
      b[4] = Math.min(b[4], p[1]);
      b[5] = Math.max(b[5], p[1]);
    }
    if (b[4] < fl10 && b[5] > fl10 + 20) rects.push(b.slice(0, 4));
  }
  const GAP = 1.2;
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < rects.length && !merged; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        if (a[0] - GAP <= b[1] && b[0] - GAP <= a[1] && a[2] - GAP <= b[3] && b[2] - GAP <= a[3]) {
          rects[i] = [Math.min(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])];
          rects.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return rects.filter((r) => (r[1] - r[0]) * (r[3] - r[2]) > 6);
}

/* ------------------------------------------------------------------ */
/* Write the GLB                                                      */
/* ------------------------------------------------------------------ */

const doc = new Document();
doc.createBuffer();
const scene = doc.createScene("structure");
const materials = Object.fromEntries(
  CATEGORIES.map((c) => [c, doc.createMaterial(c).setBaseColorFactor([...COLOURS[c], 1]).setRoughnessFactor(0.85)]),
);
const groupIds = [...storeyLevels.map((l) => l.id), "roof"];
let triangles = 0;
for (const id of groupIds) {
  const node = doc.createNode(id).setTranslation([0, elevationOf(id), 0]);
  scene.addChild(node);
  for (const c of CATEGORIES) {
    const arr = buckets.get(`${id}|${c}`);
    if (!arr || arr.length < 9) continue;
    const pos = new Float32Array(arr);
    const nor = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 9) {
      const ux = pos[i + 3] - pos[i],
        uy = pos[i + 4] - pos[i + 1],
        uz = pos[i + 5] - pos[i + 2];
      const vx = pos[i + 6] - pos[i],
        vy = pos[i + 7] - pos[i + 1],
        vz = pos[i + 8] - pos[i + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      for (let k = 0; k < 3; k++) nor.set([nx, ny, nz], i + k * 3);
    }
    triangles += pos.length / 9;
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(pos))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(nor))
      .setMaterial(materials[c]);
    const mesh = doc.createMesh(`${id}-${c}`).addPrimitive(prim);
    node.addChild(doc.createNode(c).setMesh(mesh));
  }
}
doc.getRoot().getAsset().generator = "morph tools/ifc/hospital.mjs";

await MeshoptEncoder.ready;
await doc.transform(weld(), quantize(), meshopt({ encoder: MeshoptEncoder, level: "high" }));
mkdirSync(path.dirname(OUT_GLB), { recursive: true });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
});
await io.write(OUT_GLB, doc);

/* ------------------------------------------------------------------ */
/* Write the data file                                                */
/* ------------------------------------------------------------------ */

/** Levels the page shows in detail: their structure goes into the data file element by element. */
const DETAILED = ["P6", "FL10"];

/** An element's extent in the site frame: [x0, x1, z0, z1, y0, y1]. */
function extent(el) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  const p = [0, 0, 0];
  for (let i = 0; i < el.tris.length; i += 3) {
    toSite(el.tris[i], el.tris[i + 1], el.tris[i + 2], p);
    b[0] = Math.min(b[0], p[0]);
    b[1] = Math.max(b[1], p[0]);
    b[2] = Math.min(b[2], p[2]);
    b[3] = Math.max(b[3], p[2]);
    b[4] = Math.min(b[4], p[1]);
    b[5] = Math.max(b[5], p[1]);
  }
  return b;
}

/**
 * One detailed storey's structure, heights relative to its floor finish: the columns and walls
 * standing in it, the beams under the slab above (with their undersides), and that slab's soffit.
 */
function floorDetail(id) {
  const i = storeyLevels.findIndex((l) => l.id === id);
  const lo = storeyLevels[i].elevation;
  const hi = storeyLevels[i + 1]?.elevation ?? levels[roofIndex].elevation;
  const columns = [];
  const walls = [];
  const beams = [];
  let soffit = hi - lo;
  for (const el of elements) {
    const b = extent(el);
    if (el.category === "column" || el.category === "wall") {
      if (b[4] > hi - 0.5 || b[5] < lo + 0.5) continue;
      (el.category === "column" ? columns : walls).push(rect(b));
    } else if (el.category === "beam") {
      if (b[5] < hi - 0.6 || b[5] > hi + 0.1) continue;
      beams.push({ ...rect(b), bottom: r1(b[4] - lo) });
    } else if (el.category === "slab") {
      const area = (b[1] - b[0]) * (b[3] - b[2]);
      if (area > 200 && Math.abs(b[5] - hi) < 0.15) soffit = Math.min(soffit, b[4] - lo);
    }
  }
  return { soffit: r1(soffit), columns, walls, beams };
}

const plateOf = plates();
const r1 = (n) => round(n, 2);
const rect = (b) => ({ x0: r1(b[0]), x1: r1(b[1]), z0: r1(b[2]), z1: r1(b[3]) });
const towerCores = cores();
const roofPlate = plateOf.get("roof");
const floors = Object.fromEntries(DETAILED.map((id) => [id, floorDetail(id)]));
const tenth = (v) => Math.round(v * 10) / 10;
const quantitiesOut = Object.fromEntries(
  groupIds
    .filter((id) => quantities.has(id))
    .map((id) => {
      const q = quantities.get(id);
      const grades = Object.fromEntries(
        Object.entries(q.grades)
          .filter(([, v]) => v >= 0.05)
          .sort((a, b) => b[1] - a[1])
          .map(([g, v]) => [g, tenth(v)]),
      );
      return [
        id,
        {
          count: q.count,
          hosted: q.hosted,
          volume: Object.fromEntries(Object.entries(q.volume).map(([c, v]) => [c, tenth(v)])),
          grades,
          slabArea: Math.round(q.slabArea),
        },
      ];
    }),
);
const ts = `/**
 * GENERATED by tools/ifc/hospital.mjs from the structural IFC (Revit export). Do not edit:
 * re-run the script instead. Metres, Y up, ground floor finish at y = 0, site frame
 * (grid turned ${round(ANGLE, 2)}° onto the axes, podium facing +Z, ground floor plate centred).
 */

export interface ModelRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface ModelLevel {
  id: string;
  /** Floor finish level, m. */
  elevation: number;
  /** Floor to floor, m. */
  height: number;
  /** Extent of the floor plate (slab edges). */
  plate: ModelRect;
}

/** Storeys, bottom (B6) to top. The tower roof (F24 in the model) is MODEL_ROOF. */
export const MODEL_LEVELS: readonly ModelLevel[] = ${JSON.stringify(
  storeyLevels.map((l) => ({ id: l.id, elevation: l.elevation, height: l.height, plate: rect(plateOf.get(l.id)) })),
  null,
  2,
)};

/** Tower roof: plant deck inside screen walls, and the lift overrun on top. */
export const MODEL_ROOF = ${JSON.stringify(
  {
    elevation: levels[roofIndex].elevation,
    screenHeight: round(Math.max(...(buckets.get("roof|wall") ?? [0]).filter((_, i) => i % 3 === 1)), 2),
    overrun: roofTop ? round(roofTop.elevation - levels[roofIndex].elevation, 2) : 0,
    plate: rect(roofPlate),
  },
  null,
  2,
)};

/** Cores running the full height of the tower (stairs, lifts, risers). */
export const MODEL_CORES: readonly ModelRect[] = ${JSON.stringify(towerCores.map(rect), null, 2)};

export interface ModelBeam extends ModelRect {
  /** Underside, m above the floor finish. */
  bottom: number;
}

export interface ModelFloor {
  /** Underside of the slab above, m above the floor finish. */
  soffit: number;
  columns: readonly ModelRect[];
  walls: readonly ModelRect[];
  /** Beams under the slab above. */
  beams: readonly ModelBeam[];
}

/** Structure of the levels shown in detail, element by element (heights from their floor finish). */
export const MODEL_FLOORS: Readonly<Record<string, ModelFloor>> = ${JSON.stringify(floors)};

export type ModelCategory = "slab" | "wall" | "column" | "beam" | "stair";

export interface ModelQuantity {
  /** Elements on the level (a wall or column through several levels counts on each). */
  count: Readonly<Record<ModelCategory, number>>;
  /** Elements hosted on the level (each element once, on the level it starts from). */
  hosted: Readonly<Record<ModelCategory, number>>;
  /** Concrete volume, m³ (walls and columns through several levels shared by height). */
  volume: Readonly<Record<ModelCategory, number>>;
  /** Concrete volume by grade, m³ ("40 MPa", "30 MPa precast", "concrete" when no grade is set). */
  grades: Readonly<Record<string, number>>;
  /** Slab top surface, m². */
  slabArea: number;
}

/** Quantities per level id (and "roof"), measured from the model's solids. */
export const MODEL_QUANTITIES: Readonly<Record<string, ModelQuantity>> = ${JSON.stringify(quantitiesOut, null, 1)};
`;
writeFileSync(OUT_TS, ts);

const size = readFileSync(OUT_GLB).length;
const total = { volume: 0, area: 0, columns: 0 };
for (const q of Object.values(quantitiesOut)) {
  total.volume += Object.values(q.volume).reduce((a, b) => a + b, 0);
  total.area += q.slabArea;
  total.columns += q.hosted.column;
}
console.log(`winding: ${flippedSolids} of ${solids} solids turned outward`);
console.log(`quantities: ${round(total.volume)} m³ concrete, ${round(total.area)} m² slab, ${total.columns} columns`);
console.log(`grid angle ${round(ANGLE, 3)}°, base ${BASE_Y} m, origin offset ${round(OX)} / ${round(OZ)}`);
console.log(`${groupIds.length} groups, ${triangles} triangles → ${path.relative(ROOT, OUT_GLB)} (${(size / 1024).toFixed(0)} KB)`);
console.log(`cores: ${towerCores.length}; data → ${path.relative(ROOT, OUT_TS)}`);
for (const [id, f] of Object.entries(floors)) {
  const bottoms = f.beams.map((b) => b.bottom).sort((a, b) => a - b);
  console.log(`${id}: soffit ${f.soffit}, ${f.columns.length} columns, ${f.walls.length} walls, ${f.beams.length} beams (undersides ${bottoms[0]} to ${bottoms[bottoms.length - 1]}, median ${bottoms[bottoms.length >> 1]})`);
}
