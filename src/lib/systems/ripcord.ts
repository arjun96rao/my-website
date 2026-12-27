import { resizeCanvasToDisplaySize } from './geometry';

export interface RipcordLaunchMetrics {
  quality: number; // 0.18 .. 1.0
  slipCount: number;
  label: string;
}

export interface RipcordCallbacks {
  onLaunch: (metrics: RipcordLaunchMetrics) => void;
  onActivity?: () => void;
}

export interface PullSample {
  t: number;
  p: number;
}

const TOOTH_PITCH = 7;
const GEAR_TEETH = 10;
const PITCH_R = (GEAR_TEETH * TOOTH_PITCH) / (Math.PI * 2); // ~11.14px, matches rack pitch exactly
const BIN_COUNT = 16;
const BIN_START = 0.06;
const BIN_END = 0.94;
const BIN_STEP = (BIN_END - BIN_START) / BIN_COUNT;

/**
 * Evaluates a ripcord pull using fixed spatial tooth-crossing bins with linear timestamp
 * interpolation so 60Hz, 120Hz, and 240Hz displays measure identical velocity variance.
 */
export function evaluatePullSamples(
  samples: ReadonlyArray<PullSample>,
  liveStallSlips = 0,
): RipcordLaunchMetrics {
  if (samples.length < 2) {
    return { quality: 0.22, slipCount: Math.max(1, liveStallSlips), label: 'Short pull' };
  }

  // Count distinct forward samples (blocks 2-event teleports) and detect mid-pull reversals
  // using cumulative pullback from peak so detection is identical at 60Hz, 120Hz, and 240Hz.
  let progressiveSamples = 0;
  let maxP = samples[0].p;
  let reversalSlips = 0;
  let inReversal = false;
  let lastReversalTime = -1000;

  const binTimes: Array<number | null> = new Array(BIN_COUNT + 1).fill(null);
  const reversalBins = new Set<number>();
  let nextBin = 0;

  // Fast-forward nextBin past starting progress
  while (nextBin <= BIN_COUNT && BIN_START + nextBin * BIN_STEP <= samples[0].p) {
    binTimes[nextBin] = samples[0].t;
    nextBin++;
  }

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const dp = curr.p - prev.p;

    if (curr.p > maxP + 0.002) {
      progressiveSamples++;
      maxP = curr.p;
      inReversal = false;
    } else if (
      !inReversal &&
      maxP > 0.08 &&
      maxP < 0.92 &&
      maxP - curr.p > 0.024 &&
      curr.t - lastReversalTime > 120
    ) {
      reversalSlips++;
      reversalBins.add(nextBin);
      reversalBins.add(nextBin + 1);
      inReversal = true;
      lastReversalTime = curr.t;
    }

    if (dp > 0) {
      while (nextBin <= BIN_COUNT) {
        const targetP = BIN_START + nextBin * BIN_STEP;
        if (curr.p < targetP) break;
        const frac = (targetP - prev.p) / dp;
        binTimes[nextBin] = prev.t + Math.max(0, Math.min(1, frac)) * (curr.t - prev.t);
        nextBin++;
      }
    }
  }

  // Compute bin-to-bin speeds purely from spatial tooth crossings (refresh-rate invariant!)
  const binSpeeds: number[] = [];
  let firstBinIdx = -1;
  let lastBinIdx = -1;
  let stutterSlips = 0;
  let lastStutterBin = -10;

  for (let b = 0; b <= BIN_COUNT; b++) {
    if (binTimes[b] === null) continue;
    if (firstBinIdx === -1) firstBinIdx = b;
    lastBinIdx = b;

    if (b > 0 && binTimes[b - 1] !== null) {
      const binDt = Math.max(0.002, (binTimes[b]! - binTimes[b - 1]!) / 1000);
      const speed = BIN_STEP / binDt;

      // Detect mid-pull stalls or abrupt decelerations across tooth bins (skip bins already counted as reversals)
      if (!reversalBins.has(b) && b - lastStutterBin >= 2) {
        const prevSpeed = binSpeeds.length > 0 ? binSpeeds[binSpeeds.length - 1] : 0;
        const stalled = binDt > 0.115 && prevSpeed > 0.65;
        const sharpDrop = prevSpeed > 1.3 && speed < prevSpeed * 0.36 && binDt > 0.025;
        if (stalled || sharpDrop) {
          stutterSlips++;
          lastStutterBin = b;
        }
      }
      binSpeeds.push(speed);
    }
  }

  const totalSlips = Math.max(liveStallSlips, reversalSlips + stutterSlips);

  // Average pull speed across crossed tooth span
  let avgSpeed = 0.6;
  if (firstBinIdx >= 0 && lastBinIdx > firstBinIdx) {
    const spanP = (lastBinIdx - firstBinIdx) * BIN_STEP;
    const spanT = Math.max(0.05, (binTimes[lastBinIdx]! - binTimes[firstBinIdx]!) / 1000);
    avgSpeed = spanP / spanT;
  } else {
    const spanP = Math.max(0.1, maxP - samples[0].p);
    const spanT = Math.max(0.06, (samples[samples.length - 1].t - samples[0].t) / 1000);
    avgSpeed = spanP / spanT;
  }

  // Brisk smooth human pull: ~2.4 to 4.5 progress/sec
  const speedScore = Math.max(0.24, Math.min(1, avgSpeed / 3.2));

  // Velocity variance (coefficient of variation) across spatial bins
  let cvSmoothness = 1;
  if (binSpeeds.length >= 3) {
    const mean = binSpeeds.reduce((a, b) => a + b, 0) / binSpeeds.length;
    if (mean > 0.1) {
      const variance =
        binSpeeds.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / binSpeeds.length;
      const cv = Math.sqrt(variance) / mean;
      cvSmoothness = Math.max(0.26, Math.min(1, 1.15 - cv * 0.72));
    }
  }

  // Block 2-event teleports by requiring >= 4 progressive samples
  const teleportPenalty = progressiveSamples < 4 ? 0.38 : 1;
  const effectiveSlips = progressiveSamples < 4 ? Math.max(1, totalSlips) : totalSlips;
  const slipPenalty = Math.max(0.3, Math.pow(0.74, effectiveSlips));
  const smoothness = cvSmoothness * slipPenalty * teleportPenalty;

  const completion = Math.min(1, Math.max(0.1, maxP - samples[0].p) / 0.86);

  // Multiplicative quality so tooth slips and stutters visibly slash launch RPM
  const quality = Math.max(0.18, Math.min(1, speedScore * smoothness * completion));

  let label = 'Clean pull';
  if (effectiveSlips >= 2) {
    label = `${effectiveSlips} teeth slipped`;
  } else if (effectiveSlips === 1) {
    label = 'One tooth slipped';
  } else if (speedScore < 0.55) {
    label = 'Slow steady pull';
  } else if (quality >= 0.84) {
    label = 'Clean fast pull';
  }

  return {
    quality,
    slipCount: effectiveSlips,
    label,
  };
}

export class RipcordLauncher {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: RipcordCallbacks;

  private width = 600;
  private height = 62;
  private dpr = 1;

  private progress = 0; // 0 = loaded, 1 = pulled clear
  private dragging = false;
  private pointerId: number | null = null;
  private dragStartX = 0;
  private dragStartProgress = 0;

  private pinionAngle = 0;
  private kickbackAngle = 0;
  private slipNotches: number[] = [];
  private liveStallSlips = 0;
  private highestBin = -1;
  private lastForwardCrossTime = 0;
  private lastBinSpeed = 0;
  private lastSlipTime = -1000;
  private lastMoveTime = 0;
  private samples: PullSample[] = [];

  private state: 'ready' | 'pulling' | 'launched' | 'reloading' | 'auto-pulling' = 'ready';
  private reloadTimer = 0;
  private autoPullProgress = 0;
  private autoPullTargetQuality = 0.9;
  private reducedMotion = false;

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
    const size = resizeCanvasToDisplaySize(this.canvas);
    if (!size) return;
    this.width = size.width;
    this.height = size.height;
    this.dpr = size.dpr;
  }

  isAnimating(): boolean {
    return (
      this.state !== 'ready' ||
      Math.abs(this.kickbackAngle) > 0.005 ||
      this.dragging
    );
  }

  resetReady(): void {
    this.dragging = false;
    this.pointerId = null;
    this.progress = 0;
    this.kickbackAngle = 0;
    this.slipNotches = [];
    this.liveStallSlips = 0;
    this.samples = [];
    this.state = 'ready';
  }

  /** Keyboard-accessible smooth launch alternative (Enter / Space on the ripcord itself). */
  triggerSmoothLaunch(qualityTarget = 0.91, reducedMotion = false): void {
    this.reducedMotion = reducedMotion;
    if (this.state === 'auto-pulling') return;
    this.slipNotches = [];
    this.liveStallSlips = 0;
    this.samples = [];
    this.kickbackAngle = 0;

    if (reducedMotion) {
      this.progress = 0;
      this.state = 'ready';
      this.callbacks.onLaunch({
        quality: qualityTarget,
        slipCount: 0,
        label: 'Clean pull',
      });
      this.callbacks.onActivity?.();
      return;
    }

    this.state = 'auto-pulling';
    this.autoPullProgress = 0;
    this.autoPullTargetQuality = qualityTarget;
    this.progress = 0;
    this.callbacks.onActivity?.();
  }

  private getTrackMetrics(): {
    housingX: number;
    housingW: number;
    handleHomeX: number;
    pullTravel: number;
  } {
    const narrow = this.width < 460;
    const housingX = narrow ? 6 : 8;
    const housingW = narrow ? 52 : Math.min(72, Math.max(58, this.width * 0.13));
    const handleR = 15;
    const handleHomeX = narrow
      ? housingX + housingW + 24
      : housingX + housingW + Math.min(82, this.width * 0.15);
    const maxHandleX = this.width - handleR - (narrow ? 10 : 14);
    const pullTravel = Math.max(120, maxHandleX - handleHomeX);
    return { housingX, housingW, handleHomeX, pullTravel };
  }

  private recordSlip(now: number, dir: number): void {
    this.liveStallSlips += 1;
    this.lastSlipTime = now;
    this.slipNotches.push(this.progress);
    if (!this.reducedMotion) {
      // Crisp half-tooth kickback on the meshing pinion
      this.kickbackAngle = dir * (Math.PI / GEAR_TEETH);
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (this.state !== 'ready' && this.state !== 'reloading') return;

      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { housingX, housingW } = this.getTrackMetrics();

      if (x < housingX + housingW - 10) return;

      e.preventDefault();
      this.dragging = true;
      this.pointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.state = 'pulling';
      this.dragStartX = x;
      this.dragStartProgress = this.progress;
      this.liveStallSlips = 0;
      this.slipNotches = [];
      this.highestBin = Math.floor((this.progress - BIN_START) / BIN_STEP);
      this.lastBinSpeed = 0;
      const now = performance.now();
      this.lastForwardCrossTime = now;
      this.lastMoveTime = now;
      this.lastSlipTime = -1000;
      this.samples = [{ t: now, p: this.progress }];
      this.callbacks.onActivity?.();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.pointerId) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { pullTravel } = this.getTrackMetrics();
      const now = performance.now();

      const rawProgress = this.dragStartProgress + (x - this.dragStartX) / pullTravel;
      const nextProgress = Math.max(0, Math.min(1, rawProgress));
      const dp = nextProgress - this.progress;

      // Live reversal slip feedback
      if (
        this.progress > 0.08 &&
        this.progress < 0.92 &&
        dp < -0.012 &&
        now - this.lastSlipTime > 110
      ) {
        this.recordSlip(now, 1);
      }

      // Live spatial tooth-bin crossings
      if (dp > 0) {
        const targetBin = Math.min(
          BIN_COUNT,
          Math.floor((nextProgress - BIN_START) / BIN_STEP),
        );
        if (targetBin > this.highestBin) {
          const binsCrossed = targetBin - Math.max(0, this.highestBin);
          const dtSec = Math.max(0.002, (now - this.lastForwardCrossTime) / 1000);
          const binSpeed = (binsCrossed * BIN_STEP) / dtSec;

          if (
            this.highestBin >= 1 &&
            this.lastBinSpeed > 1.3 &&
            binSpeed < this.lastBinSpeed * 0.36 &&
            dtSec > 0.025 &&
            now - this.lastSlipTime > 120
          ) {
            this.recordSlip(now, -1);
          }

          this.highestBin = targetBin;
          this.lastForwardCrossTime = now;
          this.lastBinSpeed = binSpeed;
        }
      }

      // Exact rack-and-pinion kinematics: rotation = linear travel / pitch radius
      const travelPx = Math.max(0, dp) * pullTravel;
      this.pinionAngle -= travelPx / PITCH_R;

      this.progress = nextProgress;
      this.lastMoveTime = now;
      this.samples.push({ t: now, p: this.progress });
      this.callbacks.onActivity?.();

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
        // Ignore if capture already released
      }
      this.pointerId = null;
    }

    if (!reachedEnd && this.progress < 0.5) {
      this.state = 'reloading';
      this.reloadTimer = 0;
      this.callbacks.onActivity?.();
      return;
    }

    const metrics = evaluatePullSamples(this.samples, this.liveStallSlips);
    this.progress = 1.05;
    this.state = 'launched';
    this.reloadTimer = 0;
    this.callbacks.onLaunch(metrics);
    this.callbacks.onActivity?.();
  }

  update(dt: number, reducedMotion = false): void {
    this.reducedMotion = reducedMotion;
    const safeDt = Math.min(dt, 0.05);

    if (reducedMotion) {
      this.kickbackAngle = 0;
    } else {
      this.kickbackAngle *= Math.pow(0.0002, safeDt);
      if (Math.abs(this.kickbackAngle) < 0.004) this.kickbackAngle = 0;
    }

    // Detect mid-pull stalls even when pointer stops firing move events
    if (
      this.dragging &&
      this.state === 'pulling' &&
      this.progress > 0.1 &&
      this.progress < 0.92 &&
      this.highestBin >= 1
    ) {
      const now = performance.now();
      if (
        now - this.lastForwardCrossTime > 135 &&
        now - this.lastMoveTime > 95 &&
        now - this.lastSlipTime > 170
      ) {
        this.recordSlip(now, -1);
      }
    }

    if (this.state === 'auto-pulling') {
      const { pullTravel } = this.getTrackMetrics();
      this.autoPullProgress += safeDt / 0.26;
      const eased = 1 - Math.pow(1 - Math.min(1, this.autoPullProgress), 2.2);
      const dp = eased - this.progress;
      this.progress = eased;
      this.pinionAngle -= (Math.max(0, dp) * pullTravel) / PITCH_R;

      if (this.autoPullProgress >= 1) {
        this.progress = 1.05;
        this.state = 'launched';
        this.reloadTimer = 0;
        this.callbacks.onLaunch({
          quality: this.autoPullTargetQuality,
          slipCount: 0,
          label: 'Clean pull',
        });
      }
    } else if (this.state === 'launched') {
      this.pinionAngle -= safeDt * Math.max(0, 12 - this.reloadTimer * 18);
      this.reloadTimer += safeDt;
      if (this.reloadTimer > 0.68) {
        this.state = 'reloading';
        this.reloadTimer = 0;
        this.slipNotches = [];
      }
    } else if (this.state === 'reloading') {
      if (reducedMotion) {
        this.progress = 0;
        this.state = 'ready';
      } else {
        this.progress += (0 - this.progress) * Math.min(1, safeDt * 13);
        if (Math.abs(this.progress) < 0.008) {
          this.progress = 0;
          this.state = 'ready';
        }
      }
    }
  }

  render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const midY = h * 0.5;
    const { housingX, housingW, handleHomeX, pullTravel } = this.getTrackMetrics();

    // Rack strip sits slightly below center so the meshing pinion sits tangent directly above its teeth
    const cordY = midY + 9;
    const toothBaseY = cordY - 1.5;
    const toothTipY = cordY - 5.2;
    const pitchLineY = (toothBaseY + toothTipY) * 0.5;
    const gearX = housingX + housingW * 0.48;
    const gearY = pitchLineY - PITCH_R;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle paper-neutral guide hairline
    const railStart = housingX + housingW;
    const railEnd = w - 12;
    ctx.strokeStyle = '#e5e2dc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(railStart, cordY);
    ctx.lineTo(railEnd, cordY);
    ctx.stroke();

    // Quiet pull prompt when ready and space permits
    if (this.state === 'ready' && this.progress < 0.03) {
      const promptX = handleHomeX + 28;
      if (promptX + 68 < railEnd) {
        ctx.save();
        ctx.fillStyle = '#8b877f';
        ctx.font = '400 11.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('Drag to pull →', promptX, cordY);
        ctx.restore();
      }
    }

    // Draw zipper-toothed ripcord strip
    const clampedP = Math.min(1.05, Math.max(0, this.progress));
    const handleX = handleHomeX + clampedP * pullTravel;
    const cordLength = handleHomeX - housingX + 14;
    const cordStartX = handleX - cordLength;

    ctx.save();
    const visibleStartX = Math.max(housingX - 4, cordStartX);
    const visibleEndX = handleX - 13;

    if (visibleEndX > visibleStartX) {
      // Molded matte charcoal polymer spine
      ctx.fillStyle = '#2d2b28';
      ctx.fillRect(visibleStartX, toothBaseY, visibleEndX - visibleStartX, 6.5);

      // Angled zipper teeth pitched to match the pinion circumference
      const firstToothIdx = Math.ceil((visibleStartX - cordStartX) / TOOTH_PITCH);
      const lastToothIdx = Math.floor((visibleEndX - cordStartX - 4) / TOOTH_PITCH);

      ctx.fillStyle = '#1b1a18';
      for (let i = firstToothIdx; i <= lastToothIdx; i++) {
        const tx = cordStartX + i * TOOTH_PITCH;
        if (tx < visibleStartX || tx > visibleEndX - 3) continue;
        ctx.beginPath();
        ctx.moveTo(tx, toothBaseY);
        ctx.lineTo(tx + 1.8, toothTipY);
        ctx.lineTo(tx + 4.4, toothTipY);
        ctx.lineTo(tx + 5.2, toothBaseY);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle polymer rib highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(visibleStartX, toothBaseY + 3.2, visibleEndX - visibleStartX, 1.2);

      // Small physical slip notches marked directly on the strip where teeth skipped
      for (const slipP of this.slipNotches) {
        const sx = handleX - (clampedP - slipP) * pullTravel - (handleHomeX - gearX);
        if (sx >= railStart + 2 && sx <= visibleEndX - 2) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sx, toothTipY - 1);
          ctx.lineTo(sx, toothBaseY + 5.5);
          ctx.stroke();
        }
      }
    }

    // Tactile circular finger-ring pull handle
    if (handleX < w + 24) {
      const ringR = 13.5;
      ctx.save();
      ctx.translate(handleX, cordY + 1);

      ctx.fillStyle = this.dragging ? '#111111' : '#2d2b28';
      ctx.fillRect(-ringR - 4, -3.5, 7, 7);

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = this.dragging ? '#111111' : '#2c2a27';
      ctx.lineWidth = this.dragging ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#dbd7cf';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, ringR - 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();

    // Stationary launcher housing on left (drawn over cord entry)
    ctx.save();
    const housingY = 6;
    const housingH = h - 12;

    ctx.fillStyle = '#f6f4f0';
    ctx.strokeStyle = '#2d2b28';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(housingX, housingY, housingW, housingH, 4);
    ctx.fill();
    ctx.stroke();

    // Cord exit slot
    ctx.fillStyle = '#1b1a18';
    ctx.fillRect(housingX + housingW - 2.5, toothTipY - 1, 3.5, 11.5);

    // Pinion gear recess seated tangent to rack pitch line
    const tipR = PITCH_R + 1.8;
    const rootR = PITCH_R - 2.0;

    ctx.fillStyle = '#eae7e1';
    ctx.beginPath();
    ctx.arc(gearX, gearY, tipR + 2, 0, Math.PI * 2);
    ctx.fill();

    // 10-tooth pinion gear meshed to the rack teeth
    ctx.save();
    ctx.translate(gearX, gearY);
    ctx.rotate(this.pinionAngle + this.kickbackAngle);
    ctx.beginPath();
    for (let i = 0; i < GEAR_TEETH * 2; i++) {
      const a = (i / (GEAR_TEETH * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? tipR : rootR;
      const gx = Math.cos(a) * r;
      const gy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.closePath();
    ctx.fillStyle = '#33312e';
    ctx.fill();

    // Gear hub & index line
    ctx.fillStyle = '#f6f4f0';
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(rootR - 1, 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    ctx.restore();
  }
}
