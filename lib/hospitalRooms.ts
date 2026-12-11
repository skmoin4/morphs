/**
 * Room data sheets for the detailed floors (P6 theatres, FL10 intensive care):
 * one sheet per room of the clinical layout, every value worked out from it.
 * Space from the room's footprint and the floor's clear height; air, gas and
 * power from the sample rules (lib/hospitalClinical.ts), air flows from the
 * volume. Also the downloads: the floor's room schedule (CSV) and a printable
 * A4 sheet per room (SVG).
 *
 * TODO(client): the layout is illustrative and the rules are samples (see
 * hospitalClinical.ts); the sheets follow them automatically once replaced.
 */
import { hospital } from "./content";
import { levelById, type LevelId } from "./hospital";
import {
  clinicalLayout,
  GASES,
  roomBays,
  roomOutlets,
  RULES,
  type Branch,
  type Gas,
  type Room,
  type RoomType,
} from "./hospitalClinical";
import { floorContext } from "./hospitalPreview";

const copy = hospital.roomSheet;
const names = hospital.clinical.rooms;

/** Rooms where the bays are patient beds (shown on the sheet). */
const BEDDED: readonly RoomType[] = ["icu", "aii", "pe", "pacu"];

export interface RoomSheet {
  /** Index into clinicalLayout(level).rooms (the store's `room`). */
  index: number;
  /** Room number on the floor, e.g. "P6-07": north to south, then west to east. */
  code: string;
  name: string;
  type: RoomType;
  level: LevelId;
  width: number;
  depth: number;
  area: number;
  height: number;
  volume: number;
  pressure: -1 | 0 | 1 | 2;
  doors: { total: number; out: number; in: number };
  /** Air changes per hour (total and outdoor), null where the rules set none. */
  ach: number | null;
  oa: number | null;
  /** Air flows, L/s: air changes × volume. */
  supply: number | null;
  outdoor: number | null;
  outlets: Record<Gas, number>;
  /** Patient beds, for bedded rooms only. */
  bays: number | null;
  /** Zone valve box number (1-based), or null. */
  zone: number | null;
  branch: Branch;
  ips: boolean;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const flow = (perHour: number | null, volume: number) => (perHour === null ? null : Math.round((perHour * volume) / 3.6));

function sheet(level: LevelId, r: Room, index: number, code: string, height: number): RoomSheet {
  const rule = RULES[r.type];
  const width = r.x1 - r.x0;
  const depth = r.z1 - r.z0;
  const area = width * depth;
  const volume = area * height;
  let out = 0;
  let inn = 0;
  for (const d of r.doors) {
    if (d.to < rule.pressure) out += 1;
    else if (d.to > rule.pressure) inn += 1;
  }
  return {
    index,
    code,
    name: r.name ?? names[r.type],
    type: r.type,
    level,
    width: round1(width),
    depth: round1(depth),
    area: round1(area),
    height: round1(height),
    volume: Math.round(volume),
    pressure: rule.pressure,
    doors: { total: r.doors.length, out, in: inn },
    ach: rule.ach,
    oa: rule.oa,
    supply: flow(rule.ach, volume),
    outdoor: flow(rule.oa, volume),
    outlets: roomOutlets(r),
    bays: BEDDED.includes(r.type) ? roomBays(r) : null,
    zone: r.zone >= 0 ? r.zone + 1 : null,
    branch: rule.branch,
    ips: rule.ips === true,
  };
}

const cache = new Map<LevelId, RoomSheet[]>();

/** Every room's sheet on a detailed floor, in room-number order (empty elsewhere). */
export function roomSheets(id: LevelId): RoomSheet[] {
  const cached = cache.get(id);
  if (cached) return cached;
  const layout = clinicalLayout(id);
  const out: RoomSheet[] = [];
  if (layout) {
    const height = floorContext(id)?.ceiling ?? 3;
    const short = levelById(id).short;
    const order = layout.rooms
      .map((r, index) => ({ r, index, z: (r.z0 + r.z1) / 2, x: (r.x0 + r.x1) / 2 }))
      // North to south by band (half-metre rows), then west to east.
      .sort((a, b) => Math.round(a.z * 2) - Math.round(b.z * 2) || a.x - b.x);
    order.forEach(({ r, index }, n) => {
      out.push(sheet(id, r, index, `${short}-${String(n + 1).padStart(2, "0")}`, height));
    });
  }
  cache.set(id, out);
  return out;
}

/** The sheet of the room at `index` in the layout. */
export function roomSheet(id: LevelId, index: number): RoomSheet | null {
  return roomSheets(id).find((s) => s.index === index) ?? null;
}

/* ------------------------------------------------------------------ */
/* Shown values                                                       */
/* ------------------------------------------------------------------ */

const f = copy.fields;
const num = (v: number, digits = 1) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export interface SheetSection {
  title: string;
  rows: [label: string, value: string][];
}

/** The sheet as labelled sections: the panel and the printable sheet show the same rows. */
export function sheetSections(s: RoomSheet): SheetSection[] {
  const gas = GASES.filter((g) => s.outlets[g] > 0);
  const space: [string, string][] = [
    [f.area, `${num(s.area)} m²`],
    [f.size, `${num(s.width)} × ${num(s.depth)} m`],
    [f.height, `${num(s.height, 2)} m`],
    [f.volume, `${s.volume.toLocaleString("en-US")} m³`],
  ];
  if (s.bays !== null) space.push([f.bays, String(s.bays)]);
  return [
    { title: copy.sections.space, rows: space },
    {
      title: copy.sections.air,
      rows: [
        [f.pressure, copy.pressure[s.pressure]],
        // No air change rule for the room: one "not set" row, not four.
        ...(s.ach === null
          ? [[f.ach, copy.notSet] as [string, string]]
          : ([
              [f.ach, copy.perHour(s.ach)],
              [f.oa, s.oa === null ? copy.notSet : copy.perHour(s.oa)],
              [f.supply, s.supply === null ? copy.notSet : copy.flow(s.supply)],
              [f.outdoor, s.outdoor === null ? copy.notSet : copy.flow(s.outdoor)],
            ] as [string, string][])),
        [f.doors, copy.doors(s.doors)],
      ],
    },
    {
      title: copy.sections.gas,
      rows: [
        ...(gas.length
          ? gas.map((g): [string, string] => [hospital.clinical.gases[g], String(s.outlets[g])])
          : [[f.outlets, copy.none] as [string, string]]),
        ...(s.zone === null ? [] : [[f.zone, hospital.clinical.zvb(s.zone)] as [string, string]]),
      ],
    },
    {
      title: copy.sections.power,
      rows: [
        [f.branch, hospital.clinical.legend.branches[s.branch]],
        [f.ips, s.ips ? copy.ipsPanel : copy.none],
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Downloads                                                          */
/* ------------------------------------------------------------------ */

const csvCell = (v: string | number | null) => {
  const t = v === null ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** The floor's room schedule, one row per room (opens in Excel). */
export function scheduleCsv(id: LevelId): string {
  const rows = roomSheets(id).map((s) =>
    [
      s.code,
      s.name,
      names[s.type],
      s.area,
      s.height,
      s.volume,
      copy.pressure[s.pressure],
      s.ach,
      s.oa,
      s.supply,
      s.outdoor,
      s.outlets.o2,
      s.outlets.ma,
      s.outlets.vac,
      s.outlets.agss,
      s.zone === null ? "" : hospital.clinical.zvb(s.zone),
      hospital.clinical.legend.branches[s.branch],
      s.ips ? "Yes" : "No",
    ]
      .map(csvCell)
      .join(","),
  );
  // BOM: Excel reads the file as UTF-8 (m², −, O₂).
  return "﻿" + [copy.schedule.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SANS = "Inter, Segoe UI, Arial, sans-serif";
const MONO = "JetBrains Mono, Consolas, Menlo, monospace";
const BLUE = "#006898";
const INK = "#0c1c26";
const GREY = "#5b6b76";
const RULE = "#c9d3da";

/** A printable A4 portrait sheet (mm units): title, key plan, the four sections, notes, title block. */
export function sheetSvg(s: RoomSheet, date: string): string {
  const layout = clinicalLayout(s.level);
  const level = levelById(s.level);
  const out: string[] = [];
  const text = (x: number, y: number, t: string, size: number, fill = INK, extra = "") =>
    out.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(t)}</text>`);

  // Header.
  text(15, 22, copy.print.title, 3.2, BLUE, `font-family="${MONO}" letter-spacing="0.6"`);
  text(15, 34, s.name, 10, INK, `font-family="${SANS}" font-weight="700"`);
  text(15, 41.5, `${s.code} · ${names[s.type]} · ${level.name}`, 3.6, GREY, `font-family="${SANS}"`);
  text(195, 22, "morph", 7, BLUE, `font-family="${SANS}" font-weight="700" text-anchor="end"`);
  out.push(`<line x1="15" y1="47" x2="195" y2="47" stroke="${INK}" stroke-width="0.5"/>`);

  // Key plan: every room on the floor, this one filled.
  const planTop = 52;
  const planH = 70;
  if (layout) {
    const xs = layout.rooms.flatMap((r) => [r.x0, r.x1]);
    const zs = layout.rooms.flatMap((r) => [r.z0, r.z1]);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const k = Math.min(180 / (maxX - minX), (planH - 8) / (maxZ - minZ));
    const ox = 15 + (180 - (maxX - minX) * k) / 2;
    const oz = planTop + 2;
    for (const [i, r] of layout.rooms.entries()) {
      const on = i === s.index;
      out.push(
        `<rect x="${(ox + (r.x0 - minX) * k).toFixed(2)}" y="${(oz + (r.z0 - minZ) * k).toFixed(2)}" width="${((r.x1 - r.x0) * k).toFixed(2)}" height="${((r.z1 - r.z0) * k).toFixed(2)}" fill="${on ? BLUE : r.type === "corridor" ? "#eef2f5" : "#ffffff"}" stroke="${on ? BLUE : RULE}" stroke-width="${on ? 0.5 : 0.25}"/>`,
      );
    }
    text(15, planTop + planH, copy.print.keyPlan(level.short), 2.8, GREY, `font-family="${MONO}"`);
  }

  // Sections, two columns.
  const sections = sheetSections(s);
  const colX = [15, 108];
  let y0 = planTop + planH + 10;
  for (let row = 0; row < sections.length; row += 2) {
    let rowBottom = y0;
    for (let c = 0; c < 2; c++) {
      const sec = sections[row + c];
      if (!sec) continue;
      const x = colX[c];
      text(x, y0, sec.title.toUpperCase(), 3, BLUE, `font-family="${MONO}" letter-spacing="0.4"`);
      out.push(`<line x1="${x}" y1="${y0 + 2}" x2="${x + 87}" y2="${y0 + 2}" stroke="${RULE}" stroke-width="0.3"/>`);
      sec.rows.forEach(([label, value], i) => {
        const y = y0 + 8 + i * 6.5;
        text(x, y, label, 3.1, GREY, `font-family="${SANS}"`);
        text(x + 87, y, value, 3.1, INK, `font-family="${SANS}" font-weight="600" text-anchor="end"`);
        rowBottom = Math.max(rowBottom, y);
      });
    }
    y0 = rowBottom + 12;
  }

  // Notes.
  const words = copy.source.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > 100) {
      lines.push(line.trim());
      line = w;
    } else line += " " + w;
  }
  lines.push(line.trim());
  lines.forEach((l, i) => text(15, 248 + i * 4.4, l, 2.8, GREY, `font-family="${SANS}"`));

  // Title block.
  const tb = 262;
  out.push(`<rect x="15" y="${tb}" width="180" height="20" fill="none" stroke="${INK}" stroke-width="0.4"/>`);
  const cells: [string, string][] = [
    [copy.print.project, hospital.projectName],
    [copy.print.level, level.short],
    [copy.print.room, s.code],
    [copy.print.date, date],
    [copy.print.status, copy.print.statusValue],
  ];
  const widths = [44, 22, 26, 30, 58];
  let cx = 15;
  cells.forEach(([label, value], i) => {
    if (i > 0) out.push(`<line x1="${cx}" y1="${tb}" x2="${cx}" y2="${tb + 20}" stroke="${INK}" stroke-width="0.3"/>`);
    text(cx + 3, tb + 6, label.toUpperCase(), 2.4, GREY, `font-family="${MONO}" letter-spacing="0.3"`);
    text(cx + 3, tb + 14, value, 3.4, INK, `font-family="${SANS}" font-weight="600"`);
    cx += widths[i];
  });
  text(195, 288, copy.print.footer, 2.6, GREY, `font-family="${SANS}" text-anchor="end"`);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">
<rect width="210" height="297" fill="#ffffff"/>
${out.join("\n")}
</svg>
`;
}
