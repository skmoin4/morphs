#!/usr/bin/env node
/**
 * Hospital architecture (IFC from Revit) → assets for /hospital.
 *
 *   node --max-old-space-size=12000 tools/ifc/arch.mjs [--dir healthbim] [--fresh]
 *
 * Reads, from anywhere under --dir (gitignored client data):
 *   AR-0001  envelope: curtain walls, mullions, panels, cladding, soffits, roofs, ramps, cores' walls, stairs
 *   AR-0004  facade extras: aluminium screens and panels
 *   AR-0002  podium interior (B6 to P8): walls, doors, rooms, lifts, parking bays
 *   AR-0003  tower interior (FL9 to the roof)
 *   AI-0001  fit-out: floor finishes, wall linings, ceilings, light fittings
 *   AI-0002  furniture and sanitaryware
 * They share the structural model's coordinates, so they go into the same site frame
 * (tools/ifc/frame.json, written by tools/ifc/hospital.mjs).
 *
 * Writes:
 *   public/models/hospital/arch/facade.glb    the envelope, one node per level (so storeys lift away),
 *                                             each with a solid and a glass mesh, IFC colours per vertex
 *   public/models/hospital/arch/<level>.glb   a level's interior, one node per part: shell (walls, stairs,
 *                                             lifts), door, glass, finish (floors, parking bays),
 *                                             furniture, ceiling, lights
 *   public/models/hospital/arch/<level>.json  the level's rooms: name, area, label point, floor outline
 *   lib/hospitalArch.ts                       generated: per-level room counts and programme, sizes
 *
 * Only geometry, colours and generic room names leave: no project name, people, families or
 * manufacturers. Room names are expanded from the model's codes ("CONS EXM" → "Consultation room").
 *
 * Every repeated family (chairs, basins, doors, mullions) is simplified once and placed many times.
 * Parsed models are cached in tools/ifc/out/arch-*.v8 (gitignored); --fresh re-reads them.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import * as WebIFC from "web-ifc";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { meshopt, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import {
  bboxOf,
  clipBand,
  creaseNormals,
  diagOf,
  dirToSite,
  ifcText,
  LEVEL_IDS,
  LEVEL_Y,
  levelOf,
  mirrored,
  ROOT,
  scaleOf,
  simplify,
  toLinear,
  toSite,
  weld,
} from "./geom.mjs";

const OUT_DIR = path.join(ROOT, "public/models/hospital/arch");
const OUT_TS = path.join(ROOT, "lib/hospitalArch.ts");
const CACHE = path.join(ROOT, "tools/ifc/out");
/** Bump when the parse stage changes (invalidates the caches). */
const PARSE_VERSION = 1;

const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const dirArg = args.indexOf("--dir");
const SRC_DIR = path.resolve(ROOT, dirArg >= 0 ? args[dirArg + 1] : "healthbim");

const SOURCES = [
  { key: "AR1", match: /-AR-0001.*\.ifc$/i },
  { key: "AR4", match: /-AR-0004.*\.ifc$/i },
  { key: "AR2", match: /-AR-0002.*\.ifc$/i },
  { key: "AR3", match: /-AR-0003.*\.ifc$/i },
  { key: "AI1", match: /-AI-0001.*\.ifc$/i },
  { key: "AI2", match: /-AI-0002.*\.ifc$/i },
];

const TYPES = [
  "IFCWALL",
  "IFCWALLSTANDARDCASE",
  "IFCSLAB",
  "IFCDOOR",
  "IFCWINDOW",
  "IFCPLATE",
  "IFCMEMBER",
  "IFCSTAIRFLIGHT",
  "IFCRAILING",
  "IFCROOF",
  "IFCCOVERING",
  "IFCSPACE",
  "IFCFURNISHINGELEMENT",
  "IFCBUILDINGELEMENTPROXY",
  "IFCFLOWTERMINAL",
  "IFCFLOWCONTROLLER",
  "IFCTRANSPORTELEMENT",
  "IFCRAMPFLIGHT",
];

/** Interior parts, in file order (the facade is its own file). */
const PARTS = ["shell", "door", "glass", "finish", "furniture", "ceiling", "lights"];

/* ------------------------------------------------------------------ */
/* What each element is                                               */
/* ------------------------------------------------------------------ */

/**
 * The part an element goes into, or null to leave it out. `cw` is the name of the curtain wall a
 * panel or mullion belongs to (interior glazing is "CW_Int_*").
 */
function classify(src, type, name, cw) {
  const n = name ?? "";
  const interiorCw = /CW_Int|Mullion Free/i.test(cw ?? "");
  switch (src) {
    case "AR4":
      return "facade";
    case "AR1":
      if (type === "IFCPLATE" || type === "IFCMEMBER") return /Assembled Stair/i.test(n) ? "shell" : "facade";
      if (type === "IFCWALL" || type === "IFCWALLSTANDARDCASE")
        return /Ext|CLAD|Cladding|SLAB EDGE|UHPC|Sandwich|CP_/i.test(n) ? "facade" : "shell";
      if (type === "IFCBUILDINGELEMENTPROXY") return /Panel|Louver|Louvre|Alumin|Screen/i.test(n) ? "facade" : null;
      if (type === "IFCROOF" || type === "IFCCOVERING" || type === "IFCRAMPFLIGHT") return "facade";
      if (type === "IFCSLAB") return /Stair/i.test(n) ? "shell" : /Sofit|Soffit|Pad/i.test(n) ? "facade" : null;
      if (type === "IFCSTAIRFLIGHT" || type === "IFCRAILING") return "shell";
      if (type === "IFCDOOR") return "facade";
      return null;
    case "AR2":
    case "AR3":
      if (type === "IFCSPACE") return "space";
      if (type === "IFCWALL" || type === "IFCWALLSTANDARDCASE") return "shell";
      if (type === "IFCDOOR") return "door";
      if (type === "IFCWINDOW") return "glass";
      if (type === "IFCPLATE" || type === "IFCMEMBER") {
        if (/SANDTRAP|Z_SHAPED|LOUV/i.test(n)) return "facade";
        return interiorCw || !cw ? "glass" : "facade";
      }
      if (type === "IFCSLAB") return "finish";
      if (type === "IFCTRANSPORTELEMENT" || type === "IFCRAILING" || type === "IFCSTAIRFLIGHT") return "shell";
      if (type === "IFCBUILDINGELEMENTPROXY") {
        if (/ParkingSpace|Arrow/i.test(n)) return "finish";
        if (/Elevat/i.test(n)) return "shell";
        if (/cabinet:cabinet/i.test(n)) return "furniture";
        return null;
      }
      if (type === "IFCFLOWTERMINAL" || type === "IFCFURNISHINGELEMENT") return /Drain|Grating/i.test(n) ? null : "furniture";
      return null;
    case "AI1":
      if (type === "IFCSLAB") return "finish";
      if (type === "IFCWALL" || type === "IFCWALLSTANDARDCASE") return "shell";
      if (type === "IFCCOVERING") return "ceiling";
      if (type === "IFCFLOWTERMINAL") return /^LF-|^FL_/i.test(n) ? "lights" : null;
      if (type === "IFCFURNISHINGELEMENT" || type === "IFCBUILDINGELEMENTPROXY") return "furniture";
      return null;
    case "AI2":
      if (type === "IFCWALLSTANDARDCASE") return null;
      return "furniture";
    default:
      return null;
  }
}

/**
 * Simplification of one geometry by part and size (diag, metres): an absolute error, a triangle
 * cap, and whether small pieces (handles, screws) may go.
 */
function simplifyParams(part, type, diag) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  switch (part) {
    case "facade":
      if (type === "IFCMEMBER") return { tol: 0.004, cap: 48, prune: true };
      return { tol: clamp(diag * 0.01, 0.004, 0.02), cap: clamp(diag * 70, 24, 600), prune: true };
    case "shell":
    case "finish":
      return { tol: 0.002, cap: Infinity, prune: false };
    case "ceiling":
      return { tol: 0.005, cap: Infinity, prune: false };
    case "door":
      return { tol: clamp(diag * 0.01, 0.003, 0.012), cap: 260, prune: true };
    case "glass":
      return { tol: 0.004, cap: 200, prune: true };
    case "lights":
      return { tol: clamp(diag * 0.03, 0.003, 0.02), cap: 60, prune: true };
    case "furniture":
    default:
      return { tol: clamp(diag * 0.012, 0.002, 0.015), cap: clamp(diag * 380, 60, 900), prune: true };
  }
}

/** Furniture and fittings smaller than this (diagonal, m) are left out: hooks, dispensers, flush plates. */
const TINY = 0.16;

/* ------------------------------------------------------------------ */
/* Room names                                                         */
/* ------------------------------------------------------------------ */

/** Whole room codes, as the model writes them (trailing numbers dropped). */
const ROOM_NAMES = {
  "INPATIENT ICU": "ICU bed room",
  "INPATIENT ICU ISO": "ICU isolation room",
  "INPATIENT CCU": "CCU bed room",
  "INPATIENT CCU ISO": "CCU isolation room",
  "INPATIENT NICU": "Neonatal ICU",
  "INPATIENT NICU ISO": "Neonatal isolation",
  "OR GEN": "Operating theatre",
  "OR HYBRID CATH": "Hybrid theatre",
  "OR HYBRID CTRL": "Hybrid theatre control",
  "OR COMMAND": "Theatre command centre",
  "PACU BAY": "Recovery bay",
  "PACU ISO": "Recovery isolation",
  "PRE-ACT": "Pre-op holding",
  PREP: "Pre-op bay",
  "PREP/ RECOV": "Prep and recovery",
  "C-SEC OR": "Caesarean theatre",
  "DELIV SUITE": "Delivery suite",
  "CT SCAN": "CT scanner",
  "CT CTRL": "CT control",
  "CT EQUIP": "CT equipment",
  "X-RAY": "X-ray room",
  "EXM MRI 1.5T": "MRI 1.5 T",
  "EXM MRI 3T": "MRI 3 T",
  "MRI CTRL 1.5T": "MRI control",
  ANGIO: "Angiography",
  MAMMO: "Mammography",
  "BONE DENS": "Bone densitometry",
  US: "Ultrasound",
  "SPECT CT EQUIP": "SPECT-CT",
  "HOT LAB": "Nuclear medicine hot lab",
  "CATH LAB SING-P": "Cath lab",
  "CATH LAB BI-P": "Biplane cath lab",
  "CATH LAB SING-P CTRL": "Cath lab control",
  "CATH LAB BI-P CTRL": "Biplane cath lab control",
  ENDO: "Endoscopy room",
  "ECHO ENDO ERCP": "ERCP and echo-endoscopy",
  RESUSC: "Resuscitation bay",
  "EXM TRT": "Exam and treatment",
  "EXM TRT PED": "Paediatric treatment",
  "EXM TRT ISO": "Isolation treatment",
  "EXM FAST TRK": "Fast-track exam",
  "EXM TRI": "Triage",
  "CONS EXM": "Consultation room",
  "CONS EXM OPTH": "Ophthalmology consult",
  "CONS EXM PED": "Paediatric consult",
  "CONS EXM ENT": "ENT consult",
  "CONS EXM CARDIO": "Cardiology consult",
  "CONS EXM OBS GYN": "Obstetrics consult",
  "CONS EXM DERMA": "Dermatology consult",
  "CONS EXM URO": "Urology consult",
  "CONS EXM PLASTIC": "Plastic surgery consult",
  VENEPUNCT: "Blood draw",
  "PHYS THRPY TRT": "Physiotherapy",
  "EN/S": "En-suite",
  "EN/S VIP": "VIP en-suite",
  NS: "Nurse station",
  "CLN UTLY/ MED": "Clean utility and meds",
  "SOIL UTLY": "Dirty utility",
  "SOIL UTLY/ DISP": "Dirty utility",
  "IPS CLST": "Isolated power room",
  "STR EQUIP": "Equipment store",
  "STR CLN SUPP": "Clean supplies",
  "STR CLN LNN": "Clean linen",
  "STR STERIL": "Sterile store",
  "CSSD STERIL": "Sterilisation",
  "STEAM AUTOCLV": "Steam autoclaves",
  DECONTAM: "Decontamination",
  "CLN ASSEM/ PACK": "Assembly and packing",
  "STERILE DISPAT": "Sterile dispatch",
  "HISTOPATH LAB": "Histopathology lab",
  "CYTO LAB": "Cytology lab",
  "MICROBIO LAB": "Microbiology lab",
  "CORE LAB": "Core lab",
  "AUTO LAB": "Automated lab",
  "MOLECULAR DIAG": "Molecular diagnostics",
  "PCR AMPL": "PCR lab",
  "CELL CULTURE LAB": "Cell culture lab",
  "TISSUE PROCESS LAB": "Tissue processing",
  "BB XMATCH": "Blood bank",
  "SAMPLE RECEIVE": "Sample reception",
  "DR ONCALL": "On-call room",
  "EN/S DR ONCALL": "On-call en-suite",
  "MAIN ENTR VEST": "Main entrance",
  "ED ENTR WLK IN": "Emergency walk-in",
  "ADM BTH": "Admission booth",
  "MED RCRDS": "Medical records",
  "FLWR & GFT SHP": "Flower and gift shop",
  "PRAYER RM": "Prayer room",
  "LNN CHT": "Linen chute",
  PTS: "Tube station",
  HSK: "Housekeeping",
  "ELEV LOBBY": "Lift lobby",
  CORRIDOR: "Corridor",
  "SCRUB 1 ST": "Scrub station",
  "SCRUB 2 ST": "Scrub station",
  "SCRUB 3 ST": "Scrub station",
  "PAT HOLD": "Patient holding",
  "PAT LOUNGE": "Patient lounge",
  "FAM LOUNGE": "Family lounge",
  "STF LOUNGE": "Staff lounge",
  "DR LOUNGE": "Doctors' lounge",
  "WASTE RM": "Waste room",
  "DISP HOLD": "Disposal hold",
  "INFANT BATH NAP CHG": "Infant bath",
  "BREST FEED": "Breastfeeding room",
  "FORMULA PREP": "Formula prep",
  "OVRNT BDRM": "Overnight bedroom",
  "MAID RM": "Maid's room",
  "LVNG RM": "Living room",
  KITCHEN: "Kitchen",
  "SMOOTHIES BAR": "Smoothie bar",
  "CONCIERGE RESTAURANT": "Restaurant",
  CANTEEN: "Canteen",
  "PARAMED RM": "Paramedics' room",
  "OFF MNGR": "Manager's office",
  "OFF CHIEF": "Chief's office",
  "CONFERENCE MEETING 16P": "Conference room",
  "CONFERENCE MEETING 12P": "Conference room",
  "MEETING 8P": "Meeting room",
  "TRANSFORMER": "Transformer room",
  "FIRE PUMP": "Fire pump room",
  "FIRE TANK": "Fire water tank",
  "VAC PUMP RM": "Vacuum plant",
  "LV RM": "LV switchroom",
  "NOC RM (NETWK OPERATION SERVER)": "Network operations",
  "SECURITY CTRL RM": "Security control",
  "LAUNDRY RM": "Laundry",
  "ELEVATOR PIT": "Lift pit",
};

/** Words of the codes, for names not in the table. */
const ROOM_WORDS = {
  TLT: "toilet",
  STR: "store",
  STF: "staff",
  PAT: "patient",
  PUB: "public",
  M: "male",
  F: "female",
  OFF: "office",
  RM: "room",
  ALCV: "alcove",
  EXM: "exam",
  TRT: "treatment",
  CONS: "consult",
  WAIT: "waiting",
  RECEPT: "reception",
  RECPT: "reception",
  ANTE: "anteroom",
  SHWR: "shower",
  LKR: "lockers",
  CHNG: "changing",
  CLN: "clean",
  UTLY: "utility",
  EQUIP: "equipment",
  EQPT: "equipment",
  LNN: "linen",
  DR: "doctor",
  ONCALL: "on-call",
  ISO: "isolation",
  PED: "paediatric",
  PEDS: "paediatric",
  MECH: "mechanical",
  ELEC: "electrical",
  IDF: "data room",
  SUB: "sub",
  ADA: "accessible",
  DA: "accessible",
  VIP: "VIP",
  CPR: "CPR",
  STRCHR: "stretcher",
  WHLCHR: "wheelchair",
  MED: "medication",
  GEN: "general",
  CTRL: "control",
  PREP: "prep",
  RECOV: "recovery",
  ASSESS: "assessment",
  OB: "obstetric",
  GYN: "gynaecology",
  OBS: "obstetric",
  CHT: "chute",
  DISP: "disposal",
  ABLUTION: "ablution",
  GOWN: "gowning",
  INTRVIEW: "interview",
  INTERVIEW: "interview",
  THRPY: "therapy",
  RESP: "respiratory",
  WRKM: "workroom",
  WRKSTN: "workstations",
  BEV: "beverage",
  VEND: "vending",
  CLST: "closet",
  AGNT: "agent",
  LAB: "lab",
  OR: "OR",
  CT: "CT",
  MRI: "MRI",
  US: "ultrasound",
  ENT: "ENT",
  ECG: "ECG",
};

function roomName(raw) {
  const code = ifcText(raw).toUpperCase().replace(/\s+\d+$/, "").trim();
  if (!code) return { code: "", name: "Room" };
  if (ROOM_NAMES[code]) return { code, name: ROOM_NAMES[code] };
  const words = code
    .split(/(\s+|\/|&|,)/)
    .map((w) => {
      const t = w.trim();
      if (!t) return w;
      if (ROOM_WORDS[t]) return ROOM_WORDS[t];
      if (/^[A-Z]{2,}$/.test(t) && t.length <= 3) return t;
      return t.toLowerCase();
    })
    .join("")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
  return { code, name: words.charAt(0).toUpperCase() + words.slice(1) };
}

/* ------------------------------------------------------------------ */
/* Stage 1: parse one model                                           */
/* ------------------------------------------------------------------ */

function findFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.ifc$/i.test(e.name)) out.push(p);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

async function parse(src) {
  const cacheFile = path.join(CACHE, `arch-${src.key}.v8`);
  const st = statSync(src.file);
  const stamp = `${PARSE_VERSION}:${st.size}:${st.mtimeMs}`;
  if (!fresh && existsSync(cacheFile)) {
    const cached = v8.deserialize(readFileSync(cacheFile));
    if (cached.stamp === stamp) {
      console.log(`${src.key}: cached (${cached.instances.length} placements, ${cached.geoms.size} geometries, ${cached.spaces.length} rooms)`);
      return cached;
    }
  }
  const t0 = Date.now();
  const api = new WebIFC.IfcAPI();
  await api.Init();
  // Revit families with broken B-reps flood the log; they are skipped either way.
  api.SetLogLevel?.(WebIFC.LogLevel?.LOG_LEVEL_OFF ?? 6);
  const buf = readFileSync(src.file);
  const model = api.OpenModel(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), { COORDINATE_TO_ORIGIN: false });

  const typeOf = new Map();
  for (const t of TYPES) for (const id of api.GetLineIDsWithType(model, WebIFC[t])) typeOf.set(id, t);

  // Curtain wall of each panel and mullion.
  const cwOf = new Map();
  for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELAGGREGATES)) {
    const rel = api.GetLine(model, id);
    const parent = rel.RelatingObject?.value;
    if (!parent || api.GetLineType(model, parent) !== WebIFC.IFCCURTAINWALL) continue;
    const name = api.GetLine(model, parent).Name?.value ?? "";
    for (const o of rel.RelatedObjects) cwOf.set(o.value, name);
  }
  console.log(`${src.key}: opened, ${typeOf.size} elements (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  /** Simplified local geometry by geometry id: { pos, nor, idx, diag } (diag in metres). */
  const geoms = new Map();
  const instances = [];
  const spaces = [];
  let inTris = 0;
  let outTris = 0;
  const skipped = { tiny: 0, empty: 0 };

  api.StreamAllMeshesWithTypes(model, TYPES.map((t) => WebIFC[t]), (mesh) => {
    const id = mesh.expressID;
    const type = typeOf.get(id);
    if (!type) return;
    const line = api.GetLine(model, id);
    const name = ifcText(line.Name?.value ?? "");
    const part = classify(src.key, type, name, cwOf.get(id));
    if (!part) return;

    if (part === "space") {
      // Floor outline: the solid's downward faces, in the site frame.
      const tris = [];
      let ymin = Infinity;
      let ymax = -Infinity;
      for (let g = 0; g < mesh.geometries.size(); g++) {
        const pg = mesh.geometries.get(g);
        const geom = api.GetGeometry(model, pg.geometryExpressID);
        const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
        const ix = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
        const m = pg.flatTransformation;
        const P = new Float64Array((v.length / 6) * 3);
        for (let i = 0, o = 0; i < v.length; i += 6, o += 3) {
          toSite(m, v[i], v[i + 1], v[i + 2], P, o);
          ymin = Math.min(ymin, P[o + 1]);
          ymax = Math.max(ymax, P[o + 1]);
        }
        for (let t = 0; t < ix.length; t += 3) {
          const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
          const ux = P[b] - P[a],
            uy = P[b + 1] - P[a + 1],
            uz = P[b + 2] - P[a + 2];
          const wx = P[c] - P[a],
            wy = P[c + 1] - P[a + 1],
            wz = P[c + 2] - P[a + 2];
          const nx = uy * wz - uz * wy;
          const ny = uz * wx - ux * wz;
          const nz = ux * wy - uy * wx;
          const l = Math.hypot(nx, ny, nz);
          if (l < 1e-9 || ny / l > -0.95) continue;
          tris.push(P[a], P[a + 2], P[b], P[b + 2], P[c], P[c + 2]);
        }
        geom.delete();
      }
      if (tris.length) spaces.push({ name: ifcText(line.LongName?.value ?? ""), ymin, ymax, tris: Float32Array.from(tris) });
      return;
    }

    for (let g = 0; g < mesh.geometries.size(); g++) {
      const pg = mesh.geometries.get(g);
      const gid = pg.geometryExpressID;
      const m = Array.from(pg.flatTransformation);
      const unit = scaleOf(m);
      let entry = geoms.get(gid);
      if (entry === undefined) {
        const geom = api.GetGeometry(model, gid);
        const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
        const ix = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
        geom.delete();
        entry = null;
        if (ix.length >= 3) {
          const pos = new Float32Array((v.length / 6) * 3);
          for (let i = 0, o = 0; i < v.length; i += 6, o += 3) {
            pos[o] = v[i];
            pos[o + 1] = v[i + 1];
            pos[o + 2] = v[i + 2];
          }
          inTris += ix.length / 3;
          const welded = weld(pos, ix, unit);
          const diag = diagOf(bboxOf(welded.pos)) * unit;
          if ((part === "furniture" || part === "lights") && diag < TINY) skipped.tiny++;
          else if (welded.idx.length >= 3) {
            const p = simplifyParams(part, type, diag);
            const simple = simplify(welded, { ...p, tol: p.tol / unit });
            if (simple) {
              entry = { ...creaseNormals(simple), diag };
              outTris += simple.idx.length / 3;
            }
          }
        }
        if (!entry) skipped.empty++;
        geoms.set(gid, entry);
      }
      if (!entry) continue;
      const c = pg.color;
      instances.push({ part, type, el: id, gid, m, color: [c.x, c.y, c.z, c.w] });
    }
  });
  api.CloseModel(model);
  // Only the geometries placed somewhere.
  for (const [gid, e] of geoms) if (!e) geoms.delete(gid);
  const result = { stamp, key: src.key, geoms, instances, spaces };
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cacheFile, v8.serialize(result));
  console.log(
    `${src.key}: ${instances.length} placements of ${geoms.size} geometries, ${spaces.length} rooms; unique triangles ${inTris} → ${outTris}; skipped ${skipped.tiny} tiny (${((Date.now() - t0) / 1000).toFixed(0)} s)`,
  );
  return result;
}

/* ------------------------------------------------------------------ */
/* Stage 2: place every instance in its level's buckets               */
/* ------------------------------------------------------------------ */

/** A growing mesh: positions, normals, colours (linear RGB, 0..255) and indices. */
class Bucket {
  constructor() {
    this.P = new Float32Array(1 << 16);
    this.N = new Float32Array(1 << 16);
    this.C = new Uint8Array(1 << 16);
    this.I = new Uint32Array(1 << 16);
    this.nv = 0;
    this.ni = 0;
  }
  grow(nv, ni) {
    const need = (this.nv + nv) * 3;
    if (need > this.P.length) {
      const size = Math.max(need, this.P.length * 2);
      for (const k of ["P", "N", "C"]) {
        const a = new this[k].constructor(size);
        a.set(this[k]);
        this[k] = a;
      }
    }
    if (this.ni + ni > this.I.length) {
      const a = new Uint32Array(Math.max(this.ni + ni, this.I.length * 2));
      a.set(this.I);
      this.I = a;
    }
  }
  add(pos, nor, idx, rgb) {
    const nv = pos.length / 3;
    this.grow(nv, idx.length);
    const base = this.nv;
    this.P.set(pos, base * 3);
    this.N.set(nor, base * 3);
    for (let v = 0; v < nv; v++) this.C.set(rgb, (base + v) * 3);
    for (let i = 0; i < idx.length; i++) this.I[this.ni + i] = base + idx[i];
    this.nv += nv;
    this.ni += idx.length;
  }
  get triangles() {
    return this.ni / 3;
  }
}

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

const files = findFiles(SRC_DIR);
const parsed = [];
for (const s of SOURCES) {
  const f = files.find((p) => s.match.test(path.basename(p)));
  if (!f) {
    console.warn(`${s.key}: no model under ${path.relative(ROOT, SRC_DIR)}, skipped`);
    continue;
  }
  parsed.push(await parse({ ...s, file: f }));
}

const NL = LEVEL_IDS.length;
const facade = LEVEL_IDS.map(() => ({ solid: new Bucket(), glass: new Bucket() }));
const interior = LEVEL_IDS.map(() => Object.fromEntries(PARTS.map((p) => [p, new Bucket()])));
const top = (li) => (li + 1 < NL ? LEVEL_Y[li + 1] : Infinity);

/** Colours: sRGB from the IFC → linear 0..255. Glass gets a light tint, the material does the rest. */
function rgbOf(color) {
  return [0, 1, 2].map((k) => Math.round(Math.min(1, Math.max(0, toLinear(color[k]))) * 255));
}

const stats = { placed: 0, clipped: 0 };
const pos = new Float32Array(3);
for (const data of parsed) {
  for (const inst of data.instances) {
    const g = data.geoms.get(inst.gid);
    if (!g) continue;
    const m = inst.m;
    const nv = g.pos.length / 3;
    const P = new Float32Array(nv * 3);
    const N = new Float32Array(nv * 3);
    let ymin = Infinity;
    let ymax = -Infinity;
    for (let v = 0; v < nv; v++) {
      toSite(m, g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2], pos, 0);
      P[v * 3] = pos[0];
      P[v * 3 + 1] = pos[1];
      P[v * 3 + 2] = pos[2];
      if (pos[1] < ymin) ymin = pos[1];
      if (pos[1] > ymax) ymax = pos[1];
      dirToSite(m, g.nor[v * 3], g.nor[v * 3 + 1], g.nor[v * 3 + 2], N, v * 3);
    }
    let idx = g.idx;
    if (mirrored(m)) {
      idx = Uint32Array.from(g.idx);
      for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    }
    const glass = inst.color[3] < 0.95 || inst.part === "glass";
    const rgb = rgbOf(inst.color);
    const bucketOf = (li) => {
      if (inst.part === "facade") return glass ? facade[li].glass : facade[li].solid;
      return interior[li][glass ? "glass" : inst.part];
    };
    // Its level: where it stands (walls start at the structural slab, 0.1 m under the finish).
    const li = levelOf(ymin + 0.35);
    // Tall pieces (shaft walls, double-height glazing, podium panels) are cut at each level they cross.
    const tall = ymax > top(li) + 0.4 && (inst.part === "facade" || inst.part === "shell" || inst.part === "glass");
    if (!tall) {
      bucketOf(li).add(P, N, idx, rgb);
    } else {
      stats.clipped++;
      const UP = new Float32Array(idx.length * 3);
      const UN = new Float32Array(idx.length * 3);
      for (let i = 0; i < idx.length; i++) {
        UP.set(P.subarray(idx[i] * 3, idx[i] * 3 + 3), i * 3);
        UN.set(N.subarray(idx[i] * 3, idx[i] * 3 + 3), i * 3);
      }
      for (let k = levelOf(ymin); k < NL && LEVEL_Y[k] < ymax; k++) {
        const lo = k === 0 ? -Infinity : LEVEL_Y[k];
        const hi = top(k);
        const { pos: cp, nor: cn } = clipBand(UP, UN, lo, hi);
        if (!cp.length) continue;
        bucketOf(k).add(cp, cn, Uint32Array.from({ length: cp.length / 3 }, (_, i) => i), rgb);
      }
    }
    stats.placed++;
  }
}
console.log(`placed ${stats.placed} elements (${stats.clipped} cut at levels)`);

/* ------------------------------------------------------------------ */
/* Rooms                                                              */
/* ------------------------------------------------------------------ */

const rooms = LEVEL_IDS.map(() => []);
for (const data of parsed) {
  for (const s of data.spaces) {
    const li = levelOf(s.ymin + 0.35);
    const { code, name } = roomName(s.name);
    let area = 0;
    let cx = 0;
    let cz = 0;
    let best = { a: 0, x: 0, z: 0 };
    const t = s.tris;
    for (let i = 0; i < t.length; i += 6) {
      const a = Math.abs((t[i + 2] - t[i]) * (t[i + 5] - t[i + 1]) - (t[i + 4] - t[i]) * (t[i + 3] - t[i + 1])) / 2;
      const x = (t[i] + t[i + 2] + t[i + 4]) / 3;
      const z = (t[i + 1] + t[i + 3] + t[i + 5]) / 3;
      area += a;
      cx += a * x;
      cz += a * z;
      if (a > best.a) best = { a, x, z };
    }
    if (area < 0.5) continue;
    cx /= area;
    cz /= area;
    // The label point: the centroid when it falls inside the room, else the middle of its largest piece.
    let inside = false;
    for (let i = 0; i < t.length && !inside; i += 6) {
      const d = (x1, z1, x2, z2) => (cx - x2) * (z1 - z2) - (x1 - x2) * (cz - z2);
      const d1 = d(t[i], t[i + 1], t[i + 2], t[i + 3]);
      const d2 = d(t[i + 2], t[i + 3], t[i + 4], t[i + 5]);
      const d3 = d(t[i + 4], t[i + 5], t[i], t[i + 1]);
      inside = !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    }
    if (!inside) {
      cx = best.x;
      cz = best.z;
    }
    rooms[li].push({
      name,
      code,
      area: Math.round(area * 10) / 10,
      x: Math.round(cx * 100) / 100,
      z: Math.round(cz * 100) / 100,
      h: Math.round((s.ymax - s.ymin) * 100) / 100,
      tris: Array.from(t, (v) => Math.round(v * 100) / 100),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Write                                                              */
/* ------------------------------------------------------------------ */

const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
});

/** One primitive from a bucket, positions relative to y0. */
function primitiveOf(doc, b, y0, material) {
  const P = b.P.slice(0, b.nv * 3);
  for (let i = 1; i < P.length; i += 3) P[i] -= y0;
  return doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(P))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(b.N.slice(0, b.nv * 3)))
    .setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setArray(b.C.slice(0, b.nv * 3)).setNormalized(true))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(b.I.slice(0, b.ni)))
    .setMaterial(material);
}

async function writeGlb(file, doc) {
  doc.getRoot().getAsset().generator = "morph tools/ifc/arch.mjs";
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    quantize({ pattern: /^(POSITION|NORMAL)$/, quantizePosition: 16, quantizeNormal: 10 }),
    meshopt({ encoder: MeshoptEncoder, level: "high" }),
  );
  await io.write(file, doc);
  return statSync(file).size;
}

mkdirSync(OUT_DIR, { recursive: true });

// Facade: one node per level.
let facadeBytes = 0;
const facadeTris = [];
{
  const doc = new Document();
  doc.createBuffer();
  const solid = doc.createMaterial("solid").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.6);
  const glass = doc.createMaterial("glass").setBaseColorFactor([1, 1, 1, 0.4]).setAlphaMode("BLEND").setRoughnessFactor(0.1);
  const scene = doc.createScene("facade");
  for (let li = 0; li < NL; li++) {
    const f = facade[li];
    facadeTris.push(f.solid.triangles + f.glass.triangles);
    if (!f.solid.triangles && !f.glass.triangles) continue;
    const mesh = doc.createMesh(`facade-${LEVEL_IDS[li]}`);
    if (f.solid.triangles) mesh.addPrimitive(primitiveOf(doc, f.solid, LEVEL_Y[li], solid));
    if (f.glass.triangles) mesh.addPrimitive(primitiveOf(doc, f.glass, LEVEL_Y[li], glass));
    scene.addChild(doc.createNode(LEVEL_IDS[li]).setMesh(mesh).setTranslation([0, LEVEL_Y[li], 0]));
  }
  facadeBytes = await writeGlb(path.join(OUT_DIR, "facade.glb"), doc);
  console.log(`facade.glb: ${facadeTris.reduce((a, b) => a + b, 0)} triangles, ${(facadeBytes / 1e6).toFixed(2)} MB`);
}

// Interiors and rooms, per level.
const levelsOut = [];
for (let li = 0; li < NL; li++) {
  const id = LEVEL_IDS[li];
  const parts = interior[li];
  const tris = Object.fromEntries(PARTS.map((p) => [p, parts[p].triangles]));
  const total = PARTS.reduce((a, p) => a + tris[p], 0);
  const glbFile = path.join(OUT_DIR, `${id}.glb`);
  const jsonFile = path.join(OUT_DIR, `${id}.json`);
  let bytes = 0;
  if (total) {
    const doc = new Document();
    doc.createBuffer();
    const scene = doc.createScene(id);
    for (const p of PARTS) {
      if (!tris[p]) continue;
      const mat = doc.createMaterial(p).setBaseColorFactor([1, 1, 1, p === "glass" ? 0.35 : 1]).setRoughnessFactor(0.7);
      if (p === "glass") mat.setAlphaMode("BLEND");
      const mesh = doc.createMesh(`${id}-${p}`).addPrimitive(primitiveOf(doc, parts[p], LEVEL_Y[li], mat));
      scene.addChild(doc.createNode(p).setMesh(mesh).setTranslation([0, LEVEL_Y[li], 0]));
    }
    bytes = await writeGlb(glbFile, doc);
  } else if (existsSync(glbFile)) rmSync(glbFile);

  const list = rooms[li].sort((a, b) => b.area - a.area);
  if (list.length) {
    const json = JSON.stringify({ id, rooms: list });
    writeFileSync(jsonFile, json);
    bytes += json.length;
  } else if (existsSync(jsonFile)) rmSync(jsonFile);

  // Programme: the most common room types (corridors, toilets and stores left out).
  const counts = new Map();
  let area = 0;
  for (const r of list) {
    area += r.area;
    if (/Corridor|toilet|Toilet|store|Store|closet|chute|Housekeeping|Lift|Waste|Disposal|Alcove|alcove|Anteroom|Tube station|data room|Electrical|electrical/.test(r.name)) continue;
    counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
  }
  const programme = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, count]) => ({ name, count }));
  levelsOut.push({ id, rooms: list.length, area: Math.round(area), programme, triangles: tris, bytes });
  console.log(
    `${id.padEnd(5)} rooms ${String(list.length).padStart(3)}  ${PARTS.map((p) => `${p} ${tris[p]}`).join("  ")}  ${(bytes / 1e6).toFixed(2)} MB`,
  );
}

const ts = `/**
 * GENERATED by tools/ifc/arch.mjs from the architectural models (Revit IFC exports: envelope,
 * interiors, fit-out, furniture). Do not edit: re-run the script instead. Same site frame as
 * lib/hospitalModel.ts (metres, Y up, ground floor finish at y = 0).
 */

/** Interior parts of a level's GLB (public/models/hospital/arch/<level>.glb), one node each. */
export const ARCH_PARTS = ${JSON.stringify(PARTS)} as const;
export type ArchPart = (typeof ARCH_PARTS)[number];

export interface ArchLevel {
  id: string;
  /** Rooms in the level's JSON (0: no file). */
  rooms: number;
  /** Net room area, m². */
  area: number;
  /** The most common room types, for the floor card. */
  programme: readonly { name: string; count: number }[];
  /** Triangles per part (0: no node). */
  triangles: Record<ArchPart, number>;
  bytes: number;
}

/** Per level, bottom (B6) to top, then the roof. */
export const ARCH_LEVELS: readonly ArchLevel[] = ${JSON.stringify(levelsOut)};

/** The envelope (public/models/hospital/arch/facade.glb): triangles per level, file size. */
export const ARCH_FACADE = ${JSON.stringify({ triangles: facadeTris, bytes: facadeBytes })} as const;
`;
writeFileSync(OUT_TS, ts);
console.log(`wrote ${path.relative(ROOT, OUT_TS)}`);
