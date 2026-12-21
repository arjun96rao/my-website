/**
 * Colour Lab finalists as plain data: two multi-hue themes.
 *
 * Per era: `edge` lights the bevels, stud rims, tubes and pins; `labeled` colours the
 * bricks that carry a title and `filler` the structural ones (a little quieter and
 * more translucent); `plate` is the glass of the era's build plate and its own edge.
 */
import { hexToRgb, luminance, mix, toCss, type Rgb } from "./color";
import type { Model } from "./model";

export type ThemeId = "reef" | "tokyo";

interface EraColors {
  readonly edge: string;
  readonly labeled: readonly string[];
  readonly filler: readonly string[];
  /** Build plate: glass body, then its edge. */
  readonly plate: readonly [string, string];
}

export interface Theme {
  readonly id: ThemeId;
  readonly name: string;
  /** Extra wall opacity added over the 31 % smoked-glass baseline (+15 % Reef, +10 % Tokyo). */
  readonly opacityBoost: number;
  /** Keyed by era id (`TIMELINE_ERAS[].id`). */
  readonly eras: Readonly<Record<string, EraColors>>;
}

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  reef: {
    id: "reef",
    name: "Bioluminescent Reef",
    opacityBoost: 0.15,
    eras: {
      origins: {
        edge: "#6CF7C4",
        labeled: ["#0B8643", "#068257", "#058570"],
        filler: ["#0A784A", "#087562"],
        plate: ["#067C53", "#66F5C0"],
      },
      "mit-manipal": {
        edge: "#72F0FF",
        labeled: ["#068582", "#067F99", "#0A78B5"],
        filler: ["#087782", "#0B70A1"],
        plate: ["#067991", "#6CEEFF"],
      },
      cerner: {
        edge: "#9CC0FF",
        labeled: ["#1070DE", "#225CE8", "#4845EB"],
        filler: ["#1762D4", "#364CD6"],
        plate: ["#1F55DB", "#94BAFF"],
      },
      "covid-transition": {
        edge: "#DCAEFF",
        labeled: ["#623CEB", "#8432EE", "#A82AE3"],
        filler: ["#6E35D6", "#932DD1"],
        plate: ["#7A2EE3", "#D6A6FF"],
      },
      "uc-san-diego": {
        edge: "#FFA0D8",
        labeled: ["#BE20B6", "#D11D84", "#DC1E5B"],
        filler: ["#B61F96", "#C61E6A"],
        plate: ["#C41B7C", "#FF98D4"],
      },
      ambytech: {
        edge: "#FFA49E",
        labeled: ["#D81D47", "#DA2928", "#DD3D1B"],
        filler: ["#C72237", "#C8341E"],
        plate: ["#CC2726", "#FF9E98"],
      },
    },
  },
  tokyo: {
    id: "tokyo",
    name: "Tokyo Synth Glass",
    opacityBoost: 0.1,
    eras: {
      origins: {
        edge: "#B8FAFF",
        labeled: ["#54CAFF", "#3EE4FA", "#38F2DC"],
        filler: ["#42CDEE", "#36DFD4"],
        plate: ["#1AB8D4", "#A4F8FF"],
      },
      "mit-manipal": {
        edge: "#B8FFDF",
        labeled: ["#34EED0", "#3CF2A4", "#7EF564"],
        filler: ["#32DCB4", "#5CE27A"],
        plate: ["#1EC282", "#AEFFD9"],
      },
      cerner: {
        edge: "#FFF09E",
        labeled: ["#D6EA2E", "#F6C21A", "#FFA924"],
        filler: ["#DFCE28", "#F0AE24"],
        plate: ["#D9A012", "#FFEC8A"],
      },
      "covid-transition": {
        edge: "#FFD0AD",
        labeled: ["#FFA630", "#FF8C42", "#FF886B"],
        filler: ["#F79A3C", "#F78D5E"],
        plate: ["#E66D24", "#FFC89E"],
      },
      "uc-san-diego": {
        edge: "#FFC8DF",
        labeled: ["#FF8890", "#FF82B2", "#FB7FD8"],
        filler: ["#F788A2", "#F486C6"],
        plate: ["#E24E8C", "#FFC0E2"],
      },
      ambytech: {
        edge: "#ECDAFF",
        labeled: ["#E88EFF", "#C896FF", "#A6A4FF"],
        filler: ["#D694FA", "#B49FF8"],
        plate: ["#9E66F2", "#E6D0FF"],
      },
    },
  },
};

export const DEFAULT_THEME: ThemeId = "tokyo";

/** One light ink for every brick title: no outline, no halo, no per-brick switch. */
export const BRICK_INK = "#F5F9FF";
/** Opacity multiplier of the structural bricks. */
export const FILLER_QUIET = 0.79;
/** Lowest luminance of an era name on its plate, whatever the hue. */
const ERA_BRIGHT_FLOOR = 0.74;

const WHITE: Rgb = [1, 1, 1];

/**
 * Era Bright: a luminous near-white tint of the era's own hue. The floor keeps deep
 * hues (blue, violet) as legible as the naturally bright ones (gold, mint, cyan).
 */
export function eraBright(edge: Rgb): Rgb {
  let ink = mix(edge, WHITE, 0.42);
  for (let i = 0; i < 12 && luminance(ink) < ERA_BRIGHT_FLOOR; i++) ink = mix(ink, WHITE, 0.16);
  return ink;
}

export interface PieceColors {
  /** Per piece × 3. */
  readonly body: Float32Array;
  readonly edge: Float32Array;
  readonly ink: Float32Array;
  readonly opacityBoost: number;
}

/** Multi-hue colours of every piece for one theme. */
export function pieceColors(model: Model, themeId: ThemeId): PieceColors {
  const n = model.pieces.length;
  const theme = THEMES[themeId];
  const out: PieceColors = {
    body: new Float32Array(n * 3),
    edge: new Float32Array(n * 3),
    ink: new Float32Array(n * 3),
    opacityBoost: theme.opacityBoost,
  };
  const brickInk = hexToRgb(BRICK_INK);
  for (const p of model.pieces) {
    const era = theme.eras[model.eras[p.era].id];
    let body: Rgb = [0.5, 0.5, 0.5];
    let edge: Rgb = [0.8, 0.8, 0.8];
    let ink = brickInk;
    if (era) {
      if (p.kind === "plate") {
        body = hexToRgb(era.plate[0]);
        edge = hexToRgb(era.plate[1]);
        ink = eraBright(edge);
      } else {
        const list = p.title ? era.labeled : era.filler;
        body = hexToRgb(list[p.tint % list.length]);
        edge = hexToRgb(era.edge);
      }
    }
    out.body.set(body, p.index * 3);
    out.edge.set(edge, p.index * 3);
    out.ink.set(ink, p.index * 3);
  }
  return out;
}

export interface ScrubberEraColors {
  /** Resting era stem hue (muted translucent). */
  readonly rest: string;
  /** Vibrant active hue for stems, cap dots, and span bodies. */
  readonly active: string;
  /** Luminous edge highlight for active span gradients. */
  readonly bright: string;
  /** Soft halo glow for active stems and spans. */
  readonly glow: string;
  /** Subtle era-matched tint for in-era moment stems. */
  readonly moment: string;
}

const SCRUBBER_LUMA_FLOOR = 0.36;
const SLATE_TINT: Rgb = [0.85, 0.9, 0.96];

/**
 * Derives dark-navy-legible scrubber colours for every era from the active 3D brick
 * theme so the bottom rail mirrors the sculpture without duplicating hex tables.
 */
export function scrubberThemeColors(themeId: ThemeId): Readonly<Record<string, ScrubberEraColors>> {
  const theme = THEMES[themeId] ?? THEMES[DEFAULT_THEME];
  const out: Record<string, ScrubberEraColors> = {};
  for (const [id, era] of Object.entries(theme.eras)) {
    const base = hexToRgb(era.labeled[1] ?? era.labeled[0] ?? era.plate[0]);
    const edge = hexToRgb(era.edge);
    let core = mix(base, edge, 0.14);
    for (let i = 0; i < 10 && luminance(core) < SCRUBBER_LUMA_FLOOR; i++) {
      core = mix(core, edge, 0.18);
    }
    const bright = mix(core, edge, 0.55);
    out[id] = {
      rest: toCss(core, 0.5),
      active: toCss(core, 1),
      bright: toCss(bright, 1),
      glow: toCss(core, 0.58),
      moment: toCss(mix(core, SLATE_TINT, 0.32), 0.76),
    };
  }
  return out;
}
