export interface RipcordLaunchMetrics {
  quality: number; // 0.2 .. 1.0
  speedScore: number; // 0 .. 1
  smoothnessScore: number; // 0 .. 1
  slipCount: number;
  label: string;
}

export interface RipcordCallbacks {
  onLaunch: (metrics: RipcordLaunchMetrics) => void;
  onPullStateChange?: (pulling: boolean) => void;
}

interface PullSample {
  t: number;
  p: number;
}

export class RipcordLauncher {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: RipcordCallbacks;

  private width = 600;
  private height = 64;
  private dpr = 1;

  private progress = 0; // 0 = loaded, 1 = pulled clear
  private dragging = false;
  private pointerId: number | null = null;
  private dragStartX = 0;
  private dragStartProgress = 0;

  private pinionAngle = 0;
  private slipFlash = 0;
  private jitterOffset = 0;
  private slipCount = 0;
  private lastSampleTime = 0;
  private lastVelocity = 0;
  private lastSlipTime = -1000;
  private samples: PullSample[] = [];

  private state: 'ready' | 'pulling' | 'launched' | 'reloading' | 'auto-pulling' = 'ready';
  private reloadTimer = 0;
  private autoPullProgress = 0;
  private disabled = false;

  constructor(canvas: HTMLCanvasElement, callbacks: RipcordCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;

    this.resize();
    this.bindEvents();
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

  setDisabled(disabled: boolean): void {
    this.disabled = disabled;
    if (!disabled && this.state === 'launched') {
      this.state = 'reloading';
      this.reloadTimer = 0;
    }
  }

  resetReady(): void {
    this.dragging = false;
    this.pointerId = null;
    this.progress = 0;
    this.slipCount = 0;
    this.slipFlash = 0;
    this.jitterOffset = 0;
    this.samples = [];
    this.state = 'ready';
    this.disabled = false;
  }

  /** Keyboard-accessible smooth launch alternative */
  triggerSmoothLaunch(qualityTarget = 0.91): void {
    if (this.disabled || this.state === 'auto-pulling') return;
    this.state = 'auto-pulling';
    this.autoPullProgress = 0;
    this.slipCount = 0;
    this.samples = [];
    this.progress = 0;
    this.callbacks.onPullStateChange?.(true);

    // Store desired quality in reloadTimer temporarily? Better: compute cleanly on finish
    this.reloadTimer = qualityTarget;
  }

  private getTrackMetrics(): {
    housingX: number;
    housingW: number;
    handleHomeX: number;
    pullTravel: number;
  } {
    const housingX = 8;
    const housingW = Math.min(82, Math.max(66, this.width * 0.16));
    const handleR = 16;
    const handleHomeX = housingX + housingW + Math.min(115, this.width * 0.24);
    const maxHandleX = this.width - handleR - 14;
    const pullTravel = Math.max(90, maxHandleX - handleHomeX);
    return { housingX, housingW, handleHomeX, pullTravel };
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.disabled) return;
      if (this.state !== 'ready' && this.state !== 'reloading') return;

      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { housingX, housingW } = this.getTrackMetrics();

      // Allow grabbing anywhere on the ripcord strip or finger ring to the right of the housing
      if (x < housingX + housingW - 10) return;

      this.dragging = true;
      this.pointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.state = 'pulling';
      this.dragStartX = x;
      this.dragStartProgress = this.progress;
      this.slipCount = 0;
      this.lastVelocity = 0;
      const now = performance.now();
      this.lastSampleTime = now;
      this.samples = [{ t: now, p: this.progress }];
      this.callbacks.onPullStateChange?.(true);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.pointerId) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { pullTravel } = this.getTrackMetrics();
      const now = performance.now();
      const dt = Math.max(0.004, (now - this.lastSampleTime) / 1000);

      const rawProgress = this.dragStartProgress + (x - this.dragStartX) / pullTravel;
      const nextProgress = Math.max(0, Math.min(1, rawProgress));
      const dp = nextProgress - this.progress;
      const vel = dp / dt; // progress units per second

      // Detect tooth slips: reversing mid-pull, sharp jerky acceleration drops, or stalling after speed
      if (this.progress > 0.08 && this.progress < 0.92 && now - this.lastSlipTime > 110) {
        const reversed = dp < -0.014;
        const stalledAfterFast = this.lastVelocity > 1.8 && vel < 0.25 && dt > 0.025;
        const violentJerk =
          this.lastVelocity > 0.6 && vel > 0.6 && Math.abs(vel - this.lastVelocity) > 8.5;

        if (reversed || stalledAfterFast || violentJerk) {
          this.slipCount += 1;
          this.slipFlash = 1;
          this.jitterOffset = (reversed ? -1 : 1) * 3.5;
          this.lastSlipTime = now;
        }
      }

      // Spin pinion gear in proportion to forward tooth travel (reduced slightly during slip)
      const meshFactor = this.slipFlash > 0.4 ? 0.35 : 1;
      this.pinionAngle += Math.max(0, dp) * Math.PI * 11 * meshFactor;

      this.progress = nextProgress;
      this.lastVelocity = vel;
      this.lastSampleTime = now;
      this.samples.push({ t: now, p: this.progress });

      if (this.progress >= 0.95) {
        this.finishPull(true);
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (!this.dragging || e.pointerId !== this.pointerId) return;
      this.finishPull(false);
    };

    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  private finishPull(reachedEnd: boolean): void {
    this.dragging = false;
    if (this.pointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.pointerId);
      } catch {
        // Ignore if already released
      }
      this.pointerId = null;
    }
    this.callbacks.onPullStateChange?.(false);

    if (!reachedEnd && this.progress < 0.5) {
      // Short tentative tug: retract cleanly back to ready
      this.state = 'reloading';
      this.reloadTimer = 0;
      return;
    }

    const metrics = this.evaluatePull();
    this.progress = 1.05;
    this.state = 'launched';
    this.reloadTimer = 0;
    this.callbacks.onLaunch(metrics);
  }

  private evaluatePull(): RipcordLaunchMetrics {
    if (this.samples.length < 2) {
      return {
        quality: 0.45,
        speedScore: 0.5,
        smoothnessScore: 0.8,
        slipCount: this.slipCount,
        label: 'Short pull',
      };
    }

    // Find start of real forward motion
    let startIdx = 0;
    while (startIdx < this.samples.length - 1 && this.samples[startIdx].p < 0.04) {
      startIdx++;
    }
    const active = this.samples.slice(Math.max(0, startIdx - 1));
    const totalP = Math.max(0.1, active[active.length - 1].p - active[0].p);
    const totalTime = Math.max(0.06, (active[active.length - 1].t - active[0].t) / 1000);
    const avgSpeed = totalP / totalTime; // progress / sec

    // Sweet spot for a brisk human ripcord pull: ~2.6 to 5.5 progress/sec (~0.18s - 0.38s full throw)
    const speedScore = Math.max(0.22, Math.min(1, avgSpeed / 3.4));

    // Measure smoothness via local speed variance + pause/reversal penalties
    const segSpeeds: number[] = [];
    let pauseCount = 0;
    for (let i = 1; i < active.length; i++) {
      const dt = (active[i].t - active[i - 1].t) / 1000;
      if (dt < 0.005) continue;
      const v = (active[i].p - active[i - 1].p) / dt;
      if (dt > 0.065 && v < 0.4) {
        pauseCount++;
      }
      segSpeeds.push(Math.max(0, v));
    }

    let smoothnessScore = 1;
    if (segSpeeds.length >= 3) {
      const mean = segSpeeds.reduce((a, b) => a + b, 0) / segSpeeds.length;
      if (mean > 0.1) {
        const variance =
          segSpeeds.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / segSpeeds.length;
        const cv = Math.sqrt(variance) / mean;
        smoothnessScore = Math.max(0.35, Math.min(1, 1.18 - cv * 0.42));
      }
    }

    const totalSlips = this.slipCount + (pauseCount > 0 ? 1 : 0);
    const slipPenalty = Math.max(0.42, 1 - totalSlips * 0.14);
    const finalSmooth = smoothnessScore * slipPenalty;

    const pullCompletion = Math.min(1, totalP / 0.88);
    const quality = Math.max(
      0.22,
      Math.min(1, (0.58 * speedScore + 0.42 * finalSmooth) * (0.72 + 0.28 * pullCompletion)),
    );

    let label = 'Clean pull';
    if (totalSlips >= 2) {
      label = `${totalSlips} teeth slipped`;
    } else if (totalSlips === 1) {
      label = '1 tooth slipped';
    } else if (speedScore < 0.55) {
      label = 'Slow steady pull';
    } else if (quality >= 0.86) {
      label = 'Clean fast pull';
    }

    return {
      quality,
      speedScore,
      smoothnessScore: finalSmooth,
      slipCount: totalSlips,
      label,
    };
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    if (this.slipFlash > 0) {
      this.slipFlash = Math.max(0, this.slipFlash - safeDt * 4.5);
    }
    this.jitterOffset *= Math.pow(0.0005, safeDt);
    if (Math.abs(this.jitterOffset) < 0.05) this.jitterOffset = 0;

    if (this.state === 'auto-pulling') {
      this.autoPullProgress += safeDt / 0.28;
      const eased = 1 - Math.pow(1 - Math.min(1, this.autoPullProgress), 2.2);
      const dp = eased - this.progress;
      this.progress = eased;
      this.pinionAngle += Math.max(0, dp) * Math.PI * 11;

      if (this.autoPullProgress >= 1) {
        const targetQ = this.reloadTimer || 0.9;
        this.progress = 1.05;
        this.state = 'launched';
        this.reloadTimer = 0;
        this.callbacks.onPullStateChange?.(false);
        this.callbacks.onLaunch({
          quality: targetQ,
          speedScore: targetQ,
          smoothnessScore: 0.96,
          slipCount: 0,
          label: 'Clean pull',
        });
      }
    } else if (this.state === 'launched') {
      this.pinionAngle += safeDt * Math.max(0, 14 - this.reloadTimer * 18);
      this.reloadTimer += safeDt;
      if (this.reloadTimer > 0.72 && !this.disabled) {
        this.state = 'reloading';
        this.reloadTimer = 0;
      }
    } else if (this.state === 'reloading') {
      this.progress += (0 - this.progress) * Math.min(1, safeDt * 12);
      if (Math.abs(this.progress) < 0.008) {
        this.progress = 0;
        this.state = 'ready';
      }
    }
  }

  render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const midY = h * 0.5;
    const { housingX, housingW, handleHomeX, pullTravel } = this.getTrackMetrics();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle track guide rail
    const railStart = housingX + housingW;
    const railEnd = w - 16;
    ctx.strokeStyle = '#e6e8ec';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(railStart, midY);
    ctx.lineTo(railEnd, midY);
    ctx.stroke();

    // Subtle distance ticks along track
    const tickCount = 12;
    for (let i = 1; i <= tickCount; i++) {
      const tx = railStart + ((railEnd - railStart) * i) / (tickCount + 1);
      ctx.beginPath();
      ctx.moveTo(tx, midY + 12);
      ctx.lineTo(tx, midY + (i % 3 === 0 ? 18 : 15));
      ctx.stroke();
    }

    // Pull prompt arrow when ready
    if (this.state === 'ready' && this.progress < 0.03) {
      const promptX = handleHomeX + 34;
      if (promptX + 75 < railEnd) {
        ctx.save();
        ctx.fillStyle = '#8a919b';
        ctx.font = '400 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('Drag to pull →', promptX, midY);
        ctx.restore();
      }
    }

    // Draw Zipper-Toothed Ripcord Strip (slides right through launcher housing)
    const clampedP = Math.min(1.05, Math.max(0, this.progress));
    const handleX = handleHomeX + clampedP * pullTravel;
    const cordLength = handleHomeX - housingX + 18;
    const cordStartX = handleX - cordLength;
    const cordY = midY + this.jitterOffset * 0.45;
    const cordH = 9;

    ctx.save();
    // Clip cord so it only appears emerging cleanly from left/right of housing
    const visibleStartX = Math.max(housingX - 6, cordStartX);
    const visibleEndX = handleX - 13;

    if (visibleEndX > visibleStartX) {
      // Main molded polymer cord spine
      ctx.fillStyle = this.slipFlash > 0.2 ? '#b8562b' : '#2c313a';
      ctx.fillRect(visibleStartX, cordY - cordH / 2 + 2, visibleEndX - visibleStartX, cordH - 3);

      // Authentic angled zipper teeth along top edge of cord
      const toothPitch = 7;
      const firstToothIdx = Math.ceil((visibleStartX - cordStartX) / toothPitch);
      const lastToothIdx = Math.floor((visibleEndX - cordStartX - 4) / toothPitch);

      ctx.fillStyle = this.slipFlash > 0.2 ? '#b8562b' : '#1b1f25';
      for (let i = firstToothIdx; i <= lastToothIdx; i++) {
        const tx = cordStartX + i * toothPitch;
        if (tx < visibleStartX || tx > visibleEndX - 3) continue;
        ctx.beginPath();
        ctx.moveTo(tx, cordY - cordH / 2 + 2);
        ctx.lineTo(tx + 2.5, cordY - cordH / 2 - 2.5);
        ctx.lineTo(tx + 5, cordY - cordH / 2 - 2.5);
        ctx.lineTo(tx + 5.6, cordY - cordH / 2 + 2);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle polymer rib highlight
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(visibleStartX, cordY + 1, visibleEndX - visibleStartX, 1.5);
    }

    // Finger-Ring Pull Handle (tactile D-ring / circular ring handle)
    if (handleX < w + 24) {
      const ringR = 14.5;
      ctx.save();
      ctx.translate(handleX, cordY);

      // Handle neck
      ctx.fillStyle = this.dragging ? '#111111' : '#2b3038';
      ctx.fillRect(-ringR - 4, -4, 7, 8);

      // Outer molded ring
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = this.dragging ? '#b8562b' : '#1a1d22';
      ctx.lineWidth = this.dragging ? 3.2 : 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner finger cutout ring
      ctx.strokeStyle = '#d4d8df';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, ringR - 5.5, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle grip knurl dots on pull edge
      ctx.fillStyle = this.dragging ? '#b8562b' : '#6a6a6a';
      ctx.beginPath();
      ctx.arc(ringR - 2.8, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();

    // Draw Stationary Launcher Housing on Left (drawn OVER cord so cord threads through slot!)
    ctx.save();
    const housingY = midY - 21;
    const housingH = 42;

    // Housing body with chamfered corners
    ctx.fillStyle = '#f4f6f8';
    ctx.strokeStyle = this.slipFlash > 0.25 ? '#b8562b' : '#252930';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(housingX, housingY, housingW, housingH, 5);
    ctx.fill();
    ctx.stroke();

    // Cord entry/exit slot lines
    ctx.fillStyle = '#1b1f25';
    ctx.fillRect(housingX + housingW - 3, midY - 6, 4, 12);

    // Pinion gear window (shows real meshing gear teeth spinning as you pull!)
    const gearX = housingX + housingW * 0.46;
    const gearY = midY;
    const gearR = 13.5;

    ctx.fillStyle = this.slipFlash > 0.25 ? 'rgba(184, 86, 43, 0.14)' : '#e6e9ef';
    ctx.beginPath();
    ctx.arc(gearX, gearY, gearR + 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Draw 10-tooth pinion gear
    ctx.save();
    ctx.translate(gearX, gearY);
    ctx.rotate(this.pinionAngle);
    const teeth = 10;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? gearR : gearR - 3.4;
      const gx = Math.cos(a) * r;
      const gy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.closePath();
    ctx.fillStyle = this.slipFlash > 0.25 ? '#b8562b' : '#3a404a';
    ctx.fill();

    // Center gear hub
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Index tick on hub so rotation speed is immediately readable
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(gearR - 4.5, 0);
    ctx.stroke();
    ctx.restore();

    // Crisp slip tick badge at top of housing if a tooth slipped
    if (this.slipFlash > 0.05) {
      ctx.save();
      ctx.fillStyle = `rgba(184, 86, 43, ${this.slipFlash})`;
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SLIP', gearX, housingY - 3);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }
}
