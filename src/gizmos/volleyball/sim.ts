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
/** People come down faster than they go up, or they seem to float. */
const FALL = 1.5;
export const JUMP = 0.95;
const JUMP_V = Math.sqrt(2 * BODY_G * JUMP);
const LOAD = 0.1;
const REACH = 2.25;
const HANDS = 2.12;
const PLATFORM = 0.82;
const HIT_R = 0.56;
const CLEAN = 0.86;
/** How deep a spike can safely be aimed. */
const DEEP = 3.65;
export const SERVE_X = COURT + 0.38;
/** The height a serve is struck at: a standing server's full reach. */
const STRIKE = 2.1;
/** Every serve to the visitor's side drops here: high, slow, and a short step from where they start. */
const SERVE_TO = 1.95;
/** How much room the partner leaves around the visitor. */
const ROOM = 0.75;
/** Fastest dive, in metres per second. */
const DIVE = 4.6;

type Side = -1 | 1;
export type Kind = 'dig' | 'dive' | 'set' | 'spike' | 'block' | 'free' | 'serve';
type Move = 'ground' | 'load' | 'air' | 'land' | 'dive' | 'down';
type Mood = 'ready' | 'relaxed' | 'mine' | 'yours' | 'leave' | 'setter' | 'approach' | 'cover' | 'serving' | 'won' | 'lost';

interface Ball { x: number; y: number; vx: number; vy: number; w: number; a: number }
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
  | { type: 'touch'; kind: Kind; player: Player; clean: boolean; x: number; y: number; speed: number }
  | { type: 'net'; x: number; y: number; push: number }
  | { type: 'floor'; x: number; speed: number; live: boolean }
  | { type: 'point'; winner: Side; kill: boolean; touches: number; reason: 'floor' | 'out' };

type Phase = 'ready' | 'toss' | 'live' | 'dead' | 'return';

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
  get started() { return this.lastInput > -Infinity; }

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
      if (p.next) p.next.eta -= DT;
      if (p.human) this.steerHuman(p);
      else this.think(p);
      if (p === this.mate && this.phase === 'live' && !p.mine) this.giveRoom(p);
      this.moveBody(p);
    }
    if (this.phase === 'live') this.live();
    else if (this.phase === 'toss') this.toss();
    else this.between();
  }

  /** What each player is about to play. Only the drawing needs it, so once a frame is enough. */
  look() {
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
        if (hard) this.events.push({ type: 'floor', x: b.x, speed: -b.vy, live: false });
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
    if (this.phaseT > (this.rallies ? 0.26 : 1.2) && (settled || this.phaseT > 2.5)) {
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
    if (b.vy > 0 || b.y > STRIKE) return;
    this.rallies++;
    this.crossings = 0;
    this.lastAttack = null;
    this.touches = [];
    this.poss = s.side;
    const depth = s.side === 1 ? SERVE_TO : 1.4 + this.rnd() * 2.2;
    this.go('live');
    this.send(s, 'serve', this.lob(-s.side * depth, PLATFORM, 3.9), -s.dir * 2);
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
    this.events.push({ type: 'floor', x: b.x, speed: -b.vy, live: true });
    this.events.push({ type: 'point', winner, kill, touches: this.lastAttack?.touches ?? 0, reason: inside ? 'floor' : 'out' });
    this.winner = winner;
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

  /** Never twice in a row, never a fourth. */
  private mayPlay(p: Player) {
    const n = this.used(p.side);
    return n < 3 && (n === 0 || this.touches[n - 1] !== p) && (p.human || p.mine);
  }

  /** On our side of the net, and clear of the hands of whoever passed it. */
  private playable(p: Player, x: number, step: number) {
    return x * p.dir <= 0.08 && (!this.used(p.side) || step * DT >= 0.2);
  }

  private canTouch(p: Player) { return this.mayPlay(p) && this.playable(p, this.ball.x, this.pathI); }

  /** How the ball could be played from here, if at all. `d` is 0 at the sweet spot, 1 at full stretch. */
  private zone(p: Player, b: Sample, x: number, y: number): { kind: Kind; d: number; ox: number } | null {
    const ox = (b.x - x) * p.dir;
    if (p.move === 'air') {
      const d = Math.hypot(ox - 0.2, b.y - (y + REACH)) / HIT_R;
      return !p.swung && d < 1 ? { kind: 'spike', d, ox: ox - 0.2 } : null;
    }
    if (p.move === 'dive') {
      const dx = (b.x - x) * p.diveDir - 0.7;
      // Keep the window wider than the ball, so a dive that meets it still counts.
      const d = Math.hypot(dx, b.y - 0.3) / Math.max(0.22, 0.36 - 0.14 * this.drive);
      return d < 1 ? { kind: 'dive', d, ox: dx * p.diveDir * p.dir } : null;
    }
    if (p.move !== 'ground' && !(p.move === 'land' && p.t > 0.1)) return null;
    if (this.used(p.side) > 0) {
      const d = Math.hypot(ox - 0.12, b.y - HANDS) / 0.42;
      if (d < 1) return { kind: 'set', d, ox: ox - 0.12 };
    }
    // A hard-driven ball leaves less room for a bad position, but not less than the ball itself.
    const tight = Math.max(0.58, 1 - 0.42 * this.drive);
    const d = Math.hypot(ox - clamp(ox, 0.25 - 0.2 * tight, 0.25 + 0.25 * tight), b.y - PLATFORM) / (0.42 * tight);
    return d < 1 ? { kind: 'dig', d, ox: ox - 0.25 } : null;
  }

  /** Ball speed alone, from 0 for a float to 1 for a flat hit. Reach uses this and nothing else. */
  private get drive() {
    return ramp(Math.hypot(this.ball.vx, this.ball.vy), 6.5, 14);
  }

  /**
   * How hard this ball is to handle: speed, plus tired arms after a long rally.
   * Both sides tire alike. Tiredness spoils the next touch; it does not shrink reach.
   */
  private get pace() {
    return this.drive * (1 + 0.28 * Math.max(0, this.crossings - 2));
  }

  private tryTouch(p: Player): boolean {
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
    const pace = this.pace;
    let v: { vx: number; vy: number };
    let kind = how;
    let slip = 1;
    if (n === 2) {
      if (!diving) kind = 'free';
      v = this.lob(p.dir * 2.35, R, Math.max(3.5, b.y + 1.2));
      slip = 1.1;
    } else if (n === 1) {
      // Put it where the partner can reach it, a little off the net, and
      // higher if they have ground to make up.
      const far = Math.abs(partner.x - p.side * 0.95);
      const spot = clamp(lerp(0.8, Math.abs(partner.x) - 0.2, 0.2), 0.75, 1.7);
      const busy = partner.move === 'dive' || partner.move === 'down' ? 0.25 : 0;
      v = this.lob(p.side * spot, 3.1, (how === 'set' ? 3.95 : 4.05) + clamp(far - 2, 0, 1.5) * 0.15 + busy);
      slip = how === 'set' ? 0.45 : 0.75;
    } else {
      v = this.lob(p.side * 1.35, HANDS, diving ? 3.3 : 3.75);
    }
    slip *= 1 + 1.1 * pace;
    const wild = diving ? 1.5 + 3.5 * pace : 1;
    v.vx += p.dir * e * 1.15 * slip * wild + p.vx * (how === 'set' ? 0.08 : 0.16);
    v.vy *= 1 - 0.16 * Math.abs(e) * wild - 0.1 * pace;
    // Pace that is not absorbed comes off the arms.
    v.vx += b.vx * 0.12 * pace * (0.4 + Math.abs(e));
    this.send(p, kind, v, -p.dir * (how === 'set' ? 2.5 : 4 + 5 * Math.abs(e)));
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
      this.send(p, 'block', { vx: -p.dir * (0.7 + 1.1 * d), vy: 3.6 + 1.6 * q }, p.dir * 4);
      return;
    }
    const top = p.human ? 15.5 : 13.8;
    let speed = lerp(6, top, q ** 2.8);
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
      const [a, c] = foes.map((o) => Math.abs(o.x));
      // Short, deep or between them: whichever leaves both defenders furthest away.
      const room = (x: number) => Math.min(Math.abs(x - a), Math.abs(x - c));
      const most = this.steepest(speed, w);
      const near = Math.min(this.depth(p, speed, most, w), DEEP);
      const open = [near, clamp((a + c) / 2, near, DEEP), DEEP].reduce((m, x) => (room(x) > room(m) ? x : m));
      const at = (this.rnd() < 0.2 ? lerp(near, DEEP, this.rnd()) : open) + this.gauss() * 0.2;
      if (q < 0.45 || this.rnd() > 0.94) {
        v = this.lob(p.dir * (at + this.gauss() * 0.15), R, Math.max(b.y + 0.3, 3.3));
      } else {
        let lo = most - 1.1;
        let hi = most;
        for (let i = 0; i < 9; i++) {
          const m = (lo + hi) / 2;
          if (this.depth(p, speed, m, w) > at) lo = m;
          else hi = m;
        }
        v = this.along(p, speed, hi + this.gauss() * (0.025 + 0.05 * (1 - q)));
      }
    }
    this.lastAttack = { side: p.side, touches: n + 1 };
    this.send(p, 'spike', v, w, q > CLEAN);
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

  private send(p: Player, kind: Kind, v: { vx: number; vy: number }, w: number, clean = false) {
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
    }
    p.act = kind;
    p.actT = 0;
    p.next = null;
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
    this.events.push({ type: 'touch', kind, player: p, clean, x: b.x, y: b.y, speed: Math.hypot(v.vx, v.vy) });
  }

  // ---- Bodies ---------------------------------------------------------------

  private become(p: Player, move: Move) {
    p.move = move;
    p.t = 0;
  }

  private moveBody(p: Player) {
    const keys = p.human && this.targetX === null;
    let top = p.human ? 4.5 : p.side === 1 ? 3.9 : p.mine || this.phase !== 'live' ? 4.2 : 3;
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
      p.vy -= BODY_G * (p.vy > 0 ? 1 : FALL) * DT;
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
    p.vx = p.diveDir * clamp((Math.abs(c.x - p.x) - 0.7) / Math.max(c.t, 0.08), 1.5, DIVE);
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
  /** Where to dig it, or where it lands if it is already lower than that. */
  private get low(): Fall { return this.falls(PLATFORM) ?? { ...this.lands, t: 0 }; }

  /** Out of running range, still within a dive, and only just in time. */
  private worthDiving(p: Player, window: number): Fall | null {
    const c = this.falls(0.32);
    if (!c || c.t > window || c.x * p.dir > -0.1) return null;
    const d = Math.abs(c.x - p.x);
    return d > 0.62 && d < 1.05 + DIVE * c.t ? c : null;
  }

  private steerHuman(p: Player) {
    if (this.targetX !== null) p.goal = this.targetX;
    if (this.phase !== 'dead') p.mood = this.time - this.lastInput < 5 ? 'ready' : 'relaxed';
    if (p.move !== 'ground') return;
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

  /** The touch a player will make if nothing changes. */
  private foresee(p: Player): Foreseen | null {
    if (this.phase === 'toss' && p === this.server) {
      const b = this.ball;
      return { kind: 'serve', eta: (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * G * (b.y - STRIKE)))) / G, x: b.x, y: STRIKE };
    }
    if (this.phase !== 'live' || !this.mayPlay(p)) return null;
    const air = p.move === 'air';
    const end = Math.min(this.path.length - 1, this.pathI + 66);
    let best: Foreseen | null = null;
    let bestD = 1;
    let { y, vy } = p;
    for (let i = this.pathI; i < end; i++) {
      const s = this.path[i];
      const t = (i - this.pathI) * DT;
      if (air) {
        vy -= BODY_G * (vy > 0 ? 1 : FALL) * DT;
        y = Math.max(0, y + vy * DT);
      }
      if (!this.playable(p, s.x, i)) continue;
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

  partner(p: Player) {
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
      p.wake = this.time + (ours ? 0.16 : 0.3) * (0.75 + 0.5 * this.rnd());
      p.err = this.gauss() * (ours ? 0.1 : 0.3);
      p.errT = this.gauss() * 0.03;
      p.offset = this.gauss() * 0.4;
      p.mine = false;
    }
    if (this.time < p.wake || (p.move !== 'ground' && p.move !== 'land')) return;

    const land = this.lands;
    const n = this.used(p.side);
    if (land.x * p.side < 0 || n >= 3) {
      p.mood = 'ready';
      p.goal = this.base(p);
      return;
    }
    if (n === 0 && Math.abs(land.x) > COURT + 0.3) {
      p.mood = 'leave';
      return;
    }
    const partner = this.partner(p);
    p.mine = n > 0 ? this.touches[n - 1] !== p : this.takes(p, partner);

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
        const at = c.x - p.dir * 0.2 + p.err * 0.6;
        p.mood = 'approach';
        // Hang back, then run in, so the ball is met at full height.
        p.goal = c.t > 0.86 ? at - p.dir * 0.85 : at;
        if (c.t <= LOAD + (JUMP_V / BODY_G) * 0.86 + p.errT && Math.abs(p.x - at) < 0.6) this.become(p, 'load');
        return;
      }
    }
    const high = n > 0 ? this.falls(HANDS) : null;
    const useHands = high && Math.abs(high.x - p.dir * 0.12 - p.x) < high.t * 4 + 0.25;
    const c = useHands ? high : this.low;
    p.goal = c.x - p.dir * (useHands ? 0.12 : 0.25) + p.err;
    p.mood = n === 0 ? 'mine' : 'setter';
    const last = this.worthDiving(p, 0.24);
    if (last && this.ball.y < 1.6 && Math.abs(last.x - p.x) - 4 * last.t > 0.5) this.dive(p, last);
  }

  /** Is this one mine? Asked every step, since the visitor may yet get there first. */
  private takes(p: Player, partner: Player) {
    const c = this.low;
    const me = Math.abs(c.x - p.dir * 0.25 - p.x);
    const you = Math.abs(c.x - p.dir * 0.25 - partner.x);
    if (!partner.human) return p.mine || (!partner.mine && (me < you || (me === you && p.id < partner.id)));
    // Whoever is clearly nearer goes, and keeps going until that clearly changes.
    // Failing that, a partner steps in only when the visitor cannot get there.
    const free = partner.move === 'ground' || partner.move === 'land';
    return me + (p.mine ? -0.15 : 0.15) < you || ((you > 0.55 + 4.4 * c.t || !free) && me < 0.5 + 4 * c.t);
  }

  /** Keep off the visitor, on whichever side we already are, and never cross them while they are receiving. */
  private giveRoom(p: Player) {
    const at = this.human.x;
    const s = Math.sign(p.x - at) || p.dir;
    const receiving = this.poss === p.side && !this.touches.length;
    if (Math.abs(p.goal - at) > ROOM && !(receiving && (p.goal - at) * s < 0)) return;
    p.goal = at + s * ROOM;
    if (Math.abs(p.goal + 2.45) > 2.15) p.goal = at - s * ROOM;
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
