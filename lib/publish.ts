/**
 * Productivity demo on Level 1 (floor-local metres): Warning Manager first
 * finds and resolves the model's warnings, then ProSheets lifts the sheet set
 * off the ceiling and exports each sheet to PDF and DWG. Sheet names and
 * warning types are copy (lib/content.ts publishView); positions and timing
 * live here, shared by the 3D, the sheets and the counter.
 */
import { publishView } from "./content";

export type P3 = readonly [number, number, number];

/** Warnings pinned on services above the ceiling; `type` indexes publishView.warningTypes. */
export const WARNINGS: readonly { at: P3; type: number }[] = [
  { at: [-7.5, 3.55, -4.5], type: 0 },
  { at: [0, 3.65, -2], type: 0 },
  { at: [6, 3.85, 1.5], type: 1 },
  { at: [-4.5, 3.1, 1.5], type: 3 },
  { at: [9, 3.45, 5], type: 0 },
  { at: [-9, 3.85, -3], type: 2 },
  { at: [3.5, 3.6, -5.5], type: 1 },
  { at: [-1.5, 3.45, 5], type: 3 },
];

/** Sheets lie on the ceiling first, in a 3 × 2 grid (as a Revit sheet list would group them). */
export const SHEET_SIZE = { w: 6, h: 6 / Math.SQRT2 } as const;
export const SHEET_SOURCES: readonly P3[] = publishView.sheets.map((_, i) => [
  -7.5 + 7.5 * (i % 3),
  3.0,
  i < 3 ? -3.6 : 3.6,
]);

/* ---------- Build timeline (progress p) ---------- */

export const warningPop = (i: number) => [0.01 + 0.012 * i, 0.05 + 0.012 * i] as const;
export const warningResolve = (i: number) => [0.14 + 0.034 * i, 0.18 + 0.034 * i] as const;
/** The Warning Manager card rises with the first warnings. */
export const WARNING_CARD = [0, 0.1] as const;
export const sheetFly = (i: number) => [0.44 + 0.065 * i, 0.58 + 0.065 * i] as const;
export const sheetStamp = (i: number) => [sheetFly(i)[1], sheetFly(i)[1] + 0.04] as const;

/** Warnings still open at p (the card's count). */
export const openWarnings = (p: number) => WARNINGS.filter((_, i) => p < warningResolve(i)[0] + 0.02).length;

/** Sheets exported at p (the chapter counter): a sheet counts once its stamp lands. */
export const SHEET_TIMES: readonly number[] = publishView.sheets.map((_, i) => sheetStamp(i)[0] + 0.02);
