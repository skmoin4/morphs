/**
 * Geometry of the grey "facade" grid inside the "o" of the morph logo, measured
 * from public/brand/morph-logo.png (640 × 196). The intro rebuilds the grid
 * from these cells so the squares can lift off and fly into the building.
 *
 * TODO(client): re-measure from the logo SVG when it arrives.
 */

/** Grid bounding box inside the logo, as fractions of the logo width / height. */
export const LOGO_GRID_BOX = {
  x: 255 / 640,
  y: 37 / 196,
  w: 51 / 640,
  h: 55 / 196,
} as const;

export interface LogoCell {
  row: number;
  col: number;
  /** Cell rect as fractions of the grid box. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Window hole inside the cell: [x, y, w, h] as fractions of the cell. */
  hole: readonly [number, number, number, number];
}

/** 24 cells: 5 × 3 on top, 3 × 3 below (the logo's stepped "tower"). */
export const LOGO_CELLS: readonly LogoCell[] = [
  { row: 0, col: 0, x: 0.0, y: 0.0, w: 0.2451, h: 0.2, hole: [0.4, 0.4545, 0.4, 0.3636] },
  { row: 0, col: 1, x: 0.2451, y: 0.0, w: 0.1863, h: 0.2, hole: [0.2632, 0.4545, 0.4211, 0.3636] },
  { row: 0, col: 2, x: 0.4314, y: 0.0, w: 0.1863, h: 0.2, hole: [0.3158, 0.4545, 0.4211, 0.3636] },
  { row: 0, col: 3, x: 0.6176, y: 0.0, w: 0.1863, h: 0.2, hole: [0.2632, 0.4545, 0.4211, 0.3636] },
  { row: 0, col: 4, x: 0.8039, y: 0.0, w: 0.1961, h: 0.2, hole: [0.3, 0.4545, 0.4, 0.3636] },
  { row: 1, col: 0, x: 0.0, y: 0.2, w: 0.2451, h: 0.1545, hole: [0.4, 0.2353, 0.4, 0.4706] },
  { row: 1, col: 1, x: 0.2451, y: 0.2, w: 0.1863, h: 0.1545, hole: [0.2632, 0.2353, 0.4211, 0.4706] },
  { row: 1, col: 2, x: 0.4314, y: 0.2, w: 0.1863, h: 0.1545, hole: [0.3158, 0.2353, 0.4211, 0.4706] },
  { row: 1, col: 3, x: 0.6176, y: 0.2, w: 0.1863, h: 0.1545, hole: [0.2632, 0.2353, 0.4211, 0.4706] },
  { row: 1, col: 4, x: 0.8039, y: 0.2, w: 0.1961, h: 0.1545, hole: [0.3, 0.2353, 0.4, 0.4706] },
  { row: 2, col: 0, x: 0.0, y: 0.3545, w: 0.2451, h: 0.1455, hole: [0.4, 0.3125, 0.4, 0.5] },
  { row: 2, col: 1, x: 0.2451, y: 0.3545, w: 0.1863, h: 0.1455, hole: [0.2632, 0.3125, 0.4211, 0.5] },
  { row: 2, col: 2, x: 0.4314, y: 0.3545, w: 0.1863, h: 0.1455, hole: [0.3158, 0.3125, 0.4211, 0.5] },
  { row: 2, col: 3, x: 0.6176, y: 0.3545, w: 0.1863, h: 0.1455, hole: [0.2632, 0.3125, 0.4211, 0.5] },
  { row: 2, col: 4, x: 0.8039, y: 0.3545, w: 0.1961, h: 0.1455, hole: [0.3, 0.3125, 0.4, 0.5] },
  { row: 3, col: 2, x: 0.3529, y: 0.5, w: 0.2647, h: 0.1545, hole: [0.5185, 0.2941, 0.2963, 0.4706] },
  { row: 3, col: 3, x: 0.6176, y: 0.5, w: 0.1863, h: 0.1545, hole: [0.2632, 0.2941, 0.4211, 0.4706] },
  { row: 3, col: 4, x: 0.8039, y: 0.5, w: 0.1961, h: 0.1545, hole: [0.3, 0.2941, 0.4, 0.4706] },
  { row: 4, col: 2, x: 0.3529, y: 0.6545, w: 0.2647, h: 0.1545, hole: [0.5185, 0.2353, 0.2963, 0.4706] },
  { row: 4, col: 3, x: 0.6176, y: 0.6545, w: 0.1863, h: 0.1545, hole: [0.2632, 0.2353, 0.4211, 0.4706] },
  { row: 4, col: 4, x: 0.8039, y: 0.6545, w: 0.1961, h: 0.1545, hole: [0.3, 0.2353, 0.4, 0.4706] },
  { row: 5, col: 2, x: 0.3529, y: 0.8091, w: 0.2647, h: 0.1909, hole: [0.5185, 0.2381, 0.2963, 0.381] },
  { row: 5, col: 3, x: 0.6176, y: 0.8091, w: 0.1863, h: 0.1909, hole: [0.2632, 0.2381, 0.4211, 0.381] },
  { row: 5, col: 4, x: 0.8039, y: 0.8091, w: 0.1961, h: 0.1909, hole: [0.3, 0.2381, 0.4, 0.381] },
];

/** The logo without its grid (the grid is rebuilt from LOGO_CELLS on top). */
export const LOGO_WORDMARK = {
  // TODO(client): regenerate from the logo SVG.
  src: "/brand/morph-wordmark.png",
  width: 640,
  height: 196,
} as const;
