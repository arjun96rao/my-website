import type { RingId } from './parts';
import type { BeybladeSimulation, TopBody } from './physics';

const PLAYER_COLOR = '#b8562b';
const PLAYER_BODY = '#1e2228';
const RIVAL_COLOR = '#4d6f8c';
const RIVAL_BODY = '#475463';

function traceTopRing2D(
  ctx: CanvasRenderingContext2D,
  ring: RingId,
  r: number,
): void {
  ctx.beginPath();
  if (ring === 'tri-blade') {
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const p = ((t * 3) / (Math.PI * 2)) % 1;
      let rad = r * 0.78;
      if (p < 0.62) {
        rad = r * (0.78 + 0.27 * Math.pow(p / 0.62, 0.75));
      } else if (p < 0.75) {
        rad = r * (1.05 - 0.33 * ((p - 0.62) / 0.13));
      } else {
        rad = r * (0.72 + 0.06 * ((p - 0.75) / 0.25));
      }
      const x = Math.cos(t) * rad;
      const y = Math.sin(t) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (ring === 'hex-wing') {
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const hex = Math.cos((t * 6) / 2) ** 2;
      const rad = r * (0.86 + 0.14 * hex);
      const x = Math.cos(t) * rad;
      const y = Math.sin(t) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
  }
}

export class ArenaRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 420;
  private height = 420;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.resize();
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

  render(sim: BeybladeSimulation): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const bowlR = Math.min(w, h) * 0.415;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle studio backdrop
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (sim.arena.id === 'plastic') {
      this.drawPlasticStadium(ctx, cx, cy, bowlR, sim);
    } else {
      this.drawKadaiWok(ctx, cx, cy, bowlR);
    }

    // Draw orbital trails
    this.drawTrail(ctx, sim.rival, cx, cy, bowlR, 'rgba(77, 111, 140, 0.24)');
    this.drawTrail(ctx, sim.player, cx, cy, bowlR, 'rgba(184, 86, 43, 0.30)');

    // Draw impact shock rings
    for (const ring of sim.impactRings) {
      const alpha = Math.max(0, 1 - ring.life / ring.maxLife);
      ctx.save();
      ctx.strokeStyle = `rgba(184, 86, 43, ${alpha * 0.55})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx + ring.x * bowlR, cy + ring.y * bowlR, ring.r * bowlR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Beyblades
    this.drawTop(ctx, sim.rival, cx, cy, bowlR, false, sim.phase === 'idle');
    this.drawTop(ctx, sim.player, cx, cy, bowlR, true, sim.phase === 'idle');

    // Draw metallic collision sparks
    for (const s of sim.sparks) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      const sx = cx + s.x * bowlR;
      const sy = cy + s.y * bowlR;
      const tx = sx - s.vx * 0.022 * bowlR;
      const ty = sy - s.vy * 0.022 * bowlR;

      ctx.save();
      ctx.strokeStyle = s.hot
        ? `rgba(217, 119, 6, ${alpha})`
        : `rgba(38, 42, 48, ${alpha * 0.7})`;
      ctx.lineWidth = s.hot ? 1.8 : 1.2;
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
    sim: BeybladeSimulation,
  ): void {
    const outerRimR = bowlR * 1.13;

    // Outer molded stadium deck shadow
    ctx.save();
    ctx.fillStyle = '#f3f4f7';
    ctx.strokeStyle = '#d3d7df';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRimR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Recessed knockout pocket bays (3 bays spaced 120 deg)
    const pocketArc = sim.arena.pocketHalfArc;
    for (const pAngle of sim.arena.pocketAngles) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerRimR * 0.99, pAngle - pocketArc, pAngle + pocketArc);
      ctx.arc(cx, cy, bowlR * 0.91, pAngle + pocketArc, pAngle - pocketArc, true);
      ctx.closePath();
      ctx.fillStyle = '#dfe3ea';
      ctx.fill();
      ctx.strokeStyle = '#b4bcc8';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Subtle KO pocket indicator etched in pocket bay
      const lx = cx + Math.cos(pAngle) * (bowlR * 1.03);
      const ly = cy + Math.sin(pAngle) * (bowlR * 1.03);
      ctx.fillStyle = '#808896';
      ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('KO', lx, ly);
      ctx.restore();
    }

    // Main sloped polymer dish surface
    const dishGrad = ctx.createRadialGradient(
      cx - bowlR * 0.16,
      cy - bowlR * 0.18,
      bowlR * 0.08,
      cx,
      cy,
      bowlR,
    );
    dishGrad.addColorStop(0, '#eef1f5');
    dishGrad.addColorStop(0.45, '#f9fafc');
    dishGrad.addColorStop(0.84, '#ebeff4');
    dishGrad.addColorStop(1, '#dde2ea');

    ctx.fillStyle = dishGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.fill();

    // Subtle concentric tornado-ridge molding rings
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.065)';
    ctx.lineWidth = 1;
    for (const frac of [0.22, 0.56, 0.78]) {
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center registration cross
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.12)';
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();

    // Solid plastic wall segments (with clean open gates at each knockout pocket!)
    const sorted = [...sim.arena.pocketAngles].sort((a, b) => a - b);
    ctx.strokeStyle = '#6f7784';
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

    // Subtle pocket entry gate dashed threshold lines
    ctx.strokeStyle = 'rgba(184, 86, 43, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 3]);
    for (const pAngle of sim.arena.pocketAngles) {
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * 0.96, pAngle - pocketArc + 0.03, pAngle + pocketArc - 0.03);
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
    // Twin riveted stainless-steel kadai loop handles (left & right)
    ctx.strokeStyle = '#6e7784';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      const hx = cx + dir * (outerR + 2);
      ctx.beginPath();
      ctx.moveTo(hx - dir * 4, cy - bowlR * 0.24);
      ctx.quadraticCurveTo(
        hx + dir * bowlR * 0.16,
        cy,
        hx - dir * 4,
        cy + bowlR * 0.24,
      );
      ctx.stroke();

      // Inner specular metal sheen on handle
      ctx.strokeStyle = '#cfd6df';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.strokeStyle = '#6e7784';
      ctx.lineWidth = 5;

      // Rivet dots
      ctx.fillStyle = '#48505c';
      for (const ry of [-bowlR * 0.19, bowlR * 0.19]) {
        ctx.beginPath();
        ctx.arc(cx + dir * (outerR - 3), cy + ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Deep-curved spun stainless steel bowl surface
    const steelGrad = ctx.createRadialGradient(
      cx - bowlR * 0.2,
      cy - bowlR * 0.22,
      bowlR * 0.06,
      cx,
      cy,
      outerR,
    );
    steelGrad.addColorStop(0, '#f3f6f9');
    steelGrad.addColorStop(0.26, '#e2e7ee');
    steelGrad.addColorStop(0.55, '#edf1f5');
    steelGrad.addColorStop(0.82, '#cfd6df');
    steelGrad.addColorStop(0.95, '#bcc4cf');
    steelGrad.addColorStop(1, '#8e97a3');

    ctx.fillStyle = steelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Anisotropic spun-steel diagonal specular sheen bands
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.clip();

    const sheenGrad = ctx.createLinearGradient(
      cx - bowlR,
      cy - bowlR * 0.7,
      cx + bowlR,
      cy + bowlR * 0.7,
    );
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
    sheenGrad.addColorStop(0.32, 'rgba(255,255,255,0.34)');
    sheenGrad.addColorStop(0.48, 'rgba(255,255,255,0)');
    sheenGrad.addColorStop(0.66, 'rgba(40,50,62,0.06)');
    sheenGrad.addColorStop(0.8, 'rgba(255,255,255,0.22)');
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(cx - bowlR, cy - bowlR, bowlR * 2, bowlR * 2);

    // Fine concentric lathe-spun stainless grooves
    ctx.strokeStyle = 'rgba(40, 48, 58, 0.065)';
    ctx.lineWidth = 0.85;
    for (let frac = 0.14; frac <= 0.92; frac += 0.13) {
      ctx.beginPath();
      ctx.arc(cx, cy, bowlR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Continuous 360-degree rolled stainless steel rim (zero pockets!)
    ctx.strokeStyle = '#5e6774';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, bowlR * 0.96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 1.5, 0, Math.PI * 2);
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
    ctx.lineWidth = 1.35;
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
    isIdle: boolean,
  ): void {
    const px = cx + top.x * bowlR;
    const py = cy + top.y * bowlR;
    const r = top.stats.radius * bowlR;
    const accent = isPlayer ? PLAYER_COLOR : RIVAL_COLOR;
    const body = isPlayer ? PLAYER_BODY : RIVAL_BODY;

    // Wobble precession visual offset
    const wobbleOffset = top.tilt * r * 0.24;
    const wx = Math.cos(top.tiltPhase) * wobbleOffset;
    const wy = Math.sin(top.tiltPhase) * wobbleOffset;

    ctx.save();
    ctx.translate(px, py);

    // Contact cast shadow
    ctx.fillStyle = 'rgba(17, 17, 17, 0.14)';
    ctx.beginPath();
    ctx.ellipse(3, 5, r * (1.02 + top.tilt * 0.12), r * (0.94 - top.tilt * 0.08), 0, 0, Math.PI * 2);
    ctx.fill();

    // Precession tilt foreshortening when wobbling or toppled
    ctx.translate(wx, wy);
    if (top.tilt > 0.08) {
      ctx.rotate(top.tiltPhase);
      ctx.scale(1, Math.max(0.58, 1 - top.tilt * 0.38));
      ctx.rotate(-top.tiltPhase);
    }

    // Subtle high-RPM motion blur halo
    if (top.rpm > 1400 && !top.fallen) {
      const blurAlpha = Math.min(0.28, (top.rpm - 1400) / 14000);
      ctx.strokeStyle = isPlayer
        ? `rgba(184, 86, 43, ${blurAlpha})`
        : `rgba(77, 111, 140, ${blurAlpha})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, top.angle, top.angle + Math.PI * 1.35);
      ctx.stroke();
    }

    // Underlying metallic weight disk glint (visible around edges & notches)
    const diskScale =
      top.build.disk === 'wide-rim' ? 0.92 : top.build.disk === 'eight-wide' ? 0.78 : 0.62;
    ctx.save();
    ctx.rotate(top.angle * 0.9);
    ctx.fillStyle = '#c4cbd4';
    ctx.strokeStyle = '#6f7784';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * diskScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Attack / Defense Ring silhouette
    ctx.save();
    ctx.rotate(top.angle);
    traceTopRing2D(ctx, top.build.ring, r);
    ctx.fillStyle = top.hitFlash > 0.25 ? '#ffffff' : body;
    ctx.fill();
    ctx.strokeStyle = top.hitFlash > 0.25 ? accent : '#111111';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Subtle radial architectural bevel ticks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    const ticks = top.build.ring === 'tri-blade' ? 3 : top.build.ring === 'hex-wing' ? 6 : 4;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
      ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
      ctx.stroke();
    }
    ctx.restore();

    // Center Bit Chip cap
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center lock dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Quiet idle labels before first launch
    if (isIdle) {
      ctx.save();
      ctx.font = '500 10.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isPlayer ? PLAYER_COLOR : RIVAL_COLOR;
      ctx.fillText(isPlayer ? 'Yours' : 'Rival', px, py - r - 8);
      ctx.restore();
    }
  }
}

export class SpinDecayGraph {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 600;
  private height = 112;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.resize();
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

  render(sim: BeybladeSimulation): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const padL = 34;
    const padR = 14;
    const padT = 14;
    const padB = 22;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(40, h - padT - padB);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Determine x & y bounds cleanly
    const maxRpm = 5600;
    let maxT = Math.max(10, sim.elapsed + 0.5);
    if (sim.previousRun && sim.previousRun.samples.length > 1) {
      const prevT = sim.previousRun.samples[sim.previousRun.samples.length - 1].t;
      maxT = Math.max(maxT, prevT);
    }
    maxT = Math.ceil(maxT / 2) * 2;

    const xOf = (t: number) => padL + (t / maxT) * plotW;
    const yOf = (rpm: number) => padT + plotH - (Math.max(0, Math.min(maxRpm, rpm)) / maxRpm) * plotH;

    // Hairline horizontal grid & quiet y-axis labels
    ctx.font = '400 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';

    for (const tickRpm of [0, 2500, 5000]) {
      const y = yOf(tickRpm);
      ctx.strokeStyle = tickRpm === 0 ? '#d8dce2' : '#eef0f3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = '#8b929d';
      ctx.fillText(tickRpm === 0 ? '0' : `${tickRpm / 1000}k`, padL - 6, y);
    }

    // Quiet x-axis time labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xStep = maxT <= 12 ? 2 : 4;
    for (let t = 0; t <= maxT; t += xStep) {
      const x = xOf(t);
      ctx.fillStyle = '#8b929d';
      ctx.fillText(`${t}s`, x, padT + plotH + 6);
    }

    // Subtle ghost curve of previous run (player only) for instant visual A/B comparison
    if (sim.previousRun && sim.previousRun.samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(184, 86, 43, 0.22)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      sim.previousRun.samples.forEach((s, i) => {
        const x = xOf(s.t);
        const y = yOf(s.playerRpm);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }

    if (sim.samples.length < 2) {
      // Quiet empty hint before first pull
      ctx.fillStyle = '#9aa1ab';
      ctx.font = '400 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Pull the ripcord to plot live spin decay (RPM)', padL + plotW * 0.5, padT + plotH * 0.48);
      ctx.restore();
      return;
    }

    // Subtle vertical collision tick marks on baseline
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)';
    ctx.lineWidth = 1;
    for (const ct of sim.collisions) {
      const x = xOf(ct);
      ctx.beginPath();
      ctx.moveTo(x, padT + plotH - 5);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
    }

    // Rival RPM curve (muted slate dashed)
    ctx.save();
    ctx.strokeStyle = RIVAL_COLOR;
    ctx.lineWidth = 1.45;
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

    // Player RPM curve (crisp solid burnt-sienna)
    ctx.save();
    ctx.strokeStyle = PLAYER_COLOR;
    ctx.lineWidth = 2;
    ctx.beginPath();
    sim.samples.forEach((s, i) => {
      const x = xOf(s.t);
      const y = yOf(s.playerRpm);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Live endpoint dots
    const last = sim.samples[sim.samples.length - 1];
    const lx = xOf(last.t);

    // Rival dot
    ctx.fillStyle = RIVAL_COLOR;
    ctx.beginPath();
    ctx.arc(lx, yOf(last.rivalRpm), 3, 0, Math.PI * 2);
    ctx.fill();

    // Player dot
    ctx.fillStyle = PLAYER_COLOR;
    ctx.beginPath();
    ctx.arc(lx, yOf(last.playerRpm), 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Ring-Out KO marker on the knocked-out curve
    if (sim.outcome && sim.outcome.reason === 'ring-out' && sim.samples.length >= 2) {
      const prev = sim.samples[sim.samples.length - 2];
      const koRpm = sim.outcome.winner === 'player' ? prev.rivalRpm : prev.playerRpm;
      const ky = yOf(koRpm);
      ctx.save();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(lx - 3.5, ky - 3.5);
      ctx.lineTo(lx + 3.5, ky + 3.5);
      ctx.moveTo(lx + 3.5, ky - 3.5);
      ctx.lineTo(lx - 3.5, ky + 3.5);
      ctx.stroke();

      ctx.fillStyle = '#111111';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = lx > w - 48 ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('KO', lx > w - 48 ? lx - 7 : lx + 7, ky);
      ctx.restore();
    }

    ctx.restore();
  }
}
