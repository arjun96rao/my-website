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
 * Which labelled brick tells the story of which `/timeline/` beat: brick id → beat id.
 * Every beat is a moment on the rail (`TIMELINE_MOMENTS` is derived from the beats), so
 * this one table drives all three links: scrubbing near the beat's stem glows the brick,
 * tapping the brick takes the thumb to the beat's year, and a double tap (or Enter with
 * the brick pinned) opens `/timeline/#<beat id>`.
 *
 * A join only, kept apart from both data sets: no title, footprint or beat changes for
 * it, a brick or a beat may be left out, and two bricks may share one beat. A brick only
 * joins a beat on its own level (the thumb must land inside the level the tap focuses).
 * Brick ids are explicit in `blueprint.ts`, so renaming a brick's title keeps its links.
 */
export const BRICK_BEAT: Readonly<Record<string, string>> = {
  "origins/bionicle-technic": "origins-bionicle",
  "origins/pokemon-duel-masters": "origins-pokemon-types",
  "origins/beyblades": "origins-beyblades",
  "origins/court-sports": "origins-court-sports",
  "origins/pokemon-roms": "origins-pokemon-roms",
  "origins/fusion-cooking": "origins-fusion-cooking",
  "mit-manipal/applied-cs": "manipal-applied-cs",
  "mit-manipal/vr-glove": "manipal-hci-capstone",
  "mit-manipal/sponsorships": "manipal-sponsorships",
  "mit-manipal/poker-ev": "manipal-poker",
  "cerner/prod-ops": "cerner-prod-ops",
  "cerner/hadoop-mapreduce": "cerner-hadoop",
  "cerner/population-health": "cerner-pop-health",
  "cerner/devcon": "cerner-devcon",
  "covid-transition/design-thinking": "covid-design-thinking",
  "covid-transition/dog-training": "covid-dog-training",
  "uc-san-diego/publicis-genai": "ucsd-publicis",
  "uc-san-diego/sitewise": "ucsd-sitewise",
  "uc-san-diego/i4ns-wildfire": "ucsd-i4ns",
  "uc-san-diego/design-lab": "ucsd-design-lab",
  "uc-san-diego/rady-mba": "ucsd-rady",
  "uc-san-diego/fluid-ui": "ucsd-fluid-ui",
  "uc-san-diego/club-leadership": "ucsd-rady",
  "ambytech/context-layer": "ambytech-context-layer",
  "ambytech/field-kit": "ambytech-field-kit",
  "ambytech/tenant-platform": "ambytech-platform",
  "ambytech/ai-native": "ambytech-sole-pm",
  "ambytech/sole-ai-pm": "ambytech-sole-pm",
  "ambytech/software-factory": "ambytech-platform",
};

export interface MomentJoin {
  /** Per piece: index into `TIMELINE_MOMENTS`, or -1 when the piece has no moment. */
  readonly momentOf: Int16Array;
  /** Per moment: the pieces that glow with it. */
  readonly piecesOf: readonly (readonly number[])[];
  readonly errors: string[];
}

/** Resolves `BRICK_BEAT` against the built pieces; a bad entry is reported and skipped. */
export function joinMoments(
  pieces: readonly { readonly index: number; readonly id: string; readonly era: number; readonly kind: string }[],
): MomentJoin {
  const momentOf = new Int16Array(pieces.length).fill(-1);
  const piecesOf: number[][] = TIMELINE_MOMENTS.map(() => []);
  const errors: string[] = [];
  for (const [id, beat] of Object.entries(BRICK_BEAT)) {
    const piece = pieces.find((p) => p.id === id);
    const moment = TIMELINE_MOMENTS.findIndex((m) => m.beatId === beat);
    if (!piece || piece.kind !== "brick") errors.push(`MOMENT_NO_BRICK ${id}`);
    else if (moment < 0) errors.push(`MOMENT_NO_BEAT ${id} ${beat}`);
    else if (levelOfEra(eraForYear(TIMELINE_MOMENTS[moment].year)) !== levelOfEra(piece.era)) {
      errors.push(`MOMENT_OTHER_LEVEL ${id} ${beat}`);
    }
    else {
      momentOf[piece.index] = moment;
      piecesOf[moment].push(piece.index);
    }
  }
  return { momentOf, piecesOf, errors };
}

/** Mismatches between the derived levels and the hand-kept `TIMELINE_GROUPS`, and beats outside their level. */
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
  // Each beat's stem must stand inside its own era's level, so a brick of that era can
  // join it and the thumb lands on the level the beat belongs to.
  for (const moment of TIMELINE_MOMENTS) {
    const era = TIMELINE_ERAS.findIndex((e) => e.id === moment.eraId);
    if (era < 0) errors.push(`MOMENT_NO_ERA ${moment.beatId}`);
    else if (levelOfEra(eraForYear(moment.year)) !== levelOfEra(era)) errors.push(`MOMENT_OTHER_LEVEL ${moment.beatId}`);
  }
  return errors;
})();
