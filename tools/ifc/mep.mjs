#!/usr/bin/env node
/**
 * Hospital MEP models (IFC from Revit) → assets for /hospital.
 *
 *   node tools/ifc/mep.mjs [--dir healthbim] [--fresh]
 *
 * Reads the HVAC (MH), plumbing (MP), kitchen equipment (MI-0001), logistics (MI-0002, pneumatic
 * tubes, waste, stores), fire protection (MF), medical gas (MG), electrical (EL) and low current
 * (LC: fire alarm, data, security, AV) models, from anywhere under --dir. They share the structural
 * model's coordinates, so they go into the same site frame (tools/ifc/frame.json, written by
 * tools/ifc/hospital.mjs).
 *
 * Writes:
 *   public/models/hospital/mep/runs.bin     every straight duct and pipe of the building as one
 *                                           instance (centre, run, width, height, system, level),
 *                                           meshopt vertex codec, 28 bytes each
 *   public/models/hospital/mep/<level>.glb  the level's fittings, terminals, valves and equipment,
 *                                           simplified (error-bounded), with an _ELEMENT attribute
 *   public/models/hospital/mep/<level>.json the level's element table: kind, group, label, size,
 *                                           length, system, reveal order (runs first, in runs.bin order)
 *   lib/hospitalMep.ts                      generated: groups, levels index, quantities
 *
 * Nothing that names the project, its people or manufacturers leaves: labels are mapped from
 * family names to generic terms, plus sizes, flows and type marks (FCU-02, SLD-2, ...).
 *
 * Parsed models are cached in tools/ifc/out/mep-*.v8 (gitignored); --fresh re-reads them.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import { fileURLToPath } from "node:url";
import * as WebIFC from "web-ifc";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { meshopt, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = path.join(ROOT, "public/models/hospital/mep");
const OUT_TS = path.join(ROOT, "lib/hospitalMep.ts");
const CACHE = path.join(ROOT, "tools/ifc/out");
/** Bump when the parse stage changes (invalidates the caches). */
const PARSE_VERSION = 7;

const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const dirArg = args.indexOf("--dir");
const SRC_DIR = path.resolve(ROOT, dirArg >= 0 ? args[dirArg + 1] : "healthbim");

/** The models: discipline key, how to find the file, what its unassigned elements are. */
const SOURCES = [
  { key: "MH", match: /-MH-0001.*\.ifc$/i, discipline: "hvac" },
  { key: "MP", match: /-MP-0001.*\.ifc$/i, discipline: "plumbing" },
  { key: "MI1", match: /-MI-0001.*\.ifc$/i, discipline: "kitchen" },
  { key: "MI2", match: /-MI-0002.*\.ifc$/i, discipline: "logistics" },
  { key: "MF", match: /-MF-0001.*\.ifc$/i, discipline: "fire" },
  { key: "MG", match: /-MG-0001.*\.ifc$/i, discipline: "medgas" },
  { key: "EL", match: /-EL-0001.*\.ifc$/i, discipline: "electrical" },
  { key: "LC", match: /-LC-0001.*\.ifc$/i, discipline: "lowcurrent" },
];

/* ------------------------------------------------------------------ */
/* Groups (what the page colours and switches)                        */
/* ------------------------------------------------------------------ */

/** id, label, discipline, colour. Order is the panel's order. */
const GROUPS = [
  ["supply", "Supply air", "hvac", "#1BA3E0"],
  ["return", "Return air", "hvac", "#8B7CFF"],
  ["exhaust", "Exhaust air", "hvac", "#D9A441"],
  ["fresh", "Fresh air", "hvac", "#9BE15D"],
  ["smoke", "Smoke control", "hvac", "#FF8A4C"],
  ["chw", "Chilled water", "hvac", "#22D3EE"],
  ["heating", "Heating water", "hvac", "#FB7185"],
  ["condensate", "Condensate", "hvac", "#7DD3FC"],
  ["hvacEquip", "HVAC equipment", "hvac", "#C3CED6"],
  ["cold", "Cold water", "plumbing", "#34D399"],
  ["hot", "Hot water", "plumbing", "#F87171"],
  ["ro", "RO water", "plumbing", "#C4B5FD"],
  ["drain", "Drainage and vent", "plumbing", "#B49A7E"],
  ["rain", "Rainwater", "plumbing", "#94A3B8"],
  ["otherPipe", "Other piping", "plumbing", "#E2C044"],
  ["pts", "Pneumatic tubes", "logistics", "#F472B6"],
  ["logistics", "Waste and stores", "logistics", "#A5B4C3"],
  ["kitchen", "Kitchen equipment", "kitchen", "#D5DEE4"],
  ["sprinkler", "Sprinklers", "fire", "#FF4D4D"],
  ["hydrant", "Fire mains and hose reels", "fire", "#FF8F70"],
  ["fireEquip", "Fire equipment", "fire", "#FCA5A5"],
  // Medical gas colours after NFPA 99 (oxygen green, vacuum white, medical air yellow, N2O blue).
  ["o2", "Oxygen", "medgas", "#22C55E"],
  ["vac", "Medical vacuum", "medgas", "#E5E7EB"],
  ["air", "Medical air", "medgas", "#FACC15"],
  ["surgicalAir", "Surgical air", "medgas", "#FB923C"],
  ["n2o", "Nitrous oxide", "medgas", "#3B82F6"],
  ["agss", "Gas scavenging", "medgas", "#C084FC"],
  ["medEquip", "Gas plant and valve boxes", "medgas", "#CBD5E1"],
  ["trayNormal", "Cable tray, normal", "electrical", "#FFB547"],
  ["trayEssential", "Cable tray, essential", "electrical", "#FF7A45"],
  ["trayLife", "Cable tray, life safety", "electrical", "#FF4D8D"],
  ["power", "Outlets and panels", "electrical", "#FDE68A"],
  ["lcTray", "ELV cable tray", "lowcurrent", "#94A3B8"],
  ["fireAlarm", "Fire alarm", "lowcurrent", "#F87171"],
  ["ict", "Data and Wi-Fi", "lowcurrent", "#38BDF8"],
  ["security", "CCTV and access", "lowcurrent", "#A78BFA"],
  ["av", "Speakers, AV, parking", "lowcurrent", "#A3E635"],
].map(([id, label, discipline, color]) => ({ id, label, discipline, color }));
const GROUP_INDEX = new Map(GROUPS.map((g, i) => [g.id, i]));

/** System code (name prefix, "SAD 575" → "SAD") → group, per discipline. */
const CODE_GROUP = {
  hvac: {
    SAD: "supply",
    RAD: "return",
    EAD: "exhaust",
    TEAD: "exhaust",
    KEAD: "exhaust",
    PEAD: "exhaust",
    FAD: "fresh",
    MUA: "fresh",
    SPD: "smoke",
    PAD: "smoke",
    SEA: "smoke",
    SFA: "smoke",
    CHS: "chw",
    CHR: "chw",
    H: "heating",
    HR: "heating",
    CD: "condensate",
    SCW: "cold",
  },
  plumbing: {
    SCW: "cold",
    CW: "cold",
    TW: "cold",
    HS: "hot",
    HR: "hot",
    HWS: "hot",
    HWR: "hot",
    RO: "ro",
    ROR: "ro",
    WS: "drain",
    SW: "drain",
    SS: "drain",
    V: "drain",
    LWD: "drain",
    DWD: "drain",
    D: "drain",
    KWS: "drain",
    CSSD: "drain",
    WFM: "drain",
    RW: "rain",
    IR: "otherPipe",
    CA: "otherPipe",
    FO: "otherPipe",
    FOR: "otherPipe",
    FOS: "otherPipe",
  },
  logistics: { PTS: "pts", SAD: "supply" },
  kitchen: {},
  fire: { SP: "sprinkler", F: "hydrant", FH: "hydrant", FM: "hydrant", WM: "hydrant" },
  medgas: { O2: "o2", VAC: "vac", MV: "vac", MA: "air", SA: "surgicalAir", NO: "n2o", N2O: "n2o", AGSS: "agss", WAGD: "agss" },
  electrical: {},
  lowcurrent: {},
};
const DEFAULT_GROUP = {
  hvac: "hvacEquip",
  plumbing: "otherPipe",
  logistics: "logistics",
  kitchen: "kitchen",
  fire: "fireEquip",
  medgas: "medEquip",
  electrical: "power",
  lowcurrent: "av",
};

/**
 * Groups read from the family name where the system says nothing (cable tray tiers, low current
 * devices, outlets by gas), or null to follow the system code.
 */
function groupByName(discipline, type, name) {
  const n = name ?? "";
  if (discipline === "electrical") {
    if (/LifeSafety/i.test(n)) return "trayLife";
    if (/Essential/i.test(n)) return "trayEssential";
    if (type === "segment" || type === "fitting") return "trayNormal";
    return "power";
  }
  if (discipline === "lowcurrent") {
    if (type === "segment" || type === "fitting") return "lcTray";
    if (/FIRE ?ALARM|FIREALARM|FAS_|Smoke|Detector|Call_Point|Strobe/i.test(n)) return "fireAlarm";
    if (/^SCS_|ICT|WAP|Antenna/i.test(n)) return "ict";
    if (/CCTV|^ACS_/i.test(n)) return "security";
    return "av";
  }
  if (discipline === "medgas") {
    if (/OXYGEN OUTLET/i.test(n)) return "o2";
    if (/VACUUM INLET/i.test(n)) return "vac";
    if (/MEDICAL AIR OUTLET/i.test(n)) return "air";
    if (/N2?0 OUTLET|N2O OUTLET/i.test(n)) return "n2o";
    if (/WAGD/i.test(n)) return "agss";
  }
  if (discipline === "fire" && type === "terminal" && /SK_SP|Sprinkler|Pendant|Upright|SideWall/i.test(n)) return "sprinkler";
  return null;
}

/** Families that are not services: Revit clearance zones, lightning conductors in the slab. */
const SKIP = /Clearance|LTNG&EARTH/i;

const codeOf = (system) => system?.replace(/[\s\d()]+$/g, "").trim() ?? null;

/* ------------------------------------------------------------------ */
/* Kinds and labels                                                   */
/* ------------------------------------------------------------------ */

/** 0 duct, 1 pipe, 2 fitting, 3 terminal, 4 valve / accessory, 5 equipment, 6 cable tray */
const KIND = { duct: 0, pipe: 1, fitting: 2, terminal: 3, valve: 4, equipment: 5, tray: 6 };

const TYPES = {
  IFCFLOWSEGMENT: "segment",
  IFCFLOWFITTING: "fitting",
  IFCFLOWTERMINAL: "terminal",
  IFCFLOWCONTROLLER: "valve",
  IFCBUILDINGELEMENTPROXY: "equipment",
  IFCWALLSTANDARDCASE: "equipment",
  IFCDISTRIBUTIONCONTROLELEMENT: "terminal",
};

/** [pattern on the family:type name, generic label]; first match wins. */
const LABELS = [
  [/VAV/i, "VAV box"],
  [/Fan Coil/i, "Fan coil unit"],
  [/MotorizedFireSmokeDamper|MFSD/i, "Motorised fire and smoke damper"],
  [/MotorizedSmokeDamper|_MSD_/i, "Motorised smoke damper"],
  [/FireDamper|_FD_/i, "Fire damper"],
  [/VolumeDamper|_VD_/i, "Volume damper"],
  [/SoundAttenuator/i, "Sound attenuator"],
  [/FAN_Jet/i, "Jet fan"],
  [/FAN_Axial|Axial/i, "Axial fan"],
  [/Thermostat/i, "Thermostat"],
  [/Heat_Exchanger|Heat Exchanger/i, "Plate heat exchanger"],
  [/Boiler/i, "Hot water boiler"],
  [/BoosterSet/i, "Booster pump set"],
  [/Pump/i, "Pump"],
  [/Compressor/i, "Air compressor"],
  [/Oil Fill/i, "Oil fill cabinet"],
  [/Linear_?Slot/i, "Linear slot diffuser"],
  [/Perfore?ated/i, "Perforated ceiling diffuser"],
  [/Linear_Register|Register/i, "Grille"],
  [/AT_DIFFUSER_Rectangular_Ceiling|Ceiling_Ducted/i, "Ceiling diffuser"],
  [/Bell Mouth/i, "Bell mouth"],
  [/Valve_Ball/i, "Ball valve"],
  [/Balancing/i, "Balancing valve"],
  [/Valve_Gate|GateValve/i, "Gate valve"],
  [/Valve_Float/i, "Float valve"],
  [/Valve_Check|CheckValve/i, "Check valve"],
  [/Valve|VALVE/i, "Valve"],
  [/WaterHammer/i, "Water hammer arrestor"],
  [/AAV/i, "Air admittance valve"],
  [/CLeanOut|CleanOut/i, "Floor cleanout"],
  [/RoofDrain/i, "Roof drain"],
  [/TrenchDrain/i, "Trench drain"],
  [/FloorSink/i, "Floor sink"],
  [/FLOOR DRAIN|FloorDrain|FD-\d|_FD-/i, "Floor drain"],
  [/Inspection_Chamber/i, "Inspection chamber"],
  [/Hosebib/i, "Hose bib"],
  [/Spout/i, "Rainwater spout"],
  [/Cover/i, "Drain cover"],
  [/Rectangular Duct/i, "Rectangular duct"],
  [/Round Duct/i, "Round duct"],
  [/uPVC/i, "uPVC pipe"],
  [/Black Steel/i, "Black steel pipe"],
  [/PPR/i, "PPR pipe"],
  [/Elbow|Bend/i, "Elbow"],
  [/Tee|Branch|Take ?Off|Shoe/i, "Branch"],
  [/Cross/i, "Cross"],
  [/Taper|Reduc|Transition|Transformation/i, "Transition"],
  [/Cap|BlankEnd/i, "End cap"],
  [/Union|Coupling/i, "Coupling"],
  // Pneumatic tubes, waste and stores (MI-0002)
  [/END USER STATION/i, "Pneumatic tube station"],
  [/Diverter/i, "Pneumatic tube diverter"],
  [/Blower/i, "Pneumatic tube blower"],
  [/Transfer Unit/i, "Pneumatic tube transfer unit"],
  [/Waste_Chute|Waste Chute/i, "Waste chute"],
  [/Wheelie/i, "Waste bin"],
  [/Hazard/i, "Hazardous waste cabinet"],
  [/Sorter/i, "Waste sorter"],
  [/CUBIC YARD|Compactor/i, "Waste compactor"],
  [/Pallet_Racks|Pallet Racks/i, "Pallet racking"],
  [/Pallet/i, "Pallet"],
  [/Long Span Shel/i, "Long-span shelving"],
  // Kitchen (MI-0001): the families carry codes, only the clear ones get a name
  [/Basic Wall|Blockwork/i, "Partition"],
  [/Arctic_Door|Cooler|FRZ|Freezer/i, "Cold room"],
  [/OVEN/i, "Oven"],
  [/_FRY|Fryer/i, "Fryer"],
  [/Cart/i, "Trolley"],
  [/_SH_|Shel/i, "Shelving"],
  [/_RA_|Rack/i, "Rack"],
  [/_FT_|Trough/i, "Floor trough"],
  [/_DS_|Dish/i, "Dishwasher"],
  [/_TD_|_SS_|Sink/i, "Sink"],
  [/_HC_|Heated/i, "Heated cabinet"],
  [/_POS_|Cash/i, "Checkout"],
  [/_IB_|Ice/i, "Ice bin"],
  [/_WT_|_MT_|_TS_|Table/i, "Work table"],
];
/** Labels of the fire, medical gas, electrical and low current families, checked before LABELS. */
const DISCIPLINE_LABELS = {
  fire: [
    [/SK_SP_.*Upright/i, "Upright sprinkler"],
    [/SK_SP_.*SideWall/i, "Sidewall sprinkler"],
    [/SK_SP_.*Dry/i, "Dry pendent sprinkler"],
    [/SK_SP_|Sprinkler/i, "Pendent sprinkler"],
    [/FHC/i, "Fire hose cabinet"],
    [/PortableWall|Extinguisher|_FE\d/i, "Fire extinguisher"],
    [/Sectional_Tank/i, "Sectional water tank"],
    [/NOVEC/i, "Clean agent cylinder"],
    [/Clean-Agent-ReleasePanel/i, "Clean agent release panel"],
    [/ZoneControl/i, "Zone control valve"],
    [/OS&Y/i, "OS&Y gate valve"],
    [/Butterfly/i, "Butterfly valve"],
    [/Pressure Regulating/i, "Pressure regulating valve"],
    [/Anti_Vortex/i, "Anti-vortex plate"],
    [/ConcretePad/i, "Plinth"],
    [/Black Steel/i, "Black steel pipe"],
  ],
  medgas: [
    [/OXYGEN OUTLET/i, "Oxygen outlet"],
    [/VACUUM INLET/i, "Vacuum inlet"],
    [/MEDICAL AIR OUTLET/i, "Medical air outlet"],
    [/N2?0 OUTLET|N2O OUTLET/i, "Nitrous oxide outlet"],
    [/WAGD/i, "Gas scavenging inlet"],
    [/AVSU/i, "Zone valve box"],
    [/Cylinder_Rack|Cylinder Rack/i, "Cylinder rack"],
    [/Cylinder/i, "Gas cylinder"],
    [/Manifold/i, "Changeover manifold"],
    [/Medical Compressor/i, "Medical air compressor"],
    [/Vaporizer/i, "Oxygen vaporiser"],
    [/Oxygen Tank/i, "Liquid oxygen tank"],
    [/Vacuum_System/i, "Vacuum plant"],
    [/AGSS/i, "Scavenging pump set"],
    [/Dryer/i, "Air dryer"],
    [/Air Reciever|Receiver/i, "Air receiver"],
    [/alarm panel/i, "Gas alarm panel"],
    [/CONTROL PANEL/i, "Oxygen control panel"],
    [/Copper/i, "Copper pipe"],
  ],
  electrical: [
    [/Cable Tray/i, "Cable tray"],
    [/Tray_.*Bend/i, "Tray bend"],
    [/Tray_.*Tee/i, "Tray tee"],
    [/Tray_.*Cross/i, "Tray cross"],
    [/Tray_.*Reduc|Tray_.*Transition/i, "Tray reducer"],
    [/FloorBox/i, "Floor box"],
    [/Disconnect/i, "Isolator"],
    [/Panel/i, "Distribution panel"],
    [/SO_|Socket|Outlet/i, "Socket outlet"],
  ],
  lowcurrent: [
    [/Multicriteria/i, "Multi-sensor detector"],
    [/DUCT DETECTOR/i, "Duct smoke detector"],
    [/Smoke_Detector/i, "Smoke detector"],
    [/Speaker_with_Strobe/i, "Speaker strobe"],
    [/Strobe_Only/i, "Strobe"],
    [/Manual_Call_Point/i, "Manual call point"],
    [/FAS_SPEAKER|SPEAKER_ONLY/i, "Evacuation speaker"],
    [/Modules/i, "Fire alarm module"],
    [/WAP/i, "Wi-Fi access point"],
    [/SCS_DO/i, "Data outlet"],
    [/Radio_Antenna/i, "Radio antenna"],
    [/CCTV/i, "CCTV camera"],
    [/Card_Reader/i, "Card reader"],
    [/Electric_Lock/i, "Electric lock"],
    [/ACS_/i, "Door contact"],
    [/PAS_Speaker/i, "PA speaker"],
    [/Clock/i, "Wall clock"],
    [/PAGING/i, "Paging station"],
    [/DISPLAY/i, "Video wall"],
    [/Parking-Sensor_Indicator/i, "Bay indicator"],
    [/Car-Parking-Sensor/i, "Bay sensor"],
    [/Ladder/i, "Ladder tray"],
    [/Channel|Covered|Cable Tray|CTF_/i, "ELV cable tray"],
  ],
};

const FALLBACK = {
  segment: "Pipe",
  fitting: "Fitting",
  terminal: "Terminal",
  valve: "Valve",
  equipment: "Equipment",
};

/** Label and detail of an element from its family:type name (nothing else from it leaves). */
function labelOf(name, type, discipline) {
  const n = name ?? "";
  let label = (DISCIPLINE_LABELS[discipline] ?? []).find(([re]) => re.test(n))?.[1];
  label ??= LABELS.find(([re]) => re.test(n))?.[1];
  if (!label) label = discipline === "kitchen" ? "Kitchen equipment" : FALLBACK[type];
  const details = [];
  // Type marks: FCU-02, VAV-1, SLD-2, SCD-1, RLD-2, ER-1, RR-8 ...
  const mark = n.match(/\b(FCU|VAV|SLD|SCD|RLD|ELD|ECD|RCD|SR|ER|RR|PSCD|SFD|RD|FD|FHC)-\d+\b/);
  if (mark) details.push(mark[0]);
  if (discipline === "electrical") {
    const tier = n.match(/LV-(Normal|Essential|LifeSafety)/i)?.[1];
    if (tier) details.push(tier === "LifeSafety" ? "Life safety" : tier);
  }
  const flow = n.match(/(\d+(?:\.\d+)?)\s*L\/s/i);
  if (flow) details.push(`${flow[1]} L/s`);
  const kw = n.match(/(\d+(?:\.\d+)?)\s*kW/i);
  if (kw && /Fan Coil/i.test(n)) details.push(`${kw[1]} kW`);
  const mm = n.match(/:(?:\\X\\D8\s*)?(\d{2,3})\s*mm\b/i);
  if (mm && (type === "valve" || type === "terminal")) details.push(`DN ${mm[1]}`);
  return { label, detail: details.join(" · ") };
}

/* ------------------------------------------------------------------ */
/* Frame and levels                                                   */
/* ------------------------------------------------------------------ */

const frame = JSON.parse(readFileSync(path.join(ROOT, "tools/ifc/frame.json"), "utf8"));
const A = (-frame.angle * Math.PI) / 180;
const cosA = Math.cos(A);
const sinA = Math.sin(A);

const modelTs = readFileSync(path.join(ROOT, "lib/hospitalModel.ts"), "utf8");
const MODEL_LEVELS = JSON.parse(modelTs.match(/MODEL_LEVELS[^=]*= (\[[\s\S]*?\n\]);/)[1]);
const MODEL_ROOF = JSON.parse(modelTs.match(/MODEL_ROOF = (\{[\s\S]*?\n\});/)[1]);
const MODEL_CORES = JSON.parse(modelTs.match(/MODEL_CORES[^=]*= (\[[\s\S]*?\n\]);/)[1]);
/** Level ids bottom to top, then the roof. */
const LEVEL_IDS = [...MODEL_LEVELS.map((l) => l.id), "roof"];
const LEVEL_Y = [...MODEL_LEVELS.map((l) => l.elevation), MODEL_ROOF.elevation];
/** An element sitting just under a floor finish (drains, gullies) still belongs to that floor. */
const BELOW_FINISH = 0.25;
function levelOf(y) {
  for (let i = LEVEL_Y.length - 1; i > 0; i--) if (y >= LEVEL_Y[i] - BELOW_FINISH) return i;
  return 0;
}
const CORE_CENTRES = MODEL_CORES.map((r) => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]);

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                   */
/* ------------------------------------------------------------------ */

const WELD = 0.0005;

/** Merge coincident vertices (0.5 mm) and drop degenerate triangles. */
function weld(pos, idx) {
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
    const qx = Math.round((pos[v * 3] - x0) / WELD);
    const qy = Math.round((pos[v * 3 + 1] - y0) / WELD);
    const qz = Math.round((pos[v * 3 + 2] - z0) / WELD);
    const key = qx * 17179869184 + qy * 131072 + qz;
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

const sub = (p, a, b) => [p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]];
const len3 = (v) => Math.hypot(v[0], v[1], v[2]);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale3 = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const norm3 = (v) => scale3(v, 1 / (len3(v) || 1));

/**
 * A straight segment as a primitive: a box (8 corners) or a cylinder (two rings). Returns null when
 * the shape is neither (the segment then goes into the level's mesh like a fitting).
 */
function primitiveOf({ pos, idx }) {
  const n = pos.length / 3;
  if (n === 8 && idx.length === 36) return boxOf(pos);
  if (n >= 16 && n % 2 === 0) return cylinderOf(pos, idx);
  return null;
}

function boxOf(pos) {
  const c = [0, 0, 0];
  for (let v = 0; v < 8; v++) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / 8;
  const others = [];
  for (let v = 1; v < 8; v++) others.push(sub(pos, v, 0));
  others.sort((a, b) => len3(a) - len3(b));
  const edges = [];
  for (const e of others) {
    if (edges.every((f) => Math.abs(dot3(norm3(e), norm3(f))) < 0.01)) edges.push(e);
    if (edges.length === 3) break;
  }
  if (edges.length < 3) return null;
  edges.sort((a, b) => len3(b) - len3(a));
  const run = edges[0];
  // Width: the more horizontal of the other two (a riser's: the longer).
  let [w, h] = [edges[1], edges[2]];
  const vertical = Math.abs(run[1]) > 0.7 * len3(run);
  if (vertical ? len3(h) > len3(w) : Math.abs(norm3(h)[1]) < Math.abs(norm3(w)[1])) [w, h] = [h, w];
  return { shape: 0, c, run, w, h: len3(h) };
}

function cylinderOf(pos, idx) {
  // The axis: the edge direction shared by most triangle edges (the sides' long edges).
  const dirs = [];
  for (let t = 0; t < idx.length; t += 3) {
    for (const [a, b] of [
      [idx[t], idx[t + 1]],
      [idx[t + 1], idx[t + 2]],
      [idx[t + 2], idx[t]],
    ]) {
      let d = norm3(sub(pos, a, b));
      if (d[0] < -1e-6 || (Math.abs(d[0]) <= 1e-6 && (d[1] < -1e-6 || (Math.abs(d[1]) <= 1e-6 && d[2] < 0)))) d = scale3(d, -1);
      const hit = dirs.find((x) => dot3(x.d, d) > 0.99995);
      if (hit) hit.n++;
      else dirs.push({ d, n: 1 });
    }
  }
  dirs.sort((a, b) => b.n - a.n);
  const n = pos.length / 3;
  const c = [0, 0, 0];
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / n;
  // That direction is only near the axis (a long pipe's quad diagonals fall in the same bucket):
  // refine it from the centroids of the two end rings.
  const rough = dirs[0].d;
  const ends = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let v = 0; v < n; v++) {
    const r = [pos[v * 3] - c[0], pos[v * 3 + 1] - c[1], pos[v * 3 + 2] - c[2]];
    const e = ends[dot3(r, rough) < 0 ? 0 : 1];
    e[0] += pos[v * 3];
    e[1] += pos[v * 3 + 1];
    e[2] += pos[v * 3 + 2];
    e[3]++;
  }
  if (!ends[0][3] || !ends[1][3]) return null;
  const axis = norm3([0, 1, 2].map((k) => ends[1][k] / ends[1][3] - ends[0][k] / ends[0][3]));
  let tMin = Infinity,
    tMax = -Infinity;
  const radii = [];
  for (let v = 0; v < n; v++) {
    const r = [pos[v * 3] - c[0], pos[v * 3 + 1] - c[1], pos[v * 3 + 2] - c[2]];
    const t = dot3(r, axis);
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
    radii.push(len3([r[0] - axis[0] * t, r[1] - axis[1] * t, r[2] - axis[2] * t]));
  }
  const rMean = radii.reduce((a, b) => a + b, 0) / n;
  // Not a cylinder: radii spread, or the ends are not two rings.
  // web-ifc tessellates some long pipes as slightly lopsided rings (a few % off round).
  if (radii.some((r) => Math.abs(r - rMean) > Math.max(0.003, rMean * 0.06))) return null;
  const mid = (tMin + tMax) / 2;
  const centre = [c[0] + axis[0] * mid, c[1] + axis[1] * mid, c[2] + axis[2] * mid];
  const length = tMax - tMin;
  // Any perpendicular for the width vector (the cross-section is round).
  const ref = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const perp = norm3([
    axis[1] * ref[2] - axis[2] * ref[1],
    axis[2] * ref[0] - axis[0] * ref[2],
    axis[0] * ref[1] - axis[1] * ref[0],
  ]);
  return { shape: 1, c: centre, run: scale3(axis, length), w: scale3(perp, rMean * 2), h: 0 };
}

/**
 * A cable tray (a channel or ladder, not a plain box) as a box primitive: its principal axis is the
 * run, the width lies across it horizontally (a riser's: its wider side), the height is what is left.
 */
function orientedBoxOf(pos) {
  const n = pos.length / 3;
  const c = [0, 0, 0];
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / n;
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let v = 0; v < n; v++) {
    const d = [pos[v * 3] - c[0], pos[v * 3 + 1] - c[1], pos[v * 3 + 2] - c[2]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i * 3 + j] += d[i] * d[j];
  }
  // Principal axis by power iteration.
  let a = [1, 0.3, 0.7];
  for (let it = 0; it < 40; it++) {
    a = norm3([0, 1, 2].map((i) => cov[i * 3] * a[0] + cov[i * 3 + 1] * a[1] + cov[i * 3 + 2] * a[2]));
  }
  const vertical = Math.abs(a[1]) > 0.7;
  let w = vertical ? [1, 0, 0] : norm3([-a[2], 0, a[0]]);
  if (vertical) {
    // A riser: the wider of the two horizontal directions.
    const spread = (dir) => {
      let lo = Infinity,
        hi = -Infinity;
      for (let v = 0; v < n; v++) {
        const t = (pos[v * 3] - c[0]) * dir[0] + (pos[v * 3 + 1] - c[1]) * dir[1] + (pos[v * 3 + 2] - c[2]) * dir[2];
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
      }
      return hi - lo;
    };
    w = spread([1, 0, 0]) >= spread([0, 0, 1]) ? [1, 0, 0] : [0, 0, 1];
  }
  const h = norm3([a[1] * w[2] - a[2] * w[1], a[2] * w[0] - a[0] * w[2], a[0] * w[1] - a[1] * w[0]]);
  const ext = [a, w, h].map((dir) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let v = 0; v < n; v++) {
      const t = (pos[v * 3] - c[0]) * dir[0] + (pos[v * 3 + 1] - c[1]) * dir[1] + (pos[v * 3 + 2] - c[2]) * dir[2];
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    return [lo, hi];
  });
  const mid = ext.map(([lo, hi]) => (lo + hi) / 2);
  const centre = [0, 1, 2].map((k) => c[k] + a[k] * mid[0] + w[k] * mid[1] + h[k] * mid[2]);
  const [L, W, H] = ext.map(([lo, hi]) => hi - lo);
  // Not a straight channel (a bend, a junction box, a whole assembly): kept as a mesh.
  if (L < 0.05 || W > 2.5 || H > 2.5) return null;
  return { shape: 0, c: centre, run: scale3(a, L), w: scale3(w, W), h: H };
}

/** Elements smaller than this (diagonal, m) are detail: small fittings and valves, loaded close up. */
const DETAIL = 0.25;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const diagOf = (b) => Math.hypot(b[1] - b[0], b[3] - b[2], b[5] - b[4]);

/**
 * Error-bounded simplification (absolute metres). Fittings keep their open rims where ducts meet
 * them; small pipe fittings may move theirs a few millimetres (the pipes are drawn on their own).
 */
function simplify(mesh, kind) {
  const diag = diagOf(bboxOf(mesh.pos));
  let tol;
  let flags;
  if (kind === "equipment") {
    tol = clamp(diag * 0.015, 0.002, 0.03);
    flags = ["ErrorAbsolute", "Prune"];
  } else if (diag < DETAIL) {
    tol = clamp(diag * 0.05, 0.0015, 0.006);
    flags = ["ErrorAbsolute"];
  } else {
    tol = clamp(diag * 0.02, 0.0015, 0.012);
    flags = ["ErrorAbsolute", "LockBorder"];
  }
  const [idx] = MeshoptSimplifier.simplify(mesh.idx, mesh.pos, 3, 0, tol, flags);
  if (idx.length === 0) return null;
  // Compact the vertices the simplified triangles still use.
  const remap = new Int32Array(mesh.pos.length / 3).fill(-1);
  const out = [];
  const tris = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let r = remap[idx[i]];
    if (r < 0) {
      r = remap[idx[i]] = out.length / 3;
      out.push(mesh.pos[idx[i] * 3], mesh.pos[idx[i] * 3 + 1], mesh.pos[idx[i] * 3 + 2]);
    }
    tris[i] = r;
  }
  return { pos: new Float32Array(out), idx: tris };
}

function bboxOf(pos) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    b[0] = Math.min(b[0], pos[i]);
    b[1] = Math.max(b[1], pos[i]);
    b[2] = Math.min(b[2], pos[i + 1]);
    b[3] = Math.max(b[3], pos[i + 1]);
    b[4] = Math.min(b[4], pos[i + 2]);
    b[5] = Math.max(b[5], pos[i + 2]);
  }
  return b;
}

/**
 * Normals that stay smooth across a curved surface and break at hard edges (crease 40°):
 * each corner averages the faces round its vertex that are within the crease of its own face.
 */
function creaseNormals({ pos, idx }) {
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
  return { pos: outPos, nor: outNor, idx: outIdx };
}

/* ------------------------------------------------------------------ */
/* Stage 1: parse one model                                           */
/* ------------------------------------------------------------------ */

function toSite(m, x, y, z, out, o) {
  const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const rx = wx * cosA - wz * sinA;
  const rz = wx * sinA + wz * cosA;
  out[o] = -rx - frame.ox;
  out[o + 1] = wy - frame.baseY + frame.finishOffset;
  out[o + 2] = -rz - frame.oz;
}

async function parse(src) {
  const cacheFile = path.join(CACHE, `mep-${src.key}.v8`);
  const st = statSync(src.file);
  const stamp = `${PARSE_VERSION}:${st.size}:${st.mtimeMs}:${frame.angle}`;
  if (!fresh && existsSync(cacheFile)) {
    const cached = v8.deserialize(readFileSync(cacheFile));
    if (cached.stamp === stamp) {
      console.log(`${src.key}: cached (${cached.elements.length} elements)`);
      return cached;
    }
  }
  const t0 = Date.now();
  const api = new WebIFC.IfcAPI();
  await api.Init();
  const buf = readFileSync(src.file);
  const model = api.OpenModel(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), { COORDINATE_TO_ORIGIN: false });

  const typeCodes = Object.keys(TYPES).map((t) => WebIFC[t]);
  const typeOf = new Map();
  for (const t of Object.keys(TYPES)) {
    // The structural walls of the other models are not services (the kitchen's cold room partitions are).
    if (t === "IFCWALLSTANDARDCASE" && src.discipline !== "kitchen") continue;
    for (const id of api.GetLineIDsWithType(model, WebIFC[t])) typeOf.set(id, TYPES[t]);
  }

  const systemOf = new Map();
  for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELASSIGNSTOGROUP)) {
    const rel = api.GetLine(model, id);
    const group = api.GetLine(model, rel.RelatingGroup.value);
    if (api.GetLineType(model, group.expressID) !== WebIFC.IFCSYSTEM) continue;
    const name = group.Name?.value ?? null;
    for (const o of rel.RelatedObjects) if (!systemOf.has(o.value)) systemOf.set(o.value, name);
  }

  // Connectivity: element ↔ port ↔ port ↔ element.
  const elementOfPort = new Map();
  for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELCONNECTSPORTTOELEMENT)) {
    const rel = api.GetLine(model, id);
    elementOfPort.set(rel.RelatingPort.value, rel.RelatedElement.value);
  }
  const links = [];
  for (const id of api.GetLineIDsWithType(model, WebIFC.IFCRELCONNECTSPORTS)) {
    const rel = api.GetLine(model, id);
    const a = elementOfPort.get(rel.RelatingPort.value);
    const b = elementOfPort.get(rel.RelatedPort.value);
    if (a && b && a !== b) links.push(a, b);
  }
  console.log(`${src.key}: opened, ${typeOf.size} elements, ${systemOf.size} in systems, ${links.length / 2} links (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  const elements = [];
  let inTris = 0;
  let outTris = 0;
  let prims = 0;
  const tmp = new Float64Array(3);
  api.StreamAllMeshesWithTypes(model, typeCodes, (mesh) => {
    const id = mesh.expressID;
    const type = typeOf.get(id);
    if (!type) return;
    const positions = [];
    const indices = [];
    for (let g = 0; g < mesh.geometries.size(); g++) {
      const pg = mesh.geometries.get(g);
      const geom = api.GetGeometry(model, pg.geometryExpressID);
      const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
      const ix = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
      const m = pg.flatTransformation;
      const base = positions.length / 3;
      for (let i = 0; i < v.length; i += 6) {
        toSite(m, v[i], v[i + 1], v[i + 2], tmp, 0);
        positions.push(tmp[0], tmp[1], tmp[2]);
      }
      for (let i = 0; i < ix.length; i++) indices.push(base + ix[i]);
      geom.delete();
    }
    if (indices.length < 3) return;
    inTris += indices.length / 3;
    const welded = weld(positions, indices);
    if (welded.idx.length < 3) return;
    const line = api.GetLine(model, id);
    const name = line.Name?.value ?? "";
    if (SKIP.test(name)) return;
    const bbox = bboxOf(welded.pos);
    const el = { id, type, name, system: systemOf.get(id) ?? null, bbox, prim: null, mesh: null };
    if (type === "segment") {
      el.prim = primitiveOf(welded);
      // Cable trays are channels and ladders: drawn as boxes like the ducts.
      if (!el.prim && (src.discipline === "electrical" || src.discipline === "lowcurrent")) el.prim = orientedBoxOf(welded.pos);
    }
    if (el.prim) prims++;
    else {
      el.mesh = simplify(welded, type) ?? null;
      if (!el.mesh) return;
      outTris += el.mesh.idx.length / 3;
    }
    elements.push(el);
  });
  api.CloseModel(model);
  const result = { stamp, key: src.key, elements, links: Int32Array.from(links) };
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cacheFile, v8.serialize(result));
  console.log(
    `${src.key}: ${elements.length} elements, ${prims} as primitives, meshes ${inTris} → ${outTris} triangles (${((Date.now() - t0) / 1000).toFixed(0)} s)`,
  );
  return result;
}

/* ------------------------------------------------------------------ */
/* Stage 2: assemble                                                  */
/* ------------------------------------------------------------------ */

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

/** Every .ifc under the source folder (the client's export puts each discipline in its own folder). */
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
const files = findFiles(SRC_DIR);
const parsed = [];
for (const s of SOURCES) {
  const f = files.find((p) => s.match.test(path.basename(p)));
  if (!f) {
    console.warn(`${s.key}: no model under ${path.relative(ROOT, SRC_DIR)}, skipped`);
    continue;
  }
  parsed.push({ src: s, data: await parse({ ...s, file: f }) });
}

/** Global system instances ("SAD 575" of the HVAC model), for highlighting a whole system. */
const instances = [];
const instanceIndex = new Map();
function instanceOf(key, name) {
  if (!name) return 0xffff;
  const k = `${key}:${name}`;
  if (!instanceIndex.has(k)) {
    instanceIndex.set(k, instances.length);
    instances.push(name);
  }
  return instanceIndex.get(k);
}

/** Every element of the building, with its level, group, label and graph neighbours. */
const all = [];
for (const { src, data } of parsed) {
  const local = new Map();
  for (const el of data.elements) {
    const code = codeOf(el.system);
    const groupId =
      groupByName(src.discipline, el.type, el.name) ?? ((code && CODE_GROUP[src.discipline][code]) || DEFAULT_GROUP[src.discipline]);
    const isDuct = /Duct/i.test(el.name);
    const isTray = src.discipline === "electrical" || src.discipline === "lowcurrent";
    const kind = el.type === "segment" ? (isTray ? KIND.tray : isDuct ? KIND.duct : KIND.pipe) : KIND[el.type];
    const cy = (el.bbox[2] + el.bbox[3]) / 2;
    const { label, detail } = labelOf(el.name, el.type, src.discipline);
    const rec = {
      ...el,
      source: src.key,
      kind,
      group: GROUP_INDEX.get(groupId),
      level: levelOf(cy),
      label,
      detail,
      inst: instanceOf(src.key, el.system),
      nbrs: [],
      length: el.prim ? len3(el.prim.run) : 0,
      order: 0,
    };
    local.set(el.id, rec);
    all.push(rec);
  }
  for (let i = 0; i < data.links.length; i += 2) {
    const a = local.get(data.links[i]);
    const b = local.get(data.links[i + 1]);
    if (a && b) {
      a.nbrs.push(b);
      b.nbrs.push(a);
    }
  }
}
console.log(`assembled ${all.length} elements, ${instances.length} systems`);

/*
 * Runs through several levels (risers modelled roof to basement as one segment) are cut at every
 * level they cross, so each storey carries its own piece (and lifts away with it).
 */
{
  const cuts = LEVEL_Y.slice(1);
  let split = 0;
  for (const el of [...all]) {
    const p = el.prim;
    if (!p) continue;
    const ya = p.c[1] - p.run[1] / 2;
    const yb = p.c[1] + p.run[1] / 2;
    const lo = Math.min(ya, yb);
    const hi = Math.max(ya, yb);
    const crosses = cuts.filter((y) => y > lo + 0.3 && y < hi - 0.3);
    if (!crosses.length) continue;
    split++;
    // Along the run: point(t) = c + run · t, t in [-0.5, 0.5].
    const ts = [-0.5, ...crosses.map((y) => (y - p.c[1]) / p.run[1]).sort((a, b) => a - b), 0.5];
    for (let k = 0; k + 1 < ts.length; k++) {
      const mid = (ts[k] + ts[k + 1]) / 2;
      const span = ts[k + 1] - ts[k];
      const prim = { ...p, c: p.c.map((v, i) => v + p.run[i] * mid), run: scale3(p.run, span) };
      const piece = k === 0 ? el : { ...el };
      piece.prim = prim;
      piece.length = len3(prim.run);
      piece.level = levelOf(prim.c[1]);
      if (k > 0) all.push(piece);
    }
  }
  console.log(`split ${split} runs through several levels → ${all.length} elements`);
}

/*
 * Very long straight runs (a 70 m tray down a corridor) are cut into equal pieces of at most
 * MAX_RUN, so every run fits runs.bin's 16-bit encoding (2 mm steps).
 */
{
  const MAX_RUN = 60;
  let split = 0;
  const wide = all.filter((el) => el.prim && el.prim.shape === 0 && (len3(el.prim.w) > 2.5 || el.prim.h > 2.5)).length;
  if (wide) console.log(`warning: ${wide} box runs wider than 2.5 m`);
  for (const el of [...all]) {
    const p = el.prim;
    if (!p) continue;
    const L = len3(p.run);
    if (L <= MAX_RUN) continue;
    split++;
    const n = Math.ceil(L / MAX_RUN);
    for (let k = 0; k < n; k++) {
      const mid = -0.5 + (k + 0.5) / n;
      const prim = { ...p, c: p.c.map((v, i) => v + p.run[i] * mid), run: scale3(p.run, 1 / n) };
      const piece = k === 0 ? el : { ...el };
      piece.prim = prim;
      piece.length = len3(prim.run);
      piece.level = levelOf(prim.c[1]);
      if (k > 0) all.push(piece);
    }
  }
  console.log(`split ${split} runs longer than ${MAX_RUN} m → ${all.length} elements`);
}

/* Reveal order: distance along the network from where the level's services come in (risers). */
const byLevel = LEVEL_IDS.map(() => []);
for (const el of all) byLevel[el.level].push(el);

const centreOf = (el) => [(el.bbox[0] + el.bbox[1]) / 2, (el.bbox[2] + el.bbox[3]) / 2, (el.bbox[4] + el.bbox[5]) / 2];
const coreDistance = (el) => {
  const [x, , z] = centreOf(el);
  return Math.min(...CORE_CENTRES.map(([cx, cz]) => Math.hypot(x - cx, z - cz)));
};
const step = (el) => Math.max(0.3, el.length);

for (let li = 0; li < byLevel.length; li++) {
  const els = byLevel[li];
  const dist = new Map();
  // Min-heap of [distance, element].
  const heap = [];
  const push = (d, el) => {
    heap.push([d, el]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const run = () => {
    while (heap.length) {
      const [d, el] = pop();
      if (dist.has(el)) continue;
      dist.set(el, d);
      for (const n of el.nbrs) if (n.level === li && !dist.has(n)) push(d + (step(el) + step(n)) / 2, n);
    }
  };
  // Sources: where the network leaves the level (risers, drops), or runs vertically.
  for (const el of els) {
    const vertical = el.prim && Math.abs(el.prim.run[1]) > 0.7 * len3(el.prim.run);
    if (vertical || el.nbrs.some((n) => n.level !== li)) push(0, el);
  }
  run();
  // Whatever is still unreached (separate networks, equipment): from its point nearest a core.
  const rest = els.filter((el) => !dist.has(el)).sort((a, b) => coreDistance(a) - coreDistance(b));
  for (const el of rest) {
    if (dist.has(el)) continue;
    push(coreDistance(el) * 0.8, el);
    run();
  }
  const ds = [...dist.values()].sort((a, b) => a - b);
  const cap = ds[Math.floor(ds.length * 0.98)] || 1;
  for (const el of els) el.order = Math.min(1, (dist.get(el) ?? cap) / cap);
}

/* ------------------------------------------------------------------ */
/* runs.bin                                                           */
/* ------------------------------------------------------------------ */

const RUN_STRIDE = 28;
const runs = all.filter((el) => el.prim);
const runOrder = (a, b) => a.level - b.level || a.order - b.order;
runs.sort(runOrder);
// Quantisation: centres in a box round the building, vectors in millimetres.
const rb = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
for (const r of runs) {
  for (let k = 0; k < 3; k++) {
    rb[k * 2] = Math.min(rb[k * 2], r.prim.c[k]);
    rb[k * 2 + 1] = Math.max(rb[k * 2 + 1], r.prim.c[k]);
  }
}
const ORIGIN = [0, 1, 2].map((k) => Math.round((rb[k * 2] + rb[k * 2 + 1]) / 2));
const half = Math.max(...[0, 1, 2].map((k) => Math.max(rb[k * 2 + 1] - ORIGIN[k], ORIGIN[k] - rb[k * 2])));
const POS_SCALE = Math.floor(32000 / half);
const runBuf = new ArrayBuffer(runs.length * RUN_STRIDE);
const dv = new DataView(runBuf);
const i16 = (v, what) => {
  const r = Math.round(v);
  if (r < -32768 || r > 32767) throw new Error(`${what} out of range: ${v}`);
  return r;
};
runs.forEach((r, i) => {
  const o = i * RUN_STRIDE;
  const p = r.prim;
  for (let k = 0; k < 3; k++) {
    dv.setInt16(o + k * 2, i16((p.c[k] - ORIGIN[k]) * POS_SCALE, "centre"), true);
    dv.setInt16(o + 6 + k * 2, i16(p.run[k] * 500, "run"), true);
    dv.setInt16(o + 12 + k * 2, i16(p.w[k] * 1000, "width"), true);
  }
  dv.setUint16(o + 18, Math.round(p.h * 1000), true);
  dv.setUint8(o + 20, r.group);
  dv.setUint8(o + 21, p.shape);
  dv.setUint16(o + 22, Math.round(r.order * 65535), true);
  dv.setUint16(o + 24, r.inst, true);
  dv.setUint8(o + 26, r.level);
  dv.setUint8(o + 27, 0);
});
const runBytes = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(runBuf), runs.length, RUN_STRIDE);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(path.join(OUT_DIR, "runs.bin"), runBytes);
const levelRuns = LEVEL_IDS.map(() => [0, 0]);
runs.forEach((r, i) => {
  const lr = levelRuns[r.level];
  if (lr[1] === 0) lr[0] = i;
  lr[1]++;
});
console.log(`runs.bin: ${runs.length} runs, ${(runBuf.byteLength / 1e6).toFixed(1)} MB → ${(runBytes.length / 1e6).toFixed(2)} MB`);

/* ------------------------------------------------------------------ */
/* Per level: GLB (meshes) and JSON (element table)                   */
/* ------------------------------------------------------------------ */

const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
});
const sizeOf = (el) => {
  if (!el.prim) return "";
  const w = Math.round(len3(el.prim.w) * 1000);
  if (el.prim.shape === 1) return `Ø ${w}`;
  const h = Math.round(el.prim.h * 1000);
  return `${w} × ${h}`;
};

const levelsOut = [];
let totalBytes = runBytes.length;
for (let li = 0; li < LEVEL_IDS.length; li++) {
  const id = LEVEL_IDS[li];
  const elevation = LEVEL_Y[li];
  const levelRunsList = runs.slice(levelRuns[li][0], levelRuns[li][0] + levelRuns[li][1]);
  const meshes = byLevel[li].filter((el) => !el.prim).sort((a, b) => a.order - b.order);
  const table = [...levelRunsList, ...meshes];
  if (table.length === 0) {
    levelsOut.push({ id, elements: 0, runs: [0, 0], triangles: 0, detail: 0, bytes: 0 });
    continue;
  }

  // GLBs, positions relative to the level's floor finish: the main one (terminals, equipment,
  // fittings of ducts and large pipes) and the detail (small fittings and valves, loaded close up).
  const glb = { main: 0, detail: 0 };
  const tris = { main: 0, detail: 0 };
  for (const part of ["main", "detail"]) {
    const P = [];
    const N = [];
    const E = [];
    const I = [];
    meshes.forEach((el, k) => {
      if ((diagOf(el.bbox) < DETAIL) !== (part === "detail")) return;
      const element = levelRunsList.length + k;
      const { pos, nor, idx } = creaseNormals(el.mesh);
      const base = P.length / 3;
      for (let i = 0; i < pos.length; i += 3) {
        P.push(pos[i], pos[i + 1] - elevation, pos[i + 2]);
        E.push(element);
      }
      for (const n of nor) N.push(n);
      for (const i of idx) I.push(base + i);
    });
    const file = path.join(OUT_DIR, part === "main" ? `${id}.glb` : `${id}.detail.glb`);
    if (!I.length) {
      if (existsSync(file)) rmSync(file);
      continue;
    }
    tris[part] = I.length / 3;
    const doc = new Document();
    doc.createBuffer();
    const material = doc.createMaterial("mep").setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.5);
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(P)))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(N)))
      .setAttribute("_ELEMENT", doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(E)))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(I)))
      .setMaterial(material);
    const node = doc.createNode(id).setMesh(doc.createMesh(`mep-${id}-${part}`).addPrimitive(prim)).setTranslation([0, elevation, 0]);
    doc.createScene("mep").addChild(node);
    doc.getRoot().getAsset().generator = "morph tools/ifc/mep.mjs";
    // 16-bit positions: 1.4 mm over a 90 m plate, so a 20 mm fitting keeps its shape.
    await doc.transform(
      reorder({ encoder: MeshoptEncoder, target: "size" }),
      quantize({ pattern: /^(POSITION|NORMAL)$/, quantizePosition: 16, quantizeNormal: 10 }),
      meshopt({ encoder: MeshoptEncoder, level: "high" }),
    );
    await io.write(file, doc);
    glb[part] = statSync(file).size;
  }
  const triangles = tris.main;
  const glbBytes = glb.main + glb.detail;

  // JSON: columns, strings deduplicated.
  const labels = [];
  const labelIdx = new Map();
  const str = (s) => {
    if (!labelIdx.has(s)) {
      labelIdx.set(s, labels.length);
      labels.push(s);
    }
    return labelIdx.get(s);
  };
  const insts = {};
  const cols = { kind: [], group: [], label: [], detail: [], length: [], inst: [], order: [] };
  for (const el of table) {
    cols.kind.push(el.kind);
    cols.group.push(el.group);
    cols.label.push(str(el.label));
    cols.detail.push(str([sizeOf(el), el.detail].filter(Boolean).join(" · ")));
    cols.length.push(Math.round(el.length * 100));
    cols.inst.push(el.inst === 0xffff ? -1 : el.inst);
    cols.order.push(Math.round(el.order * 1000));
    if (el.inst !== 0xffff) insts[el.inst] = instances[el.inst];
  }
  const json = JSON.stringify({ id, runs: levelRunsList.length, strings: labels, systems: insts, ...cols });
  writeFileSync(path.join(OUT_DIR, `${id}.json`), json);
  totalBytes += glbBytes + json.length;

  levelsOut.push({ id, elements: table.length, runs: levelRuns[li], triangles, detail: tris.detail, bytes: glbBytes + json.length });
  console.log(
    `${id.padEnd(5)} ${String(table.length).padStart(6)} elements (${levelRunsList.length} runs), ${tris.main} + ${tris.detail} detail triangles, glb ${(glb.main / 1024).toFixed(0)} + ${(glb.detail / 1024).toFixed(0)} KB, json ${(json.length / 1024).toFixed(0)} KB`,
  );
}

/* ------------------------------------------------------------------ */
/* Quantities and the data file                                       */
/* ------------------------------------------------------------------ */

const quantities = LEVEL_IDS.map(() => ({}));
for (const el of all) {
  const q = (quantities[el.level][GROUPS[el.group].id] ??= { length: 0, items: 0 });
  if (el.prim) q.length += el.length;
  else if (el.kind === KIND.terminal || el.kind === KIND.valve || el.kind === KIND.equipment) q.items += 1;
}
const totals = { duct: 0, pipe: 0, tray: 0, terminal: 0, valve: 0, equipment: 0, fitting: 0, elements: all.length };
for (const el of all) {
  if (el.kind === KIND.duct) totals.duct += el.length;
  else if (el.kind === KIND.pipe) totals.pipe += el.length;
  else if (el.kind === KIND.tray) totals.tray += el.length;
  else if (el.kind === KIND.terminal) totals.terminal++;
  else if (el.kind === KIND.valve) totals.valve++;
  else if (el.kind === KIND.equipment) totals.equipment++;
  else totals.fitting++;
}
totals.duct = Math.round(totals.duct);
totals.pipe = Math.round(totals.pipe);
totals.tray = Math.round(totals.tray);

const ts = `/**
 * GENERATED by tools/ifc/mep.mjs from the MEP models (Revit IFC exports: HVAC, plumbing, kitchen,
 * pneumatic tubes and logistics, fire protection, medical gas, electrical, low current). Do not
 * edit: re-run the script instead. Same site frame as
 * lib/hospitalModel.ts (metres, Y up, ground floor finish at y = 0).
 */

export interface MepGroup {
  id: string;
  label: string;
  discipline: "hvac" | "plumbing" | "logistics" | "kitchen" | "fire" | "medgas" | "electrical" | "lowcurrent";
  color: string;
}

/** Service groups, in panel order (an element's group indexes this list). */
export const MEP_GROUPS: readonly MepGroup[] = ${JSON.stringify(GROUPS, null, 2)};

/** Element kinds (runs.bin and the level tables). */
export const MEP_KIND = ${JSON.stringify(KIND)} as const;

/** runs.bin: one record per straight duct or pipe, meshopt vertex codec. */
export const MEP_RUNS = {
  url: "/models/hospital/mep/runs.bin",
  count: ${runs.length},
  stride: ${RUN_STRIDE},
  /** Centre = origin + int16 / scale (m); run vector in 2 mm units; width vector and height in mm. */
  origin: ${JSON.stringify(ORIGIN)} as const,
  scale: ${POS_SCALE},
} as const;

export interface MepLevel {
  /** Level id (as LEVELS), or "roof". */
  id: string;
  /** Elements on the level (its table's length). */
  elements: number;
  /** [first, count] of the level's records in runs.bin (they open its table). */
  runs: readonly [number, number];
  /** Triangles in the level's main GLB (terminals, equipment, larger fittings); 0 = no GLB. */
  triangles: number;
  /** Triangles in its detail GLB (<id>.detail.glb: small fittings and valves); 0 = none. */
  detail: number;
}

/** Per level, bottom (B6) to top, then the roof: /models/hospital/mep/<id>.json, <id>.glb and <id>.detail.glb. */
export const MEP_LEVELS: readonly MepLevel[] = ${JSON.stringify(
  levelsOut.map(({ id, elements, runs: rr, triangles, detail }) => ({ id, elements, runs: rr, triangles, detail })),
)};

/** Measured from the models, per level index: length of straight runs (m) and items (terminals, valves, equipment) per group id. */
export const MEP_QUANTITIES: readonly Readonly<Record<string, { length: number; items: number }>>[] = ${JSON.stringify(
  quantities.map((q) => Object.fromEntries(Object.entries(q).map(([k, v]) => [k, { length: Math.round(v.length), items: v.items }]))),
)};

/** Whole building: duct and pipe length (m, straight runs), counts. */
export const MEP_TOTALS = ${JSON.stringify(totals)} as const;
`;
writeFileSync(OUT_TS, ts);
console.log(`totals: ${JSON.stringify(totals)}`);
console.log(`assets: ${(totalBytes / 1e6).toFixed(1)} MB in ${path.relative(ROOT, OUT_DIR)}; data → ${path.relative(ROOT, OUT_TS)}`);
