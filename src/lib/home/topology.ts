/**
 * Home topology: how the timeline's eras, the scrubber's groups and the sculpture's
 * levels line up. Pure data, DOM-free: the store, the scrubber and the hero all read
 * it, and it can be checked headlessly under Node.
 *
 * A *level* is one vertical tier of the sculpture and one group on the rail. Eras that
 * share a `level` in `ERA_BLUEPRINTS` stand side by side on it and scrub as one span,
 * so the levels are derived here rather than listed twice. `TIMELINE_GROUPS` keeps the
 * presentation of each group (title, stem height, colours) and must match the derived
 * levels one to one; `TOPOLOGY_ERRORS` says so when it does not (the hero warns in
 * the console and lists it under `getStats().layoutErrors`).
 */
import { TIMELINE_ERAS, TIMELINE_GROUPS, TIMELINE_MOMENTS, yearToNorm } from "../../data/timeline";
import { ERA_BLUEPRINTS } from "../lego3d/blueprint";

export interface HomeLevel {
  /** Position on the rail and in the stack, bottom → top. Indexes `TIMELINE_GROUPS` too. */
  readonly index: number;
  /** Indices into `TIMELINE_ERAS`, in chronological order. */
  readonly eras: readonly number[];
  readonly start: number;
  readonly end: number;
  /** True when the level holds the era that is still running. */
  readonly current: boolean;
}

/** Years of slack when a rail position is turned back into a year (float round trip). */
const YEAR_EPSILON = 0.001;
/** A moment lights up while the thumb is dragged within this many years of it. */
const MOMENT_REACH = 0.25;

function deriveLevels(): { levels: HomeLevel[]; levelOf: number[] } {
  const tiers = new Map<number, number[]>();
  TIMELINE_ERAS.forEach((era, index) => {
    const tier = ERA_BLUEPRINTS.find((bp) => bp.id === era.id)?.level;
    if (tier === undefined) return;
    const list = tiers.get(tier);
    if (list) list.push(index);
    else tiers.set(tier, [index]);
  });
  const levelOf = TIMELINE_ERAS.map(() => -1);
  const levels = [...tiers.keys()]
    .sort((a, b) => a - b)
    .map((tier, index): HomeLevel => {
      const eras = tiers.get(tier)!;
      for (const era of eras) levelOf[era] = index;
      return {
        index,
        eras,
        start: Math.min(...eras.map((e) => TIMELINE_ERAS[e].start)),
        end: Math.max(...eras.map((e) => TIMELINE_ERAS[e].end)),
        current: eras.some((e) => TIMELINE_ERAS[e].current === true),
      };
    });
  return { levels, levelOf };
}

const derived = deriveLevels();

export const HOME_LEVELS: readonly HomeLevel[] = derived.levels;

/** Level of an era, or -1 for the full-stack base view (and for an unknown era). */
export const levelOfEra = (era: number): number => (era >= 0 ? (derived.levelOf[era] ?? -1) : -1);

/** Era whose years hold `year`, or -1 in the pre-era zone before the first era starts. */
export function eraForYear(year: number): number {
  for (let i = TIMELINE_ERAS.length - 1; i >= 0; i--) {
    if (year >= TIMELINE_ERAS[i].start - YEAR_EPSILON) return i;
  }
  return -1;
}

/** Where the thumb rests for an era: its start, the end of the rail for the running era, 0 for the base view. */
export function eraHomeNorm(era: number): number {
  const info = TIMELINE_ERAS[era];
  if (!info) return 0;
  return info.current ? 1 : yearToNorm(info.start);
}

/** Where the thumb rests for a level (-1 is the base view). */
export function levelHomeNorm(level: number): number {
  const info = HOME_LEVELS[level];
  if (!info) return 0;
  return info.current ? 1 : yearToNorm(info.start);
}

/** Moment within reach of `year`, or -1. */
export function momentNearYear(year: number): number {
  let best = MOMENT_REACH;
  let near = -1;
  for (let i = 0; i < TIMELINE_MOMENTS.length; i++) {
    const d = Math.abs(TIMELINE_MOMENTS[i].year - year);
    if (d < best) {
      best = d;
      near = i;
    }
  }
  return near;
}

/**
 * Which labelled brick tells the story of which notable moment: brick id → the year
 * of its entry in `TIMELINE_MOMENTS`. Scrubbing near that moment's stem glows the
 * brick; tapping the brick takes the thumb to the moment. A join only, kept apart
 * from both data sets: no title, footprint or moment changes for it, a brick or a
 * moment may be left out, and two bricks may share one moment.
 *
 * A brick only joins a moment on its own level (the thumb must land inside the level
 * the tap focuses), which is why "Poker & EV" and "AI Native" stay unjoined: their
 * moments sit in the years of another level.
 */
export const BRICK_MOMENT_YEAR: Readonly<Record<string, number>> = {
  "origins/beyblades": 2008.0,
  "origins/court-sports": 2009.0,
  "origins/pokemon-roms": 2010.0,
  "origins/fusion-cooking": 2012.0,
  "mit-manipal/networks-crypto": 2015.9,
  "mit-manipal/vr-glove-hci": 2017.9,
  "covid-transition/dog-training": 2019.5,
  "cerner/hadoop-mapreduce": 2020.3,
  "covid-transition/design-thinking": 2021.3,
  "uc-san-diego/sitewise-3d": 2023.4,
  "uc-san-diego/publicis-genai": 2023.55,
  "uc-san-diego/i4ns-wildfire": 2023.82,
  "uc-san-diego/rady-mba": 2024.3,
  "ambytech/hands-free-kit": 2025.2,
  "ambytech/software-factory": 2026.25,
};

/**
 * Which labelled brick opens which story beat on `/timeline/`: brick id → the beat's
 * anchor id (`<era>-<beat>`). A double-tap on the brick, or Enter while it is pinned,
 * lands on that beat; a brick without an entry, and every build plate, lands on its
 * era. Two bricks may share one beat.
 *
 * A join only, like `BRICK_MOMENT_YEAR`: plain ids, so the Home bundle never carries
 * the timeline's copy. The timeline page checks both ends at build time (every brick
 * exists, every beat exists, every labelled brick is joined) and fails the build otherwise.
 */
export const BRICK_BEAT: Readonly<Record<string, string>> = {
  "origins/bionicle-technic": "origins-bionicle-technic",
  "origins/beyblades": "origins-beyblades",
  "origins/court-sports": "origins-court-sports",
  "origins/pokemon-roms": "origins-pokemon-roms",
  "origins/fusion-cooking": "origins-fusion-cooking",
  "mit-manipal/networks-crypto": "mit-manipal-applied-cs",
  "mit-manipal/vr-glove-hci": "mit-manipal-applied-cs",
  "mit-manipal/sponsor-sales": "mit-manipal-sponsorships",
  "mit-manipal/poker-ev": "mit-manipal-poker",
  "cerner/hadoop-mapreduce": "cerner-hadoop",
  "cerner/live-prod-ops": "cerner-prod-ops",
  "cerner/devcon-speaker": "cerner-devcon",
  "cerner/population-health": "cerner-pop-health",
  "covid-transition/design-thinking": "covid-transition-design-thinking",
  "covid-transition/dog-training": "covid-transition-dog-trainer",
  "uc-san-diego/rady-mba": "uc-san-diego-rady-mba",
  "uc-san-diego/club-leadership": "uc-san-diego-rady-mba",
  "uc-san-diego/3d-printing": "uc-san-diego-3d-printing",
  "uc-san-diego/fluid-ui": "uc-san-diego-fluid-ui",
  "uc-san-diego/i4ns-wildfire": "uc-san-diego-i4ns",
  "uc-san-diego/publicis-genai": "uc-san-diego-publicis",
  "uc-san-diego/sitewise-3d": "uc-san-diego-sitewise",
  "ambytech/sole-ai-pm": "ambytech-sole-ai-pm",
  "ambytech/context-layer": "ambytech-context-layer",
  "ambytech/tenant-platform": "ambytech-tenant-platform",
  "ambytech/software-factory": "ambytech-software-factory",
  "ambytech/hands-free-kit": "ambytech-hands-free-kit",
  "ambytech/ai-native": "ambytech-ai-native",
};

export interface MomentJoin {
  /** Per piece: index into `TIMELINE_MOMENTS`, or -1 when the piece has no moment. */
  readonly momentOf: Int16Array;
  /** Per moment: the pieces that glow with it. */
  readonly piecesOf: readonly (readonly number[])[];
  readonly errors: string[];
}

/** Resolves `BRICK_MOMENT_YEAR` against the built pieces; a bad entry is reported and skipped. */
export function joinMoments(
  pieces: readonly { readonly index: number; readonly id: string; readonly era: number; readonly kind: string }[],
): MomentJoin {
  const momentOf = new Int16Array(pieces.length).fill(-1);
  const piecesOf: number[][] = TIMELINE_MOMENTS.map(() => []);
  const errors: string[] = [];
  for (const [id, year] of Object.entries(BRICK_MOMENT_YEAR)) {
    const piece = pieces.find((p) => p.id === id);
    const moment = TIMELINE_MOMENTS.findIndex((m) => m.year === year);
    if (!piece || piece.kind !== "brick") errors.push(`MOMENT_NO_BRICK ${id}`);
    else if (moment < 0) errors.push(`MOMENT_NO_YEAR ${id} ${year}`);
    else if (levelOfEra(eraForYear(year)) !== levelOfEra(piece.era)) errors.push(`MOMENT_OTHER_LEVEL ${id} ${year}`);
    else {
      momentOf[piece.index] = moment;
      piecesOf[moment].push(piece.index);
    }
  }
  return { momentOf, piecesOf, errors };
}

/** Mismatches between the derived levels and the hand-kept `TIMELINE_GROUPS`. */
export const TOPOLOGY_ERRORS: readonly string[] = (() => {
  const errors: string[] = [];
  if (TIMELINE_GROUPS.length !== HOME_LEVELS.length) {
    errors.push(`GROUP_COUNT ${TIMELINE_GROUPS.length} groups for ${HOME_LEVELS.length} levels`);
  }
  HOME_LEVELS.forEach((level, i) => {
    const group = TIMELINE_GROUPS[i];
    if (!group) return;
    if (group.eraIndices.join() !== level.eras.join()) errors.push(`GROUP_ERAS ${group.id}`);
    if (group.start !== level.start || group.end !== level.end) errors.push(`GROUP_SPAN ${group.id}`);
    if (Boolean(group.current) !== level.current) errors.push(`GROUP_CURRENT ${group.id}`);
  });
  derived.levelOf.forEach((level, era) => {
    if (level < 0) errors.push(`ERA_NO_LEVEL ${TIMELINE_ERAS[era].id}`);
  });
  return errors;
})();
