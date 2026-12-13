import type { SculptureModel } from "./layout";
import {
  CLEARANCE_GATE,
  FOCUS_ERA_GAP,
  LIFT_CLEARANCE,
  STUD_HEIGHT,
} from "./types";

export const DEFAULT_YAW = 0.58;   // ~33.2 deg front-right 3/4 architectural angle
export const DEFAULT_PITCH = 0.37; // ~21.2 deg elevation
export const MIN_PITCH = -1.22;    // -70 deg (full underside inspection!)
export const MAX_PITCH = 1.32;     // +75.6 deg overhead
export const MIN_ZOOM = 0.62;
export const MAX_ZOOM = 2.35;

// V2 2-phase brick-laying landing constants:
// Phase 1: fast descent + smooth deceleration right above studs (HOVER_ABOVE_STUDS)
// Poise: brief stud-alignment poise
// Phase 2: distinct small tactile click/seat motion onto studs
const INTRO_DROP_HEIGHT = 4.6;
const HOVER_ABOVE_STUDS = STUD_HEIGHT + 0.09; // 0.26u right above stud engagement
const INTRO_T_FALL = 0.44;
const INTRO_T_POISE = 0.055;
const INTRO_T_SEAT = 0.115;
const LEVEL_STAGGER = 0.082;
const INTRA_LEVEL_STAGGER = 0.014;

export interface PhysicsState {
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  velYaw: number;
  velPitch: number;
  zoom: number;
  targetZoom: number;
  dragging: boolean;

  hoveredPieceIdx: number;
  selectedPieceIdx: number;
  focusedEraIdx: number; // -1 = full-spectrum un-ghosted hero view; 0..5 = era focused

  introActive: boolean;
  introTime: number;
  introDuration: number;

  readonly subLayerGap: Float32Array;
  readonly subLayerY: Float32Array;
  readonly pieceIntroY: Float32Array;
  readonly pieceVisible: Uint8Array;
  readonly pieceSeated: Uint8Array;
  readonly pieceSnapFlash: Float32Array;
  readonly pieceSlide: Float32Array;
  readonly pieceGlow: Float32Array;
  readonly pieceAlphaMul: Float32Array;
  readonly pieceLiftVis: Float32Array;
  readonly pieceOffset: Float32Array; // [dx, dy, dz] * pieceCount

  physicsViolations: number;
  minClearanceWhileSliding: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(cur: number, target: number, rate: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeInCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u;
}

export function pieceStartDelay(subLayerIndex: number, inLevelIndex: number): number {
  return subLayerIndex * LEVEL_STAGGER + inLevelIndex * INTRA_LEVEL_STAGGER;
}

export function createPhysicsState(model: SculptureModel, reducedMotion: boolean): PhysicsState {
  const n = model.pieces.length;
  const sCount = model.subLayerHeights.length;

  let maxDelay = 0;
  for (let i = 0; i < n; i++) {
    const p = model.pieces[i];
    const d = pieceStartDelay(p.subLayerIndex, p.inLevelIndex);
    if (d > maxDelay) maxDelay = d;
  }
  const introDuration = maxDelay + INTRO_T_FALL + INTRO_T_POISE + INTRO_T_SEAT + 0.04;
  const playIntro = !reducedMotion;

  const st: PhysicsState = {
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    targetYaw: DEFAULT_YAW,
    targetPitch: DEFAULT_PITCH,
    velYaw: 0,
    velPitch: 0,
    zoom: 1,
    targetZoom: 1,
    dragging: false,

    hoveredPieceIdx: -1,
    selectedPieceIdx: -1,
    focusedEraIdx: -1,

    introActive: playIntro,
    introTime: 0,
    introDuration,

    subLayerGap: new Float32Array(sCount),
    subLayerY: new Float32Array(sCount),
    pieceIntroY: new Float32Array(n),
    pieceVisible: new Uint8Array(n),
    pieceSeated: new Uint8Array(n),
    pieceSnapFlash: new Float32Array(n),
    pieceSlide: new Float32Array(n),
    pieceGlow: new Float32Array(n),
    pieceAlphaMul: new Float32Array(n),
    pieceLiftVis: new Float32Array(n),
    pieceOffset: new Float32Array(n * 3),

    physicsViolations: 0,
    minClearanceWhileSliding: Number.POSITIVE_INFINITY,
  };

  for (let s = 0; s < sCount; s++) {
    st.subLayerY[s] = model.subLayerBaseY[s];
  }

  for (let i = 0; i < n; i++) {
    st.pieceAlphaMul[i] = 1;
    if (playIntro) {
      // Base plate visible right at t=0 so the canvas is never empty on frame 1
      const isFirst = model.pieces[i].subLayerIndex === 0;
      st.pieceVisible[i] = isFirst ? 1 : 0;
      st.pieceIntroY[i] = INTRO_DROP_HEIGHT;
      st.pieceSeated[i] = 0;
      st.pieceOffset[i * 3 + 1] = INTRO_DROP_HEIGHT;
    } else {
      st.pieceVisible[i] = 1;
      st.pieceIntroY[i] = 0;
      st.pieceSeated[i] = 1;
    }
  }

  return st;
}

export function restartIntro(st: PhysicsState, model: SculptureModel, reducedMotion: boolean): void {
  st.hoveredPieceIdx = -1;
  st.selectedPieceIdx = -1;
  st.focusedEraIdx = -1;
  if (reducedMotion) {
    st.introActive = false;
    for (let i = 0; i < model.pieces.length; i++) {
      st.pieceVisible[i] = 1;
      st.pieceIntroY[i] = 0;
      st.pieceSeated[i] = 1;
      st.pieceSnapFlash[i] = 0;
    }
    return;
  }
  st.introActive = true;
  st.introTime = 0;
  for (let i = 0; i < model.pieces.length; i++) {
    st.pieceVisible[i] = model.pieces[i].subLayerIndex === 0 ? 1 : 0;
    st.pieceIntroY[i] = INTRO_DROP_HEIGHT;
    st.pieceSeated[i] = 0;
    st.pieceSnapFlash[i] = 0;
  }
}

export function isViewModified(st: PhysicsState): boolean {
  return (
    Math.abs(st.targetYaw - DEFAULT_YAW) > 0.04 ||
    Math.abs(st.targetPitch - DEFAULT_PITCH) > 0.04 ||
    Math.abs(st.targetZoom - 1) > 0.04 ||
    st.focusedEraIdx >= 0 ||
    st.selectedPieceIdx >= 0
  );
}

/**
 * Advances orbit, 2-phase brick-laying landing, stud-clearance lift-then-slide,
 * and Ghost Mode era dimming. Returns `maxDelta` so the RAF loop sleeps at 0% GPU once settled.
 */
export function stepPhysics(st: PhysicsState, model: SculptureModel, dt: number, reducedMotion: boolean): number {
  let maxDelta = 0;
  const n = model.pieces.length;
  const sCount = model.subLayerHeights.length;

  // 1. V2 2-phase brick-laying landing animation
  if (st.introActive) {
    st.introTime += dt;
    let allSeated = true;

    for (let i = 0; i < n; i++) {
      const p = model.pieces[i];
      const tau = st.introTime - pieceStartDelay(p.subLayerIndex, p.inLevelIndex);
      if (tau < 0) {
        allSeated = false;
        st.pieceVisible[i] = 0;
        st.pieceIntroY[i] = INTRO_DROP_HEIGHT;
        continue;
      }
      st.pieceVisible[i] = 1;

      if (tau < INTRO_T_FALL) {
        // Phase 1: fast clean descent decelerating smoothly right above stud rims
        allSeated = false;
        const u = tau / INTRO_T_FALL;
        st.pieceIntroY[i] = HOVER_ABOVE_STUDS + (INTRO_DROP_HEIGHT - HOVER_ABOVE_STUDS) * (1 - easeOutCubic(u));
      } else if (tau < INTRO_T_FALL + INTRO_T_POISE) {
        // Alignment poise just before stud engagement
        allSeated = false;
        const u = (tau - INTRO_T_FALL) / INTRO_T_POISE;
        st.pieceIntroY[i] = HOVER_ABOVE_STUDS * (1 - 0.14 * u);
      } else if (tau < INTRO_T_FALL + INTRO_T_POISE + INTRO_T_SEAT) {
        // Phase 2: distinct small tactile click/seat motion onto studs
        allSeated = false;
        const u = (tau - INTRO_T_FALL - INTRO_T_POISE) / INTRO_T_SEAT;
        st.pieceIntroY[i] = HOVER_ABOVE_STUDS * 0.86 * (1 - easeInCubic(u));
      } else {
        st.pieceIntroY[i] = 0;
        if (!st.pieceSeated[i]) {
          st.pieceSeated[i] = 1;
          st.pieceSnapFlash[i] = 0.62;
        }
      }
    }

    maxDelta = Math.max(maxDelta, 0.1);
    if (allSeated && st.introTime >= st.introDuration) {
      st.introActive = false;
    }
  }

  for (let i = 0; i < n; i++) {
    if (st.pieceSnapFlash[i] > 0) {
      const nextFlash = reducedMotion ? 0 : damp(st.pieceSnapFlash[i], 0, 13.0, dt);
      const snapped = nextFlash < 0.006 ? 0 : nextFlash;
      maxDelta = Math.max(maxDelta, Math.abs(snapped - st.pieceSnapFlash[i]));
      st.pieceSnapFlash[i] = snapped;
    }
  }

  // 2. Orbit + inertia + zoom
  if (!st.dragging && (Math.abs(st.velYaw) > 0 || Math.abs(st.velPitch) > 0)) {
    if (reducedMotion) {
      st.velYaw = 0;
      st.velPitch = 0;
    } else {
      st.targetYaw += st.velYaw * dt;
      st.targetPitch = clamp(st.targetPitch + st.velPitch * dt, MIN_PITCH, MAX_PITCH);
      const decay = Math.exp(-6.2 * dt);
      st.velYaw *= decay;
      st.velPitch *= decay;
      if (Math.abs(st.velYaw) < 0.006) st.velYaw = 0;
      if (Math.abs(st.velPitch) < 0.006) st.velPitch = 0;
      if (st.velYaw !== 0 || st.velPitch !== 0) {
        maxDelta = Math.max(maxDelta, Math.abs(st.velYaw) + Math.abs(st.velPitch));
      }
    }
  }

  let nextYaw = reducedMotion ? st.targetYaw : damp(st.yaw, st.targetYaw, 13.5, dt);
  let nextPitch = reducedMotion ? st.targetPitch : damp(st.pitch, st.targetPitch, 13.5, dt);
  let nextZoom = reducedMotion ? st.targetZoom : damp(st.zoom, st.targetZoom, 12.5, dt);
  if (Math.abs(nextYaw - st.targetYaw) < 0.0004) nextYaw = st.targetYaw;
  if (Math.abs(nextPitch - st.targetPitch) < 0.0004) nextPitch = st.targetPitch;
  if (Math.abs(nextZoom - st.targetZoom) < 0.0004) nextZoom = st.targetZoom;
  maxDelta = Math.max(
    maxDelta,
    Math.abs(nextYaw - st.yaw),
    Math.abs(nextPitch - st.pitch),
    Math.abs(nextZoom - st.zoom),
  );
  st.yaw = nextYaw;
  st.pitch = nextPitch;
  st.zoom = nextZoom;

  // 3. Active brick & sub-layer stud-clearance separation
  const activePieceIdx = st.selectedPieceIdx >= 0 ? st.selectedPieceIdx : st.hoveredPieceIdx;
  const activePiece = activePieceIdx >= 0 ? model.pieces[activePieceIdx] : null;
  const activeBrickIdx = activePiece && activePiece.kind === "brick" ? activePieceIdx : -1;
  const activeSubLayer = activeBrickIdx >= 0 ? model.pieces[activeBrickIdx].subLayerIndex : -1;

  // Determine target gap at each sub-layer boundary s (between s-1 and s, for s = 1..sCount-1)
  const gapTarget = new Float32Array(sCount);
  if (activeSubLayer >= 0) {
    if (activeSubLayer > 0) gapTarget[activeSubLayer] = LIFT_CLEARANCE;
    if (activeSubLayer + 1 < sCount) gapTarget[activeSubLayer + 1] = LIFT_CLEARANCE;
  }

  // Strict reverse align-then-seat: hold sub-layer gaps open while ANY brick on that sub-layer is still slid out!
  for (let i = 0; i < n; i++) {
    if (st.pieceSlide[i] > 0.004) {
      const s = model.pieces[i].subLayerIndex;
      if (s > 0) gapTarget[s] = Math.max(gapTarget[s], LIFT_CLEARANCE);
      if (s + 1 < sCount) gapTarget[s + 1] = Math.max(gapTarget[s + 1], LIFT_CLEARANCE);
    }
  }

  // When an era is focused via timeline scrubber, gently separate that era above & below
  if (st.focusedEraIdx >= 0) {
    const eraList = model.eraPieces[st.focusedEraIdx];
    const firstSub = eraList[0].subLayerIndex;
    const lastSub = eraList[eraList.length - 1].subLayerIndex;
    if (firstSub > 0) gapTarget[firstSub] = Math.max(gapTarget[firstSub], FOCUS_ERA_GAP);
    if (lastSub + 1 < sCount) gapTarget[lastSub + 1] = Math.max(gapTarget[lastSub + 1], FOCUS_ERA_GAP);
  }

  let accumLift = 0;
  st.subLayerY[0] = model.subLayerBaseY[0];
  for (let s = 1; s < sCount; s++) {
    const curGap = st.subLayerGap[s];
    const tgtGap = gapTarget[s];
    const rate = tgtGap > curGap ? 14.0 : 10.5;
    let nextGap = reducedMotion ? tgtGap : damp(curGap, tgtGap, rate, dt);
    if (Math.abs(nextGap - tgtGap) < 0.0005) nextGap = tgtGap;
    maxDelta = Math.max(maxDelta, Math.abs(nextGap - curGap));
    st.subLayerGap[s] = nextGap;
    accumLift += nextGap;
    st.subLayerY[s] = model.subLayerBaseY[s] + accumLift;
  }

  // 4. Per-piece horizontal slide (strictly gated on stud clearance!), Ghost Mode dimming, & offsets
  const highlightEra =
    st.focusedEraIdx >= 0
      ? st.focusedEraIdx
      : activePiece
        ? activePiece.eraIndex
        : -1;
  // Soft Ghost Mode dimming only when user explicitly selected an era via scrubber or pinned a brick
  const ghostNonActive = st.focusedEraIdx >= 0 || st.selectedPieceIdx >= 0;

  for (let i = 0; i < n; i++) {
    const p = model.pieces[i];
    const s = p.subLayerIndex;
    const gapBelow = s === 0 ? 999 : st.subLayerGap[s];
    const gapAbove = s === sCount - 1 ? 999 : st.subLayerGap[s + 1];
    const minClear = Math.min(gapBelow, gapAbove);

    const visGap = s === 0 ? gapAbove : Math.max(gapBelow, gapAbove * 0.5);
    st.pieceLiftVis[i] = clamp(visGap / LIFT_CLEARANCE, 0, 1);

    const wantSlide = i === activeBrickIdx && !st.introActive;
    const clearedStuds = minClear >= CLEARANCE_GATE;
    const slideTgt = wantSlide && clearedStuds ? 1 : 0;

    const curSlide = st.pieceSlide[i];
    const slideRate = slideTgt > curSlide ? 12.0 : 14.5;
    let nextSlide = reducedMotion ? slideTgt : damp(curSlide, slideTgt, slideRate, dt);
    if (Math.abs(nextSlide - slideTgt) < 0.0015) nextSlide = slideTgt;
    maxDelta = Math.max(maxDelta, Math.abs(nextSlide - curSlide));
    st.pieceSlide[i] = nextSlide;

    if (wantSlide && !clearedStuds) {
      // Keep RAF awake until vertical stud clearance opens enough to trigger horizontal slide
      maxDelta = Math.max(maxDelta, 0.05);
    }

    const horiz = nextSlide * p.slideDist;
    if (horiz > 1e-4) {
      if (minClear < st.minClearanceWhileSliding) {
        st.minClearanceWhileSliding = minClear;
      }
      if (minClear < STUD_HEIGHT + 0.02) {
        st.physicsViolations++;
      }
    }

    const dy = (st.subLayerY[s] - p.baseSubLayerY) + st.pieceIntroY[i];
    st.pieceOffset[i * 3] = p.slide[0] * horiz;
    st.pieceOffset[i * 3 + 1] = dy;
    st.pieceOffset[i * 3 + 2] = p.slide[1] * horiz;

    // Glow & Ghost Mode alpha multiplier
    let glowTgt = 0;
    let alphaTgt = 1;

    if (i === st.selectedPieceIdx) {
      glowTgt = 1.0;
      alphaTgt = 1.0;
    } else if (i === st.hoveredPieceIdx) {
      glowTgt = 0.75;
      alphaTgt = 1.0;
    } else if (highlightEra >= 0 && p.eraIndex === highlightEra) {
      glowTgt = ghostNonActive ? 0.38 : 0.16;
      alphaTgt = 1.0;
    } else if (ghostNonActive) {
      glowTgt = -0.35;
      alphaTgt = p.kind === "plate" ? 0.34 : 0.28; // Clean frosted Ghost Mode x-ray dimming
    }

    glowTgt = Math.max(glowTgt, st.pieceSnapFlash[i]);

    const curGlow = st.pieceGlow[i];
    const rawGlow = reducedMotion ? glowTgt : damp(curGlow, glowTgt, 12.0, dt);
    const nextGlow = Math.abs(rawGlow - glowTgt) < 0.004 ? glowTgt : rawGlow;
    maxDelta = Math.max(maxDelta, Math.abs(nextGlow - curGlow));
    st.pieceGlow[i] = nextGlow;

    const curAlpha = st.pieceAlphaMul[i];
    const rawAlpha = reducedMotion ? alphaTgt : damp(curAlpha, alphaTgt, 11.0, dt);
    const nextAlpha = Math.abs(rawAlpha - alphaTgt) < 0.004 ? alphaTgt : rawAlpha;
    maxDelta = Math.max(maxDelta, Math.abs(nextAlpha - curAlpha));
    st.pieceAlphaMul[i] = nextAlpha;
  }

  return maxDelta;
}

export function snapPhysicsToTarget(st: PhysicsState): void {
  st.yaw = st.targetYaw;
  st.pitch = st.targetPitch;
  st.zoom = st.targetZoom;
  st.velYaw = 0;
  st.velPitch = 0;
}
