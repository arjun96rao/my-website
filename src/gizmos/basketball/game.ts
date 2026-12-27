import { Vector3 } from 'three';
import { BALL_R, G, RIM, SLAB, SPOTS, angleDelta, clamp, ease, flat, groundAt, lerp, smoothstep, type Spot } from './constants';
import { STEP, solveArc, solveTimed, stepBall, type BallBody } from './physics';

export type Mode =
  | 'ready' // spaced off the ball
  | 'await' // hands out for a pass on its way
  | 'catch'
  | 'hold'
  | 'dribble'
  | 'gather' // loading up to shoot
  | 'shoot'
  | 'follow' // follow-through
  | 'pass'
  | 'rebound'
  | 'stance'
  | 'closeout'
  | 'contest';

export interface Player {
  id: number;
  offense: boolean;
  x: number;
  z: number;
  /** Jump height above the floor. */
  y: number;
  vx: number;
  vz: number;
  vy: number;
  yaw: number;
  mode: Mode;
  /** Seconds in the current mode. */
  t: number;
  size: number;
  seed: number;
  /** 0 smothered, 1 wide open. Offense only. */
  open: number;
  /** Defense only: assignment, who they think has the ball, and time left to notice a pass. */
  role: number;
  mark: number;
  react: number;
  jumpIn: number;
}

export type Phase = 'live' | 'pass' | 'shot' | 'outlet';
export type PassKind = 'chest' | 'bounce' | 'lob';

export interface GameEvents {
  pass?(): void;
  shot?(): void;
}

interface Flick {
  power: number;
  side: number;
}

/** Load-up time before the ball can leave, and jump-to-release time. */
const GATHER = 0.13;
const RELEASE = 0.17;
const WINDUP = 0.085;
const DRIBBLE_PERIOD = 0.64;
/** How far above the ring a shot peaks. */
const SHOT_RISE = 1.45;
/** How much of a pass's flight goes by before the defense starts to react to it. */
const READ = 0.75;

const SIZES = [1.0, 1.04, 0.98, 1.06, 1.05, 1.0, 1.07];
/** Every way to hand three jobs to three defenders. */
const ORDERS = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
];
/** For each spot, the other three from nearest to farthest. */
const NEIGHBORS = SPOTS.map((from, i) =>
  [0, 1, 2, 3].filter((j) => j !== i).sort((a, b) => flat(SPOTS[a], from) - flat(SPOTS[b], from)));

const tmp = new Vector3();
const from = new Vector3();
const to = new Vector3();
const jobs: Spot[] = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }];
const post: Spot = { x: 0, z: 0 };

/** Keep a point on the floor, a step in from the edge. */
const inX = (x: number) => clamp(x, 0.4 - SLAB.x, SLAB.x - 0.4);
const inZ = (z: number) => clamp(z, 0.2, SLAB.z1 - 0.5);

const gauss = () =>
  Math.sqrt(-2 * Math.log(Math.max(1e-7, 1 - Math.random()))) * Math.cos(2 * Math.PI * Math.random());

/**
 * Four attackers against three defenders. Somebody is always a step late,
 * so moving the ball is what makes a good shot appear.
 */
export class Game {
  readonly offense: Player[];
  readonly defense: Player[];
  readonly players: Player[];
  readonly ball: BallBody = { p: new Vector3(), v: new Vector3(), w: new Vector3(), above: false };

  phase: Phase = 'live';
  handler = 0;
  /** Who the camera should be behind. Moves to the receiver as the pass leaves. */
  focus = 0;
  time = 0;

  /** The live flick: power (1 is ideal) and sideways angle in radians. */
  readonly aim = { active: false, power: 0, side: 0 };

  private readonly carry = new Vector3();
  private carryFade = 0;
  private queuedPass = -1;
  private queuedShot: Flick | null = null;
  private readonly flight = {
    kind: 'chest' as PassKind,
    to: 0,
    auto: false,
    airborne: false,
    t: 0,
    time: 1,
    split: 1,
    start: new Vector3(),
    v0: new Vector3(),
    mid: new Vector3(),
    v1: new Vector3(),
    end: new Vector3(),
  };
  private readonly shot = { t: 0, live: false, scored: false, rebounder: -1, by: 0 };
  private outletIn = 0;
  /** How open the shooter was when they committed to the shot. */
  private look = 1;
  private caughtAt = -99;
  private scramble = 0;
  private stepDebt = 0;

  constructor(private readonly events: GameEvents = {}) {
    const make = (id: number, offense: boolean, at: Spot): Player => ({
      id, offense, x: at.x, z: at.z, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0,
      mode: offense ? 'ready' : 'stance', t: 0, size: SIZES[id], seed: id * 2.399,
      open: 1, role: id - SPOTS.length, mark: 0, react: 0, jumpIn: -1,
    });
    this.offense = SPOTS.map((spot, i) => make(i, true, spot));
    this.defense = [0, 1, 2].map((role) => make(SPOTS.length + role, false, this.assignment(role, 0, post)));
    this.players = [...this.offense, ...this.defense];
    this.offense[0].mode = 'dribble';
    for (const p of this.players) {
      const look = p.offense ? RIM : SPOTS[0];
      p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
    }
    this.holdPoint(this.offense[0], this.ball.p);
  }

  /** True while a flick makes sense: ball in hand, or on its way to the hands. */
  get canAim() {
    if (this.phase === 'pass') return !this.flight.auto || this.flight.airborne;
    return this.phase === 'live' && this.offense[this.handler].mode !== 'shoot';
  }

  // ---- Player intent ----

  pass(target: number) {
    if (this.phase === 'live') {
      const busy = this.queuedShot || this.offense[this.handler].mode === 'shoot';
      if (target !== this.handler && !busy) this.throwTo(target, false);
    } else {
      // Tapped early: move it straight on after the catch, or steer the kick-out.
      this.queuedPass = target;
      this.queuedShot = null;
    }
  }

  aimAt(power: number, side: number) {
    if (!this.canAim) return;
    this.aim.active = true;
    this.aim.power = power;
    this.aim.side = side;
  }

  cancelAim() {
    this.aim.active = false;
  }

  /** Let it go. A flick during a pass becomes a catch-and-shoot. */
  release() {
    if (!this.aim.active) return;
    this.aim.active = false;
    if (!this.canAim) return;
    this.queuedShot = { power: this.aim.power, side: this.aim.side };
    this.queuedPass = -1;
  }

  // ---- Frame ----

  update(dt: number) {
    this.time += dt;
    for (const p of this.players) p.t += dt;
    this.updateBall(dt);
    this.updateOffense(dt);
    this.updateDefense(dt);
    this.separate(dt);
    for (const p of this.offense) p.open += (this.openness(p) - p.open) * ease(9, dt);
  }

  /** How open a shooter is. A body in front counts for more than one trailing. */
  openness(p: Player) {
    let nearest = Infinity;
    const rx = RIM.x - p.x;
    const rz = RIM.z - p.z;
    const rl = Math.hypot(rx, rz) || 1;
    for (const d of this.defense) {
      const dist = flat(p, d) || 0.01;
      const facing = ((d.x - p.x) * rx + (d.z - p.z) * rz) / (dist * rl);
      nearest = Math.min(nearest, dist * (1.2 - 0.2 * facing));
    }
    return smoothstep(0.98, 1.85, nearest);
  }

  private setMode(p: Player, mode: Mode) {
    if (p.mode === mode) return;
    p.mode = mode;
    p.t = 0;
  }

  // ---- Ball in hand ----

  /** Where the ball sits for the current action, in world space. */
  private holdPoint(p: Player, out: Vector3) {
    let side = 0.15;
    let up = 1.06;
    let ahead = 0.33;
    if (p.mode === 'dribble') {
      side = 0.36;
      ahead = 0.27;
      up = BALL_R / p.size + 0.78 * Math.abs(Math.cos((p.t / DRIBBLE_PERIOD) * Math.PI));
    } else if (p.mode === 'catch') {
      side = 0.05;
      up = 1.25;
      ahead = 0.38;
    } else if (p.mode === 'gather') {
      const load = smoothstep(0, 0.2, p.t);
      const lift = this.aim.active ? clamp(this.aim.power, 0, 1) : 1;
      side = lerp(0.15, 0.1, load);
      up = lerp(1.06, lerp(1.2, 1.74, lift), load);
      ahead = lerp(0.33, 0.25, load);
    } else if (p.mode === 'shoot') {
      const k = smoothstep(0, RELEASE, p.t);
      side = 0.1;
      up = lerp(1.74, 2.2, k);
      ahead = lerp(0.25, 0.36, k);
    } else if (p.mode === 'pass') {
      side = 0;
      up = 1.3;
      ahead = lerp(0.2, 0.55, clamp(p.t / WINDUP, 0, 1));
    }
    return this.local(p, side, up, ahead, out);
  }

  /** A point relative to a player: to their right, up, and in front. */
  private local(p: Player, side: number, up: number, ahead: number, out: Vector3) {
    const s = Math.sin(p.yaw);
    const c = Math.cos(p.yaw);
    return out.set(
      p.x + (s * ahead - c * side) * p.size,
      p.y + up * p.size,
      p.z + (c * ahead + s * side) * p.size,
    );
  }

  /** Change what the ball-handler is doing without the ball popping between holds. */
  private regrip(p: Player, mode: Mode) {
    if (p.mode === mode) return;
    this.setMode(p, mode);
    this.carry.copy(this.ball.p).sub(this.holdPoint(p, tmp));
    this.carryFade = 1;
  }

  private carryBall(p: Player, dt: number) {
    const { ball } = this;
    this.carryFade *= Math.exp(-(p.mode === 'shoot' ? 26 : 15) * dt);
    this.holdPoint(p, ball.p).addScaledVector(this.carry, this.carryFade);
    ball.p.y = Math.max(ball.p.y, BALL_R);
    if (p.mode === 'dribble') {
      tmp.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw)).multiplyScalar(5);
      ball.w.lerp(tmp, ease(8, dt));
    } else {
      ball.w.multiplyScalar(Math.exp(-12 * dt));
    }
  }

  private updateBall(dt: number) {
    if (this.phase === 'live') this.updateHandler(dt);
    else if (this.phase === 'pass') this.updatePass(dt);
    else if (this.phase === 'shot') this.updateShot(dt);
    else {
      this.carryBall(this.offense[this.handler], dt);
      this.outletIn -= dt;
      if (this.outletIn <= 0) this.throwTo(this.outletTarget(), true);
    }
  }

  private updateHandler(dt: number) {
    const p = this.offense[this.handler];
    if (p.mode !== 'shoot' && (this.queuedShot || this.aim.active)) this.regrip(p, 'gather');

    if (p.mode === 'gather') {
      if (this.queuedShot && p.t >= GATHER) {
        this.regrip(p, 'shoot');
        this.look = this.openness(p);
        p.vy = 2.5;
        for (const d of this.defense) {
          const gap = flat(d, p);
          if (gap < 2.5) d.jumpIn = 0.1 + Math.random() * 0.1 + gap * 0.04;
        }
      } else if (!this.queuedShot && !this.aim.active) {
        this.regrip(p, 'hold');
      }
    } else if (p.mode === 'catch' && p.t > 0.24) {
      this.regrip(p, 'hold');
    } else if (p.mode === 'hold' && p.t > 0.7) {
      this.regrip(p, 'dribble');
    }

    this.carryBall(p, dt);
    if (p.mode === 'shoot' && p.t >= RELEASE) {
      this.launch(p);
    } else if (this.queuedPass >= 0 && p.t > 0.05) {
      const next = this.queuedPass;
      this.queuedPass = -1;
      this.pass(next);
    }
  }

  // ---- Passing ----

  /** Pick the pass a good passer would: direct, under the hands, or over the top. */
  private choosePass(a: Player, b: Player): PassKind {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len > 8.4) return 'lob';
    let kind: PassKind = 'chest';
    for (const d of this.defense) {
      const along = ((d.x - a.x) * dx + (d.z - a.z) * dz) / len;
      const off = Math.abs((d.x - a.x) * dz - (d.z - a.z) * dx) / len;
      if (along < 0.3 || along > len - 0.5 || off > 0.75) continue;
      if (along > 1.9) return 'lob';
      kind = 'bounce';
    }
    return kind;
  }

  private throwTo(target: number, auto: boolean) {
    const p = this.offense[this.handler];
    const f = this.flight;
    this.regrip(p, 'pass');
    this.setMode(this.offense[target], 'await');
    this.phase = 'pass';
    this.focus = target;
    this.aim.active = false;
    this.queuedPass = -1;
    this.queuedShot = null;
    f.kind = this.choosePass(p, this.offense[target]);
    f.to = target;
    f.auto = auto;
    f.airborne = false;
    if (!auto) this.events.pass?.();
  }

  private catchPoint(b: Player, out: Vector3) {
    const { start, kind } = this.flight;
    const dx = start.x - b.x;
    const dz = start.z - b.z;
    const len = Math.hypot(dx, dz) || 1;
    const up = kind === 'bounce' ? 1.02 : kind === 'lob' ? 1.5 : 1.3;
    return out.set(b.x + (dx / len) * 0.42, up * b.size, b.z + (dz / len) * 0.42);
  }

  private beginFlight(b: Player) {
    const f = this.flight;
    f.airborne = true;
    f.t = 0;
    f.start.copy(this.ball.p);
    this.catchPoint(b, f.end);
    const dist = flat(f.start, f.end);
    if (f.kind === 'bounce') {
      f.time = dist / 9.6 + 0.06;
      f.split = f.time * 0.6;
      f.mid.lerpVectors(f.start, f.end, 0.62).setY(BALL_R);
      solveTimed(f.start, f.mid, f.split, f.v0);
      solveTimed(f.mid, f.end, f.time - f.split, f.v1);
    } else {
      f.time = f.kind === 'lob' ? 0.42 + dist / 19 : dist / 12.4 + 0.04;
      f.split = Infinity;
      solveTimed(f.start, f.end, f.time, f.v0);
    }
    // Everyone on defense has to see it before they can move, and each quick swing
    // of the ball leaves them scrambling a little longer.
    this.scramble = this.time - this.caughtAt < 1.5 ? Math.min(this.scramble + 0.125, 0.25) : 0;
    for (const d of this.defense) {
      if (d.mark !== f.to) d.react = f.time * READ + 0.28 + Math.random() * 0.12 + (d.role === 0 ? 0.08 : 0) + this.scramble;
    }
  }

  private updatePass(dt: number) {
    const f = this.flight;
    const { ball } = this;
    const a = this.offense[this.handler];
    const b = this.offense[f.to];
    if (!f.airborne) {
      this.carryBall(a, dt);
      if (a.t < WINDUP) return;
      this.beginFlight(b);
    }

    f.t += dt;
    const second = f.t > f.split;
    const t = second ? f.t - f.split : f.t;
    const v = second ? f.v1 : f.v0;
    ball.p.copy(second ? f.mid : f.start).addScaledVector(v, t);
    ball.p.y -= 0.5 * G * t * t;
    ball.v.set(v.x, v.y - G * t, v.z);
    // The hands have drifted a little since the throw, so bend the path to meet them.
    const late = clamp(f.t / f.time, 0, 1);
    ball.p.addScaledVector(this.catchPoint(b, tmp).sub(f.end), late * late);
    // Backspin off the fingers, topspin once it has kicked off the floor.
    tmp.set(v.z, 0, -v.x).normalize().multiplyScalar(second ? 6 : -11);
    ball.w.lerp(tmp, ease(20, dt));

    if (f.t < f.time) return;
    this.handler = f.to;
    this.phase = 'live';
    this.caughtAt = f.auto ? -99 : this.time;
    this.regrip(b, 'catch');
    // The hands give a little with the ball.
    b.vx += v.x * 0.05;
    b.vz += v.z * 0.05;
  }

  private outletTarget() {
    if (this.queuedPass >= 0 && this.queuedPass !== this.handler) return this.queuedPass;
    let best = 0;
    let bestScore = -Infinity;
    for (const p of this.offense) {
      if (p.id === this.handler) continue;
      const settled = -0.3 * flat(p, SPOTS[p.id]);
      const score = this.openness(p) + settled + (p.id === this.shot.by ? 0.15 : 0) + Math.random() * 0.25;
      if (score > bestScore) {
        bestScore = score;
        best = p.id;
      }
    }
    return best;
  }

  // ---- Shooting ----

  /**
   * Turn a flick into a landing point around the ring. Being open widens the
   * forgiving middle; a hand in the face shrinks it.
   */
  private landing(p: Player, flick: Flick, open: number, out: Vector3) {
    const dist = flat(p, RIM) || 1;
    const fx = (RIM.x - p.x) / dist;
    const fz = (RIM.z - p.z) / dist;
    const miss = (v: number, soft: number, near: number, far: number) =>
      Math.sign(v) * (Math.min(Math.abs(v) / soft, 1) * near + Math.max(0, Math.abs(v) - soft) * far);
    // Long flicks are eased so a confident swipe does not sail over the backboard.
    const power = flick.power > 1 ? (flick.power - 1) * 0.62 : flick.power - 1;
    const long = clamp(miss(power, lerp(0.07, 0.21, open), 0.055, 2.1), -2.6, 1.1);
    const wide = clamp(miss(flick.side, lerp(0.05, 0.16, open), 0.045, 2.2), -2, 2);
    return out.set(RIM.x + fx * long - fz * wide, RIM.y, RIM.z + fz * long + fx * wide);
  }

  /** The path the current flick would take, sampled over the first `span` of its flight. */
  preview(span: number, out: Vector3[]) {
    const p = this.offense[this.handler];
    this.local(p, 0.1, 2.2, 0.36, from).y += 0.3;
    const time = solveArc(from, this.landing(p, this.aim, p.open, to), SHOT_RISE, tmp);
    out.forEach((point, i) => {
      const t = ((i + 1) / out.length) * span * time;
      point.copy(from).addScaledVector(tmp, t);
      point.y -= 0.5 * G * t * t;
    });
  }

  private launch(p: Player) {
    const { ball } = this;
    const flick = this.queuedShot ?? { power: 1, side: 0 };
    this.queuedShot = null;
    // Mostly the look they saw when they went up, partly the hand that arrived since.
    const open = lerp(this.openness(p), this.look, 0.6);
    const pressure = (1 - open) ** 1.2;
    this.landing(p, flick, open, to);
    to.x += gauss() * 0.24 * pressure;
    to.z += gauss() * 0.24 * pressure;
    solveArc(ball.p, to, SHOT_RISE + pressure * 0.2, ball.v);
    ball.w.set(ball.v.z, 0, -ball.v.x).normalize().multiplyScalar(-15);
    this.phase = 'shot';
    this.focus = p.id;
    this.setMode(p, 'follow');
    this.stepDebt = 0;
    Object.assign(this.shot, { t: 0, live: true, scored: false, rebounder: -1, by: p.id });
    this.events.shot?.();
  }

  private updateShot(dt: number) {
    const { ball, shot } = this;
    shot.t += dt;
    this.stepDebt += dt;
    while (this.stepDebt >= STEP) {
      this.stepDebt -= STEP;
      if (stepBall(ball)) {
        shot.scored = true;
        shot.live = false;
      }
      // Checked every step, so a quick release cannot skip past a raised hand.
      if (shot.t < 0.4) this.checkTip();
    }
    if (shot.t > 2.6 || (shot.t > 0.35 && ball.p.y < 1.4)) shot.live = false;
    // A ball balanced between iron and glass needs a nudge.
    if (shot.t > 2.4 && ball.p.y > 2.6 && ball.v.lengthSq() < 0.6) {
      ball.v.set((Math.random() - 0.5) * 1.5, 1.2, 1.6);
    }

    if (shot.rebounder < 0 && shot.t > 0.3) {
      let best = Infinity;
      for (const p of this.offense) {
        const d = flat(p, RIM) + (p.id === shot.by ? 2.5 : 0) + Math.random();
        if (d < best) {
          best = d;
          shot.rebounder = p.id;
        }
      }
    }
    if (shot.rebounder < 0 || shot.live) return;
    const r = this.offense[shot.rebounder];
    this.setMode(r, 'rebound');
    // Nobody chases it out of bounds. Once it lands out there, it gets tossed back in.
    const floor = groundAt(ball.p.x, ball.p.z);
    if ((floor < 0 || ball.p.z < -0.3) && ball.v.y <= 0 && ball.p.y < floor + BALL_R + 0.1) {
      to.set(inX(ball.p.x), 1.2, inZ(ball.p.z));
      solveTimed(ball.p, to, 0.45 + flat(ball.p, to) * 0.06, ball.v);
    }
    // Reach grows if the ball gets away, so play always comes back around.
    const reach = 0.72 + Math.max(0, shot.t - 4) * 1.5;
    if (flat(r, ball.p) > reach || ball.p.y > (shot.scored ? 1.7 : 2.1)) return;
    this.handler = r.id;
    this.phase = 'outlet';
    this.outletIn = 0.3;
    this.regrip(r, 'catch');
    const shooter = this.offense[shot.by];
    if (shooter !== r) this.setMode(shooter, 'ready');
    // The defense collapses on the rebound, which is what frees the kick-out.
    for (const d of this.defense) d.react = 0.1;
  }

  /** A contesting hand that actually meets the ball knocks it down. */
  private checkTip() {
    const { ball } = this;
    for (const d of this.defense) {
      if (d.mode !== 'contest') continue;
      this.local(d, 0.08, 2.2, 0.3, tmp);
      if (tmp.distanceTo(ball.p) > BALL_R + 0.1) continue;
      tmp.subVectors(ball.p, tmp).normalize();
      ball.v.multiplyScalar(0.3).addScaledVector(tmp, 1.6);
      ball.v.y = Math.min(ball.v.y, 1.4);
      ball.w.multiplyScalar(-0.4);
      this.setMode(d, 'stance');
    }
  }

  // ---- Movement ----

  private move(p: Player, tx: number, tz: number, top: number, accel: number, dt: number) {
    const dx = tx - p.x;
    const dz = tz - p.z;
    const dist = Math.hypot(dx, dz);
    const pace = dist < 0.04 ? 0 : Math.min(top, dist * 3.6) / dist;
    let ax = dx * pace - p.vx;
    let az = dz * pace - p.vz;
    const need = Math.hypot(ax, az);
    // No pushing off the floor while in the air.
    const limit = (p.y > 0 ? 0.6 : accel) * dt;
    if (need > limit) {
      ax *= limit / need;
      az *= limit / need;
    }
    p.vx += ax;
    p.vz += az;
    p.x += p.vx * dt;
    p.z += p.vz * dt;

    if (p.vy !== 0 || p.y > 0) {
      p.y += p.vy * dt;
      p.vy -= G * dt;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
      }
    }
  }

  private turn(p: Player, x: number, z: number, rate: number, dt: number) {
    if (Math.hypot(x - p.x, z - p.z) < 0.15) return;
    p.yaw += angleDelta(p.yaw, Math.atan2(x - p.x, z - p.z)) * ease(rate, dt);
  }

  private updateOffense(dt: number) {
    const { ball, shot } = this;
    for (const p of this.offense) {
      const home = SPOTS[p.id];

      if (this.phase === 'shot' && p.id === shot.rebounder) {
        // Crash to the front of the rim, then go and get it.
        const tx = shot.live ? (p.x > 0 ? 0.8 : -0.8) : ball.p.x + ball.v.x * 0.25;
        const tz = shot.live ? 3.1 : ball.p.z + ball.v.z * 0.25;
        this.move(p, inX(tx), inZ(tz), 5.4, 17, dt);
        this.turn(p, ball.p.x, ball.p.z, 9, dt);
        continue;
      }

      if (p.id === this.handler && this.phase !== 'shot') {
        const drift = p.mode === 'dribble' && flat(p, home) < 1.2 ? 0.25 : 0;
        this.move(p, lerp(p.x, home.x, drift), lerp(p.z, home.z, drift), 1, 16, dt);
        if (p.mode === 'pass') {
          const target = this.offense[this.flight.to];
          this.turn(p, target.x, target.z, 24, dt);
        } else if (this.phase === 'outlet') this.turn(p, 0, 7, 11, dt);
        else this.turn(p, RIM.x, RIM.z, 14, dt);
        continue;
      }

      if (p.mode === 'follow') {
        this.move(p, p.x, p.z, 0, 12, dt);
        this.turn(p, RIM.x, RIM.z, 14, dt);
        if (p.t > 1.15) this.setMode(p, 'ready');
        continue;
      }
      if (p.mode === 'pass') {
        this.move(p, p.x, p.z, 0, 12, dt);
        this.turn(p, ball.p.x, ball.p.z, 10, dt);
        if (p.t > 0.4) this.setMode(p, 'ready');
        continue;
      }
      if (p.mode === 'await') {
        this.move(p, p.x, p.z, 0, 9, dt);
        this.turn(p, ball.p.x, ball.p.z, 10, dt);
        continue;
      }
      if (p.mode !== 'ready') this.setMode(p, 'ready');

      // Off the ball: hold the spacing and slide away from whoever is lurking.
      let tx = home.x + Math.sin(this.time * 0.5 + p.seed) * 0.28;
      let tz = home.z + Math.cos(this.time * 0.41 + p.seed * 1.7) * 0.28;
      for (const d of this.defense) {
        const dist = flat(d, p);
        if (dist < 2.6 && dist > 0.01) {
          tx += ((p.x - d.x) / dist) * (2.6 - dist) * 0.35;
          tz += ((p.z - d.z) / dist) * (2.6 - dist) * 0.35;
        }
      }
      tx = clamp(tx, 0.5 - SLAB.x, SLAB.x - 0.5);
      tz = clamp(tz, 0.4, SLAB.z1 - 0.7);
      const far = flat(p, home) > 1.4;
      this.move(p, tx, tz, far ? 4.4 : 1.3, far ? 13 : 5, dt);
      this.turn(p, lerp(RIM.x, ball.p.x, 0.7), lerp(RIM.z, ball.p.z, 0.7), 8, dt);
    }
  }

  // ---- Defense ----

  /** Where each job stands when `anchor` has the ball: on it, one pass away, or splitting the weak side. */
  private assignment(role: number, anchor: number, out: Spot): Spot {
    const ball = this.offense[anchor];
    if (role === 0) {
      const len = flat(ball, RIM) || 1;
      const gap = Math.min(1.02, len * 0.6) / len;
      out.x = lerp(ball.x, RIM.x, gap);
      out.z = lerp(ball.z, RIM.z, gap);
      return out;
    }
    // One covers the nearest man, the other splits the two farther away.
    const a = this.offense[NEIGHBORS[anchor][role - 1]];
    const b = role === 1 ? a : this.offense[NEIGHBORS[anchor][2]];
    // Sag from the man toward the paint, then shade toward the ball.
    const sag = role === 1 ? 0.42 : 0.5;
    const front = role === 1 ? 0.8 : 1.2;
    out.x = lerp(lerp((a.x + b.x) / 2, RIM.x, sag), ball.x, 0.12);
    out.z = lerp(lerp((a.z + b.z) / 2, RIM.z + front, sag), ball.z, 0.12);
    return out;
  }

  /** Give each defender the job that costs the group the least running. */
  private rotate(anchor: number, dt: number) {
    // Until somebody has noticed the ball move, nothing changes.
    let ready = false;
    for (const d of this.defense) {
      d.react -= dt;
      ready ||= d.react <= 0;
    }
    if (!ready) return;

    for (let role = 0; role < 3; role++) this.assignment(role, anchor, jobs[role]);
    let best = ORDERS[0];
    let bestCost = Infinity;
    for (const order of ORDERS) {
      let cost = 0;
      for (let i = 0; i < 3; i++) {
        const d = this.defense[i];
        const role = order[i];
        cost += flat(d, jobs[role]) * (role === 0 ? 1.8 : 1);
        if (d.role === role && d.mark === anchor) cost -= 0.7;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = order;
      }
    }
    for (let i = 0; i < 3; i++) {
      const d = this.defense[i];
      if (d.react > 0) continue;
      d.role = best[i];
      d.mark = anchor;
    }
  }

  private updateDefense(dt: number) {
    const { ball } = this;
    const shot = this.phase === 'shot';
    const seen = this.phase === 'pass' && this.flight.airborne ? this.flight.to : this.handler;
    if (!shot) this.rotate(seen, dt);

    for (const d of this.defense) {
      const man = this.offense[d.mark];
      if (d.jumpIn >= 0) {
        d.jumpIn -= dt;
        if (d.jumpIn < 0 && d.y === 0) {
          this.setMode(d, 'contest');
          d.vy = 2.95;
          // Lunge at the shooter, but leave landing room.
          const shooter = this.offense[this.handler];
          const gap = flat(d, shooter) || 1;
          const lunge = clamp((gap - 0.72) * 2.2, 0, 2.4) / gap;
          d.vx = (shooter.x - d.x) * lunge;
          d.vz = (shooter.z - d.z) * lunge;
        }
      }
      if (d.mode === 'contest') {
        this.move(d, d.x, d.z, 0, 8, dt);
        this.turn(d, man.x, man.z, 12, dt);
        if (d.y === 0 && d.t > 0.15) this.setMode(d, 'stance');
        continue;
      }
      if (shot) {
        // Turn, find the ball, and drift into the paint.
        const lane = (d.id - 5) * 1.15;
        this.setMode(d, 'stance');
        this.move(d, lane, RIM.z + 1.5 + Math.abs(lane) * 0.3, 2.5, 8, dt);
        this.turn(d, ball.p.x, ball.p.z, 6, dt);
        continue;
      }

      const spot = this.assignment(d.role, d.mark, post);
      const gap = flat(d, spot);
      const onBall = d.role === 0;
      // Sprint the first part of a closeout, then chop down so as not to fly by.
      const top = onBall && gap > 1.1 ? 2.95 : 1.9;
      const sway = onBall && gap < 0.5 ? Math.sin(this.time * 1.9 + d.seed) * 0.13 : 0;
      this.setMode(d, onBall && gap > 0.55 && flat(d, man) < 3.4 ? 'closeout' : 'stance');
      this.move(d, spot.x + Math.cos(d.yaw) * sway, spot.z - Math.sin(d.yaw) * sway, top, 4.2, dt);
      if (onBall) this.turn(d, man.x, man.z, 12, dt);
      else this.turn(d, ball.p.x, ball.p.z, 7, dt);
    }
  }

  /** Bodies do not overlap. The ball-handler holds their ground. */
  private separate(dt: number) {
    const all = this.players;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const d = flat(a, b);
        if (d > 0.68 || d < 1e-4) continue;
        const push = ((0.68 - d) / d) * ease(14, dt);
        const share = a.id === this.handler ? 0 : b.id === this.handler ? 1 : 0.5;
        const dx = (b.x - a.x) * push;
        const dz = (b.z - a.z) * push;
        a.x -= dx * share;
        a.z -= dz * share;
        b.x += dx * (1 - share);
        b.z += dz * (1 - share);
      }
    }
  }
}
