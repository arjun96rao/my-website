import {
  BRICK_GAP,
  BRICK_HEIGHT,
  PIN_RADIUS,
  PLATE_HEIGHT,
  STUD_PITCH,
  TUBE_INNER_R,
  TUBE_OUTER_R,
  type EraBlueprint,
  type FaceKey,
  type LayoutVerificationReport,
  type LegoPieceSpec,
  type RawBrickDef,
  type TubeOrPinSpec,
} from "./types";

export function hexToRgb01(hex: string): readonly [number, number, number] {
  const clean = hex.replace("#", "");
  const n = Number.parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
}

/**
 * Six chronological eras matching Arjun's 8 whiteboard photos (1 stud = 1 month).
 * Unified single frosted color family per era (body, studs, undersides, and brighter same-hue bevel edges).
 * Thin 1/3-height LEGO build plates use dark architectural graphite-navy with subtle era-tinted hairlines.
 */
export const ERA_BLUEPRINTS: readonly EraBlueprint[] = [
  {
    eraIndex: 0,
    eraId: "origins",
    eraSubtitle: "ORIGINS",
    eraHeadline: "Builder Foundations",
    months: 120, // 12 x 10 = 120 studs
    plateX0: -6,
    plateZ0: -5,
    plateW: 12,
    plateD: 10,
    brickLayerCount: 1,
    colorHex: "#2D6EB8",
    edgeHex: "#6CB0FA",
    plateHex: "#18283D",
    plateEdgeHex: "#3C6596",
    motif: "hex",
    eraHook: "Ten years of mixed LEGO Technic buckets, custom Pokémon ROM worlds, modded Beyblades, court sports, and fusion cooking.",
  },
  {
    eraIndex: 1,
    eraId: "mit-manipal",
    eraSubtitle: "MIT MANIPAL",
    eraHeadline: "B.Tech CS & Applied Logic",
    months: 48, // 8 x 6 = 48 studs (centered on 12 x 10)
    plateX0: -4,
    plateZ0: -3,
    plateW: 8,
    plateD: 6,
    brickLayerCount: 1,
    colorHex: "#4663D9",
    edgeHex: "#829BFF",
    plateHex: "#1A2940",
    plateEdgeHex: "#4C64B8",
    motif: "circuit",
    eraHook: "B.Tech CS & Engineering — aced live networking, cryptography, and switching labs while sharpening expected-value thinking at poker.",
  },
  {
    eraIndex: 2,
    eraId: "cerner",
    eraSubtitle: "CERNER",
    eraHeadline: "Population Health Systems",
    months: 40, // 8 x 5 = 40 studs (steps 1 stud back from front of 8 x 6)
    plateX0: -4,
    plateZ0: -3,
    plateW: 8,
    plateD: 5,
    brickLayerCount: 1,
    colorHex: "#1E95B5",
    edgeHex: "#5AD0F0",
    plateHex: "#192A40",
    plateEdgeHex: "#357E99",
    motif: "pulse",
    eraHook: "Full-stack population health engineering at Oracle Health — rewrote a bottlenecked Hadoop MapReduce job for 90% lower load and 3× speed.",
  },
  {
    eraIndex: 3,
    eraId: "covid-transition",
    eraSubtitle: "COVID TRANSITION",
    eraHeadline: "Creative Reset & Biotech Spark",
    months: 12, // 6 x 2 = 12 studs (authentic narrow transition waist)
    plateX0: -3,
    plateZ0: -1,
    plateW: 6,
    plateD: 2,
    brickLayerCount: 1,
    colorHex: "#717EC9",
    edgeHex: "#A6B1FA",
    plateHex: "#1B2A42",
    plateEdgeHex: "#5F6BA8",
    motif: "prism",
    eraHook: "Creative reset shipping three innovation projects with a 6-country design-thinking cohort and training 7 dogs into a biotech spark.",
  },
  {
    eraIndex: 4,
    eraId: "uc-san-diego",
    eraSubtitle: "UC SAN DIEGO",
    eraHeadline: "Rady MBA & Deep-Tech Ventures",
    months: 24, // 6 x 4 = 24 studs (bridges cleanly over 6 x 2 waist; 2 interlocked brick layers)
    plateX0: -3,
    plateZ0: -2,
    plateW: 6,
    plateD: 4,
    brickLayerCount: 2,
    colorHex: "#F26A1B",
    edgeHex: "#FFA266",
    plateHex: "#1C2B40",
    plateEdgeHex: "#9E532A",
    motif: "orbit",
    eraHook: "Rady MBA Dean's Award, RSA & Tech/Bio club leadership, NSF I-Corps 3D wireless sensing (StartR Silver), DoD i4NS wildfire recon, and GenAI UX.",
  },
  {
    eraIndex: 5,
    eraId: "ambytech",
    eraSubtitle: "AMBYTECH",
    eraHeadline: "Hardware + Agentic AI",
    months: 32, // 8 x 4 = 32 studs (bridges cleanly over 6 x 4; 2 interlocked brick layers)
    plateX0: -4,
    plateZ0: -2,
    plateW: 8,
    plateD: 4,
    brickLayerCount: 2,
    colorHex: "#F6C21A",
    edgeHex: "#FFE47A",
    plateHex: "#1E2E45",
    plateEdgeHex: "#A88A2A",
    motif: "crown",
    eraHook: "Sole AI PM — custom OSHA POV safety-glasses kit and agentic maintenance workflows across 6 US/India factory pilots (2-week outage cut to 6 hours).",
  },
];

const RAW_ERA_BRICKS: readonly (readonly RawBrickDef[])[] = [
  // Era 0: Origins (12 x 10 = 120 studs, 1 brick layer, mostly unlabeled structural quilt + 5 clean anchors)
  [
    { id: "orig-fill-fl", brickLayer: 0, x0: -6, z0: 3, w: 1, d: 2, slide: [-1, 0] },
    {
      id: "orig-lego-technic",
      brickLayer: 0,
      x0: -5,
      z0: 3,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "LEGO & Technic",
      hook: "A decade of hand-me-down LEGO, Bionicle, and Technic sets remixed from one giant bucket into original machines.",
    },
    { id: "orig-fill-fc", brickLayer: 0, x0: -1, z0: 3, w: 1, d: 2, slide: [0, 1] },
    { id: "orig-fill-bridge", brickLayer: 0, x0: 0, z0: 1, w: 2, d: 4, slide: [0, 1] },
    {
      id: "orig-pokemon-roms",
      brickLayer: 0,
      x0: 2,
      z0: 3,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Pokémon ROMs",
      hook: "Crossed from player to builder — designing custom tile maps, wild encounter tables, and 6-slot Ruby/Sapphire trainer curves.",
    },
    { id: "orig-fill-ml", brickLayer: 0, x0: -6, z0: 1, w: 6, d: 2, slide: [-1, 0] },
    { id: "orig-fill-mr", brickLayer: 0, x0: 2, z0: 1, w: 4, d: 2, slide: [1, 0] },
    { id: "orig-fill-cl", brickLayer: 0, x0: -6, z0: -1, w: 4, d: 2, slide: [-1, 0] },
    {
      id: "orig-beyblades",
      brickLayer: 0,
      x0: -6,
      z0: -5,
      w: 2,
      d: 4,
      slide: [-1, 0],
      title: "Beyblades",
      hook: "Modding attack rings, weight disks, and 68-tooth Dragon Ripcord launches to test momentum inside reverse-dome stadiums.",
    },
    { id: "orig-fill-bl", brickLayer: 0, x0: -4, z0: -5, w: 2, d: 4, slide: [0, -1] },
    { id: "orig-fill-bc1", brickLayer: 0, x0: -2, z0: -5, w: 2, d: 6, slide: [0, -1] },
    { id: "orig-fill-bc2", brickLayer: 0, x0: 0, z0: -5, w: 2, d: 6, slide: [0, -1] },
    { id: "orig-fill-bc3", brickLayer: 0, x0: 2, z0: -5, w: 2, d: 6, slide: [0, -1] },
    {
      id: "orig-court-sports",
      brickLayer: 0,
      x0: 4,
      z0: -2,
      w: 2,
      d: 3,
      slide: [1, 0],
      title: "Court Sports",
      hook: "Basketball shooting arcs and three-touch volleyball rallies — reading teammates' spatial tempo a split-second ahead.",
    },
    {
      id: "orig-fusion-cooking",
      brickLayer: 0,
      x0: 4,
      z0: -5,
      w: 2,
      d: 3,
      slide: [1, 0],
      title: "Fusion Cooking",
      hook: "Paneer butter masala roti lasagna, rajma shakshuka, and precision knife craft with handmade Japanese Damascus Gyutos.",
    },
  ],

  // Era 1: MIT Manipal (8 x 6 = 48 studs, 1 brick layer: CS & Networks 2x6 largest, Poker & EV 2x3, Cryptography & Labs 2x3, + 4 fillers)
  [
    {
      id: "mit-cs-networks",
      brickLayer: 0,
      x0: -4,
      z0: 1,
      w: 6,
      d: 2,
      slide: [0, 1],
      title: "CS & Networks",
      hook: "B.Tech CS & Engineering — thrived on live protocols, Computer Networks, Data Structures, and Switching Circuits.",
    },
    {
      id: "mit-poker-ev",
      brickLayer: 0,
      x0: 2,
      z0: 0,
      w: 2,
      d: 3,
      slide: [1, 0],
      title: "Poker & EV",
      hook: "Judging decisions by math and imperfect information rather than outcomes — sizing risk strictly to expected value.",
    },
    {
      id: "mit-crypto-labs",
      brickLayer: 0,
      x0: 2,
      z0: -3,
      w: 2,
      d: 3,
      slide: [1, 0],
      title: "Cryptography & Labs",
      hook: "Back-bencher in rote lectures, front-runner whenever ciphers, applied logic, or hands-on systems labs were on the bench.",
    },
    { id: "mit-fill-l1", brickLayer: 0, x0: -4, z0: -1, w: 2, d: 2, slide: [-1, 0] },
    { id: "mit-fill-l2", brickLayer: 0, x0: -4, z0: -3, w: 2, d: 2, slide: [-1, 0] },
    { id: "mit-fill-b1", brickLayer: 0, x0: -2, z0: -3, w: 2, d: 4, slide: [0, -1] },
    { id: "mit-fill-b2", brickLayer: 0, x0: 0, z0: -3, w: 2, d: 4, slide: [0, -1] },
  ],

  // Era 2: Cerner (8 x 5 = 40 studs, 1 brick layer: Hadoop MapReduce 2x4, Population Health 2x4, Hospital Analytics 2x3, Cerner Internship 2x2, + fillers)
  [
    {
      id: "cerner-hadoop",
      brickLayer: 0,
      x0: -4,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Hadoop MapReduce",
      hook: "Tracked down a distributed pipeline bottleneck solo and rewrote the MapReduce job: 90% less cluster load and 3× faster.",
    },
    {
      id: "cerner-pop-health",
      brickLayer: 0,
      x0: 0,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Population Health",
      hook: "Three years shipping full-stack clinical population health systems across shared hospital Hadoop clusters in Bangalore.",
    },
    {
      id: "cerner-analytics",
      brickLayer: 0,
      x0: 2,
      z0: -3,
      w: 2,
      d: 3,
      slide: [1, 0],
      title: "Hospital Analytics",
      hook: "Production clinical risk pipelines covering sepsis, readmission, VTE, and palliative care workflows.",
    },
    {
      id: "cerner-internship",
      brickLayer: 0,
      x0: -4,
      z0: -2,
      w: 2,
      d: 2,
      slide: [-1, 0],
      title: "Cerner Internship",
      hook: "Six-month engineering internship that launched full-time systems ownership on Oracle Health's analytics platform.",
    },
    { id: "cerner-fill-pin", brickLayer: 0, x0: -4, z0: -3, w: 2, d: 1, slide: [0, -1] },
    { id: "cerner-fill-b1", brickLayer: 0, x0: -2, z0: -3, w: 2, d: 3, slide: [0, -1] },
    { id: "cerner-fill-b2", brickLayer: 0, x0: 0, z0: -3, w: 2, d: 3, slide: [0, -1] },
  ],

  // Era 3: COVID Transition (6 x 2 = 12 studs, 1 brick layer: 2x4 Emeritus PGDID + 2x2 Dog Training)
  [
    {
      id: "covid-pgdid",
      brickLayer: 0,
      x0: -3,
      z0: -1,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Emeritus PGDID",
      hook: "Shipped three lean customer-discovery innovation projects across time zones with a 6-country interdisciplinary cohort.",
    },
    {
      id: "covid-dog-training",
      brickLayer: 0,
      x0: 1,
      z0: -1,
      w: 2,
      d: 2,
      slide: [1, 0],
      title: "Dog Training",
      hook: "Self-taught behavioral craft across 7 paying dog-training clients — sparking a lasting bridge to San Diego life sciences.",
    },
  ],

  // Era 4: UC San Diego (6 x 4 = 24 studs per layer, 2 vertically interlocked brick layers = 3 layers total with plate!)
  // Ratios strictly respected: Rady MBA (2x4=8), Sitewise 3D (2x4=8), RSA Club (2x4=8), Tech & Bio Clubs (2x3=6) > i4NS Wildfire (2x2=4), Publicis GenAI (1x2=2)
  [
    // Brick Layer 0 (lower)
    {
      id: "ucsd-sitewise",
      brickLayer: 0,
      x0: -3,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Sitewise 3D",
      hook: "NSF I-Corps true 3D (X-Y-Z) wireless sensing pivoted from robotics to live construction meshes — StartR Silver Runner-Up.",
    },
    {
      id: "ucsd-publicis",
      brickLayer: 0,
      x0: 1,
      z0: 1,
      w: 2,
      d: 1,
      slide: [0, 1],
      title: "Publicis GenAI",
      hook: "Designed a 4-stage adaptive GenAI automaker assistant tailored from vehicle discovery through ownership.",
    },
    { id: "ucsd-fill-l0-pin", brickLayer: 0, x0: 1, z0: 0, w: 2, d: 1, slide: [1, 0] },
    {
      id: "ucsd-tech-bio",
      brickLayer: 0,
      x0: 0,
      z0: -2,
      w: 3,
      d: 2,
      slide: [1, 0],
      title: "Tech & Bio Clubs",
      hook: "Connected Rady product builders with San Diego's biotech, genetics, and deep-tech ecosystem.",
    },
    { id: "ucsd-fill-l0-bl", brickLayer: 0, x0: -3, z0: -2, w: 3, d: 2, slide: [-1, 0] },

    // Brick Layer 1 (upper — staggered seams interlocking across Layer 0's x=1, x=0, and z=0 seams!)
    {
      id: "ucsd-rady-mba",
      brickLayer: 1,
      x0: -1,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Rady MBA",
      hook: "Front-bencher across venture labs and campus community leadership at UC San Diego, graduating with the Dean's Award.",
    },
    {
      id: "ucsd-rsa-club",
      brickLayer: 1,
      x0: -3,
      z0: -2,
      w: 2,
      d: 4,
      slide: [-1, 0],
      title: "RSA Club",
      hook: "Led Rady Student Association socials, cultural traditions, and cohort-wide student body programming.",
    },
    {
      id: "ucsd-i4ns-wildfire",
      brickLayer: 1,
      x0: 1,
      z0: -2,
      w: 2,
      d: 2,
      slide: [1, 0],
      title: "i4NS Wildfire",
      hook: "10-week DoD National Guard sprint — visited MQ-9 Reapers and pitched rapid drone fire-line recon before satellites catch up.",
    },
    { id: "ucsd-fill-l1-bc", brickLayer: 1, x0: -1, z0: -2, w: 2, d: 2, slide: [0, -1] },
  ],

  // Era 5: AmbyTech (8 x 4 = 32 studs per layer, 2 vertically interlocked brick layers = 3 layers total with plate!)
  [
    // Brick Layer 0 (lower)
    {
      id: "amby-pov-kit",
      brickLayer: 0,
      x0: -4,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "POV Optics Kit",
      hook: "Built an OSHA/ANSI-compliant top-center wired POV camera + bone-conduction safety-glasses kit when consumer AR failed factories.",
    },
    { id: "amby-fill-l0-fc", brickLayer: 0, x0: 0, z0: 0, w: 2, d: 2, slide: [0, 1] },
    {
      id: "amby-ai-native",
      brickLayer: 0,
      x0: 2,
      z0: 0,
      w: 2,
      d: 2,
      slide: [1, 0],
      title: "AI Native",
      hook: "Stress-testing every model wave since ChatGPT day one to catch the exact threshold where demos become dependable products.",
    },
    {
      id: "amby-pilots",
      brickLayer: 0,
      x0: 0,
      z0: -2,
      w: 4,
      d: 2,
      slide: [1, 0],
      title: "6 Factory Pilots",
      hook: "Live industrial deployments across 4 US plants and 2 India sites — cutting a 2-week machine outage down to 6 hours.",
    },
    { id: "amby-fill-l0-bl", brickLayer: 0, x0: -4, z0: -2, w: 4, d: 2, slide: [-1, 0] },

    // Brick Layer 1 (upper crown — staggered seams bridging z=0, x=0, and x=2 seams of Layer 0!)
    { id: "amby-fill-l1-pin", brickLayer: 1, x0: -4, z0: -2, w: 1, d: 4, slide: [-1, 0] },
    {
      id: "amby-agentic",
      brickLayer: 1,
      x0: -3,
      z0: 0,
      w: 4,
      d: 2,
      slide: [0, 1],
      title: "Agentic Workflows",
      hook: "Narrated video intake, source traceability, and human-in-the-loop usefulness evals trusted by floor technicians.",
    },
    {
      id: "amby-software-factory",
      brickLayer: 1,
      x0: 1,
      z0: 0,
      w: 3,
      d: 2,
      slide: [1, 0],
      title: "Software Factory",
      hook: "Architecting multi-agent engineering and product verification pipelines to compound zero-to-one shipping velocity.",
    },
    { id: "amby-fill-l1-b1", brickLayer: 1, x0: -3, z0: -2, w: 3, d: 2, slide: [0, -1] },
    { id: "amby-fill-l1-b2", brickLayer: 1, x0: 0, z0: -2, w: 2, d: 2, slide: [0, -1] },
    { id: "amby-fill-l1-b3", brickLayer: 1, x0: 2, z0: -2, w: 2, d: 2, slide: [0, -1] },
  ],
];

function computeUndersides(w: number, d: number): readonly TubeOrPinSpec[] {
  const list: TubeOrPinSpec[] = [];
  if (w >= 2 && d >= 2) {
    // Authentic hollow cylindrical coupling tubes under 2xN and wider LEGO bricks/plates
    for (let i = 0; i < w - 1; i++) {
      for (let j = 0; j < d - 1; j++) {
        list.push({
          cx: (i + 1 - w * 0.5) * STUD_PITCH,
          cz: (j + 1 - d * 0.5) * STUD_PITCH,
          rOut: TUBE_OUTER_R,
          rIn: TUBE_INNER_R,
        });
      }
    }
  } else {
    // Authentic solid non-hollow cylindrical underside pins under 1xN LEGO bricks
    const span = Math.max(w, d);
    for (let i = 0; i < span - 1; i++) {
      const off = (i + 1 - span * 0.5) * STUD_PITCH;
      list.push({
        cx: w > 1 ? off : 0,
        cz: d > 1 ? off : 0,
        rOut: PIN_RADIUS,
        rIn: 0,
      });
    }
  }
  return list;
}

export interface SculptureModel {
  readonly eras: readonly EraBlueprint[];
  readonly pieces: readonly LegoPieceSpec[];
  readonly eraPieces: readonly (readonly LegoPieceSpec[])[];
  readonly labeledPieces: readonly LegoPieceSpec[];
  readonly subLayerHeights: readonly number[];
  readonly subLayerBaseY: readonly number[];
  readonly totalHeight: number;
  readonly midY: number;
  readonly report: LayoutVerificationReport;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function buildSculptureModel(): SculptureModel {
  const subLayerHeights: number[] = [];
  const subLayerBaseY: number[] = [];
  let yCursor = 0;

  for (const era of ERA_BLUEPRINTS) {
    // Thin build plate sub-layer
    subLayerBaseY.push(yCursor);
    subLayerHeights.push(PLATE_HEIGHT);
    yCursor += PLATE_HEIGHT;

    // 1 or 2 standard brick sub-layers
    for (let bl = 0; bl < era.brickLayerCount; bl++) {
      subLayerBaseY.push(yCursor);
      subLayerHeights.push(BRICK_HEIGHT);
      yCursor += BRICK_HEIGHT;
    }
  }

  const totalHeight = yCursor;
  const midY = totalHeight * 0.5;

  // Pre-build occupancy maps per physical sub-layer for exposed-face detection & layout proof
  const subLayerCells: Map<string, string>[] = subLayerHeights.map(() => new Map<string, string>());
  const errors: string[] = [];

  let subCursor = 0;
  for (let e = 0; e < ERA_BLUEPRINTS.length; e++) {
    const era = ERA_BLUEPRINTS[e];
    const plateSub = subCursor++;
    const plateMap = subLayerCells[plateSub];
    const plateId = `plate-${era.eraId}`;
    for (let dx = 0; dx < era.plateW; dx++) {
      for (let dz = 0; dz < era.plateD; dz++) {
        plateMap.set(`${era.plateX0 + dx},${era.plateZ0 + dz}`, plateId);
      }
    }
    if (era.plateW * era.plateD !== era.months) {
      errors.push(`PLATE_MONTH_MISMATCH ${era.eraId}: ${era.plateW}x${era.plateD} != ${era.months}`);
    }

    const rawList = RAW_ERA_BRICKS[e];
    for (let bl = 0; bl < era.brickLayerCount; bl++) {
      const brickSub = subCursor++;
      const cellMap = subLayerCells[brickSub];
      const layerBricks = rawList.filter((b) => b.brickLayer === bl);
      for (const b of layerBricks) {
        for (let dx = 0; dx < b.w; dx++) {
          for (let dz = 0; dz < b.d; dz++) {
            const gx = b.x0 + dx;
            const gz = b.z0 + dz;
            const key = `${gx},${gz}`;
            if (cellMap.has(key)) {
              errors.push(`OVERLAP subLayer=${brickSub} (${key}) between ${cellMap.get(key)} and ${b.id}`);
            }
            cellMap.set(key, b.id);
            if (!plateMap.has(key)) {
              errors.push(`OUTSIDE_ERA_PLATE ${b.id} cell (${key}) outside ${era.eraId} plate`);
            }
          }
        }
      }
      if (cellMap.size !== era.months) {
        errors.push(`INCOMPLETE_BRICK_LAYER ${era.eraId} L${bl}: ${cellMap.size}/${era.months} studs`);
      }

      // Verify 100% unobstructed outward slide ray for every brick
      for (const b of layerBricks) {
        const [sx, sz] = b.slide;
        if (sx === 0 && sz === 0) {
          errors.push(`ZERO_SLIDE ${b.id}`);
          continue;
        }
        for (let step = 1; step <= 14; step++) {
          for (let dx = 0; dx < b.w; dx++) {
            for (let dz = 0; dz < b.d; dz++) {
              const tx = b.x0 + dx + sx * step;
              const tz = b.z0 + dz + sz * step;
              const hit = cellMap.get(`${tx},${tz}`);
              if (hit && hit !== b.id) {
                errors.push(`SLIDE_BLOCKED ${b.id} dir=[${sx},${sz}] hits ${hit} at (${tx},${tz})`);
              }
            }
          }
        }
      }
    }
  }

  // Verify integer stud locking across adjacent eras
  for (let e = 1; e < ERA_BLUEPRINTS.length; e++) {
    const prev = ERA_BLUEPRINTS[e - 1];
    const curr = ERA_BLUEPRINTS[e];
    const ox0 = Math.max(prev.plateX0, curr.plateX0);
    const ox1 = Math.min(prev.plateX0 + prev.plateW, curr.plateX0 + curr.plateW);
    const oz0 = Math.max(prev.plateZ0, curr.plateZ0);
    const oz1 = Math.min(prev.plateZ0 + prev.plateD, curr.plateZ0 + curr.plateD);
    const engagedStuds = Math.max(0, ox1 - ox0) * Math.max(0, oz1 - oz0);
    if (engagedStuds < Math.min(prev.months, curr.months)) {
      errors.push(`ERA_BRIDGE_MISMATCH ${curr.eraId} over ${prev.eraId}: only ${engagedStuds} studs engaged`);
    }
  }

  // Materialize all LegoPieceSpecs in era -> sub-layer order
  const pieces: LegoPieceSpec[] = [];
  const eraPieces: LegoPieceSpec[][] = [];
  const labeledPieces: LegoPieceSpec[] = [];

  let pieceIndex = 0;
  let labelIndex = 0;
  let plateStudCount = 0;
  let brickStudCount = 0;
  let hollowTubeCount = 0;
  let solidPinCount = 0;
  let subIdxCursor = 0;

  for (let e = 0; e < ERA_BLUEPRINTS.length; e++) {
    const era = ERA_BLUEPRINTS[e];
    const currentEraList: LegoPieceSpec[] = [];
    let eraLocalIndex = 0;

    // 1. Era Thin Build Plate
    const plateSub = subIdxCursor++;
    const plateBaseY = subLayerBaseY[plateSub];
    const plateUndersides = computeUndersides(era.plateW, era.plateD);
    for (const u of plateUndersides) {
      if (u.rIn > 0) hollowTubeCount++;
      else solidPinCount++;
    }
    plateStudCount += era.plateW * era.plateD;

    const plateSpec: LegoPieceSpec = {
      pieceIndex: pieceIndex++,
      eraIndex: e,
      eraLocalIndex: eraLocalIndex++,
      subLayerIndex: plateSub,
      inLevelIndex: 0,
      labelIndex: -1,
      kind: "plate",
      id: `plate-${era.eraId}`,
      eraId: era.eraId,
      eraSubtitle: era.eraSubtitle,
      x0: era.plateX0,
      z0: era.plateZ0,
      w: era.plateW,
      d: era.plateD,
      height: PLATE_HEIGHT,
      lx: era.plateW * STUD_PITCH - BRICK_GAP,
      lz: era.plateD * STUD_PITCH - BRICK_GAP,
      restX: (era.plateX0 + era.plateW * 0.5) * STUD_PITCH,
      restY: plateBaseY - midY,
      restZ: (era.plateZ0 + era.plateD * 0.5) * STUD_PITCH,
      baseSubLayerY: plateBaseY,
      slide: [0, 0],
      slideDist: 0,
      colorHex: era.plateHex,
      colorRgb: hexToRgb01(era.plateHex),
      edgeHex: era.plateEdgeHex,
      edgeRgb: hexToRgb01(era.plateEdgeHex),
      motif: era.motif,
      labeled: false,
      title: "",
      inspectTitle: era.eraHeadline,
      hook: era.eraHook,
      exposed: { posZ: true, negZ: true, posX: true, negX: true },
      labelFaces: [],
      undersides: plateUndersides,
    };
    pieces.push(plateSpec);
    currentEraList.push(plateSpec);

    // 2. Era Standard Brick Layer(s)
    const rawList = RAW_ERA_BRICKS[e];
    for (let bl = 0; bl < era.brickLayerCount; bl++) {
      const brickSub = subIdxCursor++;
      const brickBaseY = subLayerBaseY[brickSub];
      const cellMap = subLayerCells[brickSub];
      const layerBricks = rawList.filter((b) => b.brickLayer === bl);

      layerBricks.forEach((b, kInLevel) => {
        const exposed: Record<FaceKey, boolean> = {
          posZ: true,
          negZ: true,
          posX: true,
          negX: true,
        };
        for (let i = 0; i < b.w; i++) {
          if (cellMap.has(`${b.x0 + i},${b.z0 + b.d}`)) exposed.posZ = false;
          if (cellMap.has(`${b.x0 + i},${b.z0 - 1}`)) exposed.negZ = false;
        }
        for (let j = 0; j < b.d; j++) {
          if (cellMap.has(`${b.x0 + b.w},${b.z0 + j}`)) exposed.posX = false;
          if (cellMap.has(`${b.x0 - 1},${b.z0 + j}`)) exposed.negX = false;
        }

        const isLabeled = Boolean(b.title);
        // Strict check: ZERO 4-digit years or year ranges on any brick title
        if (b.title && /\b(19|20)\d{2}\b/.test(b.title)) {
          errors.push(`FORBIDDEN_DATE_ON_BRICK ${b.id}: "${b.title}"`);
        }

        const labelFaces: FaceKey[] = [];
        if (isLabeled) {
          // Pad-print ONLY along one primary wall axis (never duplicate on two adjacent corner faces!)
          const canZPos = exposed.posZ && b.w >= 2;
          const canZNeg = exposed.negZ && b.w >= 2;
          const canXPos = exposed.posX && b.d >= 2;
          const canXNeg = exposed.negX && b.d >= 2;

          const preferZAxis =
            (canZPos || canZNeg) &&
            (b.w > b.d || !(canXPos || canXNeg) || (b.w === b.d && (canZPos || b.slide[1] !== 0)));

          if (preferZAxis) {
            if (canZPos) labelFaces.push("posZ");
            if (canZNeg) labelFaces.push("negZ");
          } else {
            if (canXPos) labelFaces.push("posX");
            if (canXNeg) labelFaces.push("negX");
          }

          if (labelFaces.length === 0) {
            errors.push(`NO_EXPOSED_LABEL_FACE ${b.id}`);
          }
        }

        const undersides = computeUndersides(b.w, b.d);
        for (const u of undersides) {
          if (u.rIn > 0) hollowTubeCount++;
          else solidPinCount++;
        }
        brickStudCount += b.w * b.d;

        const extent = (b.slide[0] !== 0 ? b.w : b.d) * STUD_PITCH;
        const assignedLabelIdx = isLabeled ? labelIndex++ : -1;

        const brickSpec: LegoPieceSpec = {
          pieceIndex: pieceIndex++,
          eraIndex: e,
          eraLocalIndex: eraLocalIndex++,
          subLayerIndex: brickSub,
          inLevelIndex: kInLevel,
          labelIndex: assignedLabelIdx,
          kind: "brick",
          id: b.id,
          eraId: era.eraId,
          eraSubtitle: era.eraSubtitle,
          x0: b.x0,
          z0: b.z0,
          w: b.w,
          d: b.d,
          height: BRICK_HEIGHT,
          lx: b.w * STUD_PITCH - BRICK_GAP,
          lz: b.d * STUD_PITCH - BRICK_GAP,
          restX: (b.x0 + b.w * 0.5) * STUD_PITCH,
          restY: brickBaseY - midY,
          restZ: (b.z0 + b.d * 0.5) * STUD_PITCH,
          baseSubLayerY: brickBaseY,
          slide: b.slide,
          slideDist: clamp(extent * 0.68, 1.12, 1.78),
          colorHex: era.colorHex,
          colorRgb: hexToRgb01(era.colorHex),
          edgeHex: era.edgeHex,
          edgeRgb: hexToRgb01(era.edgeHex),
          motif: era.motif,
          labeled: isLabeled,
          title: b.title ?? "",
          inspectTitle: b.title ?? era.eraHeadline,
          hook: b.hook ?? era.eraHook,
          exposed,
          labelFaces,
          undersides,
        };

        pieces.push(brickSpec);
        currentEraList.push(brickSpec);
        if (isLabeled) labeledPieces.push(brickSpec);
      });
    }

    eraPieces.push(currentEraList);
  }

  const plateCount = ERA_BLUEPRINTS.length;
  const brickCount = pieces.length - plateCount;

  const report: LayoutVerificationReport = {
    ok: errors.length === 0,
    errors,
    eraCount: ERA_BLUEPRINTS.length,
    subLayerCount: subLayerHeights.length,
    plateCount,
    brickCount,
    labeledBrickCount: labeledPieces.length,
    unlabeledBrickCount: brickCount - labeledPieces.length,
    plateStudCount,
    brickStudCount,
    totalStudCount: plateStudCount + brickStudCount,
    hollowTubeCount,
    solidPinCount,
  };

  if (!report.ok) {
    throw new Error(`LEGO 3D layout invariant failure: ${report.errors.join(" | ")}`);
  }

  return {
    eras: ERA_BLUEPRINTS,
    pieces,
    eraPieces,
    labeledPieces,
    subLayerHeights,
    subLayerBaseY,
    totalHeight,
    midY,
    report,
  };
}

export const SCULPTURE_MODEL: SculptureModel = buildSculptureModel();
