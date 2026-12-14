/**
 * Minimal face typography: a short title, a muted era subtitle and one hairline rule.
 * No dates. The WebGL label atlas and the Canvas 2D fallback both draw through here,
 * so the type sits identically on the brick faces in either renderer.
 */
export const LABEL_FONT = '"Space Grotesk Variable", "Space Grotesk", system-ui, -apple-system, "Segoe UI", sans-serif';
/** Font the label painter waits for before the first paint. */
export const LABEL_FONT_PROBE = '700 32px "Space Grotesk Variable"';

export interface LabelText {
  readonly title: string;
  /** Era name, set in small tracked capitals. */
  readonly sub: string;
  /** Sets the block lower on the face, clear of a level that overhangs it. */
  readonly drop?: boolean;
}

export interface LabelInk {
  readonly title: string;
  readonly sub: string;
}

type Ctx = CanvasRenderingContext2D;

const TITLE_WEIGHT = 700;
const SUB_WEIGHT = 600;
const TITLE_TRACK = 0.01;
const SUB_TRACK = 0.16;
/** How far (hundredths of the face height) an overhung label moves down. */
const LABEL_DROP = 12;
/** Narrowest face (width over height) that still carries the era subtitle: three studs. */
const SUB_MIN_ASPECT = 2.2;

function setFont(ctx: Ctx, weight: number, size: number) {
  ctx.font = `${weight} ${size.toFixed(2)}px ${LABEL_FONT}`;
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

/** Largest size (up to `max`) at which the text fits the width. */
function fitSize(ctx: Ctx, text: string, weight: number, track: number, maxWidth: number, max: number): number {
  setFont(ctx, weight, 100);
  return Math.min(max, (maxWidth / trackedWidth(ctx, text, 100, track)) * 100);
}

/** The two-line split whose longer line is shortest. */
function bestSplit(ctx: Ctx, text: string): { a: string; b: string; width: number } | null {
  const words = text.split(" ");
  if (words.length < 2) return null;
  setFont(ctx, TITLE_WEIGHT, 100);
  let best: { a: string; b: string; width: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const width = Math.max(trackedWidth(ctx, a, 100, TITLE_TRACK), trackedWidth(ctx, b, 100, TITLE_TRACK));
    if (!best || width < best.width) best = { a, b, width };
  }
  return best;
}

/**
 * Paints one label into the rect (x, y, w, h) that stands for a whole brick side face.
 * Everything scales with the face height, so it is resolution independent.
 */
export function drawLabel(ctx: Ctx, x: number, y: number, w: number, h: number, label: LabelText, ink: LabelInk) {
  const u = h / 100;
  const cx = x + w / 2;
  const avail = w - 2 * Math.min(13 * u, w * 0.1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";

  // Subtitle: only on a face with room for it at full size. A narrow face keeps its
  // title alone rather than a line shrunk past reading.
  const subText = label.sub.toUpperCase();
  const subSize = 9.4 * u;
  setFont(ctx, SUB_WEIGHT, subSize);
  const showSub = w >= SUB_MIN_ASPECT * h && trackedWidth(ctx, subText, subSize, SUB_TRACK) <= avail;

  // Title: one line or two, whichever sets the larger type. Alone on the face, a
  // two-line title may use the room the subtitle would have taken.
  const one = fitSize(ctx, label.title, TITLE_WEIGHT, TITLE_TRACK, avail, 28 * u);
  const split = bestSplit(ctx, label.title);
  const two = split ? Math.min((showSub ? 22 : 25) * u, (avail / split.width) * 100) : 0;
  const useTwo = split !== null && two > one * 1.12;
  const size = useTwo ? two : one;
  const lineH = size * 1.12;
  const titleH = useTwo ? lineH + size * 0.74 : size * 0.74;
  const ruleGap = 10.5 * u;
  const subGap = 8.5 * u;
  const blockH = titleH + (showSub ? ruleGap + subGap + subSize * 0.72 : 0);

  // Under an overhang the top of the face is hidden from the usual view: sit lower.
  const drop = label.drop ? Math.min(LABEL_DROP * u, (h - blockH) / 2 - 8 * u) : 0;
  let baseline = y + (h - blockH) / 2 + Math.max(0, drop) + size * 0.74;
  ctx.fillStyle = ink.title;
  setFont(ctx, TITLE_WEIGHT, size);
  if (useTwo && split) {
    drawTracked(ctx, split.a, cx, baseline, size, TITLE_TRACK);
    baseline += lineH;
    drawTracked(ctx, split.b, cx, baseline, size, TITLE_TRACK);
  } else {
    drawTracked(ctx, label.title, cx, baseline, size, TITLE_TRACK);
  }

  if (showSub) {
    ctx.fillStyle = ink.sub;
    const ruleW = 15 * u;
    const ruleH = Math.max(1, 1.15 * u);
    ctx.fillRect(cx - ruleW / 2, baseline + ruleGap - ruleH / 2, ruleW, ruleH);
    setFont(ctx, SUB_WEIGHT, subSize);
    drawTracked(ctx, subText, cx, baseline + ruleGap + subGap + subSize * 0.72, subSize, SUB_TRACK);
  }
  ctx.restore();
}
