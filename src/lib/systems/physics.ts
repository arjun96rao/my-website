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

export interface ImpactRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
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

export interface PreviousRunSnapshot {
  arenaId: ArenaId;
  samples: RpmSample[];
  outcome: BattleOutcome | null;
}

export type SimPhase = 'idle' | 'running' | 'finished';

const FIXED_DT = 1 / 240;
const FALL_RPM_THRESHOLD = 210;
const MAX_TRAIL_POINTS = 28;
const SAMPLE_INTERVAL = 0.08;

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
  impactRings: ImpactRing[] = [];
  samples: RpmSample[] = [];
  collisions: number[] = [];
  outcome: BattleOutcome | null = null;
  previousRun: PreviousRunSnapshot | null = null;

  private accumulator = 0;
  private nextSampleAt = 0;
  private lastCollisionTime = -1;
  private finishHoldTimer = 0;
  private rngState = 0x5f3759df;

  constructor(playerBuild: BuildConfig, arenaId: ArenaId = 'plastic') {
    this.arena = ARENAS[arenaId];
    this.player = this.createTop('player', playerBuild, -0.42, 0.14);
    this.rival = this.createTop('rival', RIVAL_BUILD, 0.42, -0.14);
  }

  private rand(): number {
    // Deterministic-friendly fast xorshift32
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

  setArena(arenaId: ArenaId, playerBuild: BuildConfig): void {
    if (this.samples.length > 4) {
      this.previousRun = {
        arenaId: this.arena.id,
        samples: this.samples.slice(),
        outcome: this.outcome ? { ...this.outcome } : null,
      };
    }
    this.arena = ARENAS[arenaId];
    this.reset(playerBuild);
  }

  updatePlayerBuild(playerBuild: BuildConfig): void {
    if (this.phase === 'running') return;
    this.player = this.createTop('player', playerBuild, -0.42, 0.14);
    if (this.phase === 'finished') {
      if (this.samples.length > 4) {
        this.previousRun = {
          arenaId: this.arena.id,
          samples: this.samples.slice(),
          outcome: this.outcome ? { ...this.outcome } : null,
        };
      }
      this.reset(playerBuild);
    }
  }

  reset(playerBuild: BuildConfig): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.accumulator = 0;
    this.nextSampleAt = 0;
    this.lastCollisionTime = -1;
    this.finishHoldTimer = 0;
    this.sparks = [];
    this.impactRings = [];
    this.samples = [];
    this.collisions = [];
    this.outcome = null;
    this.player = this.createTop('player', playerBuild, -0.42, 0.14);
    this.rival = this.createTop('rival', RIVAL_BUILD, 0.42, -0.14);
  }

  launch(playerBuild: BuildConfig, pullQuality: number, seedHint?: number): void {
    if (this.samples.length > 4) {
      this.previousRun = {
        arenaId: this.arena.id,
        samples: this.samples.slice(),
        outcome: this.outcome ? { ...this.outcome } : null,
      };
    }

    if (seedHint !== undefined) {
      this.rngState = (seedHint >>> 0) || 0x243f6a88;
    } else {
      this.rngState = ((Date.now() & 0xffffffff) ^ 0x9e3779b9) >>> 0;
    }

    this.reset(playerBuild);

    const baseAngle = this.rand() * Math.PI * 2;
    const pAngle = baseAngle;
    const rAngle = baseAngle + Math.PI * (0.78 + this.rand() * 0.44);

    const pRadius = 0.44 + this.player.stats.grip * 0.14;
    const rRadius = 0.38 + this.rival.stats.grip * 0.08;

    this.player.x = Math.cos(pAngle) * pRadius;
    this.player.y = Math.sin(pAngle) * pRadius;
    this.rival.x = Math.cos(rAngle) * rRadius;
    this.rival.y = Math.sin(rAngle) * rRadius;

    // Initial orbital velocity tangent to launch radius (CCW) + inward entry into the bowl
    const pSpeed = 0.45 + this.player.stats.grip * 0.68 * (0.55 + 0.45 * pullQuality);
    const rSpeed = 0.36 + this.rival.stats.grip * 0.52;

    this.player.vx = -Math.sin(pAngle) * pSpeed - Math.cos(pAngle) * 0.58;
    this.player.vy = Math.cos(pAngle) * pSpeed - Math.sin(pAngle) * 0.58;
    this.rival.vx = -Math.sin(rAngle) * rSpeed - Math.cos(rAngle) * 0.38;
    this.rival.vy = Math.cos(rAngle) * rSpeed - Math.sin(rAngle) * 0.38;

    this.player.rpm = computeLaunchRpm(this.player.stats, pullQuality);
    this.player.peakRpm = this.player.rpm;

    // Rival is a consistent benchmark launch (~80% pull quality)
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

  step(frameDt: number): void {
    const dt = Math.min(frameDt, 0.05);

    if (this.phase === 'idle') {
      // Subtle idle rotation on resting tops
      this.player.angle += dt * 0.35;
      this.rival.angle += dt * 0.3;
      return;
    }

    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      this.subStep(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    // Record trails at frame rate (~60Hz)
    if (this.phase === 'running' || this.finishHoldTimer < 0.75) {
      this.pushTrail(this.player);
      this.pushTrail(this.rival);
    }
  }

  private pushTrail(top: TopBody): void {
    if (top.knockedOut || top.fallen) return;
    const last = top.trail[top.trail.length - 1];
    if (!last || Math.hypot(top.x - last.x, top.y - last.y) > 0.012) {
      top.trail.push({ x: top.x, y: top.y });
      if (top.trail.length > MAX_TRAIL_POINTS) {
        top.trail.shift();
      }
    }
  }

  private subStep(dt: number): void {
    if (this.phase === 'running') {
      this.elapsed += dt;
    } else if (this.phase === 'finished') {
      this.finishHoldTimer += dt;
    }

    this.updateTop(this.player, this.rival, dt);
    this.updateTop(this.rival, this.player, dt);

    if (!this.player.knockedOut && !this.rival.knockedOut) {
      this.resolveTopCollision();
    }

    this.updateEffects(dt);

    if (this.phase === 'running') {
      if (this.elapsed >= this.nextSampleAt) {
        this.samples.push({
          t: this.elapsed,
          playerRpm: this.player.knockedOut ? 0 : Math.max(0, this.player.rpm),
          rivalRpm: this.rival.knockedOut ? 0 : Math.max(0, this.rival.rpm),
        });
        this.nextSampleAt += SAMPLE_INTERVAL;
      }

      this.checkOutcome();
    }
  }

  private updateTop(top: TopBody, opponent: TopBody, dt: number): void {
    if (top.hitFlash > 0) {
      top.hitFlash = Math.max(0, top.hitFlash - dt * 2.5);
    }

    if (top.knockedOut) {
      // Settle inside the knockout pocket bay
      const targetR = 1.075;
      const tx = Math.cos(top.pocketAngle) * targetR;
      const ty = Math.sin(top.pocketAngle) * targetR;
      top.x += (tx - top.x) * Math.min(1, dt * 11);
      top.y += (ty - top.y) * Math.min(1, dt * 11);
      top.vx *= Math.pow(0.05, dt);
      top.vy *= Math.pow(0.05, dt);
      top.rpm = Math.max(0, top.rpm - 2600 * dt);
      top.tilt = Math.min(1, top.tilt + dt * 4.5);
      top.angle += (top.rpm / 60) * Math.PI * 2 * dt * 0.25;
      return;
    }

    if (top.fallen) {
      // Skids to a stop on its side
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
      top.rpm = Math.max(0, top.rpm - 1400 * dt);
      top.tilt = Math.min(1, top.tilt + dt * 4);
      top.angle += (top.rpm / 60) * Math.PI * 2 * dt * 0.2;
      return;
    }

    const r = Math.hypot(top.x, top.y);
    const nx = r > 1e-5 ? top.x / r : 1;
    const ny = r > 1e-5 ? top.y / r : 0;
    // Counter-clockwise unit tangent
    const tx = -ny;
    const ty = nx;

    const rpmFrac = top.rpm / 4000;
    const speed = Math.hypot(top.vx, top.vy);

    // 1. Bowl gravity well restoring acceleration
    const slopePull =
      this.arena.gravityScale * (0.85 * r + 1.15 * r * r * r);
    let ax = -nx * slopePull;
    let ay = -ny * slopePull;

    // 2. Tip-surface orbital drive (true Beyblade flower-pattern chase!)
    // Modulated orbital speed prevents centrifugal rim-lock and dives cleanly across the bowl.
    // Right after a heavy collision (hitFlash > 0), the tip skids and temporarily loses drive traction.
    const traction = Math.max(0.06, 1 - top.hitFlash * 1.15);
    const effectiveGrip = top.stats.grip * (0.42 + 0.58 * this.arena.surfaceFriction) * traction;
    const spinDrive = Math.sqrt(Math.max(0, rpmFrac));
    const flowerPhase = Math.sin(this.elapsed * 2.8 + (top.id === 'player' ? 0.2 : 2.3));
    const desiredOrbit =
      effectiveGrip * (0.62 + 0.36 * flowerPhase + 0.45 * Math.min(r, 0.7)) * spinDrive;
    const currentTangential = top.vx * tx + top.vy * ty;
    const tangentialDrive = (desiredOrbit - currentTangential) * (1.6 + 1.8 * effectiveGrip) * traction;

    ax += tx * tangentialDrive;
    ay += ty * tangentialDrive;

    // Aggressive high-grip tips swoop inward to engage the opponent across the dish
    if (top.stats.grip > 0.25 && !opponent.knockedOut && !opponent.fallen) {
      const dx = opponent.x - top.x;
      const dy = opponent.y - top.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.05) {
        const dive = 0.85 + 0.45 * Math.cos(this.elapsed * 3.8 + (top.id === 'player' ? 0 : 1.7));
        const huntAccel = effectiveGrip * 3.85 * dive * spinDrive;
        ax += (dx / dist) * huntAccel;
        ay += (dy / dist) * huntAccel;
      }
    }

    // 3. Linear surface damping
    const linearDrag =
      (0.32 + 0.46 * top.stats.baseFriction) * (0.45 + 0.55 * this.arena.surfaceFriction);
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
      const wobbleKick = top.tilt * top.tilt * 1.45;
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
      if (pocket !== null && (radialVel > 0.22 || newR > maxR + 0.018)) {
        // Knocked cleanly into a Plastic Stadium pocket!
        top.knockedOut = true;
        top.pocketAngle = pocket;
        this.emitSparks(top.x, top.y, -rnx, -rny, 12, true);
        this.impactRings.push({
          x: top.x,
          y: top.y,
          r: top.stats.radius * 0.5,
          maxR: top.stats.radius * 2.3,
          life: 0,
          maxLife: 0.35,
        });
        return;
      }

      // Solid wall deflection (Plastic outer wall or continuous stainless Kadai Wok wall)
      top.x = rnx * maxR;
      top.y = rny * maxR;
      if (radialVel > 0) {
        const impulse = (1 + this.arena.wallRestitution) * radialVel;
        top.vx -= impulse * rnx;
        top.vy -= impulse * rny;

        top.rpm = Math.max(0, top.rpm - (radialVel * 110) / top.stats.inertia);
        if (radialVel > 0.72) {
          this.emitSparks(
            rnx * this.arena.wallRadius,
            rny * this.arena.wallRadius,
            -rnx,
            -rny,
            4,
            false,
          );
        }
      }
    }

    // 6. Spin RPM decay (honest inertia, aero drag, tip friction, and wobble scrape)
    const tipTorque =
      top.stats.baseFriction *
      (0.45 + 0.55 * this.arena.surfaceFriction) *
      (1 + 0.7 * speed * top.stats.grip + 1.9 * top.tilt * top.tilt);
    const aeroTorque = top.stats.aeroDrag * (0.35 * rpmFrac + 0.96 * rpmFrac * rpmFrac);
    const dRpmDt = -(600 * tipTorque + 355 * aeroTorque) / top.stats.inertia;

    top.rpm = Math.max(0, top.rpm + dRpmDt * dt);

    // Visual spin rotation (scaled nicely so blades visibly blur at high RPM and clearly slow down)
    const visualOmega = (top.rpm / 60) * Math.PI * 2 * 0.28;
    top.angle += visualOmega * dt;

    // Topple threshold
    if (top.rpm <= FALL_RPM_THRESHOLD && this.phase === 'running') {
      top.fallen = true;
      top.rpm = 0;
    }
  }

  private resolveTopCollision(): void {
    const a = this.player;
    const b = this.rival;
    if (a.fallen && b.fallen) return;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minDist = a.stats.radius + b.stats.radius;

    if (dist >= minDist || dist < 1e-6) return;

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;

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

    // Restitution & recoil boost from attack ring geometry and spin RPM
    const combinedRecoil = 0.5 * (a.stats.recoil + b.stats.recoil);
    const restitution = Math.min(1.08, 0.62 + 0.36 * combinedRecoil);

    const baseJ = (-(1 + restitution) * velAlongNormal) / invSum;

    // Attack-ring directional punch: notched blades + high RPM + grippy chase drive knockback!
    const aPower = a.stats.recoil * Math.pow(a.rpm / 3900, 1.65) * (0.38 + 0.92 * a.stats.grip);
    const bPower = b.stats.recoil * Math.pow(b.rpm / 3900, 1.65) * (0.38 + 0.92 * b.stats.grip);

    const punchScale = 114;
    const impulseOnB = baseJ + punchScale * aPower;
    const impulseOnA = baseJ + punchScale * bPower;

    // Mass, rotational inertia, and floor-grip bracing resist knockback
    const braceA = 1 + 0.62 * a.stats.grip * this.arena.surfaceFriction;
    const braceB = 1 + 0.62 * b.stats.grip * this.arena.surfaceFriction;
    const knockResA = a.stats.mass * (0.72 + 0.28 * a.stats.inertia) * braceA;
    const knockResB = b.stats.mass * (0.72 + 0.28 * b.stats.inertia) * braceB;

    const kickA = impulseOnA / knockResA;
    const kickB = impulseOnB / knockResB;
    a.vx -= kickA * nx;
    a.vy -= kickA * ny;
    b.vx += kickB * nx;
    b.vy += kickB * ny;

    // Tangential spin-bite kick (two co-rotating tops shear off each other tangentially)
    const tx = -ny;
    const ty = nx;
    const bite = 0.22 * ((a.rpm + b.rpm) / 8000) * combinedRecoil;
    a.vx -= tx * bite * (invMA / invSum) * 2;
    a.vy -= ty * bite * (invMA / invSum) * 2;
    b.vx += tx * bite * (invMB / invSum) * 2;
    b.vy += ty * bite * (invMB / invSum) * 2;

    // Spin exchange & impact energy loss (high-recoil blades also absorb recoil shock on impact!)
    const impactSeverity = Math.min(2.6, Math.abs(velAlongNormal) * 0.7 + 0.55);
    const lossA =
      (98 * impactSeverity * (0.42 + 0.42 * b.stats.recoil) * (0.45 + 0.65 * a.stats.recoil)) /
      Math.pow(a.stats.inertia, 0.95);
    const lossB =
      (98 * impactSeverity * (0.42 + 0.42 * a.stats.recoil) * (0.45 + 0.65 * b.stats.recoil)) /
      Math.pow(b.stats.inertia, 0.95);

    a.rpm = Math.max(0, a.rpm - lossA);
    b.rpm = Math.max(0, b.rpm - lossB);

    // Momentary tilt perturbation from hard hits
    a.tilt = Math.min(0.65, a.tilt + (0.06 * impactSeverity) / a.stats.inertia);
    b.tilt = Math.min(0.65, b.tilt + (0.06 * impactSeverity) / b.stats.inertia);

    // Stronger incoming knockback causes longer skid before tip regains grip
    a.hitFlash = Math.min(1, 0.35 + kickA * 0.24);
    b.hitFlash = Math.min(1, 0.35 + kickB * 0.24);

    // Visual sparks & shock ring at contact point
    const cx = a.x + nx * a.stats.radius;
    const cy = a.y + ny * a.stats.radius;
    const sparkCount = Math.round(6 + Math.min(12, impactSeverity * 6 * combinedRecoil));
    this.emitSparks(cx, cy, tx, ty, sparkCount, impactSeverity > 1.0);

    this.impactRings.push({
      x: cx,
      y: cy,
      r: 0.02,
      maxR: 0.14 + 0.08 * impactSeverity,
      life: 0,
      maxLife: 0.24,
    });

    if (this.phase === 'running' && this.elapsed - this.lastCollisionTime > 0.22) {
      this.collisions.push(this.elapsed);
      this.lastCollisionTime = this.elapsed;
    }
  }

  private emitSparks(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    count: number,
    hot: boolean,
  ): void {
    const baseAngle = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 0 : Math.PI;
      const spread = (this.rand() - 0.5) * 1.15;
      const angle = baseAngle + side + spread;
      const speed = 1.1 + this.rand() * 2.1;
      const maxLife = 0.14 + this.rand() * 0.22;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife,
        hot: hot && this.rand() > 0.35,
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

    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      const ring = this.impactRings[i];
      ring.life += dt;
      if (ring.life >= ring.maxLife) {
        this.impactRings.splice(i, 1);
        continue;
      }
      const p = ring.life / ring.maxLife;
      ring.r = ring.maxR * (1 - Math.pow(1 - p, 3));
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

    const playerEndRpm = pOut || pFall ? 0 : Math.round(this.player.rpm);
    const rivalEndRpm = rOut || rFall ? 0 : Math.round(this.rival.rpm);

    this.samples.push({
      t: this.elapsed,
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
