/**
 * Renderer-independent motion core.
 *
 * Landing: every piece falls fast, decelerates to a stop just above the studs it will
 * engage, then seats with a short second click and a hair of rebound. Landing groups
 * follow the timeline bottom → top (on the shared level Cerner lands first, then the
 * COVID transition behind it), bricks of one group a few hundredths apart.
 *
 * Inspecting: a brick never moves sideways while studs are engaged. The gaps below
 * and above its slab open first, the slide is gated on real clearance, and the way
 * back runs strictly in reverse (slide home, then seat). A brick boxed in on every
 * side cannot slide, so it rises a little inside the opened gaps instead.
 *
 * Exploding obeys the same rule at full scale: every gap opens past the stud
 * clearance, only then do the pieces spread away from the centre of their slab, and
 * the way back slides everything home before the gaps close.
 *
 * Re-seating is mapped to distance, not to time: a closing gap approaches briskly,
 * slows right above the studs to line up, then accelerates onto them and gives a hair
 * of rebound. It can turn round at any point.
 */
import {
  BURST_RISE,
  BURST_TIME,
  EXPLODE_CASCADE,
  EXPLODE_GAP,
  EXPLODE_SPREAD,
  EXPLODE_SPREAD_TIME,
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
  LAYER_REACH_BUDGET,
  LAYER_SPREAD_MAX,
  LAYER_SPREAD_MIN,
  LAYER_SPREAD_TIME,
  LIFT,
  LIFT_OPEN_TIME,
  PLATE_NAME_DIM,
  POP_LIFT,
  SEAT_ALIGN_SPEED,
  SEAT_APPROACH_GAP,
  SEAT_APPROACH_SPEED,
  SEAT_BRAKE,
  SEAT_CLICK_SPEED,
  SEAT_RAMP,
  SEAT_REBOUND,
  SEAT_REBOUND_TIME,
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
  /** Era lit by the scrubber or a tap. -1 is the full-stack base view. */
  focusEra: number;
  /** Era of the hovered brick; it takes the focus while the hover lasts. -1 when nothing is hovered. */
  hoverEra: number;
  /** Target of the holdable exploded view. */
  exploded: boolean;
  /** Per slab: gap below it, and the accumulated lift of the slab. */
  readonly gap: Float32Array;
  readonly slabLift: Float32Array;
  /** Per piece. `slide` is the 0..1 progress of the slide-out (or of the pop, with no free axis). */
  readonly slide: Float32Array;
  /** 0..1 progress of the exploded spread. */
  spread: number;
  /** Per blueprint tier: 0..1 target and smoothed live progress of single-layer lateral spread. */
  readonly tierTarget: Float32Array;
  readonly tierSpread: Float32Array;
  /** 0..1 share of the full exploded rise, beyond what an inspection lifts (for the camera fit). */
  rise: number;
  /** Per piece: highlight of the inspected brick (and the flash of a landing). */
  readonly glow: Float32Array;
  /** Per piece: 1 while its era is the one in focus. */
  readonly focus: Float32Array;
  /** Per piece: opacity of its face label (brick title or era name). */
  readonly textOp: Float32Array;
  readonly off: Float32Array;
  readonly visible: Uint8Array;
  /** Bumped whenever any piece transform, visibility, or highlight state changes. */
  version: number;
  /** Seconds into the landing, or -1 when it is not playing. */
  introT: number;
  /** Seconds into the lift-off that precedes a rebuild, or -1. */
  burstT: number;
  /** Frames in which a piece was off-axis with less than the hard stud clearance. */
  violations: number;
  minClearWhileSliding: number;
}

export interface Core {
  readonly state: CoreState;
  /** Per blueprint tier: extra silhouette radius (world units) at full single-layer spread. */
  readonly tierGrow: Float32Array;
  /** Sets the 0..1 lateral-spread target for one blueprint tier. */
  setTierTarget(tier: number, value: number): void;
  /** Advances the motion; returns true while anything is still moving. */
  step(dt: number): boolean;
  startIntro(): void;
  endIntro(): void;
  /** Lifts the sculpture off the stage, then lands it again from scratch. */
  rebuild(animate: boolean): void;
  /** Runs the motion to rest at once (reduced motion). */
  settle(): void;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3;
const easeInQuad = (t: number) => clamp01(t) ** 2;
const easeInCubic = (t: number) => clamp01(t) ** 3;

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

/**
 * Closing speed of a gap at a given height above the seat: brisk on the approach,
 * braking into a slow line-up just above the studs, then a constant-acceleration
 * push onto them.
 */
export function seatSpeed(gap: number): number {
  if (gap > SEAT_APPROACH_GAP) {
    const t = clamp01((gap - SEAT_APPROACH_GAP) / SEAT_BRAKE);
    return SEAT_ALIGN_SPEED + (SEAT_APPROACH_SPEED - SEAT_ALIGN_SPEED) * t * t * (3 - 2 * t);
  }
  if (gap > STUD_HEIGHT) return SEAT_ALIGN_SPEED;
  const t = 1 - gap / STUD_HEIGHT;
  return Math.sqrt(SEAT_ALIGN_SPEED ** 2 + (SEAT_CLICK_SPEED ** 2 - SEAT_ALIGN_SPEED ** 2) * t);
}

export function createCore(model: Model): Core {
  const n = model.pieces.length;
  const levels = model.slabs.length;
  const numTiers = model.slabs.reduce((m, s) => Math.max(m, s.level), -1) + 1;
  const state: CoreState = {
    active: -1,
    focusEra: -1,
    hoverEra: -1,
    exploded: false,
    gap: new Float32Array(levels),
    slabLift: new Float32Array(levels),
    slide: new Float32Array(n),
    spread: 0,
    tierTarget: new Float32Array(numTiers),
    tierSpread: new Float32Array(numTiers),
    rise: 0,
    glow: new Float32Array(n),
    focus: new Float32Array(n),
    textOp: new Float32Array(n).fill(1),
    off: new Float32Array(n * 3),
    visible: new Uint8Array(n).fill(1),
    version: 0,
    introT: -1,
    burstT: -1,
    violations: 0,
    minClearWhileSliding: Number.POSITIVE_INFINITY,
  };
  /** Per gap: its true height, the smoothing velocity of an opening, and the seat rebound clock. */
  const seat = new Float32Array(levels);
  const velGap = new Float32Array(levels);
  const closeT = new Float32Array(levels);
  const rebound = new Float32Array(levels).fill(-1);
  const velSlide = new Float32Array(n);
  const velSpread = new Float32Array(1);
  const velTier = new Float32Array(numTiers);
  const slabClear = new Float32Array(levels);
  const want = new Uint8Array(levels + 1);
  const introY = new Float32Array(n);
  const flash = new Float32Array(n);
  const seated = new Uint8Array(n).fill(1);
  /** Seconds since an exploded view began to collapse, or -1: its gaps close bottom → top. */
  let cascadeT = -1;
  let wasExploded = false;

  // Per blueprint tier: brick slabs that belong to it, and uniform radial spread factors.
  const tierBrickSlabs: number[][] = Array.from({ length: numTiers }, () => []);
  for (const s of model.slabs) {
    if (s.kind === "brick") tierBrickSlabs[s.level].push(s.index);
  }

  // Unit offset of each piece away from the centre of its slab.
  const ux = new Float32Array(n);
  const uz = new Float32Array(n);
  const tierReach = new Float32Array(numTiers);
  for (const p of model.pieces) {
    const slab = model.slabs[p.slab];
    ux[p.index] = p.cx - slab.cx;
    uz[p.index] = p.cz - slab.cz;
    if (p.kind === "brick") {
      tierReach[slab.level] = Math.max(tierReach[slab.level], Math.hypot(ux[p.index], uz[p.index]));
    }
  }

  const baseRadius = model.profile.reduce((m, [, r]) => Math.max(m, r), 0);
  const tierFactor = new Float32Array(numTiers);
  const tierGrow = new Float32Array(numTiers);
  for (let t = 0; t < numTiers; t++) {
    let tierRadius = 0;
    for (const s of tierBrickSlabs[t]) {
      const ring = model.profile[s * 2];
      if (ring) tierRadius = Math.max(tierRadius, ring[1]);
    }
    const reach = tierReach[t];
    const raw = reach > 1e-4 ? (baseRadius + LAYER_REACH_BUDGET - tierRadius) / reach : LAYER_SPREAD_MAX;
    tierFactor[t] = Math.max(LAYER_SPREAD_MIN, Math.min(LAYER_SPREAD_MAX, raw));
    tierGrow[t] = tierFactor[t] * reach;
  }

  function setTierTarget(tier: number, value: number) {
    if (tier < 0 || tier >= numTiers) return;
    state.tierTarget[tier] = clamp01(value);
  }

  // Landing schedule: groups follow the timeline, bricks of a group slightly apart.
  const delay = new Float32Array(n);
  const groupSize = new Uint16Array(model.groups);
  for (const p of model.pieces) groupSize[p.group]++;
  let introDur = 0;
  for (const p of model.pieces) {
    const count = groupSize[p.group];
    const stagger = count > 1 ? Math.min(INTRO_BRICK_STAGGER, INTRO_LEVEL_SPREAD / (count - 1)) : 0;
    delay[p.index] = p.group * INTRO_LEVEL_STAGGER + p.order * stagger;
    introDur = Math.max(introDur, delay[p.index] + INTRO_FALL + INTRO_HOLD + INTRO_SEAT + INTRO_REBOUND_TIME);
  }

  /** Seats everything on the grid at once: no gap, no slide, no spread. */
  function resetMotion() {
    state.exploded = false;
    wasExploded = false;
    cascadeT = -1;
    state.spread = 0;
    state.tierTarget.fill(0);
    state.tierSpread.fill(0);
    state.rise = 0;
    velSpread[0] = 0;
    velTier.fill(0);
    seat.fill(0);
    velGap.fill(0);
    closeT.fill(0);
    rebound.fill(-1);
    state.gap.fill(0);
    state.slabLift.fill(0);
    state.slide.fill(0);
    velSlide.fill(0);
    state.version++;
  }

  function startIntro() {
    state.introT = 0;
    state.burstT = -1;
    state.active = -1;
    resetMotion();
    for (let k = 0; k < n; k++) {
      state.visible[k] = 0;
      introY[k] = INTRO_DROP;
      seated[k] = 0;
      flash[k] = 0;
    }
  }

  function endIntro() {
    state.introT = -1;
    state.burstT = -1;
    for (let k = 0; k < n; k++) {
      state.visible[k] = 1;
      introY[k] = 0;
      seated[k] = 1;
    }
    state.version++;
  }

  function rebuild(animate: boolean) {
    state.active = -1;
    if (animate) {
      // Straight up: nothing moves sideways, so no stud is ever dragged across another.
      state.exploded = false;
      state.introT = -1;
      state.burstT = 0;
    } else {
      resetMotion();
      endIntro();
    }
  }

  /** A brick needs the gap below its slab and the gap above it. */
  const mark = (slab: number) => {
    if (slab > 0) want[slab] = 1;
    if (slab + 1 < levels) want[slab + 1] = 1;
  };

  function stepGaps(dt: number): boolean {
    let moving = false;
    const holdOpen = state.exploded || state.spread > 0;
    if (state.exploded) cascadeT = -1;
    else if (wasExploded) cascadeT = 0;
    else if (cascadeT >= 0 && !holdOpen) cascadeT += dt;
    wasExploded = state.exploded;

    let anyOpen = false;
    let lift = 0;
    for (let s = 1; s < levels; s++) {
      const target = holdOpen ? EXPLODE_GAP : want[s] ? LIFT : 0;
      const before = seat[s];
      if (target > before) {
        closeT[s] = 0;
        seat[s] = smoothDamp(before, target, velGap, s, LIFT_OPEN_TIME, dt);
        if (target - seat[s] < 0.0008) {
          seat[s] = target;
          velGap[s] = 0;
        }
      } else if (target < before) {
        velGap[s] = 0;
        if (target > 0) {
          // Down to an inspection lift: there are no studs to meet yet.
          seat[s] = Math.max(target, before - SEAT_APPROACH_SPEED * dt);
          moving = true;
        } else if (cascadeT >= 0 && cascadeT < (s - 1) * EXPLODE_CASCADE) {
          // Waiting for its turn in a collapse.
          moving = true;
        } else {
          // Approach, line up, click in. Small steps, so no zone is ever skipped.
          const steps = Math.max(1, Math.ceil(dt / 0.004));
          const h = dt / steps;
          let g = before;
          for (let i = 0; i < steps && g > 0; i++) {
            closeT[s] += h;
            g -= seatSpeed(g) * Math.min(1, 0.12 + closeT[s] / SEAT_RAMP) * h;
          }
          if (g <= 0) {
            g = 0;
            closeT[s] = 0;
            rebound[s] = 0;
          }
          seat[s] = g;
        }
      }
      if (seat[s] !== before) moving = true;
      if (seat[s] > 0) anyOpen = true;

      // The click: the studs give a hair and settle. One small half-wave, then rest.
      let bounce = 0;
      if (rebound[s] >= 0) {
        rebound[s] += dt;
        if (rebound[s] < SEAT_REBOUND_TIME) bounce = SEAT_REBOUND * Math.sin((Math.PI * rebound[s]) / SEAT_REBOUND_TIME);
        else rebound[s] = -1;
        moving = true;
      }
      state.gap[s] = seat[s] + bounce;
      lift += state.gap[s];
      state.slabLift[s] = lift;
    }
    if (!anyOpen && !holdOpen) cascadeT = -1;
    const full = (levels - 1) * EXPLODE_GAP - 2 * LIFT;
    state.rise = clamp01((lift - 2 * LIFT) / full);
    return moving;
  }

  function step(dt: number): boolean {
    let moving = false;

    if (state.burstT >= 0) {
      state.burstT += dt;
      moving = true;
      if (state.burstT >= BURST_TIME) startIntro();
    }
    const intro = state.introT >= 0;
    const busy = intro || state.burstT >= 0;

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

    // Which gaps must be open: the inspected brick, the selected era's brick layer(s),
    // and any brick still off its grid.
    want.fill(0);
    const active = state.active >= 0 ? model.pieces[state.active] : null;
    const inspecting = active !== null && active.kind === "brick" && !busy && !state.exploded;
    if (inspecting) mark(active.slab);
    if (state.focusEra >= 0 && !busy && !state.exploded) {
      const focusLevel = model.eras[state.focusEra]?.level ?? -1;
      for (const p of model.pieces) {
        if (p.kind === "brick" && model.eras[p.era].level === focusLevel) mark(p.slab);
      }
    }
    let sliding = false;
    for (let k = 0; k < n; k++) {
      if (state.slide[k] > 0) {
        mark(model.pieces[k].slab);
        sliding = true;
      }
    }
    // Hold gaps open around any tier whose bricks are still spread laterally.
    for (let t = 0; t < numTiers; t++) {
      if (state.tierSpread[t] > 0) {
        for (const s of tierBrickSlabs[t]) mark(s);
      }
    }

    if (stepGaps(dt)) moving = true;

    // Per-slab clearance for both single-layer and full-stack lateral spread gates.
    let minGap = Number.POSITIVE_INFINITY;
    for (let s = 1; s < levels; s++) minGap = Math.min(minGap, state.gap[s]);
    for (let s = 0; s < levels; s++) {
      const below = s > 0 ? state.gap[s] : Number.POSITIVE_INFINITY;
      const above = s + 1 < levels ? state.gap[s + 1] : Number.POSITIVE_INFINITY;
      slabClear[s] = Math.min(below, above);
    }

    // Active-layer lateral spread: gated per tier on real stud clearance for every brick slab.
    const focusTier = state.focusEra >= 0 ? (model.eras[state.focusEra]?.level ?? -1) : -1;
    let tierSpreading = false;
    for (let t = 0; t < numTiers; t++) {
      const brickSlabs = tierBrickSlabs[t];
      let tierClear = brickSlabs.length > 0;
      for (let i = 0; i < brickSlabs.length; i++) {
        if (slabClear[brickSlabs[i]] < SLIDE_GATE) {
          tierClear = false;
          break;
        }
      }
      const target =
        !busy && !state.exploded && state.spread === 0 && t === focusTier && tierClear ? state.tierTarget[t] : 0;
      const before = state.tierSpread[t];
      state.tierSpread[t] = smoothDamp(before, target, velTier, t, LAYER_SPREAD_TIME, dt);
      const snap = target === 0 ? 0.008 : 0.002;
      if (Math.abs(state.tierSpread[t] - target) < snap) {
        state.tierSpread[t] = target;
        velTier[t] = 0;
      }
      if (state.tierSpread[t] !== before) moving = true;
      if (state.tierSpread[t] > 0) tierSpreading = true;
    }

    // The full-stack spread waits for every gap to clear the studs, and for slides & tier spreads to come home.
    const spreadTarget = state.exploded && !busy && !sliding && !tierSpreading && minGap >= SLIDE_GATE ? 1 : 0;
    const spreadBefore = state.spread;
    state.spread = smoothDamp(spreadBefore, spreadTarget, velSpread, 0, EXPLODE_SPREAD_TIME, dt);
    const spreadSnap = spreadTarget === 0 ? 0.015 : 0.002;
    if (Math.abs(state.spread - spreadTarget) < spreadSnap) {
      state.spread = spreadTarget;
      velSpread[0] = 0;
    }
    if (state.spread !== spreadBefore) moving = true;

    // Lift-off before a rebuild: the higher the slab, the faster it leaves.
    const burst = state.burstT >= 0 ? easeInCubic(state.burstT / BURST_TIME) : 0;

    // Whoever holds the focus: a hovered brick's level for as long as the hover lasts.
    // Co-planar eras (Cerner + COVID Transition on Level 2) share one focus level and
    // stay lit together while remaining differentiated purely by brick colour.
    const era = state.hoverEra >= 0 ? state.hoverEra : state.focusEra;
    const focusLevel = era >= 0 ? (model.eras[era]?.level ?? -1) : -1;
    const fade = 1 - Math.exp(-9 * dt);

    for (let k = 0; k < n; k++) {
      const p = model.pieces[k];
      const below = p.slab > 0 ? state.gap[p.slab] : Number.POSITIVE_INFINITY;
      const above = p.slab + 1 < levels ? state.gap[p.slab + 1] : Number.POSITIVE_INFINITY;
      const clear = Math.min(below, above);

      // Phase gate: sideways (or up, for a boxed-in brick) only once the studs are really clear.
      const target = inspecting && k === state.active && state.spread === 0 && clear >= SLIDE_GATE ? 1 : 0;
      const before = state.slide[k];
      state.slide[k] = smoothDamp(before, target, velSlide, k, SLIDE_TIME, dt);
      if (Math.abs(state.slide[k] - target) < 0.003) {
        state.slide[k] = target;
        velSlide[k] = 0;
      }
      if (state.slide[k] !== before) moving = true;

      const dir = p.dir ? FACE_DIRS[p.dir] : null;
      const horiz = dir ? state.slide[k] * p.slideDist : 0;
      const tier = model.slabs[p.slab].level;
      const f = EXPLODE_SPREAD * state.spread + (p.kind === "brick" ? tierFactor[tier] * state.tierSpread[tier] : 0);
      const ox = (dir ? dir.x * horiz : 0) + ux[k] * f;
      const oz = (dir ? dir.z * horiz : 0) + uz[k] * f;
      if (Math.abs(ox) + Math.abs(oz) > 1e-5) {
        if (clear < state.minClearWhileSliding) state.minClearWhileSliding = clear;
        if (clear < STUD_CLEARANCE) state.violations++;
      }
      // No free axis: a small rise inside the gap above, well short of the slab over it.
      const pop = dir ? 0 : state.slide[k] * POP_LIFT;
      state.off[k * 3] = ox;
      state.off[k * 3 + 1] = state.slabLift[p.slab] + introY[k] + pop + burst * (BURST_RISE + p.slab * 1.1);
      state.off[k * 3 + 2] = oz;

      // Focus speaks through the type: titles of the other levels fade out, their plate
      // names stay as dim landmarks, and the level in focus lifts a little.
      const inFocus = focusLevel >= 0 && model.eras[p.era].level === focusLevel;
      const mine = focusLevel < 0 || inFocus;
      const textTarget = p.kind === "plate" ? (mine ? 1 : PLATE_NAME_DIM) : mine || k === state.active ? 1 : 0;
      const textBefore = state.textOp[k];
      state.textOp[k] += (textTarget - textBefore) * fade;
      if (Math.abs(state.textOp[k] - textTarget) < 0.004) state.textOp[k] = textTarget;
      if (state.textOp[k] !== textBefore) moving = true;

      const focusTarget = inFocus ? 1 : 0;
      const focusBefore = state.focus[k];
      state.focus[k] += (focusTarget - focusBefore) * fade;
      if (Math.abs(state.focus[k] - focusTarget) < 0.004) state.focus[k] = focusTarget;
      if (state.focus[k] !== focusBefore) moving = true;

      // Calm highlight for the inspected brick, and a brief one as a piece lands.
      if (flash[k] > 0) {
        flash[k] *= Math.exp(-6.5 * dt);
        if (flash[k] < 0.01) flash[k] = 0;
        moving = true;
      }
      const glowTarget = Math.max(k === state.active ? 1 : 0, flash[k] * 0.7);
      const glowBefore = state.glow[k];
      state.glow[k] += (glowTarget - glowBefore) * fade;
      if (Math.abs(state.glow[k] - glowTarget) < 0.004) state.glow[k] = glowTarget;
      if (state.glow[k] !== glowBefore) moving = true;
    }
    if (moving) state.version++;
    return moving;
  }

  function settle() {
    if (state.burstT >= 0) {
      resetMotion();
      endIntro();
    }
    if (state.introT >= 0) endIntro();
    for (let i = 0; i < 600 && step(1 / 30); i++);
  }

  return { state, tierGrow, setTierTarget, step, startIntro, endIntro, rebuild, settle };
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
