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

export const TIMELINE_START = 1996.0;
export const TIMELINE_END = 2026.5;
export const TIMELINE_SPAN = TIMELINE_END - TIMELINE_START;

/**
 * Six high-level life phases ordered chronologically (matching the 6-era LEGO stack).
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
    end: 2021.05,
    impact: 0.85,
    accent: "orange",
    experiences: [
      "Cerner (Oracle Health) · Software Engineer",
      "Cerner · Engineering Internship",
    ],
  },
  {
    id: "covid-transition",
    title: "COVID TRANSITION",
    range: "2021 — 2022",
    start: 2021.05,
    end: 2022.72,
    impact: 0.52,
    accent: "orange",
    experiences: [
      "COVID Reset & Design Thinking (Emeritus PGDID)",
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

export function yearToNorm(year: number): number {
  const raw = (year - TIMELINE_START) / TIMELINE_SPAN;
  return raw < 0 ? 0 : raw > 1 ? 1 : raw;
}

export function yearToPct(year: number): string {
  return `${(yearToNorm(year) * 100).toFixed(3)}%`;
}
