import {
  WORLD,
  type BallState,
  type InputState,
  type PlayerId,
  type PlayerState,
  type RallyResult,
  type RenderSnapshot,
  type Side,
  type SimState,
} from './types';

// Deterministic Mulberry32 PRNG for reproducible headless runs and organic live play
export class Rng {
  private s: number;
  constructor(seed = 0x5eed1234) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function makePlayer(
  id: PlayerId,
  side: Side,
  role: PlayerState['role'],
  x: number,
): PlayerState {
  return {
    id,
    side,
    role,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing: side === 'left' ? 1 : -1,
    grounded: true,
    action: 'ready',
    actionTimer: 0,
    actionDuration: 0,
    landTimer: 0,
    diveDir: side === 'left' ? 1 : -1,
    swingBuffer: 0,
    swingActive: 0,
    touchCooldown: 0,
    stridePhase: 0,
    intent: 'cover',
    aiReactionTimer: 0,
    aiTargetX: x,
    aiCommitJump: false,
    aiJumpDelay: 0,
    aiLookTarget: { x: 0, y: 2.2 },
    aiGlanceTimer: 0,
  };
}

function makeBall(x: number, y: number): BallState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    omega: 0,
    squash: 0,
    squashVel: 0,
    squashAngle: 0,
    isCleanSpike: false,
    trail: [],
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
  if (servingSide === 'right') {
    players[3].x = serverX;
    players[3].aiTargetX = serverX;
  } else {
    players[1].x = serverX;
    players[1].aiTargetX = serverX;
  }

  return {
    time: 0,
    phase: 'serve_prep',
    phaseTimer: 0.72,
    servingSide,
    serverId,
    ball: makeBall(serverX + (servingSide === 'right' ? -0.3 : 0.3), 1.32),
    players,
    activeSide: servingSide,
    sideTouches: 0,
    lastTouchPlayerId: null,
    lastTouchSide: null,
    lastTouchKind: null,
    lastTouchSideTouches: 0,
    lastTouchWasCleanSpike: false,
    rallyTouches: 0,
    rallyCrossings: 0,
    rallyDuration: 0,
    visitorTouchedInRally: false,
    lastWinner: null,
    completedRallies: 0,
    lastRallyResult: null,
    hitStopTimer: 0,
    shakeTimer: 0,
    shakeX: 0,
    shakeY: 0,
    netNodes: new Array(WORLD.NET_SEGMENTS + 1).fill(0),
    netNodeVels: new Array(WORLD.NET_SEGMENTS + 1).fill(0),
    bursts: [],
    dust: [],
    ballEventId: 1,
    lastBallEventSeen: [0, 0, 0, 0],
  };
}

export function captureSnapshot(state: SimState): RenderSnapshot {
  return {
    ballX: state.ball.x,
    ballY: state.ball.y,
    ballAngle: state.ball.angle,
    players: state.players.map((p) => ({ x: p.x, y: p.y, stridePhase: p.stridePhase })),
    netNodes: state.netNodes.slice(),
  };
}

// Predict when & where the ball will cross height targetY while descending (or ascending if allowUp)
export interface BallPrediction {
  x: number;
  y: number;
  t: number;
  vy: number;
  reaches: boolean;
}

export function predictBallAtHeight(
  ball: BallState,
  targetY: number,
  maxTime = 2.6,
): BallPrediction {
  const g = WORLD.BALL_GRAVITY;
  const drag = WORLD.BALL_DRAG;
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  const step = 1 / 60;
  let t = 0;

  while (t < maxTime) {
    const prevX = x;
    const prevY = y;
    const prevVy = vy;

    // Include mild topspin Magnus dip in prediction
    const magnusAy = clamp(-0.022 * ball.omega * vx, -2.8, 1.4);
    vx -= vx * drag * step;
    vy += (-g + magnusAy - vy * drag) * step;
    x += vx * step;
    y += vy * step;
    t += step;

    // Stop if hitting net plane below net top
    if (
      (prevX < 0 && x >= 0) ||
      (prevX > 0 && x <= 0)
    ) {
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
      return {
        x: prevX + (x - prevX) * f,
        y: targetY,
        t: t - step + f * step,
        vy: prevVy + (vy - prevVy) * f,
        reaches: true,
      };
    }

    if (y <= WORLD.BALL_RADIUS) {
      return { x, y: WORLD.BALL_RADIUS, t, vy, reaches: targetY <= WORLD.BALL_RADIUS + 0.05 };
    }
  }

  return { x, y, t, vy, reaches: false };
}

// Compute velocity to lob/pass/set from (x0,y0) to (x1,y1) with specified peak height
function solveArcVelocity(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  peakY: number,
): { vx: number; vy: number; flightTime: number } {
  const g = WORLD.BALL_GRAVITY;
  const safePeak = Math.max(peakY, y0 + 0.25, y1 + 0.25);
  const vy0 = Math.sqrt(2 * g * (safePeak - y0));
  const tUp = vy0 / g;
  const tDown = Math.sqrt(2 * (safePeak - y1) / g);
  const totalT = Math.max(tUp + tDown, 0.25);
  const dragCompX = 1 + 0.48 * WORLD.BALL_DRAG * totalT;
  const dragCompY = 1 + 0.22 * WORLD.BALL_DRAG * totalT;
  return {
    vx: ((x1 - x0) / totalT) * dragCompX,
    vy: vy0 * dragCompY,
    flightTime: totalT,
  };
}

// Compute an exact ballistic spike velocity from (x0,y0) to floor (targetX, BALL_RADIUS)
// guaranteed to clear the net tape cleanly by using exact 3-point parabolic geometry.
function solveSpikeVelocity(
  x0: number,
  y0: number,
  targetX: number,
  desiredSpeed: number,
  topspinOmega: number,
): { vx: number; vy: number } {
  const dir = targetX >= x0 ? 1 : -1;
  const d1 = Math.max(0.18, Math.abs(x0));
  const d2 = Math.max(0.5, Math.abs(targetX));
  const D = d1 + d2;
  const u = d1 / D;

  const y1 = WORLD.BALL_RADIUS;
  const minNetClearY = WORLD.NET_TOP_Y + WORLD.BALL_RADIUS + 0.06;

  // Effective downward gravity including Magnus topspin dip
  const estVx = Math.min(desiredSpeed, 13.5);
  const gEff = WORLD.BALL_GRAVITY + clamp(0.022 * Math.abs(topspinOmega) * estVx * 0.9, 0, 2.8);

  // Desired flight time from speed
  let T = clamp(D / Math.max(desiredSpeed, 4.5), 0.28, 0.95);

  // Height of straight line (x0,y0)->(targetX,y1) at x=0
  const lineYAtNet = (1 - u) * y0 + u * y1;
  // Parabola height at x=0 for flight time T is: lineYAtNet + 0.5 * gEff * u * (1 - u) * T^2
  const neededArc = minNetClearY - lineYAtNet;
  if (neededArc > 0) {
    const minT = Math.sqrt((2 * neededArc) / (gEff * u * (1 - u)));
    if (T < minT) {
      T = minT;
    }
  }

  // Compensate mildly for linear air drag over flight time T
  const dragCompX = 1 + 0.48 * WORLD.BALL_DRAG * T;
  const dragCompY = 1 + 0.24 * WORLD.BALL_DRAG * T;
  const vx = dir * (D / T) * dragCompX;
  const vy = ((y1 - y0 + 0.5 * gEff * T * T) / T) * dragCompY;

  return { vx, vy };
}

function exciteNet(state: SimState, impactY: number, impulse: number): void {
  const frac = clamp(
    (impactY - WORLD.NET_BOTTOM_Y) / (WORLD.NET_TOP_Y - WORLD.NET_BOTTOM_Y),
    0,
    1,
  );
  const centerIdx = frac * WORLD.NET_SEGMENTS;
  for (let i = 1; i < state.netNodeVels.length; i++) {
    const d = Math.abs(i - centerIdx);
    if (d < 3.2) {
      const weight = Math.cos((d / 3.2) * Math.PI * 0.5);
      state.netNodeVels[i] += impulse * weight;
    }
  }
}

function spawnDust(
  state: SimState,
  x: number,
  dir: number,
  count: number,
  rng: Rng,
): void {
  for (let i = 0; i < count; i++) {
    state.dust.push({
      x: x + rng.range(-0.14, 0.14),
      y: 0.04,
      vx: dir * rng.range(0.4, 1.4) + rng.range(-0.35, 0.35),
      vy: rng.range(0.45, 1.25),
      age: 0,
      maxAge: rng.range(0.26, 0.46),
      size: rng.range(1.6, 2.8),
    });
  }
}

function setAction(p: PlayerState, action: PlayerState['action'], duration: number): void {
  p.action = action;
  p.actionTimer = duration;
  p.actionDuration = duration;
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
  state.rallyTouches = 0;
  state.rallyCrossings = 0;
  state.rallyDuration = 0;
  state.visitorTouchedInRally = false;
  state.phase = 'serve_prep';
  state.phaseTimer = 0.68;

  const [visitor, mate, oppA, oppB] = state.players;
  // Reset AI players to crisp ready positions; keep visitor's position if already reasonable,
  // or gently ease them on serve prep only if they didn't move yet (visitor stays in control!)
  mate.aiTargetX = nextServingSide === 'left' ? -4.5 : -1.35;
  oppA.aiTargetX = 1.45;
  oppB.aiTargetX = nextServingSide === 'right' ? 4.5 : 3.55;

  for (const p of [visitor, mate, oppA, oppB]) {
    p.touchCooldown = 0;
    p.swingActive = 0;
    p.swingBuffer = 0;
    p.aiCommitJump = false;
    p.intent = p.id === state.serverId ? 'serve' : 'cover';
  }

  state.ball.isCleanSpike = false;
  state.ball.trail.length = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.omega = 0;
  state.ballEventId++;
}

function endRally(
  state: SimState,
  winner: Side,
  reason: RallyResult['reason'],
): void {
  if (state.phase === 'point_end') return;
  state.phase = 'point_end';
  state.phaseTimer = 1.15;
  state.lastWinner = winner;
  state.completedRallies++;
  state.ball.isCleanSpike = false;

  const winningSideTouches =
    state.lastTouchSide === winner ? state.lastTouchSideTouches : 0;

  state.lastRallyResult = {
    winner,
    reason,
    rallyTouches: state.rallyTouches,
    crossings: state.rallyCrossings,
    winningSideTouches,
    wasCleanSpikeKill: state.lastTouchWasCleanSpike && state.lastTouchSide === winner,
    visitorTouched: state.visitorTouchedInRally,
    duration: state.rallyDuration,
  };
}

function updateVisitor(
  state: SimState,
  p: PlayerState,
  input: InputState,
  dt: number,
  rng: Rng,
): void {
  const maxSpeed = 5.35;
  const accel = 42;

  // Buffer jump/spike press
  if (input.jumpPressed) {
    p.swingBuffer = 0.16;
    if (!p.grounded) {
      // Mid-air manual snap swing!
      p.swingActive = 0.2;
      if (p.action !== 'spike') {
        setAction(p, 'spike', 0.24);
      }
    }
  }
  if (p.swingBuffer > 0) p.swingBuffer = Math.max(0, p.swingBuffer - dt);
  if (p.swingActive > 0) p.swingActive = Math.max(0, p.swingActive - dt);

  // Horizontal steering
  let desiredVx = 0;
  if (input.moveDir !== 0) {
    desiredVx = input.moveDir * maxSpeed;
  } else if (input.pointerX !== null) {
    const targetX = clamp(input.pointerX, WORLD.PLAYER_MIN_X_LEFT, WORLD.PLAYER_MAX_X_LEFT);
    const dx = targetX - p.x;
    if (Math.abs(dx) > 0.03) {
      // Crisp proportional tracking with soft arrival damping
      desiredVx = clamp(dx * 11.5, -maxSpeed, maxSpeed);
    }
  }

  // Slight air control reduction for authentic feel
  const controlFactor = p.action === 'dive' ? 0.18 : p.grounded ? 1.0 : 0.62;
  const dv = desiredVx - p.vx;
  const maxDelta = accel * controlFactor * dt;
  p.vx += clamp(dv, -maxDelta, maxDelta);

  // Ground jump execution
  if (p.grounded && p.swingBuffer > 0 && p.action !== 'dive') {
    p.vy = WORLD.PLAYER_JUMP_VY;
    p.grounded = false;
    p.swingBuffer = 0;
    p.swingActive = 0.18;
    setAction(p, 'jump', 0.42);
    spawnDust(state, p.x, -Math.sign(p.vx || 1), 2, rng);
  }

  // Integrate
  p.x += p.vx * dt;
  p.x = clamp(p.x, WORLD.PLAYER_MIN_X_LEFT, WORLD.PLAYER_MAX_X_LEFT);

  if (!p.grounded) {
    p.vy -= WORLD.PLAYER_GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      const impactVy = Math.abs(p.vy);
      p.vy = 0;
      p.grounded = true;
      p.swingActive = 0;
      p.landTimer = clamp(impactVy * 0.036, 0.12, 0.24);
      setAction(p, 'land', p.landTimer);
      if (impactVy > 4.0) spawnDust(state, p.x, 0, 2, rng);
    }
  }

  // Stride phase & facing
  if (p.grounded && Math.abs(p.vx) > 0.25) {
    p.stridePhase += Math.abs(p.vx) * dt * 4.4;
  }
  p.facing = 1; // Left team always orients toward the net (body leans naturally into movement)

  // Look target tracks the ball
  p.aiLookTarget = { x: state.ball.x, y: state.ball.y };
}

function updateAiPlayer(
  state: SimState,
  p: PlayerState,
  idx: number,
  dt: number,
  rng: Rng,
): void {
  const isLeft = p.side === 'left';
  const minX = isLeft ? WORLD.PLAYER_MIN_X_LEFT : WORLD.PLAYER_MIN_X_RIGHT;
  const maxX = isLeft ? WORLD.PLAYER_MAX_X_LEFT : WORLD.PLAYER_MAX_X_RIGHT;
  const maxSpeed = isLeft ? 4.95 : p.role === 'opponent_front' ? 3.85 : 3.95;
  const accel = isLeft ? 31 : 22;

  // Reaction delay whenever ball changes trajectory
  if (state.lastBallEventSeen[idx] !== state.ballEventId) {
    state.lastBallEventSeen[idx] = state.ballEventId;
    // Teammate reads your passes smoothly; opponents have genuine human reaction time
    if (isLeft) {
      p.aiReactionTimer = state.lastTouchSide === 'left' ? 0.05 : rng.range(0.09, 0.16);
    } else {
      const hardShot = state.lastTouchWasCleanSpike;
      p.aiReactionTimer = hardShot ? rng.range(0.2, 0.29) : rng.range(0.11, 0.19);
    }
    p.aiCommitJump = false;
  }

  if (p.aiReactionTimer > 0) {
    p.aiReactionTimer = Math.max(0, p.aiReactionTimer - dt);
  }

  // Decide target position & intent when in play
  if (state.phase === 'play' && p.aiReactionTimer <= 0) {
    if (isLeft) {
      planTeammate(state, p);
    } else {
      planOpponent(state, p);
    }
  } else if (state.phase === 'serve_prep' || state.phase === 'serve_toss') {
    if (p.id === state.serverId) {
      p.aiTargetX = isLeft ? -4.5 : 4.5;
      p.intent = 'serve';
    } else if (isLeft) {
      const visitor = state.players[0];
      p.aiTargetX = visitor.x < -2.35 ? -1.35 : -3.45;
      p.intent = 'cover';
    } else if (p.role === 'opponent_front') {
      p.aiTargetX = 1.45;
      p.intent = 'cover';
    } else {
      p.aiTargetX = 3.55;
      p.intent = 'cover';
    }
  }

  // Move toward aiTargetX
  const dx = p.aiTargetX - p.x;
  let desiredVx = 0;
  if (Math.abs(dx) > 0.06) {
    desiredVx = clamp(dx * 7.5, -maxSpeed, maxSpeed);
  }

  const controlFactor = p.action === 'dive' ? 0.15 : p.grounded ? 1.0 : 0.45;
  const maxDelta = accel * controlFactor * dt;
  p.vx += clamp(desiredVx - p.vx, -maxDelta, maxDelta);

  // Execute committed AI jump
  if (p.grounded && p.aiCommitJump) {
    p.aiJumpDelay -= dt;
    if (p.aiJumpDelay <= 0) {
      p.vy = WORLD.PLAYER_JUMP_VY * (isLeft ? 0.99 : 0.96);
      p.grounded = false;
      p.aiCommitJump = false;
      p.swingActive = 0.2;
      setAction(p, 'jump', 0.42);
      spawnDust(state, p.x, -Math.sign(p.vx || (isLeft ? 1 : -1)), 2, rng);
    }
  }

  if (p.swingActive > 0) p.swingActive = Math.max(0, p.swingActive - dt);

  p.x += p.vx * dt;
  p.x = clamp(p.x, minX, maxX);

  if (!p.grounded) {
    p.vy -= WORLD.PLAYER_GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      const impactVy = Math.abs(p.vy);
      p.vy = 0;
      p.grounded = true;
      p.swingActive = 0;
      p.landTimer = clamp(impactVy * 0.036, 0.12, 0.24);
      setAction(p, 'land', p.landTimer);
      if (impactVy > 4.0) spawnDust(state, p.x, 0, 2, rng);
    }
  }

  if (p.grounded && Math.abs(p.vx) > 0.25) {
    p.stridePhase += Math.abs(p.vx) * dt * 4.4;
  }
  p.facing = isLeft ? 1 : -1;

  // Expressive gaze: mostly track ball, briefly glance at partner when signaling set
  if (p.aiGlanceTimer > 0) {
    p.aiGlanceTimer = Math.max(0, p.aiGlanceTimer - dt);
    const partner = isLeft ? state.players[0] : p.role === 'opponent_front' ? state.players[3] : state.players[2];
    p.aiLookTarget = { x: partner.x, y: partner.y + 1.5 };
  } else {
    p.aiLookTarget = { x: state.ball.x, y: state.ball.y };
  }
}

function planTeammate(state: SimState, mate: PlayerState): void {
  const visitor = state.players[0];
  const ball = state.ball;

  // Predict where ball drops to receive height (~1.15m), set height (~1.95m), and high spike contact (~2.9m)
  const predLow = predictBallAtHeight(ball, 1.15, 2.4);
  const predSet = predictBallAtHeight(ball, 1.95, 2.4);
  const predSpike = predictBallAtHeight(ball, 2.9, 2.2);

  const ballComingLeft =
    ball.x < 0.15 || (ball.vx < -0.25 && predLow.x < -0.15);

  // If ball is on right side and not coming left yet: cover opposite lane of visitor!
  if (!ballComingLeft) {
    mate.intent = 'cover';
    mate.aiCommitJump = false;
    // Mirror visitor's depth so left court stays balanced
    if (visitor.x < -2.35) {
      mate.aiTargetX = -1.35;
    } else {
      mate.aiTargetX = -3.6;
    }
    return;
  }

  // If teammate just touched the ball, they legally CANNOT touch next — step cleanly to support/cover!
  if (state.lastTouchPlayerId === mate.id) {
    mate.intent = 'cover';
    mate.aiCommitJump = false;
    // Step slightly clear of the ball landing spot so visitor has open lane
    const clearX = predLow.x > -2.3 ? -3.45 : -1.45;
    mate.aiTargetX = clamp(clearX, -4.3, -1.0);
    return;
  }

  // If left side already used 3 touches, cannot take a 4th
  if (state.activeSide === 'left' && state.sideTouches >= 3) {
    mate.intent = 'cover';
    mate.aiCommitJump = false;
    return;
  }

  // Case 1: Incoming ball from opponent (0 touches on left side yet)
  const touchesLeft = state.activeSide === 'left' ? state.sideTouches : 0;
  if (touchesLeft === 0) {
    const landX = clamp(predLow.x, -4.85, -0.35);
    const dMate = Math.abs(landX - mate.x);
    const dVisitor = Math.abs(landX - visitor.x);
    // Honest spatial ownership: teammate only takes balls genuinely in their lane!
    // Never sprint across court to rescue the visitor's zone.
    const visitorHeadingThere =
      Math.abs(visitor.vx) > 0.8 &&
      Math.sign(visitor.vx) === Math.sign(landX - visitor.x) &&
      dVisitor < 1.9;
    const inMateZone =
      predLow.x < -0.15 &&
      predLow.x > -5.0 &&
      dMate + 0.35 < dVisitor &&
      dMate < 2.25 &&
      !visitorHeadingThere;

    if (inMateZone) {
      mate.intent = 'receive';
      mate.aiTargetX = clamp(landX, -4.65, -0.5);
    } else {
      // Yield to visitor and set up cleanly in the setting lane!
      mate.intent = 'set';
      mate.aiTargetX = landX < -2.2 ? -1.45 : -2.65;
      if (predLow.t < 0.7 && mate.aiGlanceTimer <= 0) {
        mate.aiGlanceTimer = 0.25;
      }
    }
    return;
  }

  // Case 2: Visitor just took Touch 1 -> Teammate SETS Touch 2!
  if (touchesLeft === 1 && state.lastTouchPlayerId === visitor.id) {
    mate.intent = 'set';
    const target = predSet.reaches && predSet.x < -0.15 ? predSet : predLow;
    if (target.x < -0.15 && target.x > -5.1) {
      mate.aiTargetX = clamp(target.x, -4.65, -0.45);
      // Glance toward visitor right as they plant under the pass
      if (target.t < 0.55 && target.t > 0.22 && Math.abs(mate.x - mate.aiTargetX) < 0.35) {
        mate.aiGlanceTimer = 0.18;
      }
    }
    return;
  }

  // Case 3: Visitor took Touch 2 (visitor set!) -> Teammate ATTACKS Touch 3!
  if (touchesLeft === 2 && state.lastTouchPlayerId === visitor.id) {
    mate.intent = 'attack';
    const canSpike =
      predSpike.reaches && predSpike.x < -0.35 && predSpike.x > -2.8 && predSpike.t > 0.14;
    if (canSpike) {
      // Stand slightly behind the spike point for an authentic approach angle
      mate.aiTargetX = clamp(predSpike.x - 0.24, -3.1, -0.56);
      const dist = Math.abs(mate.x - mate.aiTargetX);
      if (mate.grounded && !mate.aiCommitJump && predSpike.t <= 0.48 && predSpike.t >= 0.24 && dist < 0.85) {
        mate.aiCommitJump = true;
        mate.aiJumpDelay = Math.max(0, predSpike.t - 0.41);
      }
    } else {
      // Low or deep pass: get under it to bump over the net cleanly
      mate.aiTargetX = clamp(predLow.x, -4.65, -0.45);
      mate.aiCommitJump = false;
    }
  }
}

function planOpponent(state: SimState, opp: PlayerState): void {
  const partner = opp.role === 'opponent_front' ? state.players[3] : state.players[2];
  const ball = state.ball;

  const predLow = predictBallAtHeight(ball, 1.15, 2.4);
  const predSet = predictBallAtHeight(ball, 1.95, 2.4);
  const predSpike = predictBallAtHeight(ball, 2.88, 2.2);

  const ballComingRight =
    ball.x > -0.15 || (ball.vx > 0.25 && predLow.x > 0.15);

  if (!ballComingRight) {
    opp.intent = 'cover';
    opp.aiCommitJump = false;
    opp.aiTargetX = opp.role === 'opponent_front' ? 1.1 : 3.55;
    return;
  }

  // Cannot double-touch
  if (state.lastTouchPlayerId === opp.id) {
    opp.intent = 'cover';
    opp.aiCommitJump = false;
    opp.aiTargetX = opp.role === 'opponent_front' ? 1.55 : 3.6;
    return;
  }

  const touchesRight = state.activeSide === 'right' ? state.sideTouches : 0;
  if (touchesRight >= 3) {
    opp.intent = 'cover';
    opp.aiCommitJump = false;
    return;
  }

  // Touch 0 on right side: decide which opponent receives
  if (touchesRight === 0) {
    const landX = clamp(predLow.x, 0.35, 4.85);
    const dSelf = Math.abs(landX - opp.x);
    const dPartner = Math.abs(landX - partner.x);
    const iTakeIt =
      predLow.x > 0.15 &&
      predLow.x < 5.05 &&
      (dSelf < dPartner - 0.15 ||
        (Math.abs(dSelf - dPartner) <= 0.15 && opp.role === 'opponent_back'));

    if (iTakeIt) {
      opp.intent = 'receive';
      opp.aiTargetX = clamp(landX, 0.48, 4.68);
    } else {
      opp.intent = 'set';
      opp.aiTargetX = opp.role === 'opponent_front' ? 1.4 : 2.55;
    }
    return;
  }

  // Touch 1 already taken by partner -> this opponent sets!
  if (touchesRight === 1 && state.lastTouchPlayerId === partner.id) {
    opp.intent = 'set';
    const target = predSet.reaches && predSet.x > 0.15 ? predSet : predLow;
    if (target.x > 0.15 && target.x < 5.1) {
      opp.aiTargetX = clamp(target.x, 0.45, 4.65);
    }
    return;
  }

  // Touch 2 already taken by partner -> this opponent attacks!
  if (touchesRight === 2 && state.lastTouchPlayerId === partner.id) {
    opp.intent = 'attack';
    const canSpike =
      predSpike.reaches && predSpike.x > 0.35 && predSpike.x < 2.8 && predSpike.t > 0.14;
    if (canSpike) {
      opp.aiTargetX = clamp(predSpike.x + 0.24, 0.56, 3.1);
      const dist = Math.abs(opp.x - opp.aiTargetX);
      if (opp.grounded && !opp.aiCommitJump && predSpike.t <= 0.48 && predSpike.t >= 0.24 && dist < 0.9) {
        opp.aiCommitJump = true;
        opp.aiJumpDelay = Math.max(0, predSpike.t - 0.41);
      }
    } else {
      opp.aiTargetX = clamp(predLow.x, 0.45, 4.65);
      opp.aiCommitJump = false;
    }
  }
}

function handlePlayerContacts(state: SimState, rng: Rng): void {
  const ball = state.ball;
  if (state.phase !== 'play') return;

  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.touchCooldown > 0) continue;

    // Strict rule: same player cannot touch twice in a row
    if (state.lastTouchPlayerId === p.id) continue;

    // Only interact with ball on (or right over) your side
    const isLeft = p.side === 'left';
    if (isLeft && ball.x > 0.28) continue;
    if (!isLeft && ball.x < -0.28) continue;

    // Compute contact geometry based on airborne vs grounded
    const dx = ball.x - p.x;
    const absDx = Math.abs(dx);
    const sideTouchesNow = state.activeSide === p.side ? state.sideTouches : 0;

    // 4th touch fault check (rare, honest)
    if (sideTouchesNow >= 3) {
      const hitBody = absDx < 0.45 && ball.y > p.y + 0.3 && ball.y < p.y + 1.85;
      if (hitBody) {
        endRally(state, isLeft ? 'right' : 'left', 'four_touch');
        return;
      }
      continue;
    }

    const nextTouch = sideTouchesNow + 1;

    // 1. AIRBORNE SPIKE / JUMP ATTACK
    if (!p.grounded) {
      const hitCenterY = p.y + 1.66;
      const dy = ball.y - hitCenterY;
      // Generous vertical strike window aligned with outstretched spiking hand
      const inStrikeReach =
        absDx < 0.74 && dy > -0.46 && dy < 0.52 && (ball.vy < 4.5 || p.swingActive > 0);
      if (inStrikeReach) {
        executeAirHit(state, p, nextTouch, dx, dy, rng);
        return;
      }
      continue;
    }

    // 2. GROUNDED SET (Touch 2)
    if (nextTouch === 2) {
      const setCenterY = 1.82;
      const dy = ball.y - setCenterY;
      const inSetReach = absDx < 0.58 && ball.y >= 0.78 && ball.y <= 2.38 && ball.vy <= 2.8;
      if (inSetReach) {
        executeGroundSet(state, p, dx, dy, rng);
        return;
      }
    }

    // 3. GROUNDED DIG / RECEIVE / DIVE (Touch 1 or emergency Touch 3)
    const incomingSpeed = Math.hypot(ball.vx, ball.vy);
    const hardIncoming = incomingSpeed > 10.6;
    const isBlisteringSpike = ball.isCleanSpike && incomingSpeed > 11.0;
    // Fast downward spikes zoom past head height; digging them requires meeting them lower and centered
    const maxDigY = !isLeft && isBlisteringSpike ? 1.08 : isLeft && isBlisteringSpike ? 1.18 : hardIncoming ? 1.48 : 1.8;
    const standReach = !isLeft && isBlisteringSpike ? 0.34 : !isLeft && hardIncoming ? 0.48 : isLeft && isBlisteringSpike ? 0.44 : 0.56;
    const diveReach = !isLeft && isBlisteringSpike ? 0.64 : !isLeft && hardIncoming ? 0.84 : isLeft && isBlisteringSpike ? 0.86 : 1.14;
    const inStandDig =
      absDx < standReach && ball.y >= 0.3 && ball.y <= maxDigY && ball.vy < 2.2;
    const movingToward = Math.abs(p.vx) > 1.15 && Math.sign(p.vx) === Math.sign(dx);
    const inDiveDig =
      !inStandDig &&
      nextTouch === 1 &&
      movingToward &&
      absDx >= standReach - 0.04 &&
      absDx < diveReach &&
      ball.y >= 0.25 &&
      ball.y <= 1.12 &&
      ball.vy < -0.4;

    if (inStandDig || inDiveDig) {
      executeGroundDig(state, p, nextTouch, dx, inDiveDig, rng);
      return;
    }
  }
}

function registerTouch(
  state: SimState,
  p: PlayerState,
  kind: SimState['lastTouchKind'],
  isCleanSpike: boolean,
  contactAngle: number,
  squashStrength: number,
): void {
  const prevSide = state.lastTouchSide;
  if (state.activeSide !== p.side) {
    state.activeSide = p.side;
    state.sideTouches = 1;
  } else {
    state.sideTouches++;
  }
  if (prevSide !== null && prevSide !== p.side) {
    state.rallyCrossings++;
  }

  state.lastTouchPlayerId = p.id;
  state.lastTouchSide = p.side;
  state.lastTouchKind = kind;
  state.lastTouchSideTouches = state.sideTouches;
  state.lastTouchWasCleanSpike = isCleanSpike;
  state.rallyTouches++;
  if (p.id === 'player') state.visitorTouchedInRally = true;

  p.touchCooldown = 0.24;
  state.ballEventId++;

  // Squash & stretch impulse on ball
  state.ball.squash = clamp(squashStrength, 0.14, 0.38);
  state.ball.squashVel = -1.8;
  state.ball.squashAngle = contactAngle;
  state.ball.isCleanSpike = isCleanSpike;
  if (!isCleanSpike) {
    state.ball.trail.length = 0;
  }
}

function executeGroundDig(
  state: SimState,
  p: PlayerState,
  nextTouch: number,
  dx: number,
  isDive: boolean,
  rng: Rng,
): void {
  const isLeft = p.side === 'left';
  const ball = state.ball;
  const offCenter = clamp(Math.abs(dx) / (isDive ? 1.12 : 0.68), 0, 1);

  if (isDive) {
    p.diveDir = dx >= 0 ? 1 : -1;
    p.vx = p.diveDir * 3.1;
    setAction(p, 'dive', 0.44);
    spawnDust(state, p.x, -p.diveDir, 4, rng);
  } else {
    setAction(p, 'dig', 0.28);
  }

  // Touch 3 grounded -> emergency free ball over the net
  if (nextTouch === 3) {
    const targetX = isLeft ? rng.range(1.6, 3.9) : rng.range(-3.9, -1.6);
    const peakY = rng.range(3.9, 4.5);
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.2, peakY);
    ball.vx = vx;
    ball.vy = vy;
    ball.omega = (isLeft ? 1 : -1) * rng.range(3, 6);
    registerTouch(state, p, 'free', false, Math.atan2(vy, vx), 0.2);
    return;
  }

  // Touch 1 receive/dig -> pass high into the setter's zone on your own side
  // Quality degrades honestly when off-center, diving, or digging a blistering clean spike!
  const incomingSpeed = Math.hypot(ball.vx, ball.vy);
  const hardIncoming = incomingSpeed > 9.6;
  const errorScale =
    (isDive ? 0.55 : 0.18 + offCenter * 0.42) +
    (hardIncoming ? (isLeft ? 0.28 : 0.55) : 0);

  let targetX: number;
  if (isLeft) {
    if (p.id === 'player') {
      // Visitor receives -> passes cleanly toward teammate's front-mid setting lane
      const mate = state.players[1];
      const baseTarget = clamp(mate.x * 0.45 + -1.45 * 0.55, -2.5, -1.05);
      targetX = baseTarget + rng.range(-0.65, 0.65) * errorScale + dx * 0.35;
    } else {
      // Teammate receives -> passes into the front-mid setting lane (x ~ -1.55 to -2.10)
      // Active visitor steps in naturally to set or attack; an idle visitor at -3.05 lets it drop!
      targetX = rng.range(-2.1, -1.55) + rng.range(-0.35, 0.35) * errorScale;
    }
    targetX = clamp(targetX, -4.45, -0.55);
  } else {
    // Opponent receive -> pass to their setter zone (with realistic deflection/shank on blistering spikes!)
    const partner = p.role === 'opponent_front' ? state.players[3] : state.players[2];
    const baseTarget = clamp(partner.x * 0.4 + 1.55 * 0.6, 1.0, 2.7);
    if (ball.isCleanSpike && (isDive || offCenter > 0.52)) {
      // Desperate off-center touch on a missile deflects deep/wide rather than a pinpoint pass
      targetX = ball.x + rng.range(0.85, 2.15);
      const peakY = rng.range(3.2, 4.1);
      const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.0, peakY);
      ball.vx = vx;
      ball.vy = vy;
      ball.omega = rng.range(6, 12);
      registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), 0.28);
      return;
    }
    const missBias = hardIncoming ? rng.range(-1.35, 1.45) * errorScale : rng.range(-0.55, 0.55) * errorScale;
    targetX = clamp(baseTarget + missBias, 0.35, 5.18);
  }

  const peakY = isDive ? rng.range(4.35, 4.95) : rng.range(4.05, 4.55);
  const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.85, peakY);
  ball.vx = vx;
  ball.vy = vy;
  ball.omega = (isLeft ? -1 : 1) * rng.range(2.5, 5.5);

  registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), isDive ? 0.26 : 0.21);
}

function executeGroundSet(
  state: SimState,
  p: PlayerState,
  dx: number,
  _dy: number,
  rng: Rng,
): void {
  const isLeft = p.side === 'left';
  const ball = state.ball;
  const offCenter = clamp(Math.abs(dx) / 0.72, 0, 1);

  setAction(p, 'set', 0.3);

  let targetX: number;
  let peakY: number;

  if (isLeft) {
    if (p.id === 'teammate') {
      // Teammate sets into the sweet-spot net attack zone (-1.45 to -0.88)!
      const visitor = state.players[0];
      const visitorApproaching = visitor.vx > 0.5 || visitor.x > -2.5;
      const desiredAttackX = visitorApproaching
        ? clamp(visitor.x + visitor.vx * 0.2 + 0.55, -1.75, -0.82)
        : rng.range(-1.45, -0.95);
      targetX = clamp(desiredAttackX + rng.range(-0.15, 0.15), -1.9, -0.78);
      peakY = rng.range(4.75, 5.05);
    } else {
      // Visitor sets Touch 2 for teammate right into the attack lane!
      const steer = clamp(p.vx * 0.14, -0.45, 0.45);
      targetX = clamp(-1.12 + steer + rng.range(-0.22, 0.22) * offCenter, -2.1, -0.75);
      peakY = rng.range(4.7, 5.05);
    }
  } else {
    // Opponent set
    const err = rng.range(-0.42, 0.42) * (0.35 + offCenter * 0.7);
    targetX = clamp(1.18 + err, 0.75, 2.35);
    peakY = rng.range(4.65, 5.0);
  }

  const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 2.88, peakY);
  ball.vx = vx;
  ball.vy = vy;
  ball.omega = (isLeft ? -1 : 1) * rng.range(1.2, 3.0);

  registerTouch(state, p, 'set', false, Math.atan2(vy, vx), 0.18);
}

function executeAirHit(
  state: SimState,
  p: PlayerState,
  nextTouch: number,
  dx: number,
  _dy: number,
  rng: Rng,
): void {
  const isLeft = p.side === 'left';
  const ball = state.ball;

  setAction(p, 'spike', 0.28);

  // If airborne on Touch 1 (rare intercept), pass high to partner or tip over
  if (nextTouch === 1 && Math.abs(p.x) > 1.3) {
    const targetX = isLeft ? -1.55 : 1.55;
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.85, 4.3);
    ball.vx = vx;
    ball.vy = vy;
    ball.omega = (isLeft ? -1 : 1) * 3;
    registerTouch(state, p, 'dig', false, Math.atan2(vy, vx), 0.2);
    return;
  }

  // Timing & position quality score q in [0, 1]
  // 1. Height / apex quality: best near peak of jump (y >= 0.85, |vy| small)
  const heightQ = clamp((p.y - 0.45) / 0.72, 0, 1);
  const apexQ = 1 - clamp(Math.abs(p.vy) / 4.8, 0, 1);
  // 2. Horizontal contact alignment: best when ball is slightly ahead of shoulder toward net
  const forwardOffset = isLeft ? dx : -dx;
  const alignQ = 1 - clamp(Math.abs(forwardOffset - 0.24) / 0.56, 0, 1);
  // 3. Net proximity: steep kills require being reasonably close to the net
  const netDist = Math.abs(ball.x);
  const rangeQ = 1 - clamp((netDist - 2.35) / 2.2, 0, 1);
  // 4. Active swing snap bonus
  const snapBonus = p.swingActive > 0 ? 0.1 : 0;

  let q = clamp(heightQ * 0.44 + apexQ * 0.28 + alignQ * 0.28 + snapBonus, 0, 1) * (0.45 + 0.55 * rangeQ);

  // Slight natural imperfection for AI so opponents aren't robotic
  if (p.role === 'opponent_front' || p.role === 'opponent_back') {
    q = clamp(q * rng.range(0.8, 1.04) - rng.range(0, 0.12), 0.18, 0.94);
  }

  const isCleanSpike = q >= (isLeft ? 0.68 : 0.64) && p.y >= 0.78 && ball.y >= 2.45;

  // Choose target landing X across the net
  let targetX: number;
  if (isLeft) {
    const oppA = state.players[2];
    const oppB = state.players[3];
    if (isCleanSpike) {
      // Pick the open seam between front and back defenders, or deep corner
      // (sharp 3m-line spike dives cleanly in front of back defender!)
      const sharpSeam = rng.range(1.85, 2.65);
      const midSeam = rng.range(2.35, 3.0);
      const deepCorner = rng.range(4.3, 4.75);
      const candidates = [sharpSeam, midSeam, deepCorner];
      let bestX = sharpSeam;
      let bestScore = -1;
      for (const cx of candidates) {
        const minDist = Math.min(Math.abs(oppA.x - cx), Math.abs(oppB.x - cx));
        // Sharp angle in front of back defender avoids passing through oppB's knees!
        const seamBonus = cx < oppB.x - 0.85 ? 0.55 : 0;
        const approachBias = p.vx > 0.6 && cx < 2.8 ? 0.35 : 0;
        const score = minDist + seamBonus + approachBias + rng.range(0, 0.25);
        if (score > bestScore) {
          bestScore = score;
          bestX = cx;
        }
      }
      targetX = bestX;
    } else {
      targetX = rng.range(2.1, 4.15);
    }
  } else {
    // Opponent aims into the open seam away from left defenders when spiking cleanly
    const visitor = state.players[0];
    const mate = state.players[1];
    if (isCleanSpike) {
      const oppCands = [
        rng.range(-2.45, -1.65),
        rng.range(-3.1, -2.35),
        rng.range(-4.7, -4.15),
      ];
      let bestX = oppCands[0];
      let bestScore = -1;
      for (const cx of oppCands) {
        const minDist = Math.min(Math.abs(visitor.x - cx), Math.abs(mate.x - cx));
        const seamBonus = cx > visitor.x + 0.85 ? 0.45 : 0;
        const score = minDist + seamBonus + rng.range(0, 0.3);
        if (score > bestScore) {
          bestScore = score;
          bestX = cx;
        }
      }
      targetX = bestX;
    } else {
      const roll = rng.next();
      if (roll < 0.36) {
        targetX = rng.range(-4.5, -3.65);
      } else if (roll < 0.72) {
        targetX = rng.range(-3.35, -2.15);
      } else {
        targetX = rng.range(-2.05, -1.25);
      }
    }
    // Honest occasional opponent attack error under pressure
    if (q < 0.48 && rng.next() < 0.14) {
      targetX = rng.range(-5.25, -4.96);
    }
  }

  if (isCleanSpike) {
    const speed = isLeft ? 12.4 + q * 2.4 : 12.0 + q * 2.2;
    const omega = (isLeft ? 1 : -1) * (20 + q * 8);
    const { vx, vy } = solveSpikeVelocity(ball.x, ball.y, targetX, speed, omega);
    ball.vx = vx;
    ball.vy = vy;
    ball.omega = omega;

    // Kinetic juice for clean spike!
    state.hitStopTimer = 0.042;
    state.shakeTimer = 0.12;
    state.bursts.push({
      x: ball.x,
      y: ball.y,
      angle: Math.atan2(vy, vx),
      age: 0,
      maxAge: 0.2,
      strength: q,
    });

    registerTouch(state, p, 'spike', true, Math.atan2(vy, vx), 0.34);
  } else if (q >= 0.34 && ball.y >= 1.95) {
    // Medium / late spike: visibly slower and higher than a clean spike
    const speed = 7.4 + q * 2.6;
    const omega = (isLeft ? 1 : -1) * 9;
    const { vx, vy } = solveSpikeVelocity(ball.x, ball.y, targetX, speed, omega);
    ball.vx = vx;
    ball.vy = Math.max(vy, 0.8);
    ball.omega = omega;
    registerTouch(state, p, 'spike', false, Math.atan2(ball.vy, ball.vx), 0.24);
  } else {
    // Very late / off-balance hit -> soft high roll-shot / tip
    const peakY = rng.range(3.55, 4.15);
    const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.2, peakY);
    ball.vx = vx;
    ball.vy = vy;
    ball.omega = (isLeft ? 1 : -1) * 4;
    registerTouch(state, p, 'free', false, Math.atan2(vy, vx), 0.19);
  }
}

function updateServe(state: SimState, dt: number, rng: Rng): void {
  const server = state.players.find((pl) => pl.id === state.serverId)!;
  const isLeft = server.side === 'left';
  const dir = isLeft ? 1 : -1;
  const ball = state.ball;

  state.phaseTimer -= dt;

  if (state.phase === 'serve_prep') {
    // Ball held smoothly in server's front hand
    ball.x = server.x + dir * 0.32;
    ball.y = server.y + 1.26;
    ball.vx = 0;
    ball.vy = 0;

    if (state.phaseTimer <= 0 && Math.abs(server.x - server.aiTargetX) < 0.28) {
      state.phase = 'serve_toss';
      state.phaseTimer = 0.42;
      ball.vx = dir * 0.35;
      ball.vy = 4.2;
      ball.omega = dir * 3.5;
      setAction(server, 'set', 0.22);
    }
    return;
  }

  if (state.phase === 'serve_toss') {
    ball.vy -= WORLD.BALL_GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.angle += ball.omega * dt;

    if (state.phaseTimer <= 0) {
      // Strike the float serve cleanly into varied zones of the receiving court!
      let targetX: number;
      if (isLeft) {
        targetX = rng.range(2.2, 4.35);
      } else {
        // Opponent serves across varied left-court zones (deep, mid, short-mid)
        // Guarantees an idle visitor at a fixed X cannot consistently catch serves!
        const r = rng.next();
        if (r < 0.4) {
          targetX = rng.range(-4.4, -3.55);
        } else if (r < 0.78) {
          targetX = rng.range(-2.6, -1.65);
        } else {
          targetX = rng.range(-3.45, -2.65);
        }
      }
      const peakY = rng.range(3.85, 4.45);
      const { vx, vy } = solveArcVelocity(ball.x, ball.y, targetX, 1.05, peakY);
      ball.vx = vx;
      ball.vy = vy;
      ball.omega = dir * rng.range(4, 8);

      setAction(server, 'spike', 0.28);
      state.phase = 'play';
      state.activeSide = server.side;
      state.sideTouches = 1;
      state.lastTouchPlayerId = server.id;
      state.lastTouchSide = server.side;
      state.lastTouchKind = 'serve';
      state.lastTouchSideTouches = 1;
      state.lastTouchWasCleanSpike = false;
      state.rallyTouches = 1;
      state.ballEventId++;
      ball.squash = 0.24;
      ball.squashVel = -1.6;
      ball.squashAngle = Math.atan2(vy, vx);
    }
  }
}

function updateBallPhysics(state: SimState, dt: number, rng: Rng): void {
  const ball = state.ball;
  const prevX = ball.x;
  const prevY = ball.y;

  // Mild topspin Magnus acceleration
  const magnusAy = clamp(-0.022 * ball.omega * ball.vx, -2.8, 1.4);

  ball.vx -= ball.vx * WORLD.BALL_DRAG * dt;
  ball.vy += (-WORLD.BALL_GRAVITY + magnusAy - ball.vy * WORLD.BALL_DRAG) * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.angle += ball.omega * dt;

  // Damped spring recovery for ball squash & stretch
  const squashAccel = -260 * ball.squash - 22 * ball.squashVel;
  ball.squashVel += squashAccel * dt;
  ball.squash += ball.squashVel * dt;
  if (Math.abs(ball.squash) < 0.002 && Math.abs(ball.squashVel) < 0.02) {
    ball.squash = 0;
    ball.squashVel = 0;
  }

  // Record clean spike air trail
  if (ball.isCleanSpike && state.phase === 'play') {
    ball.trail.push({ x: ball.x, y: ball.y, age: 0, maxAge: 0.24 });
    if (ball.trail.length > 26) ball.trail.shift();
  }
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].age += dt;
    if (ball.trail[i].age >= ball.trail[i].maxAge) {
      ball.trail.splice(i, 1);
    }
  }

  // Side transition resets side touch count when ball crosses net cleanly above tape
  if (state.phase === 'play') {
    if (prevX < 0 && ball.x >= 0 && ball.y >= WORLD.NET_TOP_Y - 0.05) {
      if (state.activeSide === 'left') {
        state.activeSide = 'right';
        state.sideTouches = 0;
      }
      // Subtle breeze ripple on top tape when a clean spike zips right over
      if (ball.isCleanSpike && ball.y < WORLD.NET_TOP_Y + 0.55) {
        exciteNet(state, WORLD.NET_TOP_Y, Math.sign(ball.vx) * 1.1);
      }
    } else if (prevX > 0 && ball.x <= 0 && ball.y >= WORLD.NET_TOP_Y - 0.05) {
      if (state.activeSide === 'right') {
        state.activeSide = 'left';
        state.sideTouches = 0;
      }
      if (ball.isCleanSpike && ball.y < WORLD.NET_TOP_Y + 0.55) {
        exciteNet(state, WORLD.NET_TOP_Y, Math.sign(ball.vx) * 1.1);
      }
    }
  }

  // Net collision: top tape circle + vertical mesh band
  const netContactX = WORLD.BALL_RADIUS + WORLD.NET_HALF_THICK;
  if (Math.abs(ball.x) < netContactX && ball.y <= WORLD.NET_TOP_Y + WORLD.BALL_RADIUS && ball.y >= WORLD.NET_BOTTOM_Y - WORLD.BALL_RADIUS) {
    if (ball.y > WORLD.NET_TOP_Y - 0.05) {
      // Top tape collision (circle vs circle)
      const dx = ball.x - WORLD.NET_X;
      const dy = ball.y - WORLD.NET_TOP_Y;
      const dist = Math.hypot(dx, dy);
      if (dist < netContactX && dist > 1e-5) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = WORLD.NET_X + nx * netContactX;
        ball.y = WORLD.NET_TOP_Y + ny * netContactX;
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          const impulse = -(1 + 0.55) * vn;
          ball.vx += impulse * nx;
          ball.vy += impulse * ny;
          ball.omega *= 0.6;
          ball.squash = 0.22;
          ball.squashAngle = Math.atan2(ny, nx);
          ball.isCleanSpike = false;
          exciteNet(state, WORLD.NET_TOP_Y, clamp(-vn * 0.55 * Math.sign(prevX < 0 ? 1 : -1), -3.5, 3.5));
          state.ballEventId++;
        }
      }
    } else if (ball.y >= WORLD.NET_BOTTOM_Y) {
      // Vertical mesh band
      const pushSide = prevX <= 0 ? -1 : 1;
      ball.x = pushSide * netContactX;
      const impactVx = ball.vx;
      ball.vx = -Math.abs(impactVx) * 0.32 * -pushSide;
      if (Math.sign(ball.vx) !== pushSide) {
        ball.vx = pushSide * Math.max(0.55, Math.abs(impactVx) * 0.32);
      }
      ball.vy *= 0.7;
      ball.omega *= 0.4;
      ball.squash = 0.2;
      ball.squashAngle = 0;
      ball.isCleanSpike = false;
      exciteNet(state, ball.y, clamp(impactVx * 0.55, -4.0, 4.0));
      state.ballEventId++;
    }
  }

  // Soft ceiling clamp (prevents ball disappearing completely offscreen)
  if (ball.y > WORLD.CEILING_Y - WORLD.BALL_RADIUS) {
    ball.y = WORLD.CEILING_Y - WORLD.BALL_RADIUS;
    if (ball.vy > 0) ball.vy = -ball.vy * 0.35;
  }

  // Floor bounce & point resolution
  if (ball.y <= WORLD.BALL_RADIUS) {
    ball.y = WORLD.BALL_RADIUS;
    if (state.phase === 'play') {
      spawnDust(state, ball.x, Math.sign(ball.vx || 1), 4, rng);
      ball.squash = 0.28;
      ball.squashAngle = Math.PI * 0.5;
      ball.vy = Math.abs(ball.vy) * 0.48;
      ball.vx *= 0.72;
      ball.omega *= 0.7;

      // Honest volleyball in/out scoring
      if (ball.x < -WORLD.COURT_HALF_W) {
        const winner: Side = state.lastTouchSide === 'right' ? 'left' : 'right';
        endRally(state, winner, 'out_left');
      } else if (ball.x > WORLD.COURT_HALF_W) {
        const winner: Side = state.lastTouchSide === 'left' ? 'right' : 'left';
        endRally(state, winner, 'out_right');
      } else if (ball.x < 0) {
        endRally(state, 'right', 'floor_left');
      } else {
        endRally(state, 'left', 'floor_right');
      }
    } else if (state.phase === 'point_end') {
      if (Math.abs(ball.vy) > 0.65) {
        ball.vy = Math.abs(ball.vy) * 0.46;
        ball.vx *= 0.76;
        ball.squash = clamp(ball.vy * 0.05, 0.05, 0.2);
        ball.squashAngle = Math.PI * 0.5;
      } else {
        ball.vy = 0;
        ball.vx *= 0.92;
        ball.omega = -ball.vx / WORLD.BALL_RADIUS;
      }
    }
  }

  // Keep dead ball inside visible stage bounds during point_end
  if (state.phase === 'point_end') {
    if (ball.x < WORLD.MIN_X + 0.3) {
      ball.x = WORLD.MIN_X + 0.3;
      ball.vx = Math.abs(ball.vx) * 0.4;
    } else if (ball.x > WORLD.MAX_X - 0.3) {
      ball.x = WORLD.MAX_X - 0.3;
      ball.vx = -Math.abs(ball.vx) * 0.4;
    }
  }
}

function updateNetSpring(state: SimState, dt: number): void {
  const n = state.netNodes.length;
  const k = 195;
  const coupling = 260;
  const damping = 9.5;

  // Endpoint 0 (bottom) pinned loosely; top node (n-1) stiffer (top cable)
  for (let i = 1; i < n; i++) {
    const x = state.netNodes[i];
    const left = state.netNodes[i - 1];
    const right = i + 1 < n ? state.netNodes[i + 1] : 0;
    const stiff = i === n - 1 ? k * 1.65 : k;
    const force = -stiff * x + coupling * (left + right - 2 * x) - damping * state.netNodeVels[i];
    state.netNodeVels[i] += force * dt;
  }
  for (let i = 1; i < n; i++) {
    state.netNodes[i] += state.netNodeVels[i] * dt;
    state.netNodes[i] = clamp(state.netNodes[i], -0.22, 0.22);
  }
}

function updateActionTimers(state: SimState, dt: number): void {
  for (const p of state.players) {
    if (p.touchCooldown > 0) p.touchCooldown = Math.max(0, p.touchCooldown - dt);
    if (p.landTimer > 0) p.landTimer = Math.max(0, p.landTimer - dt);

    if (p.actionTimer > 0) {
      p.actionTimer = Math.max(0, p.actionTimer - dt);
    }

    if (p.actionTimer <= 0) {
      if (!p.grounded) {
        p.action = 'jump';
      } else if (p.landTimer > 0) {
        p.action = 'land';
      } else if (Math.abs(p.vx) > 0.55) {
        p.action = 'stride';
      } else {
        p.action = 'ready';
      }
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
    state.shakeX = 0;
    state.shakeY = 0;
  }

  for (let i = state.bursts.length - 1; i >= 0; i--) {
    state.bursts[i].age += dt;
    if (state.bursts[i].age >= state.bursts[i].maxAge) {
      state.bursts.splice(i, 1);
    }
  }

  for (let i = state.dust.length - 1; i >= 0; i--) {
    const d = state.dust[i];
    d.age += dt;
    d.x += d.vx * dt;
    d.y = Math.max(0.02, d.y + d.vy * dt);
    d.vy -= 4.5 * dt;
    if (d.age >= d.maxAge) {
      state.dust.splice(i, 1);
    }
  }
}

export function stepSim(
  state: SimState,
  input: InputState,
  dt: number,
  rng: Rng,
  reducedMotion = false,
): void {
  // Brief hit-stop freeze on clean spike (skipped in reduced motion)
  if (state.hitStopTimer > 0) {
    if (reducedMotion) {
      state.hitStopTimer = 0;
    } else {
      state.hitStopTimer = Math.max(0, state.hitStopTimer - dt);
      updateEffects(state, dt * 0.35, rng);
      return;
    }
  }

  state.time += dt;
  if (state.phase === 'play') {
    state.rallyDuration += dt;
  }

  // Update players
  updateVisitor(state, state.players[0], input, dt, rng);
  updateAiPlayer(state, state.players[1], 1, dt, rng);
  updateAiPlayer(state, state.players[2], 2, dt, rng);
  updateAiPlayer(state, state.players[3], 3, dt, rng);

  // Phase-specific ball & rally flow
  if (state.phase === 'serve_prep' || state.phase === 'serve_toss') {
    updateServe(state, dt, rng);
  } else if (state.phase === 'play') {
    updateBallPhysics(state, dt, rng);
    handlePlayerContacts(state, rng);

    // Safety guard: impossible stuck state prevention (e.g. rally > 45s or ball somehow frozen)
    if (state.rallyDuration > 45) {
      endRally(state, state.ball.x < 0 ? 'right' : 'left', state.ball.x < 0 ? 'floor_left' : 'floor_right');
    }
  } else if (state.phase === 'point_end') {
    updateBallPhysics(state, dt, rng);
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      resetPositionsForServe(state, state.lastWinner ?? 'right');
    }
  }

  updateActionTimers(state, dt);
  updateNetSpring(state, dt);
  updateEffects(state, dt, rng);
}
