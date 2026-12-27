// Draws the court, the ball and four figures. Reads the simulation, never
// changes it.

import { COURT, DT, NET, R, SERVE_X, clamp, lerp, ramp, smooth, type GameEvent, type Player, type Sim } from './sim';
import { Rig, blend, figure, type Figure, type Point } from './rig';

/** How much of the world is on screen, in metres. */
const VIEW = { least: 8.4, below: 0.48, above: 4.45 };
/** The far sideline sits up and to the right of the near one. */
const DEPTH = { x: 0.44, y: 0.4 };
/** The partner steps back this far when the two of you are in the same place. */
const ASIDE = 0.18 / Math.hypot(DEPTH.x, DEPTH.y);
const NET_BOTTOM = 1.32;
const NODES = 13;

/** `back` and `shade` are the skin and sleeve on the side turned away from us. */
interface Kit { limb: string; back: string; shirt: string; shade: string; shorts: string; hair: string; pad: string }
const YOU: Kit = { limb: '#f2744c', back: '#cd5430', shirt: '#df4215', shade: '#b03411', shorts: '#7d230c', hair: '#5e1a09', pad: '#ffe4d8' };
const MATE: Kit = { limb: '#f7c596', back: '#e2a873', shirt: '#f0a055', shade: '#cf833e', shorts: '#a5602a', hair: '#7a4520', pad: '#fff3e6' };
const THEM: Kit = { limb: '#b3afaa', back: '#95918c', shirt: '#827e79', shade: '#696561', shorts: '#55524e', hair: '#494643', pad: '#ecebe9' };
const INK = '#2a2523';
const LINE = '#d8cec3';
const FLOOR = '#fbf5ed';

interface Look { kit: Kit; z: number; tail: boolean }
const MATE_Z = 0.68;
const LOOKS: Look[] = [
  { kit: YOU, z: 0.34, tail: false },
  { kit: MATE, z: MATE_Z, tail: true },
  { kit: THEM, z: 0.66, tail: true },
  { kit: THEM, z: 0.36, tail: false },
];

export class Scene {
  /** Flourishes are off for anyone who has asked for less motion. */
  calm = false;
  rigs: Rig[];
  private net = Array.from({ length: NODES }, () => ({ x: 0, v: 0 }));
  private wasNet: number[] = Array(NODES).fill(0);
  private squash = { s: 0, v: 0, angle: 0 };
  private trail: { x: number; y: number }[] = [];
  private trailing = false;
  private trailColor = YOU.shirt;
  private marks: { kind: 'ring' | 'burst'; x: number; y: number; t: number; size: number; angle: number; color: string }[] = [];
  private dots: Player[] = [];
  private dotsLeft = 0;
  private hint = 1;
  /** The ball drifts toward the depth of whoever is about to play it. */
  private ballZ = 0.5;
  private w = 0;
  private h = 0;
  private scale = 1;
  private left = 0;
  private ground = 0;
  /** Where the camera is centred, and how far it may pan when zoomed in. */
  private pan = 0;
  private wasPan = 0;
  private edge = 0;
  /** What the camera is on between rallies, and the glide that took it there. */
  private glide = { to: '', from: 0, t: 0 };
  private drawn = LOOKS.map(figure);

  constructor(private ctx: CanvasRenderingContext2D, private sim: Sim) {
    this.rigs = sim.players.map((p) => new Rig(p));
    // Let everyone settle into a stance before the first frame.
    for (let i = 0; i < 90; i++) for (const rig of this.rigs) rig.step(sim);
  }

  /** `court` is the height given to the court. Anything below it is room for thumbs. */
  resize(w: number, h: number, court: number, dpr: number) {
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
    this.scale = Math.min(w / VIEW.least, court / (VIEW.below + VIEW.above));
    this.edge = Math.max(0, SERVE_X + 0.6 - w / this.scale / 2);
    this.aim(1);
    this.ground = court - VIEW.below * this.scale;
  }

  private aim(t: number) {
    this.left = this.w / 2 - (DEPTH.x / 2 + lerp(this.wasPan, this.pan, t)) * this.scale;
  }

  worldX(px: number) { return (px - this.left) / this.scale - DEPTH.x * LOOKS[0].z; }
  get metre() { return this.scale; }

  // ---- Once per simulation step ------------------------------------------------

  /** Returns how long to hold the frame, for a clean hit. */
  step(events: GameEvent[]): number {
    let hold = 0;
    const { sim, squash } = this;
    for (const e of events) hold = Math.max(hold, this.react(e));
    for (const rig of this.rigs) rig.step(sim);

    this.follow();
    const close = 1 - ramp(Math.abs(sim.mate.x - sim.human.x), 0.5, 0.75);
    LOOKS[1].z += (MATE_Z + ASIDE * close - LOOKS[1].z) * (1 - Math.exp(-14 * DT));

    // The net is a hanging string: each node pulls on its neighbours.
    this.wasNet = this.net.map((n) => n.x);
    for (let k = 0; k < 2; k++) {
      for (let i = 1; i < NODES - 1; i++) {
        const n = this.net[i];
        n.v += ((this.net[i - 1].x + this.net[i + 1].x - 2 * n.x) * 2600 - n.x * 30) * (DT / 2);
        n.v *= 0.9835;
      }
      const top = this.net[0];
      top.v += ((this.net[1].x - top.x) * 900 - top.x * 900) * (DT / 2);
      top.v *= 0.98;
      for (const n of this.net) n.x = clamp(n.x + n.v * (DT / 2), -0.12, 0.12);
      this.net[NODES - 1].x = 0;
    }

    const by = sim.phase === 'live' || sim.phase === 'toss' ? sim.players.find((p) => p.next && p.next.eta < 0.3)
      : sim.phase === 'ready' ? sim.server : undefined;
    const z = by ? LOOKS[by.id].z : this.trailing ? this.ballZ : 0.5;
    this.ballZ += (z - this.ballZ) * (1 - Math.exp(-(by ? 11 : 4) * DT));

    squash.v += (-squash.s * 1500 - squash.v * 26) * DT;
    squash.s += squash.v * DT;

    if (this.trailing) this.trail.push({ x: sim.ball.x, y: sim.ball.y });
    if (this.trail.length > 20 || (!this.trailing && this.trail.length)) this.trail.shift();
    for (const m of this.marks) m.t += DT;
    this.marks = this.marks.filter((m) => m.t < 0.45);

    // One dot per touch, in the colour of whoever made it.
    if (sim.phase === 'live' && sim.poss === -1 && sim.touches.length) {
      this.dots = sim.touches;
      this.dotsLeft = 0.4;
    } else this.dotsLeft = Math.max(0, this.dotsLeft - DT);
    if (sim.started) this.hint = Math.max(0, this.hint - 1.5 * DT);
    return hold;
  }

  /** On a small screen, lean toward the ball in play, then settle on whoever matters next. */
  private follow() {
    const { sim, glide, edge } = this;
    this.wasPan = this.pan;
    if (sim.phase === 'live') {
      const keep = sim.human.x - 0.55 + this.w / this.scale / 2;
      this.pan += (Math.max(-edge, Math.min(sim.ball.x * 0.45, keep, edge)) - this.pan) * (1 - Math.exp(-3.2 * DT));
      glide.to = '';
      return;
    }
    const to = sim.phase === 'dead' ? 'pair' : 'server';
    if (glide.to !== to) this.glide = { to, from: this.pan, t: 0 };
    this.glide.t += DT;
    const x = to === 'pair' ? (sim.human.x + sim.mate.x) / 2 : sim.server.x;
    this.pan = lerp(this.glide.from, clamp(x, -edge, edge), smooth(ramp(this.glide.t, 0, 0.4)));
  }

  private react(e: GameEvent): number {
    const { sim, squash } = this;
    if (e.type === 'touch') {
      this.trailing = false;
      const hard = ramp(e.speed, 2, 14);
      squash.s = (this.calm ? 0.12 : 0.16) + hard * (this.calm ? 0.08 : 0.24);
      squash.v = 0;
      squash.angle = Math.atan2(sim.ball.vy, sim.ball.vx);
      if (e.clean && e.kind === 'spike' && !this.calm) {
        this.trail = [];
        this.trailing = true;
        this.trailColor = LOOKS[e.player.id].kit.shirt;
        this.marks.push({ kind: 'burst', x: e.x, y: e.y, t: 0, size: 1, angle: squash.angle, color: this.trailColor });
        return e.player.side === -1 ? 0.06 : 0.035;
      }
    } else if (e.type === 'floor') {
      this.trailing = false;
      squash.s = clamp(e.speed / 26, 0.05, 0.36);
      squash.v = 0;
      squash.angle = Math.PI / 2;
      if (e.live) this.marks.push({ kind: 'ring', x: e.x, y: 0, t: 0, size: clamp(e.speed / 9, 0.5, 1.2), angle: 0, color: INK });
    } else if (e.type === 'net') {
      this.trailing = false;
      if (this.calm) return 0;
      // Only the part of the net the ball is actually touching gets pushed.
      this.net.forEach((n, i) => {
        const v = lerp(NET, NET_BOTTOM, i / (NODES - 1));
        if (Math.hypot(e.x - n.x, e.y - v) < R + 0.04) n.v += e.push * 1.5;
      });
    }
    return 0;
  }

  // ---- Once per frame ------------------------------------------------------------

  draw(t: number) {
    const { ctx, sim } = this;
    this.aim(t);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const ball = { x: lerp(sim.was.x, sim.ball.x, t), y: lerp(sim.was.y, sim.ball.y, t), a: lerp(sim.was.a, sim.ball.a, t) };
    const figures = this.rigs.map((r, i) => blend(r.was, r.now, t, this.drawn[i]));

    this.court();
    this.touchDots();
    for (const m of this.marks) if (m.kind === 'ring') this.ring(m);
    figures.forEach((f, i) => this.footShadow(f, LOOKS[i].z, sim.players[i]));
    this.ballShadow(ball);
    this.drawNet(t);
    for (const i of [1, 2]) this.person(figures[i], LOOKS[i]);
    this.drawTrail(ball);
    for (const i of [3, 0]) this.person(figures[i], LOOKS[i]);
    this.drawBall(ball);
    for (const m of this.marks) if (m.kind === 'burst') this.burst(m);
    this.marker(figures[0]);
  }

  private at(x: number, y: number, z = this.ballZ): Point {
    return { x: this.left + (x + DEPTH.x * z) * this.scale, y: this.ground - (y + DEPTH.y * z) * this.scale };
  }

  private path(points: Point[], close = false) {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (close) ctx.closePath();
  }

  private court() {
    const { ctx } = this;
    const c = [this.at(-COURT, 0, 0), this.at(COURT, 0, 0), this.at(COURT, 0, 1), this.at(-COURT, 0, 1)];
    this.path(c, true);
    ctx.fillStyle = FLOOR;
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = Math.max(1, this.scale * 0.022);
    ctx.stroke();
    this.path([this.at(0, 0, 0), this.at(0, 0, 1)]);
    ctx.stroke();
  }

  private touchDots() {
    const { ctx } = this;
    const r = Math.max(2.4, this.scale * 0.042);
    ctx.globalAlpha = this.dotsLeft / 0.4;
    for (let i = 0; i < 3; i++) {
      const p = this.at(-COURT / 2 + (i - 1) * 0.26, -0.27, 0);
      this.ellipse(p.x, p.y, r, r);
      ctx.fillStyle = this.dots[i] ? LOOKS[this.dots[i].id].kit.shirt : '#e6e0d9';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private ellipse(x: number, y: number, rx: number, ry: number) {
    this.ctx.beginPath();
    this.ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  }

  private footShadow(f: Figure, z: number, p: Player) {
    const { ctx, scale } = this;
    const lo = Math.min(f.ankle.near.x, f.ankle.far.x, f.hip.x, p.y > 0.05 ? f.hip.x : f.toe.near.x, f.toe.far.x);
    const hi = Math.max(f.ankle.near.x, f.ankle.far.x, f.hip.x, f.toe.near.x, f.toe.far.x);
    const c = this.at((lo + hi) / 2, 0, z);
    ctx.fillStyle = `rgba(90, 62, 40, ${lerp(0.13, 0.06, ramp(p.y, 0, 0.9))})`;
    this.ellipse(c.x, c.y, ((hi - lo) / 2 + 0.14) * scale, 0.055 * scale);
    ctx.fill();
  }

  /** Small and dark when the ball is low, wide and pale when it is high. */
  private ballShadow(b: Point) {
    const { ctx, scale } = this;
    const h = ramp(b.y, R, 4.4);
    const c = this.at(b.x, 0);
    const r = lerp(0.15, 0.31, h) * scale;
    ctx.fillStyle = `rgba(42, 37, 35, ${lerp(0.5, 0.17, Math.sqrt(h))})`;
    this.ellipse(c.x, c.y, r, r * 0.3);
    ctx.fill();
  }

  private drawNet(t: number) {
    const { ctx, scale } = this;
    const sway = (v: number, z: number) => {
      // Fixed at the posts, free in the middle.
      const i = clamp((NET - v) / (NET - NET_BOTTOM), 0, 1) * (NODES - 1);
      const a = Math.floor(i);
      const b = Math.min(NODES - 1, a + 1);
      const x = (n: number) => lerp(this.wasNet[n], this.net[n].x, t);
      return lerp(x(a), x(b), i - a) * Math.sin(Math.PI * clamp(z, 0, 1));
    };
    const post = (z: number, color: string) => {
      this.path([this.at(0, 0, z), this.at(0, NET + 0.05, z)]);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, scale * 0.05);
      ctx.stroke();
    };
    const row = (v: number) => {
      const line: Point[] = [];
      for (let k = 0; k <= 8; k++) line.push(this.at(sway(v, k / 8), v, k / 8));
      this.path(line);
    };
    post(1, '#b9b0a6');
    ctx.strokeStyle = 'rgba(42, 37, 35, 0.3)';
    ctx.lineWidth = Math.max(0.6, scale * 0.009);
    const rows = 7;
    for (let i = 1; i < rows; i++) { row(lerp(NET, NET_BOTTOM, i / rows)); ctx.stroke(); }
    for (let k = 1; k < 5; k++) {
      const line: Point[] = [];
      for (let i = 0; i < NODES; i++) {
        const v = lerp(NET, NET_BOTTOM, i / (NODES - 1));
        line.push(this.at(sway(v, k / 5), v, k / 5));
      }
      this.path(line);
      ctx.stroke();
    }
    row(NET_BOTTOM);
    ctx.stroke();
    ctx.lineCap = 'butt';
    row(NET - 0.03);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(3, scale * 0.085);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.4, scale * 0.052);
    ctx.stroke();
    ctx.lineCap = 'round';
    post(0, INK);
  }

  private drawTrail(b: Point) {
    const { ctx, scale } = this;
    const pts = [...this.trail.slice(0, -1), b];
    if (pts.length < 4) return;
    ctx.fillStyle = this.trailColor;
    for (let i = 1; i < pts.length; i++) {
      const u = i / pts.length;
      const a = this.at(pts[i - 1].x, pts[i - 1].y);
      const c = this.at(pts[i].x, pts[i].y);
      const d = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      const nx = -(c.y - a.y) / d;
      const ny = (c.x - a.x) / d;
      const r0 = R * 0.85 * scale * ((i - 1) / pts.length);
      const r1 = R * 0.85 * scale * u;
      ctx.globalAlpha = 0.42 * u * u;
      this.path([
        { x: a.x + nx * r0, y: a.y + ny * r0 }, { x: c.x + nx * r1, y: c.y + ny * r1 },
        { x: c.x - nx * r1, y: c.y - ny * r1 }, { x: a.x - nx * r0, y: a.y - ny * r0 },
      ], true);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawBall(b: { x: number; y: number; a: number }) {
    const { ctx, scale, squash, sim } = this;
    const c = this.at(b.x, b.y);
    const r = R * scale;
    const v = Math.hypot(sim.ball.vx, sim.ball.vy);
    // Stretch along the flight, flatten against whatever it just met.
    const moving = sim.phase === 'live' || sim.phase === 'dead';
    const stretch = moving && !this.calm ? ramp(v, 5, 15) * 0.16 : 0;
    const hit = Math.abs(squash.s) > 0.03;
    const angle = hit ? squash.angle : Math.atan2(sim.ball.vy, sim.ball.vx);
    const k = clamp(1 + (hit ? -squash.s : stretch), 0.8, 1.22);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(-angle);
    ctx.scale(k, 1 / Math.sqrt(k));
    ctx.rotate(angle - b.a);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Three swirled panels, so the spin can be read.
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.55, -r * 0.5, r * 1.05, -r * 0.15);
      ctx.lineTo(r * 0.75, r * 0.85);
      ctx.quadraticCurveTo(r * 0.55, r * 0.1, 0, 0);
      ctx.fillStyle = '#f7c948';
      ctx.fill();
      ctx.lineWidth = Math.max(0.7, scale * 0.012);
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.2, scale * 0.022);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }

  private ring(m: { x: number; t: number; size: number }) {
    const { ctx, scale } = this;
    const u = m.t / 0.45;
    const e = 1 - (1 - u) ** 3;
    const c = this.at(m.x, 0);
    const r = lerp(0.15, this.calm ? 0.25 : 0.62 * m.size, e) * scale;
    ctx.strokeStyle = `rgba(42, 37, 35, ${0.45 * (1 - u)})`;
    ctx.lineWidth = Math.max(1, scale * 0.025 * (1 - u));
    this.ellipse(c.x, c.y, r, r * 0.3);
    ctx.stroke();
  }

  private burst(m: { x: number; y: number; t: number; angle: number; color: string }) {
    const { ctx, scale } = this;
    const u = m.t / 0.11;
    if (u >= 1) return;
    const e = 1 - (1 - u) ** 2;
    const c = this.at(m.x, m.y);
    ctx.strokeStyle = m.color;
    ctx.lineWidth = Math.max(1.2, scale * 0.03 * (1 - u));
    for (let i = -2; i <= 2; i++) {
      // Fan out behind the ball, away from where it is going.
      const a = -(m.angle + Math.PI) + i * 0.52;
      const r0 = lerp(0.24, 0.4, e) * scale;
      const r1 = r0 + lerp(0.2, 0.02, e) * scale * (i % 2 ? 0.7 : 1);
      this.path([{ x: c.x + Math.cos(a) * r0, y: c.y + Math.sin(a) * r0 }, { x: c.x + Math.cos(a) * r1, y: c.y + Math.sin(a) * r1 }]);
      ctx.stroke();
    }
  }

  /** A small pointer over the visitor's player until they take over. */
  private marker(f: Figure) {
    if (!this.hint) return;
    const { ctx, scale } = this;
    const bob = this.calm ? 0 : Math.sin(this.sim.time * 3.2) * 0.03;
    const c = this.at(f.head.x, f.head.y + 0.36 + bob, LOOKS[0].z);
    const s = Math.max(4.5, scale * 0.075);
    ctx.globalAlpha = this.hint;
    ctx.fillStyle = YOU.shirt;
    this.path([{ x: c.x - s, y: c.y - s * 0.6 }, { x: c.x + s, y: c.y - s * 0.6 }, { x: c.x, y: c.y + s * 0.6 }], true);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---- People ------------------------------------------------------------------------

  private person(f: Figure, look: Look) {
    const { ctx, scale } = this;
    const { kit, z } = look;
    const P = (p: Point) => this.at(p.x, p.y, z);
    /** A limb: two circles and the skin between them. */
    const limb = (a: Point, b: Point, ra: number, rb: number, color: string) => {
      const p = P(a);
      const q = P(b);
      const r0 = ra * scale;
      const r1 = rb * scale;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      ctx.fillStyle = color;
      ctx.beginPath();
      if (d <= Math.abs(r0 - r1)) ctx.arc(p.x, p.y, Math.max(r0, r1), 0, Math.PI * 2);
      else {
        const at = Math.atan2(q.y - p.y, q.x - p.x);
        const o = Math.acos((r0 - r1) / d);
        ctx.arc(p.x, p.y, r0, at + o, at - o);
        ctx.arc(q.x, q.y, r1, at - o, at + o);
        ctx.closePath();
      }
      ctx.fill();
    };
    const mix = (a: Point, b: Point, t: number): Point => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
    const leg = (side: 'near' | 'far') => {
      const skin = side === 'near' ? kit.limb : kit.back;
      const dir = f.toe[side].x >= f.ankle[side].x ? 1 : -1;
      const heel = { x: f.ankle[side].x - 0.045 * dir, y: f.ankle[side].y - 0.03 };
      limb(f.knee[side], f.ankle[side], 0.063, 0.036, skin);
      limb(f.hip, f.knee[side], 0.1, 0.064, skin);
      limb(f.hip, mix(f.hip, f.knee[side], 0.46), 0.112, 0.092, kit.shorts);
      limb(heel, f.toe[side], 0.044, 0.03, kit.shorts);
      // Knee pads. Nothing says volleyball sooner.
      const pad = mix(f.knee[side], f.ankle[side], 0.06);
      limb(mix(pad, f.hip, 0.09), mix(pad, f.ankle[side], 0.13), 0.072, 0.064, kit.pad);
    };
    const arm = (side: 'near' | 'far') => {
      const skin = side === 'near' ? kit.limb : kit.back;
      limb(f.elbow[side], f.hand[side], 0.044, 0.031, skin);
      limb(f.shoulder[side], f.elbow[side], 0.056, 0.044, skin);
      limb(f.shoulder[side], mix(f.shoulder[side], f.elbow[side], 0.42), 0.072, 0.06, side === 'near' ? kit.shirt : kit.shade);
      limb(f.hand[side], f.hand[side], 0.043, 0.043, skin);
    };

    arm('far');
    leg('far');
    limb(f.neck, f.head, 0.05, 0.05, kit.back);
    leg('near');
    limb(f.hip, f.waist, 0.114, 0.108, kit.shorts);
    limb(mix(f.hip, f.waist, 0.45), f.waist, 0.112, 0.112, kit.shirt);
    limb(f.waist, mix(f.waist, f.neck, 0.78), 0.112, 0.128, kit.shirt);

    // Head: face first, then hair on the side that is looking away.
    const h = P(f.head);
    const r = 0.122 * scale;
    if (look.tail) {
      const t = f.tail.map(P);
      ctx.strokeStyle = kit.hair;
      for (let i = 1; i < t.length; i++) {
        ctx.lineWidth = scale * lerp(0.085, 0.035, i / (t.length - 1));
        this.path([t[i - 1], t[i]]);
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(h.x, h.y);
    // Turning the head slides the face across it, so it never flips or pinches.
    const g = f.gaze;
    ctx.rotate(f.tilt * 0.75 * g);
    ctx.beginPath();
    ctx.ellipse(g * r * 0.9, r * 0.22, r * 0.24 * Math.abs(g), r * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = kit.limb;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 1.08, 0, 0, Math.PI * 2);
    ctx.fillStyle = kit.hair;
    ctx.fill();
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(g * r * 0.72, r * 0.5, r * 0.86, r * 1.02, -0.25 * g, 0, Math.PI * 2);
    ctx.fillStyle = kit.limb;
    ctx.fill();
    ctx.restore();

    arm('near');
  }
}
