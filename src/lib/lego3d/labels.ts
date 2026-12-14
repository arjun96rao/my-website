/**
 * Face typography in Michroma Regular: a brick carries its title alone (one line, or
 * two on a narrow face) over one fine rule; a build plate carries its era name in
 * tracked capitals. No dates, no outlines. The WebGL label atlas and the Canvas 2D
 * fallback both draw through here, so the type sits identically in either renderer.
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

function setFont(ctx: Ctx, size: number) {
  ctx.font = `${WEIGHT} ${size.toFixed(2)}px ${LABEL_FONT}`;
}

function trackedWidth(ctx: Ctx, text: string, size: number, track: number): number {
  const chars = Array.from(text);
  let w = 0;
  for (const c of chars) w += ctx.measureText(c).width;
  return w + Math.max(0, chars.length - 1) * track * size;
}

/** Draws centred text with manual tracking (canvas letter-spacing is not universal). */
function drawTracked(ctx: Ctx, text: string, cx: number, y: number, size: number, track: number) {
  let x = cx - trackedWidth(ctx, text, size, track) / 2;
  ctx.textAlign = "left";
  for (const c of Array.from(text)) {
    ctx.fillText(c, x, y);
    x += ctx.measureText(c).width + track * size;
  }
}

/** Width of the text at size 100, to scale from. */
function width100(ctx: Ctx, text: string, track: number): number {
  setFont(ctx, 100);
  return trackedWidth(ctx, text, 100, track);
}

/** Cap height at size 100 (Michroma's is 0.71 em; measured where the browser can). */
function capHeight100(ctx: Ctx): number {
  setFont(ctx, 100);
  const ascent = ctx.measureText("H").actualBoundingBoxAscent;
  return ascent > 40 && ascent < 95 ? ascent : 71;
}

/** The two-line split whose longer line is shortest. */
function bestSplit(ctx: Ctx, text: string): { a: string; b: string; width: number } | null {
  const words = text.split(" ");
  if (words.length < 2) return null;
  let best: { a: string; b: string; width: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const width = Math.max(width100(ctx, a, TITLE_TRACK), width100(ctx, b, TITLE_TRACK));
    if (!best || width < best.width) best = { a, b, width };
  }
  return best;
}

/**
 * Paints a brick title into the rect (x, y, w, h) that stands for a whole side face.
 * Everything scales with the face height, so it is resolution independent. `drop`
 * sets the block lower, clear of a level that overhangs the face.
 */
export function drawBrickLabel(ctx: Ctx, x: number, y: number, w: number, h: number, title: string, drop: boolean, ink: LabelInk) {
  const u = h / 100;
  const cx = x + w / 2;
  const avail = w - 2 * Math.min(11 * u, w * 0.075);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";

  // One line or two, whichever sets the larger type: a narrow face wraps its title
  // rather than shrinking it.
  const one = Math.min(ONE_LINE_MAX * u, (avail / width100(ctx, title, TITLE_TRACK)) * 100);
  const split = bestSplit(ctx, title);
  const two = split ? Math.min(TWO_LINE_MAX * u, (avail / split.width) * 100) : 0;
  const useTwo = split !== null && two > one * 1.04;
  const size = useTwo ? two : one;
  const cap = (capHeight100(ctx) / 100) * size;
  const lineH = size * LINE_HEIGHT;
  const ruleGap = 9.5 * u;
  const ruleH = 1.5 * u;
  const blockH = cap + (useTwo ? lineH : 0) + ruleGap + ruleH;

  // Under an overhang the top of the face is hidden from the usual view: sit lower.
  const shift = drop ? Math.max(0, Math.min(LABEL_DROP * u, (h - blockH) / 2 - 7 * u)) : 0;
  let baseline = y + (h - blockH) / 2 + shift + cap;
  ctx.fillStyle = ink.title;
  setFont(ctx, size);
  if (useTwo && split) {
    drawTracked(ctx, split.a, cx, baseline, size, TITLE_TRACK);
    baseline += lineH;
    drawTracked(ctx, split.b, cx, baseline, size, TITLE_TRACK);
  } else {
    drawTracked(ctx, title, cx, baseline, size, TITLE_TRACK);
  }

  // Micro-rule: a hairline with a short heavier dash at its centre.
  const ruleY = baseline + ruleGap;
  const ruleW = Math.min(34 * u, avail * 0.5);
  ctx.fillStyle = ink.rule;
  ctx.fillRect(cx - ruleW / 2, ruleY, ruleW, Math.max(1, ruleH));
  const dashW = ruleW * 0.2;
  const dashH = Math.max(2, 2.9 * u);
  ctx.fillRect(cx - dashW / 2, ruleY + Math.max(1, ruleH) / 2 - dashH / 2, dashW, dashH);
  ctx.restore();
}

/** Paints an era name, in tracked capitals, into the rect that stands for a plate's side face. */
export function drawPlateLabel(ctx: Ctx, x: number, y: number, w: number, h: number, name: string, ink: string) {
  const text = name.toUpperCase();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";
  const cap100 = capHeight100(ctx);
  const avail = w - 1.2 * h;
  const size = Math.min((PLATE_CAP * h * 100) / cap100, (avail / width100(ctx, text, PLATE_TRACK)) * 100);
  const cap = (cap100 / 100) * size;
  ctx.fillStyle = ink;
  setFont(ctx, size);
  drawTracked(ctx, text, x + w / 2, y + (h + cap) / 2, size, PLATE_TRACK);
  ctx.restore();
}
