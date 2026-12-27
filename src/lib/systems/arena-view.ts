import {
  resizeCanvasToDisplaySize,
  traceDiskPath,
  traceRingPath,
} from './geometry';
import type { ArenaId, ArenaSpec } from './parts';
import { FALL_RPM_THRESHOLD, type BeybladeSimulation, type TopBody } from './physics';

const PLAYER_ACCENT = '#b8562b';
const PLAYER_ABS = '#edeae3';
const RIVAL_ACCENT = '#596673';
const RIVAL_BODY = '#5d636b';

export class ArenaRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 400;
  private height = 400;
  private dpr = 1;

  // Offscreen static arena dish cache (rebuilt only on resize or arena toggle)
  private cacheCanvas: HTMLCanvasElement;
  private cacheCtx: CanvasRenderingContext2D;
  private cachedArenaId: ArenaId | null = null;
  private cachedW = 0;
  private cachedH = 0;
  private cachedDpr = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;

    this.cacheCanvas = document.createElement('canvas');
    const cacheCtx = this.cacheCanvas.getContext('2d');
    if (!cacheCtx) throw new Error('Offscreen 2D canvas unavailable');
    this.cacheCtx = cacheCtx;

    this.resize();
  }

  resize(): void {
    const size = resizeCanvasToDisplaySize(this.canvas);
    if (!size) return;
    this.width = size.width;
    this.height = size.height;
    this.dpr = size.dpr;
  }

  private ensureArenaCache(arena: ArenaSpec): void {
    if (
      this.cachedArenaId === arena.id &&
      this.cachedW === this.width &&
      this.cachedH === this.height &&
      this.cachedDpr === this.dpr
    ) {
      return;
    }

    this.cachedArenaId = arena.id;
    this.cachedW = this.width;
    this.cachedH = this.height;
    this.cachedDpr = this.dpr;

    this.cacheCanvas.width = Math.round(this.width * this.dpr);
    this.cacheCanvas.height = Math.round(this.height * this.dpr);

    const ctx = this.cacheCtx;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const bowlR = Math.min(w, h) * 0.42;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    if (arena.id === 'plastic') {
      this.drawPlasticStadium(ctx, cx, cy, bowlR, arena);
    } else {
      this.drawKadaiWok(ctx, cx, cy, bowlR);
    }
    ctx.restore();
  }

  render(sim: BeybladeSimulation): void {
    this.ensureArenaCache(sim.arena);

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const bowlR = Math.min(w, h) * 0.42;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Blit cached static stadium / wok dish in a single draw call
    ctx.drawImage(this.cacheCanvas, 0, 0, w, h);

    // Quiet orbital trails
    this.drawTrail(ctx, sim.rival, cx, cy, bowlR, 'rgba(89, 102, 115, 0.2)');
    this.drawTrail(ctx, sim.player, cx, cy, bowlR, 'rgba(184, 86, 43, 0.24)');

    // Draw Beyblades
    this.drawTop(ctx, sim.rival, cx, cy, bowlR, false);
    this.drawTop(ctx, sim.player, cx, cy, bowlR, true);

    // Crisp directional collision sparks (no expanding rings)
    for (const s of sim.sparks) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      const sx = cx + s.x * bowlR;
      const sy = cy + s.y * bowlR;
      const tx = sx - s.vx * 0.02 * bowlR;
      const ty = sy - s.vy * 0.02 * bowlR;

      ctx.save();
      ctx.strokeStyle = s.hot
        ? `rgba(196, 112, 34, ${alpha * 0.9})`
        : `rgba(42, 40, 36, ${alpha * 0.6})`;
      ctx.lineWidth = s.hot ? 1.5 : 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawPlasticStadium(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    bowlR: number,
    arena: ArenaSpec,
  ): void {
    const outerRimR = bowlR * 1.13;

    ctx.save();
    // Warm matte molded outer stadium deck
    ctx.fillStyle = '#f3f1ec';
    ctx.strokeStyle = '#d7d3cb';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRimR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Recessed knockout pocket bays with shaded inner lip depth
    const pocketArc = arena.pocketHalfArc;
    for (const pAngle of arena.pocketAngles) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerRimR * 0.99, pAngle - pocketArc, pAngle + pocketArc);
      ctx.arc(cx, cy, bowlR * 0.9, pAngle + pocketArc, pAngle - pocketArc, true);
      ctx.closePath();

      const pocketGrad = ctx.createRadialGradient(
        cx,
        cy,
        bowlR * 0.89,
        cx,
        cy,
        outerRimR,
      );
      pocketGrad.addColorStop(0, '#cbc6bc');
      pocketGrad.addColorStop(0.28, '#ddd9d0');
      pocketGrad.addColorStop(0.85, '#e6e2da');
      pocketGrad.addColorStop(1, '#c5c0b6');

      ctx.fillStyle = pocketGrad;
      ctx.fill();
      ctx.strokeStyle = '#b4afa5';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Recessed inner drop-lip shadow along pocket threshold
      ctx.strokeStyle = 'rgba(28, 25, 22, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * 0.955, pAngle - pocketArc + 0.01, pAngle + pocketArc - 0.01);
      ctx.stroke();
      ctx.restore();
    }

    // Warm matte ABS sloped dish surface
    const dishGrad = ctx.createRadialGradient(
      cx - bowlR * 0.16,
      cy - bowlR * 0.18,
      bowlR * 0.06,
      cx,
      cy,
      bowlR,
    );
    dishGrad.addColorStop(0, '#efece6');
    dishGrad.addColorStop(0.42, '#faf9f6');
    dishGrad.addColorStop(0.82, '#eeebe4');
    dishGrad.addColorStop(1, '#dfdace');

    ctx.fillStyle = dishGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.fill();

    // Subtle concentric molded tornado ridges
    ctx.strokeStyle = 'rgba(24, 22, 19, 0.055)';
    ctx.lineWidth = 1;
    for (const frac of [0.24, 0.56, 0.78]) {
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Solid plastic rim wall segments (clean open gates at knockout pockets)
    const sorted = [...arena.pocketAngles].sort((a, b) => a - b);
    ctx.strokeStyle = '#736e66';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < sorted.length; i++) {
      const start = sorted[i] + pocketArc;
      const next = i < sorted.length - 1 ? sorted[i + 1] : sorted[0] + Math.PI * 2;
      const end = next - pocketArc;
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * 0.96, start, end);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawKadaiWok(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    bowlR: number,
  ): void {
    const outerR = bowlR * 1.03;

    ctx.save();
    // Twin riveted warm-steel kadai loop handles
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      const hx = cx + dir * (outerR + 2);
      ctx.strokeStyle = '#726e67';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(hx - dir * 4, cy - bowlR * 0.24);
      ctx.quadraticCurveTo(
        hx + dir * bowlR * 0.16,
        cy,
        hx - dir * 4,
        cy + bowlR * 0.24,
      );
      ctx.stroke();

      ctx.strokeStyle = '#d4d0c8';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#4e4a44';
      for (const ry of [-bowlR * 0.19, bowlR * 0.19]) {
        ctx.beginPath();
        ctx.arc(cx + dir * (outerR - 3), cy + ry, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Deep-curved spun stainless steel base
    const steelGrad = ctx.createRadialGradient(
      cx - bowlR * 0.16,
      cy - bowlR * 0.18,
      bowlR * 0.05,
      cx,
      cy,
      outerR,
    );
    steelGrad.addColorStop(0, '#f4f2ee');
    steelGrad.addColorStop(0.32, '#e7e5e0');
    steelGrad.addColorStop(0.66, '#eeece8');
    steelGrad.addColorStop(0.88, '#d4d0c8');
    steelGrad.addColorStop(0.96, '#beb9b0');
    steelGrad.addColorStop(1, '#908b82');

    ctx.fillStyle = steelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Anisotropic spun-steel conic bow-tie highlight
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.clip();

    if (typeof ctx.createConicGradient === 'function') {
      const conic = ctx.createConicGradient(-Math.PI / 4, cx, cy);
      conic.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      conic.addColorStop(0.11, 'rgba(255, 255, 255, 0.05)');
      conic.addColorStop(0.25, 'rgba(42, 39, 35, 0.09)');
      conic.addColorStop(0.39, 'rgba(255, 255, 255, 0.05)');
      conic.addColorStop(0.5, 'rgba(255, 255, 255, 0.36)');
      conic.addColorStop(0.61, 'rgba(255, 255, 255, 0.05)');
      conic.addColorStop(0.75, 'rgba(42, 39, 35, 0.08)');
      conic.addColorStop(0.89, 'rgba(255, 255, 255, 0.05)');
      conic.addColorStop(1, 'rgba(255, 255, 255, 0.42)');
      ctx.fillStyle = conic;
      ctx.fillRect(cx - bowlR, cy - bowlR, bowlR * 2, bowlR * 2);
    }

    // Fine concentric lathe-spun stainless grooves
    ctx.strokeStyle = 'rgba(42, 39, 35, 0.06)';
    ctx.lineWidth = 0.8;
    for (let frac = 0.14; frac <= 0.92; frac += 0.13) {
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Continuous 360-degree rolled stainless rim
    ctx.strokeStyle = '#625e57';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 1.4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawTrail(
    ctx: CanvasRenderingContext2D,
    top: TopBody,
    cx: number,
    cy: number,
    bowlR: number,
    color: string,
  ): void {
    if (top.trail.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < top.trail.length; i++) {
      const pt = top.trail[i];
      const px = cx + pt.x * bowlR;
      const py = cy + pt.y * bowlR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawTop(
    ctx: CanvasRenderingContext2D,
    top: TopBody,
    cx: number,
    cy: number,
    bowlR: number,
    isPlayer: boolean,
  ): void {
    const px = cx + top.x * bowlR;
    const py = cy + top.y * bowlR;
    const r = top.stats.radius * bowlR;
    const accent = isPlayer ? PLAYER_ACCENT : RIVAL_ACCENT;
    const body = isPlayer ? PLAYER_ABS : RIVAL_BODY;

    const wobbleOffset = top.tilt * r * 0.24;
    const wx = Math.cos(top.tiltPhase) * wobbleOffset;
    const wy = Math.sin(top.tiltPhase) * wobbleOffset;

    ctx.save();
    ctx.translate(px, py);

    // Contact shadow
    ctx.fillStyle = 'rgba(24, 22, 19, 0.13)';
    ctx.beginPath();
    ctx.ellipse(
      2.5,
      4.5,
      r * (1.0 + top.tilt * 0.12),
      r * (0.93 - top.tilt * 0.08),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Precession foreshortening
    ctx.translate(wx, wy);
    if (top.tilt > 0.08) {
      ctx.rotate(top.tiltPhase);
      ctx.scale(1, Math.max(0.58, 1 - top.tilt * 0.38));
      ctx.rotate(-top.tiltPhase);
    }

    // Subtle symmetric high-RPM swept-blade blur halo (no loading-spinner arc)
    if (top.rpm > 1800 && !top.fallen) {
      const blurAlpha = Math.min(0.16, ((top.rpm - 1800) / 4000) * 0.16);
      ctx.strokeStyle = isPlayer
        ? `rgba(28, 25, 22, ${blurAlpha})`
        : `rgba(89, 102, 115, ${blurAlpha})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.03, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Underlying metallic weight disk rendered with actual polygon + evenodd cutouts
    const diskScale =
      top.build.disk === 'wide-rim' ? 0.9 : top.build.disk === 'eight-wide' ? 0.76 : 0.6;
    ctx.save();
    ctx.rotate(top.angle * 0.9);
    const diskRule = traceDiskPath(ctx, top.build.disk, 0, 0, r * diskScale, 0, 1);
    ctx.fillStyle = '#cfcbc2';
    ctx.fill(diskRule);
    ctx.strokeStyle = '#6f6b64';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // Attack / Defense Ring silhouette
    ctx.save();
    ctx.rotate(top.angle);
    traceRingPath(ctx, top.build.ring, 0, 0, r, 0, 1);
    ctx.fillStyle = body;
    ctx.fill();
    // Brief rim lighten on collision rather than solid-white body flash
    ctx.strokeStyle = top.hitFlash > 0.18 ? '#ffffff' : '#1b1a18';
    ctx.lineWidth = top.hitFlash > 0.18 ? 1.8 : 1.15;
    ctx.stroke();

    // Radial structural seams
    ctx.strokeStyle = isPlayer ? 'rgba(28, 25, 22, 0.18)' : 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 0.95;
    const ticks = top.build.ring === 'tri-blade' ? 3 : top.build.ring === 'hex-wing' ? 6 : 4;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38);
      ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
      ctx.stroke();
    }
    ctx.restore();

    // Graphite spin-gear collar
    ctx.fillStyle = '#33312e';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Center Bit Chip cap
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#191816';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center lock dot
    ctx.fillStyle = '#faf9f6';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.095, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export class SpinDecayGraph {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 600;
  private height = 92;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const size = resizeCanvasToDisplaySize(this.canvas);
    if (!size) return;
    this.width = size.width;
    this.height = size.height;
    this.dpr = size.dpr;
  }

  render(sim: BeybladeSimulation): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const padL = 4;
    const padR = 44; // room for direct 'You' / 'Rival' end labels
    const padT = 10;
    const padB = 10;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(36, h - padT - padB);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    const maxRpm = 5400;
    const lastT =
      sim.samples.length > 0 ? sim.samples[sim.samples.length - 1].t : sim.elapsed;
    const maxT = Math.max(10, Math.ceil((lastT + 0.4) / 2) * 2);

    const xOf = (t: number) => padL + (t / maxT) * plotW;
    const yOf = (rpm: number) =>
      padT + plotH - (Math.max(0, Math.min(maxRpm, rpm)) / maxRpm) * plotH;

    // One whisper-quiet dotted hairline at the wobble/topple spin threshold
    const threshY = Math.round(yOf(FALL_RPM_THRESHOLD)) + 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, threshY);
    ctx.lineTo(padL + plotW, threshY);
    ctx.stroke();
    ctx.restore();

    if (sim.samples.length < 2) {
      ctx.restore();
      return;
    }

    // Rival curve (quiet dashed neutral slate)
    ctx.save();
    ctx.strokeStyle = RIVAL_ACCENT;
    ctx.lineWidth = 1.35;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    sim.samples.forEach((s, i) => {
      const x = xOf(s.t);
      const y = yOf(s.rivalRpm);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Player curve (solid burnt-sienna accent)
    ctx.save();
    ctx.strokeStyle = PLAYER_ACCENT;
    ctx.lineWidth = 1.85;
    ctx.beginPath();
    sim.samples.forEach((s, i) => {
      const x = xOf(s.t);
      const y = yOf(s.playerRpm);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Direct end labels ('You' and 'Rival') in site sans font, kept vertically clear
    const last = sim.samples[sim.samples.length - 1];
    const lx = xOf(last.t);
    let py = yOf(last.playerRpm);
    let ry = yOf(last.rivalRpm);

    const minGap = 13;
    if (Math.abs(py - ry) < minGap) {
      const mid = (py + ry) * 0.5;
      if (py <= ry) {
        py = Math.max(padT + 4, mid - minGap * 0.5);
        ry = Math.min(padT + plotH - 2, py + minGap);
      } else {
        ry = Math.max(padT + 4, mid - minGap * 0.5);
        py = Math.min(padT + plotH - 2, ry + minGap);
      }
    }

    ctx.font = "400 11.5px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = PLAYER_ACCENT;
    ctx.fillText('You', lx + 6, py);

    ctx.fillStyle = '#6a6a6a';
    ctx.fillText('Rival', lx + 6, ry);

    ctx.restore();
  }
}
