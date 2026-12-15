/**
 * Geometry helpers shared by the IFC converters (arch.mjs): welding, error-bounded
 * simplification, crease normals, clipping to a height band, the site frame.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/* ------------------------------------------------------------------ */
/* Site frame (tools/ifc/frame.json, written by hospital.mjs)         */
/* ------------------------------------------------------------------ */

export const frame = JSON.parse(readFileSync(path.join(ROOT, "tools/ifc/frame.json"), "utf8"));
const A = (-frame.angle * Math.PI) / 180;
const cosA = Math.cos(A);
const sinA = Math.sin(A);

/** A point of the IFC (after its placement matrix m, column-major) in the site frame. */
export function toSite(m, x, y, z, out, o) {
  const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const rx = wx * cosA - wz * sinA;
  const rz = wx * sinA + wz * cosA;
  out[o] = -rx - frame.ox;
  out[o + 1] = wy - frame.baseY + frame.finishOffset;
  out[o + 2] = -rz - frame.oz;
}

/**
 * A direction (normal) through the placement matrix's 3×3 and the frame's turn. The matrices
 * here are rotations (with a mirror at most) and a uniform scale, so the 3×3 itself carries normals.
 */
export function dirToSite(m, x, y, z, out, o) {
  const wx = m[0] * x + m[4] * y + m[8] * z;
  const wy = m[1] * x + m[5] * y + m[9] * z;
  const wz = m[2] * x + m[6] * y + m[10] * z;
  const rx = wx * cosA - wz * sinA;
  const rz = wx * sinA + wz * cosA;
  const l = Math.hypot(rx, wy, rz) || 1;
  out[o] = -rx / l;
  out[o + 1] = wy / l;
  out[o + 2] = -rz / l;
}

/** The frame's turn has determinant +1 and x, z both flip (a half turn): only the matrix decides mirroring. */
export function mirrored(m) {
  const det =
    m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
  return det < 0;
}

/** Uniform scale of a placement matrix (length of its first column). */
export const scaleOf = (m) => Math.hypot(m[0], m[1], m[2]) || 1;

/* ------------------------------------------------------------------ */
/* Levels (lib/hospitalModel.ts)                                      */
/* ------------------------------------------------------------------ */

const modelTs = readFileSync(path.join(ROOT, "lib/hospitalModel.ts"), "utf8");
export const MODEL_LEVELS = JSON.parse(modelTs.match(/MODEL_LEVELS[^=]*= (\[[\s\S]*?\n\]);/)[1]);
export const MODEL_ROOF = JSON.parse(modelTs.match(/MODEL_ROOF = (\{[\s\S]*?\n\});/)[1]);
/** Level ids bottom to top, then the roof. */
export const LEVEL_IDS = [...MODEL_LEVELS.map((l) => l.id), "roof"];
/** Floor finish of each level, then the roof deck. */
export const LEVEL_Y = [...MODEL_LEVELS.map((l) => l.elevation), MODEL_ROOF.elevation];

/** The level a height belongs to (its floor finish at or below y). */
export function levelOf(y) {
  for (let i = LEVEL_Y.length - 1; i > 0; i--) if (y >= LEVEL_Y[i]) return i;
  return 0;
}

/* ------------------------------------------------------------------ */
/* Meshes                                                             */
/* ------------------------------------------------------------------ */

const WELD = 0.0005;

/** Merge coincident vertices (0.5 mm in local units × unit) and drop degenerate triangles. */
export function weld(pos, idx, unit = 1) {
  const step = WELD / unit;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i] < x0) x0 = pos[i];
    if (pos[i + 1] < y0) y0 = pos[i + 1];
    if (pos[i + 2] < z0) z0 = pos[i + 2];
  }
  const map = new Map();
  const remap = new Uint32Array(pos.length / 3);
  const out = [];
  for (let v = 0; v < pos.length / 3; v++) {
    const qx = Math.round((pos[v * 3] - x0) / step);
    const qy = Math.round((pos[v * 3 + 1] - y0) / step);
    const qz = Math.round((pos[v * 3 + 2] - z0) / step);
    const key = `${qx},${qy},${qz}`;
    let r = map.get(key);
    if (r === undefined) {
      r = out.length / 3;
      map.set(key, r);
      out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    }
    remap[v] = r;
  }
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = remap[idx[t]],
      b = remap[idx[t + 1]],
      c = remap[idx[t + 2]];
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { pos: new Float32Array(out), idx: new Uint32Array(tris) };
}

export function bboxOf(pos) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i] < b[0]) b[0] = pos[i];
    if (pos[i] > b[1]) b[1] = pos[i];
    if (pos[i + 1] < b[2]) b[2] = pos[i + 1];
    if (pos[i + 1] > b[3]) b[3] = pos[i + 1];
    if (pos[i + 2] < b[4]) b[4] = pos[i + 2];
    if (pos[i + 2] > b[5]) b[5] = pos[i + 2];
  }
  return b;
}

export const diagOf = (b) => Math.hypot(b[1] - b[0], b[3] - b[2], b[5] - b[4]);

/** Keep only the vertices the triangles use. */
function compact(pos, idx) {
  const remap = new Int32Array(pos.length / 3).fill(-1);
  const out = [];
  const tris = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let r = remap[idx[i]];
    if (r < 0) {
      r = remap[idx[i]] = out.length / 3;
      out.push(pos[idx[i] * 3], pos[idx[i] * 3 + 1], pos[idx[i] * 3 + 2]);
    }
    tris[i] = r;
  }
  return { pos: new Float32Array(out), idx: tris };
}

/**
 * Error-bounded simplification: `tol` is an absolute error in the mesh's own units. When the
 * result still has more than `cap` triangles, a second pass trades error (up to 4× tol) for count.
 * `prune` drops pieces smaller than the error (screws, handles); `lockBorder` keeps open rims.
 */
export function simplify(mesh, { tol, cap = Infinity, prune = false, lockBorder = false }) {
  const flags = ["ErrorAbsolute"];
  if (prune) flags.push("Prune");
  if (lockBorder) flags.push("LockBorder");
  let [idx] = MeshoptSimplifier.simplify(mesh.idx, mesh.pos, 3, 0, tol, flags);
  if (idx.length / 3 > cap) {
    [idx] = MeshoptSimplifier.simplify(idx, mesh.pos, 3, Math.floor(cap) * 3, tol * 4, flags);
  }
  if (idx.length === 0) return null;
  return compact(mesh.pos, idx);
}

const sub = (p, a, b) => [p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]];
const len3 = (v) => Math.hypot(v[0], v[1], v[2]);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (v) => {
  const l = len3(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Normals smooth across a curved surface and broken at hard edges (crease 40°). Returns
 * de-indexed-by-normal vertices: pos, nor (Float32Array) and idx.
 */
export function creaseNormals({ pos, idx }) {
  const nf = idx.length / 3;
  const fn = new Float32Array(nf * 3);
  for (let f = 0; f < nf; f++) {
    const [a, b, c] = [idx[f * 3], idx[f * 3 + 1], idx[f * 3 + 2]];
    const u = sub(pos, b, a);
    const v = sub(pos, c, a);
    fn[f * 3] = u[1] * v[2] - u[2] * v[1];
    fn[f * 3 + 1] = u[2] * v[0] - u[0] * v[2];
    fn[f * 3 + 2] = u[0] * v[1] - u[1] * v[0];
  }
  const unit = (f) => norm3([fn[f * 3], fn[f * 3 + 1], fn[f * 3 + 2]]);
  const nv = pos.length / 3;
  const faces = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) faces[idx[f * 3 + k]].push(f);
  const COS = Math.cos((40 * Math.PI) / 180);
  const outPos = [];
  const outNor = [];
  const outIdx = new Uint32Array(idx.length);
  const variants = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) {
    const nf0 = unit(f);
    for (let k = 0; k < 3; k++) {
      const v = idx[f * 3 + k];
      const sum = [0, 0, 0];
      for (const g of faces[v]) {
        if (dot3(unit(g), nf0) < COS) continue;
        sum[0] += fn[g * 3];
        sum[1] += fn[g * 3 + 1];
        sum[2] += fn[g * 3 + 2];
      }
      const n = len3(sum) > 0 ? norm3(sum) : nf0;
      let hit = variants[v].find((x) => dot3(x.n, n) > 0.999);
      if (!hit) {
        hit = { n, i: outPos.length / 3 };
        variants[v].push(hit);
        outPos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        outNor.push(n[0], n[1], n[2]);
      }
      outIdx[f * 3 + k] = hit.i;
    }
  }
  return { pos: new Float32Array(outPos), nor: new Float32Array(outNor), idx: outIdx };
}

/**
 * Clip a triangle soup (positions + normals, three vertices per triangle, unindexed) to the
 * height band lo ≤ y ≤ hi. Returns new unindexed arrays.
 */
export function clipBand(pos, nor, lo, hi) {
  const P = [];
  const N = [];
  const lerpV = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clipPoly = (poly, keep, y0) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ia = keep(a.p[1]);
      const ib = keep(b.p[1]);
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (y0 - a.p[1]) / (b.p[1] - a.p[1]);
        out.push({ p: lerpV(a.p, b.p, t), n: norm3(lerpV(a.n, b.n, t)) });
      }
    }
    return out;
  };
  for (let t = 0; t < pos.length; t += 9) {
    let ymin = Infinity,
      ymax = -Infinity;
    for (let k = 0; k < 3; k++) {
      ymin = Math.min(ymin, pos[t + k * 3 + 1]);
      ymax = Math.max(ymax, pos[t + k * 3 + 1]);
    }
    if (ymax <= lo || ymin >= hi) continue;
    const tri = [0, 1, 2].map((k) => ({
      p: [pos[t + k * 3], pos[t + k * 3 + 1], pos[t + k * 3 + 2]],
      n: [nor[t + k * 3], nor[t + k * 3 + 1], nor[t + k * 3 + 2]],
    }));
    let poly = tri;
    if (ymin < lo) poly = clipPoly(poly, (y) => y >= lo, lo);
    if (poly.length >= 3 && ymax > hi) poly = clipPoly(poly, (y) => y <= hi, hi);
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const v of [poly[0], poly[i], poly[i + 1]]) {
        P.push(v.p[0], v.p[1], v.p[2]);
        N.push(v.n[0], v.n[1], v.n[2]);
      }
    }
  }
  return { pos: P, nor: N };
}

/* ------------------------------------------------------------------ */
/* IFC strings                                                        */
/* ------------------------------------------------------------------ */

/** Decode IFC STEP string escapes (\X\HH, \X2\HHHH\X0\, \S\c) and line breaks to plain text. */
export function ifcText(s) {
  if (!s) return "";
  return s
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, hex) => String.fromCharCode(...hex.match(/.{4}/g).map((h) => parseInt(h, 16))))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128))
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** sRGB (0..1) to linear, for glTF vertex colours. */
export const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
