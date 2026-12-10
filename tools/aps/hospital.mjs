#!/usr/bin/env node
/**
 * Hospital model pipeline: the company's Navisworks model (.nwd) → Autodesk
 * Platform Services (APS) Model Derivative → SVF → glTF for /hospital.
 *
 *   node tools/aps/hospital.mjs upload     upload the .nwd to a transient bucket and start translation
 *   node tools/aps/hospital.mjs status     translation progress
 *   node tools/aps/hospital.mjs download   copy the SVF derivative to tools/aps/out/svf (local, re-usable)
 *   node tools/aps/hospital.mjs inspect    summarise levels / categories / source files in the model
 *   node tools/aps/hospital.mjs convert    local SVF → glTF (tools/aps/out/gltf)
 *   node tools/aps/hospital.mjs cleanup    delete the derivatives and the bucket at Autodesk
 *
 * Credentials: APS_CLIENT_ID and APS_CLIENT_SECRET in .env.local (never committed).
 * Free tier: 20 complex translation jobs a month. A transient bucket deletes its
 * files after 24 h by itself; `cleanup` removes everything at once.
 * Progress is kept in tools/aps/out/state.json so each step can be re-run.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, statSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "tools/aps/out");
const STATE_FILE = path.join(OUT, "state.json");
const MODEL = path.join(ROOT, "S24094-0100D-DAR-HP-ZZ-M3-CM-0001.nwd");
/** Object name at Autodesk (neutral, the project code stays local). */
const OBJECT_KEY = "hospital-model.nwd";
const API = "https://developer.api.autodesk.com";
const SCOPES = "data:read data:write data:create bucket:create bucket:read bucket:delete viewables:read";
/** Upload chunk, bytes (S3 parts: 5 MB to 5 GB; at most 25 per signing request). */
const CHUNK = 64 * 1024 * 1024;

mkdirSync(OUT, { recursive: true });

/* ------------------------------------------------------------------ */

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  if (existsSync(file)) process.loadEnvFile(file);
  const { APS_CLIENT_ID: id, APS_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) {
    console.error("Missing APS_CLIENT_ID / APS_CLIENT_SECRET. Put them in .env.local (see tools/aps/README.md).");
    process.exit(1);
  }
  return { id, secret };
}

const readState = () => (existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {});
const writeState = (patch) => writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), ...patch }, null, 2));

let cachedToken = null;
async function token() {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const { id, secret } = loadEnv();
  const res = await fetch(`${API}/authentication/v2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPES }),
  });
  if (!res.ok) throw new Error(`Authentication failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  cachedToken = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return cachedToken.value;
}

async function api(method, url, body, extraHeaders = {}) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${await token()}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  return { ok: res.ok, status: res.status, json };
}

/** Bucket names are global at Autodesk: derived from the app, not from anyone's name. */
function bucketKey() {
  const { id } = loadEnv();
  return `morph-hospital-${createHash("sha1").update(id).digest("hex").slice(0, 12)}`;
}

/** svf-utils is CommonJS: take its exports whichever way Node hands them over. */
async function svfUtils() {
  const lib = await import("svf-utils");
  return lib.default ?? lib;
}

const urnOf = (objectId) => Buffer.from(objectId).toString("base64url");
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

/* ------------------------------------------------------------------ */
/* Steps                                                              */
/* ------------------------------------------------------------------ */

async function upload() {
  if (!existsSync(MODEL)) throw new Error(`Model not found: ${MODEL}`);
  const bucket = bucketKey();
  const created = await api("POST", "/oss/v2/buckets", { bucketKey: bucket, policyKey: "transient" }, { "x-ads-region": "US" });
  if (!created.ok && created.status !== 409) throw new Error(`Bucket: ${created.status} ${JSON.stringify(created.json)}`);
  console.log(`Bucket ${bucket} ${created.status === 409 ? "(exists)" : "(created, transient: files go after 24 h)"}`);

  const size = statSync(MODEL).size;
  const parts = Math.ceil(size / CHUNK);
  console.log(`Uploading ${mb(size)} in ${parts} parts ...`);
  const base = `/oss/v2/buckets/${bucket}/objects/${encodeURIComponent(OBJECT_KEY)}/signeds3upload`;
  const fd = openSync(MODEL, "r");
  let uploadKey;
  try {
    for (let first = 1; first <= parts; first += 25) {
      const count = Math.min(25, parts - first + 1);
      const q = new URLSearchParams({ parts: String(count), firstPart: String(first), minutesExpiration: "60" });
      if (uploadKey) q.set("uploadKey", uploadKey);
      const signed = await api("GET", `${base}?${q}`);
      if (!signed.ok) throw new Error(`Signing: ${signed.status} ${JSON.stringify(signed.json)}`);
      uploadKey = signed.json.uploadKey;
      for (let i = 0; i < count; i++) {
        const part = first + i;
        const start = (part - 1) * CHUNK;
        const length = Math.min(CHUNK, size - start);
        const buffer = Buffer.alloc(length);
        readSync(fd, buffer, 0, length, start);
        for (let attempt = 1; ; attempt++) {
          const res = await fetch(signed.json.urls[i], { method: "PUT", body: buffer });
          if (res.ok) break;
          if (attempt >= 3) throw new Error(`Part ${part}: ${res.status} ${await res.text()}`);
          console.log(`  part ${part} failed (${res.status}), retrying`);
        }
        console.log(`  part ${part}/${parts} (${mb(start + length)} of ${mb(size)})`);
      }
    }
  } finally {
    closeSync(fd);
  }
  const done = await api("POST", base, { uploadKey });
  if (!done.ok) throw new Error(`Completing upload: ${done.status} ${JSON.stringify(done.json)}`);
  const objectId = done.json.objectId;
  const urn = urnOf(objectId);
  writeState({ bucket, objectId, urn, uploadedAt: new Date().toISOString() });
  console.log(`Uploaded. URN ${urn}`);

  const job = await api(
    "POST",
    "/modelderivative/v2/designdata/job",
    { input: { urn }, output: { formats: [{ type: "svf", views: ["3d"] }] } },
    { "x-ads-force": "true" },
  );
  if (!job.ok) throw new Error(`Translation job: ${job.status} ${JSON.stringify(job.json)}`);
  console.log("Translation started. Check with: node tools/aps/hospital.mjs status");
}

async function status() {
  const { urn } = readState();
  if (!urn) throw new Error("Nothing uploaded yet: run upload first.");
  const res = await api("GET", `/modelderivative/v2/designdata/${urn}/manifest`);
  if (!res.ok) throw new Error(`Manifest: ${res.status} ${JSON.stringify(res.json)}`);
  const m = res.json;
  console.log(`Status: ${m.status} · ${m.progress}`);
  for (const d of m.derivatives ?? []) {
    console.log(`  ${d.outputType}: ${d.status} ${d.progress ?? ""}`);
    for (const msg of d.messages ?? []) console.log(`    ${msg.type}: ${msg.message}`);
  }
  return m;
}

async function download() {
  const { urn } = readState();
  if (!urn) throw new Error("Nothing uploaded yet: run upload first.");
  const m = await status();
  if (m.status !== "success") throw new Error("Translation not finished yet.");
  const { SVFDownloader, TwoLeggedAuthenticationProvider } = await svfUtils();
  const { id, secret } = loadEnv();
  const downloader = new SVFDownloader(new TwoLeggedAuthenticationProvider(id, secret));
  const dir = path.join(OUT, "svf");
  console.log(`Downloading the SVF to ${dir} ...`);
  await downloader.download(urn, { outputDir: dir, log: (msg) => console.log(`  ${msg}`) });
  console.log("Downloaded.");
}

/** The .svf manifest(s) in the local download. */
function localSvfs() {
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".svf")) found.push(p);
    }
  };
  const dir = path.join(OUT, "svf");
  if (existsSync(dir)) walk(dir);
  if (!found.length) throw new Error("No local SVF: run download first.");
  return found;
}

async function inspect() {
  const { SVFReader } = await svfUtils();
  for (const file of localSvfs()) {
    console.log(`\n${path.relative(ROOT, file)}`);
    const reader = await SVFReader.FromFileSystem(file);
    const svf = await reader.read({ log: () => {} });
    const props = svf.svf?.properties ?? svf.properties;
    const nodes = svf.getNodeCount();
    console.log(`nodes (fragments): ${nodes}, geometries: ${svf.getGeometryCount()}, materials: ${svf.getMaterialCount()}`);
    // Count fragments per value of the properties that usually carry level / discipline.
    const keys = ["Layer", "Level", "Base Level", "Reference Level", "Category", "Source File", "Source File Name", "System Type", "System Name"];
    const counts = Object.fromEntries(keys.map((k) => [k, new Map()]));
    const seenNames = new Map();
    const dbids = new Set();
    for (let i = 0; i < nodes; i++) {
      const n = svf.getNode(i);
      if (n.dbid !== undefined) dbids.add(n.dbid);
    }
    let sampled = 0;
    for (const dbid of dbids) {
      const p = props.getProperties(dbid);
      for (const k of keys) if (p[k] !== undefined) counts[k].set(String(p[k]), (counts[k].get(String(p[k])) ?? 0) + 1);
      if (sampled < 6000) {
        for (const name of Object.keys(p)) seenNames.set(name, (seenNames.get(name) ?? 0) + 1);
        sampled++;
      }
    }
    const report = {
      file: path.relative(ROOT, file),
      objects: dbids.size,
      propertyNames: [...seenNames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80),
      values: Object.fromEntries(
        keys.map((k) => [k, [...counts[k].entries()].sort((a, b) => b[1] - a[1]).slice(0, 60)]),
      ),
    };
    const out = path.join(OUT, "inspect.json");
    writeFileSync(out, JSON.stringify(report, null, 2));
    console.log(`objects with geometry: ${dbids.size}`);
    for (const k of keys) {
      const top = report.values[k].slice(0, 12);
      if (top.length) console.log(`  ${k}: ${top.map(([v, c]) => `${v} (${c})`).join(", ")}`);
    }
    console.log(`Full report: ${path.relative(ROOT, out)}`);
  }
}

async function convert() {
  const { SVFReader, GLTFWriter } = await svfUtils();
  for (const file of localSvfs()) {
    const reader = await SVFReader.FromFileSystem(file);
    const scene = await reader.read({ log: (msg) => console.log(`  ${msg}`) });
    const dir = path.join(OUT, "gltf", path.basename(path.dirname(file)));
    const writer = new GLTFWriter({ deduplicate: true, skipUnusedUvs: true, ignoreLineGeometry: true, ignorePointGeometry: true, center: false, log: console.log });
    await writer.write(scene, dir);
    console.log(`glTF written to ${path.relative(ROOT, dir)}`);
  }
}

async function cleanup() {
  const { urn, bucket } = readState();
  if (urn) {
    const r = await api("DELETE", `/modelderivative/v2/designdata/${urn}/manifest`);
    console.log(`Derivatives: ${r.ok ? "deleted" : `${r.status} ${JSON.stringify(r.json)}`}`);
  }
  const key = bucket ?? bucketKey();
  const b = await api("DELETE", `/oss/v2/buckets/${key}`);
  console.log(`Bucket ${key}: ${b.ok ? "deleted" : `${b.status} ${JSON.stringify(b.json)}`}`);
  writeState({ cleanedAt: new Date().toISOString() });
}

/* ------------------------------------------------------------------ */

const steps = { upload, status, download, inspect, convert, cleanup };
const step = steps[process.argv[2]];
if (!step) {
  console.log(`Usage: node tools/aps/hospital.mjs <${Object.keys(steps).join("|")}>`);
  process.exit(1);
}
step().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
