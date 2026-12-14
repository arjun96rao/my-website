/**
 * Colour Lab finalists as plain data: two themes, each in two tones.
 *
 * Per era: `edge` lights the bevels, stud rims, tubes and pins; `labeled` colours the
 * bricks that carry a title and `filler` the structural ones (a little quieter and
 * more translucent); `plate` is the glass of the era's build plate and its own edge.
 * `tonal` keeps an era inside one hue, `multi` lets it range across its neighbours.
 */
import { hexToRgb, luminance, mix, type Rgb } from "./color";
import type { Model } from "./model";

export type ThemeId = "reef" | "tokyo";
export type ToneId = "tonal" | "multi";

interface ToneColors {
  readonly labeled: readonly string[];
  readonly filler: readonly string[];
}

interface EraColors {
  readonly edge: string;
  readonly tonal: ToneColors;
  readonly multi: ToneColors;
  /** Build plate: glass body, then its edge. */
  readonly plate: readonly [string, string];
}

export interface Theme {
  readonly id: ThemeId;
  readonly name: string;
  /** Keyed by era id (`TIMELINE_ERAS[].id`). */
  readonly eras: Readonly<Record<string, EraColors>>;
}

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  reef: {
    id: "reef",
    name: "Bioluminescent Reef",
    eras: {
      origins: {
        edge: "#6CF7C4",
        tonal: { labeled: ["#068257", "#098B5E"], filler: ["#08754F", "#0D6E4C"] },
        multi: { labeled: ["#0B8643", "#068257", "#058570"], filler: ["#0A784A", "#087562"] },
        plate: ["#067C53", "#66F5C0"],
      },
      "mit-manipal": {
        edge: "#72F0FF",
        tonal: { labeled: ["#067F99", "#0888A3"], filler: ["#08738A", "#0C6B80"] },
        multi: { labeled: ["#068582", "#067F99", "#0A78B5"], filler: ["#087782", "#0B70A1"] },
        plate: ["#067991", "#6CEEFF"],
      },
      cerner: {
        edge: "#9CC0FF",
        tonal: { labeled: ["#225CE8", "#2C66F2"], filler: ["#1D53D4", "#244EC4"] },
        multi: { labeled: ["#1070DE", "#225CE8", "#4845EB"], filler: ["#1762D4", "#364CD6"] },
        plate: ["#1F55DB", "#94BAFF"],
      },
      "covid-transition": {
        edge: "#DCAEFF",
        tonal: { labeled: ["#8432EE", "#913DF8"], filler: ["#752DD6", "#6E2CCA"] },
        multi: { labeled: ["#623CEB", "#8432EE", "#A82AE3"], filler: ["#6E35D6", "#932DD1"] },
        plate: ["#7A2EE3", "#D6A6FF"],
      },
      "uc-san-diego": {
        edge: "#FFA0D8",
        tonal: { labeled: ["#D11D84", "#DE268F"], filler: ["#BC1B78", "#AE1D70"] },
        multi: { labeled: ["#BE20B6", "#D11D84", "#DC1E5B"], filler: ["#B61F96", "#C61E6A"] },
        plate: ["#C41B7C", "#FF98D4"],
      },
      ambytech: {
        edge: "#FFA49E",
        tonal: { labeled: ["#DA2928", "#E5322F"], filler: ["#C62525", "#B82624"] },
        multi: { labeled: ["#D81D47", "#DA2928", "#DD3D1B"], filler: ["#C72237", "#C8341E"] },
        plate: ["#CC2726", "#FF9E98"],
      },
    },
  },
  tokyo: {
    id: "tokyo",
    name: "Tokyo Synth Glass",
    eras: {
      origins: {
        edge: "#B8FAFF",
        tonal: { labeled: ["#3EE4FA", "#5AECFF"], filler: ["#2FD4EC", "#44D9F0"] },
        multi: { labeled: ["#54CAFF", "#3EE4FA", "#38F2DC"], filler: ["#42CDEE", "#36DFD4"] },
        plate: ["#1AB8D4", "#A4F8FF"],
      },
      "mit-manipal": {
        edge: "#B8FFDF",
        tonal: { labeled: ["#3CF2A4", "#58F7B4"], filler: ["#30DE94", "#46E3A0"] },
        multi: { labeled: ["#34EED0", "#3CF2A4", "#7EF564"], filler: ["#32DCB4", "#5CE27A"] },
        plate: ["#1EC282", "#AEFFD9"],
      },
      cerner: {
        edge: "#FFF09E",
        tonal: { labeled: ["#F6C21A", "#FFD13B"], filler: ["#E6B41E", "#EFC138"] },
        multi: { labeled: ["#D6EA2E", "#F6C21A", "#FFA924"], filler: ["#DFCE28", "#F0AE24"] },
        plate: ["#D9A012", "#FFEC8A"],
      },
      "covid-transition": {
        edge: "#FFD0AD",
        tonal: { labeled: ["#FF8C42", "#FF9C59"], filler: ["#F5914E", "#FA9D61"] },
        multi: { labeled: ["#FFA630", "#FF8C42", "#FF886B"], filler: ["#F79A3C", "#F78D5E"] },
        plate: ["#E66D24", "#FFC89E"],
      },
      "uc-san-diego": {
        edge: "#FFC8DF",
        tonal: { labeled: ["#FF82B2", "#FF92BD"], filler: ["#F488B3", "#F894BC"] },
        multi: { labeled: ["#FF8890", "#FF82B2", "#FB7FD8"], filler: ["#F788A2", "#F486C6"] },
        plate: ["#E24E8C", "#FFC0E2"],
      },
      ambytech: {
        edge: "#ECDAFF",
        tonal: { labeled: ["#C896FF", "#D5A8FF"], filler: ["#C098F5", "#CCA6FA"] },
        multi: { labeled: ["#E88EFF", "#C896FF", "#A6A4FF"], filler: ["#D694FA", "#B49FF8"] },
        plate: ["#9E66F2", "#E6D0FF"],
      },
    },
  },
};

export const DEFAULT_THEME: ThemeId = "reef";
export const DEFAULT_TONE: ToneId = "tonal";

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
}

/** Colours of every piece for one theme and tone. */
export function pieceColors(model: Model, themeId: ThemeId, toneId: ToneId): PieceColors {
  const n = model.pieces.length;
  const out: PieceColors = { body: new Float32Array(n * 3), edge: new Float32Array(n * 3), ink: new Float32Array(n * 3) };
  const theme = THEMES[themeId];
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
        const list = p.title ? era[toneId].labeled : era[toneId].filler;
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
