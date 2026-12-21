export interface TimelineEra {
  readonly id: string;
  readonly title: string;
  readonly range: string;
  readonly start: number;
  readonly end: number;
  /** Relative vertical height on the impact skyline (0..1). */
  readonly impact: number;
  readonly accent: "orange" | "gold";
  readonly current?: boolean;
  readonly experiences: readonly string[];
}

export interface TimelineMoment {
  readonly year: number;
  /** Relative vertical height (always shorter than the shortest era line). */
  readonly impact: number;
  readonly eraId: string;
  readonly label: string;
  /** Optional beat anchor on `/timeline/#<beatId>`. */
  readonly beatId?: string;
}

export interface TimelineGroup {
  readonly id: string;
  readonly title: string;
  readonly range: string;
  readonly start: number;
  readonly end: number;
  /** Relative vertical height of the group's era stem on the skyline (0..1). */
  readonly impact: number;
  /** Indices into `TIMELINE_ERAS` belonging to this group, in chronological order. */
  readonly eraIndices: readonly number[];
  /** Era ids belonging to this group, in chronological order. */
  readonly eraIds: readonly string[];
  /** Canonical `TIMELINE_ERAS` index emitted when the scrubber focuses this group. */
  readonly primaryEraIndex: number;
  readonly current?: boolean;
}

export const TIMELINE_START = 1996.0;
export const TIMELINE_END = 2026.5;
export const TIMELINE_SPAN = TIMELINE_END - TIMELINE_START;

/** Year the first era begins (separates the pre-era base-view zone from active eras). */
export const FIRST_ERA_START = 2004.0;
/**
 * Share of the rail reserved for the empty 1996–2004 pre-era zone (14% instead of 26.2%),
 * keeping 2004–2026.5 strictly linear across the remaining 86% for better spacing on mobile.
 */
export const PRE_ERA_SHARE = 0.14;

/**
 * Six high-level life phases ordered chronologically (the six whiteboard eras that
 * the Home LEGO sculpture stacks bottom → top).
 * Impact ranking: AmbyTech (#1) > Cerner (#2) > UC San Diego > MIT Manipal > COVID Transition > Origins.
 */
export const TIMELINE_ERAS: readonly TimelineEra[] = [
  {
    id: "origins",
    title: "ORIGINS",
    range: "2004 — 2014",
    start: 2004.0,
    end: 2014.6,
    impact: 0.44,
    accent: "orange",
    experiences: [
      "Bionicle & LEGO Technic",
      "Pokémon & Duel Masters",
      "Custom Competitive Beyblades",
      "Basketball & Volleyball",
      "Building Custom Pokémon ROM Games",
      "Fusion Cooking",
    ],
  },
  {
    id: "mit-manipal",
    title: "MIT MANIPAL",
    range: "2014 — 2018",
    start: 2014.6,
    end: 2018.5,
    impact: 0.65,
    accent: "orange",
    experiences: [
      "MIT Manipal · Applied CS & VR-Glove HCI",
      "Head of Sponsorships · Early B2B Sales",
      "Poker & Expected Value",
    ],
  },
  {
    id: "cerner",
    title: "CERNER",
    range: "2018 — 2021",
    start: 2018.5,
    end: 2021.2,
    impact: 0.85,
    accent: "orange",
    experiences: [
      "Population Health Engineering",
      "Cerner DevCon Speaker (2×) & Prod-Ops",
      "Hadoop MapReduce Rewrite",
    ],
  },
  {
    id: "covid-transition",
    title: "COVID TRANSITION",
    range: "2021 — 2022",
    start: 2021.2,
    end: 2022.72,
    impact: 0.52,
    accent: "orange",
    experiences: [
      "Design Thinking Diploma & Mobility Capstone",
      "Self-Taught Dog Trainer → Veterinary Biotech",
    ],
  },
  {
    id: "uc-san-diego",
    title: "UC SAN DIEGO",
    range: "2022 — 2024",
    start: 2022.72,
    end: 2024.5,
    impact: 0.73,
    accent: "orange",
    experiences: [
      "UC San Diego · Rady STEM MBA & 3 Clubs",
      "NSF I-Corps & Sitewise Networks",
      "Publicis Sapient · GenAI Lifecycle UX",
      "i4NS · Wildfire Situational Awareness",
      "Fluid UI · Dynamic Interface Capstone",
      "UCSD Design Lab → 3D Printing & DFM",
    ],
  },
  {
    id: "ambytech",
    title: "AMBYTECH",
    range: "2024 — 2026",
    start: 2024.5,
    end: 2026.5,
    impact: 1.0,
    accent: "gold",
    current: true,
    experiences: [
      "AmbyTech · Sole AI PM & 6-Mo Eng Lead",
      "Upfront Context Layer & Dynamic RAG",
      "Tenant-Configurable AI Platform",
      "2-Unit OSHA Remote Support Kit",
      "AI Native Since Day 1",
    ],
  },
];

/**
 * Smaller-height muted notable moments at their true timestamps (not an even ruler).
 * Synced with `TIMELINE_BEATS` and `BRICK_MOMENT_YEAR` in `src/lib/home/topology.ts`.
 */
export const TIMELINE_MOMENTS: readonly TimelineMoment[] = [
  { year: 2005.0, impact: 0.17, eraId: "origins", label: "Bionicle, LEGO Technic & electronics", beatId: "origins-bionicle" },
  { year: 2007.2, impact: 0.16, eraId: "origins", label: "Pokémon & Duel Masters type systems", beatId: "origins-pokemon-types" },
  { year: 2009.0, impact: 0.22, eraId: "origins", label: "Custom competitive Beyblades", beatId: "origins-beyblades" },
  { year: 2010.2, impact: 0.19, eraId: "origins", label: "Basketball & volleyball courts", beatId: "origins-court-sports" },
  { year: 2011.6, impact: 0.28, eraId: "origins", label: "Building custom Pokémon ROM games", beatId: "origins-pokemon-roms" },
  { year: 2013.2, impact: 0.24, eraId: "origins", label: "Fusion cooking", beatId: "origins-cooking" },
  { year: 2015.8, impact: 0.23, eraId: "mit-manipal", label: "Poker & expected value", beatId: "manipal-poker" },
  { year: 2016.4, impact: 0.21, eraId: "mit-manipal", label: "Networks, cryptography & applied labs", beatId: "manipal-applied-cs" },
  { year: 2017.1, impact: 0.24, eraId: "mit-manipal", label: "Head of Sponsorships · B2B sales", beatId: "manipal-sponsorships" },
  { year: 2018.1, impact: 0.26, eraId: "mit-manipal", label: "Applied CS & VR-glove HCI capstone", beatId: "manipal-applied-cs" },
  { year: 2018.8, impact: 0.23, eraId: "cerner", label: "Population Health foundations", beatId: "cerner-pop-health" },
  { year: 2019.4, impact: 0.28, eraId: "cerner", label: "Cerner DevCon speaker (2×)", beatId: "cerner-devcon" },
  { year: 2020.0, impact: 0.30, eraId: "cerner", label: "Unasked US+India live prod-ops", beatId: "cerner-prod-ops" },
  { year: 2020.6, impact: 0.36, eraId: "cerner", label: "Hadoop rewrite (−90% load, 3× speed)", beatId: "cerner-hadoop" },
  { year: 2021.3, impact: 0.31, eraId: "covid-transition", label: "Design Thinking diploma & capstone", beatId: "covid-design-thinking" },
  { year: 2021.9, impact: 0.26, eraId: "covid-transition", label: "Dog training → veterinary biotech", beatId: "covid-dog-biotech" },
  { year: 2023.35, impact: 0.32, eraId: "uc-san-diego", label: "Sitewise Networks · StartR Silver", beatId: "ucsd-sitewise" },
  { year: 2023.55, impact: 0.26, eraId: "uc-san-diego", label: "Publicis Sapient · GenAI lifecycle", beatId: "ucsd-publicis" },
  { year: 2023.82, impact: 0.30, eraId: "uc-san-diego", label: "i4NS · Wildfire recon & MQ-9 pitch", beatId: "ucsd-i4ns" },
  { year: 2023.95, impact: 0.27, eraId: "uc-san-diego", label: "UCSD Design Lab & 3D printing DFM", beatId: "ucsd-3d-printing" },
  { year: 2024.1, impact: 0.28, eraId: "uc-san-diego", label: "Fluid UI · Lab-to-Market capstone", beatId: "ucsd-fluid-ui" },
  { year: 2024.3, impact: 0.25, eraId: "uc-san-diego", label: "Rady MBA Dean's Award & 3 clubs", beatId: "ucsd-rady" },
  { year: 2024.65, impact: 0.33, eraId: "ambytech", label: "AI native since Day 1", beatId: "ai-native" },
  { year: 2025.2, impact: 0.34, eraId: "ambytech", label: "2-unit OSHA POV remote kit", beatId: "ambytech-pov-kit" },
  { year: 2025.6, impact: 0.35, eraId: "ambytech", label: "Tenant-configurable AI platform", beatId: "ambytech-platform" },
  { year: 2026.0, impact: 0.38, eraId: "ambytech", label: "Upfront context layer & dynamic RAG", beatId: "ambytech-context-layer" },
  { year: 2026.35, impact: 0.36, eraId: "ambytech", label: "Sole AI PM & agentic software factory", beatId: "ambytech-ai-pm" },
];

/**
 * Five visual scrubber groups matching the five vertical levels of the 3D LEGO sculpture.
 * Cerner (2018.5–2021.2) and COVID Transition (2021.2–2022.72) share Level 2 side by side
 * and are grouped here into one unified span differentiated purely by sub-era color.
 */
export const TIMELINE_GROUPS: readonly TimelineGroup[] = [
  {
    id: "origins",
    title: "ORIGINS",
    range: "2004 — 2014",
    start: TIMELINE_ERAS[0].start,
    end: TIMELINE_ERAS[0].end,
    impact: TIMELINE_ERAS[0].impact,
    eraIndices: [0],
    eraIds: ["origins"],
    primaryEraIndex: 0,
  },
  {
    id: "mit-manipal",
    title: "MIT MANIPAL",
    range: "2014 — 2018",
    start: TIMELINE_ERAS[1].start,
    end: TIMELINE_ERAS[1].end,
    impact: TIMELINE_ERAS[1].impact,
    eraIndices: [1],
    eraIds: ["mit-manipal"],
    primaryEraIndex: 1,
  },
  {
    id: "cerner-covid",
    title: "CERNER · COVID TRANSITION",
    range: "2018 — 2022",
    start: TIMELINE_ERAS[2].start,
    end: TIMELINE_ERAS[3].end,
    impact: TIMELINE_ERAS[2].impact,
    eraIndices: [2, 3],
    eraIds: ["cerner", "covid-transition"],
    primaryEraIndex: 2,
  },
  {
    id: "uc-san-diego",
    title: "UC SAN DIEGO",
    range: "2022 — 2024",
    start: TIMELINE_ERAS[4].start,
    end: TIMELINE_ERAS[4].end,
    impact: TIMELINE_ERAS[4].impact,
    eraIndices: [4],
    eraIds: ["uc-san-diego"],
    primaryEraIndex: 4,
  },
  {
    id: "ambytech",
    title: "AMBYTECH",
    range: "2024 — 2026",
    start: TIMELINE_ERAS[5].start,
    end: TIMELINE_ERAS[5].end,
    impact: TIMELINE_ERAS[5].impact,
    eraIndices: [5],
    eraIds: ["ambytech"],
    primaryEraIndex: 5,
    current: true,
  },
];

export function groupIndexForEra(eraIndex: number): number {
  if (eraIndex < 0) return -1;
  return TIMELINE_GROUPS.findIndex((g) => g.eraIndices.includes(eraIndex));
}

/**
 * Piecewise-linear year → rail position (0..1):
 * - 1996.0–2004.0 (pre-era base view) maps linearly into [0, PRE_ERA_SHARE].
 * - 2004.0–2026.5 (all active eras) maps linearly into [PRE_ERA_SHARE, 1].
 */
export function yearToNorm(year: number): number {
  if (year <= TIMELINE_START) return 0;
  if (year >= TIMELINE_END) return 1;
  if (year < FIRST_ERA_START) {
    return ((year - TIMELINE_START) / (FIRST_ERA_START - TIMELINE_START)) * PRE_ERA_SHARE;
  }
  return PRE_ERA_SHARE + ((year - FIRST_ERA_START) / (TIMELINE_END - FIRST_ERA_START)) * (1 - PRE_ERA_SHARE);
}

/** Exact inverse of `yearToNorm`. */
export function normToYear(norm: number): number {
  const t = norm < 0 ? 0 : norm > 1 ? 1 : norm;
  if (t < PRE_ERA_SHARE) {
    return TIMELINE_START + (t / PRE_ERA_SHARE) * (FIRST_ERA_START - TIMELINE_START);
  }
  return FIRST_ERA_START + ((t - PRE_ERA_SHARE) / (1 - PRE_ERA_SHARE)) * (TIMELINE_END - FIRST_ERA_START);
}

export function yearToPct(year: number): string {
  return `${(yearToNorm(year) * 100).toFixed(3)}%`;
}
