/* Shared vocabulary: geometry, springs, and the thread itself. */
export type Pt = [number, number];
export interface Rect { x: number; y: number; w: number; h: number }

/** What every scene is handed each frame. All units are CSS pixels. */
export interface Env {
  ctx: CanvasRenderingContext2D;
  /** Stage width. */
  W: number;
  /** Bottom of the play area; the pull ring lives below it. */
  B: number;
  /** Size unit: about 1 on a laptop, smaller on a phone. */
  u: number;
  t: number;
  /** Reduced motion: show outcomes, skip the journey. */
  still: boolean;
  /** True while a pointer holds the scene's handle. */
  held: boolean;
  /** True while the keyboard slider has visible focus. */
  focused: boolean;
  /** Seconds since the visitor last did anything. */
  lull: number;
  /** Idle motion (sway, invitations) from 1 down to 0 once the visitor goes quiet. */
  air: number;
  wobble: Wobble;
}

/** A grab area, with an optional CSS clip-path so it can hug a curve. */
export interface Zone extends Rect { clip?: string }

export interface Control {
  readonly label: string;
  min: number;
  max: number;
  get(): number;
  set(value: number): void;
  text(): string;
}

export interface Scene {
  question: string;
  hint: string;
  answer: string;
  tint: string;
  control?: Control;
  /** True once the visitor has seen the thing the question is about. */
  found: boolean;
  /** Can the thread be strummed in this scene? */
  strum: boolean;
  /** The last drawn thread, tail end first. Used for strumming. */
  line: Pt[];
  enter(e: Env): void;
  layout(e: Env): void;
  /** Where a finger can grab. Everything outside it still scrolls the page. */
  zone(e: Env): Zone | null;
  press?(e: Env, x: number, y: number): void;
  drag?(e: Env, x: number, y: number): void;
  release?(e: Env): void;
  /** Enter or Space on the slider: the keyboard's version of a tap. */
  act?(e: Env): void;
  step(e: Env, dt: number): void;
  /** True when the next frame would look just like this one. */
  settled(e: Env): boolean;
  /** Where the scene's thread ends and the loose tail begins. */
  anchor(e: Env): Pt;
  /** r runs from 0 (nothing knitted yet) to 1 (all of it). */
  draw(e: Env, r: number): void;
}

/* The same four tokens as global.css. */
export const PAPER = '#ffffff';
export const INK = '#111111';
export const QUIET = '#6a6a6a';
export const RULE = '#dddddd';
export const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

/** After this long without a visitor, idle motion fades out and the page can sleep. */
export const LULL = 10;
export const asleep = (e: Env) => e.air === 0 && e.lull >= LULL;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => { k = clamp(k); return k * k * (3 - 2 * k); };

export class Spring {
  v = 0;
  constructor(public x: number, public k = 260, public c = 16, public to = x) {}
  step(dt: number) {
    this.v += ((this.to - this.x) * this.k - this.v * this.c) * dt;
    this.x += this.v * dt;
    if (Math.abs(this.to - this.x) < 0.002 && Math.abs(this.v) < 0.05) this.jump(this.to);
  }
  get calm() { return this.v === 0 && this.x === this.to; }
  jump(x: number) { this.x = this.to = x; this.v = 0; }
}

/** A plucked string: sideways displacement that travels along the thread. */
export class Wobble {
  private n = 96;
  private d = new Float32Array(96);
  private v = new Float32Array(96);
  private quiet = true;

  calm() { this.d.fill(0); this.v.fill(0); this.quiet = true; }
  isCalm() { return this.quiet; }

  step(dt: number) {
    if (this.quiet) return;
    const { n, d, v } = this;
    for (let i = 1; i < n - 1; i++) {
      v[i] += ((d[i - 1] - 2 * d[i] + d[i + 1]) * 3200 - d[i] * 60 - v[i] * 3.2) * dt;
    }
    let moving = false;
    for (let i = 1; i < n - 1; i++) {
      d[i] = clamp(d[i] + v[i] * dt, -26, 26);
      if (Math.abs(d[i]) > 0.04 || Math.abs(v[i]) > 1.5) moving = true;
    }
    if (!moving) this.calm();
  }

  /** Displacement at s, a fraction of the thread's length. */
  at(s: number) {
    const f = clamp(s) * (this.n - 1);
    const i = Math.min(this.n - 2, Math.floor(f));
    return lerp(this.d[i], this.d[i + 1], f - i);
  }

  pluck(s: number, push: number) {
    const c = s * (this.n - 1);
    this.quiet = false;
    for (let i = 1; i < this.n - 1; i++) this.v[i] += push * Math.exp(-((i - c) ** 2) / 10);
  }

  /** A still string costs nothing: the same points come straight back. */
  bend(pts: Pt[]): Pt[] {
    if (this.quiet || pts.length < 3) return pts;
    const L = lengths(pts);
    const total = L[L.length - 1] || 1;
    return pts.map((p, i) => {
      const [nx, ny] = normal(pts, i);
      const k = this.at(L[i] / total);
      return [p[0] + nx * k, p[1] + ny * k];
    });
  }
}

export function normal(pts: Pt[], i: number): Pt {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
  return [-dy / m, dx / m];
}

export function lengths(pts: Pt[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) {
    out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return out;
}

/** Keep the first r of a line, by length. */
export function head(pts: Pt[], r: number): Pt[] {
  if (r >= 1) return pts;
  if (r <= 0 || pts.length < 2) return pts.slice(0, 1);
  const L = lengths(pts), want = L[L.length - 1] * r, out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (L[i] >= want) {
      const k = (want - L[i - 1]) / (L[i] - L[i - 1] || 1);
      out.push([lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]);
      break;
    }
    out.push(pts[i]);
  }
  return out;
}

/** n points along a cubic curve, not counting its start. */
export function cubic(a: Pt, b: Pt, c: Pt, d: Pt, n = 26): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n, m = 1 - t;
    const at = (k: 0 | 1) =>
      m * m * m * a[k] + 3 * m * m * t * b[k] + 3 * m * t * t * c[k] + t * t * t * d[k];
    return [at(0), at(1)] as Pt;
  });
}

export function stroke(
  ctx: CanvasRenderingContext2D, pts: Pt[], color: string | CanvasGradient, width = 2,
) {
  if (pts.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of pts) ctx.lineTo(p[0], p[1]);
  ctx.stroke();
}

export function label(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  color = QUIET, align: CanvasTextAlign = 'center', size = 12,
) {
  ctx.font = `500 ${size}px ${SANS}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** The one handle used everywhere: a small open circle that breathes until touched. */
export function handle(
  e: Env, x: number, y: number, invite: boolean, held = e.held, r = 7, focused = e.focused,
) {
  const { ctx } = e;
  ctx.strokeStyle = INK;
  const ring = (radius: number, width: number) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 7);
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (invite && !e.still && e.air > 0) {
    const k = (e.t * 0.7) % 1, was = ctx.globalAlpha;
    ctx.globalAlpha = was * 0.4 * (1 - k) * e.air;
    ring(r + k * 16, 1.5);
    ctx.globalAlpha = was;
  }
  ctx.beginPath();
  ctx.arc(x, y, held ? r + 2 : r, 0, 7);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ring(held ? r + 2 : r, 2);
  if (focused) ring(r + 6, 2);
}

/** Small seeded generator, so one run of luck can be replayed at a different price. */
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
