import type { BuildConfig, DiskId, RingId, TipId } from './parts';

export type LayerKey = 'ring' | 'disk' | 'tip';

export interface StudioCallbacks {
  onLayerClick: (layer: LayerKey) => void;
  onLayerHover?: (layer: LayerKey | null) => void;
}

const ISO_Y = 0.44; // 3/4 architectural foreshortening ratio

interface LayerBounds {
  layer: LayerKey;
  minY: number;
  maxY: number;
}

function traceRingPath(
  ctx: CanvasRenderingContext2D,
  ring: RingId,
  cx: number,
  cy: number,
  r: number,
  angle: number,
): void {
  ctx.beginPath();
  if (ring === 'tri-blade') {
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const bladePhase = ((t * 3) / (Math.PI * 2)) % 1;
      // Swept notched shark-fin profile
      let rad = r * 0.78;
      if (bladePhase < 0.62) {
        rad = r * (0.78 + 0.28 * Math.pow(bladePhase / 0.62, 0.72));
      } else if (bladePhase < 0.74) {
        // Sharp attack notch drop-off
        const u = (bladePhase - 0.62) / 0.12;
        rad = r * (1.06 - 0.34 * u);
      } else {
        const u = (bladePhase - 0.74) / 0.26;
        rad = r * (0.72 + 0.06 * u);
      }
      const a = t + angle;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad * ISO_Y;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (ring === 'hex-wing') {
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const hex = Math.cos(((t * 6) / 2)) ** 2;
      const rad = r * (0.86 + 0.14 * hex);
      const a = t + angle;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad * ISO_Y;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    ctx.ellipse(cx, cy, r * 0.96, r * 0.96 * ISO_Y, 0, 0, Math.PI * 2);
  }
}

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  sides: number,
  cx: number,
  cy: number,
  r: number,
  angle: number,
): void {
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = angle + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * ISO_Y;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export class BeybladeStudioView {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private build: BuildConfig;
  private callbacks: StudioCallbacks;

  private angle = 0.45;
  private explode = 0;
  private explodeVel = 0;
  private manualExplode = false;
  private autoAssembleTimer = 0;

  private layerSlide: Record<LayerKey, number> = { ring: 0, disk: 0, tip: 0 };
  private clipFlash = 0;
  private hoveredLayer: LayerKey | null = null;
  private externalHighlight: LayerKey | null = null;
  private layerBounds: LayerBounds[] = [];

  private width = 240;
  private height = 220;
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
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
  }

  setBuild(build: BuildConfig, changedLayer?: LayerKey): void {
    this.build = { ...build };
    if (changedLayer) {
      // Trigger exploded -> swapped -> clipped spring micro-motion
      this.explodeVel = Math.max(this.explodeVel, 7.5);
      this.layerSlide[changedLayer] = 1;
      if (!this.manualExplode) {
        this.autoAssembleTimer = 0.42;
      }
    }
  }

  setManualExplode(exploded: boolean): void {
    this.manualExplode = exploded;
    this.autoAssembleTimer = 0;
    if (!exploded) {
      this.clipFlash = 0.9;
    }
  }

  isManualExplode(): boolean {
    return this.manualExplode;
  }

  setExternalHighlight(layer: LayerKey | null): void {
    this.externalHighlight = layer;
  }

  private bindPointer(): void {
    this.canvas.addEventListener('pointermove', (e) => {
      const hit = this.hitTest(e);
      if (hit !== this.hoveredLayer) {
        this.hoveredLayer = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        this.callbacks.onLayerHover?.(hit);
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (this.hoveredLayer !== null) {
        this.hoveredLayer = null;
        this.canvas.style.cursor = 'default';
        this.callbacks.onLayerHover?.(null);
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
    if (Math.abs(x - cx) > Math.min(this.width * 0.42, 108)) return null;

    // Check top-to-bottom priority (ring -> disk -> tip)
    for (const b of this.layerBounds) {
      if (y >= b.minY && y <= b.maxY) {
        return b.layer;
      }
    }
    return null;
  }

  update(dt: number, reducedMotion: boolean): void {
    const safeDt = Math.min(dt, 0.05);
    if (!reducedMotion) {
      this.angle += safeDt * 0.42;
    }

    if (this.autoAssembleTimer > 0) {
      this.autoAssembleTimer -= safeDt;
      if (this.autoAssembleTimer <= 0) {
        this.autoAssembleTimer = 0;
        this.clipFlash = 1;
      }
    }

    const targetExplode = this.manualExplode || this.autoAssembleTimer > 0 ? 1 : 0;
    const stiffness = targetExplode === 0 ? 165 : 130;
    const damping = targetExplode === 0 ? 15 : 14;
    const force = (targetExplode - this.explode) * stiffness - this.explodeVel * damping;
    this.explodeVel += force * safeDt;
    this.explode += this.explodeVel * safeDt;

    if (Math.abs(this.explode - targetExplode) < 0.002 && Math.abs(this.explodeVel) < 0.01) {
      this.explode = targetExplode;
      this.explodeVel = 0;
    }

    const slideDecay = Math.pow(0.0012, safeDt);
    this.layerSlide.ring *= slideDecay;
    this.layerSlide.disk *= slideDecay;
    this.layerSlide.tip *= slideDecay;
    if (this.layerSlide.ring < 0.005) this.layerSlide.ring = 0;
    if (this.layerSlide.disk < 0.005) this.layerSlide.disk = 0;
    if (this.layerSlide.tip < 0.005) this.layerSlide.tip = 0;

    if (this.clipFlash > 0) {
      this.clipFlash = Math.max(0, this.clipFlash - safeDt * 3.4);
    }
  }

  render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle studio plate backdrop
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const baseCy = h * 0.52;
    const scale = Math.min(w / 240, h / 210);
    const R = 64 * scale;

    // Subtle registration marks & vertical spin-gear axis
    ctx.save();
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    // Corner brackets
    const pad = 12;
    const tick = 7;
    ctx.beginPath();
    ctx.moveTo(pad, pad + tick);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + tick, pad);
    ctx.moveTo(w - pad - tick, pad);
    ctx.lineTo(w - pad, pad);
    ctx.lineTo(w - pad, pad + tick);
    ctx.moveTo(pad, h - pad - tick);
    ctx.lineTo(pad, h - pad);
    ctx.lineTo(pad + tick, h - pad);
    ctx.moveTo(w - pad - tick, h - pad);
    ctx.lineTo(w - pad, h - pad);
    ctx.lineTo(w - pad, h - pad - tick);
    ctx.stroke();

    // Central spin-gear axis dashed line
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = this.explode > 0.08 ? 'rgba(17,17,17,0.22)' : 'rgba(17,17,17,0.09)';
    ctx.beginPath();
    ctx.moveTo(cx, 20);
    ctx.lineTo(cx, h - 18);
    ctx.stroke();
    ctx.restore();

    const sep = Math.max(-0.08, this.explode) * 34 * scale;
    const tipY = baseCy + 20 * scale + sep * 0.95;
    const diskY = baseCy + 1 * scale;
    const ringY = baseCy - 17 * scale - sep * 0.98;

    const tipX = cx + this.layerSlide.tip * 34 * scale;
    const diskX = cx + this.layerSlide.disk * 34 * scale;
    const ringX = cx + this.layerSlide.ring * 34 * scale;

    // Ground shadow
    ctx.save();
    ctx.fillStyle = 'rgba(17, 17, 17, 0.075)';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      baseCy + 54 * scale + sep * 0.25,
      R * (0.72 - this.explode * 0.08),
      R * 0.24,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    // Store hit boxes (order: ring -> disk -> tip for pointer priority)
    this.layerBounds = [
      { layer: 'ring', minY: ringY - 30 * scale, maxY: ringY + 20 * scale },
      { layer: 'disk', minY: diskY - 18 * scale, maxY: diskY + 18 * scale },
      { layer: 'tip', minY: tipY - 14 * scale, maxY: tipY + 38 * scale },
    ];

    const activeHighlight = this.hoveredLayer ?? this.externalHighlight;

    // Draw bottom-to-top: Tip/Base -> Spin Gear Shaft -> Weight Disk -> Attack Ring
    this.drawTipLayer(ctx, this.build.tip, tipX, tipY, R, scale, activeHighlight === 'tip');

    // Central graphite spin-gear shaft connecting layers when exploded
    if (this.explode > 0.06) {
      ctx.save();
      ctx.fillStyle = '#3b414a';
      ctx.strokeStyle = '#1b1f24';
      ctx.lineWidth = 1;
      const shaftW = 7 * scale;
      ctx.fillRect(cx - shaftW / 2, ringY + 2 * scale, shaftW, tipY - ringY - 4 * scale);
      ctx.strokeRect(cx - shaftW / 2, ringY + 2 * scale, shaftW, tipY - ringY - 4 * scale);
      ctx.restore();
    }

    this.drawDiskLayer(ctx, this.build.disk, diskX, diskY, R, scale, activeHighlight === 'disk');
    this.drawRingLayer(ctx, this.build.ring, ringX, ringY, R, scale, activeHighlight === 'ring');

    // Crisp mechanical lock-clip flash on the spin-gear collar when snapping back together
    if (this.clipFlash > 0 && this.explode < 0.12) {
      ctx.save();
      const p = 1 - this.clipFlash;
      ctx.strokeStyle = `rgba(184, 86, 43, ${this.clipFlash * 0.65})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        ringY - 2 * scale,
        (16 + p * 26) * scale,
        (16 + p * 26) * scale * ISO_Y,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    }

    // Subtle layer callout ticks on hover or exploded state
    if (this.explode > 0.35 || activeHighlight) {
      ctx.save();
      ctx.font = `500 ${Math.round(9.5 * Math.max(0.92, scale))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textBaseline = 'middle';
      const labels: Array<{ key: LayerKey; text: string; y: number }> = [
        { key: 'ring', text: 'RING', y: ringY - 2 * scale },
        { key: 'disk', text: 'DISK', y: diskY + 2 * scale },
        { key: 'tip', text: 'TIP', y: tipY + 14 * scale },
      ];
      for (const item of labels) {
        const isHi = activeHighlight === item.key;
        ctx.fillStyle = isHi ? '#111111' : 'rgba(106, 106, 106, 0.72)';
        ctx.fillText(item.text, 14, item.y);
      }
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

    // Tip contact shaft/cone extending downward
    const tipBottomY = cy + 28 * scale;
    if (tip === 'flat') {
      // Wide flat rubberized grip base
      const tipW = 14 * scale;
      ctx.fillStyle = '#252930';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - tipW, cy + 6 * scale);
      ctx.lineTo(cx - tipW, tipBottomY - 2 * scale);
      ctx.ellipse(cx, tipBottomY - 2 * scale, tipW, tipW * 0.42, 0, Math.PI, 0, true);
      ctx.lineTo(cx + tipW, cy + 6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle rubber grip band
      ctx.strokeStyle = '#b8562b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(cx, tipBottomY - 5 * scale, tipW * 0.98, tipW * 0.4, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
    } else if (tip === 'semi-flat') {
      // Tapered chamfered semi-flat tip
      const topW = 14 * scale;
      const botW = 6.5 * scale;
      ctx.fillStyle = '#474f59';
      ctx.strokeStyle = '#1d2228';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - topW, cy + 5 * scale);
      ctx.lineTo(cx - botW, tipBottomY - 1 * scale);
      ctx.ellipse(cx, tipBottomY - 1 * scale, botW, botW * 0.42, 0, Math.PI, 0, true);
      ctx.lineTo(cx + topW, cy + 5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Polished steel sharp point
      const topW = 12 * scale;
      const grad = ctx.createLinearGradient(cx - topW, cy, cx + topW, cy);
      grad.addColorStop(0, '#7c8591');
      grad.addColorStop(0.38, '#eef2f6');
      grad.addColorStop(1, '#5d6673');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#2b313a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - topW, cy + 5 * scale);
      ctx.lineTo(cx, tipBottomY + 2 * scale);
      ctx.lineTo(cx + topW, cy + 5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Blade Base collar housing (matte polymer dish)
    const baseR = R * 0.56;
    const thick = 7 * scale;

    ctx.fillStyle = '#c9cfd8';
    ctx.strokeStyle = highlighted ? '#111111' : '#555d68';
    ctx.lineWidth = highlighted ? 1.5 : 1.05;
    ctx.beginPath();
    ctx.ellipse(cx, cy + thick, baseR, baseR * ISO_Y, 0, 0, Math.PI);
    ctx.lineTo(cx - baseR, cy);
    ctx.ellipse(cx, cy, baseR, baseR * ISO_Y, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e5e9ef';
    ctx.beginPath();
    ctx.ellipse(cx, cy, baseR, baseR * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner clutch socket
    ctx.fillStyle = '#393f48';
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
    highlighted: boolean,
  ): void {
    ctx.save();

    const sides = disk === 'compact' ? 6 : disk === 'eight-wide' ? 8 : 10;
    const diskR =
      disk === 'compact' ? R * 0.56 : disk === 'eight-wide' ? R * 0.74 : R * 0.88;
    const thick = (disk === 'compact' ? 9 : 7.5) * scale;

    // Extruded metallic bevel side wall (stacked crisp offset)
    const sideGrad = ctx.createLinearGradient(cx - diskR, cy, cx + diskR, cy);
    sideGrad.addColorStop(0, '#7c848f');
    sideGrad.addColorStop(0.32, '#c5ccd5');
    sideGrad.addColorStop(0.65, '#969faa');
    sideGrad.addColorStop(1, '#6c7480');

    for (let s = Math.ceil(thick); s >= 1; s--) {
      tracePolygonPath(ctx, sides, cx, cy + s, diskR, this.angle * 0.85);
      ctx.fillStyle = sideGrad;
      ctx.fill();
      if (s === Math.ceil(thick)) {
        ctx.strokeStyle = highlighted ? '#111111' : '#58606c';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Brushed alloy top surface
    const topGrad = ctx.createLinearGradient(
      cx - diskR,
      cy - diskR * ISO_Y,
      cx + diskR,
      cy + diskR * ISO_Y,
    );
    topGrad.addColorStop(0, '#eef2f6');
    topGrad.addColorStop(0.45, '#cfd6df');
    topGrad.addColorStop(0.75, '#e6ebf1');
    topGrad.addColorStop(1, '#b8c0cb');

    tracePolygonPath(ctx, sides, cx, cy, diskR, this.angle * 0.85);
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.strokeStyle = highlighted ? '#111111' : '#525a66';
    ctx.lineWidth = highlighted ? 1.6 : 1.05;
    ctx.stroke();

    // Wide Rim: visible hollowed cutouts showing outer-rim mass distribution!
    if (disk === 'wide-rim') {
      const innerR = diskR * 0.66;
      const hubR = diskR * 0.32;
      ctx.save();
      ctx.fillStyle = '#fafafa';
      ctx.strokeStyle = '#737c88';
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 4; i++) {
        const a0 = this.angle * 0.85 + (i * Math.PI) / 2 + 0.22;
        const a1 = a0 + Math.PI / 2 - 0.44;
        ctx.beginPath();
        const segs = 10;
        for (let k = 0; k <= segs; k++) {
          const a = a0 + ((a1 - a0) * k) / segs;
          const x = cx + Math.cos(a) * innerR;
          const y = cy + Math.sin(a) * innerR * ISO_Y;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let k = segs; k >= 0; k--) {
          const a = a0 + ((a1 - a0) * k) / segs;
          const x = cx + Math.cos(a) * hubR;
          const y = cy + Math.sin(a) * hubR * ISO_Y;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Chamfered inner weight ring groove
      tracePolygonPath(ctx, sides, cx, cy, diskR * 0.62, this.angle * 0.85);
      ctx.strokeStyle = 'rgba(60, 68, 78, 0.28)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    // Center spindle bore
    ctx.fillStyle = '#393f48';
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * 0.16, R * 0.16 * ISO_Y, 0, 0, Math.PI * 2);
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
    highlighted: boolean,
  ): void {
    ctx.save();
    const thick = 8.5 * scale;

    // Extruded polymer side wall
    const wallColor =
      ring === 'tri-blade' ? '#1c2026' : ring === 'hex-wing' ? '#293038' : '#3a424d';
    const topColorA =
      ring === 'tri-blade' ? '#363c46' : ring === 'hex-wing' ? '#464f5b' : '#586270';
    const topColorB =
      ring === 'tri-blade' ? '#22262e' : ring === 'hex-wing' ? '#313842' : '#404854';

    for (let s = Math.ceil(thick); s >= 1; s--) {
      traceRingPath(ctx, ring, cx, cy + s, R, this.angle);
      ctx.fillStyle = wallColor;
      ctx.fill();
      if (s === Math.ceil(thick)) {
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Top studio-lit polymer surface
    const grad = ctx.createLinearGradient(cx - R, cy - R * ISO_Y, cx + R, cy + R * ISO_Y);
    grad.addColorStop(0, topColorA);
    grad.addColorStop(1, topColorB);
    traceRingPath(ctx, ring, cx, cy, R, this.angle);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = highlighted ? '#b8562b' : '#111111';
    ctx.lineWidth = highlighted ? 1.75 : 1.1;
    ctx.stroke();

    // Inner recessed architectural bevel ring
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * 0.56, R * 0.56 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle radial blades / groove details
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    const spokes = ring === 'tri-blade' ? 3 : ring === 'hex-wing' ? 6 : 4;
    for (let i = 0; i < spokes; i++) {
      const a = this.angle + (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.34, cy + Math.sin(a) * R * 0.34 * ISO_Y);
      ctx.lineTo(cx + Math.cos(a) * R * 0.72, cy + Math.sin(a) * R * 0.72 * ISO_Y);
      ctx.stroke();
    }

    // Center Bit Chip / Spin Gear cap (signature warm burnt-sienna accent)
    ctx.fillStyle = '#b8562b';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1.5 * scale, R * 0.28, R * 0.28 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tiny brushed metallic lock pin in center of bit chip
    ctx.fillStyle = '#f5f6f8';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1.5 * scale, R * 0.09, R * 0.09 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
