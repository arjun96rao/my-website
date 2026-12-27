// Two-on-two volleyball, side view, in metres and seconds. No DOM and no
// drawing in here, so the whole game can run headless.
//
// Every touch is earned the same way by all four players: be close enough to
// the ball at the right moment. Where the ball goes next depends on how far off
// that touch was. Nothing nudges a ball in flight.

export const DT = 1 / 120;
export const COURT = 4.2;
export const NET = 2.3;
export const R = 0.15;

const G = 8.6;
const MAGNUS = 0.021;
const BODY_G = 10.5;
export const JUMP = 0.95;
const JUMP_V = Math.sqrt(2 * BODY_G * JUMP);
const LOAD = 0.1;
const REACH = 2.25;
const HANDS = 2.12;
const PLATFORM = 0.82;
const HIT_R = 0.56;
const CLEAN = 0.86;
const AWAKE = 5;
const SERVE_X = COURT + 0.38;

export type Side = -1 | 1;
export type Kind = 'dig' | 'dive' | 'set' | 'spike' | 'block' | 'free' | 'body' | 'serve';
type Move = 'ground' | 'load' | 'air' | 'land' | 'dive' | 'down';
export type Mood = 'ready' | 'relaxed' | 'mine' | 'yours' | 'leave' | 'setter' | 'approach' | 'cover' | 'serving' | 'won' | 'lost';

export interface Ball { x: number; y: number; vx: number; vy: number; w: number; a: number }
interface Sample { x: number; y: number }
type Fall = Sample & { t: number };
interface Foreseen { kind: Kind; eta: number; x: number; y: number }

export interface Player {
  id: number;
  side: Side;
  /** Forward: the direction of the net. */
  dir: Side;
  human: boolean;
  x: number; y: number; vx: number; vy: number;
  px: number; py: number;
  move: Move;
  /** Time spent in the current move. */
  t: number;
  diveDir: number;
  swung: boolean;
  goal: number;
  mood: Mood;
  /** The touch this player is about to make, so the body can prepare for it. */
  next: Foreseen | null;
  act: Kind | null;
  actT: number;
  /** Which flight of the ball this player has read, and how well. */
  seen: number;
  wake: number;
  err: number;
  errT: number;
  offset: number;
  mine: boolean;
}

export type GameEvent =
  | { type: 'touch'; kind: Kind; player: Player; quality: number; clean: boolean; x: number; y: number; speed: number }
  | { type: 'net'; x: number; y: number; push: number }
  | { type: 'floor'; x: number; y: number; speed: number; live: boolean }
  | { type: 'point'; winner: Side; kill: boolean; touches: number; crossings: number; reason: 'floor' | 'out' };

export type Phase = 'ready' | 'toss' | 'live' | 'dead' | 'return';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Advances the ball one step. Returns how hard it brushed the net, if it did. */
function fly(b: Ball): number {
  const ax = -MAGNUS * b.w * b.vy;
  const ay = -G + MAGNUS * b.w * b.vx;
  const from = b.x;
  b.vx += ax * DT;
  b.vy += ay * DT;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.a += b.w * DT;
  if (Math.abs(b.x) > R && from * b.x > 0) return 0;
  if (b.y >= NET) {
    // The tape is a point the ball can roll over.
    const d = Math.hypot(b.x, b.y - NET);
    if (d >= R || d === 0) return 0;
    const nx = b.x / d;
    const ny = (b.y - NET) / d;
    const vn = b.vx * nx + b.vy * ny;
    b.x = nx * R;
    b.y = NET + ny * R;
    if (vn >= 0) return 0;
    const push = b.vx;
    b.vx -= 1.4 * vn * nx;
    b.vy -= 1.4 * vn * ny;
    b.vx *= 0.8;
    b.w *= 0.5;
    return push * 0.6;
  }
  const s = from < 0 ? -1 : 1;
  b.x = s * R;
  if (b.vx * s >= 0) return 0;
  const push = b.vx;
  b.vx *= -0.16;
  b.vy *= 0.7;
  b.w *= -0.3;
  return push;
}

export class Sim {
  time = 0;
  phase: Phase = 'ready';
  phaseT = 0;
  ball: Ball = { x: SERVE_X, y: 1.1, vx: 0, vy: 0, w: 0, a: 0 };
  /** The ball one step ago, for interpolated drawing. */
  was = { x: SERVE_X, y: 1.1, a: 0 };
  players: Player[];
  server: Player;
  events: GameEvent[] = [];
  /** Who touched the ball on the current possession, in order. */
  touches: Player[] = [];
  poss: Side = 1;
  crossings = 0;
  rallies = 0;
  private met = false;
  /** Rises as the visitor wins points, and only sharpens the opponents. */
  heat = 0;
  /** The coming flight of the ball, one sample per step. */
  private path: Sample[] = [];
  private pathI = 0;
  private flight = 0;
  private rnd: () => number;
  private lastInput = -Infinity;
  private targetX: number | null = null;
  private steer = 0;
  private jumpAt = -Infinity;
  private lastAttack: { side: Side; touches: number } | null = null;
  private returnFrom = { x: 0, y: 0 };
  private winner: Side = 1;
  private oppServer = 0;

  constructor(seed = Math.floor(Math.random() * 2 ** 31)) {
    let s = seed >>> 0;
    this.rnd = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const make = (id: number, side: Side, x: number, human = false): Player => ({
      id, side, dir: -side as Side, human, x, y: 0, vx: 0, vy: 0, px: x, py: 0,
      move: 'ground', t: 0, diveDir: 1, swung: false, goal: x, mood: 'ready', next: null,
      act: null, actT: 9, seen: -1, wake: 0, err: 0, errT: 0, offset: 0, mine: false,
    });
    this.players = [make(0, -1, -2.9, true), make(1, -1, -1.4), make(2, 1, 1.7), make(3, 1, SERVE_X)];
    this.server = this.players[3];
    this.server.mood = 'serving';
  }

  get human() { return this.players[0]; }
  get mate() { return this.players[1]; }
  /** False once the visitor has let go of the controls for a while. */
  get awake() { return this.time - this.lastInput < AWAKE; }

  /** How sharp the opponents are. Long rallies make them bolder too, so none go on forever. */
  private get edge() { return Math.min(1, this.heat + this.crossings * 0.04); }

  /** Stand here (pointer and touch). */
  aimAt(x: number) {
    this.targetX = clamp(x, -COURT - 0.6, -0.3);
    this.lastInput = this.time;
  }
  get goalX() { return this.targetX ?? this.human.x; }
  /** Walk left or right for as long as this is held (keys). */
  hold(dir: number) {
    this.steer = dir;
    this.targetX = null;
    this.lastInput = this.time;
  }
  press() {
    this.jumpAt = this.time;
    this.lastInput = this.time;
  }

  step() {
    this.time += DT;
    this.phaseT += DT;
    if (this.steer) this.lastInput = this.time;
    this.was = { x: this.ball.x, y: this.ball.y, a: this.ball.a };
    for (const p of this.players) {
      p.px = p.x;
      p.py = p.y;
      p.t += DT;
      p.actT += DT;
      if (p.human) this.steerHuman(p);
      else this.think(p);
      this.moveBody(p);
    }
    if (this.phase === 'live') this.live();
    else if (this.phase === 'toss') this.toss();
    else this.between();
    for (const p of this.players) p.next = this.foresee(p);
  }

  // ---- Between rallies ----------------------------------------------------

  private go(phase: Phase) {
    this.phase = phase;
    this.phaseT = 0;
  }

  private between() {
    const b = this.ball;
    if (this.phase === 'dead') {
      b.vy -= G * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.a += b.w * DT;
      if (b.y < R) {
        const hard = b.vy < -0.9;
        if (hard) this.events.push({ type: 'floor', x: b.x, y: 0, speed: -b.vy, live: false });
        b.y = R;
        b.vy = hard ? -b.vy * 0.6 : 0;
        b.vx *= hard ? 0.86 : 0.985;
        b.w = -b.vx / R;
      }
      if (this.phaseT > 0.85) {
        this.returnFrom = { x: b.x, y: b.y };
        // As in the real game, whoever won the rally serves the next one.
        this.server = this.winner === -1 ? this.mate : this.players[2 + (this.oppServer++ % 2)];
        this.go('return');
      }
      return;
    }
    const s = this.server;
    const hand = { x: s.x + s.dir * 0.3, y: 1.12 };
    if (this.phase === 'return') {
      // The ball is rolled back to the server, who scoops it up.
      const u = clamp(this.phaseT / (0.65 + 0.045 * Math.abs(this.returnFrom.x - s.x)), 0, 1);
      const x = lerp(this.returnFrom.x, hand.x, smooth(ramp(u, 0, 0.82)));
      const drop = Math.max(0, 1 - u * 4) ** 2;
      b.a -= (x - b.x) / R;
      b.x = x;
      b.y = lerp(R + (this.returnFrom.y - R) * drop, hand.y, smooth(ramp(u, 0.76, 1)));
      if (u >= 1) this.go('ready');
      return;
    }
    b.x = hand.x;
    b.y = hand.y;
    b.vx = b.vy = b.w = 0;
    const settled = Math.abs(s.x - s.goal) < 0.12 && s.move === 'ground';
    if (this.phaseT > (this.rallies ? 0.4 : 1.2) && (settled || this.phaseT > 2.5)) {
      b.vy = Math.sqrt(2 * G * (3.1 - b.y));
      b.w = 2 * s.dir;
      this.go('toss');
    }
  }

  private toss() {
    const b = this.ball;
    const s = this.server;
    b.vy -= G * DT;
    b.y += b.vy * DT;
    b.a += b.w * DT;
    if (b.vy > 0 || b.y > 2.5) return;
    this.rallies++;
    this.crossings = 0;
    this.lastAttack = null;
    this.touches = [];
    this.poss = s.side;
    // Until the visitor has played a ball, serves float to wherever they are.
    const foes = this.players.filter((p) => p.side !== s.side);
    const depth = !this.met
      ? clamp(Math.abs(this.human.x) - 0.2, 1.6, 3.4)
      : clamp(Math.abs(foes[this.rnd() < 0.62 ? 0 : 1].x) + this.gauss() * 0.55, 1.3, 3.75);
    const apex = s.side === 1 ? lerp(4, 3.35, this.heat) + this.rnd() * 0.2 : 3.8;
    this.go('live');
    this.send(s, 'serve', 1, this.lob(-s.side * depth, PLATFORM, apex), -s.dir * 2);
  }

  // ---- The rally ----------------------------------------------------------

  private live() {
    const b = this.ball;
    const from = b.x;
    const push = fly(b);
    this.pathI++;
    if (push) this.events.push({ type: 'net', x: b.x, y: b.y, push });
    if (from * b.x < 0) {
      this.poss = b.x < 0 ? -1 : 1;
      this.touches = [];
      this.crossings++;
    }
    if (b.y <= R) return this.floor();
    for (const p of this.players) if (this.tryTouch(p)) return;
  }

  private floor() {
    const b = this.ball;
    const inside = Math.abs(b.x) <= COURT + R * 0.6;
    const side = (b.x < 0 ? -1 : 1) as Side;
    // With no touch on this side yet, the ball still belongs to whoever sent it.
    const last = (this.touches.length || !this.crossings ? this.poss : -this.poss) as Side;
    const winner = (inside ? -side : -last) as Side;
    const kill = !!this.lastAttack && this.lastAttack.side === winner;
    this.events.push({ type: 'floor', x: b.x, y: 0, speed: -b.vy, live: true });
    this.events.push({
      type: 'point', winner, kill, crossings: this.crossings, reason: inside ? 'floor' : 'out',
      touches: this.lastAttack?.touches ?? 0,
    });
    this.winner = winner;
    this.heat = clamp(this.heat - winner * 0.14, 0, 1);
    b.y = R;
    b.vy = Math.min(-b.vy * 0.6, 3.4);
    b.vx *= 0.62;
    b.w = -b.vx / R;
    for (const p of this.players) p.mood = p.side === winner ? 'won' : 'lost';
    this.go('dead');
  }

  /** Touches used so far by a side. A serve still in the air counts as all of them. */
  private used(side: Side) {
    if (this.poss !== side) return 0;
    return this.crossings ? this.touches.length : 3;
  }

  private canTouch(p: Player) {
    const n = this.used(p.side);
    if (n >= 3 || (n > 0 && this.touches[n - 1] === p)) return false;
    // A partner's pass has to leave their hands before it can be played.
    if (n > 0 && (this.pathI * DT < 0.2 || (this.ball.vy > 0 && p.move !== 'air'))) return false;
    if (this.ball.x * p.dir > 0.08) return false;
    return p.human ? this.awake : p.mine;
  }

  /** How the ball could be played from here, if at all. `d` is 0 at the sweet spot, 1 at full stretch. */
  private zone(p: Player, b: Sample, x: number, y: number): { kind: Kind; d: number; ox: number } | null {
    const ox = (b.x - x) * p.dir;
    if (p.move === 'air') {
      const d = Math.hypot(ox - 0.2, b.y - (y + REACH)) / HIT_R;
      return !p.swung && d < 1 ? { kind: 'spike', d, ox: ox - 0.2 } : null;
    }
    if (p.move === 'dive') {
      const dx = (b.x - x) * p.diveDir - 0.7;
      const d = Math.hypot(dx, b.y - 0.3) / (0.46 - (p.human ? 0.1 : 0.28) * this.pace);
      return d < 1 ? { kind: 'dive', d, ox: dx * p.diveDir * p.dir } : null;
    }
    if (p.move !== 'ground' && !(p.move === 'land' && p.t > 0.1)) return null;
    if (this.used(p.side) > 0) {
      const d = Math.hypot(ox - 0.12, b.y - HANDS) / 0.42;
      if (d < 1) return { kind: 'set', d, ox: ox - 0.12 };
    }
    // A hard-driven ball leaves less room for a bad position.
    const tight = 1 - (p.human ? 0.35 : 0.72) * this.pace;
    const d = Math.hypot(ox - clamp(ox, 0.25 - 0.2 * tight, 0.25 + 0.25 * tight), b.y - PLATFORM) / (0.42 * tight);
    return d < 1 ? { kind: 'dig', d, ox: ox - 0.25 } : null;
  }

  /** 0 for a ball you can take your time over, 1 for one hit flat out. */
  private get pace() { return ramp(Math.hypot(this.ball.vx, this.ball.vy), 6.5, 14); }

  private tryTouch(p: Player): boolean {
    if (p.human && !this.awake) return this.bounceOff(p);
    if (!this.canTouch(p)) return false;
    const now = this.zone(p, this.ball, p.x, p.y);
    if (!now) return false;
    // Play it at the closest moment, not on the first graze.
    const soon = this.path[this.pathI + 1];
    if (soon && soon.y > R + 0.02) {
      const then = this.zone(p, soon, p.x + p.vx * DT, p.y + p.vy * DT);
      if (then && then.kind === now.kind && then.d < now.d) return false;
    }
    if (now.kind === 'spike') this.attack(p, now.d, now.ox);
    else this.play(p, now.kind, now.ox);
    return true;
  }

  /** A touch from the floor: a pass, a set, or a free ball over the net. */
  private play(p: Player, how: Kind, ox: number) {
    const b = this.ball;
    const n = this.used(p.side);
    const diving = how === 'dive';
    const partner = this.partner(p);
    const e = (Math.sign(ox) * Math.max(0, Math.abs(ox) - (diving ? 0 : 0.14))) / 0.45;
    const still = 1 - 0.3 * ramp(Math.abs(p.vx), 1, 4.6);
    const pace = this.pace;
    const quality = clamp((1 - 0.6 * Math.abs(e)) * still * (1 - 0.35 * pace) * (diving ? 0.55 : 1), 0, 1);
    let v: { vx: number; vy: number };
    let kind = how;
    let slip = 1;
    if (n === 2) {
      if (!diving) kind = 'free';
      v = this.lob(p.dir * 2.9, R, Math.max(3.7, b.y + 1.2));
      slip = 1.1;
    } else if (n === 1) {
      // Put it where the partner can reach it, a little off the net, and
      // higher if they have ground to make up.
      const far = Math.abs(partner.x - p.side * 0.95);
      const spot = clamp(lerp(0.8, Math.abs(partner.x) - 0.2, 0.2), 0.75, 1.7);
      const busy = partner.move === 'dive' || partner.move === 'down' ? 0.35 : 0;
      v = this.lob(p.side * spot, 3.1, (how === 'set' ? 4.05 : 4.2) + clamp(far - 2, 0, 1.5) * 0.2 + busy);
      slip = how === 'set' ? 0.45 : 0.75;
    } else {
      v = this.lob(p.side * 1.35, HANDS, diving ? 3.3 : 3.75);
    }
    slip *= 1 + 1.1 * pace;
    const wild = diving ? 1.5 + pace : 1;
    v.vx += p.dir * e * 1.15 * slip * wild + p.vx * (how === 'set' ? 0.08 : 0.16);
    v.vy *= 1 - 0.16 * Math.abs(e) * wild - 0.1 * pace;
    // Pace that is not absorbed comes off the arms.
    v.vx += b.vx * 0.12 * pace * (0.4 + Math.abs(e)) * (p.human ? 1 : 1.6);
    this.send(p, kind, quality, v, -p.dir * (how === 'set' ? 2.5 : 4 + 5 * Math.abs(e)));
  }

  /** A touch from the air. Height and distance from the sweet spot decide it all. */
  private attack(p: Player, d: number, ox: number) {
    const b = this.ball;
    const n = this.used(p.side);
    const high = ramp(p.y / JUMP, 0.5, 1);
    const q = clamp((1 - 0.5 * d * d) * (0.15 + 0.85 * high), 0, 1);
    p.swung = true;
    if (n === 0 && Math.hypot(b.vx, b.vy) > 5.5) {
      // Meeting an attack in the air only takes the sting out of it.
      this.send(p, 'block', q, { vx: -p.dir * (0.7 + 1.1 * d), vy: 3.6 + 1.6 * q }, p.dir * 4);
      return;
    }
    const top = p.human ? 15.5 : lerp(9.8, 13.6, p.side === 1 ? this.edge : 0.6);
    let speed = lerp(6, top, q ** 3.5);
    const w = -p.dir * lerp(5, 27, q);
    let v: { vx: number; vy: number };
    if (p.human) {
      let slope = 0;
      // Hit down as steeply as the net allows, slower if that would sail long.
      for (let i = 0; i < 16; i++) {
        slope = this.steepest(speed, w) - 0.4 * (1 - q) - 0.02 * p.vx * p.dir;
        if (this.depth(p, speed, slope, w) < 3.55) break;
        speed *= 0.94;
      }
      // Too far in front goes down into the net, too far behind goes long,
      // and a very late swing drags the ball down.
      slope += Math.max(0, ox - 0.24) * 0.75 - Math.max(0, -ox - 0.2) * 0.8;
      if (q < 0.3) slope += (0.3 - q) * 0.45;
      v = this.along(p, speed, slope);
    } else {
      const foes = this.players.filter((o) => o.side !== p.side);
      const gap = (Math.abs(foes[0].x) + Math.abs(foes[1].x)) / 2;
      const r = this.rnd();
      const at = clamp((r < 0.55 ? gap : 1.5 + this.rnd() * 2.2) + this.gauss() * 0.4, 1.1, 3.65);
      if (q < 0.45 || r > (p.side === 1 ? 0.8 : 0.9)) {
        v = this.lob(p.dir * (at + this.gauss() * 0.15), R, Math.max(b.y + 0.3, 3.3));
      } else {
        const most = this.steepest(speed, w);
        let lo = most - 1.1;
        let hi = most;
        for (let i = 0; i < 9; i++) {
          const m = (lo + hi) / 2;
          if (this.depth(p, speed, m, w) > at) lo = m;
          else hi = m;
        }
        v = this.along(p, speed, hi + this.gauss() * (0.025 + 0.05 * (1 - q) + 0.008 * Math.max(0, this.crossings - 6)));
      }
    }
    this.lastAttack = { side: p.side, touches: n + 1 };
    this.send(p, 'spike', q, v, w, q > CLEAN);
  }

  private along(p: Player, speed: number, slope: number) {
    const c = speed / Math.hypot(1, slope);
    return { vx: p.dir * c, vy: -slope * c };
  }

  /** The steepest downward slope that still clears the tape from here. */
  private steepest(speed: number, w: number) {
    const b = this.ball;
    const D = Math.max(0.12, Math.abs(b.x));
    const c = speed * 0.93;
    const drop = ((G + MAGNUS * Math.abs(w) * c) * D) / (2 * c * c);
    return clamp((b.y - NET - R - 0.06) / D - drop, -1.4, 0.72);
  }

  /** How far past the net a hit like this would land. */
  private depth(p: Player, speed: number, slope: number, w: number) {
    const b = { ...this.ball, ...this.along(p, speed, slope), w };
    for (let i = 0; i < 400 && b.y > R; i++) fly(b);
    return b.x * p.dir;
  }

  /** The throw that peaks at `apex` and falls through (x, y). */
  private lob(x: number, y: number, apex: number) {
    const b = this.ball;
    const top = Math.max(apex, b.y + 0.15);
    const vy = Math.sqrt(2 * G * (top - b.y));
    return { vx: (x - b.x) / (vy / G + Math.sqrt((2 * (top - y)) / G)), vy };
  }

  /** Nobody is steering, so the ball just bounces off whoever is in the way. */
  private bounceOff(p: Player): boolean {
    const b = this.ball;
    if (this.used(p.side) && this.touches[this.touches.length - 1] === p) return false;
    const cy = clamp(b.y, p.y + 0.8, p.y + 1.68);
    const d = Math.hypot(b.x - p.x, b.y - cy);
    if (d > R + 0.14 || d === 0) return false;
    const nx = (b.x - p.x) / d;
    const ny = (b.y - cy) / d;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return false;
    this.send(p, 'body', 0, { vx: b.vx - 1.3 * vn * nx, vy: b.vy - 1.3 * vn * ny }, b.w * 0.5);
    return true;
  }

  private send(p: Player, kind: Kind, quality: number, v: { vx: number; vy: number }, w: number, clean = false) {
    const b = this.ball;
    b.vx = v.vx;
    b.vy = v.vy;
    b.w = w;
    if (kind !== 'serve') {
      if (this.poss !== p.side) {
        this.poss = p.side;
        this.touches = [];
      }
      this.touches.push(p);
      if (p.human && kind !== 'body') this.met = true;
    }
    p.act = kind;
    p.actT = 0;
    p.mine = false;
    this.flight++;
    this.path = [];
    this.pathI = 0;
    const f = { ...b };
    for (let i = 0; i < 600 && f.y > R; i++) {
      this.path.push({ x: f.x, y: f.y });
      fly(f);
    }
    this.path.push({ x: f.x, y: R });
    this.events.push({ type: 'touch', kind, player: p, quality, clean, x: b.x, y: b.y, speed: Math.hypot(v.vx, v.vy) });
  }

  // ---- Bodies ---------------------------------------------------------------

  private become(p: Player, move: Move) {
    p.move = move;
    p.t = 0;
  }

  private moveBody(p: Player) {
    const keys = p.human && this.targetX === null;
    let top = p.human ? 4.5 : p.side === -1 ? 4.2 : lerp(3.5, 4.2, this.heat);
    if (!p.human && this.phase === 'dead') top *= 0.35;
    if (!p.human && this.phase === 'return') top *= 0.8;
    if (p.move === 'ground' || p.move === 'land') {
      const want = keys ? this.steer * top : clamp((p.goal - p.x) * 9, -top, top);
      const grip = p.move === 'land' ? 12 : p.human ? 34 : 24;
      p.vx += clamp(want - p.vx, -grip * DT, grip * DT);
      if (p.move === 'land' && p.t > 0.2) this.become(p, 'ground');
    } else if (p.move === 'load') {
      p.vx *= 1 - 3 * DT;
      if (p.t >= LOAD) {
        this.become(p, 'air');
        p.vy = JUMP_V;
        p.vx *= 0.75;
        p.swung = false;
      }
    } else if (p.move === 'air') {
      const want = keys ? this.steer * 2 : clamp((p.goal - p.x) * 5, -1.8, 1.8);
      p.vx += clamp(want - p.vx, -5 * DT, 5 * DT);
      p.vy -= BODY_G * DT;
      p.y += p.vy * DT;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
        this.become(p, 'land');
      }
    } else if (p.move === 'dive') {
      if (p.t > 0.2) p.vx *= 1 - 7 * DT;
      if (p.t > 0.42) this.become(p, 'down');
    } else {
      p.vx *= 1 - 9 * DT;
      if (p.t > 0.42) this.become(p, 'ground');
    }
    p.x += p.vx * DT;
    const near = clamp(p.x * p.side, 0.3, COURT + 0.6) * p.side;
    if (near !== p.x) {
      p.x = near;
      p.vx = 0;
    }
  }

  private dive(p: Player, c: Fall) {
    p.diveDir = Math.sign(c.x - p.x) || p.dir;
    p.vx = p.diveDir * clamp((Math.abs(c.x - p.x) - 0.7) / Math.max(c.t, 0.08), 1.5, p.side === -1 ? 5.8 : lerp(3.4, 5, this.edge));
    this.become(p, 'dive');
  }

  /** The next time the ball falls through a height, seen from now. */
  private falls(y: number): Fall | null {
    for (let i = this.pathI + 1; i < this.path.length; i++) {
      if (this.path[i].y <= y && this.path[i - 1].y > y) return { ...this.path[i], t: (i - this.pathI) * DT };
    }
    return null;
  }

  private get lands() { return this.path[this.path.length - 1]; }

  /** Out of running range, still within a dive, and only just in time. */
  private worthDiving(p: Player, window: number): Fall | null {
    const c = this.falls(0.32);
    if (!c || c.t > window || c.x * p.dir > -0.1) return null;
    const d = Math.abs(c.x - p.x);
    return d > 0.62 && d < 1.15 + 5.8 * c.t ? c : null;
  }

  private steerHuman(p: Player) {
    if (this.targetX !== null) p.goal = this.targetX;
    if (this.phase !== 'dead') p.mood = this.awake ? 'ready' : 'relaxed';
    if (p.move !== 'ground' || !this.awake) return;
    const live = this.phase === 'live' && this.canTouch(p);
    if (this.time - this.jumpAt < 0.14) {
      this.jumpAt = -Infinity;
      const low = live && this.ball.y < 1.9 ? this.worthDiving(p, 0.42) : null;
      if (low) this.dive(p, low);
      else this.become(p, 'load');
    } else if (live) {
      // Running flat out at a ball just out of reach ends in a dive.
      const low = this.worthDiving(p, 0.2);
      if (low && (low.x - p.x) * p.vx > 0 && Math.abs(p.vx) > 2.2) this.dive(p, low);
    }
  }

  /** The touch a player will make if nothing changes. Only the drawing uses it. */
  private foresee(p: Player): Foreseen | null {
    if (this.phase === 'toss' && p === this.server) {
      const b = this.ball;
      return { kind: 'serve', eta: (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * G * (b.y - 2.5)))) / G, x: b.x, y: 2.5 };
    }
    if (this.phase !== 'live') return null;
    const n = this.used(p.side);
    if (n >= 3 || (n > 0 && this.touches[n - 1] === p) || !(p.human ? this.awake : p.mine)) return null;
    const air = p.move === 'air';
    const end = Math.min(this.path.length - 1, this.pathI + 66);
    let best: Foreseen | null = null;
    let bestD = 1;
    for (let i = this.pathI; i < end; i++) {
      const s = this.path[i];
      const t = (i - this.pathI) * DT;
      if (s.x * p.dir > 0.08) continue;
      if (n > 0 && (i * DT < 0.2 || (!air && this.path[i + 1].y > s.y))) continue;
      const y = air ? Math.max(0, p.y + p.vy * t - (BODY_G * t * t) / 2) : 0;
      const z = this.zone(p, s, p.x + p.vx * (air ? t : Math.min(t, 0.1)), y);
      if (best && (!z || z.kind !== best.kind)) break;
      if (z && z.d < bestD) {
        best = { kind: z.kind, eta: t, x: s.x, y: s.y };
        bestD = z.d;
      }
    }
    return best;
  }

  // ---- The other three --------------------------------------------------------

  private gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.rnd())) * Math.cos(2 * Math.PI * this.rnd());
  }

  private partner(p: Player) {
    return this.players.find((o) => o.side === p.side && o !== p)!;
  }

  private think(p: Player) {
    const ours = p.side === -1;
    if (this.phase !== 'live') {
      p.mine = false;
      if (this.phase === 'dead') {
        // A step toward each other after a good one.
        const o = this.partner(p);
        p.goal = p.mood === 'won' ? o.x + (Math.sign(p.x - o.x) || 1) * 0.85 : p.x;
        return;
      }
      p.mood = p === this.server ? 'serving' : 'ready';
      p.goal = p === this.server ? p.side * SERVE_X : this.base(p);
      return;
    }
    if (p.seen !== this.flight) {
      // A new flight takes a moment to read, and is read a little wrong.
      p.seen = this.flight;
      p.wake = this.time + (ours ? 0.16 : lerp(0.27, 0.19, this.heat)) * (0.75 + 0.5 * this.rnd());
      p.err = this.gauss() * (ours ? 0.1 : lerp(0.2, 0.13, this.heat));
      p.errT = this.gauss() * (ours ? 0.03 : 0.045);
      p.offset = this.gauss() * 0.4;
      p.mine = false;
    }
    if (this.time < p.wake || (p.move !== 'ground' && p.move !== 'land')) return;

    const land = this.lands;
    const n = this.used(p.side);
    if (land.x * p.side < 0 || n >= 3) {
      p.mood = 'ready';
      p.mine = false;
      p.goal = this.base(p);
      return;
    }
    if (n === 0 && Math.abs(land.x) > COURT + 0.3) {
      p.mood = 'leave';
      p.mine = false;
      return;
    }
    const partner = this.partner(p);
    if (!p.mine) p.mine = n > 0 ? this.touches[n - 1] !== p : this.takes(p, partner);

    if (!p.mine) {
      if (n === 0) {
        // Their ball. Get to the net, ready to set it.
        p.mood = 'yours';
        p.goal = p.side * 1.3;
      } else if (n === 1) {
        p.mood = 'approach';
        p.goal = p.side * 2.3;
      } else {
        p.mood = 'cover';
        p.goal = p.side * (Math.abs(partner.x) > 2 ? 1.6 : 2.7);
      }
      return;
    }

    if (n === 2) {
      const c = this.falls(REACH + JUMP * 0.9);
      if (c && c.x * p.side > 0.12 && Math.abs(c.x) < 3) {
        const at = c.x - p.dir * 0.2 + p.err * 0.8;
        p.mood = 'approach';
        // Hang back, then run in, so the ball is met at full height.
        p.goal = c.t > 0.86 ? at - p.dir * 0.85 : at;
        if (c.t <= LOAD + (JUMP_V / BODY_G) * 0.86 + p.errT && Math.abs(p.x - at) < 0.6) this.become(p, 'load');
        return;
      }
    }
    const high = n > 0 ? this.falls(HANDS) : null;
    const useHands = high && Math.abs(high.x - p.dir * 0.12 - p.x) < high.t * 4 + 0.25;
    const c = useHands ? high : this.falls(PLATFORM) ?? { ...land, t: 0 };
    p.goal = c.x - p.dir * (useHands ? 0.12 : 0.25) + p.err;
    p.mood = n === 0 ? 'mine' : 'setter';
    const last = this.worthDiving(p, 0.24);
    if (last && this.ball.y < 1.6 && Math.abs(last.x - p.x) - 4 * last.t > 0.5) this.dive(p, last);
  }

  /** Is this one mine? Asked every step until someone says yes. */
  private takes(p: Player, partner: Player) {
    const c = this.falls(PLATFORM) ?? { ...this.lands, t: 0 };
    const me = Math.abs(c.x - p.dir * 0.25 - p.x);
    const you = Math.abs(c.x - p.dir * 0.25 - partner.x);
    if (!partner.human) return !partner.mine && (me < you || (me === you && p.id < partner.id));
    // The visitor has first call on anything near them. A partner only steps
    // in when the visitor clearly cannot get there.
    const free = partner.move === 'ground' || partner.move === 'land';
    return me + 0.25 < you || ((you > 0.55 + 4.4 * c.t || !free) && me < 0.5 + 4 * c.t);
  }

  /** Where to stand while the other side has the ball. */
  private base(p: Player) {
    if (p.side === -1) {
      // Fill whichever half of the court the visitor has left open.
      const h = Math.abs(this.human.goal + this.human.x) / 2;
      const goBack = h < (Math.abs(p.goal) > 2.3 ? 2.5 : 2.1);
      return p.side * (goBack ? clamp(h + 1.9, 2.8, 3.3) : clamp(h - 1.8, 1.15, 1.7));
    }
    const other = this.partner(p);
    const front = other === this.server || (p !== this.server && p.id === 2);
    return p.side * ((front ? 1.45 : 3.25) + p.offset);
  }
}
