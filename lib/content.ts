/**
 * Single source of truth for ALL site copy and plugin data.
 *
 * Rules (CLAUDE.md §2, §11):
 * - Never invent testimonials, client logos, awards or performance numbers.
 * - Everything still waiting on the client is marked `TODO(client)`.
 *   CLIENT-TODO.md is generated from these markers in Phase 10.
 */

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type PluginId = "sprinkler" | "hangers" | "electrical" | "annotation";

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
    "MorphLab builds Revit plugins that automate sprinkler layout, MEP hangers, electrical circuits and tagging, for Revit 2023 to 2026.",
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
    { label: "How it works", href: "#how" },
    { label: "Why MorphLab", href: "#why" },
    { label: "Exhibition", href: "#exhibition" },
    { label: "Contact", href: "#contact" },
  ],
  cta: { label: "Request a demo", href: "#contact" },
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
  meta: ["4 plugins", "Revit 2023–2026", "ISO 19650 tagging"],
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
  title: "Four plugins that do the repetitive MEP work in Revit",
  lead: "Each plugin handles one part of the job your team repeats on every project. Use one, or run all four on the same model.",
  installNote: "All plugins support Revit 2023 to 2026 and install with one installer.",
  seeIn3d: "See it in 3D",
  watchDemo: "Watch demo",
  // TODO(client): remove once final plugin text is supplied.
  sampleNote: "Sample copy, to be replaced with MorphLab's final product text.",
  /** Chapter counter, e.g. "Plugin 02 / 04". */
  chapterLabel: "Plugin",
  /** Hangers stat depends on which systems the scene has built (lib/mep.ts hangerCount). */
  hangersStat: (count: number) => `In this demo: ${count} hangers placed`,
  video: {
    close: "Close video",
    // TODO(client): screen recordings from Revit for each plugin.
    placeholder: "Demo video from Revit coming soon",
  },
} as const;

// TODO(client): final text for each plugin (name, summary, bullets) and demo recordings from Revit.
export const plugins: Plugin[] = [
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
    demoStat: "In this demo: 35 heads on 7 branch lines",
    counterLabel: "Heads placed",
    demoVideo: null, // TODO(client): demo video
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
    demoStat: "In this demo: 12 light fixtures on 4 circuits",
    counterLabel: "Fixtures powered",
    demoVideo: null, // TODO(client): demo video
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
  floorText: "The supply ducts are already in. Keep scrolling to watch each plugin place the rest.",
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
    sprinkler: [
      { label: "Head family", value: "K80" },
      { label: "Spacing", value: "3.0 × 3.0 m" },
      { label: "Branch lines", value: "7" },
      { label: "Host", value: "Level 1 ceiling" },
    ],
    hangers: [
      { label: "Hanger types", value: "Trapeze, clevis" },
      { label: "Services", value: "Duct, pipe, cable tray" },
      { label: "Spacing", value: "By service type" },
      { label: "Family naming", value: "Morph" },
    ],
    electrical: [
      { label: "Mode", value: "Smart Loop" },
      { label: "Fixtures", value: "12 selected" },
      { label: "Phases", value: "R · Y · B" },
      { label: "Circuits", value: "4" },
    ],
    annotation: [
      { label: "Rules", value: "ISO 19650" },
      { label: "Layout", value: "Label rails, no overlaps" },
      { label: "Elevations", value: "BOD / BOP" },
      { label: "View", value: "Level 1 ceiling plan" },
    ],
  } satisfies Record<PluginId, readonly { label: string; value: string }[]>,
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
  links: nav.links,
  socials,
} as const;
