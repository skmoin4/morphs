/**
 * Single source of truth for ALL site copy and plugin data.
 *
 * Rules (CLAUDE.md §2, §11):
 * - Never invent testimonials, client logos, awards or performance numbers.
 * - Everything still waiting on the client is marked `TODO(client)`.
 *   CLIENT-TODO.md is generated from these markers in Phase 10.
 */

import type { PackageId } from "./toolCatalog";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type PluginId = "smartdesign" | "sprinkler" | "hangers" | "electrical" | "annotation" | "isometric" | "productivity";

export interface Plugin {
  id: PluginId;
  name: string;
  /** Short category label shown above the name. */
  chip: string;
  /** Accent colour: `hex` for three.js materials, `token` for Tailwind / CSS. */
  accent: { hex: string; token: string };
  summary: string;
  bullets: string[];
  /** Describes what the 3D demo scene shows (not a product claim). */
  demoStat: string | null;
  /** Live counter while the scroll chapter builds the demo, e.g. "Heads placed 12 / 35". */
  counterLabel: string;
  /** Path under /public/videos, or null until the client sends a recording. */
  demoVideo: string | null;
  /** The tool guide package this plugin belongs to (its tool list opens from the panels), if any. */
  toolPackage: PackageId | null;
}

export interface Step {
  title: string;
  text: string;
}

/** Text shown wherever a client-supplied value is still missing. */
export const PLACEHOLDER = "To be announced";

/* ------------------------------------------------------------------ */
/* Site / brand                                                       */
/* ------------------------------------------------------------------ */

export const site = {
  name: "MorphLab",
  wordmark: "morph",
  title: "MorphLab | Revit MEP automation plugins",
  description:
    "MorphLab builds Revit plugins that turn CAD plans into models, automate sprinkler layout, MEP hangers, electrical circuits and tagging, and issue isometrics and sheets, for Revit 2023 to 2026.",
  // TODO(client): production domain, used for metadata, sitemap and Open Graph.
  url: null as string | null,
  logo: {
    // TODO(client): send the SVG version of the logo. PNG is a stand-in.
    src: "/brand/morph-logo.png",
    width: 640,
    height: 196,
    alt: "morph",
  },
  revitVersions: "Revit 2023 to 2026",
  /**
   * Parent company. MorphLab plugins come from the team behind MorphVision LLP
   * (BIM services, https://morphbim.com).
   * TODO(client): confirm the relationship wording "a MorphVision LLP company".
   */
  parent: {
    name: "MorphVision LLP",
    url: "https://morphbim.com",
    line: "a MorphVision LLP company",
  },
} as const;

/** TODO(client): confirm which social URLs are current (morphbim.com shows two versions for LinkedIn / Instagram). */
export const socials = [
  { label: "LinkedIn", href: "https://www.linkedin.com/company/morphvision-llp/" },
  { label: "YouTube", href: "https://www.youtube.com/@morphvision" },
  { label: "Instagram", href: "https://www.instagram.com/morphvision_llp/" },
  { label: "X (Twitter)", href: "https://twitter.com/morphvision" },
] as const;

export const nav = {
  links: [
    { label: "Plugins", href: "#plugins" },
    { label: "Tools", href: "#tools" },
    { label: "How it works", href: "#how" },
    { label: "Why MorphLab", href: "#why" },
    { label: "Exhibition", href: "#exhibition" },
    { label: "Contact", href: "#contact" },
  ],
  cta: { label: "Request a demo", href: "#contact" },
  /** Separate page, not a section: the interactive hospital model. */
  page: { label: "Hospital in 3D", short: "Hospital", href: "/hospital", tag: "3D" },
} as const;

/* ------------------------------------------------------------------ */
/* Hero                                                               */
/* ------------------------------------------------------------------ */

// TODO(client): confirm hero headline and intro text.
export const hero = {
  eyebrow: "Revit MEP automation",
  headline: "Sprinklers, hangers, circuits and tags, placed for you in Revit",
  /** Words in the headline rendered with the aurora gradient. */
  highlight: "placed for you",
  sub: "MorphLab builds Revit plugins that take the repetitive MEP work off your team, from sprinkler layout to the final tagged drawing. Step inside the building to see each one at work.",
  primaryCta: "Step inside the building",
  secondaryCta: { label: "View plugins", href: "#plugins" },
  // The 79 is the tool count in the client's Ecosystem Tool Guide (lib/toolCatalog.ts).
  meta: ["7 plugins in 3D", "79 Revit tools", "Revit 2023–2026"],
  scrollCue: "Scroll",
} as const;

/**
 * Static renders of the 3D stage (captured from the live scene), shown when
 * WebGL is unavailable. Re-capture them if the building or camera changes.
 */
export const stills = {
  exterior: { landscape: "/stills/exterior-landscape.webp", portrait: "/stills/exterior-portrait.webp" },
  level1: { landscape: "/stills/level1-landscape.webp", portrait: "/stills/level1-portrait.webp" },
} as const;

/** No-WebGL still of the hospital at dusk, rendered from the /hospital scene. */
export const hospitalStills = {
  landscape: "/stills/hospital-landscape.webp",
  portrait: "/stills/hospital-portrait.webp",
} as const;

/** Logo-morph intro (preloader). */
export const intro = {
  status: "Assembling the building",
  progressLabel: "Loading the MorphLab building",
  skip: "Skip intro",
} as const;

/* ------------------------------------------------------------------ */
/* Plugins                                                            */
/* ------------------------------------------------------------------ */

export const pluginsSection = {
  title: "From CAD plan to issued sheets, seven plugins at work in Revit",
  lead: "Each plugin handles one part of the job your team repeats on every project, from turning the CAD plan into a model to the tags, isometrics and sheets you issue. Use one, or run them all on the same model.",
  installNote: "All plugins support Revit 2023 to 2026 and install with one installer.",
  seeIn3d: "See it in 3D",
  watchDemo: "Watch demo",
  // TODO(client): remove once final plugin text is supplied.
  sampleNote: "Sample copy, to be replaced with MorphLab's final product text.",
  /** Chapter counter, e.g. "Plugin 02 / 07". */
  chapterLabel: "Plugin",
  /** Hangers stat depends on which systems the scene has built (lib/mep.ts hangerCount). */
  hangersStat: (count: number) => `In this demo: ${count} hangers placed`,
  /** Sprinkler and electrical stats follow the demo rules (explore's plugin dialogs). */
  sprinklerStat: (heads: number, branches: number) => `In this demo: ${heads} heads on ${branches} branch lines`,
  electricalStat: (fixtures: number, circuits: number) => `In this demo: ${fixtures} light fixtures on ${circuits} circuits`,
  video: {
    close: "Close video",
    // TODO(client): screen recordings from Revit for each plugin.
    placeholder: "Demo video from Revit coming soon",
  },
} as const;

// TODO(client): final text for each plugin (name, summary, bullets) and demo recordings from Revit.
export const plugins: Plugin[] = [
  {
    // Text from the MorphLab Ecosystem Tool Guide (CAD2BIM, CAD Grid Creator, AHU Zoning; lib/toolCatalog.ts).
    id: "smartdesign",
    name: "SmartDesign",
    chip: "CAD to BIM",
    accent: { hex: "#1BA3E0", token: "morph-400" },
    summary:
      "Converts CAD geometry and block information into coordinated Revit building elements, then groups the spaces into HVAC zones by AHU.",
    bullets: [
      "Reads CAD layers, lines, polylines and blocks",
      "Creates walls, panels, ceilings, doors and windows",
      "Native Revit grids from CAD grid linework",
      "AHU Zoning: HVAC zones from AHU tags",
    ],
    demoStat: "In this demo: 10 walls, 5 doors and 3 windows from one CAD plan, then 3 AHU zones",
    counterLabel: "Elements created",
    demoVideo: null, // TODO(client): demo video
    toolPackage: "smartdesign",
  },
  {
    id: "sprinkler",
    name: "Sprinkler Designer",
    chip: "Fire protection",
    accent: { hex: "#FF4D4D", token: "red-500" },
    summary:
      "Lays out sprinkler heads and branch lines across the ceiling from your spacing rules, then routes them to the main.",
    bullets: [
      "Automatic head placement by spacing rules",
      "Branch line and main routing",
      "Built-in K80, K160 and K240 sprinkler families",
      "Pipe tags and quantities",
    ],
    demoStat: null, // computed from the layout at runtime (pluginsSection.sprinklerStat)
    counterLabel: "Heads placed",
    demoVideo: null, // TODO(client): demo video
    toolPackage: null,
  },
  {
    id: "hangers",
    name: "MEP Hangers",
    chip: "Supports",
    accent: { hex: "#9FB3C1", token: "steel-300" },
    summary:
      "Places trapeze, rod and clevis hangers along ducts, pipes and cable trays at the correct spacing, ready for fabrication.",
    bullets: [
      "Trapeze, rod and clevis hangers",
      "Spacing set by service type and size",
      "Splits MEP runs for fabrication",
      "Your own hanger families, with Morph naming",
    ],
    demoStat: null, // computed from the scene at runtime
    counterLabel: "Hangers placed",
    demoVideo: null, // TODO(client): demo video
    toolPackage: null,
  },
  {
    id: "electrical",
    name: "Electrical Automation",
    chip: "Electrical",
    accent: { hex: "#FFB547", token: "amber-400" },
    summary: "Powers and numbers circuits, wires lighting loops automatically and colour-tags every wire by phase.",
    bullets: [
      "Circuit powering and numbering",
      "Smart Loop: select lights, pick a phase, run",
      "R, Y and B phase colour tags on every wire",
      "Cable tray tags and hanger dimensions",
    ],
    demoStat: null, // computed from the layout at runtime (pluginsSection.electricalStat)
    counterLabel: "Fixtures powered",
    demoVideo: null, // TODO(client): demo video
    toolPackage: null,
  },
  {
    id: "annotation",
    name: "Smart Annotation",
    chip: "Documentation",
    accent: { hex: "#6FE3FF", token: "cyan-300" },
    summary:
      "Auto-tags MEP elements in clean label rails with no overlaps, following ISO 19650 tagging rules, then checks the result.",
    bullets: [
      "Clean label rails, no crossing leaders",
      "ISO 19650 tagging rules",
      "BOD and BOP elevation callouts",
      "Quality-check report and AI chat copilot",
    ],
    demoStat: "In this demo: 8 tags on the Level 1 plan",
    counterLabel: "Tags placed",
    demoVideo: null, // TODO(client): demo video
    toolPackage: "annotation", // TODO(client): confirm Smart Annotation is the MorphLab-Annotation package
  },
  {
    // Text from the MorphLab Ecosystem Tool Guide (Export ISO, ISO Generation Settings, Smart P&ID; lib/toolCatalog.ts).
    id: "isometric",
    name: "Isometric",
    chip: "Piping isometrics",
    accent: { hex: "#5FE3B0", token: "mint-400" },
    summary:
      "Generates piping isometric drawings from the active Revit model, using your project configuration and drawing template, with a bill of materials on every sheet.",
    bullets: [
      "Works from 3D or floor-plan views",
      "Symbol, drawing-number, unit and line-condition settings",
      "Title blocks and BOM columns from your templates",
      "Smart P&ID: CAD block attributes beside Revit pipes",
    ],
    demoStat: "In this demo: the Level 1 sprinkler main and 2 branches on one isometric, with a 5-line BOM",
    counterLabel: "BOM lines",
    demoVideo: null, // TODO(client): demo video
    toolPackage: "isometric",
  },
  {
    // Text from the MorphLab Ecosystem Tool Guide (Warning Manager, ProSheets; lib/toolCatalog.ts).
    id: "productivity",
    name: "Productivity",
    chip: "QC and publishing",
    accent: { hex: "#F5F8FA", token: "paper-50" },
    summary:
      "Organises Revit warnings so you can inspect, isolate and resolve them, then exports sheets and views to PDF or DWG from active, local or cloud models.",
    bullets: [
      "Warning Manager: group, filter and resolve warnings",
      "ProSheets: PDF and DWG export from one or many models",
      "Naming, format, printer and export-setup controls",
      "Bulk schedules, link worksets and Excel tables",
    ],
    demoStat: "In this demo: 8 warnings resolved, then 6 sheets exported to PDF and DWG",
    counterLabel: "Sheets exported",
    demoVideo: null, // TODO(client): demo video
    toolPackage: "productivity",
  },
];

export const pluginById = (id: PluginId): Plugin => {
  const plugin = plugins.find((p) => p.id === id);
  if (!plugin) throw new Error(`Unknown plugin: ${id}`);
  return plugin;
};

/** Phase colours used on electrical wires (R / Y / B). */
export const phases = [
  { id: "R", label: "R phase", hex: "#E5484D" },
  { id: "Y", label: "Y phase", hex: "#F29A1B" },
  { id: "B", label: "B phase", hex: "#2F7DE1" },
] as const;

/**
 * Sample Smart Annotation tags placed on the plan view (order matches
 * PLAN_TAGS in lib/plan.ts). They describe the demo model, not a client project.
 */
export const annotationTags = [
  { title: "SA duct 1000×450", detail: "BOD +3225" },
  { title: "SA duct 500×350", detail: "BOD +3325" },
  { title: "SAD 600×600", detail: "Supply diffuser" },
  { title: "SP main Ø65", detail: "BOP +3680" },
  { title: "SP branch Ø25", detail: "BOP +3715" },
  { title: "CT 450×100", detail: "BOCT +3350" },
  { title: "L-05", detail: "Circuit Y" },
  { title: "SPK K80", detail: "Upright head" },
] as const;

/** Tags on elements that change with the demo rules (explore's plugin dialogs). */
export const ruleTagText = {
  /** The fixture tag names the phase its circuit landed on. */
  fixtureDetail: (phase: string) => `Circuit ${phase}`,
  /** The head tag names the head family picked in the Sprinkler dialog. */
  headTitle: (k: string) => `SPK ${k}`,
} as const;

/**
 * Plan view drawing of Level 1 (electrical and Smart Annotation). The room
 * layout is a sample building, not a client project.
 */
export const planView = {
  titles: {
    electrical: "Level 1 · Lighting layout",
    annotation: "Level 1 · MEP ceiling plan",
  },
  sheetNote: "Demo model · MorphLab",
  rooms: {
    stair: "STAIR",
    lift: "LIFT",
    elec: "ELEC",
    meeting1: "MEETING 01",
    meeting2: "MEETING 02",
    pantry: "PANTRY",
    office: "OPEN OFFICE",
  },
  panel: "DB-L1",
  /** Circuit tag at each home run, e.g. "DB-L1/2" + "Y phase". */
  circuit: (n: number) => `DB-L1/${n}`,
  phase: (p: string) => `${p} phase`,
  legend: {
    fixture: "LED panel 600×1200",
    switch: "Switch",
    socket: "Socket",
    homeRun: "Home run to DB-L1",
    phases: "Phases R · Y · B",
  },
  /** Before Smart Annotation runs: the tags as placed by hand. */
  before: "Before: manual tags, overlaps and crossing leaders",
  /** Shown when Smart Annotation has placed every tag. */
  qc: (n: number) => `After: ${n} tags on clean rails, 0 overlaps`,
  /** Explore toggle between the drawing and the 3D model (electrical, annotation). */
  toggle: { label: "View", plan: "Plan", model: "3D" },
} as const;

/**
 * Electrical: DB-L1 panel schedule, filled in live while Smart Loop wires the
 * circuits (scroll chapter and explore panel).
 */
/**
 * SmartDesign demo: text drawn on the CAD plan and the AHU zones in the 3D
 * scene (layout in lib/design.ts).
 * TODO(client): file, layer and AHU names are samples; send your CAD layer standard if it differs.
 */
export const designView = {
  cadTitle: "CAD import · L1-ARCH.dwg",
  layers: "A-WALL · A-DOOR · A-GLAZ · S-GRID",
  zone: (name: string) => `${name} zone`,
} as const;

/**
 * Isometric demo: the drawing Export ISO produces (layout in lib/iso.ts).
 * TODO(client): drawing number, title block and BOM wording are samples; send a real isometric to match.
 */
export const isoView = {
  number: "ISO-L1-SP-001",
  title: "Sprinkler main and branches, Level 1",
  project: "Demo model · MorphLab",
  meta: ["Rev A", "Scale NTS", "Units mm"],
  generator: "MorphLab-Isometric · Export ISO",
  bomTitle: "Bill of materials",
  bomHead: ["Pt", "Description", "Size", "Qty"],
  /** BOM descriptions, in the order of lib/iso.ts ISO_BOM. */
  bomRows: ["Pipe", "Pipe", "Reducing tee", "Sprinkler head", "End cap"],
  exported: "Exported",
  flow: "FLOW",
} as const;

/**
 * Productivity demo: Warning Manager, then the sheet set ProSheets exports
 * (layout in lib/publish.ts).
 * TODO(client): sheet numbers, names and warning types are samples.
 */
export const publishView = {
  warnings: "Warning Manager",
  warningCount: (n: number) => (n === 0 ? "No warnings" : `${n} warning${n === 1 ? "" : "s"}`),
  warningTypes: [
    "Elements overlap",
    "Duplicate instances",
    "Room not enclosed",
    "Tag off its host",
  ],
  resolved: "Resolved",
  project: "Demo model · MorphLab",
  level: "Level 1",
  formats: ["PDF", "DWG"],
  sheets: [
    { number: "A-101", name: "Floor plan" },
    { number: "FP-101", name: "Sprinkler layout" },
    { number: "M-101", name: "Ductwork and hangers" },
    { number: "E-101", name: "Lighting layout" },
    { number: "MEP-101", name: "Coordinated ceiling plan" },
    { number: "ISO-001", name: "Sprinkler isometric" },
  ],
} as const;

export const panelSchedule = {
  title: "DB-L1 panel schedule",
  caption: "Panel schedule for DB-L1. Rows fill in as each lighting circuit is wired.",
  cols: { circuit: "Circuit", phase: "Ph", fixtures: "Fixtures", load: "Load" },
  balance: "Phase load",
  pending: "–",
  watts: (w: number) => `${w} W`,
  /** Sample LED panel wattage of the demo model. TODO(client): real fixture data, if they want it shown. */
  fixtureWatts: 36,
} as const;

/* ------------------------------------------------------------------ */
/* Scroll story / explore mode                                        */
/* ------------------------------------------------------------------ */

export const story = {
  eyebrow: "Inside the building",
  title: "Inside the building",
  lead: "Lift the floors away and look above the Level 1 ceiling, where every service is placed by a plugin.",
  floorTitle: "Level 1, above the ceiling",
  floorText: "The supply ducts are already in. Keep scrolling: first the walls come in from the CAD plan, then each plugin places the rest.",
} as const;

export const explore = {
  dialogLabel: "Explore the building in 3D",
  crumbsLabel: "Where you are in the building",
  pluginsLabel: "Plugins on Level 1",
  hint: "Click the building to look inside",
  touchHint: "Tap the building to look inside",
  orbitHint: "Drag to orbit, scroll or pinch to zoom",
  exterior: {
    crumb: "Building",
    title: "MorphLab office, Level 1 fitted out",
    sub: "Click the building to lift the floors above and see the services inside.",
    touchSub: "Tap the building to lift the floors above and see the services inside.",
    cta: "Look inside",
  },
  floor: {
    crumb: "Level 1",
    title: "Level 1, above the ceiling",
    sub: "Pick a system to watch its plugin lay it out.",
  },
  system: { back: "Back to Level 1", next: "Next plugin", phasesLabel: "Phase colours" },
  /** Shown once a system is built: elements can be picked for their properties. */
  pickHint: "Click any element for its properties",
  pickTouchHint: "Tap any element for its properties",
  autoTour: "Auto tour",
  stopTour: "Stop tour",
  exit: "Exit 3D",
  attract: "Touch to explore",
  videoPlaceholder: "Plugin demo video goes here",
} as const;

/**
 * Explore mode "Run" dialog: a stand-in for the plugin's own dialog in Revit.
 * The visitor presses Run and the plugin lays the system out (the auto tour
 * presses it by itself). Settings describe the 3D demo scene only, not
 * product limits.
 * TODO(client): replace with the real fields of each plugin's dialog (a screenshot is enough).
 */
export const runDialog = {
  label: "Plugin dialog, demo",
  host: "Revit add-in",
  settingsLabel: "Settings used in this demo",
  run: "Run",
  running: "Running",
  again: "Run again",
  ready: "Ready. Press Run to place it on Level 1.",
  /** e.g. "Heads placed 12 / 35". */
  count: (label: string, placed: number, total: number) => `${label} ${placed} / ${total}`,
  done: "Done",
  settings: {
    smartdesign: [
      { label: "CAD import", value: "L1 architectural plan" },
      { label: "Layers", value: "A-WALL, A-DOOR, A-GLAZ" },
      { label: "Element types", value: "Walls, doors, windows" },
      { label: "AHU parameter", value: "AHU tag" },
    ],
    // Sprinkler, hangers and electrical: the rules the visitor can change are in `rules` below.
    sprinkler: [{ label: "Host", value: "Level 1 ceiling" }],
    hangers: [
      { label: "Hanger types", value: "Trapeze, clevis" },
      { label: "Family naming", value: "Morph" },
    ],
    electrical: [
      { label: "Mode", value: "Smart Loop" },
      { label: "Fixtures", value: "12 selected" },
    ],
    isometric: [
      { label: "Template", value: "A3 isometric, BOM" },
      { label: "Line", value: "Sprinkler main + 2 branches" },
      { label: "Drawing No.", value: "ISO-L1-SP-001" },
      { label: "Units", value: "mm" },
    ],
    productivity: [
      { label: "Warnings", value: "Grouped by type" },
      { label: "Sheets", value: "6 selected" },
      { label: "Formats", value: "PDF + DWG" },
      { label: "File name", value: "Sheet number" },
    ],
    annotation: [
      { label: "Rules", value: "ISO 19650" },
      { label: "Layout", value: "Label rails, no overlaps" },
      { label: "Elevations", value: "BOD / BOP" },
      { label: "View", value: "Level 1 ceiling plan" },
    ],
  } satisfies Record<PluginId, readonly { label: string; value: string }[]>,
  /**
   * Design rules a visitor can change (sprinkler, hangers, electrical): the
   * layout is worked out again and placed straight away. Ranges describe the
   * demo model, not the plugins' limits.
   * TODO(client): confirm the rule names, and send the plugins' default values.
   */
  rules: {
    label: "Design rules",
    hint: "Change a rule and the plugin places the layout again.",
    reset: "Reset to demo rules",
    sprinkler: {
      spacing: "Max head spacing",
      family: "Head family",
      heads: "Heads",
      branches: "Branch lines",
      coverage: "Coverage per head",
      clearance: "Clear of lights and duct",
    },
    hangers: {
      duct: "Duct, max spacing",
      tray: "Tray, max spacing",
      pipe: "Pipe",
      pipeValue: "Between branch tees",
      total: "Hangers",
      fittings: "Fittings",
      fittingsValue: "Kept clear",
    },
    electrical: {
      perCircuit: "Max fixtures per circuit",
      circuits: "Circuits",
      balance: "Phase balance",
      balanceValue: "Least loaded phase first",
    },
    metres: (v: number) => `${v.toFixed(1)} m`,
    mm: (v: number) => `${Math.round(v * 1000)} mm`,
    area: (v: number) => `${v.toFixed(1)} m²`,
    count: (v: number) => String(v),
  },
} as const;

/**
 * Properties palette in explore mode: click (or tap) a duct, pipe, head,
 * hanger, tray, light fixture or wire on Level 1 and its properties show the
 * way Revit lists them. Every value is measured from the demo model
 * (lib/properties.ts).
 * TODO(client): family and type names are samples; send the names MorphLab's families use.
 */
export const properties = {
  title: "Properties",
  close: "Close properties",
  prev: "Previous element",
  next: "Next element",
  position: (i: number, n: number) => `${i} of ${n}`,
  inspect: "Inspect elements",
  note: "Demo model values",
  level: "Level 1",
  groups: {
    constraints: "Constraints",
    mechanical: "Mechanical",
    fire: "Fire Protection",
    electrical: "Electrical",
    dimensions: "Dimensions",
    rules: "MorphLab rules",
    identity: "Identity Data",
  },
  labels: {
    level: "Reference Level",
    bottom: "Bottom Elevation",
    middle: "Middle Elevation",
    elevation: "Elevation from Level",
    host: "Host",
    system: "System Classification",
    systemName: "System Name",
    size: "Size",
    diameter: "Diameter",
    width: "Width",
    height: "Height",
    length: "Length",
    kFactor: "K-factor",
    coverage: "Coverage area",
    branch: "Branch line",
    headsOnBranch: "Heads on branch",
    placement: "Placement",
    supports: "Supports",
    rodLength: "Rod length",
    spacing: "Spacing to next",
    maxSpacing: "Max spacing",
    panel: "Panel",
    circuit: "Circuit Number",
    phase: "Phase",
    load: "Apparent load",
    fixtures: "Fixtures on circuit",
    maxPerCircuit: "Max fixtures per circuit",
    wiring: "Wiring",
    serviceType: "Service Type",
    mark: "Mark",
  },
  values: {
    supplyAir: "Supply Air",
    fireWet: "Fire Protection Wet",
    lighting: "Lighting",
    ceiling: "Level 1 ceiling",
    slab: "Level 2 slab",
    onGrid: "On the spacing grid",
    nudged: "Moved clear of a light or the duct",
    smartLoop: "Smart Loop",
  },
  /** Revit category, family and type per element kind (sample names). */
  types: {
    ductMain: { category: "Ducts", family: "Rectangular Duct", type: "Morph Radius Elbows" },
    ductBranch: { category: "Ducts", family: "Rectangular Duct", type: "Morph Radius Elbows" },
    diffuser: { category: "Air Terminals", family: "Supply Diffuser", type: "600×600" },
    sprinklerMain: { category: "Pipes", family: "Pipe Types", type: "Morph Sprinkler Steel" },
    sprinklerBranch: { category: "Pipes", family: "Pipe Types", type: "Morph Sprinkler Steel" },
    head: { category: "Sprinklers", family: "Morph Sprinkler" },
    trapeze: { category: "Generic Models", family: "Morph_Hanger_Trapeze" },
    clevis: { category: "Generic Models", family: "Morph_Hanger_Clevis" },
    tray: { category: "Cable Trays", family: "Cable Tray with Fittings", type: "Morph Perforated" },
    fixture: { category: "Lighting Fixtures", family: "LED Panel", type: "600×1200" },
    wire: { category: "Wires", family: "Wire", type: "Morph Lighting" },
  },
  /** Short names (hover tooltip, palette header). */
  names: {
    ductMain: "SA duct 1000×450",
    ductBranch: "SA duct 500×350",
    diffuser: "Supply diffuser 600×600",
    sprinklerMain: "SP main Ø65",
    sprinklerBranch: (n: number) => `SP branch Ø25, BL-${String(n).padStart(2, "0")}`,
    head: (k: string, n: number) => `Sprinkler ${k}, SPK-${String(n).padStart(3, "0")}`,
    hanger: (kind: "duct" | "pipe" | "tray", n: number) =>
      `${{ duct: "Duct trapeze", pipe: "Pipe clevis", tray: "Tray trapeze" }[kind]}, HGR-${String(n).padStart(2, "0")}`,
    tray: "Cable tray 450×100",
    fixture: (mark: string) => `LED panel ${mark}`,
    wire: (circuit: string, phase: string) => `Wire ${circuit}, ${phase} phase`,
  },
} as const;

/** Exhibition kiosk (/kiosk): attract loop and start-up screens. */
export const kiosk = {
  title: "MorphLab | Exhibition kiosk",
  attractSub: "Revit MEP automation, live inside the building",
  attractLabel: "Start exploring the MorphLab building",
  loading: "Assembling the building",
  unsupported: {
    title: "This screen cannot show the 3D building",
    body: "WebGL is turned off or not available on this computer. Turn on hardware acceleration in the browser settings, then restart the kiosk.",
  },
  /** /kiosk/hospital: the hospital explorer on the stand. */
  hospital: {
    title: "MorphLab | Hospital kiosk",
    attractSub: "Healthcare BIM, level by level",
    attractLabel: "Start exploring the hospital",
  },
} as const;

/* ------------------------------------------------------------------ */
/* Tool library (the four ecosystem packages, lib/toolCatalog.ts)     */
/* ------------------------------------------------------------------ */

export const toolLibrary = {
  eyebrow: "Tool library",
  title: "79 tools across four MorphLab packages",
  lead: "Beyond the MEP plugins, MorphLab covers the rest of the Revit job: design, documentation, productivity and piping isometrics. Pick a package, search by name or task, and open any tool to see what it does.",
  packagesLabel: "Package",
  all: "All packages",
  allShort: "All",
  searchLabel: "Search tools",
  searchPlaceholder: "Search, e.g. door tag, Excel, CAD",
  categoriesLabel: "Category",
  allCategories: "All",
  count: (shown: number, total: number) => (shown === total ? `${total} tools` : `${shown} of ${total} tools`),
  empty: "No tool matches that search.",
  clear: "Clear search",
  showAll: (n: number) => `Show all ${n} tools`,
  showLess: "Show fewer",
  toolLabel: (no: number) => `Tool ${String(no).padStart(2, "0")}`,
  details: "Details",
  features: "Key features",
  benefits: "Benefits",
  workflow: "Workflow",
  close: "Close tool details",
  prev: "Previous tool",
  next: "Next tool",
  source: "Tool text from the MorphLab Ecosystem Tool Guide, 2026 edition.",
  /** A plugin's whole package, opened from its chapter panel or the explore panel. */
  packageTools: {
    open: (n: number, name: string) => `All ${n} tools in ${name}`,
    lead: "Every tool in this package, as listed in the MorphLab Ecosystem Tool Guide. Pick one to see its features and workflow.",
    close: "Close tool list",
  },
} as const;

/* ------------------------------------------------------------------ */
/* How it works                                                       */
/* ------------------------------------------------------------------ */

export const howItWorks = {
  eyebrow: "How it works",
  title: "From install to finished drawing",
  lead: "No scripting and no new software to learn. The plugins sit in your Revit ribbon and work on the model you already have.",
  steps: [
    {
      title: "Install once",
      text: "One installer sets up the plugins for Revit 2023, 2024, 2025 and 2026.",
    },
    {
      title: "Set your rules",
      text: "Choose families, spacing, phases or tag styles, and save them as setups for each project.",
    },
    {
      title: "Run and check",
      text: "Place elements in one run, then let Smart Annotation tag the view and report anything that needs a second look.",
    },
  ] satisfies Step[],
} as const;

/* ------------------------------------------------------------------ */
/* Why MorphLab                                                       */
/* ------------------------------------------------------------------ */

// TODO(client): confirm "Why MorphLab" points and team description.
export const why = {
  eyebrow: "Why MorphLab",
  title: "Built for MEP teams who live in Revit",
  lead: "MorphLab plugins are made by BIM developers working alongside MEP engineers, around the families, standards and naming your team already uses.",
  points: [
    {
      title: "Revit 2023 to 2026",
      text: "The same tools across every Revit version your projects run on.",
    },
    {
      title: "Standards first",
      text: "Tagging follows ISO 19650 rules for clearances, text and priority.",
    },
    {
      title: "Your families, your naming",
      text: "Load your own sprinkler and hanger families and keep your naming.",
    },
    {
      title: "AI copilot",
      text: "Ask Smart Annotation in plain words to tag a view the way you want.",
    },
  ] satisfies Step[],
  /**
   * Credibility strip. Figures are taken from MorphVision's own site (morphbim.com/about),
   * not invented. TODO(client): confirm the figures are current before launch.
   */
  builtBy: {
    title: "Built by engineers who deliver BIM projects every day",
    text: "MorphLab plugins come from the MorphVision team, a BIM and engineering consultancy, and are shaped by the MEP work the team repeats on live projects.",
    stats: [
      { value: "40+", label: "BIM and MEP professionals" },
      { value: "190+", label: "projects delivered" },
      { value: "11", label: "countries worked in" },
    ],
    link: { label: "MorphVision BIM services", href: "https://morphbim.com/services" },
    statsLabel: "MorphVision at a glance",
  },
} as const;

/* ------------------------------------------------------------------ */
/* Exhibition                                                         */
/* ------------------------------------------------------------------ */

export const exhibition = {
  eyebrow: "Exhibition",
  title: "See MorphLab live at the exhibition",
  lead: "Bring a model and watch the plugins run on it at our stand. This 3D experience will be on the big screen there too.",
  cta: { label: "Book a demo slot", href: "#contact" },
  tryCta: "Try the stand experience",
  card: {
    title: "MorphLab stand",
    note: "Date, venue and stand number will appear here as soon as they are confirmed.",
  },
  facts: [
    { label: "Date", value: PLACEHOLDER }, // TODO(client): exhibition date
    { label: "Venue", value: PLACEHOLDER }, // TODO(client): exhibition venue
    { label: "Stand", value: PLACEHOLDER }, // TODO(client): stand number
  ],
} as const;

/* ------------------------------------------------------------------ */
/* Contact                                                            */
/* ------------------------------------------------------------------ */

export const contact = {
  eyebrow: "Contact",
  detailsLabel: "Contact details",
  title: "Talk to us about your next project",
  lead: "Tell us which plugins you want to see. We will set up a live demo on your own model.",
  // Taken from morphbim.com/contact. TODO(client): confirm these are right for the plugins site
  // (or send a dedicated sales email), and send a street address if it should be shown.
  details: [
    { label: "Email", value: "info@morphbim.com", href: "mailto:info@morphbim.com" },
    { label: "Phone", value: "+91 89998 05769", href: "tel:+918999805769" },
    { label: "Offices", value: "Nagpur (HQ) · Nashik · Mumbai, India", href: null },
    { label: "Hours", value: "9 AM to 6 PM IST", href: null },
  ],
  form: {
    name: "Name",
    company: "Company",
    email: "Email",
    phone: "Phone",
    interests: "Interested in",
    message: "Message",
    messagePlaceholder: "Your project, team size, Revit version, anything we should know.",
    interestsHint: "Pick any that apply.",
    optional: "optional",
    required: "required",
    submit: "Request a demo",
    sending: "Sending",
    errorSummary: "Please check the highlighted fields.",
    errors: {
      name: "Please enter your name.",
      email: "Please enter a valid email address, like name@company.com.",
      phone: "Please enter a valid phone number, or leave it empty.",
    },
    // TODO(client): form destination (email inbox / Resend / Formspree / CRM).
    notConnected: "Thanks. The form is not connected yet; on the live site your request will reach the MorphLab team.",
  },
} as const;

/* ------------------------------------------------------------------ */
/* Footer                                                             */
/* ------------------------------------------------------------------ */

export const footer = {
  /** Rendered as: "© 2026 MorphLab, <a MorphVision LLP company link>." */
  copyright: `© ${new Date().getFullYear()} MorphLab`,
  // TODO(client): legal pages (privacy, terms) if needed.
  headings: { site: "Explore", contact: "Contact", follow: "Follow" },
  navLabel: "Footer",
  backToTop: "Back to top",
  links: [...nav.links, nav.page],
  socials,
} as const;

/* ------------------------------------------------------------------ */
/* Hospital explorer (/hospital, lib/hospital.ts)                     */
/* ------------------------------------------------------------------ */

/**
 * Copy for the interactive hospital page. Levels, structure, facade, rooms,
 * furniture and MEP come from the project's Revit models (IFC exports);
 * departments from the architectural room names. Site extras (trees,
 * vehicles, signage) are drawn for context.
 */
export const hospital = {
  // TODO(client): confirm the project may be named publicly; until then it stays generic.
  title: "MorphLab | Hospital in BIM, interactive",
  description:
    "Walk a hospital tower modelled in Revit: every department, every level, and the MEP systems behind the ceilings.",
  eyebrow: "Healthcare BIM",
  projectName: "Hospital tower",
  projectMeta: "Podium P0 to FL9 · Tower FL10 to FL23 · 6 basements",
  /** Where the model comes from (the pill under the title). */
  source: {
    label: "From the project's Revit IFC",
    detail:
      "Structure, facade, rooms, furniture and MEP come from the project's Revit IFC exports. Trees, vehicles and signage are drawn for context.",
  },
  /** Opening build-up: the real frame rises before the facade wraps it. */
  intro: {
    frame: "Structure from the project IFC",
    wrap: "Facade from the architectural IFC",
  },
  backToSite: "Back to morph",
  loading: "Loading the hospital",
  unsupported: {
    title: "This device cannot show the 3D model",
    body: "WebGL is turned off or not available. The department and level lists below still work.",
  },
  hint: { mouse: "Drag to orbit · Scroll to zoom", touch: "Drag to orbit · Pinch to zoom" },
  nav: {
    label: "Hospital explorer",
    tabs: {
      overview: "Overview",
      departments: "Departments",
      floors: "Floors",
      mep: "MEP systems",
      structure: "Structure",
    },
    /** Phones: five tabs share 390 px. */
    short: {
      overview: "Overview",
      departments: "Depts",
      floors: "Floors",
      mep: "MEP",
      structure: "Structure",
    },
  },
  time: {
    label: "Time of day",
    day: "Day",
    night: "Night",
  },
  overview: {
    title: "Inside a hospital tower",
    body: "Emergency, operating theatres, intensive care, imaging and wards, level by level, with every duct, pipe and cable tray that keeps them running. Pick a department, open a floor and step into its rooms, or switch on the MEP systems.",
    /** Values are counted from lib/hospital.ts and the converted MEP models (lib/hospitalMep.ts). */
    stats: { levels: "levels", departments: "departments", mep: "MEP elements" },
    cta: "Explore departments",
    /** Takes the facade off so the structural IFC stands alone. */
    ifc: {
      label: "Structure only",
      on: "Showing the structural IFC alone: slabs, walls, columns, beams and stairs, as modelled in Revit.",
    },
  },
  departments: {
    title: "Departments",
    hint: "Pick a department to fly to its floor.",
    groups: {
      critical: "Critical care",
      surgery: "Surgery",
      diagnostics: "Diagnostics & outpatient",
      inpatient: "Inpatient",
      services: "Services",
    },
    names: {
      emergency: "Emergency",
      icu: "Intensive care (ICU)",
      ccu: "Coronary care (CCU)",
      nicu: "Maternity & NICU",
      theatres: "Operating theatres",
      endoscopy: "Endoscopy",
      cssd: "Sterile services (CSSD)",
      imaging: "Imaging & MRI",
      labs: "Laboratories",
      outpatient: "Outpatient clinics",
      inpatient: "Inpatient wards",
      suites: "VIP suites",
      therapy: "Therapy & staff dining",
      entrance: "Main entrance & auditorium",
      kitchen: "Kitchen & bakery",
      plant: "MEP plant",
      admin: "Administration",
      parking: "Parking",
    },
  },
  floors: {
    title: "Floors",
    hint: "Open a level: the floors above lift away.",
    railLabel: "Levels",
    zones: { tower: "Tower", podium: "Podium", basement: "Basements" },
    close: "Close floor",
  },
  mep: {
    title: "MEP systems",
    hint: "Every duct, pipe and cable tray from the Revit models. Hover a piece to see what it is, click it to follow its system.",
    hintTouch: "Every duct, pipe and cable tray from the Revit models. Tap a piece to follow its system.",
    /** Schematic system names (tools and clinical layers). */
    systems: {
      hvac: "HVAC",
      plumbing: "Plumbing",
      fire: "Fire protection",
      medgas: "Medical gas",
      electrical: "Electrical",
    },
    /** Groups of the converted models (lib/hospitalMep.ts), by discipline. */
    disciplines: {
      hvac: "HVAC",
      plumbing: "Plumbing",
      fire: "Fire protection",
      medgas: "Medical gas",
      electrical: "Electrical",
      lowcurrent: "Low current",
      logistics: "Pneumatic tubes and stores",
      kitchen: "Kitchen equipment",
    },
    /** Counted from the converted models (lib/hospitalMep.ts). */
    totals: { duct: "m of duct", pipe: "m of pipe", tray: "m of cable tray", elements: "elements" },
    all: "All",
    none: "None",
    source:
      "From the Revit IFC exports: HVAC, plumbing, fire protection, medical gas, electrical, low current, kitchen and logistics.",
    loading: "Loading the services",
    /** Element card (click a duct, pipe or piece of equipment). */
    element: {
      kinds: {
        duct: "Duct",
        pipe: "Pipe",
        tray: "Cable tray",
        fitting: "Fitting",
        terminal: "Terminal",
        valve: "Valve",
        equipment: "Equipment",
      },
      system: "System",
      level: "Level",
      length: "Length",
      onLevel: "This system on this level",
      pieces: "pieces",
      noSystem: "Not in a system",
      clear: "Clear",
      hint: { mouse: "Click to follow its system", touch: "Tap another piece, or clear" },
    },
  },
  /** Structure tab (lib/hospitalBuild.ts): the IFC frame, its construction sequence and section cuts. */
  structure: {
    title: "Structure",
    hint: "The real frame from the structural IFC. Press play to watch it go up level by level, or cut it open.",
    sequence: "Construction sequence",
    play: "Play",
    pause: "Pause",
    replay: "Replay",
    stages: {
      basement: "Substructure",
      podium: "Podium frame",
      tower: "Tower frame",
      roof: "Roof",
      done: "Frame complete",
    },
    /** Every figure is measured from the model's solids by tools/ifc/hospital.mjs. */
    quantities: {
      title: "Quantities from the model",
      concrete: "concrete in place",
      of: (total: string) => `of ${total} m³`,
      slab: "Slab area",
      columns: "Columns",
      beams: "Beams",
      grades: {
        "30 MPa": "30 MPa",
        "35 MPa": "35 MPa",
        "40 MPa": "40 MPa",
        "50 MPa": "50 MPa",
        precast: "Precast",
        unset: "Grade not set",
      },
      gradesLabel: "Concrete by grade",
    },
    cuts: "Section box",
    section: "Section A–A",
    plan: "Plan cut",
    off: "Off",
    clear: "Clear cuts",
    // TODO(client): replace with the contractor's programme if they share one.
    note: "Illustrative sequence: bottom-up by level, not the project programme. Quantities are measured from the model's solids, not a bill of quantities.",
    noteShort: "Illustrative sequence. Quantities from the model's solids, not a BOQ.",
    quantitiesTab: "Quantities",
  },
  info: {
    level: "Level",
    departments: "Departments",
    elevation: "Floor level",
    /** Measured from the structural model (lib/hospitalModel.ts). */
    quantities: { concrete: "Concrete", slab: "Slab", columns: "Columns" },
    noDepartment: "Plant, cores and circulation",
    detailed: {
      badge: "MorphLab tools floor",
      body: "Run the MorphLab tools here: they lay out on this floor's real structure and services.",
    },
    standard: "Structure, rooms and services from the Revit models.",
    /** Real services on the opened floor, counted from the converted models. */
    services: "Services on this floor",
    inside: {
      enter: "Step inside",
      exit: "Back to the plan",
      label: "Viewpoint",
      hint: "Under the slab, among the services. Drag to look around.",
    },
    open: "Open floor",
    close: "Back to building",
  },
  /** MorphLab tools run on a detailed floor (lib/hospitalTools.ts). Every figure is counted from the layout. */
  tools: {
    title: "Run a MorphLab tool",
    hint: "Each tool reads this floor's real structure: columns, cores, beam depths.",
    runAll: "Run all four",
    run: "Run",
    replay: "Replay",
    running: "Laying out",
    names: {
      sprinkler: "Sprinkler Designer",
      hangers: "MEP Hangers",
      electrical: "Electrical Automation",
      annotation: "Smart Annotation",
    },
    result: {
      sprinkler: (s: { heads: number; branches: number; pipe: number; moved: number; perHead: number }) =>
        `${s.heads} heads on ${s.branches} branch lines, ${s.pipe} m of pipe. ${s.moved} moved clear of columns. About ${s.perHead} m² per head.`,
      hangers: (s: { hangers: number; rods: number; toBeams: number; toSlab: number; rod: number; longest: number }) =>
        `${s.hangers} supports, ${s.rods} rods cut to the structure above: ${s.toBeams} fix to beams, ${s.toSlab} to the slab. ${s.rod} m of rod, longest ${s.longest} m.`,
      electrical: (s: { fixtures: number; circuits: number; perPhase: Record<"R" | "Y" | "B", number>; wire: number }) =>
        `${s.fixtures} light fittings on ${s.circuits} circuits, phases balanced R ${s.perPhase.R} · Y ${s.perPhase.Y} · B ${s.perPhase.B}. ${s.wire} m of wiring.`,
      annotation: (n: number) => `${n} tags on clean rails, no overlaps. Levels read from the model (BOD, BOP, beam undersides).`,
    },
    // TODO(client): the rules are sample values; replace with the plugins' defaults.
    note: "Sample rules. Counts come from this layout on the real structure.",
  },
  /**
   * Clinical layers on the detailed floors (lib/hospitalClinical.ts). Rooms are illustrative
   * (the IFC is structure only); every figure is counted from that layout and its rules.
   */
  clinical: {
    title: "Clinical layers",
    hint: "How the floor works for patients and staff. Rooms are laid out on the real column grid.",
    layers: { pressure: "Air pressure", gas: "Medical gas", power: "Critical power" },
    rooms: {
      or: "OR",
      sterileCore: "Sterile core",
      sterileStore: "Sterile store",
      clean: "Clean utility",
      soiled: "Soiled utility",
      pacu: "Recovery",
      staff: "Staff",
      icu: "ICU",
      aii: "Isolation (AII)",
      pe: "Protective (PE)",
      nurse: "Nurse base",
      support: "Support",
      plant: "Plant",
      corridor: "Corridor",
    },
    pressure: { 2: "++", 1: "+", 0: "neutral", [-1]: "−" } as Record<number, string>,
    legend: {
      pressure: [
        { tone: 2, label: "Theatre ++" },
        { tone: 1, label: "Positive +" },
        { tone: 0, label: "Neutral" },
        { tone: -1, label: "Negative −" },
      ],
      gas: "One colour per zone valve",
      branches: { critical: "Critical", lifeSafety: "Life safety", equipment: "Equipment", normal: "Normal" },
    },
    ach: (ach: number, oa: number) => `${ach} ACH · ${oa} OA`,
    gases: { o2: "O₂", ma: "MA", vac: "VAC", agss: "AGSS" },
    zvb: (n: number) => `ZVB ${n}`,
    zoneRooms: (n: number) => `${n} rooms`,
    panels: { critical: "Critical branch", lifeSafety: "Life safety", ips: "Isolated power" },
    result: {
      theatres: (s: { or: number; ach: number; oa: number; negative: number; doors: number }) =>
        `${s.or} operating rooms held most positive (${s.ach} ACH, ${s.oa} outdoor), the sterile core positive, ${s.negative} soiled rooms negative. Air moves clean to dirty through ${s.doors} doors.`,
      icu: (s: { icu: number; aii: number; pe: number; ach: number; doors: number }) =>
        `${s.icu} intensive care rooms, ${s.aii} isolation rooms negative and ${s.pe} protective room positive (${s.ach} ACH). Air moves clean to dirty through ${s.doors} doors.`,
      gas: (s: { zones: number; total: number; outlets: string; theatres: boolean }) =>
        `${s.zones} zone valve boxes, ${s.total} outlets: ${s.outlets}.${s.theatres ? " Each theatre on its own valve." : ""}`,
      power: (s: { critical: number; ips: number; normal: number }) =>
        `${s.critical} rooms on the critical branch${s.ips ? `, ${s.ips} theatres on isolated power` : ""}. Corridors on life safety, ${s.normal} rooms on normal power.`,
    },
    // TODO(client): sample rules and an illustrative room layout until the engineer of record's values and the architectural model arrive.
    note: "Illustrative rooms on the real grid. Sample rules after ASHRAE 170 and NFPA 99.",
  },
  /**
   * Room data sheets on the layered detailed floors (lib/hospitalRooms.ts).
   * TODO(client): sizes come from the illustrative room layout, air / gas /
   * power from the sample rules; both change once the architectural model and
   * the engineer of record's room data arrive.
   */
  roomSheet: {
    eyebrow: "Room data sheet",
    pick: "Room data sheet",
    pickNone: "Pick a room",
    // The list part is hidden on phones, which have no room list.
    hint: { mouse: "Click a room on the plan", touch: "Tap a room on the plan", list: ", or pick one here" },
    close: "Close sheet",
    prev: "Previous room",
    next: "Next room",
    of: (n: number, total: number) => `${n} of ${total}`,
    sections: { space: "Space", air: "Air", gas: "Medical gas", power: "Power" },
    fields: {
      area: "Area",
      size: "Size",
      height: "Clear height",
      volume: "Volume",
      pressure: "Pressure",
      ach: "Air changes",
      oa: "Outdoor air",
      supply: "Supply air",
      outdoor: "Outdoor air flow",
      doors: "Doors",
      bays: "Patient bays",
      outlets: "Outlets",
      zone: "Zone valve",
      branch: "Branch",
      ips: "Isolated power",
    },
    pressure: { 2: "Most positive (++)", 1: "Positive (+)", 0: "Neutral", [-1]: "Negative (−)" } as Record<number, string>,
    /** Doors, and which way the air moves through them (clean to dirty). */
    doors: (d: { total: number; out: number; in: number }) => {
      if (d.total === 0) return "None";
      const ways = [d.out ? `air out through ${d.out}` : "", d.in ? `air in through ${d.in}` : ""].filter(Boolean);
      return `${d.total} · ${ways.length ? ways.join(", ") : "balanced"}`;
    },
    perHour: (n: number) => `${n} per hour`,
    flow: (ls: number) => `${ls.toLocaleString("en-US")} L/s`,
    notSet: "Not set",
    none: "None",
    ipsPanel: "Own panel outside the room",
    source:
      "Size from the illustrative layout on the real column grid. Air, gas and power from sample rules after ASHRAE 170 and NFPA 99; air flows worked out from the volume.",
    download: { sheet: "Sheet (SVG)", schedule: "Floor schedule (CSV)", label: "Download" },
    file: {
      sheet: (code: string) => `${code}-room-data-sheet.svg`,
      schedule: (level: string) => `${level}-room-schedule.csv`,
    },
    print: {
      title: "ROOM DATA SHEET",
      keyPlan: (level: string) => `Key plan, level ${level}`,
      project: "Project",
      level: "Level",
      room: "Room",
      date: "Date",
      status: "Status",
      statusValue: "Illustrative, sample rules",
      footer: "Generated in the MorphLab hospital explorer",
    },
    schedule: [
      "Code",
      "Room",
      "Type",
      "Area m2",
      "Clear height m",
      "Volume m3",
      "Pressure",
      "Air changes /h",
      "Outdoor air /h",
      "Supply air L/s",
      "Outdoor air L/s",
      "O2",
      "MA",
      "VAC",
      "AGSS",
      "Zone valve",
      "Branch",
      "Isolated power",
    ],
  },
  /** Tooltip that follows the pointer over the building. */
  tip: {
    open: "Click to open this floor",
    /** Floor card: counted from the architectural model (lib/hospitalArch.ts). */
    rooms: "rooms",
    area: "m² of rooms",
    up: "m up",
    down: "m below ground",
    room: "Click to step inside",
  },
  /** The opened floor's rooms, from the architectural model (tools/ifc/arch.mjs). */
  rooms: {
    view: { label: "Floor view", rooms: "Rooms", services: "Services" },
    title: "Rooms on this floor",
    hint: { mouse: "Hover a room to light it, click to step inside.", touch: "Tap a room to step inside." },
    summary: (rooms: number, area: string) => `${rooms} rooms · ${area} m²`,
    // TODO(client): FL19 to FL21 come without fit-out (ceilings, floor finishes, furniture) in the IFC; ask if it exists.
    noFitout: "Walls, doors and rooms from the model. This floor's fit-out is not in the model yet.",
    /**
     * The medical equipment (beds, monitors, theatre lights, scanners) is drawn by the page by room
     * type: the Revit model has next to none. Always labelled as such.
     */
    // TODO(client): ask for the medical equipment model (Revit families or IFC) to replace the illustrative set.
    equipment: {
      note: "Medical equipment illustrative · not in the Revit model",
      floorNote: "Beds and medical equipment are illustrative, placed by room type. They are not in the Revit model.",
      hidden: "Illustrative equipment hidden",
      /** The show / hide button (pressed: shown). */
      toggle: "Illustrative equipment",
    },
    /** Standing in a room. */
    inRoom: {
      live: "Live 3D view",
      height: "Height",
      area: "Area",
      code: "Model code",
      prev: "Previous room",
      next: "Next room",
      back: "Back to the floor",
      plan: "Where you stand on the floor",
      /** Lifts the room's ceiling off: the floor's services from the MEP IFC show above (pressed: lifted). */
      xray: "Above the ceiling",
      xrayOn: "Ceiling lifted · ducts, pipes, sprinklers and cable trays from the MEP IFC",
    },
    /** Walking the floor in first person, room to room. */
    walk: {
      start: "Walk through this floor",
      play: "Walk through",
      stop: "Stop",
      touring: "Walkthrough",
      hint: {
        mouse: "Click the floor to walk · Drag to look · W A S D",
        touch: "Tap the floor to walk · Drag to look",
      },
      /** Between the rooms the model names (most corridors, and ward bedrooms: only their en-suites are rooms in it). */
      unnamed: "Between rooms",
      unnamedNote: "Not a named room in the model",
      next: (room: string) => `Next: ${room}`,
    },
  },
  /** Patient journey: one patient's route through the departments (the route itself is illustrative). */
  journey: {
    start: "Follow a patient",
    label: "Patient journey",
    close: "Close",
    back: "Back",
    next: "Next",
    replay: "Replay",
    note: "Illustrative route. Departments and levels follow the Revit model.",
    stops: {
      arrival: {
        short: "Ambulance bay",
        title: "Arrival",
        body: "An ambulance pulls in under the emergency canopy. Follow one patient through the building.",
      },
      emergency: {
        short: "Emergency",
        title: "Emergency, P1",
        body: "Assessed and stabilised in the emergency department, one level up from the street.",
      },
      imaging: {
        short: "Imaging",
        title: "Imaging, P5",
        body: "Up the lifts for a scan. Imaging, MRI and the laboratories share this floor.",
      },
      theatres: {
        short: "Theatres",
        title: "Operating theatres, P6",
        body: "One floor up for surgery. P6 is one of the two floors being modelled in full detail.",
      },
      icu: {
        short: "ICU",
        title: "Intensive care, FL10",
        body: "Into the tower to recover under close watch, on the second detailed floor.",
      },
      ward: {
        short: "Ward",
        title: "Inpatient ward, FL19",
        body: "Then a room on the wards, which fill the upper tower from FL18 to FL21.",
      },
      summary: {
        short: "Whole route",
        title: "Five departments, one route",
        body: "Bay to bed through the coordinated model. Every corridor and lift it takes runs past ducts, pipes and medical gas.",
      },
    },
  },
  /** Guided tour: plays by itself (also after a minute without input); any touch hands control back. */
  tour: {
    start: "Take the tour",
    stop: "Stop tour",
    label: "Guided tour",
    // TODO(client): the stand-in tower has a helipad; confirm or drop the rooftop stop.
    stops: {
      night: {
        title: "A hospital, level by level",
        body: "Six basements, a ten-storey podium and the inpatient tower above it: 29 levels from one coordinated model.",
      },
      arrival: {
        title: "Arrivals",
        body: "Ambulances pull in under the emergency canopy, beside the main entrance on P0. The emergency department itself is on P1.",
      },
      roof: {
        title: "Rooftop",
        body: "A plant screen wraps the roof deck, with a helideck raised above it.",
      },
      journey: {
        title: "Follow a patient",
        body: "From the ambulance bay to emergency, imaging, theatres, intensive care and a ward, through the coordinated model.",
      },
      theatres: {
        title: "Operating theatres, P6",
        body: "Open the floor and its ducts, pipes, sprinklers and medical gas lay themselves out from the cores.",
      },
      icu: {
        title: "Intensive care, FL10",
        body: "The second detailed floor. Switch each system on and off to see what runs where.",
      },
      stack: {
        title: "Every level, colour-coded",
        body: "The stack spreads apart by department: critical care, surgery, diagnostics, inpatient and services.",
      },
      mep: {
        title: "Behind the walls",
        body: "Every duct, pipe and cable tray of the MEP models, from HVAC and plumbing to fire, medical gas and electrical, climbing the risers and running along every floor.",
      },
      day: {
        title: "Day and night",
        body: "Drag the clock to watch the building through a whole day.",
      },
    },
  },
} as const;
