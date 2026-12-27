import type { DiskId, RingId } from './parts';

export interface CanvasSize {
  width: number;
  height: number;
  dpr: number;
}

/** Shared DPR-aware canvas resize helper. Returns null when layout box is zero. */
export function resizeCanvasToDisplaySize(canvas: HTMLCanvasElement): CanvasSize | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  return { width: rect.width, height: rect.height, dpr };
}

/** Shared attack/defense ring silhouette for both 3/4 studio (yScale < 1) and top-down arena (yScale = 1). */
export function traceRingPath(
  ctx: CanvasRenderingContext2D,
  ring: RingId,
  cx: number,
  cy: number,
  r: number,
  angle: number,
  yScale = 1,
): void {
  ctx.beginPath();
  if (ring === 'tri-blade') {
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const bladePhase = ((t * 3) / (Math.PI * 2)) % 1;
      let rad = r * 0.78;
      if (bladePhase < 0.62) {
        rad = r * (0.78 + 0.28 * Math.pow(bladePhase / 0.62, 0.72));
      } else if (bladePhase < 0.74) {
        const u = (bladePhase - 0.62) / 0.12;
        rad = r * (1.06 - 0.34 * u);
      } else {
        const u = (bladePhase - 0.74) / 0.26;
        rad = r * (0.72 + 0.06 * u);
      }
      const a = t + angle;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad * yScale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (ring === 'hex-wing') {
    // Six crisp flat-backed wings (engineered stepped tabs, not sine scallops)
    const wings = 6;
    const sector = (Math.PI * 2) / wings;
    let started = false;
    for (let i = 0; i < wings; i++) {
      const base = angle + i * sector;
      const pts: Array<[number, number]> = [
        [base, r * 0.8],
        [base + sector * 0.56, r * 1.02],
        [base + sector * 0.74, r * 0.99],
        [base + sector * 0.8, r * 0.8],
      ];
      for (const [a, rad] of pts) {
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad * yScale;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
    }
    ctx.closePath();
  } else {
    ctx.ellipse(cx, cy, r * 0.96, r * 0.96 * yScale, 0, 0, Math.PI * 2);
  }
}

export function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  sides: number,
  cx: number,
  cy: number,
  r: number,
  angle: number,
  yScale = 1,
): void {
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = angle + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * yScale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function getDiskSides(disk: DiskId): number {
  return disk === 'compact' ? 6 : disk === 'eight-wide' ? 8 : 10;
}

/**
 * Traces the weight disk polygon and, for wide-rim, adds 4 hollowed cutout windows
 * so `ctx.fill('evenodd')` cuts true see-through openings rather than painting over them.
 */
export function traceDiskPath(
  ctx: CanvasRenderingContext2D,
  disk: DiskId,
  cx: number,
  cy: number,
  diskR: number,
  angle: number,
  yScale = 1,
): CanvasFillRule {
  const sides = getDiskSides(disk);
  tracePolygonPath(ctx, sides, cx, cy, diskR, angle, yScale);

  if (disk !== 'wide-rim') {
    return 'nonzero';
  }

  const innerR = diskR * 0.67;
  const hubR = diskR * 0.34;
  const segs = 8;

  for (let i = 0; i < 4; i++) {
    const a0 = angle + (i * Math.PI) / 2 + 0.24;
    const a1 = a0 + Math.PI / 2 - 0.48;
    for (let k = 0; k <= segs; k++) {
      const a = a0 + ((a1 - a0) * k) / segs;
      const x = cx + Math.cos(a) * innerR;
      const y = cy + Math.sin(a) * innerR * yScale;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let k = segs; k >= 0; k--) {
      const a = a0 + ((a1 - a0) * k) / segs;
      const x = cx + Math.cos(a) * hubR;
      const y = cy + Math.sin(a) * hubR * yScale;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  return 'evenodd';
}
