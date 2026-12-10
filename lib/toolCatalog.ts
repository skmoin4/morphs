/**
 * The MorphLab ecosystem: 79 tools in four packages, transcribed from the
 * client's "MorphLab Ecosystem Tool Guide" (2026 edition). Kept apart from
 * content.ts only because of its size; the section copy around it lives in
 * content.ts (toolLibrary). Text is the client's own: do not reword claims.
 * TODO(client): confirm the guide is final and whether every tool ships today.
 */

export type PackageId = "annotation" | "productivity" | "smartdesign" | "isometric";

export interface Tool {
  /** Number in the guide, 1..79. */
  no: number;
  name: string;
  category: string;
  purpose: string;
  features: readonly string[];
  benefits: readonly string[];
  workflow: readonly string[];
}

export interface ToolPackage {
  id: PackageId;
  /** Name as the guide prints it. */
  name: string;
  /** Short tab label. */
  short: string;
  /** Accent: `hex` for inline styles. */
  hex: string;
  /** One line built from the guide's own category list. */
  summary: string;
  tools: readonly Tool[];
}

type Row = [no: number, name: string, purpose: string, features: string[], benefits: string[], workflow: string[]];

/** Tools of one category, in guide order. */
const group = (category: string, rows: Row[]): Tool[] =>
  rows.map(([no, name, purpose, features, benefits, workflow]) => ({
    no,
    name,
    category,
    purpose,
    features,
    benefits,
    workflow,
  }));

/* ------------------------------------------------------------------ */
/* MorphLab-Annotation (tools 1–39)                                   */
/* ------------------------------------------------------------------ */

const annotation: Tool[] = [
  ...group("Room-Wise Views", [
    [
      1,
      "RoomWisePlan",
      "Creates a coordinated set of room-focused floor plan, isometric, and section views for selected rooms.",
      [
        "Processes selected rooms individually",
        "Creates consistently named room views",
        "Applies room-based crops and hides unnecessary section markers",
      ],
      ["Accelerates room documentation", "Improves view consistency", "Reduces repetitive view setup"],
      ["Select Rooms", "Generate Views", "Review Room Documentation"],
    ],
    [
      2,
      "RoomWiseRCP",
      "Creates room-focused reflected ceiling plans, isometric views, and sections for selected rooms.",
      [
        "Generates ceiling plans by room",
        "Creates matching 3D and section views",
        "Uses room boundaries for focused view extents",
      ],
      ["Speeds up ceiling documentation", "Keeps room view sets coordinated", "Reduces manual cropping and naming"],
      ["Select Rooms", "Generate RCP Views", "Review Results"],
    ],
  ]),
  ...group("Plan Tagging", [
    [
      3,
      "Air Terminal Tag",
      "Places consistent tags on visible air terminals in plan views.",
      ["Detects visible air terminals", "Supports type-based filtering", "Uses the selected Revit tag type"],
      ["Reduces manual tagging", "Improves annotation consistency", "Speeds up MEP documentation"],
      ["Open Plan", "Select Tag Settings", "Place Tags"],
    ],
    [
      4,
      "General Model Tag",
      "Automatically tags visible Generic Model elements in the active plan view.",
      ["Collects visible Generic Models", "Filters elements by type", "Places the selected tag family"],
      ["Saves annotation time", "Standardizes tag selection", "Improves drawing completeness"],
      ["Open Plan", "Choose Types and Tag", "Apply"],
    ],
    [
      5,
      "Door Tag",
      "Places standardized door tags on visible doors in plan views.",
      ["Finds visible doors", "Supports door-type filtering", "Applies the selected door tag"],
      ["Speeds up door documentation", "Reduces missed tags", "Maintains consistent graphics"],
      ["Open Plan", "Choose Door Types", "Tag Doors"],
    ],
    [
      6,
      "Room Tag",
      "Places room tags while checking existing annotations and available placement space.",
      [
        "Works with rooms in the active view",
        "Uses the selected room tag type",
        "Checks existing tags and annotation overlap",
      ],
      ["Improves tag placement quality", "Reduces duplicate annotations", "Accelerates room-plan preparation"],
      ["Open Plan", "Select Room Tag", "Place and Review"],
    ],
    [
      7,
      "Wall Tag",
      "Automatically tags visible walls in plan views using selected wall and tag types.",
      ["Detects visible walls", "Supports wall-type filtering", "Places the chosen wall tag"],
      ["Reduces repetitive work", "Improves wall identification", "Standardizes plan annotations"],
      ["Open Plan", "Choose Wall Types", "Tag Walls"],
    ],
    [
      8,
      "Window Tag",
      "Places consistent window tags on visible windows in plan views.",
      ["Finds visible windows", "Filters by window type", "Applies the selected window tag"],
      ["Speeds up window documentation", "Reduces missed elements", "Keeps annotations consistent"],
      ["Open Plan", "Choose Window Types", "Tag Windows"],
    ],
  ]),
  ...group("Elevation Tagging", [
    [
      9,
      "Elevation Door Tag",
      "Tags visible doors in elevation and section-oriented documentation views.",
      ["Collects visible doors", "Supports type filtering", "Uses a selected door tag family"],
      ["Accelerates elevation annotation", "Improves coverage", "Maintains consistent tag standards"],
      ["Open Elevation", "Configure Tagging", "Apply"],
    ],
    [
      10,
      "Elevation Window Tag",
      "Tags visible windows in elevation and section-oriented views.",
      ["Detects visible windows", "Filters by window type", "Places the selected window tag"],
      ["Reduces manual tagging", "Improves elevation clarity", "Standardizes documentation"],
      ["Open Elevation", "Select Window Types", "Tag"],
    ],
    [
      11,
      "Elevation Wall Tag",
      "Places wall tags on visible walls in elevation views.",
      ["Collects visible wall elements", "Supports wall-type filtering", "Applies the chosen wall tag"],
      ["Speeds up wall annotation", "Improves elevation coordination", "Reduces inconsistent tag use"],
      ["Open Elevation", "Choose Wall Types", "Apply Tags"],
    ],
    [
      12,
      "Elevation Electrical Equipment Tag",
      "Tags visible electrical equipment in elevation views.",
      ["Finds electrical equipment in view", "Supports equipment-type filtering", "Uses the selected equipment tag"],
      ["Improves MEP documentation", "Reduces manual selection", "Creates consistent elevation tags"],
      ["Open Elevation", "Choose Equipment Types", "Tag"],
    ],
    [
      13,
      "Elevation Mechanical Equipment Tag",
      "Tags visible mechanical equipment in elevation views.",
      ["Finds mechanical equipment in view", "Supports equipment-type filtering", "Applies the selected tag family"],
      ["Speeds up MEP annotation", "Improves documentation coverage", "Standardizes tag presentation"],
      ["Open Elevation", "Configure Types", "Place Tags"],
    ],
  ]),
  ...group("Isometric Tagging", [
    [
      14,
      "Isometric Door Tag",
      "Places door tags at calculated positions in isometric and 3D views.",
      ["Detects visible doors", "Calculates view-aware tag locations", "Supports configurable tag offsets"],
      ["Makes 3D documentation faster", "Improves tag readability", "Reduces manual repositioning"],
      ["Open Isometric View", "Configure Offset", "Tag Doors"],
    ],
    [
      15,
      "Isometric Window Tag",
      "Places window tags at view-aware locations in isometric and 3D views.",
      ["Finds visible windows", "Calculates isometric tag positions", "Supports tag-type and offset selection"],
      ["Improves 3D annotation speed", "Creates cleaner tag layouts", "Reduces manual placement"],
      ["Open Isometric View", "Configure", "Tag Windows"],
    ],
    [
      16,
      "Isometric Wall Tag",
      "Places wall tags in isometric views with calculated offsets.",
      ["Detects visible walls", "Calculates view-oriented positions", "Supports selected wall and tag types"],
      ["Speeds up 3D wall documentation", "Improves readability", "Maintains consistent offsets"],
      ["Open Isometric View", "Choose Settings", "Tag Walls"],
    ],
    [
      17,
      "Isometric Generic Model Tag",
      "Tags visible Generic Model elements in isometric views using geometric placement.",
      ["Calculates element centroids", "Supports type and tag selection", "Places tags with configurable offsets"],
      ["Improves 3D equipment documentation", "Reduces placement effort", "Creates consistent annotations"],
      ["Open Isometric View", "Select Types", "Place Tags"],
    ],
    [
      18,
      "Isometric Pipe Tag",
      "Places pipe tags in isometric views while searching for clear tag positions.",
      ["Detects visible pipes", "Checks candidate positions for collisions", "Uses configurable placement offsets"],
      ["Reduces overlapping pipe tags", "Speeds up MEP documentation", "Improves drawing legibility"],
      ["Open Isometric View", "Configure", "Place Pipe Tags"],
    ],
  ]),
  ...group("Linked Element Tagging", [
    [
      19,
      "Linked Air Terminal Tag",
      "Tags selected air terminals contained in linked Revit models.",
      ["Supports linked-element selection", "Filters linked air terminals", "Places the selected host-document tag"],
      ["Simplifies linked-model annotation", "Reduces coordination effort", "Improves MEP drawing completeness"],
      ["Select Linked Terminals", "Choose Tag", "Apply"],
    ],
    [
      20,
      "Linked Electrical Equipment Tag",
      "Tags selected electrical equipment from linked Revit models.",
      ["Selects equipment through Revit links", "Uses the selected tag family", "Creates host-view annotations"],
      ["Speeds up linked-model documentation", "Improves coordination", "Reduces manual reference work"],
      ["Select Linked Equipment", "Choose Tag", "Apply"],
    ],
    [
      21,
      "Linked Mechanical Equipment Tag",
      "Tags selected mechanical equipment from linked Revit models.",
      ["Supports linked equipment selection", "Filters the required category", "Places tags in the active host view"],
      ["Accelerates MEP coordination", "Reduces manual tagging", "Keeps host drawings complete"],
      ["Select Linked Equipment", "Configure Tag", "Place"],
    ],
    [
      22,
      "Linked Generic Model Tag",
      "Tags selected Generic Model elements contained in linked Revit models.",
      ["Selects elements through links", "Filters Generic Model instances", "Uses a selected compatible tag"],
      ["Improves linked-model annotation", "Saves selection time", "Standardizes tag output"],
      ["Select Linked Models", "Choose Elements", "Tag"],
    ],
  ]),
  ...group("Dimension", [
    [
      23,
      "Ceiling Panel Dimension",
      "Creates and edits dimensions for selected ceiling panels.",
      [
        "Supports new and edit workflows",
        "Uses panel geometry for references",
        "Provides configurable dimension offsets",
      ],
      ["Speeds up ceiling detailing", "Reduces manual reference picking", "Improves dimension consistency"],
      ["Select Panels", "Configure Dimensions", "Create or Edit"],
    ],
    [
      24,
      "Generic Model Dimension",
      "Creates and edits dimensions for Generic Model elements.",
      [
        "Works with selected Generic Models",
        "Extracts geometric references",
        "Supports horizontal and vertical offsets",
      ],
      ["Reduces detailing time", "Improves measurement consistency", "Simplifies repeated dimensioning"],
      ["Select Elements", "Set Options", "Create Dimensions"],
    ],
    [
      25,
      "Conduit Dimension",
      "Creates dimensions between conduits and relevant wall references.",
      ["Supports all or selected conduits", "Maps conduits to nearby walls", "Creates center-to-wall dimensions"],
      ["Speeds up electrical detailing", "Improves conduit coordination", "Reduces manual dimension placement"],
      ["Choose Scope", "Configure", "Dimension Conduits"],
    ],
    [
      26,
      "Electrical Dimension",
      "Dimensions electrical equipment and fixtures relative to nearby walls.",
      [
        "Supports electrical equipment and fixtures",
        "Finds nearest wall references",
        "Creates horizontal and vertical dimensions",
      ],
      ["Improves installation documentation", "Reduces manual measurements", "Creates consistent offsets"],
      ["Open View", "Configure Scope", "Create Dimensions"],
    ],
    [
      27,
      "Mechanical Dimension",
      "Dimensions mechanical equipment and air terminals relative to nearby walls.",
      [
        "Supports mechanical equipment and terminals",
        "Maps elements to wall references",
        "Creates view-oriented dimensions",
      ],
      ["Speeds up MEP detailing", "Improves coordination accuracy", "Reduces repetitive dimensioning"],
      ["Open View", "Select Settings", "Dimension Elements"],
    ],
    [
      28,
      "Wall Panel Dimension",
      "Creates horizontal and vertical dimensions for selected wall panels.",
      [
        "Uses panel face and edge references",
        "Supports elevation-oriented dimensions",
        "Provides configurable placement",
      ],
      ["Accelerates panel detailing", "Improves fabrication information", "Standardizes dimension layout"],
      ["Select Panels", "Configure", "Create Dimensions"],
    ],
    [
      29,
      "Door Dimension",
      "Creates door dimensions in elevation-oriented views.",
      ["Uses door geometry references", "Identifies top and bottom faces", "Creates vertical dimensions"],
      ["Speeds up door detailing", "Reduces manual reference selection", "Improves dimensional consistency"],
      ["Select Doors", "Configure", "Create Dimensions"],
    ],
    [
      30,
      "Window Dimension",
      "Creates horizontal and vertical dimensions for selected windows.",
      [
        "Extracts window geometry references",
        "Supports elevation dimensions",
        "Uses configurable placement settings",
      ],
      ["Accelerates window detailing", "Improves accuracy", "Reduces repetitive annotation"],
      ["Select Windows", "Set Options", "Create Dimensions"],
    ],
  ]),
  ...group("Schedule", [
    [
      31,
      "Door Schedule",
      "Creates parameter-based door schedules by duplicating a selected schedule template.",
      [
        "Uses an existing schedule as a template",
        "Groups doors by a selected parameter",
        "Creates uniquely named filtered schedules",
      ],
      [
        "Speeds up schedule production",
        "Standardizes schedule formatting",
        "Reduces manual duplication and filtering",
      ],
      ["Select Template", "Choose Parameter", "Create Schedules"],
    ],
    [
      32,
      "Window Schedule",
      "Creates parameter-based window schedules from a selected schedule template.",
      ["Duplicates an existing schedule", "Groups windows by parameter values", "Creates named schedule variants"],
      ["Accelerates window scheduling", "Maintains template consistency", "Reduces manual filters"],
      ["Select Template", "Choose Parameter", "Generate"],
    ],
    [
      33,
      "Wall Panel Schedule",
      "Creates wall-panel schedules grouped by a selected wall parameter.",
      [
        "Uses an existing wall schedule",
        "Creates parameter-specific duplicates",
        "Applies consistent naming and filters",
      ],
      ["Speeds up panel scheduling", "Improves schedule consistency", "Reduces repetitive setup"],
      ["Select Wall Schedule", "Choose Parameter", "Generate"],
    ],
    [
      34,
      "Ceiling Panel Schedule",
      "Creates ceiling-panel schedules grouped by a selected parameter.",
      [
        "Supports ceiling and relevant Generic Model data",
        "Duplicates a selected schedule template",
        "Creates filtered schedule variants",
      ],
      ["Accelerates ceiling scheduling", "Keeps layouts standardized", "Reduces manual schedule work"],
      ["Select Template", "Choose Parameter", "Create"],
    ],
  ]),
  ...group("Filter", [
    [
      35,
      "Copy Filters",
      "Copies selected view filters and their graphic overrides to multiple views or templates.",
      ["Selects a source view", "Copies chosen parameter filters", "Preserves filter override graphics"],
      ["Standardizes view presentation", "Saves repeated setup", "Reduces filter configuration errors"],
      ["Select Source", "Choose Filters and Targets", "Copy"],
    ],
    [
      36,
      "RoomWiseFilter",
      "Applies room-oriented graphic filtering to walls, doors, and windows in project views.",
      [
        "Supports walls, doors, and windows",
        "Creates category-specific overrides",
        "Uses room relationships to organize graphics",
      ],
      ["Improves room review clarity", "Speeds up visual checking", "Creates consistent color-based presentation"],
      ["Choose Room and Categories", "Apply Filters", "Review"],
    ],
  ]),
  ...group("Sheets", [
    [
      37,
      "Sheets Creation",
      "Creates, renames, updates, and duplicates Revit sheets in bulk.",
      [
        "Creates sheets from selected title blocks",
        "Supports batch names and numbers",
        "Bulk-renames and duplicates existing sheets",
      ],
      ["Reduces sheet administration time", "Improves naming consistency", "Accelerates project setup"],
      ["Choose Title Block", "Enter Sheet Data", "Create or Update"],
    ],
  ]),
  ...group("View Tools", [
    [
      38,
      "AutoPlace Views",
      "Places selected plans, legends, and schedules onto sheets using collision-aware packing.",
      [
        "Supports multiple view types",
        "Uses available sheet space",
        "Checks placement collisions and applies fallback placement",
      ],
      ["Speeds up sheet composition", "Improves layout consistency", "Reduces manual view positioning"],
      ["Select Sheet and Views", "Arrange", "Review Placement"],
    ],
    [
      39,
      "Hide Section Markers",
      "Controls section-marker visibility in active or selected views using room-based matching.",
      [
        "Works on one or multiple views",
        "Processes section and viewer markers",
        "Uses room-number relationships for visibility",
      ],
      ["Produces cleaner drawings", "Reduces manual hide operations", "Improves room-view readability"],
      ["Choose Views", "Select Visibility Action", "Apply"],
    ],
  ]),
];

/* ------------------------------------------------------------------ */
/* MorphLab-Productivity (tools 40–47)                                */
/* ------------------------------------------------------------------ */

const productivity: Tool[] = [
  ...group("Schedules", [
    [
      40,
      "Bulk Schedule Creation",
      "Creates multiple Revit schedules through a guided category and field-selection workflow.",
      [
        "Selects schedule categories",
        "Chooses required schedule fields",
        "Creates schedules in one coordinated operation",
      ],
      ["Accelerates schedule setup", "Standardizes selected fields", "Reduces repetitive configuration"],
      ["Choose Categories", "Select Fields", "Create Schedules"],
    ],
  ]),
  ...group("Worksets", [
    [
      41,
      "Bulk Link Worksets",
      "Creates and assigns worksets for linked model instances in bulk.",
      ["Lists linked models", "Creates required worksets", "Assigns links to selected worksets"],
      ["Speeds up worksharing setup", "Improves link organization", "Reduces assignment errors"],
      ["Select Links", "Define Worksets", "Create and Assign"],
    ],
  ]),
  ...group("Families", [
    [
      42,
      "Family Revisor",
      "Reviews, edits, imports, exports, and organizes Revit family and type information.",
      [
        "Supports loadable and system families",
        "Provides filtering and batch editing",
        "Includes repository, import, export, and workset workflows",
      ],
      ["Centralizes family management", "Improves content consistency", "Reduces repetitive family administration"],
      ["Choose Family Workflow", "Review or Edit", "Apply Changes"],
    ],
  ]),
  ...group("Levels", [
    [
      43,
      "Level Bubble",
      "Controls level bubble visibility and presentation across selected levels.",
      ["Lists project levels", "Supports bulk selection", "Applies level-end bubble settings"],
      ["Speeds up elevation cleanup", "Improves level consistency", "Reduces repetitive visibility changes"],
      ["Select Levels", "Choose Bubble Settings", "Apply"],
    ],
  ]),
  ...group("Data Mapping", [
    [
      44,
      "Linked Rooms Data Mapping",
      "Transfers room or roof-related data from linked models to selected host-model elements.",
      [
        "Supports selected Revit links",
        "Maps room and roof parameters",
        "Uses spatial matching and nearest-element fallbacks",
      ],
      [
        "Improves multidisciplinary coordination",
        "Reduces manual data entry",
        "Keeps host parameters aligned with linked models",
      ],
      ["Choose Links and Categories", "Map Parameters", "Update Elements"],
    ],
  ]),
  ...group("Publishing", [
    [
      45,
      "ProSheets",
      "Exports sheets and views to PDF or DWG from active, local, or cloud Revit models.",
      [
        "Supports PDF and DWG export",
        "Works with multiple models",
        "Provides naming, format, printer, and export-setup controls",
      ],
      ["Accelerates drawing publication", "Standardizes export naming", "Reduces manual model-by-model output"],
      ["Select Models and Views", "Configure Output", "Export"],
    ],
  ]),
  ...group("Excel Integration", [
    [
      46,
      "TableGen",
      "Creates and refreshes Revit tables, legends, drafting views, or schedules from Excel data.",
      [
        "Reads selected Excel worksheets",
        "Reproduces text, borders, and formatting",
        "Supports saved and refreshable import tasks",
      ],
      ["Keeps Revit tables aligned with Excel", "Reduces redrafting", "Improves data-presentation consistency"],
      ["Select Excel Source", "Choose Output Type", "Create or Refresh"],
    ],
  ]),
  ...group("Quality Control", [
    [
      47,
      "Warning Manager",
      "Organizes Revit warnings and provides tools to inspect, isolate, and resolve affected elements.",
      [
        "Groups and filters warnings",
        "Zooms to or isolates related elements",
        "Provides warning-specific resolution actions and statistics",
      ],
      ["Speeds up model cleanup", "Improves issue visibility", "Supports systematic quality control"],
      ["Load Warnings", "Filter and Inspect", "Resolve or Review"],
    ],
  ]),
];

/* ------------------------------------------------------------------ */
/* MorphLab-SmartDesign (tools 48–72)                                 */
/* ------------------------------------------------------------------ */

const smartdesign: Tool[] = [
  ...group("HVAC & Airflow", [
    [
      48,
      "AHU Zoning",
      "Creates HVAC zones by grouping spaces according to selected AHU-related parameter values.",
      [
        "Loads space parameters and phases",
        "Previews space groupings",
        "Creates zones from AHU tags while checking existing names",
      ],
      ["Accelerates HVAC zoning", "Improves naming consistency", "Reduces manual space grouping"],
      ["Choose Phase and AHU Parameter", "Preview", "Create Zones"],
    ],
    [
      49,
      "Airflow Diagram",
      "Generates Revit airflow diagram views and content from structured Excel data.",
      [
        "Reads airflow data from Excel",
        "Creates floor-plan diagram content",
        "Places families and connector lines using cached room data",
      ],
      ["Automates schematic production", "Improves consistency with calculations", "Reduces manual diagram drafting"],
      ["Select Excel Data", "Configure", "Generate Diagram"],
    ],
    [
      50,
      "Airflow Validation",
      "Validates airflow performance using space and equipment parameters.",
      ["Checks capacity", "Checks airflow balance", "Evaluates air changes per hour and produces a summary"],
      ["Identifies design issues early", "Speeds up engineering review", "Creates consistent validation results"],
      ["Select Parameters", "Run Checks", "Review Summary"],
    ],
  ]),
  ...group("CAD & Rooms", [
    [
      51,
      "CAD2BIM",
      "Converts selected CAD geometry and block information into coordinated Revit building elements.",
      [
        "Reads CAD layers, lines, polylines, and blocks",
        "Supports walls, panels, ceilings, doors, and windows",
        "Provides configuration, preview, selection, and rollback-oriented workflows",
      ],
      [
        "Accelerates CAD-to-BIM conversion",
        "Reduces manual modeling",
        "Improves consistency with source drawings",
      ],
      ["Select CAD and Layers", "Configure Element Types", "Create BIM Elements"],
    ],
    [
      52,
      "CAD Room Mapper",
      "Maps text from the original DWG file to Room parameters in Revit.",
      [
        "Reads DWG TEXT and MTEXT including nested blocks",
        "Filters selected CAD layers and Revit levels",
        "Writes selected values to writable Room text parameters",
      ],
      ["Reduces room-data entry", "Preserves CAD information", "Improves CAD-to-Revit coordination"],
      ["Select CAD and DWG", "Choose Layers and Parameter", "Map Rooms"],
    ],
    [
      53,
      "CAD Grid Creator",
      "Converts grid linework from an imported CAD drawing into native Revit grids.",
      [
        "Reads Line and PolyLine geometry",
        "Supports selected CAD layers and Revit grid types",
        "Skips diagonal, invalid, and duplicate segments",
      ],
      ["Reduces repetitive grid creation", "Minimizes alignment errors", "Produces editable native Revit grids"],
      ["Select CAD Import", "Choose Layers and Grid Type", "Create Grids"],
    ],
    [
      54,
      "Room Data Management",
      "Imports or maps structured external data to Revit Room parameters.",
      ["Browses supported spreadsheet data", "Lists available sheets and mappings", "Updates selected Room parameters"],
      ["Reduces manual room-data entry", "Improves data consistency", "Speeds up room information management"],
      ["Select Data File", "Configure Mapping", "Update Rooms"],
    ],
    [
      55,
      "Room Mapper",
      "Assigns room information to related model elements and room-profile components.",
      [
        "Supports rooms on selected levels",
        "Works with coving, floor, railing, and suspension-joint types",
        "Maps selected room parameters to writable element parameters",
      ],
      ["Improves room-based coordination", "Reduces manual parameter entry", "Creates consistent element identification"],
      ["Choose Level and Element Types", "Map Parameters", "Review"],
    ],
    [
      56,
      "Room Profile Placement",
      "Creates room-based profile elements for 3D coving, suspension joints, and continuous L-angle railings.",
      [
        "Processes all or selected rooms on a level",
        "Uses room boundaries and selected Puff wall types",
        "Creates continuous geometric paths with controlled gap handling",
      ],
      ["Automates room-edge detailing", "Improves geometric continuity", "Reduces manual profile placement"],
      ["Choose Profile Mode and Level", "Select Types or Rooms", "Create Profiles"],
    ],
    [
      57,
      "RoomWiseFloor",
      "Creates floor elements from selected Room boundaries.",
      [
        "Filters and selects rooms",
        "Uses selected floor types and target levels",
        "Sets comments and can isolate created elements",
      ],
      ["Accelerates room-based floor creation", "Reduces boundary tracing", "Improves element identification"],
      ["Choose Rooms and Floor Type", "Create Floors", "Review or Isolate"],
    ],
  ]),
  ...group("Wall & Panel", [
    [
      58,
      "Element No Assigner",
      "Assigns structured identification numbers to wall panels, doors, and windows.",
      [
        "Provides category-specific workflows",
        "Uses selected types and writable parameters",
        "Can create supporting persistent schedules",
      ],
      ["Standardizes element numbering", "Improves schedules and tracking", "Reduces manual identification work"],
      ["Choose Category and Types", "Select Parameter Rules", "Assign Numbers"],
    ],
    [
      59,
      "Conduits Count",
      "Counts conduits associated with wall panels and writes the result to a selected numeric parameter.",
      [
        "Filters walls by level",
        "Checks conduit positions against wall geometry",
        "Updates a selected writable numeric parameter",
      ],
      ["Automates panel coordination data", "Reduces manual counting", "Improves schedule accuracy"],
      ["Choose Level and Parameter", "Analyze", "Write Counts"],
    ],
    [
      60,
      "Conduit Position",
      "Classifies conduit positions relative to wall panels and writes position codes to a text parameter.",
      [
        "Groups nearby conduits",
        "Classifies centre, left, and right positions",
        "Merges results into a selected wall text parameter",
      ],
      ["Improves fabrication information", "Reduces manual classification", "Creates consistent position coding"],
      ["Choose Level and Parameter", "Analyze Conduits", "Write Positions"],
    ],
    [
      61,
      "CivilWall Gap",
      "Moves complete Puff wall panels to achieve the required gap from nearby Civil walls.",
      [
        "Selects Civil and Puff wall types",
        "Supports parallel and perpendicular orientation modes",
        "Finds the nearest qualifying Civil wall using orientation and overlap",
      ],
      ["Corrects panel placement quickly", "Preserves wall length", "Improves coordination with Civil walls"],
      ["Choose Level, Wall Types, and Orientation", "Set Gap", "Apply"],
    ],
    [
      62,
      "End Cap",
      "Identifies wall-end conditions and assigns selected end-cap information to wall parameters.",
      [
        "Filters by level and wall type",
        "Compares Civil and Puff wall relationships",
        "Writes results from selected parameter sources",
      ],
      ["Automates end-condition data", "Improves panel documentation", "Reduces manual parameter updates"],
      ["Choose Level and Wall Types", "Select Parameters", "Apply"],
    ],
  ]),
  ...group("Door Tools", [
    [
      63,
      "Door Top Panel",
      "Identifies wall panels located above doors and records their relationship in a selected wall parameter.",
      [
        "Filters by level",
        "Finds relevant door and wall-panel relationships",
        "Writes or merges values into a wall text parameter",
      ],
      ["Improves panel coordination", "Reduces manual identification", "Supports clearer fabrication data"],
      ["Choose Level and Parameter", "Analyze Doors", "Update Panels"],
    ],
    [
      64,
      "Opening Thickness Assigner",
      "Assigns door and window opening thickness values based on selected Civil wall conditions.",
      [
        "Supports doors and windows",
        "Selects qualifying Civil wall types",
        "Writes calculated thickness to compatible numeric parameters",
      ],
      ["Standardizes opening data", "Reduces manual measurement", "Improves coordination with wall construction"],
      ["Choose Opening Category and Walls", "Select Parameter", "Assign Thickness"],
    ],
    [
      65,
      "Door Orientation Assigner",
      "Determines door orientation and writes the result to a selected parameter.",
      [
        "Supports selected door types",
        "Handles single and double-door logic",
        "Records orientation values and processing status",
      ],
      ["Automates door classification", "Improves schedule consistency", "Reduces manual checking"],
      ["Choose Door Types and Parameter", "Analyze", "Assign Orientation"],
    ],
    [
      66,
      "Door Type - Civil / Partition",
      "Classifies doors according to whether they are hosted by Civil or Partition wall types.",
      [
        "Selects Civil and Partition wall types",
        "Supports instance or type parameters",
        "Writes the resulting door classification",
      ],
      ["Improves door schedules", "Automates host-based classification", "Reduces manual data entry"],
      ["Select Wall Types and Door Parameter", "Classify", "Update"],
    ],
    [
      67,
      "Door Shutter Type",
      "Assigns shutter classifications to single and double doors.",
      [
        "Separates single and double-door types",
        "Uses selected writable door parameters",
        "Processes all matching door instances",
      ],
      ["Standardizes shutter information", "Improves door schedules", "Reduces manual classification"],
      ["Choose Door Types and Parameter", "Configure Values", "Assign"],
    ],
  ]),
  ...group("Window Tools", [
    [
      68,
      "View Panel Glass Size",
      "Reads window dimensions and assigns glass width and height values to selected parameters.",
      [
        "Selects supported window types",
        "Reads width and height parameters",
        "Writes values to compatible glass-size parameters",
      ],
      ["Automates glass-size data", "Improves window schedules", "Reduces manual dimension transfer"],
      ["Choose Window Types and Parameters", "Calculate", "Update"],
    ],
    [
      69,
      "Round Corner VP",
      "Identifies wall panels associated with round-corner view-panel windows and records the relationship.",
      [
        "Filters by level and window family",
        "Finds related wall-panel geometry",
        "Writes results to a selected wall text parameter",
      ],
      ["Improves view-panel coordination", "Reduces manual identification", "Supports fabrication schedules"],
      ["Choose Level, Window Families, and Parameter", "Analyze", "Update"],
    ],
    [
      70,
      "Square Corner VP",
      "Identifies adjacent and bottom panels for square-corner view-panel windows.",
      [
        "Filters by level and window family",
        "Finds adjacent and lower wall panels",
        "Uses geometric fallback matching and writes results to a wall parameter",
      ],
      ["Improves panel-window coordination", "Automates relationship data", "Reduces manual checking"],
      ["Choose Level and Families", "Analyze Panels", "Update Parameter"],
    ],
  ]),
  ...group("Space Tools", [
    [
      71,
      "Space Creation",
      "Creates MEP Spaces from Rooms contained in a selected Revit link.",
      [
        "Selects Revit links and phases",
        "Enables room-bounding when required",
        "Creates spaces and copies selected Room data",
      ],
      ["Accelerates MEP space setup", "Improves architectural coordination", "Reduces manual space placement"],
      ["Choose Link and Phase", "Configure Mapping", "Create Spaces"],
    ],
    [
      72,
      "Space Mapping",
      "Maps selected Room parameters to selected MEP Space parameters.",
      [
        "Loads available Room and Space parameters",
        "Supports multiple mapping entries",
        "Transfers values using configured parameter pairs",
      ],
      ["Keeps room and space data aligned", "Reduces manual updates", "Improves multidisciplinary schedules"],
      ["Choose Room and Space Parameters", "Add Mappings", "Apply"],
    ],
  ]),
];

/* ------------------------------------------------------------------ */
/* MorphLab-Isometric (tools 73–79)                                   */
/* ------------------------------------------------------------------ */

const isometric: Tool[] = [
  ...group("Export", [
    [
      73,
      "Export ISO",
      "Generates piping isometric drawings from the active Revit model using the selected project configuration and drawing template.",
      [
        "Works from 3D or floor-plan views",
        "Builds isometric piping data from model elements and project parameters",
        "Applies symbol, drawing-number, template, unit, and line-condition settings before export",
      ],
      [
        "Accelerates isometric drawing production",
        "Improves consistency between the Revit model and issued drawings",
        "Reduces manual piping-data preparation",
      ],
      ["Open 3D or Floor View", "Select Template", "Validate Piping Data", "Export ISO"],
    ],
  ]),
  ...group("Mandatory Configuration", [
    [
      74,
      "Symbol Legend",
      "Maps Revit piping components to the symbols and material information required for isometric generation.",
      [
        "Reviews detected piping components and loaded families",
        "Configures symbol keys, descriptions, bolts, and gaskets",
        "Supports Excel import and export for configuration data",
      ],
      [
        "Standardizes isometric symbols",
        "Improves component recognition during export",
        "Simplifies reuse and maintenance of mapping data",
      ],
      ["Load Model Components", "Assign Symbols and Data", "Validate", "Save"],
    ],
    [
      75,
      "Drawing No. Setup",
      "Defines how drawing numbers, line conditions, messages, and PCF attributes are assembled from Revit parameters.",
      [
        "Builds drawing numbers from parameter-based rules",
        "Configures line-condition and message parameters",
        "Maps Revit values to PCF component attributes",
      ],
      [
        "Creates consistent drawing identification",
        "Reduces manual numbering errors",
        "Aligns exported data with project standards",
      ],
      ["Select Revit Parameters", "Configure Numbering Rules", "Define Attributes", "Save"],
    ],
  ]),
  ...group("Supplementary Configuration", [
    [
      76,
      "ISO Generation Settings",
      "Configures isometric drawing templates, title blocks, layout rules, and presentation options.",
      [
        "Creates, copies, and edits drawing templates",
        "Configures title blocks, BOM columns, line conditions, and user messages",
        "Provides drawing preview and north-direction settings",
      ],
      [
        "Standardizes isometric drawing appearance",
        "Supports project-specific deliverable requirements",
        "Reduces repeated setup before export",
      ],
      ["Choose Project Template", "Configure Layout and Data", "Preview", "Save"],
    ],
  ]),
  ...group("Project", [
    [
      77,
      "Switch Project",
      "Changes the active MorphLab-Isometric project configuration used by the ribbon tools.",
      [
        "Lists available project configurations",
        "Updates the active project selection",
        "Immediately refreshes the project name shown on the ribbon",
      ],
      [
        "Makes project changes quick",
        "Prevents configuration mixing",
        "Keeps export settings aligned with the selected project",
      ],
      ["Open Switch Project", "Select Available Project", "Confirm"],
    ],
    [
      78,
      "Project Workspace",
      "Creates, copies, imports, exports, and removes MorphLab-Isometric project workspaces.",
      [
        "Copies an existing project into a new workspace",
        "Imports and exports project configuration packages",
        "Provides controlled project deletion and workspace management",
      ],
      ["Simplifies project setup", "Supports configuration sharing and backup", "Encourages reusable project standards"],
      ["Choose Source Project", "Create, Import, or Export Workspace", "Confirm"],
    ],
  ]),
  ...group("P&ID", [
    [
      79,
      "Smart P&ID",
      "Reads block attributes from a selected DWG or DXF layer and displays them in a searchable Revit dockable panel.",
      [
        "Browses DWG and DXF files and lists available layers",
        "Extracts paired block-attribute values from the selected layer",
        "Searches, copies, and monitors matching attribute values on Revit pipes",
      ],
      [
        "Improves P&ID-to-model coordination",
        "Makes CAD attributes easy to review and reuse",
        "Reduces manual comparison between drawings and Revit piping",
      ],
      ["Select CAD File", "Choose Layer", "Load Attributes", "Review in Dockable Panel"],
    ],
  ]),
];

/* ------------------------------------------------------------------ */
/* Packages                                                           */
/* ------------------------------------------------------------------ */

/*
 * Package accents match the 3D chapters: Annotation is Smart Annotation's cyan,
 * SmartDesign its chapter blue.
 * Productivity is paper white (its chapter is about sheets), Isometric mint.
 */
export const TOOL_PACKAGES: readonly ToolPackage[] = [
  {
    id: "annotation",
    name: "MorphLab-Annotation",
    short: "Annotation",
    hex: "#6FE3FF",
    summary: "Room-wise views, tagging in plan, elevation, isometric and linked models, dimensions, schedules, filters and sheets.",
    tools: annotation,
  },
  {
    id: "productivity",
    name: "MorphLab-Productivity",
    short: "Productivity",
    hex: "#F5F8FA",
    summary: "Bulk schedules and worksets, family management, data mapping, PDF and DWG publishing, Excel tables and warnings.",
    tools: productivity,
  },
  {
    id: "smartdesign",
    name: "MorphLab-SmartDesign",
    short: "SmartDesign",
    hex: "#1BA3E0",
    summary: "HVAC zoning and airflow, CAD to BIM, room data, wall panel, door, window and MEP space tools.",
    tools: smartdesign,
  },
  {
    id: "isometric",
    name: "MorphLab-Isometric",
    short: "Isometric",
    hex: "#5FE3B0",
    summary: "Piping isometric export with symbol, drawing number and template setup, project workspaces and Smart P&ID.",
    tools: isometric,
  },
];

export const ALL_TOOLS: readonly (Tool & { pkg: PackageId })[] = TOOL_PACKAGES.flatMap((p) =>
  p.tools.map((t) => ({ ...t, pkg: p.id })),
);

/** Categories of a package, in guide order. */
export const categoriesOf = (pkg: ToolPackage): string[] => [...new Set(pkg.tools.map((t) => t.category))];
