import {
  WORLD,
  type BallState,
  type InputState,
  type PlayerId,
  type PlayerState,
  type RenderSnapshot,
  type Side,
  type SimState,
  type TouchKind,
} from './types';

export class Rng {
  private s: number;
  constructor(seed = 0x5eed1234) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number { return min + (max - min) * this.next(); }
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const PARTNER_GAP = 0.95;
const YIELD_SPEED = 2.6;
const JUMP_RISE_T = WORLD.PLAYER_JUMP_VY / WORLD.PLAYER_GRAVITY;

function makePlayer(id: PlayerId, side: Side, role: PlayerState['role'], x: number): PlayerState {
  const facing: 1 | -1 = side === 'left' ? 1 : -1;
  return {
    id, side, role, x, y: 0, vx: 0, vy: 0, facing, grounded: true,
    action: 'ready', actionTimer: 0, actionDuration: 0, landTimer: 0, diveDir: facing,
    swingBuffer: 0, swingActive: 0, touchCooldown: 0, stridePhase: 0, intent: 'cover',
    contactX: x + facing * 0.35, contactY: 1.0,
    aiReactionTimer: 0, aiTargetX: x, aiCommitJump: false, aiJumpDelay: 0,
    aiLookTarget: { x: 0, y: 2.2 }, aiGlanceTimer: 0,
  };
}

export function createSimState(servingSide: Side = 'right'): SimState {
  const players: [PlayerState, PlayerState, PlayerState, PlayerState] = [
    makePlayer('player', 'left', 'visitor', -3.05),
    makePlayer('teammate', 'left', 'teammate', -1.35),
    makePlayer('oppA', 'right', 'opponent_front', 1.4),
    makePlayer('oppB', 'right', 'opponent_back', 3.5),
  ];
  const serverId: PlayerId = servingSide === 'right' ? 'oppB' : 'teammate';
  const serverX = servingSide === 'right' ? 4.45 : -4.45;
  const server = servingSide === 'right' ? players[3] : players[1];
  server.x = serverX;
  server.aiTargetX = serverX;

  return {
    time: 0, phase: 'serve_prep', phaseTimer: 0.65, servingSide, serverId,
    ball: {
      x: serverX + (servingSide === 'right' ? -0.32 : 0.32), y: 1.26,
      vx: 0, vy: 0, angle: 0, omega: 0, squash: 0, squashVel: 0, squashAngle: 0,
      isCleanSpike: false, trail: [],
    },
    players, activeSide: servingSide, sideTouches: 0,
    lastTouchPlayerId: null, lastTouchSide: null, lastTouchKind: null,
    lastTouchSideTouches: 0, lastTouchWasCleanSpike: false,
    rallyDuration: 0, stuckTimer: 0, lastWinner: null,
    hitStopTimer: 0, shakeTimer: 0, shakeX: 0, shakeY: 0,
    netNodes: new Array(WORLD.NET_SEGMENTS + 1).fill(0),
    netNodeVels: new Array(WORLD.NET_SEGMENTS + 1).fill(0),
    bursts: [], dust: [], ballEventId: 1, lastBallEventSeen: [0, 0, 0, 0],
  };
}

export function createSnapshot(state: SimState): RenderSnapshot {
  const snap: RenderSnapshot = {
    ballX: 0, ballY: 0, ballAngle: 0,
    players: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }],
    netNodes: new Array(WORLD.NET_SEGMENTS + 1).fill(0),
  };
  writeSnapshot(state, snap);
  return snap;
}

export function writeSnapshot(state: SimState, out: RenderSnapshot): void {
  out.ballX = state.ball.x;
  out.ballY = state.ball.y;
  out.ballAngle = state.ball.angle;
  for (let i = 0; i < 4; i++) { out.players[i].x = state.players[i].x; out.players[i].y = state.players[i].y; }
  for (let i = 0; i < state.netNodes.length; i++) out.netNodes[i] = state.netNodes[i];
}

export interface BallPrediction { x: number; y: number; t: number; vy: number; reaches: boolean; }

export function predictBallAtHeight(ball: BallState, targetY: number, maxTime = 2.4): BallPrediction {
  const g = WORLD.BALL_GRAVITY;
  const drag = WORLD.BALL_DRAG;
  let { x, y, vx, vy } = ball;
  const step = 1 / 60;
  let t = 0;

  while (t < maxTime) {
    const prevX = x, prevY = y, prevVy = vy;
    const magnusAy = clamp(-0.022 * ball.omega * vx, -2.8, 1.4);
    vx -= vx * drag * step;
    vy += (-g + magnusAy - vy * drag) * step;
    x += vx * step;
    y += vy * step;
    t += step;

    if ((prevX < 0 && x >= 0) || (prevX > 0 && x <= 0)) {
      const frac = Math.abs(prevX) / (Math.abs(prevX) + Math.abs(x) + 1e-6);
      const netY = prevY + (y - prevY) * frac;
      if (netY < WORLD.NET_TOP_Y + WORLD.BALL_RADIUS * 0.6 && netY > WORLD.NET_BOTTOM_Y - 0.15) {
        vx = -vx * 0.34;
        vy *= 0.72;
        x = prevX < 0 ? -0.18 : 0.18;
      }
    }
    if (prevY >= targetY && y <= targetY && vy < 0) {
      const f = (prevY - targetY) / Math.max(prevY - y, 1e-5);
      return { x: prevX + (x - prevX) * f, y: targetY, t: t - step + f * step, vy: prevVy + (vy - prevVy) * f, reaches: true };
    }
    if (y <= WORLD.BALL_RADIUS) {
      return { x, y: WORLD.BALL_RADIUS, t, vy, reaches: targetY <= WORLD.BALL_RADIUS + 0.05 };
    }
  }
  return { x, y, t, vy, reaches: false };
}

function solveArcVelocity(x0: number, y0: number, x1: number, y1: number, peakY: number): { vx: number; vy: number } {
  const g = WORLD.BALL_GRAVITY;
  const safePeak = Math.max(peakY, y0 + 0.25, y1 + 0.25);
  const vy0 = Math.sqrt(2 * g * (safePeak - y0));
  const totalT = Math.max(vy0 / g + Math.sqrt((2 * (safePeak - y1)) / g), 0.24);
  return {
    vx: ((x1 - x0) / totalT) * (1 + 0.48 * WORLD.BALL_DRAG * totalT),
    vy: vy0 * (1 + 0.22 * WORLD.BALL_DRAG * totalT),
  };
}

// Pure ballistic spike launch from contact point and timing; no net-clearance stretch
function solveSpikeVelocity(x0: number, y0: number, targetX: number, speed: number, omega: number): { vx: number; vy: number } {
  const dir = targetX >= x0 ? 1 : -1;
  const d = Math.max(0.5, Math.abs(targetX - x0));
  const t = clamp(d / Math.max(speed, 4.5), 0.26, 0.95);
  const gEff = WORLD.BALL_GRAVITY + clamp(0.022 * Math.abs(omega) * Math.min(speed, 14) * 0.9, 0, 2.8);
  return {
    vx: dir * (d / t) * (1 + 0.48 * WORLD.BALL_DRAG * t),
    vy: ((WORLD.BALL_RADIUS - y0 + 0.5 * gEff * t * t) / t) * (1 + 0.24 * WORLD.BALL_DRAG * t),
  };
}

function exciteNet(state: SimState, impactY: number, impulse: number): void {
  const center = clamp((impactY - WORLD.NET_BOTTOM_Y) / (WORLD.NET_TOP_Y - WORLD.NET_BOTTOM_Y), 0, 1) * WORLD.NET_SEGMENTS;
  for (let i = 1; i < state.netNodeVels.length; i++) {
    const d = Math.abs(i - center);
    if (d < 3.2) state.netNodeVels[i] += impulse * Math.cos((d / 3.2) * Math.PI * 0.5);
  }
}

function spawnDust(state: SimState, x: number, dir: number, count: number, rng: Rng): void {
  for (let i = 0; i < count; i++) {
    state.dust.push({
      x: x + rng.range(-0.14, 0.14), y: 0.04,
      vx: dir * rng.range(0.4, 1.4) + rng.range(-0.35, 0.35), vy: rng.range(0.45, 1.25),
      age: 0, maxAge: rng.range(0.26, 0.44), size: rng.range(1.6, 2.8),
    });
  }
}

function setAction(p: PlayerState, action: PlayerState['action'], duration: number): void {
  p.action = action;
  p.actionTimer = duration;
  p.actionDuration = duration;
}

function separateFromPartner(targetX: number, selfX: number, partnerX: number, minX: number, maxX: number): number {
  if (Math.abs(targetX - partnerX) >= PARTNER_GAP) return clamp(targetX, minX, maxX);
  const dir = selfX === partnerX ? (partnerX > (minX + maxX) * 0.5 ? -1 : 1) : Math.sign(selfX - partnerX);
  const cand = partnerX + dir * (PARTNER_GAP + 0.06);
  return cand >= minX && cand <= maxX ? cand : clamp(partnerX - dir * (PARTNER_GAP + 0.06), minX, maxX);
}

function resetPositionsForServe(state: SimState, nextServingSide: Side): void {
  state.servingSide = nextServingSide;
  state.serverId = nextServingSide === 'right' ? 'oppB' : 'teammate';
  state.activeSide = nextServingSide;
  state.sideTouches = 0;
  state.lastTouchPlayerId = null;
  state.lastTouchSide = null;
  state.lastTouchKind = null;
  state.lastTouchSideTouches = 0;
  state.lastTouchWasCleanSpike = false;
  state.rallyDuration = 0;
  state.stuckTimer = 0;
  state.phase = 'serve_prep';
  state.phaseTimer = 0.52;

  const [, mate, oppA, oppB] = state.players;
  mate.aiTargetX = nextServingSide === 'left' ? -4.5 : -1.35;
  oppA.aiTargetX = 1.45;
  oppB.aiTargetX = nextServingSide === 'right' ? 4.5 : 3.55;
  for (const p of state.players) {
    p.touchCooldown = 0;
    p.swingActive = 0;
    p.swingBuffer = 0;
    p.aiCommitJump = false;
    p.intent = p.id === state.serverId ? 'serve' : 'cover';
  }
  state.ball.isCleanSpike = false;
  state.ball.trail.length = 0;
  state.ballEventId++;
}

function endRally(state: SimState, winner: Side): void {
  if (state.phase === 'point_end') return;
  state.phase = 'point_end';
  state.phaseTimer = 0.9;
  state.lastWinner = winner;
  state.ball.isCleanSpike = false;
}

function integratePlayer(
  state: SimState,
  p: PlayerState,
  desiredVx: number,
  accel: number,
  airControl: number,
  minX: number,
  maxX: number,
  dt: number,
  rng: Rng,
): void {
  if (p.swingActive > 0) p.swingActive = Math.max(0, p.swingActive - dt);
  const maxDelta = accel * (p.action === 'dive' ? 0.16 : p.grounded ? 1 : airControl) * dt;
  p.vx += clamp(desiredVx - p.vx, -maxDelta, maxDelta);
  p.x = clamp(p.x + p.vx * dt, minX, maxX);

  if (!p.grounded) {
    p.vy -= WORLD.PLAYER_GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      const impactVy = Math.abs(p.vy);
      p.vy = 0;
      p.grounded = true;
      p.swingActive = 0;
      p.landTimer = clamp(impactVy * 0.032, 0.11, 0.22);
      setAction(p, 'land', p.landTimer);
      if (impactVy > 4.2) spawnDust(state, p.x, 0, 2, rng);
    }
  }
  if (p.grounded && Math.abs(p.vx) > 0.25) p.stridePhase += Math.abs(p.vx) * dt * 4.4;
  p.facing = p.action === 'dive' ? p.diveDir : p.side === 'left' ? 1 : -1;
}

function updateVisitor(state: SimState, p: PlayerState, input: InputState, dt: number, rng: Rng): void {
  const maxSpeed = 5.35;
  if (input.jumpPressed) {
    p.swingBuffer = 0.14;
    if (!p.grounded) {
      p.swingActive = 0.18;
      if (p.action !== 'spike') setAction(p, 'spike', 0.24);
    }
  }
  if (p.swingBuffer > 0) p.swingBuffer = Math.max(0, p.swingBuffer - dt);

  let desiredVx = 0;
  if (input.moveDir !== 0) {
    desiredVx = input.moveDir * maxSpeed;
  } else if (input.pointerX !== null) {
    const dx = clamp(input.pointerX, WORLD.PLAYER_MIN_X_LEFT, WORLD.PLAYER_MAX_X_LEFT) - p.x;
    if (Math.abs(dx) > 0.03) desiredVx = clamp(dx * 11.5, -maxSpeed, maxSpeed);
  }

  if (p.grounded && p.swingBuffer > 0 && p.action !== 'dive') {
    p.vy = WORLD.PLAYER_JUMP_VY;
    p.grounded = false;
    p.swingBuffer = 0;
    setAction(p, 'jump', 0.36);
    spawnDust(state, p.x, -Math.sign(p.vx || 1), 2, rng);
  }

  integratePlayer(state, p, desiredVx, 42, 0.62, WORLD.PLAYER_MIN_X_LEFT, WORLD.PLAYER_MAX_X_LEFT, dt, rng);
  p.aiLookTarget.x = state.ball.x;
  p.aiLookTarget.y = state.ball.y;
}

function updateAiPlayer(state: SimState, p: PlayerState, idx: number, dt: number, rng: Rng): void {
  const isLeft = p.side === 'left';
  const minX = isLeft ? WORLD.PLAYER_MIN_X_LEFT : WORLD.PLAYER_MIN_X_RIGHT;
  const maxX = isLeft ? WORLD.PLAYER_MAX_X_LEFT : WORLD.PLAYER_MAX_X_RIGHT;
  const maxSpeed = isLeft ? 4.4 : p.role === 'opponent_front' ? 4.25 : 4.35;
  const partner = isLeft ? state.players[0] : state.players[p.role === 'opponent_front' ? 3 : 2];

  if (state.lastBallEventSeen[idx] !== state.ballEventId) {
    state.lastBallEventSeen[idx] = state.ballEventId;
    p.aiReactionTimer = isLeft
      ? state.lastTouchSide === 'left' ? 0.05 : rng.range(0.09, 0.16)
      : state.lastTouchWasCleanSpike ? rng.range(0.2, 0.27) : rng.range(0.12, 0.19);
    p.aiCommitJump = false;
  }
  if (p.aiReactionTimer > 0) p.aiReactionTimer = Math.max(0, p.aiReactionTimer - dt);

  if (state.phase === 'play' && p.aiReactionTimer <= 0) {
    const wasCommit = p.aiCommitJump;
    planAi(state, p, partner);
    if (!wasCommit && p.aiCommitJump) p.aiJumpDelay = Math.max(0, p.aiJumpDelay + rng.range(-0.085, 0.095));
  } else if (state.phase === 'point_end') {
    p.intent = 'cover';
    p.aiCommitJump = false;
  } else if (state.phase === 'serve_prep' || state.phase === 'serve_toss') {
    if (p.id === state.serverId) {
      p.aiTargetX = isLeft ? -4.5 : 4.5;
      p.intent = 'serve';
    } else {
      p.aiTargetX = isLeft
        ? separateFromPartner(partner.x < -2.35 ? -1.35 : -3.45, p.x, partner.x, -4.5, -0.6)
        : p.role === 'opponent_front' ? 1.45 : 3.55;
      p.intent = 'cover';
    }
  }

  const isYielding =
    p.intent === 'cover' ||
    (state.phase === 'play' && p.intent === 'set' && (state.activeSide !== p.side || state.sideTouches === 0));
  if (isYielding) p.aiTargetX = separateFromPartner(p.aiTargetX, p.x, partner.x, minX + 0.12, maxX - 0.12);

  const dx = p.aiTargetX - p.x;
  let desiredVx = Math.abs(dx) > 0.06 ? clamp(dx * 7.5, -maxSpeed, maxSpeed) : 0;
  if (isYielding && Math.abs(p.x - partner.x) < PARTNER_GAP && Math.abs(dx) > 0.08) {
    desiredVx = Math.sign(dx) * Math.max(Math.abs(desiredVx), YIELD_SPEED);
  }

  if (p.grounded && p.aiCommitJump) {
    p.aiJumpDelay -= dt;
    if (p.aiJumpDelay <= 0) {
      p.vy = WORLD.PLAYER_JUMP_VY * (isLeft ? 0.99 : 0.98);
      p.grounded = false;
      p.aiCommitJump = false;
      setAction(p, 'jump', 0.36);
      spawnDust(state, p.x, -Math.sign(p.vx || (isLeft ? 1 : -1)), 2, rng);
    }
  }

  integratePlayer(state, p, desiredVx, 26, 0.45, minX, maxX, dt, rng);
  if (p.aiGlanceTimer > 0) {
    p.aiGlanceTimer = Math.max(0, p.aiGlanceTimer - dt);
    p.aiLookTarget.x = partner.x;
    p.aiLookTarget.y = partner.y + 1.5;
  } else {
    p.aiLookTarget.x = state.ball.x;
    p.aiLookTarget.y = state.ball.y;
  }
}

function planAi(state: SimState, p: PlayerState, partner: PlayerState): void {
  const isLeft = p.side === 'left';
  const sign = isLeft ? -1 : 1; // court half sign (-1 left, +1 right)
  const ball = state.ball;
  const predLow = predictBallAtHeight(ball, 1.02, 2.2);
  const predSet = predictBallAtHeight(ball, 1.92, 2.2);
  const predSpike = predictBallAtHeight(ball, isLeft ? 2.9 : 2.88, 2.0);
  const comingToSide = isLeft
    ? ball.x < 0.15 || (ball.vx < -0.25 && predLow.x < -0.15)
    : ball.x > -0.15 || (ball.vx > 0.25 && predLow.x > 0.15);

  if (!comingToSide) {
    p.intent = 'cover';
    p.aiCommitJump = false;
    p.aiTargetX = isLeft
      ? partner.x < -2.35 ? -1.25 : -3.65
      : p.role === 'opponent_front' ? 1.15 : 3.55;
    return;
  }

  const touches = state.activeSide === p.side ? state.sideTouches : 0;
  if (state.lastTouchPlayerId === p.id || touches >= 3) {
    p.intent = 'cover';
    p.aiCommitJump = false;
    if (isLeft) {
      p.aiTargetX = p.x >= partner.x && partner.x < -1.45
        ? Math.min(-0.55, partner.x + 1.05)
        : partner.x < -2.35 ? -1.05 : -3.65;
    } else {
      p.aiTargetX = p.role === 'opponent_front'
        ? clamp(Math.min(1.15, partner.x - 1.05), 0.52, 2.4)
        : clamp(Math.max(3.55, partner.x + 1.05), 2.2, 4.58);
    }
    return;
  }

  const clampOwn = (x: number, lo: number, hi: number) =>
    isLeft ? clamp(x, -hi, -lo) : clamp(x, lo, hi);

  if (touches === 0) {
    const landX = clampOwn(predLow.x, 0.35, 4.85);
    const dSelf = Math.abs(landX - p.x);
    const dPartner = Math.abs(landX - partner.x);
    const inOwnCourt = predLow.x * sign > 0.15 && predLow.x * sign < 5.05;
    let takeIt: boolean;
    if (isLeft) {
      const partnerHeading = Math.abs(partner.vx) > 0.8 && Math.sign(partner.vx) === Math.sign(landX - partner.x) && dPartner < 1.9;
      takeIt = inOwnCourt && dSelf + 0.35 < dPartner && dSelf < 2.25 && !partnerHeading;
    } else {
      takeIt = inOwnCourt && (dSelf < dPartner - 0.15 || (Math.abs(dSelf - dPartner) <= 0.15 && p.role === 'opponent_back'));
    }

    if (takeIt) {
      p.intent = 'receive';
      p.aiTargetX = clampOwn(landX, 0.48, 4.68);
    } else {
      p.intent = 'set';
      p.aiTargetX = isLeft
        ? landX < -2.0 ? -0.95 : -2.95
        : p.role === 'opponent_front' ? 1.4 : 2.6;
      if (isLeft && predLow.t < 0.7 && p.aiGlanceTimer <= 0) p.aiGlanceTimer = 0.25;
    }
    return;
  }

  if (touches === 1 && state.lastTouchPlayerId === partner.id) {
    p.intent = 'set';
    const target = predSet.reaches && predSet.x * sign > 0.15 ? predSet : predLow;
    if (target.x * sign > 0.15 && target.x * sign < 5.1) {
      p.aiTargetX = clampOwn(target.x, 0.45, 4.65);
      if (isLeft && target.t < 0.55 && target.t > 0.22 && Math.abs(p.x - p.aiTargetX) < 0.35) p.aiGlanceTimer = 0.18;
    }
    return;
  }

  if (touches === 2 && state.lastTouchPlayerId === partner.id) {
    p.intent = 'attack';
    const canSpike = predSpike.reaches && predSpike.x * sign > 0.35 && predSpike.x * sign < 2.8 && predSpike.t > 0.14;
    if (canSpike) {
      p.aiTargetX = clampOwn(predSpike.x + sign * 0.24, 0.56, 3.1);
      const dist = Math.abs(p.x - p.aiTargetX);
      if (p.grounded && !p.aiCommitJump && predSpike.t <= JUMP_RISE_T + 0.08 && predSpike.t >= 0.18 && dist < 0.9) {
        p.aiCommitJump = true;
        p.aiJumpDelay = Math.max(0, predSpike.t - JUMP_RISE_T);
      }
    } else {
      p.aiTargetX = clampOwn(predLow.x, 0.45, 4.65);
      p.aiCommitJump = false;
    }
  }
}

function getDigParams(ball: BallState, rallyDuration: number) {
  const speed = Math.hypot(ball.vx, ball.vy);
  const hard = speed > 10.6;
  const blistering = ball.isCleanSpike && speed > 11.2;
  const fatigue = clamp((rallyDuration - 12) / 14, 0, 0.92);
  return {
    maxDigY: blistering ? 1.0 : hard ? 1.12 : 1.18,
    standReach: (blistering ? 0.38 : hard ? 0.48 : 0.54) * (1 - fatigue * 0.84),
    diveReach: (blistering ? 0.74 : hard ? 0.88 : 1.08) * (1 - fatigue * 0.84),
    fatigue,
  };
}

function checkPreDives(state: SimState, rng: Rng): void {
  const ball = state.ball;
  if (ball.vy >= -0.4 || ball.y > 2.6) return;
  const pred = predictBallAtHeight(ball, 0.68, 0.28);
  if (!pred.reaches || pred.t <= 0.03 || pred.t > 0.22) return;

  const { standReach, diveReach } = getDigParams(ball, state.rallyDuration);
  for (let i = 0; i < 4; i++) {
    const p = state.players[i];
    if (!p.grounded || p.action === 'dive' || p.touchCooldown > 0 || state.lastTouchPlayerId === p.id) continue;
    const isLeft = p.side === 'left';
    if (isLeft ? pred.x >= -0.15 || pred.x <= -5.05 : pred.x <= 0.15 || pred.x >= 5.05) continue;
    if ((state.activeSide === p.side ? state.sideTouches : 0) !== 0) continue;

    const partner = state.players[i ^ 1];
    if (Math.abs(pred.x - partner.x) < standReach + 0.18) continue;

    const dxPred = pred.x - p.x;
    const absDx = Math.abs(dxPred);
    if (Math.abs(p.vx) > 1.15 && Math.sign(p.vx) === Math.sign(dxPred) && absDx > standReach + 0.04 && absDx < diveReach + Math.abs(p.vx) * pred.t * 0.4) {
      p.diveDir = dxPred >= 0 ? 1 : -1;
      p.facing = p.diveDir;
      p.vx = p.diveDir * Math.max(Math.abs(p.vx), 3.1);
      setAction(p, 'dive', 0.56);
      spawnDust(state, p.x, -p.diveDir, 3, rng);
    }
  }
}

function handlePlayerContacts(state: SimState, rng: Rng): void {
  const ball = state.ball;
  if (state.phase !== 'play') return;

  const { maxDigY, standReach, diveReach } = getDigParams(ball, state.rallyDuration);
  let bestDist = Infinity;
  let bestPlayer: PlayerState | null = null;
  let bestKind: 'four' | 'air' | 'set' | 'dig' | 'dive' | null = null;
  let bestNextTouch = 1;
  let bestDx = 0;

  for (let i = 0; i < 4; i++) {
    const p = state.players[i];
    if (p.touchCooldown > 0 || state.lastTouchPlayerId === p.id) continue;
    const isLeft = p.side === 'left';
    if ((isLeft && ball.x > 0.28) || (!isLeft && ball.x < -0.28)) continue;

    const dx = ball.x - p.x;
    const absDx = Math.abs(dx);
    const touches = state.activeSide === p.side ? state.sideTouches : 0;

    if (touches >= 3) {
      if (absDx < 0.45 && ball.y > p.y + 0.3 && ball.y < p.y + 1.85) {
        const dist = Math.hypot(dx, ball.y - (p.y + 1.1));
        if (dist < bestDist) { bestDist = dist; bestPlayer = p; bestKind = 'four'; }
      }
      continue;
    }

    const nextTouch = touches + 1;
    if (!p.grounded) {
      const dy = ball.y - (p.y + 1.68);
      if (absDx < 0.72 && dy > -0.44 && dy < 0.44 && (ball.vy < 4.5 || p.swingActive > 0)) {
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) { bestDist = dist; bestPlayer = p; bestKind = 'air'; bestNextTouch = nextTouch; bestDx = dx; }
      }
      continue;
    }

    if (nextTouch === 2 && absDx < 0.56 && ball.y >= 1.72 && ball.y <= 2.18 && ball.vy <= 3.0) {
      const dist = Math.hypot(dx, ball.y - 1.92);
      if (dist < bestDist) { bestDist = dist; bestPlayer = p; bestKind = 'set'; bestNextTouch = nextTouch; bestDx = dx; }
      continue;
    }

    const inStandDig = absDx < standReach && ball.y >= 0.3 && ball.y <= maxDigY && ball.vy < 2.2;
    const movingToward = Math.abs(p.vx) > 1.15 && Math.sign(p.vx) === Math.sign(dx);
    const inDiveDig =
      !inStandDig && nextTouch === 1 && (movingToward || p.action === 'dive') &&
      absDx >= standReach - 0.06 && absDx < diveReach && ball.y >= 0.25 && ball.y <= 1.12 && ball.vy < -0.2;

    if (inStandDig || inDiveDig) {
      const dist = Math.hypot(dx, ball.y - 0.95);
      if (dist < bestDist) {
        bestDist = dist; bestPlayer = p; bestKind = inDiveDig ? 'dive' : 'dig'; bestNextTouch = nextTouch; bestDx = dx;
      }
    }
  }

  if (!bestPlayer || !bestKind) return;
  if (bestKind === 'four') endRally(state, bestPlayer.side === 'left' ? 'right' : 'left');
  else if (bestKind === 'air') executeAirHit(state, bestPlayer, bestNextTouch, bestDx, rng);
  else if (bestKind === 'set') executeGroundSet(state, bestPlayer, bestDx, false, rng);
  else if (bestNextTouch === 2) executeGroundSet(state, bestPlayer, bestDx, true, rng);
  else executeGroundDig(state, bestPlayer, bestNextTouch, bestDx, bestKind === 'dive', rng);
}

function registerTouch(state: SimState, p: PlayerState, kind: TouchKind, isCleanSpike: boolean, angle: number, squash: number): void {
  if (state.activeSide !== p.side) { state.activeSide = p.side; state.sideTouches = 1; }
  else state.sideTouches++;
  state.lastTouchPlayerId = p.id;
  state.lastTouchSide = p.side;
  state.lastTouchKind = kind;
  state.lastTouchSideTouches = state.sideTouches;
  state.lastTouchWasCleanSpike = isCleanSpike;

  p.touchCooldown = 0.24;
  p.contactX = state.ball.x;
  p.contactY = state.ball.y - WORLD.BALL_RADIUS;
  state.ballEventId++;

  state.ball.squash = clamp(squash, 0.14, 0.38);
  state.ball.squashVel = -1.8;
  state.ball.squashAngle = angle;
  state.ball.isCleanSpike = isCleanSpike;
  if (!isCleanSpike) state.ball.trail.length = 0;
}

function executeGroundDig(state: SimState, p: PlayerState, nextTouch: number, dx: number, isDive: boolean, rng: Rng): void {
  const isLeft = p.side === 'left';
  const ball = state.ball;
  const offCenter = clamp(Math.abs(dx) / (isDive ? 1.08 : 0.56), 0, 1);

  if (isDive) {
    if (p.action !== 'dive') {
      p.diveDir = dx >= 0 ? 1 : -1;
      p.facing = p.diveDir;
      p.vx = p.diveDir * 3.1;
      setAction(p, 'dive', 0.44);
      spawnDust(state, p.x, -p.diveDir, 4, rng);
    } else {
      p.actionTimer = Math.max(p.actionTimer, 0.32);
    }
  } else {
    setAction(p, 'dig', 0.28);
  }

  if (nextTouch === 3) {
    const targetX = isLeft ? rng.range(1.6, 3.9) : rng.range(-3.9, -1.6);
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.2, rng.range(3.9, 4.5));
    ball.vx = vx; ball.vy = vy; ball.omega = (isLeft ? 1 : -1) * rng.range(3, 6);
    registerTouch(state, p, 'free', false, Math.atan2(vy, vx), 0.2);
    return;
  }

  const hardIncoming = Math.hypot(ball.vx, ball.vy) > 10.0;
  const fatigue = clamp((state.rallyDuration - 12) / 14, 0, 0.92);
  const errorScale = (isDive ? 0.58 : 0.18 + offCenter * 0.44) + (hardIncoming ? 0.46 + fatigue * 0.78 : fatigue * 0.72);

  if (ball.isCleanSpike && (isDive || offCenter > 0.5 - fatigue * 0.42)) {
    const awayDir = isLeft ? -1 : 1;
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, ball.x + awayDir * rng.range(0.95, 2.25), 1.0, rng.range(3.1, 3.9));
    ball.vx = vx; ball.vy = vy; ball.omega = awayDir * rng.range(6, 12);
    registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), 0.28);
    return;
  }

  let targetX: number;
  if (isLeft) {
    if (p.id === 'player') {
      const base = clamp(state.players[1].x * 0.3 + (p.x < -2.0 ? -1.1 : -2.65) * 0.7, -3.0, -0.9);
      targetX = clamp(base + rng.range(-0.5, 0.5) * errorScale + dx * 0.28, -4.45, -0.62);
    } else {
      targetX = clamp(rng.range(-2.3, -1.7) + rng.range(-0.35, 0.35) * errorScale, -4.45, -0.62);
    }
  } else {
    const partner = state.players[p.role === 'opponent_front' ? 3 : 2];
    const base = clamp(partner.x * 0.3 + (p.x > 2.0 ? 1.25 : 2.65) * 0.7, 0.95, 3.0);
    targetX = clamp(base + (hardIncoming ? rng.range(-1.1, 1.15) : rng.range(-0.55, 0.55)) * errorScale, 0.48, 5.15);
  }

  const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.92, isDive ? rng.range(4.35, 4.9) : rng.range(4.05, 4.5));
  ball.vx = vx; ball.vy = vy; ball.omega = (isLeft ? -1 : 1) * rng.range(2.5, 5.5);
  registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), isDive ? 0.26 : 0.21);
}

function executeGroundSet(state: SimState, p: PlayerState, dx: number, isBumpSet: boolean, rng: Rng): void {
  const isLeft = p.side === 'left';
  const ball = state.ball;
  const offCenter = clamp(Math.abs(dx) / 0.62, 0, 1);
  setAction(p, isBumpSet ? 'dig' : 'set', 0.28);

  let targetX: number;
  let peakY: number;
  if (p.id === 'teammate') {
    const v = state.players[0];
    const desired = v.vx > 0.5 || v.x > -2.5 ? clamp(v.x + v.vx * 0.2 + 0.55, -1.75, -0.82) : rng.range(-1.45, -0.95);
    targetX = clamp(desired + rng.range(-0.15, 0.15), -1.9, -0.78);
    peakY = rng.range(4.75, 5.05);
  } else if (isLeft) {
    targetX = clamp(-1.12 + clamp(p.vx * 0.14, -0.45, 0.45) + rng.range(-0.22, 0.22) * offCenter, -2.1, -0.75);
    peakY = rng.range(4.7, 5.05);
  } else {
    targetX = clamp(1.18 + rng.range(-0.4, 0.4) * (0.35 + offCenter * 0.7), 0.75, 2.35);
    peakY = rng.range(4.65, 5.0);
  }

  const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 2.9, peakY);
  ball.vx = vx; ball.vy = vy; ball.omega = (isLeft ? -1 : 1) * rng.range(1.2, 3.0);
  registerTouch(state, p, 'set', false, Math.atan2(vy, vx), 0.18);
}

function pickSpikeTarget(
  cands: number[],
  def1X: number,
  def2X: number,
  seamBonus: (cx: number) => number,
  rng: Rng,
): number {
  let bestX = cands[0], bestScore = -9;
  for (const cx of cands) {
    const absCx = Math.abs(cx);
    const blocks = (dx: number) =>
      Math.sign(dx) === Math.sign(cx) && Math.abs(dx) > absCx - 1.5 && Math.abs(dx) < absCx - 0.35 ? 1.1 : 0;
    const score = Math.min(Math.abs(def1X - cx), Math.abs(def2X - cx)) - blocks(def1X) - blocks(def2X) + seamBonus(cx) + rng.range(0, 0.25);
    if (score > bestScore) { bestScore = score; bestX = cx; }
  }
  return bestX;
}

function executeAirHit(state: SimState, p: PlayerState, nextTouch: number, dx: number, rng: Rng): void {
  const isLeft = p.side === 'left';
  const dir = isLeft ? 1 : -1;
  const ball = state.ball;
  setAction(p, 'spike', 0.28);

  if (nextTouch === 1 && Math.abs(p.x) > 1.3) {
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, -dir * 1.55, 1.92, 4.3);
    ball.vx = vx; ball.vy = vy; ball.omega = -dir * 3;
    registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), 0.2);
    return;
  }

  const heightQ = clamp((p.y - 0.68) / 0.58, 0, 1);
  const apexQ = 1 - clamp(Math.abs(p.vy) / 3.2, 0, 1);
  const forwardOffset = dx * dir;
  const alignQ = 1 - clamp(Math.abs(forwardOffset - 0.24) / 0.56, 0, 1);
  const rangeQ = 1 - clamp((Math.abs(ball.x) - 2.35) / 2.2, 0, 1);
  let q = clamp(heightQ * 0.44 + apexQ * 0.28 + alignQ * 0.28 + (p.swingActive > 0 ? 0.08 : 0), 0, 1) * (0.45 + 0.55 * rangeQ);
  if (p.id === 'teammate') q = clamp(q * rng.range(0.7, 0.99), 0.18, 0.95);

  const qThresh = p.id === 'player' ? 0.64 : p.id === 'teammate' ? 0.74 : 0.61;
  const isCleanSpike = q >= qThresh && p.y >= 0.96 && ball.y >= 2.55;
  const tempoBoost = clamp((state.rallyDuration - 10) / 18, 0, 1.4);
  const minCleanDist = clamp(Math.abs(ball.x) * 2.0, 2.25, 3.05);

  let targetX: number;
  if (isCleanSpike) {
    const cands = [
      dir * rng.range(minCleanDist, minCleanDist + 0.55),
      dir * rng.range(Math.max(2.85, minCleanDist + 0.4), 3.45),
      dir * rng.range(4.3, 4.78),
    ];
    const [d1, d2] = isLeft ? [state.players[2], state.players[3]] : [state.players[0], state.players[1]];
    targetX = pickSpikeTarget(
      cands, d1.x, d2.x,
      (cx) => (isLeft
        ? (cx < d2.x - 0.85 ? 0.55 : 0) + (p.vx > 0.6 && cx < 3.1 ? 0.35 : 0)
        : cx > d1.x + 0.85 ? 0.55 : 0),
      rng,
    );
  } else if (isLeft) {
    targetX = rng.range(2.2, 4.3);
  } else {
    const roll = rng.next();
    targetX = roll < 0.36 ? rng.range(-4.5, -3.65) : roll < 0.72 ? rng.range(-3.35, -2.15) : rng.range(-2.1, -1.4);
    if (q < 0.48 && rng.next() < 0.04) targetX = rng.range(-5.25, -4.98);
  }

  if (isCleanSpike) {
    const speed = (isLeft ? 12.8 : 12.6) + q * 2.2 + tempoBoost * 1.4;
    const omega = dir * (20 + q * 8);
    const { vx, vy } = solveSpikeVelocity(ball.x, ball.y, targetX, speed, omega);
    ball.vx = vx; ball.vy = vy; ball.omega = omega;
    state.hitStopTimer = 0.042;
    state.shakeTimer = 0.12;
    state.bursts.push({ x: ball.x, y: ball.y, angle: Math.atan2(vy, vx), age: 0, maxAge: 0.09, side: p.side });
    registerTouch(state, p, 'spike', true, Math.atan2(vy, vx), 0.34);
  } else if (q >= 0.32 && ball.y >= 1.95) {
    const errTarget = targetX + dir * (forwardOffset < 0.04 ? (0.04 - forwardOffset) * 2.8 : 0);
    const omega = dir * 9;
    const { vx, vy } = solveSpikeVelocity(ball.x, ball.y, errTarget, 8.4 + q * 2.8 + tempoBoost, omega);
    ball.vx = vx; ball.vy = vy; ball.omega = omega;
    registerTouch(state, p, 'spike', false, Math.atan2(vy, vx), 0.24);
  } else {
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.2, rng.range(3.6, 4.15));
    ball.vx = vx; ball.vy = vy; ball.omega = dir * 4;
    registerTouch(state, p, 'free', false, Math.atan2(vy, vx), 0.19);
  }
}

function rollBallToward(ball: BallState, targetX: number, dt: number): boolean {
  const dx = targetX - ball.x;
  if (Math.abs(dx) <= 0.36) return true;
  ball.y = WORLD.BALL_RADIUS;
  ball.vy = 0;
  ball.vx = Math.sign(dx) * Math.min(5.0, Math.max(2.2, Math.abs(dx) * 6));
  ball.x += ball.vx * dt;
  ball.omega = -ball.vx / WORLD.BALL_RADIUS;
  ball.angle += ball.omega * dt;
  return false;
}

function updateServe(state: SimState, dt: number, rng: Rng): void {
  const server = state.players.find((pl) => pl.id === state.serverId)!;
  const isLeft = server.side === 'left';
  const dir = isLeft ? 1 : -1;
  const ball = state.ball;

  if (state.phase === 'serve_prep') {
    const holdX = server.x + dir * 0.32;
    if (!rollBallToward(ball, holdX, dt)) {
      state.phaseTimer = Math.max(state.phaseTimer - dt, 0.24);
      return;
    }
    ball.x = holdX;
    ball.y += (server.y + 1.26 - ball.y) * Math.min(1, dt * 16);
    ball.vx = 0; ball.vy = 0; ball.omega = 0;
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0 && Math.abs(server.x - server.aiTargetX) < 0.28) {
      state.phase = 'serve_toss';
      state.phaseTimer = 0.37;
      ball.vx = dir * 0.35; ball.vy = 4.8; ball.omega = dir * 3.5;
      setAction(server, 'set', 0.22);
    }
    return;
  }

  state.phaseTimer -= dt;
  ball.vy -= WORLD.BALL_GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.angle += ball.omega * dt;

  if (state.phaseTimer <= 0) {
    const r = rng.next();
    const targetX = isLeft
      ? rng.range(2.2, 4.35)
      : r < 0.4 ? rng.range(-4.4, -3.55) : r < 0.78 ? rng.range(-2.6, -1.65) : rng.range(-3.45, -2.65);
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.05, rng.range(3.85, 4.4));
    ball.vx = vx; ball.vy = vy; ball.omega = dir * rng.range(4, 8);
    setAction(server, 'spike', 0.28);
    state.phase = 'play';
    state.activeSide = server.side;
    state.sideTouches = 1;
    state.lastTouchPlayerId = server.id;
    state.lastTouchSide = server.side;
    state.lastTouchKind = 'serve';
    state.lastTouchSideTouches = 1;
    state.lastTouchWasCleanSpike = false;
    state.ballEventId++;
    ball.squash = 0.24; ball.squashVel = -1.6; ball.squashAngle = Math.atan2(vy, vx);
  }
}

function updateBallPhysics(state: SimState, dt: number, rng: Rng): void {
  const ball = state.ball;
  const prevX = ball.x;
  const magnusAy = clamp(-0.022 * ball.omega * ball.vx, -2.8, 1.4);

  ball.vx -= ball.vx * WORLD.BALL_DRAG * dt;
  ball.vy += (-WORLD.BALL_GRAVITY + magnusAy - ball.vy * WORLD.BALL_DRAG) * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.angle += ball.omega * dt;

  ball.squashVel += (-260 * ball.squash - 22 * ball.squashVel) * dt;
  ball.squash += ball.squashVel * dt;
  if (Math.abs(ball.squash) < 0.002 && Math.abs(ball.squashVel) < 0.02) { ball.squash = 0; ball.squashVel = 0; }

  if (ball.isCleanSpike && state.phase === 'play') {
    ball.trail.push({ x: ball.x, y: ball.y, age: 0, maxAge: 0.22 });
    if (ball.trail.length > 26) ball.trail.shift();
  }
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].age += dt;
    if (ball.trail[i].age >= ball.trail[i].maxAge) ball.trail.splice(i, 1);
  }

  if (state.phase === 'play' && ball.y >= WORLD.NET_TOP_Y - 0.05) {
    const crossedRight = prevX < 0 && ball.x >= 0;
    const crossedLeft = prevX > 0 && ball.x <= 0;
    if (crossedRight || crossedLeft) {
      const nextSide: Side = crossedRight ? 'right' : 'left';
      if (state.activeSide !== nextSide) { state.activeSide = nextSide; state.sideTouches = 0; }
      if (ball.isCleanSpike && ball.y < WORLD.NET_TOP_Y + 0.55) exciteNet(state, WORLD.NET_TOP_Y, Math.sign(ball.vx) * 1.1);
    }
  }

  const netContactX = WORLD.BALL_RADIUS + WORLD.NET_HALF_THICK;
  if (Math.abs(ball.x) < netContactX && ball.y <= WORLD.NET_TOP_Y + WORLD.BALL_RADIUS && ball.y >= WORLD.NET_BOTTOM_Y - WORLD.BALL_RADIUS) {
    if (ball.y > WORLD.NET_TOP_Y - 0.05) {
      const dx = ball.x - WORLD.NET_X, dy = ball.y - WORLD.NET_TOP_Y, dist = Math.hypot(dx, dy);
      if (dist < netContactX && dist > 1e-5) {
        const nx = dx / dist, ny = dy / dist;
        ball.x = WORLD.NET_X + nx * netContactX;
        ball.y = WORLD.NET_TOP_Y + ny * netContactX;
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          ball.vx -= 1.55 * vn * nx; ball.vy -= 1.55 * vn * ny; ball.omega *= 0.6;
          ball.squash = 0.22; ball.squashAngle = Math.atan2(ny, nx); ball.isCleanSpike = false;
          exciteNet(state, WORLD.NET_TOP_Y, clamp(-vn * 0.55 * (prevX < 0 ? 1 : -1), -3.5, 3.5));
          state.ballEventId++;
        }
      }
    } else if (ball.y >= WORLD.NET_BOTTOM_Y) {
      const pushSide = prevX <= 0 ? -1 : 1;
      const impactVx = ball.vx;
      ball.x = pushSide * netContactX;
      ball.vx = pushSide * Math.max(0.55, Math.abs(impactVx) * 0.32);
      ball.vy *= 0.7; ball.omega *= 0.4; ball.squash = 0.2; ball.squashAngle = 0; ball.isCleanSpike = false;
      exciteNet(state, ball.y, clamp(impactVx * 0.55, -4.0, 4.0));
      state.ballEventId++;
    }
  }

  if (ball.y > WORLD.CEILING_Y - WORLD.BALL_RADIUS) {
    ball.y = WORLD.CEILING_Y - WORLD.BALL_RADIUS;
    if (ball.vy > 0) ball.vy *= -0.35;
  }

  if (ball.y <= WORLD.BALL_RADIUS) {
    ball.y = WORLD.BALL_RADIUS;
    if (state.phase === 'play') {
      spawnDust(state, ball.x, Math.sign(ball.vx || 1), 4, rng);
      ball.squash = 0.28; ball.squashAngle = Math.PI * 0.5;
      ball.vy = Math.abs(ball.vy) * 0.48; ball.vx *= 0.72; ball.omega *= 0.7;
      const winner: Side = ball.x < -WORLD.COURT_HALF_W
        ? state.lastTouchSide === 'right' ? 'left' : 'right'
        : ball.x > WORLD.COURT_HALF_W
          ? state.lastTouchSide === 'left' ? 'right' : 'left'
          : ball.x < 0 ? 'right' : 'left';
      endRally(state, winner);
    } else if (state.phase === 'point_end') {
      if (Math.abs(ball.vy) > 0.65) {
        ball.vy = Math.abs(ball.vy) * 0.45; ball.vx *= 0.76;
        ball.squash = clamp(ball.vy * 0.05, 0.05, 0.2); ball.squashAngle = Math.PI * 0.5;
      } else {
        ball.vy = 0; ball.vx *= 0.92; ball.omega = -ball.vx / WORLD.BALL_RADIUS;
      }
    }
  }

  if (state.phase === 'point_end') {
    if (ball.x < WORLD.MIN_X + 0.3) { ball.x = WORLD.MIN_X + 0.3; ball.vx = Math.abs(ball.vx) * 0.4; }
    else if (ball.x > WORLD.MAX_X - 0.3) { ball.x = WORLD.MAX_X - 0.3; ball.vx = -Math.abs(ball.vx) * 0.4; }
  }
}

function updateNetSpring(state: SimState, dt: number): void {
  const n = state.netNodes.length;
  for (let i = 1; i < n; i++) {
    const x = state.netNodes[i];
    const force = -(i === n - 1 ? 322 : 195) * x + 260 * (state.netNodes[i - 1] + (i + 1 < n ? state.netNodes[i + 1] : 0) - 2 * x) - 9.5 * state.netNodeVels[i];
    state.netNodeVels[i] += force * dt;
  }
  for (let i = 1; i < n; i++) state.netNodes[i] = clamp(state.netNodes[i] + state.netNodeVels[i] * dt, -0.22, 0.22);
}

function updateActionTimers(state: SimState, dt: number): void {
  for (const p of state.players) {
    if (p.touchCooldown > 0) p.touchCooldown = Math.max(0, p.touchCooldown - dt);
    if (p.landTimer > 0) p.landTimer = Math.max(0, p.landTimer - dt);
    if (p.actionTimer > 0) p.actionTimer = Math.max(0, p.actionTimer - dt);
    if (p.actionTimer <= 0) {
      p.action = !p.grounded ? 'jump' : p.landTimer > 0 ? 'land' : Math.abs(p.vx) > 0.55 ? 'stride' : 'ready';
    }
  }
}

function updateEffects(state: SimState, dt: number, rng: Rng): void {
  if (state.shakeTimer > 0) {
    state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    const amp = (state.shakeTimer / 0.12) * 0.045;
    state.shakeX = rng.range(-amp, amp);
    state.shakeY = rng.range(-amp, amp);
  } else {
    state.shakeX = 0; state.shakeY = 0;
  }
  for (let i = state.bursts.length - 1; i >= 0; i--) {
    state.bursts[i].age += dt;
    if (state.bursts[i].age >= state.bursts[i].maxAge) state.bursts.splice(i, 1);
  }
  for (let i = state.dust.length - 1; i >= 0; i--) {
    const d = state.dust[i];
    d.age += dt; d.x += d.vx * dt; d.y = Math.max(0.02, d.y + d.vy * dt); d.vy -= 4.5 * dt;
    if (d.age >= d.maxAge) state.dust.splice(i, 1);
  }
}

export function stepSim(state: SimState, input: InputState, dt: number, rng: Rng, reducedMotion = false): void {
  if (state.hitStopTimer > 0) {
    if (reducedMotion) state.hitStopTimer = 0;
    else { state.hitStopTimer = Math.max(0, state.hitStopTimer - dt); updateEffects(state, dt * 0.35, rng); return; }
  }

  state.time += dt;
  if (state.phase === 'play') state.rallyDuration += dt;
  updateVisitor(state, state.players[0], input, dt, rng);
  for (let i = 1; i < 4; i++) updateAiPlayer(state, state.players[i], i, dt, rng);

  if (state.phase === 'serve_prep' || state.phase === 'serve_toss') {
    updateServe(state, dt, rng);
  } else if (state.phase === 'play') {
    updateBallPhysics(state, dt, rng);
    checkPreDives(state, rng);
    handlePlayerContacts(state, rng);
    // Motionless-ball guard only (no rally time cap)
    if (Math.hypot(state.ball.vx, state.ball.vy) < 0.06) {
      state.stuckTimer += dt;
      if (state.stuckTimer > 1.5) endRally(state, state.ball.x < 0 ? 'right' : 'left');
    } else {
      state.stuckTimer = 0;
    }
  } else if (state.phase === 'point_end') {
    state.phaseTimer -= dt;
    const nextServerX = (state.lastWinner ?? 'right') === 'right' ? 4.2 : -4.2;
    if (state.phaseTimer < 0.48 && state.ball.y <= WORLD.BALL_RADIUS + 0.04) rollBallToward(state.ball, nextServerX, dt);
    else updateBallPhysics(state, dt, rng);
    if (state.phaseTimer <= 0) resetPositionsForServe(state, state.lastWinner ?? 'right');
  }

  updateActionTimers(state, dt);
  updateNetSpring(state, dt);
  updateEffects(state, dt, rng);
}
