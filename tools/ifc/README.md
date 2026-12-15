# Hospital model pipeline (IFC)

Turns the hospital's Revit models, exported as IFC, into the assets `/hospital` uses.
No Revit is needed: the IFC is read with `web-ifc` (devDependency) and written with
`gltf-transform`.

The structural IFC sits in the project root, the other models in `healthbim/`. Both are gitignored
(`*.ifc`, `healthbim/`): they are the client's project data, never commit them.

Order: `hospital.mjs` first (it writes the site frame the others use), then `mep.mjs` and
`arch.mjs` in any order.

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

Reads the HVAC (`MH-*`), plumbing (`MP-*`), kitchen (`MI-0001`), logistics (`MI-0002`), fire
protection (`MF-0001`), medical gas (`MG-0001`), electrical (`EL-0001`) and low-current
(`LC-0001`) IFC exports from `healthbim/`, puts them in the structure's site frame (`frame.json`,
written by `hospital.mjs`) and writes:

- `public/models/hospital/mep/runs.bin`: every straight duct, pipe and cable tray of the building
  as a box or cylinder (28 bytes each, meshopt-encoded), drawn as instances. Runs through several
  levels are cut at each level, and runs longer than 60 m are cut into equal pieces (the run
  encoding is 16-bit).
- `<level>.glb` and `<level>.detail.glb`: the level's fittings, terminals, valves and equipment,
  simplified (the detail file holds the pieces under 25 cm, loaded only close up). Each vertex
  carries its element index (`_ELEMENT`).
- `<level>.json`: per element its kind, group, generic label, size or type mark, length, Revit
  system and reveal order (distance along the connected network from the risers).
- `lib/hospitalMep.ts`: groups and colours, per-level counts and quantities. Generated.

Labels are generic ("Fan coil unit", "Round duct"), with sizes, flows and type marks. Family,
manufacturer and project names are left out. Revit system codes (SAD, CHS, HWR...) map to the
groups in `CODE_GROUP`. A parse is cached per source; bump `PARSE_VERSION` after changing what
the parse keeps, or pass `--fresh`.

## Architecture (`arch.mjs`)

```
node --max-old-space-size=12000 tools/ifc/arch.mjs --dir healthbim
node --max-old-space-size=12000 tools/ifc/arch.mjs --dir healthbim --fresh
```

Reads the architectural models from `healthbim/`: the envelope (`AR-0001`, with `AR-0004` for the
facade screens), the podium and tower interiors (`AR-0002`, `AR-0003`), the fit-out (`AI-0001`:
finishes, ceilings, lights) and the furniture (`AI-0002`). It writes:

- `public/models/hospital/arch/facade.glb`: the envelope, one node per level (so storeys lift
  away), each with a solid and a glass mesh, IFC colours per vertex. About 5 MB.
- `<level>.glb`: the level's interior, one node per part (shell, door, glass, finish, furniture,
  ceiling, lights). Loaded when a floor opens (and preloaded on hover).
- `<level>.json`: the level's rooms: generic name, code, area, height, label point and floor
  triangles (for the hotspots, the hover highlight and the room view).
- `lib/hospitalArch.ts`: per-level room counts, area and main room types, sizes. Generated.

Room names are expanded from the model's codes ("CONS EXM" → "Consultation room"); repeated
families are simplified once and instanced. Parses are cached in `tools/ifc/out/arch-*.v8`.

## Illustrative equipment (`equip.mjs`)

```
node tools/ifc/equip.mjs            # every level with rooms
node tools/ifc/equip.mjs P1 FL10    # some levels
DEBUG="Resus|Theatre" node tools/ifc/equip.mjs P1   # print wall stats of rooms a recipe left empty
```

The models have next to no medical equipment, so this places an illustrative set by room type
(the recipes in the script, keyed on room names) against each room's real walls and doors. It
reads the outputs of `arch.mjs` (each `<level>.glb` and `.json`, and the facade), rasterises the
walls on the walk grid (`lib/hospitalWalk.ts`) and writes `public/models/hospital/arch/<level>.equip.json`:
kind, position, turn and room per item (`lib/hospitalEquipment.ts`). Run it again after
`arch.mjs`. The page draws the kits from primitives (`components/three/hospital/equipmentKits.ts`)
and always labels them illustrative.

## Site frame

Metres, Y up, ground floor finish at y = 0. The model's grid (64.6° in the IFC) is turned onto
the axes with the tower's length along X. The podium faces +Z, towards the usual camera, and the
tower is centred on x = 0. Walls and columns that run through several levels are cut at each
level, so a storey lifts away with its own piece.

Level ids follow the architectural naming used across the page: GF → `P0`, F1–F8 → `P1`–`P8`,
F9+ → `FL9`+. F24 is the tower roof.
