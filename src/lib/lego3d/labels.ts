import type { LabelMotif, LegoPieceSpec } from "./types";

const FONT_BODY = '"Space Grotesk Variable", "Space Grotesk", system-ui, -apple-system, sans-serif';

function rgbaFromRgb01(rgb: readonly [number, number, number], a: number): string {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${a})`;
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
  ctx.lineWidth = Math.max(1.2, r * 0.24);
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
 * Draws clean, minimal laser-etched face typography into `(ox, oy, pw, ph)`.
 * Strictly ZERO dates/years on bricks: short title + subtle muted era subtitle + hairline corner ticks.
 */
export function drawBrickFacePlaque(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  piece: LegoPieceSpec,
): void {
  if (!piece.labeled || pw < 24 || ph < 18) return;

  const edgeCol = rgbaFromRgb01(piece.edgeRgb, 0.82);
  const bgTint = rgbaFromRgb01(piece.colorRgb, 0.14);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, pw, ph);
  ctx.clip();

  const inset = Math.max(2, ph * 0.04);
  ctx.fillStyle = bgTint;
  ctx.fillRect(ox + inset, oy + inset, pw - inset * 2, ph - inset * 2);

  const tk = Math.min(ph * 0.16, pw * 0.10, 16);
  const bx0 = ox + inset;
  const by0 = oy + inset;
  const bx1 = ox + pw - inset;
  const by1 = oy + ph - inset;
  ctx.strokeStyle = edgeCol;
  ctx.lineWidth = Math.max(1.25, ph * 0.017);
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

  const padX = Math.max(8, pw * 0.075);
  const availW = Math.max(16, pw - padX * 2);
  const cx = ox + pw * 0.5;

  let subSize = Math.min(ph * 0.135, 18);
  ctx.font = `600 ${subSize.toFixed(1)}px ${FONT_BODY}`;
  const motifGap = subSize * 1.15;
  while (subSize > 8.5 && ctx.measureText(piece.eraSubtitle).width + motifGap > availW) {
    subSize *= 0.92;
    ctx.font = `600 ${subSize.toFixed(1)}px ${FONT_BODY}`;
  }

  const subW = ctx.measureText(piece.eraSubtitle).width;
  const subY = oy + ph * 0.255;
  const totalTopW = subW + motifGap;
  const startTopX = cx - totalTopW * 0.5;

  drawMicroMotif(ctx, startTopX + subSize * 0.42, subY, subSize * 0.36, piece.motif, edgeCol);
  ctx.fillStyle = "rgba(226, 236, 249, 0.72)";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(piece.eraSubtitle, startTopX + motifGap, subY);

  ctx.font = `700 100px ${FONT_BODY}`;
  const oneW100 = Math.max(1, ctx.measureText(piece.title).width);
  const oneFit = Math.min(ph * 0.30, (availW / oneW100) * 100);

  const split = splitBalancedTwoLines(ctx, piece.title);
  let twoFit = 0;
  if (split) {
    const twoW100 = Math.max(1, ctx.measureText(split[0]).width, ctx.measureText(split[1]).width);
    twoFit = Math.min(ph * 0.235, (availW / twoW100) * 100);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#F8FBFF";

  if (split && (pw < ph * 1.95 || twoFit > oneFit * 1.14)) {
    ctx.font = `700 ${twoFit.toFixed(1)}px ${FONT_BODY}`;
    const lineGap = twoFit * 1.12;
    const midTitleY = oy + ph * 0.635;
    ctx.fillText(split[0], cx, midTitleY - lineGap * 0.5);
    ctx.fillText(split[1], cx, midTitleY + lineGap * 0.5);
  } else {
    ctx.font = `700 ${oneFit.toFixed(1)}px ${FONT_BODY}`;
    ctx.fillText(piece.title, cx, oy + ph * 0.625);
  }

  ctx.restore();
}
