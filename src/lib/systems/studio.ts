import {
  getDiskSides,
  resizeCanvasToDisplaySize,
  traceDiskPath,
  tracePolygonPath,
  traceRingPath,
} from './geometry';
import type { BuildConfig, DiskId, RingId, TipId } from './parts';

export type LayerKey = 'ring' | 'disk' | 'tip';

export interface StudioCallbacks {
  onLayerClick: (layer: LayerKey) => void;
  onActivity?: () => void;
}

const ISO_Y = 0.44;

interface LayerBounds {
  layer: LayerKey;
  minY: number;
  maxY: number;
}

interface SwapAnimation {
  layer: LayerKey;
  oldBuild: BuildConfig;
  newBuild: BuildConfig;
  t: number;
}

// Staged swap timing (seconds): open -> slide old out -> slide new in -> close + compress + twist lock
const T_OPEN_END = 0.14;
const T_SLIDE_OUT_END = 0.27;
const T_SLIDE_IN_END = 0.41;
const T_SEAT = 0.51;
const T_TOTAL = 0.64;

function easeOutCubic(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return 1 - Math.pow(1 - c, 3);
}

function easeInCubic(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * c;
}

export class BeybladeStudioView {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private build: BuildConfig;
  private callbacks: StudioCallbacks;

  private baseAngle = 0.46;
  private twistAngle = 0;
  private explode = 0;
  private seatPulse = 0;
  private swap: SwapAnimation | null = null;

  private hoveredLayer: LayerKey | null = null;
  private externalHighlight: LayerKey | null = null;
  private layerBounds: LayerBounds[] = [];

  private width = 220;
  private height = 190;
  private dpr = 1;

  constructor(
    canvas: HTMLCanvasElement,
    initialBuild: BuildConfig,
    callbacks: StudioCallbacks,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.build = { ...initialBuild };
    this.callbacks = callbacks;

    this.resize();
    this.bindPointer();
  }

  resize(): void {
    const size = resizeCanvasToDisplaySize(this.canvas);
    if (!size) return;
    this.width = size.width;
    this.height = size.height;
    this.dpr = size.dpr;
  }

  isAnimating(): boolean {
    return this.swap !== null;
  }

  setBuild(build: BuildConfig, changedLayer?: LayerKey, reducedMotion = false): void {
    const prev = { ...this.build };
    const next = { ...build };
    this.build = next;

    if (!changedLayer || reducedMotion) {
      this.swap = null;
      this.explode = 0;
      this.twistAngle = 0;
      this.seatPulse = 0;
      this.callbacks.onActivity?.();
      return;
    }

    this.swap = {
      layer: changedLayer,
      oldBuild: prev,
      newBuild: next,
      t: 0,
    };
    this.callbacks.onActivity?.();
  }

  setExternalHighlight(layer: LayerKey | null): void {
    if (this.externalHighlight === layer) return;
    this.externalHighlight = layer;
    this.callbacks.onActivity?.();
  }

  private bindPointer(): void {
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const hit = this.hitTest(e);
      if (hit !== this.hoveredLayer) {
        this.hoveredLayer = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        this.callbacks.onActivity?.();
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (this.hoveredLayer !== null) {
        this.hoveredLayer = null;
        this.canvas.style.cursor = 'default';
        this.callbacks.onActivity?.();
      }
    });

    this.canvas.addEventListener('click', (e) => {
      const hit = this.hitTest(e);
      if (hit) {
        this.callbacks.onLayerClick(hit);
      }
    });
  }

  private hitTest(e: MouseEvent): LayerKey | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const cx = this.width * 0.5;
    if (Math.abs(x - cx) > Math.min(this.width * 0.44, 108)) return null;

    for (const b of this.layerBounds) {
      if (y >= b.minY && y <= b.maxY) {
        return b.layer;
      }
    }
    return null;
  }

  update(dt: number, reducedMotion: boolean): void {
    if (!this.swap) return;
    if (reducedMotion) {
      this.swap = null;
      this.explode = 0;
      this.twistAngle = 0;
      this.seatPulse = 0;
      return;
    }

    const safeDt = Math.min(dt, 0.05);
    this.swap.t += safeDt;
    const t = this.swap.t;

    if (t < T_OPEN_END) {
      this.explode = easeOutCubic(t / T_OPEN_END);
      this.twistAngle = 0;
      this.seatPulse = 0;
    } else if (t < T_SLIDE_IN_END) {
      this.explode = 1;
      this.twistAngle = 0;
      this.seatPulse = 0;
    } else if (t < T_SEAT) {
      // Brisk snap closed into a subtle micro-compress (-0.11) right at seating
      const u = (t - T_SLIDE_IN_END) / (T_SEAT - T_SLIDE_IN_END);
      this.explode = 1 - 1.11 * easeInCubic(u);
      this.twistAngle = -0.26 * (1 - u);
      this.seatPulse = 0;
    } else if (t < T_TOTAL) {
      // Micro-compress rebound + crisp twist-lock seating snap
      const u = (t - T_SEAT) / (T_TOTAL - T_SEAT);
      const ease = easeOutCubic(u);
      this.explode = -0.11 * (1 - ease);
      this.twistAngle = 0.06 * Math.sin(u * Math.PI);
      this.seatPulse = 1 - ease;
    } else {
      this.swap = null;
      this.explode = 0;
      this.twistAngle = 0;
      this.seatPulse = 0;
    }
  }

  private getLayerRenderState(layer: LayerKey): {
    build: BuildConfig;
    slideX: number;
    alpha: number;
  } {
    if (!this.swap || this.swap.layer !== layer) {
      return { build: this.build, slideX: 0, alpha: 1 };
    }
    const t = this.swap.t;
    if (t < T_OPEN_END) {
      return { build: this.swap.oldBuild, slideX: 0, alpha: 1 };
    }
    if (t < T_SLIDE_OUT_END) {
      const u = easeInCubic((t - T_OPEN_END) / (T_SLIDE_OUT_END - T_OPEN_END));
      return { build: this.swap.oldBuild, slideX: -u, alpha: 1 - u };
    }
    if (t < T_SLIDE_IN_END) {
      const u = easeOutCubic((t - T_SLIDE_OUT_END) / (T_SLIDE_IN_END - T_SLIDE_OUT_END));
      return { build: this.swap.newBuild, slideX: 1 - u, alpha: u };
    }
    return { build: this.swap.newBuild, slideX: 0, alpha: 1 };
  }

  render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const baseCy = h * 0.5;
    const scale = Math.min(w / 225, h / 195);
    const R = 64 * scale;

    // Whisper-quiet central axis only while layers are parted
    if (this.explode > 0.08) {
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = `rgba(17, 17, 17, ${Math.min(0.18, this.explode * 0.18)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 16);
      ctx.lineTo(cx, h - 14);
      ctx.stroke();
      ctx.restore();
    }

    const sep = this.explode * 30 * scale;
    const tipY = baseCy + 20 * scale + sep * 0.92;
    const diskY = baseCy + 1 * scale;
    const ringY = baseCy - 16 * scale - sep * 0.96;

    const tipState = this.getLayerRenderState('tip');
    const diskState = this.getLayerRenderState('disk');
    const ringState = this.getLayerRenderState('ring');

    const slideSpan = 42 * scale;
    const tipX = cx + tipState.slideX * slideSpan;
    const diskX = cx + diskState.slideX * slideSpan;
    const ringX = cx + ringState.slideX * slideSpan;

    // Soft paper-neutral ground shadow
    ctx.save();
    ctx.fillStyle = 'rgba(24, 22, 19, 0.065)';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      baseCy + 53 * scale + Math.max(0, sep) * 0.22,
      R * (0.7 - Math.max(0, this.explode) * 0.08),
      R * 0.23,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    this.layerBounds = [
      { layer: 'ring', minY: ringY - 30 * scale, maxY: ringY + 18 * scale },
      { layer: 'disk', minY: diskY - 17 * scale, maxY: diskY + 17 * scale },
      { layer: 'tip', minY: tipY - 13 * scale, maxY: tipY + 38 * scale },
    ];

    const activeHighlight = this.hoveredLayer ?? this.externalHighlight;
    const angle = this.baseAngle + this.twistAngle;

    // 1. Tip / Blade Base
    ctx.save();
    ctx.globalAlpha = tipState.alpha;
    this.drawTipLayer(ctx, tipState.build.tip, tipX, tipY, R, scale, activeHighlight === 'tip');
    ctx.restore();

    // Central graphite spin-gear shaft (graphite reserved strictly for spin gear)
    if (this.explode > 0.06) {
      ctx.save();
      ctx.fillStyle = '#33312e';
      ctx.strokeStyle = '#191816';
      ctx.lineWidth = 1;
      const shaftW = 6.5 * scale;
      ctx.fillRect(cx - shaftW / 2, ringY + 2 * scale, shaftW, tipY - ringY - 4 * scale);
      ctx.strokeRect(cx - shaftW / 2, ringY + 2 * scale, shaftW, tipY - ringY - 4 * scale);
      ctx.restore();
    }

    // 2. Weight Disk (real evenodd cutouts let the tip collar & shaft show through)
    ctx.save();
    ctx.globalAlpha = diskState.alpha;
    this.drawDiskLayer(
      ctx,
      diskState.build.disk,
      diskX,
      diskY,
      R,
      scale,
      this.baseAngle * 0.85,
      activeHighlight === 'disk',
    );
    ctx.restore();

    // 3. Attack / Defense Ring (light matte ABS polymer)
    ctx.save();
    ctx.globalAlpha = ringState.alpha;
    this.drawRingLayer(
      ctx,
      ringState.build.ring,
      ringX,
      ringY,
      R,
      scale,
      angle,
      activeHighlight === 'ring',
    );
    ctx.restore();

    // Subtle mechanical lock seating pulse right as stack closes & twist-locks
    if (this.seatPulse > 0.02) {
      ctx.save();
      const p = 1 - this.seatPulse;
      ctx.strokeStyle = `rgba(24, 22, 19, ${this.seatPulse * 0.32})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        ringY - 1.5 * scale,
        (18 + p * 22) * scale,
        (18 + p * 22) * scale * ISO_Y,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTipLayer(
    ctx: CanvasRenderingContext2D,
    tip: TipId,
    cx: number,
    cy: number,
    R: number,
    scale: number,
    highlighted: boolean,
  ): void {
    ctx.save();
    const tipBottomY = cy + 28 * scale;

    if (tip === 'flat') {
      const tipW = 13.5 * scale;
      ctx.fillStyle = '#2c2a27';
      ctx.strokeStyle = '#161513';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(cx - tipW, cy + 6 * scale);
      ctx.lineTo(cx - tipW, tipBottomY - 2 * scale);
      ctx.ellipse(cx, tipBottomY - 2 * scale, tipW, tipW * 0.42, 0, Math.PI, 0, true);
      ctx.lineTo(cx + tipW, cy + 6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Matte elastomer tread band (warm neutral, not accent)
      ctx.strokeStyle = '#6f6b64';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, tipBottomY - 5 * scale, tipW * 0.96, tipW * 0.38, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
    } else if (tip === 'semi-flat') {
      const topW = 13.5 * scale;
      const botW = 6.5 * scale;
      ctx.fillStyle = '#5a564f';
      ctx.strokeStyle = '#24221f';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(cx - topW, cy + 5 * scale);
      ctx.lineTo(cx - botW, tipBottomY - 1 * scale);
      ctx.ellipse(cx, tipBottomY - 1 * scale, botW, botW * 0.42, 0, Math.PI, 0, true);
      ctx.lineTo(cx + topW, cy + 5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      const topW = 12 * scale;
      const grad = ctx.createLinearGradient(cx - topW, cy, cx + topW, cy);
      grad.addColorStop(0, '#8b877f');
      grad.addColorStop(0.38, '#f3f1ed');
      grad.addColorStop(1, '#68645d');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#312e2a';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(cx - topW, cy + 5 * scale);
      ctx.lineTo(cx, tipBottomY + 2 * scale);
      ctx.lineTo(cx + topW, cy + 5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Matte ABS blade base collar housing
    const baseR = R * 0.56;
    const thick = 6.5 * scale;

    ctx.fillStyle = '#d3cfc7';
    ctx.strokeStyle = highlighted ? '#111111' : '#656058';
    ctx.lineWidth = highlighted ? 1.5 : 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy + thick, baseR, baseR * ISO_Y, 0, 0, Math.PI);
    ctx.lineTo(cx - baseR, cy);
    ctx.ellipse(cx, cy, baseR, baseR * ISO_Y, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ebe8e1';
    ctx.beginPath();
    ctx.ellipse(cx, cy, baseR, baseR * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner graphite spin-gear clutch socket
    ctx.fillStyle = '#33312e';
    ctx.beginPath();
    ctx.ellipse(cx, cy, baseR * 0.36, baseR * 0.36 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawDiskLayer(
    ctx: CanvasRenderingContext2D,
    disk: DiskId,
    cx: number,
    cy: number,
    R: number,
    scale: number,
    angle: number,
    highlighted: boolean,
  ): void {
    ctx.save();

    const sides = getDiskSides(disk);
    const diskR =
      disk === 'compact' ? R * 0.56 : disk === 'eight-wide' ? R * 0.74 : R * 0.88;
    const thick = (disk === 'compact' ? 6.5 : 5.5) * scale;

    // Pass 1: Crisp offset side-wall bevel silhouette (replaces 9-10 stacked loop fills)
    const sideGrad = ctx.createLinearGradient(cx - diskR, cy, cx + diskR, cy);
    sideGrad.addColorStop(0, '#858078');
    sideGrad.addColorStop(0.32, '#c8c4bc');
    sideGrad.addColorStop(0.65, '#9d988f');
    sideGrad.addColorStop(1, '#757068');

    const bevelRule = traceDiskPath(ctx, disk, cx, cy + thick, diskR, angle, ISO_Y);
    ctx.fillStyle = sideGrad;
    ctx.fill(bevelRule);
    ctx.strokeStyle = highlighted ? '#111111' : '#5e5a53';
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Pass 2: Warm brushed zinc-alloy top surface with real evenodd cutouts
    const topGrad = ctx.createLinearGradient(
      cx - diskR,
      cy - diskR * ISO_Y,
      cx + diskR,
      cy + diskR * ISO_Y,
    );
    topGrad.addColorStop(0, '#f1efe9');
    topGrad.addColorStop(0.45, '#d7d3cb');
    topGrad.addColorStop(0.75, '#eae7e0');
    topGrad.addColorStop(1, '#c0bbb2');

    const topRule = traceDiskPath(ctx, disk, cx, cy, diskR, angle, ISO_Y);
    ctx.fillStyle = topGrad;
    ctx.fill(topRule);
    ctx.strokeStyle = highlighted ? '#111111' : '#56524b';
    ctx.lineWidth = highlighted ? 1.55 : 1;
    ctx.stroke();

    if (disk !== 'wide-rim') {
      tracePolygonPath(ctx, sides, cx, cy, diskR * 0.62, angle, ISO_Y);
      ctx.strokeStyle = 'rgba(62, 58, 52, 0.25)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Center graphite spindle bore
    ctx.fillStyle = '#33312e';
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * 0.15, R * 0.15 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawRingLayer(
    ctx: CanvasRenderingContext2D,
    ring: RingId,
    cx: number,
    cy: number,
    R: number,
    scale: number,
    angle: number,
    highlighted: boolean,
  ): void {
    ctx.save();
    const thick = 6 * scale;

    // Light matte ABS polymer tones (warm stone/ivory; graphite reserved strictly for spin gear)
    const wallColor =
      ring === 'tri-blade' ? '#c2bdb4' : ring === 'hex-wing' ? '#cac5bc' : '#d2cec6';
    const topColorA =
      ring === 'tri-blade' ? '#f3f1ec' : ring === 'hex-wing' ? '#f5f3ef' : '#f7f6f2';
    const topColorB =
      ring === 'tri-blade' ? '#dedad2' : ring === 'hex-wing' ? '#e3dfd8' : '#e8e5de';

    // Pass 1: Side-wall bevel silhouette (2-pass crisp extrusion)
    traceRingPath(ctx, ring, cx, cy + thick * 0.6, R, angle, ISO_Y);
    ctx.fillStyle = wallColor;
    ctx.strokeStyle = wallColor;
    ctx.lineWidth = thick * 0.85;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();

    traceRingPath(ctx, ring, cx, cy + thick, R, angle, ISO_Y);
    ctx.strokeStyle = '#3b3833';
    ctx.lineWidth = 0.95;
    ctx.stroke();

    // Pass 2: Top matte ABS polymer face
    const grad = ctx.createLinearGradient(cx - R, cy - R * ISO_Y, cx + R, cy + R * ISO_Y);
    grad.addColorStop(0, topColorA);
    grad.addColorStop(1, topColorB);
    traceRingPath(ctx, ring, cx, cy, R, angle, ISO_Y);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = highlighted ? '#111111' : '#262421';
    ctx.lineWidth = highlighted ? 1.65 : 1.05;
    ctx.stroke();

    // Molded recessed ring seam
    ctx.strokeStyle = 'rgba(38, 36, 33, 0.16)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * 0.56, R * 0.56 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Radial rib molding seams
    ctx.strokeStyle = 'rgba(38, 36, 33, 0.12)';
    ctx.lineWidth = 0.9;
    const spokes = ring === 'tri-blade' ? 3 : ring === 'hex-wing' ? 6 : 4;
    for (let i = 0; i < spokes; i++) {
      const a = angle + (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.34, cy + Math.sin(a) * R * 0.34 * ISO_Y);
      ctx.lineTo(cx + Math.cos(a) * R * 0.72, cy + Math.sin(a) * R * 0.72 * ISO_Y);
      ctx.stroke();
    }

    // Center graphite spin-gear collar ring
    ctx.fillStyle = '#33312e';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1 * scale, R * 0.32, R * 0.32 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();

    // Signature warm burnt-sienna player Bit Chip cap (confined accent)
    ctx.fillStyle = '#b8562b';
    ctx.strokeStyle = '#1c1a18';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1.8 * scale, R * 0.25, R * 0.25 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Brushed metallic lock pin
    ctx.fillStyle = '#f7f5f0';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1.8 * scale, R * 0.08, R * 0.08 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
