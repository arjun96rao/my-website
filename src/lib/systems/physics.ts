import {
  ARENAS,
  type ArenaId,
  type ArenaSpec,
  type BuildConfig,
  type ComputedStats,
  computeBuildStats,
  computeLaunchRpm,
  RIVAL_BUILD,
} from './parts';

export interface TrailPoint {
  x: number;
  y: number;
}

export interface TopBody {
  id: 'player' | 'rival';
  build: BuildConfig;
  stats: ComputedStats;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rpm: number;
  peakRpm: number;
  angle: number;
  tilt: number; // 0 (upright) to 1 (toppled)
  tiltPhase: number;
  knockedOut: boolean;
  pocketAngle: number;
  fallen: boolean;
  hitFlash: number;
  trail: TrailPoint[];
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  hot: boolean;
}

export interface RpmSample {
  t: number;
  playerRpm: number;
  rivalRpm: number;
}

export interface BattleOutcome {
  winner: 'player' | 'rival' | 'draw';
  reason: 'ring-out' | 'outspin';
  t: number;
  playerEndRpm: number;
  rivalEndRpm: number;
}

export type SimPhase = 'idle' | 'running' | 'finished';

export const FALL_RPM_THRESHOLD = 210;

const FIXED_DT = 1 / 240;
const MAX_TRAIL_POINTS = 26;
const SAMPLE_INTERVAL = 0.08;
const SETTLE_DURATION = 1.5;

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function findPocketAngle(angle: number, arena: ArenaSpec): number | null {
  if (!arena.hasPockets) return null;
  for (const p of arena.pocketAngles) {
    if (Math.abs(normalizeAngle(angle - p)) <= arena.pocketHalfArc) {
      return p;
    }
  }
  return null;
}

export class BeybladeSimulation {
  arena: ArenaSpec = ARENAS.plastic;
  phase: SimPhase = 'idle';
  elapsed = 0;
  player: TopBody;
  rival: TopBody;
  sparks: Spark[] = [];
  samples: RpmSample[] = [];
  outcome: BattleOutcome | null = null;

  private accumulator = 0;
  private sampleClock = 0;
  private nextSampleAt = 0;
  private finishHoldTimer = 0;
  private reducedMotion = false;
  private rngState = 0x5f3759df;

  constructor(playerBuild: BuildConfig, arenaId: ArenaId = 'plastic') {
    this.arena = ARENAS[arenaId];
    this.player = this.createTop('player', playerBuild, -0.42, 0.14);
    this.rival = this.createTop('rival', RIVAL_BUILD, 0.42, -0.14);
  }

  private rand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 0xffffffff;
  }

  private createTop(
    id: 'player' | 'rival',
    build: BuildConfig,
    x: number,
    y: number,
  ): TopBody {
    const stats = computeBuildStats(build);
    return {
      id,
      build: { ...build },
      stats,
      x,
      y,
      vx: 0,
      vy: 0,
      rpm: 0,
      peakRpm: 0,
      angle: id === 'player' ? 0.3 : 2.1,
      tilt: 0,
      tiltPhase: 0,
      knockedOut: false,
      pocketAngle: 0,
      fallen: false,
      hitFlash: 0,
      trail: [],
    };
  }

  isSettled(): boolean {
    return this.phase === 'finished' && this.finishHoldTimer > SETTLE_DURATION;
  }

  setArena(arenaId: ArenaId, playerBuild: BuildConfig): void {
    this.arena = ARENAS[arenaId];
    this.reset(playerBuild);
  }

  updatePlayerBuild(playerBuild: BuildConfig): void {
    if (this.phase === 'running') return;
    this.reset(playerBuild);
  }

  reset(playerBuild: BuildConfig): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.sampleClock = 0;
    this.accumulator = 0;
    this.nextSampleAt = 0;
    this.finishHoldTimer = 0;
    this.sparks = [];
    this.samples = [];
    this.outcome = null;
    this.player = this.createTop('player', playerBuild, -0.42, 0.14);
    this.rival = this.createTop('rival', RIVAL_BUILD, 0.42, -0.14);
  }

  launch(playerBuild: BuildConfig, pullQuality: number): void {
    this.rngState =
      ((Math.imul(this.rngState, 1664525) + 1013904223) ^ (Date.now() & 0xffffffff)) >>> 0 ||
      0x243f6a88;

    this.reset(playerBuild);

    const baseAngle = this.rand() * Math.PI * 2;
    const pAngle = baseAngle;
    const rAngle = baseAngle + Math.PI * (0.85 + this.rand() * 0.3);

    const pRadius = 0.48 + this.player.stats.grip * 0.14;
    const rRadius = 0.12 + this.rival.stats.grip * 0.14;

    this.player.x = Math.cos(pAngle) * pRadius;
    this.player.y = Math.sin(pAngle) * pRadius;
    this.rival.x = Math.cos(rAngle) * rRadius;
    this.rival.y = Math.sin(rAngle) * rRadius;

    // Flat-grip strikers launch cleanly down the slope without exceeding far-rim escape speed
    const pSpeed = 0.14 + this.player.stats.grip * 0.42 * (0.3 + 0.7 * pullQuality);
    const rSpeed = 0.1 + this.rival.stats.grip * 0.28;
    const pInward = 0.25 + this.player.stats.grip * 1.25 * (0.25 + 0.75 * pullQuality);
    const rInward = 0.14;

    this.player.vx = -Math.sin(pAngle) * pSpeed - Math.cos(pAngle) * pInward;
    this.player.vy = Math.cos(pAngle) * pSpeed - Math.sin(pAngle) * pInward;
    this.rival.vx = -Math.sin(rAngle) * rSpeed - Math.cos(rAngle) * rInward;
    this.rival.vy = Math.cos(rAngle) * rSpeed - Math.sin(rAngle) * rInward;

    this.player.rpm = computeLaunchRpm(this.player.stats, pullQuality);
    this.player.peakRpm = this.player.rpm;

    // Rival is a consistent benchmark launch (~79% pull quality)
    const rivalQuality = 0.79 + (this.rand() - 0.5) * 0.04;
    this.rival.rpm = computeLaunchRpm(this.rival.stats, rivalQuality);
    this.rival.peakRpm = this.rival.rpm;

    this.phase = 'running';
    this.samples.push({
      t: 0,
      playerRpm: this.player.rpm,
      rivalRpm: this.rival.rpm,
    });
    this.nextSampleAt = SAMPLE_INTERVAL;
  }

  step(frameDt: number, reducedMotion = false): void {
    this.reducedMotion = reducedMotion;
    const dt = Math.min(frameDt, 0.05);

    if (this.phase === 'idle') {
      return;
    }

    if (this.phase === 'finished' && this.finishHoldTimer > SETTLE_DURATION) {
      this.sparks.length = 0;
      return;
    }

    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      this.subStep(FIXED_DT);
      this.accumulator -= FIXED_DT;
      if (this.phase === 'finished' && this.finishHoldTimer > SETTLE_DURATION) {
        this.accumulator = 0;
        this.sparks.length = 0;
        break;
      }
    }

    if (this.phase === 'running' || this.finishHoldTimer < 0.7) {
      this.pushTrail(this.player);
      this.pushTrail(this.rival);
    }
  }

  private pushTrail(top: TopBody): void {
    if (top.knockedOut || top.fallen) return;
    const last = top.trail[top.trail.length - 1];
    if (!last || Math.hypot(top.x - last.x, top.y - last.y) > 0.014) {
      top.trail.push({ x: top.x, y: top.y });
      if (top.trail.length > MAX_TRAIL_POINTS) {
        top.trail.shift();
      }
    }
  }

  private subStep(dt: number): void {
    this.sampleClock += dt;
    if (this.phase === 'running') {
      this.elapsed += dt;
    } else if (this.phase === 'finished') {
      this.finishHoldTimer += dt;
    }

    this.updateTop(this.player, dt);
    this.updateTop(this.rival, dt);

    if (!this.player.knockedOut && !this.rival.knockedOut) {
      this.resolveTopCollision();
    }

    this.updateEffects(dt);

    if (this.phase === 'running') {
      if (this.sampleClock >= this.nextSampleAt) {
        this.samples.push({
          t: this.sampleClock,
          playerRpm: this.player.knockedOut ? 0 : Math.max(0, this.player.rpm),
          rivalRpm: this.rival.knockedOut ? 0 : Math.max(0, this.rival.rpm),
        });
        this.nextSampleAt += SAMPLE_INTERVAL;
      }
      this.checkOutcome();
    } else if (this.phase === 'finished' && this.outcome?.reason === 'outspin') {
      // Continue sampling the smooth fallen RPM taper until the toppled top reaches 0 RPM
      const stillTapering =
        (this.player.fallen && this.player.rpm > 0) ||
        (this.rival.fallen && this.rival.rpm > 0);
      if (this.finishHoldTimer <= 0.6 && this.sampleClock >= this.nextSampleAt) {
        const last = this.samples[this.samples.length - 1];
        const pRpm = this.player.knockedOut ? 0 : Math.max(0, this.player.rpm);
        const rRpm = this.rival.knockedOut ? 0 : Math.max(0, this.rival.rpm);
        if (stillTapering || (last && (last.playerRpm > 0 && pRpm === 0 || last.rivalRpm > 0 && rRpm === 0))) {
          this.samples.push({
            t: this.sampleClock,
            playerRpm: pRpm,
            rivalRpm: rRpm,
          });
          this.nextSampleAt += SAMPLE_INTERVAL;
        }
      }
    }
  }

  private updateTop(top: TopBody, dt: number): void {
    if (top.hitFlash > 0) {
      top.hitFlash = Math.max(0, top.hitFlash - dt * 3.0);
    }

    if (top.knockedOut) {
      const targetR = 1.075;
      const tx = Math.cos(top.pocketAngle) * targetR;
      const ty = Math.sin(top.pocketAngle) * targetR;
      top.x += (tx - top.x) * Math.min(1, dt * 11);
      top.y += (ty - top.y) * Math.min(1, dt * 11);
      top.vx *= Math.pow(0.05, dt);
      top.vy *= Math.pow(0.05, dt);
      top.rpm = Math.max(0, top.rpm - 2600 * dt);
      top.tilt = Math.min(1, top.tilt + dt * 4.5);
      top.angle += Math.min(18, (top.rpm / 60) * Math.PI * 2 * 0.16) * dt;
      return;
    }

    if (top.fallen) {
      // Skids to a stop on its side while RPM smoothly tapers down to zero
      top.vx *= Math.pow(0.14, dt);
      top.vy *= Math.pow(0.14, dt);
      top.x += top.vx * dt;
      top.y += top.vy * dt;
      const r = Math.hypot(top.x, top.y);
      const maxR = this.arena.wallRadius - top.stats.radius;
      if (r > maxR && r > 0.0001) {
        top.x = (top.x / r) * maxR;
        top.y = (top.y / r) * maxR;
        top.vx *= -0.25;
        top.vy *= -0.25;
      }
      top.rpm = Math.max(0, top.rpm - 540 * dt);
      top.tilt = Math.min(1, top.tilt + dt * 3.8);
      top.angle += Math.min(16, (top.rpm / 60) * Math.PI * 2 * 0.14) * dt;
      return;
    }

    const r = Math.hypot(top.x, top.y);
    const nx = r > 1e-5 ? top.x / r : 1;
    const ny = r > 1e-5 ? top.y / r : 0;
    const tx = -ny;
    const ty = nx;

    const rpmFrac = top.rpm / 4000;
    const speed = Math.hypot(top.vx, top.vy);

    // 1. Bowl gravity well restoring acceleration
    const slopePull =
      this.arena.gravityScale * (0.9 * r + 1.2 * r * r * r);
    let ax = -nx * slopePull;
    let ay = -ny * slopePull;

    // 2. Tip-surface orbital drive (true sub-escape flower-pattern oscillation, zero homing)
    // High-grip flat tips whip along the upper slope, then bite inward toward the dish center
    // on each petal trough (strictly inward toward (0, 0), never outward and never targeting rival).
    const traction = Math.max(0.08, 1 - top.hitFlash * 1.1);
    const effectiveGrip = top.stats.grip * (0.42 + 0.58 * this.arena.surfaceFriction) * traction;
    const spinDrive = Math.sqrt(Math.max(0, rpmFrac));
    const flowerPhase = Math.sin(this.elapsed * 4.8 + (top.id === 'player' ? 0.15 : 2.3));
    const desiredOrbit =
      effectiveGrip * Math.max(0, 0.35 + 0.85 * flowerPhase) * spinDrive;
    const currentTangential = top.vx * tx + top.vy * ty;
    const tangentialDrive = (desiredOrbit - currentTangential) * (2.2 + 2.6 * effectiveGrip) * traction;

    ax += tx * tangentialDrive;
    ay += ty * tangentialDrive;

    // Strictly inward bowl-center plunge when a flat tip cuts down off the stadium slope
    if (effectiveGrip > 0.35 && flowerPhase < 0 && r > 0.12) {
      const inwardDive = effectiveGrip * 3.1 * (-flowerPhase) * spinDrive;
      ax -= nx * inwardDive;
      ay -= ny * inwardDive;
    }

    // 3. Linear surface friction (rubber flat tips brake skids on plastic; sharp steel slides easily)
    const linearDrag =
      (0.08 + 0.95 * top.stats.baseFriction) * (0.35 + 0.65 * this.arena.surfaceFriction);
    ax -= top.vx * linearDrag;
    ay -= top.vy * linearDrag;

    // 4. Gyroscopic precession wobble as angular momentum L = I * rpm drops
    const angMomentum = top.stats.inertia * top.rpm;
    const criticalL = 1350 / top.stats.stability;
    const targetTilt =
      angMomentum < criticalL
        ? Math.min(0.95, Math.pow(1 - angMomentum / criticalL, 1.55) * 0.95)
        : 0.025 + Math.min(0.08, speed * 0.035);

    top.tilt += (targetTilt - top.tilt) * Math.min(1, dt * 6);
    top.tiltPhase += dt * (7.5 + 11 * top.tilt);

    if (top.tilt > 0.16) {
      const wobbleKick = top.tilt * top.tilt * 1.4;
      ax += Math.cos(top.tiltPhase) * wobbleKick;
      ay += Math.sin(top.tiltPhase) * wobbleKick;
    }

    // Integrate linear velocity & position
    top.vx += ax * dt;
    top.vy += ay * dt;
    top.x += top.vx * dt;
    top.y += top.vy * dt;

    // 5. Bowl rim & knockout pockets
    const newR = Math.hypot(top.x, top.y);
    const maxR = this.arena.wallRadius - top.stats.radius;
    if (newR > maxR) {
      const posAngle = Math.atan2(top.y, top.x);
      const rnx = top.x / newR;
      const rny = top.y / newR;
      const radialVel = top.vx * rnx + top.vy * rny;

      const pocket = findPocketAngle(posAngle, this.arena);
      // Pocket entry requires genuine outward knockback velocity over the stadium ridge lip
      if (pocket !== null && radialVel > 0.55) {
        top.knockedOut = true;
        top.pocketAngle = pocket;
        this.emitSparks(top.x, top.y, -rnx, -rny, 8, true);
        return;
      }

      top.x = rnx * maxR;
      top.y = rny * maxR;
      if (radialVel > 0) {
        const impulse = (1 + this.arena.wallRestitution) * radialVel;
        top.vx -= impulse * rnx;
        top.vy -= impulse * rny;

        top.rpm = Math.max(0, top.rpm - (radialVel * 110) / top.stats.inertia);
        if (radialVel > 0.75) {
          this.emitSparks(
            rnx * this.arena.wallRadius,
            rny * this.arena.wallRadius,
            -rnx,
            -rny,
            3,
            false,
          );
        }
      }
    }

    // 6. Spin RPM decay (honest inertia, aero drag, tip friction, and wobble scrape)
    const tipTorque =
      top.stats.baseFriction *
      (0.45 + 0.55 * this.arena.surfaceFriction) *
      (1 + 0.72 * speed * top.stats.grip + 1.9 * top.tilt * top.tilt);
    const aeroTorque = top.stats.aeroDrag * (0.35 * rpmFrac + 0.96 * rpmFrac * rpmFrac);
    const dRpmDt = -(600 * tipTorque + 355 * aeroTorque) / top.stats.inertia;

    top.rpm = Math.max(0, top.rpm + dRpmDt * dt);

    // Cap visual battle spin rate to prevent 60Hz blade strobing
    const visualOmega = Math.min(20, (top.rpm / 60) * Math.PI * 2 * 0.16);
    top.angle += visualOmega * dt;

    // Topple threshold: enter fallen skid without snapping RPM to zero
    if (top.rpm <= FALL_RPM_THRESHOLD && this.phase === 'running') {
      top.fallen = true;
    }
  }

  private resolveTopCollision(): void {
    const a = this.player;
    const b = this.rival;
    if (a.fallen && b.fallen) return;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rawDist = Math.hypot(dx, dy);
    const minDist = a.stats.radius + b.stats.radius;

    if (rawDist >= minDist) return;

    // Deterministic fallback normal when two centers coincide exactly
    const nx = rawDist < 1e-6 ? 1 : dx / rawDist;
    const ny = rawDist < 1e-6 ? 0 : dy / rawDist;
    const overlap = minDist - rawDist;

    // Positional separation weighted by inverse mass
    const invMA = 1 / a.stats.mass;
    const invMB = 1 / b.stats.mass;
    const invSum = invMA + invMB;

    a.x -= nx * overlap * (invMA / invSum);
    a.y -= ny * overlap * (invMA / invSum);
    b.x += nx * overlap * (invMB / invSum);
    b.y += ny * overlap * (invMB / invSum);

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;

    if (velAlongNormal > 0) return;

    const combinedRecoil = 0.5 * (a.stats.recoil + b.stats.recoil);
    const spinEnergy = (Math.pow(a.rpm / 3900, 1.6) + Math.pow(b.rpm / 3900, 1.6)) * 0.5;
    // High-recoil notched blades convert spin into higher collision restitution; smooth rings glance cleanly
    const restitution = Math.min(1.22, 0.48 + 0.52 * combinedRecoil * Math.min(1.15, 0.55 + 0.55 * spinEnergy));

    // Symmetric Newton's 3rd-law impulse (equal and opposite J, scaled strictly by 1 / mass)
    const baseJ = (-(1 + restitution) * velAlongNormal) / invSum;
    const recoilJ = 34 * Math.pow(combinedRecoil, 3.0) * spinEnergy;
    const totalJ = baseJ + recoilJ;

    const kickA = totalJ * invMA;
    const kickB = totalJ * invMB;
    a.vx -= kickA * nx;
    a.vy -= kickA * ny;
    b.vx += kickB * nx;
    b.vy += kickB * ny;

    // Tangential spin-bite shear (symmetric in 1 / mass)
    const tx = -ny;
    const ty = nx;
    const biteJ = 9.5 * ((a.rpm + b.rpm) / 8000) * combinedRecoil;
    a.vx -= tx * biteJ * invMA;
    a.vy -= ty * biteJ * invMA;
    b.vx += tx * biteJ * invMB;
    b.vy += ty * biteJ * invMB;

    // Spin exchange & impact energy loss
    const impactSeverity = Math.min(2.6, Math.abs(velAlongNormal) * 0.68 + 0.55);
    const lossA =
      (98 * impactSeverity * (0.42 + 0.42 * b.stats.recoil) * (0.45 + 0.65 * a.stats.recoil)) /
      Math.pow(a.stats.inertia, 0.95);
    const lossB =
      (98 * impactSeverity * (0.42 + 0.42 * a.stats.recoil) * (0.45 + 0.65 * b.stats.recoil)) /
      Math.pow(b.stats.inertia, 0.95);

    a.rpm = Math.max(0, a.rpm - lossA);
    b.rpm = Math.max(0, b.rpm - lossB);

    a.tilt = Math.min(0.65, a.tilt + (0.06 * impactSeverity) / a.stats.inertia);
    b.tilt = Math.min(0.65, b.tilt + (0.06 * impactSeverity) / b.stats.inertia);

    a.hitFlash = Math.min(1, 0.32 + kickA * 0.22);
    b.hitFlash = Math.min(1, 0.32 + kickB * 0.22);

    const cx = a.x + nx * a.stats.radius;
    const cy = a.y + ny * a.stats.radius;
    const sparkCount = Math.round(5 + Math.min(8, impactSeverity * 4 * combinedRecoil));
    this.emitSparks(cx, cy, tx, ty, sparkCount, impactSeverity > 1.0);
  }

  private emitSparks(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    count: number,
    hot: boolean,
  ): void {
    const actualCount = this.reducedMotion ? Math.min(2, count) : count;
    const baseAngle = Math.atan2(dirY, dirX);
    for (let i = 0; i < actualCount; i++) {
      const side = i % 2 === 0 ? 0 : Math.PI;
      const spread = (this.rand() - 0.5) * 1.05;
      const angle = baseAngle + side + spread;
      const speed = 1.1 + this.rand() * 1.9;
      const maxLife = 0.13 + this.rand() * 0.18;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife,
        hot: hot && this.rand() > 0.4,
      });
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.18, dt);
      s.vy *= Math.pow(0.18, dt);
    }
  }

  private checkOutcome(): void {
    const pOut = this.player.knockedOut;
    const rOut = this.rival.knockedOut;
    const pFall = this.player.fallen;
    const rFall = this.rival.fallen;

    if (!pOut && !rOut && !pFall && !rFall && this.elapsed < 28) {
      return;
    }

    let winner: 'player' | 'rival' | 'draw' = 'draw';
    let reason: 'ring-out' | 'outspin' = 'outspin';

    if (pOut && !rOut) {
      winner = 'rival';
      reason = 'ring-out';
    } else if (rOut && !pOut) {
      winner = 'player';
      reason = 'ring-out';
    } else if (pOut && rOut) {
      winner = 'draw';
      reason = 'ring-out';
    } else if (pFall && !rFall) {
      winner = 'rival';
      reason = 'outspin';
    } else if (rFall && !pFall) {
      winner = 'player';
      reason = 'outspin';
    } else {
      winner = this.player.rpm >= this.rival.rpm ? 'player' : 'rival';
      reason = 'outspin';
    }

    const playerEndRpm = pOut ? 0 : Math.round(this.player.rpm);
    const rivalEndRpm = rOut ? 0 : Math.round(this.rival.rpm);

    this.samples.push({
      t: this.sampleClock,
      playerRpm: playerEndRpm,
      rivalRpm: rivalEndRpm,
    });

    this.outcome = {
      winner,
      reason,
      t: this.elapsed,
      playerEndRpm,
      rivalEndRpm,
    };
    this.phase = 'finished';
  }
}
