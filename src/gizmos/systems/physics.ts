/**
 * Two spinning tops in a dish, seen from above. Units are cm, g and seconds.
 *
 * Nothing here knows which build "should" win. Attack, stamina and recoil all
 * fall out of three things: friction at the tip, drag on the ring, and rigid
 * body impulses when teeth meet.
 */
import type { Build } from './parts.ts';

export type ArenaId = 'stadium' | 'kadai';
export interface Arena {
  id: ArenaId;
  /** Radius of the playing surface. */
  radius: number;
  /** Surface height is curve * r^2 (plus a steeper wall term for the wok). */
  curve: number;
  wall: number;
  friction: number;
  /** Whether a tip can plant itself here: 1 on textured plastic, 0 on slick steel. */
  foothold: number;
  /** Center angles of knockout pockets. */
  pockets: number[];
  pocketHalf: number;
}

const TAU = Math.PI * 2;
export const arenas: Record<ArenaId, Arena> = {
  stadium: {
    id: 'stadium',
    radius: 15,
    curve: 0.0034,
    wall: 0,
    friction: 0.18,
    foothold: 1,
    pockets: [Math.PI / 2, Math.PI / 2 + TAU / 3, Math.PI / 2 + (2 * TAU) / 3],
    pocketHalf: 0.44,
  },
  kadai: { id: 'kadai', radius: 15, curve: 0.01, wall: 0.000045, friction: 0.08, foothold: 0, pockets: [], pocketHalf: 0 },
};

export const height = (arena: Arena, r: number) => arena.curve * r * r + arena.wall * r ** 4;
export const slope = (arena: Arena, r: number) => 2 * arena.curve * r + 4 * arena.wall * r ** 3;

/** Signed angle from one bearing to another. */
const between = (from: number, to: number) => ((((to - from) % TAU) + TAU * 1.5) % TAU) - Math.PI;

export function inPocket(arena: Arena, angle: number) {
  return arena.pockets.some((center) => Math.abs(between(center, angle)) < arena.pocketHalf);
}

const G = 981;
const HUB_MASS = 9;
const HUB_INERTIA = 9;
const CG = 1.6;
/** Height of the ring's lower face, which sets how far over a fallen top leans. */
const UNDERSIDE = 1.86;
const AIR = 0.0047;
const BEARING = 88;
const STEP = 1 / 480;
/** Below this spin (rad/s) a fallen top is lying still. */
const REST = 0.6;
/** How much a planted tip counts when locked teeth shove both tops apart. */
const BRACE = 120;
/** Outward speed (cm/s) that carries a top over the lip of a pocket. */
const LIP = 30;

export interface Top {
  build: Build;
  mass: number;
  inertia: number;
  reach: number;
  /** Spin below which gravity beats the gyroscope (the sleeping top condition). */
  critical: number;
  launch: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  tilt: number;
  phase: number;
  state: 'spinning' | 'toppled' | 'out';
  /** Height below the dish once it drops into a pocket. */
  fall: number;
}

export function massOf(b: Build) {
  const mass = b.ring.mass + b.disk.mass + HUB_MASS;
  const inertia = b.ring.inertia + b.disk.inertia + HUB_INERTIA;
  const across = inertia / 2 + mass * CG * CG;
  return { mass, inertia, critical: (2 * Math.sqrt(across * mass * G * CG)) / inertia };
}

/**
 * Rip speed. The strip can only spin the gear as fast as the hand moves, and
 * the hand only has so much work in it, so a high inertia build leaves the
 * launcher slower for the same pull.
 */
export function launchSpin(b: Build, quality: number) {
  const { inertia } = massOf(b);
  const hand = 620 * quality;
  const work = 6.2e6 * quality * quality;
  return 1 / Math.sqrt(1 / (hand * hand) + inertia / (2 * work));
}

export const toRpm = (spin: number) => (spin * 60) / TAU;

function makeTop(b: Build, quality: number, from: number, phase: number, tilt: number): Top {
  const { mass, inertia, critical } = massOf(b);
  const launch = launchSpin(b, quality);
  return {
    build: b,
    mass,
    inertia,
    critical,
    launch,
    reach: b.ring.reach,
    x: Math.cos(from) * 7.5,
    y: Math.sin(from) * 7.5,
    vx: -Math.sin(from) * 34,
    vy: Math.cos(from) * 34,
    spin: launch,
    angle: 0,
    tilt,
    phase,
    state: 'spinning',
    fall: 0,
  };
}

export interface Hit {
  x: number;
  y: number;
  /** Direction from you to the rival. */
  nx: number;
  ny: number;
  /** Speed change of the lighter top, cm/s. */
  force: number;
}

export type Outcome = { winner: 'you' | 'rival'; by: 'knockout' | 'outspin'; time: number };

export class Battle {
  arena: Arena;
  you: Top;
  rival: Top;
  time = 0;
  hits: Hit[] = [];
  outcome: Outcome | null = null;
  private seed: number;
  private debt = 0;

  constructor(arena: Arena, yours: Build, theirs: Build, quality: number, wobble = 0, seed = 1) {
    this.arena = arena;
    this.seed = Math.floor(seed * 4294967295);
    // Opposite sides of the dish, at any angle to the pockets, so neither top
    // owns the better seat. No two hands let go at quite the same lean.
    const base = this.random() * TAU;
    const phase = this.random() * TAU;
    const lean = () => 0.02 + this.random() * 0.02;
    this.you = makeTop(yours, quality, base, phase, lean() + wobble * 0.12);
    this.rival = makeTop(theirs, 0.88, base + Math.PI, phase + Math.PI, lean());
  }

  /** Both tops are lying still. */
  get settled() {
    return this.you.spin === 0 && this.rival.spin === 0;
  }

  /** Repeatable for a given seed. */
  private random() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Advance by a frame. New hits are left in `hits` for the renderer. */
  advance(dt: number) {
    this.hits.length = 0;
    if (this.settled) return;
    this.debt += Math.min(dt, 0.05);
    while (this.debt >= STEP) {
      this.debt -= STEP;
      this.time += STEP;
      this.move(this.you);
      this.move(this.rival);
      this.collide();
      this.judge();
    }
  }

  private move(top: Top) {
    const { arena } = this;
    if (top.state !== 'spinning' && top.spin < REST) {
      top.spin = top.vx = top.vy = 0;
      return;
    }
    top.angle = (top.angle + top.spin * STEP) % TAU;

    if (top.state === 'out') {
      top.fall = Math.min(top.fall + (6 + top.fall * 9) * STEP * 3, 2.4);
      top.x += top.vx * STEP;
      top.y += top.vy * STEP;
      const far = Math.hypot(top.x, top.y) / (arena.radius + 2.9);
      if (far > 1) { top.x /= far; top.y /= far; }
      this.shelve(top);
      const settle = Math.exp(-7 * STEP);
      top.vx *= settle;
      top.vy *= settle;
      top.spin *= Math.exp(-1.6 * STEP);
      top.tilt += (0.5 - top.tilt) * 2 * STEP;
      return;
    }

    const r = Math.hypot(top.x, top.y);
    const ux = r > 1e-4 ? top.x / r : 1;
    const uy = r > 1e-4 ? top.y / r : 0;
    const grade = slope(arena, r);
    let ax = (-G * grade * ux) / (1 + grade * grade);
    let ay = (-G * grade * uy) / (1 + grade * grade);

    // The tip rides on the uphill edge of its contact patch, plus a little
    // toward wherever the axis is currently leaning.
    const { patch, grip } = top.build.tip;
    const lean = Math.min(1, grade / 0.16);
    const nod = Math.min(0.9, 0.45 + top.tilt * 2);
    const cx = patch * (ux * lean * 0.4 + Math.cos(top.phase) * nod);
    const cy = patch * (uy * lean * 0.4 + Math.sin(top.phase) * nod);
    const slipX = top.vx - top.spin * cy;
    const slipY = top.vy + top.spin * cx;
    const slip = Math.hypot(slipX, slipY);
    const mu = arena.friction * grip * (slip / (slip + 9));
    const fx = slip > 0 ? (-mu * G * slipX) / slip : 0;
    const fy = slip > 0 ? (-mu * G * slipY) / slip : 0;
    ax += fx;
    ay += fy;
    // A fallen top digs its ring in: it slides and rolls only while it turns.
    const alive = top.state === 'toppled' ? Math.min(1, top.spin / 25) : 1;
    ax *= alive;
    ay *= alive;
    // The same force that drives the top around the dish brakes its spin.
    let spinLoss = (-(cx * fy - cy * fx) * top.mass) / top.inertia;
    // Pivot rub over the patch, bearing loss and air drag on the ring.
    spinLoss += (arena.friction * grip * top.mass * G * patch * 0.4 + BEARING * 4) / top.inertia;
    spinLoss += (AIR * top.build.ring.drag * top.spin * top.spin) / top.inertia;

    top.vx += ax * STEP;
    top.vy += ay * STEP;
    top.x += top.vx * STEP;
    top.y += top.vy * STEP;
    top.spin = Math.max(0, top.spin - spinLoss * STEP);

    // Precession speeds up as spin drops, then the lean runs away.
    const rate = (top.mass * G * CG) / (top.inertia * Math.max(top.spin, 25));
    top.phase = (top.phase + Math.min(rate, 26) * alive * STEP) % TAU;
    const margin = top.critical / Math.max(top.spin, 8) - 1;
    if (margin > 0) top.tilt += (top.tilt + 0.03) * Math.min(margin * 5, 5) * STEP;
    else top.tilt += (0.022 - top.tilt) * Math.min(3, -margin * 6) * STEP;

    if (top.tilt > 0.46) top.state = 'toppled';
    if (top.state === 'toppled') {
      // Ring edge scraping the floor.
      top.spin *= Math.exp(-2.6 * STEP);
      top.tilt += (Math.atan(UNDERSIDE / top.reach) - top.tilt) * 9 * STEP;
      const scrape = Math.exp(-(2.2 + 8 * (1 - alive)) * STEP);
      top.vx *= scrape;
      top.vy *= scrape;
    }
    this.edge(top);
  }

  /** The side walls of a pocket nudge a fallen top in until its ring fits. */
  private shelve(top: Top) {
    const { pockets, pocketHalf } = this.arena;
    const r = Math.hypot(top.x, top.y);
    const angle = Math.atan2(top.y, top.x);
    for (const center of pockets) {
      const off = between(center, angle);
      const over = Math.abs(off) - (pocketHalf - top.reach / r);
      if (over <= 0 || Math.abs(off) > pocketHalf + 0.1) continue;
      const turn = -Math.sign(off) * over * (1 - Math.exp(-14 * STEP));
      const x = top.x;
      top.x -= top.y * turn;
      top.y += x * turn;
      // Stop sliding along the pocket; keep whatever carries it outward.
      const out = (top.vx * top.x + top.vy * top.y) / (r * r);
      top.vx = out * top.x;
      top.vy = out * top.y;
    }
  }

  private edge(top: Top) {
    const { arena } = this;
    const r = Math.hypot(top.x, top.y);
    if (r < arena.radius - top.reach) return;
    const ux = top.x / r;
    const uy = top.y / r;
    const out = top.vx * ux + top.vy * uy;
    if (inPocket(arena, Math.atan2(top.y, top.x))) {
      if (r <= arena.radius || out <= 0) return;
      if (out > LIP) {
        top.state = 'out';
        return;
      }
      // Wandering is not enough. A low lip turns it back.
      top.vx -= 1.45 * out * ux;
      top.vy -= 1.45 * out * uy;
      return;
    }
    const limit = arena.radius - top.reach;
    top.x = ux * limit;
    top.y = uy * limit;
    if (out <= 0) return;
    top.vx -= 1.45 * out * ux;
    top.vy -= 1.45 * out * uy;
    // The spinning ring rolls along the wall for a moment.
    const kick = Math.min(out * 0.18, 14);
    top.vx += -uy * -kick;
    top.vy += ux * -kick;
    top.spin = Math.max(0, top.spin - (kick * top.mass * top.reach) / top.inertia);
  }

  /** A wide, grippy tip digs in and holds its ground. */
  private footing(top: Top) {
    const { grip, patch } = top.build.tip;
    return 1 + BRACE * this.arena.foothold * (grip * patch) ** 2;
  }

  private collide() {
    const a = this.you;
    const b = this.rival;
    if (a.state === 'out' || b.state === 'out') return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const gap = d - a.reach - b.reach;
    if (gap > 0) return;
    const stacked = d < 1e-4;
    const nx = stacked ? 1 : dx / d;
    const ny = stacked ? 0 : dy / d;

    const total = a.mass + b.mass;
    a.x += (nx * gap * b.mass) / total;
    a.y += (ny * gap * b.mass) / total;
    b.x -= (nx * gap * a.mass) / total;
    b.y -= (ny * gap * a.mass) / total;

    // Both tops spin the same way, so their edges meet head on. A tooth tilts
    // the contact normal, turning some of that surface speed into a shove. It
    // can throw them off to either side, but it always costs both of them spin.
    const bite = a.build.ring.bite + b.build.ring.bite;
    const tooth = bite * (0.15 + 0.85 * this.random() ** 2);
    const c = Math.cos(tooth);
    const s = Math.sin(tooth);
    const side = this.random() < 0.5 ? -s : s;
    const mx = nx * c - ny * side;
    const my = ny * c + nx * side;
    const surface = a.spin * a.reach + b.spin * b.reach;
    const approach = (a.vx - b.vx) * mx + (a.vy - b.vy) * my + surface * s;
    if (approach <= 0) return;

    const armA = a.reach * s;
    const armB = b.reach * s;
    const inverse = 1 / a.mass + 1 / b.mass + (armA * armA) / a.inertia + (armB * armB) / b.inertia;
    const j = (1.28 * approach) / inverse;
    // Locked teeth lever against whichever tip has the better footing, so the
    // top on its toes takes the larger share of the shove.
    const footA = this.footing(a);
    const footB = this.footing(b);
    const pushA = (2 * j * footB) / (footA + footB) / a.mass;
    const pushB = (2 * j * footA) / (footA + footB) / b.mass;
    a.vx -= pushA * mx;
    a.vy -= pushA * my;
    b.vx += pushB * mx;
    b.vy += pushB * my;
    // Glancing rub between the rings, on top of the tooth itself.
    const rub = j * 0.0067;
    a.spin = Math.max(0, a.spin - (j * armA + rub * a.reach) / a.inertia);
    b.spin = Math.max(0, b.spin - (j * armB + rub * b.reach) / b.inertia);

    const force = j / Math.min(a.mass, b.mass);
    a.tilt = Math.min(a.tilt + (force / a.mass) * 0.012, 0.3 + a.tilt * 0.35);
    b.tilt = Math.min(b.tilt + (force / b.mass) * 0.012, 0.3 + b.tilt * 0.35);
    this.hits.push({ x: a.x + nx * a.reach, y: a.y + ny * a.reach, nx, ny, force });
  }

  private judge() {
    if (this.outcome) return;
    const { you, rival } = this;
    const down = you.state !== 'spinning';
    if (!down && rival.state === 'spinning') return;
    // If both go in the same instant, the one with more spin left takes it.
    const both = down && rival.state !== 'spinning';
    const lost = both ? (you.spin < rival.spin ? you : rival) : down ? you : rival;
    this.outcome = {
      winner: lost === this.you ? 'rival' : 'you',
      by: lost.state === 'out' ? 'knockout' : 'outspin',
      time: this.time,
    };
  }
}
