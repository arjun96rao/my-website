/**
 * Renderer-independent motion core.
 *
 * Landing: every piece falls fast, decelerates to a stop just above the studs it will
 * engage, then seats with a short second click and a hair of rebound. Levels land
 * bottom → top, bricks of one level a few hundredths apart.
 *
 * Inspecting: a brick never moves sideways while studs are engaged. The gaps below
 * and above its level open first, the slide is gated on real clearance, and the way
 * back runs strictly in reverse (slide home, then seat). A brick boxed in on every
 * side cannot slide, so it rises a little inside the opened gaps instead.
 */
import {
  HOVER_GHOST,
  INTRO_BRICK_STAGGER,
  INTRO_DROP,
  INTRO_FALL,
  INTRO_HOLD,
  INTRO_HOVER,
  INTRO_LEVEL_SPREAD,
  INTRO_LEVEL_STAGGER,
  INTRO_REBOUND,
  INTRO_REBOUND_TIME,
  INTRO_SEAT,
  LIFT,
  LIFT_CLOSE_TIME,
  LIFT_OPEN_TIME,
  POP_LIFT,
  SLIDE_GATE,
  SLIDE_TIME,
  STUD_CLEARANCE,
  STUD_HEIGHT,
} from "./constants";
import { FACE_DIRS, type Model } from "./model";
import type { Ray } from "./types";

export interface CoreState {
  /** Inspected piece (hovered or pinned), or -1. */
  active: number;
  /** Era lit by the scrubber or a tap; the others ghost. -1 shows every era solid. */
  focusEra: number;
  /** Era of the hovered brick: the others recede a little. -1 when nothing is hovered. */
  hoverEra: number;
  /** Per level: gap below it, and the accumulated lift of the level. */
  readonly gap: Float32Array;
  readonly slabLift: Float32Array;
  /** Per piece. `slide` is the 0..1 progress of the slide-out (or of the pop, with no free axis). */
  readonly slide: Float32Array;
  readonly glow: Float32Array;
  readonly dim: Float32Array;
  readonly off: Float32Array;
  readonly visible: Uint8Array;
  /** Seconds into the landing, or -1 when it is not playing. */
  introT: number;
  /** Frames in which a piece was off-axis with less than the hard stud clearance. */
  violations: number;
  minClearWhileSliding: number;
}

export interface Core {
  readonly state: CoreState;
  /** Advances the motion; returns true while anything is still moving. */
  step(dt: number): boolean;
  startIntro(): void;
  endIntro(): void;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3;
const easeInQuad = (t: number) => clamp01(t) ** 2;

/** Critically damped smoothing: starts gently, lands gently, never overshoots. */
function smoothDamp(cur: number, target: number, vel: Float32Array, i: number, time: number, dt: number): number {
  const omega = 2 / time;
  const x = omega * dt;
  const ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel[i] + omega * change) * dt;
  vel[i] = (vel[i] - omega * temp) * ex;
  let out = target + (change + temp) * ex;
  if (target - cur > 0 === out > target) {
    out = target;
    vel[i] = 0;
  }
  return out;
}

export function createCore(model: Model): Core {
  const n = model.pieces.length;
  const levels = model.slabs.length;
  const state: CoreState = {
    active: -1,
    focusEra: -1,
    hoverEra: -1,
    gap: new Float32Array(levels),
    slabLift: new Float32Array(levels),
    slide: new Float32Array(n),
    glow: new Float32Array(n),
    dim: new Float32Array(n),
    off: new Float32Array(n * 3),
    visible: new Uint8Array(n).fill(1),
    introT: -1,
    violations: 0,
    minClearWhileSliding: Number.POSITIVE_INFINITY,
  };
  const velGap = new Float32Array(levels);
  const velSlide = new Float32Array(n);
  const want = new Uint8Array(levels + 1);
  const introY = new Float32Array(n);
  const flash = new Float32Array(n);
  const seated = new Uint8Array(n).fill(1);

  // Landing schedule: levels bottom → top, bricks of a level slightly apart.
  const delay = new Float32Array(n);
  let introDur = 0;
  for (const p of model.pieces) {
    const count = model.slabs[p.slab].pieces.length;
    const stagger = count > 1 ? Math.min(INTRO_BRICK_STAGGER, INTRO_LEVEL_SPREAD / (count - 1)) : 0;
    delay[p.index] = p.slab * INTRO_LEVEL_STAGGER + p.order * stagger;
    introDur = Math.max(introDur, delay[p.index] + INTRO_FALL + INTRO_HOLD + INTRO_SEAT + INTRO_REBOUND_TIME);
  }

  function startIntro() {
    state.introT = 0;
    state.active = -1;
    for (let k = 0; k < n; k++) {
      state.visible[k] = 0;
      state.slide[k] = 0;
      velSlide[k] = 0;
      introY[k] = INTRO_DROP;
      seated[k] = 0;
      flash[k] = 0;
    }
  }

  function endIntro() {
    state.introT = -1;
    for (let k = 0; k < n; k++) {
      state.visible[k] = 1;
      introY[k] = 0;
      seated[k] = 1;
    }
  }

  /** A brick needs the gap below its level and the gap above it. */
  const mark = (slab: number) => {
    if (slab > 0) want[slab] = 1;
    if (slab + 1 < levels) want[slab + 1] = 1;
  };

  function step(dt: number): boolean {
    let moving = false;
    const intro = state.introT >= 0;

    if (intro) {
      state.introT += dt;
      moving = true;
      for (let k = 0; k < n; k++) {
        const tau = state.introT - delay[k];
        if (tau < 0) {
          state.visible[k] = 0;
          continue;
        }
        state.visible[k] = 1;
        if (tau < INTRO_FALL) {
          // Fast descent that decelerates to a stop just above the studs.
          introY[k] = INTRO_HOVER + (INTRO_DROP - INTRO_HOVER) * (1 - easeOutCubic(tau / INTRO_FALL));
        } else if (tau < INTRO_FALL + INTRO_HOLD) {
          introY[k] = INTRO_HOVER;
        } else if (tau < INTRO_FALL + INTRO_HOLD + INTRO_SEAT) {
          // The click: a short accelerating push onto the studs.
          introY[k] = INTRO_HOVER * (1 - easeInQuad((tau - INTRO_FALL - INTRO_HOLD) / INTRO_SEAT));
        } else {
          // Seated. The studs give a hair and settle: one small half-wave, then rest.
          const back = (tau - INTRO_FALL - INTRO_HOLD - INTRO_SEAT) / INTRO_REBOUND_TIME;
          introY[k] = back < 1 ? INTRO_REBOUND * Math.sin(Math.PI * back) : 0;
          if (!seated[k]) {
            seated[k] = 1;
            flash[k] = 1;
          }
        }
      }
      if (state.introT >= introDur) endIntro();
    }

    // Which gaps must be open: the inspected brick, and any brick still off its grid.
    want.fill(0);
    const active = state.active >= 0 ? model.pieces[state.active] : null;
    if (active && active.kind === "brick" && !intro) mark(active.slab);
    for (let k = 0; k < n; k++) if (state.slide[k] > 0) mark(model.pieces[k].slab);

    let lift = 0;
    for (let s = 1; s < levels; s++) {
      const target = want[s] ? LIFT : 0;
      const before = state.gap[s];
      state.gap[s] = smoothDamp(before, target, velGap, s, target > before ? LIFT_OPEN_TIME : LIFT_CLOSE_TIME, dt);
      if (Math.abs(state.gap[s] - target) < 0.0008) {
        state.gap[s] = target;
        velGap[s] = 0;
      }
      if (state.gap[s] !== before) moving = true;
      lift += state.gap[s];
      state.slabLift[s] = lift;
    }

    for (let k = 0; k < n; k++) {
      const p = model.pieces[k];
      const below = p.slab > 0 ? state.gap[p.slab] : Number.POSITIVE_INFINITY;
      const above = p.slab + 1 < levels ? state.gap[p.slab + 1] : Number.POSITIVE_INFINITY;
      const clear = Math.min(below, above);

      // Phase gate: sideways (or up, for a boxed-in brick) only once the studs are really clear.
      const target = k === state.active && p.kind === "brick" && !intro && clear >= SLIDE_GATE ? 1 : 0;
      const before = state.slide[k];
      state.slide[k] = smoothDamp(before, target, velSlide, k, SLIDE_TIME, dt);
      if (Math.abs(state.slide[k] - target) < 0.003) {
        state.slide[k] = target;
        velSlide[k] = 0;
      }
      if (state.slide[k] !== before) moving = true;

      const dir = p.dir ? FACE_DIRS[p.dir] : null;
      const horiz = dir ? state.slide[k] * p.slideDist : 0;
      if (horiz > 1e-5) {
        if (clear < state.minClearWhileSliding) state.minClearWhileSliding = clear;
        if (clear < STUD_CLEARANCE) state.violations++;
      }
      // No free axis: a small rise inside the gap above, well short of the level over it.
      const pop = dir ? 0 : state.slide[k] * POP_LIFT;
      state.off[k * 3] = dir ? dir.x * horiz : 0;
      state.off[k * 3 + 1] = state.slabLift[p.slab] + introY[k] + pop;
      state.off[k * 3 + 2] = dir ? dir.z * horiz : 0;

      // Ghost every era but the focused one; while a brick is only hovered the other
      // eras recede part of the way. An inspected brick is always solid.
      let dimTarget = 0;
      if (k !== state.active) {
        if (state.focusEra >= 0) dimTarget = p.era !== state.focusEra ? 1 : 0;
        else if (state.hoverEra >= 0 && p.era !== state.hoverEra) dimTarget = HOVER_GHOST;
      }
      const dimBefore = state.dim[k];
      state.dim[k] += (dimTarget - dimBefore) * (1 - Math.exp(-7 * dt));
      if (Math.abs(state.dim[k] - dimTarget) < 0.004) state.dim[k] = dimTarget;
      if (state.dim[k] !== dimBefore) moving = true;

      // Calm highlight: the inspected brick lifts, its neighbours step back a little.
      if (flash[k] > 0) {
        flash[k] *= Math.exp(-6.5 * dt);
        if (flash[k] < 0.01) flash[k] = 0;
        moving = true;
      }
      let glowTarget = 0;
      if (state.active >= 0) glowTarget = k === state.active ? 1 : -0.5;
      glowTarget = Math.max(glowTarget, flash[k] * 0.7);
      const glowBefore = state.glow[k];
      state.glow[k] += (glowTarget - glowBefore) * (1 - Math.exp(-9 * dt));
      if (Math.abs(state.glow[k] - glowTarget) < 0.004) state.glow[k] = glowTarget;
      if (state.glow[k] !== glowBefore) moving = true;
    }
    return moving;
  }

  return { state, step, startIntro, endIntro };
}

/**
 * Nearest visible piece hit by a ray, or -1. Pieces only ever translate, so each is
 * an axis-aligned box (studs included). `state` may be a snapshot of an earlier moment.
 */
export function pickPiece(model: Model, state: Pick<CoreState, "off" | "visible">, ray: Ray): number {
  const o = [ray.ox, ray.oy, ray.oz];
  const d = [ray.dx, ray.dy, ray.dz];
  let best = -1;
  let bestT = Number.POSITIVE_INFINITY;
  for (let k = 0; k < model.pieces.length; k++) {
    if (!state.visible[k]) continue;
    const p = model.pieces[k];
    const cx = p.cx + state.off[k * 3];
    const y0 = p.y0 + state.off[k * 3 + 1];
    const cz = p.cz + state.off[k * 3 + 2];
    const mn = [cx - p.hx, y0, cz - p.hz];
    const mx = [cx + p.hx, y0 + p.h + STUD_HEIGHT * 0.8, cz + p.hz];
    let t0 = 0;
    let t1 = Number.POSITIVE_INFINITY;
    let hit = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) {
        if (o[a] < mn[a] || o[a] > mx[a]) {
          hit = false;
          break;
        }
        continue;
      }
      let ta = (mn[a] - o[a]) / d[a];
      let tb = (mx[a] - o[a]) / d[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) {
        hit = false;
        break;
      }
    }
    if (hit && t0 < bestT) {
      bestT = t0;
      best = k;
    }
  }
  return best;
}
