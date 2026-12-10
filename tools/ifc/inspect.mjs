#!/usr/bin/env node
/**
 * Summarise the structural IFC: per storey, the element counts, triangle counts and
 * world bounding boxes (metres, Y up as web-ifc streams them). Read-only; prints JSON
 * to tools/ifc/out/inspect.json and a table to stdout.
 *
 *   node tools/ifc/inspect.mjs [path/to/model.ifc]
 */
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as WebIFC from "web-ifc";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "tools/ifc/out");
mkdirSync(OUT, { recursive: true });

const file = process.argv[2] ?? path.join(ROOT, readdirSync(ROOT).find((f) => f.toLowerCase().endsWith(".ifc")) ?? "");
const api = new WebIFC.IfcAPI();
await api.Init();
const model = api.OpenModel(new Uint8Array(readFileSync(file)), { COORDINATE_TO_ORIGIN: false });

/* element -> storey, through containment and aggregation (stair flights sit in stairs) */
const storeyOf = new Map();
const storeyName = new Map();
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCBUILDINGSTOREY)) {
  const s = api.GetLine(model, id);
  storeyName.set(id, { name: s.Name?.value ?? `#${id}`, elevation: (s.Elevation?.value ?? 0) / 1000 });
}
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
  const rel = api.GetLine(model, id);
  for (const e of rel.RelatedElements) storeyOf.set(e.value, rel.RelatingStructure.value);
}
const parentOf = new Map();
for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELAGGREGATES)) {
  const rel = api.GetLine(model, id);
  for (const e of rel.RelatedObjects) parentOf.set(e.value, rel.RelatingObject.value);
}
const resolveStorey = (id) => {
  for (let cur = id, n = 0; cur && n < 8; cur = parentOf.get(cur), n++) {
    if (storeyOf.has(cur)) return storeyOf.get(cur);
  }
  return null;
};

const box = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const grow = (b, x, y, z) => {
  if (x < b.min[0]) b.min[0] = x;
  if (y < b.min[1]) b.min[1] = y;
  if (z < b.min[2]) b.min[2] = z;
  if (x > b.max[0]) b.max[0] = x;
  if (y > b.max[1]) b.max[1] = y;
  if (z > b.max[2]) b.max[2] = z;
};

const stats = new Map(); // storeyId -> { types: {type: {n, tris, box}}, box }
const all = box();
let totalTris = 0;
const colours = new Map();

api.StreamAllMeshes(model, (mesh) => {
  const type = api.GetNameFromTypeCode(api.GetLineType(model, mesh.expressID));
  const st = resolveStorey(mesh.expressID);
  const key = st ?? "none";
  if (!stats.has(key)) stats.set(key, { types: {}, box: box() });
  const entry = stats.get(key);
  const t = (entry.types[type] ??= { n: 0, tris: 0, box: box() });
  t.n++;
  const geoms = mesh.geometries;
  for (let g = 0; g < geoms.size(); g++) {
    const pg = geoms.get(g);
    const c = pg.color;
    const ck = `${type} ${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)},${c.w.toFixed(2)}`;
    colours.set(ck, (colours.get(ck) ?? 0) + 1);
    const geom = api.GetGeometry(model, pg.geometryExpressID);
    const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
    const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
    const m = pg.flatTransformation;
    for (let i = 0; i < v.length; i += 6) {
      const x = v[i],
        y = v[i + 1],
        z = v[i + 2];
      const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
      grow(t.box, wx, wy, wz);
      grow(entry.box, wx, wy, wz);
      grow(all, wx, wy, wz);
    }
    t.tris += idx.length / 3;
    totalTris += idx.length / 3;
    geom.delete();
  }
});

const r = (n) => Math.round(n * 100) / 100;
const fmt = (b) => `x ${r(b.min[0])}..${r(b.max[0])}  y ${r(b.min[1])}..${r(b.max[1])}  z ${r(b.min[2])}..${r(b.max[2])}`;
const ordered = [...stats.entries()].sort(
  (a, b) => (storeyName.get(a[0])?.elevation ?? 1e9) - (storeyName.get(b[0])?.elevation ?? 1e9),
);
console.log(`model ${fmt(all)}  triangles ${totalTris}`);
for (const [id, s] of ordered) {
  const info = storeyName.get(id);
  const tris = Object.values(s.types).reduce((n, t) => n + t.tris, 0);
  console.log(`${(info?.name ?? "none").padEnd(20)} el ${String(info?.elevation ?? "").padEnd(8)} tris ${String(tris).padEnd(7)} ${fmt(s.box)}`);
  for (const [type, t] of Object.entries(s.types)) {
    console.log(`    ${type.padEnd(22)} ${String(t.n).padEnd(5)} tris ${String(t.tris).padEnd(7)} ${fmt(t.box)}`);
  }
}
console.log("\ncolours:");
for (const [k, n] of [...colours.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${n}\t${k}`);

writeFileSync(
  path.join(OUT, "inspect.json"),
  JSON.stringify(
    {
      box: all,
      triangles: totalTris,
      storeys: ordered.map(([id, s]) => ({ ...(storeyName.get(id) ?? { name: "none" }), box: s.box, types: s.types })),
    },
    null,
    1,
  ),
);
api.CloseModel(model);
