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
      "Building Custom Pokémon Games",
      "Fusion Cooking & Damascus Knives",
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
      "MIT Manipal · B.Tech CS & Engineering",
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
      "Cerner (Oracle Health) · Software Engineer",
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
      "COVID Reset & Design Thinking (PGDID)",
      "Self-Taught Dog Trainer → Biotech",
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
      "NSF I-Corps & Sitewise Networks",
      "Publicis Sapient · GenAI Lifecycle",
      "i4NS · Wildfire Situational Awareness",
      "UC San Diego · Rady MBA",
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
      "AmbyTech · Sole AI PM",
      "AI Native Since Day 1",
    ],
  },
];

/**
 * Smaller-height muted notable moments at their true timestamps (not an even ruler).
 */
export const TIMELINE_MOMENTS: readonly TimelineMoment[] = [
  { year: 2006.0, impact: 0.16, eraId: "origins", label: "Pokémon & Duel Masters type systems" },
  { year: 2008.0, impact: 0.22, eraId: "origins", label: "Custom competitive Beyblades" },
  { year: 2009.0, impact: 0.19, eraId: "origins", label: "Basketball & volleyball courts" },
  { year: 2010.0, impact: 0.28, eraId: "origins", label: "Building custom Pokémon ROM games" },
  { year: 2010.6, impact: 0.23, eraId: "origins", label: "Poker & expected value" },
  { year: 2012.0, impact: 0.24, eraId: "origins", label: "Fusion cooking & Damascus knives" },
  { year: 2015.9, impact: 0.21, eraId: "mit-manipal", label: "Computer networks & switching labs" },
  { year: 2017.2, impact: 0.26, eraId: "mit-manipal", label: "Cryptography & applied systems" },
  { year: 2019.5, impact: 0.28, eraId: "cerner", label: "7 dogs trained → biotech spark" },
  { year: 2020.3, impact: 0.36, eraId: "cerner", label: "Hadoop rewrite (−90% load, 3× speed)" },
  { year: 2021.3, impact: 0.31, eraId: "covid-transition", label: "COVID reset & 6-country PGDID" },
  { year: 2022.9, impact: 0.35, eraId: "uc-san-diego", label: "AI native since Day 1" },
  { year: 2023.4, impact: 0.32, eraId: "uc-san-diego", label: "Sitewise Networks · StartR Silver" },
  { year: 2023.55, impact: 0.26, eraId: "uc-san-diego", label: "Publicis Sapient · GenAI lifecycle" },
  { year: 2023.82, impact: 0.30, eraId: "uc-san-diego", label: "i4NS · Wildfire recon & MQ-9 pitch" },
  { year: 2024.3, impact: 0.25, eraId: "uc-san-diego", label: "Rady leadership & Dean's Award" },
  { year: 2025.2, impact: 0.34, eraId: "ambytech", label: "Custom OSHA POV optics kit" },
  { year: 2025.8, impact: 0.38, eraId: "ambytech", label: "6 live US/India pilots (2 wks → 6 hrs)" },
  { year: 2026.25, impact: 0.32, eraId: "ambytech", label: "Agentic software factory" },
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

const smoothstep01 = (t: number) => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};

/**
 * Normalized 0..1 open factor for a dragged thumb inside `group`:
 * - Ramps open across the entry edge (pixel-clamped so narrow eras stay usable).
 * - Holds at 1.0 across the middle plateau.
 * - For non-current eras, smoothly closes across the trailing edge so the layer
 *   folds back home as you approach the end of the era. `current` eras stay open
 *   all the way to the right edge (`norm = 1.0`).
 */
export function scrubOpenEnvelope(
  group: TimelineGroup,
  norm: number,
  trackPx: number,
  rampInPx = 18,
  rampOutPx = 28,
): number {
  const spanL = yearToNorm(group.start);
  const spanR = yearToNorm(group.end);
  const span = Math.max(1e-6, spanR - spanL);
  const u = (norm - spanL) / span;
  if (u <= 0) return 0;
  if (u >= 1) return group.current ? 1 : 0;

  const safePx = Math.max(1, trackPx);
  const inShare = Math.min(rampInPx / safePx / span, 0.22);
  const outShare = group.current ? 0 : Math.min(rampOutPx / safePx / span, 0.32);

  const openIn = inShare > 1e-6 ? smoothstep01(u / inShare) : 1;
  const closeOut = outShare > 1e-6 ? 1 - smoothstep01((u - (1 - outShare)) / outShare) : 1;
  return openIn * closeOut;
}
