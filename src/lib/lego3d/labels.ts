/**
 * Face typography in Michroma Regular: a brick carries its title alone (one line, or
 * two on a narrow face) over one fine rule; a build plate carries its era name in
 * tracked capitals. No dates, no outlines. The WebGL label atlas and the Canvas 2D
 * fallback both draw through here, so the type sits identically in either renderer.
 *
 * Laying a label out means measuring every character, trying every two-line split and
 * formatting a font string. The Canvas 2D view draws each label again on every frame,
 * so a layout is worked out once per label and face size and kept: a frame then costs
 * no `measureText` call and no allocation here, only the fills. A layout holds metrics
 * and geometry, never colours, so a theme crossfade needs nothing redone. It does
 * depend on the font: `invalidateLabelMetrics()` drops everything when Michroma
 * arrives late, and whenever a renderer is created.
 */
export const LABEL_FONT = '"Michroma", system-ui, -apple-system, "Segoe UI", sans-serif';
/** Font the label painter waits for before the first paint. */
export const LABEL_FONT_PROBE = '400 24px "Michroma"';

export interface LabelInk {
  readonly title: string;
  /** The micro-rule under a brick title. */
  readonly rule: string;
}

type Ctx = CanvasRenderingContext2D;

const WEIGHT = 400;
const TITLE_TRACK = 0.02;
const PLATE_TRACK = 0.16;
/** Largest title size, in hundredths of the face height: on one line, and on two. */
const ONE_LINE_MAX = 27;
const TWO_LINE_MAX = 24;
const LINE_HEIGHT = 1.26;
/** How far (hundredths of the face height) an overhung label moves down. */
const LABEL_DROP = 12;
/** Cap height of an era name, as a share of the plate face. */
const PLATE_CAP = 0.46;

const fontAt = (size: number) => `${WEIGHT} ${size.toFixed(2)}px ${LABEL_FONT}`;

/** One line of text measured at size 100, to choose a size from: its characters and its tracked width. */
interface Run {
  readonly chars: readonly string[];
  readonly width: number;
}

/**
 * A line as it is painted: the advance of every character and the tracked width, both
 * measured at the size it is drawn in (not scaled from size 100), so each glyph lands
 * on the pixel the browser would give it.
 */
interface Line {
  readonly chars: readonly string[];
  readonly adv: readonly number[];
  readonly width: number;
  /** The tracking added after each character. */
  readonly step: number;
}

interface BrickLayout {
  readonly w: number;
  readonly h: number;
  readonly drop: boolean;
  readonly font: string;
  /** One line or two, with each baseline below the top of the face. */
  readonly lines: readonly { readonly line: Line; readonly baseline: number }[];
  /** The micro-rule and its centre dash, relative to the centre top of the face. */
  readonly ruleY: number;
  readonly ruleW: number;
  readonly ruleH: number;
  readonly dashY: number;
  readonly dashW: number;
  readonly dashH: number;
}

interface PlateLayout {
  readonly w: number;
  readonly h: number;
  readonly font: string;
  readonly line: Line;
  readonly baseline: number;
}

const titleRuns = new Map<string, Run>();
const plateRuns = new Map<string, Run>();
const brickLayouts = new Map<string, BrickLayout[]>();
const plateLayouts = new Map<string, PlateLayout[]>();
/** Cap height at size 100, or 0 before it is measured. */
let capHeight = 0;

/** Forgets every measured layout: the metrics belong to the font that was loaded at the time. */
export function invalidateLabelMetrics() {
  titleRuns.clear();
  plateRuns.clear();
  brickLayouts.clear();
  plateLayouts.clear();
  capHeight = 0;
}

/** Measures `text` at size 100 (tracking is manual: canvas letter-spacing is not universal). */
function measureRun(ctx: Ctx, text: string, track: number): Run {
  ctx.font = fontAt(100);
  const chars = Array.from(text);
  let width = Math.max(0, chars.length - 1) * track * 100;
  for (const c of chars) width += ctx.measureText(c).width;
  return { chars, width };
}

/** Measures a chosen line once more, in the font it is painted with. */
function paintedLine(ctx: Ctx, run: Run, font: string, size: number, track: number): Line {
  ctx.font = font;
  const adv = run.chars.map((c) => ctx.measureText(c).width);
  const step = track * size;
  const width = adv.reduce((sum, a) => sum + a, 0) + Math.max(0, adv.length - 1) * step;
  return { chars: run.chars, adv, width, step };
}

function titleRun(ctx: Ctx, text: string): Run {
  let run = titleRuns.get(text);
  if (!run) titleRuns.set(text, (run = measureRun(ctx, text, TITLE_TRACK)));
  return run;
}

/** Cap height at size 100 (Michroma's is 0.71 em; measured where the browser can). */
function capHeight100(ctx: Ctx): number {
  if (!capHeight) {
    ctx.font = fontAt(100);
    const ascent = ctx.measureText("H").actualBoundingBoxAscent;
    capHeight = ascent > 40 && ascent < 95 ? ascent : 71;
  }
  return capHeight;
}

/** The two-line split whose longer line is shortest. */
function bestSplit(ctx: Ctx, text: string): { a: Run; b: Run; width: number } | null {
  const words = text.split(" ");
  if (words.length < 2) return null;
  let best: { a: Run; b: Run; width: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = titleRun(ctx, words.slice(0, i).join(" "));
    const b = titleRun(ctx, words.slice(i).join(" "));
    const width = Math.max(a.width, b.width);
    if (!best || width < best.width) best = { a, b, width };
  }
  return best;
}

/** Everything scales with the face height, so a layout is resolution independent. */
function layoutBrick(ctx: Ctx, w: number, h: number, title: string, drop: boolean): BrickLayout {
  const u = h / 100;
  const avail = w - 2 * Math.min(11 * u, w * 0.075);

  // One line or two, whichever sets the larger type: a narrow face wraps its title
  // rather than shrinking it.
  const whole = titleRun(ctx, title);
  const one = Math.min(ONE_LINE_MAX * u, (avail / whole.width) * 100);
  const split = bestSplit(ctx, title);
  const two = split ? Math.min(TWO_LINE_MAX * u, (avail / split.width) * 100) : 0;
  const useTwo = split !== null && two > one * 1.04;
  const size = useTwo ? two : one;
  const cap = (capHeight100(ctx) / 100) * size;
  const lineH = size * LINE_HEIGHT;
  const ruleGap = 9.5 * u;
  const ruleH = Math.max(1, 1.5 * u);
  const blockH = cap + (useTwo ? lineH : 0) + ruleGap + 1.5 * u;

  // Under an overhang the top of the face is hidden from the usual view: sit lower.
  const shift = drop ? Math.max(0, Math.min(LABEL_DROP * u, (h - blockH) / 2 - 7 * u)) : 0;
  const first = (h - blockH) / 2 + shift + cap;
  const last = useTwo ? first + lineH : first;

  // Micro-rule: a hairline with a short heavier dash at its centre.
  const ruleY = last + ruleGap;
  const ruleW = Math.min(34 * u, avail * 0.5);
  const dashH = Math.max(2, 2.9 * u);
  const font = fontAt(size);
  const painted = (run: Run) => paintedLine(ctx, run, font, size, TITLE_TRACK);
  return {
    w,
    h,
    drop,
    font,
    lines:
      useTwo && split
        ? [{ line: painted(split.a), baseline: first }, { line: painted(split.b), baseline: last }]
        : [{ line: painted(whole), baseline: first }],
    ruleY,
    ruleW,
    ruleH,
    dashY: ruleY + ruleH / 2 - dashH / 2,
    dashW: ruleW * 0.2,
    dashH,
  };
}

function layoutPlate(ctx: Ctx, w: number, h: number, name: string): PlateLayout {
  let run = plateRuns.get(name);
  if (!run) plateRuns.set(name, (run = measureRun(ctx, name.toUpperCase(), PLATE_TRACK)));
  const cap100 = capHeight100(ctx);
  const avail = w - 1.2 * h;
  const size = Math.min((PLATE_CAP * h * 100) / cap100, (avail / run.width) * 100);
  const cap = (cap100 / 100) * size;
  const font = fontAt(size);
  return { w, h, font, line: paintedLine(ctx, run, font, size, PLATE_TRACK), baseline: (h + cap) / 2 };
}

/** Draws a measured line centred on `cx`, with manual tracking. The font is already set. */
function drawLine(ctx: Ctx, line: Line, cx: number, y: number) {
  let x = cx - line.width / 2;
  for (let i = 0; i < line.chars.length; i++) {
    ctx.fillText(line.chars[i], x, y);
    x += line.adv[i] + line.step;
  }
}

/**
 * Paints a brick title into the rect (x, y, w, h) that stands for a whole side face.
 * `drop` sets the block lower, clear of a level that overhangs the face.
 */
export function drawBrickLabel(ctx: Ctx, x: number, y: number, w: number, h: number, title: string, drop: boolean, ink: LabelInk) {
  let sized = brickLayouts.get(title);
  if (!sized) brickLayouts.set(title, (sized = []));
  let layout: BrickLayout | undefined;
  for (let i = 0; i < sized.length; i++) {
    const s = sized[i];
    if (s.w === w && s.h === h && s.drop === drop) {
      layout = s;
      break;
    }
  }
  if (!layout) sized.push((layout = layoutBrick(ctx, w, h, title, drop)));

  const cx = x + w / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = ink.title;
  ctx.font = layout.font;
  for (let i = 0; i < layout.lines.length; i++) {
    drawLine(ctx, layout.lines[i].line, cx, y + layout.lines[i].baseline);
  }
  ctx.fillStyle = ink.rule;
  ctx.fillRect(cx - layout.ruleW / 2, y + layout.ruleY, layout.ruleW, layout.ruleH);
  ctx.fillRect(cx - layout.dashW / 2, y + layout.dashY, layout.dashW, layout.dashH);
  ctx.restore();
}

/** Paints an era name, in tracked capitals, into the rect that stands for a plate's side face. */
export function drawPlateLabel(ctx: Ctx, x: number, y: number, w: number, h: number, name: string, ink: string) {
  let sized = plateLayouts.get(name);
  if (!sized) plateLayouts.set(name, (sized = []));
  let layout: PlateLayout | undefined;
  for (let i = 0; i < sized.length; i++) {
    if (sized[i].w === w && sized[i].h === h) {
      layout = sized[i];
      break;
    }
  }
  if (!layout) sized.push((layout = layoutPlate(ctx, w, h, name)));

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.font = layout.font;
  drawLine(ctx, layout.line, x + w / 2, y + layout.baseline);
  ctx.restore();
}
