// Turns a player's state into a jointed figure. Nothing here affects the game.
//
// A pose is a handful of targets (how low, how far the back leans, where each
// hand goes). Springs chase the targets, so any pose can lead into any other
// without a pop, and inverse kinematics finds the knees and elbows. Feet plant
// on the floor and step only when the body has left them behind.

import { DT, R, clamp, lerp, ramp, smooth, type Player, type Sim } from './sim';

export interface Point { x: number; y: number }
interface Side2<T> { near: T; far: T }

export interface Figure {
  hip: Point; waist: Point; neck: Point; head: Point;
  knee: Side2<Point>; ankle: Side2<Point>; toe: Side2<Point>;
  shoulder: Side2<Point>; elbow: Side2<Point>; hand: Side2<Point>;
  tail: Point[];
  /** Every point above, to blend in one go. */
  all: Point[];
  /** Which way the head is turned, from -1 to 1. */
  gaze: number;
  tilt: number;
}

const THIGH = 0.45;
const SHIN = 0.45;
const ANKLE = 0.07;
const TORSO = 0.52;
const UPPER = 0.3;
const FORE = 0.3;
const FOOT = 0.17;

class Spring {
  v = 0;
  constructor(public x: number) {}
  /** Critically damped, exact for any step size. */
  to(target: number, k: number) {
    const d = this.x - target;
    const c = (this.v + k * d) * DT;
    const e = Math.exp(-k * DT);
    this.x = target + (d + c) * e;
    this.v = (this.v - k * c) * e;
  }
}

interface Foot { x: number; y: number; fromX: number; fromY: number; u: number; time: number; pitch: number }

interface Pose {
  /** Hip height, lean of the back, curl of the spine, tilt of the head. */
  hip: number; lean: number; curl: number; tilt: number; shift: number;
  /** Hands, measured from the shoulder, facing right. */
  near: Point; far: Point;
  /** Elbow direction for each arm. */
  bendNear: number; bendFar: number;
  /** Half the distance between the feet. */
  stance: number;
  /** Feet, measured from the hip, when they are off the floor. */
  footNear: Point; footFar: Point;
  body: number; arms: number;
}

const pt = (x: number, y: number): Point => ({ x, y });
const set = (p: Point, x: number, y: number) => { p.x = x; p.y = y; return p; };

/** A blank figure. Each is made once and written over from then on. */
export const figure = (): Figure => {
  const all: Point[] = [];
  const p = () => all[all.push(pt(0, 0)) - 1];
  const two = () => ({ near: p(), far: p() });
  return {
    hip: p(), waist: p(), neck: p(), head: p(), knee: two(), ankle: two(), toe: two(),
    shoulder: two(), elbow: two(), hand: two(), tail: [p(), p(), p(), p()], all, gaze: 1, tilt: 0,
  };
};

const base = (): Pose => ({
  hip: 0.8, lean: 0.46, curl: 0.12, tilt: -0.05, shift: -0.13,
  near: pt(0.33, -0.25), far: pt(0.38, -0.18), bendNear: 1, bendFar: 1,
  stance: 0.2, footNear: pt(-0.05, -0.85), footFar: pt(0.05, -0.85), body: 13, arms: 15,
});

export class Rig {
  now = figure();
  was = figure();
  private s: Record<'hip' | 'lean' | 'curl' | 'tilt' | 'shift' | 'nx' | 'ny' | 'fx' | 'fy' | 'bn' | 'bf' | 'stance' | 'face' | 'gaze' | 'sag', Spring>;
  private feet: Side2<Foot>;
  private turn: number;
  private turnFor = 0;
  private tail: { x: number; y: number; px: number; py: number }[];
  private clock: number;

  constructor(private p: Player) {
    const b = base();
    const S = (x: number) => new Spring(x);
    this.s = {
      hip: S(b.hip), lean: S(b.lean), curl: S(b.curl), tilt: S(b.tilt), shift: S(0),
      nx: S(b.near.x), ny: S(b.near.y), fx: S(b.far.x), fy: S(b.far.y), bn: S(1), bf: S(1),
      stance: S(b.stance), face: S(p.dir), gaze: S(p.dir), sag: S(0),
    };
    const foot = (x: number): Foot => ({ x, y: 0, fromX: x, fromY: 0, u: 1, time: 0.2, pitch: 0 });
    this.feet = { near: foot(p.x - 0.2 * p.dir), far: foot(p.x + 0.2 * p.dir) };
    this.turn = p.dir;
    this.clock = p.id * 1.7;
    const top = p.y + 1.7;
    this.tail = [0, 1, 2, 3].map((i) => ({ x: p.x - 0.07 * i * p.dir, y: top - 0.04 * i, px: p.x, py: top }));
    this.solve();
  }

  step(sim: Sim) {
    const { p, s } = this;
    this.clock += DT;
    [this.was, this.now] = [this.now, this.was];
    this.lookAround(sim);
    const pose = this.pose(sim);
    const k = pose.body;
    const a = pose.arms;
    s.hip.to(pose.hip, k);
    s.lean.to(pose.lean, k);
    s.curl.to(pose.curl, k);
    s.tilt.to(pose.tilt, 12);
    s.shift.to(pose.shift, k);
    s.nx.to(pose.near.x, a);
    s.ny.to(pose.near.y, a);
    s.fx.to(pose.far.x, a);
    s.fy.to(pose.far.y, a);
    s.bn.to(pose.bendNear, Math.max(18, a * 0.8));
    s.bf.to(pose.bendFar, Math.max(18, a * 0.8));
    s.stance.to(pose.stance, 10);
    if (p.move === 'air' || p.move === 'dive' || (p.move === 'down' && p.t < 0.16)) this.trailFeet(pose);
    else this.plantFeet();
    this.solve();
  }

  // ---- Where to face ---------------------------------------------------------

  private lookAround(sim: Sim) {
    const { p, s } = this;
    let want: number = p.dir;
    const mid = p.x + p.vx * 0.1;
    if (p.move === 'dive' || p.move === 'down') want = p.diveDir;
    else if (p.move === 'ground' && !p.next) {
      if (p.mood === 'won') {
        const o = sim.players.find((q) => q.side === p.side && q !== p)!;
        want = Math.sign(o.x - p.x) || p.dir;
      } else if (Math.abs(p.vx) > 2.7 && p.vx * p.dir < 0) want = -p.dir;
      else if (sim.phase === 'live' && sim.ball.x * p.dir < 0 && (sim.ball.x - mid) * p.dir < -0.9) want = -p.dir;
    }
    // Hold a turn long enough to mean it.
    this.turnFor = want === this.turn ? 0 : this.turnFor + DT;
    if (this.turnFor > (p.move === 'ground' ? 0.09 : 0)) this.turn = want;
    s.face.to(this.turn, 24);

    let at = sim.ball.x;
    // Setters steal a glance at whoever they are about to set.
    const o = sim.players.find((q) => q.side === p.side && q !== p)!;
    if (p.mood === 'setter' && p.next && p.next.eta > 0.26) at = o.x;
    if (p.mood === 'yours' && sim.ball.x * p.dir > 0) at = o.x;
    if (p.mood === 'won') at = o.x;
    const g = clamp((at - p.x) * 4, -1, 1);
    s.gaze.to(Math.abs(g) < 0.35 ? this.turn : Math.sign(g), 16);
  }

  // ---- What shape to be in ------------------------------------------------------

  private pose(sim: Sim): Pose {
    const { p, s } = this;
    const q = base();
    const b = sim.ball;
    const f = this.turn;
    const next = p.next;
    const shoulder = this.was.shoulder.near;
    /** A world position as a hand target. */
    const reach = (x: number, y: number) => pt((x - shoulder.x) * f, y - shoulder.y);
    const both = (x: number, y: number, gap = 0.04) => {
      q.near = pt(x - gap / 2, y);
      q.far = pt(x + gap / 2, y + 0.01);
    };
    const up = Math.atan2(b.y - (p.y + 1.7), Math.max(0.3, Math.abs(b.x - p.x)));
    q.tilt = clamp(-0.75 * up, -0.85, 0.25);
    const sway = Math.sin(this.clock * 4.6) * 0.012;

    if (p.move === 'load') {
      q.hip = 0.6; q.lean = 0.78; q.curl = 0.2; q.shift = -0.2;
      q.near = pt(-0.52, -0.1); q.far = pt(-0.48, -0.02);
      q.bendNear = q.bendFar = 0.3; q.body = 30; q.arms = 30; q.stance = 0.14;
      return q;
    }

    if (p.move === 'air') {
      q.body = 17;
      q.hip = 0.95; q.shift = 0;
      const ours = next?.kind === 'spike' || (sim.ball.x * p.dir < 0 && !p.swung);
      if (p.swung) {
        // Through the ball: the body folds, the arm drops across it.
        q.lean = 0.5; q.curl = 0.32; q.body = 20;
        q.near = pt(0.34, -0.3); q.far = pt(0.02, -0.22); q.bendNear = 0.5; q.arms = 15;
        q.footNear = pt(0.16, -0.78); q.footFar = pt(-0.06, -0.82);
        if (p.act === 'block') { both(0.3, 0.42, 0.1); q.lean = 0.12; q.curl = 0; }
      } else if (ours) {
        // Bow and arrow: off hand sights the ball, hitting hand waits behind the ear.
        q.lean = -0.2; q.curl = -0.34;
        q.near = pt(-0.24, 0.24); q.bendNear = -1;
        q.far = pt(0.3, 0.42); q.bendFar = 0.6; q.arms = 20;
        q.footNear = pt(-0.38, -0.56); q.footFar = pt(-0.16, -0.72);
        if (next?.kind === 'spike' && next.eta < 0.1) {
          const w = 1 - next.eta / 0.1;
          q.lean = lerp(-0.1, 0.14, w); q.curl = lerp(-0.2, 0.02, w); q.hip = 1.02;
          q.footNear = pt(-0.12, -0.8); q.footFar = pt(0.02, -0.84);
          q.near = reach(next.x - p.dir * 0.12, next.y + 0.05); q.bendNear = -0.4;
          q.far = pt(0.16, -0.1); q.arms = 52; q.body = 26;
        }
      } else {
        q.lean = 0.04; q.curl = -0.05;
        both(0.2, 0.52, 0.12);
        q.footNear = pt(-0.14, -0.74); q.footFar = pt(0, -0.8);
      }
      return q;
    }

    if (p.move === 'land') {
      q.hip = 0.62; q.lean = 0.55; q.shift = -0.16; q.near = pt(0.24, -0.34); q.far = pt(-0.22, -0.3); q.body = 24; q.stance = 0.24;
      return q;
    }

    if (p.move === 'dive') {
      const t = ramp(p.t, 0, 0.2);
      q.shift = 0;
      q.hip = lerp(0.6, 0.19, t); q.lean = lerp(1.0, 1.42, t); q.curl = -0.18; q.tilt = -0.5;
      both(0.52, -0.06, 0.07);
      if (next && next.eta < 0.14) { const h = reach(next.x, next.y - R); both(h.x, h.y, 0.06); }
      else if (p.act === 'dive' && p.actT < 0.3) both(0.5, 0.16, 0.06);
      q.footNear = pt(-0.72, 0.2 - 0.16 * t); q.footFar = pt(-0.84, 0.04);
      q.body = 26; q.arms = 30;
      return q;
    }

    if (p.move === 'down') {
      const t = smooth(ramp(p.t, 0.1, 0.42));
      q.hip = lerp(0.18, 0.62, t); q.lean = lerp(1.4, 0.75, t); q.curl = lerp(-0.1, 0.25, t);
      q.near = pt(0.12, lerp(-0.12, -0.42, t)); q.far = pt(0.24, lerp(-0.1, -0.36, t));
      q.footNear = pt(-0.74, 0.02); q.footFar = pt(-0.86, 0.03); q.body = 20;
      return q;
    }

    // On the floor from here on. Start with the feet: standing, shuffling or running.
    const speed = Math.abs(p.vx);
    const run = ramp(speed, 1.5, 3.8);
    const ahead = Math.sign(p.vx) === f ? 1 : -1;
    q.hip = 0.8 + sway + 0.06 * run;
    q.lean = lerp(0.46, ahead > 0 ? 0.32 : 0.08, run);
    q.shift = lerp(-0.13, 0, run);
    q.stance = lerp(0.2, 0.03, run);
    if (run > 0) {
      const swing = clamp((this.feet.far.x - this.feet.near.x) * f, -0.6, 0.6);
      q.near = pt(lerp(q.near.x, 0.06 + swing * 0.62, run), lerp(q.near.y, -0.26 + Math.abs(swing) * 0.22, run));
      q.far = pt(lerp(q.far.x, 0.06 - swing * 0.62, run), lerp(q.far.y, -0.26 + Math.abs(swing) * 0.22, run));
      q.arms = lerp(15, 24, run);
    }

    if (p.act === 'serve' && p.actT < 0.4) {
      q.lean = 0.42; q.hip = 0.86; q.shift = -0.04; q.near = pt(0.36, -0.2); q.far = pt(-0.05, -0.3); q.bendNear = 0.5; q.arms = 13;
      return q;
    }
    if (p.mood === 'serving' && sim.phase !== 'live') return this.serve(sim, q, reach);

    if (p.mood === 'relaxed' && !next) {
      q.hip = 0.93 + sway * 0.6; q.shift = 0; q.lean = 0.01; q.curl = 0.02; q.stance = 0.11;
      q.near = pt(-0.02, -0.4); q.far = pt(0.05, -0.4); q.bendNear = 1; q.bendFar = -1; q.body = 7; q.arms = 8;
      return q;
    }

    // Just played it: let the touch carry through.
    if (p.actT < 0.34 && (p.act === 'dig' || (p.act === 'free' && s.ny.x < 0))) {
      q.hip = 0.84; q.lean = 0.12; q.shift = -0.22; both(0.5, -0.02); q.bendNear = q.bendFar = 0.15; q.arms = 14; q.body = 16;
      return q;
    }
    if (p.actT < 0.36 && (p.act === 'set' || p.act === 'free')) {
      q.hip = 0.96; q.shift = 0; q.lean = 0.02; q.curl = -0.06; both(0.17, 0.55, 0.12); q.bendNear = q.bendFar = 0.5; q.arms = 20; q.body = 18; q.stance = 0.12;
      return q;
    }

    if (next?.kind === 'dig') {
      const t = 1 - ramp(next.eta, 0.08, 0.5);
      q.hip = lerp(q.hip, 0.7 - (0.82 - Math.min(0.9, next.y)) * 0.35, t);
      // Sit back from the ball, so it comes up off the forearms and past the face.
      const ahead = (next.x - p.x) * f;
      q.lean = lerp(q.lean, 0.5, t); q.shift = lerp(-0.17, clamp(ahead - 0.54, -0.42, -0.17), t); q.stance = lerp(q.stance, 0.25, t);
      if (next.eta < 0.13) {
        const h = reach(p.x + f * Math.max(ahead - 0.04, this.s.shift.x + 0.4), Math.max(next.y - R - 0.02, 0.55));
        both(clamp(h.x, 0.1, 0.56), clamp(h.y, -0.58, 0.1)); q.arms = 44;
      } else { both(0.42, -0.36); q.arms = 20; }
      q.bendNear = q.bendFar = 0.12; q.body = 18;
      return q;
    }
    if (next?.kind === 'set') {
      const t = 1 - ramp(next.eta, 0.05, 0.4);
      q.hip = next.eta < 0.11 ? 0.98 : lerp(0.86, 0.79, Math.sin(t * Math.PI)); q.shift = -0.02; q.lean = 0.02; q.curl = -0.06; q.stance = 0.13;
      both(0.13, 0.36, 0.14); q.arms = 20; q.body = next.eta < 0.11 ? 32 : 17;
      // Wait just under the ball, then push up through it.
      if (next.eta < 0.2) { const h = reach(next.x, next.y - R * 0.85 - (next.eta > 0.04 ? 0.14 : 0)); both(h.x, h.y, 0.17); q.arms = 60; }
      return q;
    }

    if (p.mood === 'won') return this.celebrate(sim, q);
    if (p.mood === 'lost' && sim.phase === 'dead') {
      q.shift = p.id % 2 ? -0.14 : 0;
      if (p.id % 2) { q.hip = 0.8; q.lean = 0.85; q.near = pt(0.05, -0.5); q.far = pt(0.12, -0.5); q.tilt = 0.35; }
      else { q.hip = 0.92; q.lean = 0.12; q.tilt = 0.45; q.near = pt(-0.02, -0.4); q.far = pt(0.05, -0.4); q.bendFar = -1; }
      q.body = 7; q.arms = 8;
      return q;
    }

    // Nothing to play yet, so say what you are about to do.
    if (p.mood === 'mine' && sim.time - p.wake < 0.5) { q.near = pt(0.12, 0.54); q.bendNear = 0.6; q.arms = 20; }
    else if (p.mood === 'yours') {
      q.shift = -0.05; q.far = pt(-0.44, -0.04); q.bendFar = 0.4; q.near = pt(0.2, 0.05); q.hip += 0.04; q.lean = 0.16; }
    else if (p.mood === 'setter') { both(lerp(0.2, 0.14, 1 - run), lerp(0.12, 0.33, 1 - run), 0.14); q.lean = 0.12; q.shift = -0.04; q.arms = 14; }
    else if (p.mood === 'leave') { q.near = pt(-0.14, 0.42); q.far = pt(0.2, 0.42); q.bendNear = -0.8; q.hip = 0.9; q.lean = 0; q.shift = 0; }
    else if (p.mood === 'approach') { q.near = pt(-0.2 - 0.12 * run, -0.36); q.far = pt(-0.06, -0.4); q.bendNear = q.bendFar = 0.5; q.lean += 0.1; }
    else if (p.mood === 'cover') { q.hip -= 0.1; q.lean += 0.12; both(0.36, -0.28, 0.12); }
    return q;
  }

  private serve(sim: Sim, q: Pose, reach: (x: number, y: number) => Point): Pose {
    const { p } = this;
    const b = sim.ball;
    const eta = p.next?.eta ?? 9;
    q.lean = 0.06; q.hip = 0.91; q.stance = 0.16; q.curl = 0; q.shift = 0;
    q.near = pt(0.04, -0.42); q.bendNear = 1;
    if (sim.phase === 'ready' || (sim.phase === 'return' && b.y > 0.4)) {
      q.far = reach(b.x, b.y - R * 0.8); q.near = pt(0.16, -0.24); q.arms = 26;
    } else if (sim.phase === 'return' && Math.abs(b.x - p.x) < 1 && Math.abs(p.vx) < 1) {
      q.far = pt(0.24, -0.5); q.near = pt(0.1, -0.42); q.hip = 0.72; q.lean = 0.8; q.body = 16;
    } else if (sim.phase === 'toss') {
      q.far = b.vy > 1.6 ? reach(b.x, Math.min(b.y - R, 2)) : pt(0.28, 0.36);
      q.arms = b.vy > 1.6 ? 40 : 18;
      if (eta < 0.75) { q.near = pt(-0.25, 0.22); q.bendNear = -1; q.lean = -0.12; q.curl = -0.22; }
      if (eta < 0.1) {
        q.near = reach(b.x - p.dir * 0.13, p.next!.y - 0.02); q.far = pt(0.14, -0.1);
        q.bendNear = -0.4; q.lean = 0.2; q.curl = 0.1; q.arms = 50; q.body = 24;
      }
    }
    return q;
  }

  private celebrate(sim: Sim, q: Pose): Pose {
    const { p } = this;
    const o = sim.players.find((x) => x.side === p.side && x !== p)!;
    const gap = Math.abs(o.x - p.x);
    q.lean = 0.04; q.curl = -0.08; q.hip = 0.92 + 0.03 * Math.abs(Math.sin(this.clock * 9)); q.stance = 0.12; q.shift = 0;
    if (gap < 1.15 && o.y < 0.1) {
      // Close enough for a high five.
      q.near = pt(clamp(gap / 2 - 0.02, 0.12, 0.5), 0.3); q.far = pt(0.05, -0.36); q.bendNear = 0.5; q.arms = 17;
    } else { q.near = pt(0.14, 0.46); q.far = pt(-0.02, 0.44); q.bendFar = -0.7; q.arms = 13; }
    return q;
  }

  // ---- Feet -------------------------------------------------------------------------

  private trailFeet(q: Pose) {
    const { p, s } = this;
    const hx = p.x + s.shift.x * s.face.x;
    const hy = p.y + s.hip.x;
    const g = 1 - Math.exp(-15 * DT);
    for (const [foot, at] of [[this.feet.near, q.footNear], [this.feet.far, q.footFar]] as const) {
      foot.x += p.x - p.px;
      foot.y += p.y - p.py;
      foot.x += (hx + at.x * this.turn - foot.x) * g;
      foot.y += (Math.max(0, hy + at.y - ANKLE) - foot.y) * g;
      foot.pitch += (-0.75 - foot.pitch) * g;
      foot.u = 1;
    }
  }

  private plantFeet() {
    const { p, s } = this;
    const speed = Math.abs(p.vx);
    const run = ramp(speed, 1.2, 4);
    const time = lerp(0.2, 0.15, run);
    const { near, far } = this.feet;
    const home = (foot: Foot) => p.x + (foot === near ? -1 : 1) * s.stance.x * this.turn;
    for (const foot of [near, far]) {
      if (foot.u >= 1) continue;
      foot.u = Math.min(1, foot.u + DT / foot.time);
      // Aim for where the body will be halfway through the next stance.
      const to = home(foot) + p.vx * ((1 - foot.u) * foot.time + time * 0.55);
      foot.x = lerp(foot.fromX, to, smooth(foot.u));
      foot.y = foot.fromY * (1 - smooth(foot.u)) + Math.sin(foot.u * Math.PI) * lerp(0.05, 0.16, run);
      foot.pitch = -0.8 * run * (1 - foot.u) * Math.min(1, foot.u * 6);
    }
    const free = (other: Foot) => other.u >= lerp(1, 0.72, run);
    const off = (foot: Foot) => (foot.u < 1 ? 0 : Math.abs(foot.x - home(foot)) + foot.y * 4);
    const foot = off(near) > off(far) ? near : far;
    const slack = p.mood === 'relaxed' ? 0.05 : 0.09;
    if (off(foot) > slack && free(foot === near ? far : near)) {
      foot.fromX = foot.x;
      foot.fromY = foot.y;
      foot.u = 0;
      foot.time = foot.y > 0.05 ? 0.1 : time;
    }
  }

  // ---- Bones --------------------------------------------------------------------------

  private solve() {
    const { p, s, now: o } = this;
    const f = s.face.x;
    const { near, far } = this.feet;
    const airborne = p.move === 'air' || p.move === 'dive' || p.move === 'down';
    const hip = set(o.hip, p.x + s.shift.x * f, p.y + s.hip.x);
    if (!airborne) {
      // Sink a little rather than stretch a leg that is planted far away.
      let drop = 0;
      for (const foot of [near, far]) {
        if (foot.u < 1) continue;
        const dx = foot.x - hip.x;
        const most = ANKLE + 0.06 + Math.sqrt(Math.max(0.1, 0.885 ** 2 - dx * dx));
        drop = Math.max(drop, hip.y - most);
      }
      s.sag.to(Math.min(drop, 0.3), 30);
    } else s.sag.to(0, 30);
    hip.y -= s.sag.x;

    const lean = s.lean.x;
    const curl = s.curl.x;
    const along = (to: Point, from: Point, angle: number, len: number) => set(to, from.x + Math.sin(angle) * f * len, from.y + Math.cos(angle) * len);
    along(o.waist, hip, lean - curl * 0.5, TORSO * 0.45);
    const neck = along(o.neck, o.waist, lean + curl, TORSO * 0.55);
    const nod = lean * 0.35 + curl * 0.4;
    along(o.head, neck, nod + s.tilt.x * 0.25 + 0.12, 0.215);
    const chestX = neck.x - Math.sin(lean + curl) * f * 0.045;
    const chestY = neck.y - Math.cos(lean + curl) * 0.045;

    const arm = (side: 'near' | 'far', hx: number, hy: number, bend: number) => {
      const at = o.shoulder[side];
      let dx = hx * f;
      let dy = hy;
      const d = Math.hypot(dx, dy) || 0.001;
      const len = clamp(d, 0.12, (UPPER + FORE) * 0.995);
      dx *= len / d;
      dy *= len / d;
      const h = Math.sqrt(Math.max(0, UPPER * UPPER - (len * len) / 4)) * bend * f;
      set(o.elbow[side], at.x + dx / 2 + (dy / len) * h, at.y + dy / 2 - (dx / len) * h);
      set(o.hand[side], at.x + dx, at.y + dy);
    };
    set(o.shoulder.near, chestX - 0.025 * f, chestY);
    set(o.shoulder.far, chestX + 0.035 * f, chestY + 0.01);
    arm('near', s.nx.x, s.ny.x, s.bn.x);
    arm('far', s.fx.x, s.fy.x, s.bf.x);

    const leg = (side: 'near' | 'far', hx: number) => {
      const foot = this.feet[side];
      // A trailing foot rolls up onto its toes.
      const behind = foot.u >= 1 && !airborne ? ramp((hip.x - foot.x) * Math.sign(p.vx || f), 0.16, 0.6) * ramp(Math.abs(p.vx), 0.5, 2.5) : 0;
      const pitch = foot.pitch * (foot.u < 1 || airborne ? 1 : 0) - behind * 0.8;
      const lift = Math.max(0, -Math.sin(pitch) * FOOT * 0.75) * (foot.y < 0.02 ? 1 : 0.4);
      const ankle = set(o.ankle[side], foot.x + behind * 0.05 * f, foot.y + ANKLE + lift);
      const x = hip.x + hx * f;
      const y = hip.y - 0.02;
      let dx = ankle.x - x;
      let dy = ankle.y - y;
      const d = Math.hypot(dx, dy) || 0.001;
      const len = clamp(d, 0.2, (THIGH + SHIN) * 0.998);
      if (len < d) {
        dx *= len / d;
        dy *= len / d;
        set(ankle, x + dx, y + dy);
      }
      const h = Math.sqrt(Math.max(0, THIGH * THIGH - (len * len) / 4)) * f;
      set(o.knee[side], x + dx / 2 - (dy / len) * h, Math.max(0.07, y + dy / 2 + (dx / len) * h));
      set(o.toe[side], ankle.x + Math.cos(pitch) * FOOT * f, Math.max(0.03, ankle.y - 0.035 + Math.sin(pitch) * FOOT));
    };
    leg('near', -0.03);
    leg('far', 0.03);
    this.swingTail(o.head, s.gaze.x);
    this.tail.forEach((t, i) => set(o.tail[i], t.x, t.y));
    o.gaze = s.gaze.x;
    o.tilt = nod + s.tilt.x;
  }

  /** Hair: a short chain that hangs from the back of the head. */
  private swingTail(head: Point, gaze: number) {
    const t = this.tail;
    for (const n of t) {
      const vx = (n.x - n.px) * 0.965;
      const vy = (n.y - n.py) * 0.965;
      n.px = n.x;
      n.py = n.y;
      n.x += vx;
      n.y += vy - 11 * DT * DT;
    }
    t[0].x = head.x - 0.1 * gaze;
    t[0].y = head.y + 0.06;
    for (let i = 1; i < t.length; i++) {
      const dx = t[i].x - t[i - 1].x;
      const dy = t[i].y - t[i - 1].y;
      const d = Math.hypot(dx, dy) || 0.001;
      t[i].x = t[i - 1].x + (dx / d) * 0.075;
      t[i].y = t[i - 1].y + (dy / d) * 0.075;
    }
  }
}

/** Halfway between two steps, for smooth drawing at any refresh rate. */
export function blend(a: Figure, b: Figure, t: number, out: Figure): Figure {
  out.all.forEach((p, i) => set(p, lerp(a.all[i].x, b.all[i].x, t), lerp(a.all[i].y, b.all[i].y, t)));
  out.gaze = lerp(a.gaze, b.gaze, t);
  out.tilt = lerp(a.tilt, b.tilt, t);
  return out;
}
