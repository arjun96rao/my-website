import type { LabelMotif, LegoPieceSpec } from "./types";

const FONT_BODY = '"Space Grotesk Variable", "Space Grotesk", system-ui, -apple-system, sans-serif';

function rgbaFromRgb01(rgb: readonly [number, number, number], a: number): string {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${a})`;
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fill();
}

function drawStrokedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  stroke: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.miterLimit = 2;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawMicroMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  motif: LabelMotif,
  stroke: string,
): void {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1.4, r * 0.26);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();

  if (motif === "hex") {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (motif === "circuit") {
    ctx.moveTo(cx - r, cy + r * 0.5);
    ctx.lineTo(cx - r * 0.2, cy - r * 0.5);
    ctx.lineTo(cx + r * 0.35, cy - r * 0.5);
    ctx.lineTo(cx + r, cy + r * 0.5);
  } else if (motif === "pulse") {
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx - r * 0.38, cy);
    ctx.lineTo(cx - r * 0.1, cy - r * 0.85);
    ctx.lineTo(cx + r * 0.22, cy + r * 0.85);
    ctx.lineTo(cx + r * 0.48, cy);
    ctx.lineTo(cx + r, cy);
  } else if (motif === "prism") {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
  } else if (motif === "orbit") {
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx - r, cy + r * 0.65);
    ctx.lineTo(cx - r * 0.72, cy - r * 0.55);
    ctx.lineTo(cx, cy + r * 0.15);
    ctx.lineTo(cx + r * 0.72, cy - r * 0.55);
    ctx.lineTo(cx + r, cy + r * 0.65);
    ctx.closePath();
  }

  ctx.stroke();
  ctx.restore();
}

function splitBalancedTwoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
): readonly [string, string] | null {
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return null;
  let best: readonly [string, string] | null = null;
  let bestMax = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
    if (m < bestMax) {
      bestMax = m;
      best = [a, b];
    }
  }
  return best;
}

/**
 * Draws crisp, high-contrast face-attached typography into `(ox, oy, pw, ph)`.
 * - Subtle dark smoked glass plaque backdrop + soft dark text outline guarantees sharp
 *   contrast even on bright `#F6C21A` gold `ambytech` crown bricks.
 * - Narrow faces (`<= 2` studs wide) omit micro-subtitles and center a bold, clean title.
 * - Strictly ZERO dates/years on bricks.
 */
export function drawBrickFacePlaque(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  piece: LegoPieceSpec,
  faceStuds = Math.max(piece.w, piece.d),
): void {
  if (!piece.labeled || pw < 24 || ph < 18) return;

  const lum =
    0.2126 * piece.colorRgb[0] +
    0.7152 * piece.colorRgb[1] +
    0.0722 * piece.colorRgb[2];
  const isBrightGold = lum > 0.62;
  const isWarmMid = lum > 0.44 && !isBrightGold;

  const plaqueBg = isBrightGold
    ? "rgba(12, 19, 31, 0.46)"
    : isWarmMid
      ? "rgba(10, 17, 29, 0.38)"
      : "rgba(8, 15, 27, 0.30)";
  const tickCol = isBrightGold
    ? "rgba(255, 242, 186, 0.90)"
    : rgbaFromRgb01(piece.edgeRgb, 0.88);
  const textStroke = isBrightGold
    ? "rgba(6, 11, 20, 0.94)"
    : "rgba(7, 13, 24, 0.86)";

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, pw, ph);
  ctx.clip();

  const inset = Math.max(2, ph * 0.045);
  const bx0 = ox + inset;
  const by0 = oy + inset;
  const bw = pw - inset * 2;
  const bh = ph - inset * 2;
  ctx.fillStyle = plaqueBg;
  fillRoundedRect(ctx, bx0, by0, bw, bh, ph * 0.085);

  const tk = Math.min(ph * 0.16, pw * 0.10, 22);
  const bx1 = bx0 + bw;
  const by1 = by0 + bh;
  ctx.strokeStyle = tickCol;
  ctx.lineWidth = Math.max(1.4, ph * 0.018);
  ctx.beginPath();
  ctx.moveTo(bx0, by0 + tk);
  ctx.lineTo(bx0, by0);
  ctx.lineTo(bx0 + tk, by0);
  ctx.moveTo(bx1 - tk, by0);
  ctx.lineTo(bx1, by0);
  ctx.lineTo(bx1, by0 + tk);
  ctx.moveTo(bx0, by1 - tk);
  ctx.lineTo(bx0, by1);
  ctx.lineTo(bx0 + tk, by1);
  ctx.moveTo(bx1 - tk, by1);
  ctx.lineTo(bx1, by1);
  ctx.lineTo(bx1, by1 - tk);
  ctx.stroke();

  const padX = Math.max(8, pw * 0.068);
  const availW = Math.max(16, pw - padX * 2);
  const cx = ox + pw * 0.5;

  // Omit unreadable micro-subtitles on narrow bricks (<= 2 studs wide)
  let drewSubtitle = false;
  if (faceStuds > 2 && pw >= ph * 2.15) {
    let subSize = Math.min(ph * 0.145, 24);
    ctx.font = `600 ${subSize.toFixed(1)}px ${FONT_BODY}`;
    let motifGap = subSize * 1.15;
    const minReadableSub = ph * 0.105;
    while (
      subSize > minReadableSub &&
      ctx.measureText(piece.eraSubtitle).width + motifGap > availW
    ) {
      subSize *= 0.93;
      motifGap = subSize * 1.15;
      ctx.font = `600 ${subSize.toFixed(1)}px ${FONT_BODY}`;
    }

    const subW = ctx.measureText(piece.eraSubtitle).width;
    if (subW + motifGap <= availW * 1.03) {
      const subY = oy + ph * 0.245;
      const totalTopW = subW + motifGap;
      const startTopX = cx - totalTopW * 0.5;

      drawMicroMotif(ctx, startTopX + subSize * 0.42, subY, subSize * 0.38, piece.motif, tickCol);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      drawStrokedText(
        ctx,
        piece.eraSubtitle,
        startTopX + motifGap,
        subY,
        "rgba(235, 243, 255, 0.88)",
        textStroke,
        Math.max(2.0, subSize * 0.14),
      );
      drewSubtitle = true;
    }
  }

  ctx.font = `700 100px ${FONT_BODY}`;
  const oneW100 = Math.max(1, ctx.measureText(piece.title).width);
  const maxOneRatio = drewSubtitle ? 0.365 : 0.41;
  const maxTwoRatio = drewSubtitle ? 0.275 : 0.325;
  const oneFit = Math.min(ph * maxOneRatio, (availW / oneW100) * 100);

  const split = splitBalancedTwoLines(ctx, piece.title);
  let twoFit = 0;
  if (split) {
    const twoW100 = Math.max(1, ctx.measureText(split[0]).width, ctx.measureText(split[1]).width);
    twoFit = Math.min(ph * maxTwoRatio, (availW / twoW100) * 100);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const midTitleY = drewSubtitle ? oy + ph * 0.64 : oy + ph * 0.51;

  if (split && (pw < ph * 2.05 || twoFit > oneFit * 1.12)) {
    ctx.font = `700 ${twoFit.toFixed(1)}px ${FONT_BODY}`;
    const lineGap = twoFit * 1.12;
    const strokeW = Math.max(2.6, twoFit * 0.14);
    drawStrokedText(ctx, split[0], cx, midTitleY - lineGap * 0.5, "#FFFFFF", textStroke, strokeW);
    drawStrokedText(ctx, split[1], cx, midTitleY + lineGap * 0.5, "#FFFFFF", textStroke, strokeW);
  } else {
    ctx.font = `700 ${oneFit.toFixed(1)}px ${FONT_BODY}`;
    const strokeW = Math.max(2.8, oneFit * 0.14);
    drawStrokedText(ctx, piece.title, cx, midTitleY, "#FFFFFF", textStroke, strokeW);
  }

  ctx.restore();
}
