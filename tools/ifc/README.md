# Hospital model pipeline (IFC)

Turns the hospital's structural Revit model, exported as IFC, into the assets `/hospital` uses.
No Revit is needed: the IFC is read with `web-ifc` (devDependency) and written with
`gltf-transform`.

The IFC sits in the project root and is gitignored (`*.ifc`). It is the client's project data:
never commit it.

## Run

```
node tools/ifc/hospital.mjs            # the first .ifc in the project root
node tools/ifc/hospital.mjs path.ifc   # or a given file
node tools/ifc/inspect.mjs             # read-only summary per storey (tools/ifc/out/, gitignored)
```

It writes:

- `public/models/hospital/structure.glb`: slabs, walls, columns, beams and stairs, one node per
  level (named by level id, `roof` for the tower roof). Meshopt-compressed, about 2.3 MB.
- `lib/hospitalModel.ts`: level elevations and heights, floor plates and tower cores. It is
  generated, so don't edit it by hand.

Only geometry, level ids and numbers go into the outputs. Project names, people and properties
from the IFC are left out.

## MEP models (`mep.mjs`)

```
node --max-old-space-size=8192 tools/ifc/mep.mjs --dir healthbim   # parses are cached in tools/ifc/out/
node --max-old-space-size=8192 tools/ifc/mep.mjs --dir healthbim --fresh
```

Reads the HVAC (`MH-*`), plumbing (`MP-*`), kitchen (`MI-0001`) and logistics (`MI-0002`) IFC
exports from `healthbim/` (gitignored, client data), puts them in the structure's site frame
(`frame.json`, written by `hospital.mjs`) and writes:

- `public/models/hospital/mep/runs.bin`: every straight duct and pipe of the building as a box or
  cylinder (28 bytes each, meshopt-encoded), drawn as instances. Runs through several levels are
  cut at each level.
- `<level>.glb` and `<level>.detail.glb`: the level's fittings, terminals, valves and equipment,
  simplified (the detail file holds the pieces under 25 cm, loaded only close up). Each vertex
  carries its element index (`_ELEMENT`).
- `<level>.json`: per element its kind, group, generic label, size or type mark, length, Revit
  system and reveal order (distance along the connected network from the risers).
- `lib/hospitalMep.ts`: groups and colours, per-level counts and quantities. Generated.

Labels are generic ("Fan coil unit", "Round duct"), with sizes, flows and type marks. Family,
manufacturer and project names are left out. Revit system codes (SAD, CHS, HWR...) map to the
groups in `CODE_GROUP`.

## Site frame

Metres, Y up, ground floor finish at y = 0. The model's grid (64.6° in the IFC) is turned onto
the axes with the tower's length along X. The podium faces +Z, towards the usual camera, and the
tower is centred on x = 0. Walls and columns that run through several levels are cut at each
level, so a storey lifts away with its own piece.

Level ids follow the architectural naming used across the page: GF → `P0`, F1–F8 → `P1`–`P8`,
F9+ → `FL9`+. F24 is the tower roof.
