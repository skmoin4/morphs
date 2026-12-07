/** Building dimensions in metres (CLAUDE.md §10, from reference/prototype.html). */
export const BUILDING = {
  width: 24, // FW, along X
  depth: 16, // FD, along Z
  floorHeight: 4, // FH
  floors: 4, // NF
  targetFloor: 1, // Level 1: the floor we look inside
  mullionSpacing: 2,
  /** Level 1 local heights. */
  ceilingHeight: 2.9,
} as const;

/** Glass height and centre within one storey (above the 0.3 m slab). */
export const GLASS = {
  height: BUILDING.floorHeight - 0.3,
  centerY: 0.3 + (BUILDING.floorHeight - 0.3) / 2,
} as const;
