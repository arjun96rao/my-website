import {
  AIR_DRAG,
  AWAY,
  BALL_GRAVITY,
  BALL_R,
  COURT_L,
  COURT_R,
  DT,
  GRAVITY,
  HIT_RADIUS,
  HOME,
  JUMP_V,
  MATE,
  MAX_TOUCHES,
  MOVE_SPEED,
  NET_H,
  NET_W,
  NET_X,
  OPP_BACK,
  OPP_FRONT,
  PLAYER_H,
  RALLY_TIMEOUT,
  REACH_DIVE,
  REACH_JUMP,
  REACH_STAND,
  RESET_TIME,
  VISITOR,
  WORLD_W,
} from './constants';
import { clamp, damp, hypot, lerp, mulberry32, randRange, sign } from './math';

export type Side = 0 | 1;
export type PlayerId = 0 | 1 | 2 | 3;
export type PoseName = 'ready' | 'stride' | 'dig' | 'dive' | 'set' | 'jump' | 'spike' | 'land';
export type Phase = 'serve' | 'rally' | 'point' | 'reset';
export type HitKind = 'bump' | 'set' | 'spike' | 'serve' | 'block' | 'tip';

export type InputState = {
  axis: number;
  pointerX: number | null;
  jump: boolean;
  jumpPressed: boolean;
};

export type Player = {
  id: PlayerId;
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  onGround: boolean;
  pose: PoseName;
  posePrev: PoseName;
  poseBlend: number;
  stride: number;
  diveT: number;
  recoverT: number;
  jumpT: number;
  landT: number;
  glance: number;
  arms: number;
  lastHitAt: number;
  intentX: number;
  signal: number;
};

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  rot: number;
  squash: number;
  held: boolean;
};

export type HitEvent = {
  player: PlayerId;
  kind: HitKind;
  quality: number;
  cleanSpike: boolean;
};

export type Match = {
  rng: () => number;
  time: number;
  phase: Phase;
  phaseT: number;
  ball: Ball;
  players: Player[];
  lastTouch: PlayerId | -1;
  lastSide: Side | -1;
  touches: number;
  homeTouches: number;
  awayTouches: number;
  serving: Side;
  serveTargetX: number;
  pointWinner: Side | -1;
  rallyTime: number;
  rallies: number;
  homePoints: number;
  awayPoints: number;
  lastHit: HitEvent | null;
  lastSpikeQuality: number;
  hitStop: number;
  shake: number;
  trail: { x: number; y: number }[];
  trailOn: boolean;
  netRipple: number;
  netRippleX: number;
  floorFlash: number;
  reducedMotion: boolean;
  visitorEngaged: boolean;
  homeTouchPeak: number;
  netCool: number;
  events: string[];
};

export type Snapshot = {
  time: number;
  phase: Phase;
  ball: Ball;
  players: Player[];
  lastTouch: PlayerId | -1;
  touches: number;
  serving: Side;
  pointWinner: Side | -1;
  rallies: number;
  homePoints: number;
  awayPoints: number;
  lastHit: HitEvent | null;
  hitStop: number;
  shake: number;
  trail: { x: number; y: number }[];
  trailOn: boolean;
  netRipple: number;
  netRippleX: number;
  floorFlash: number;
};

const IDLE: InputState = { axis: 0, pointerX: null, jump: false, jumpPressed: false };

function makePlayer(id: PlayerId, x: number): Player {
  const side: Side = id < 2 ? HOME : AWAY;
  return {
    id,
    side,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing: side === HOME ? 1 : -1,
    onGround: true,
    pose: 'ready',
    posePrev: 'ready',
    poseBlend: 1,
    stride: 0,
    diveT: 0,
    recoverT: 0,
    jumpT: 0,
    landT: 0,
    glance: 0,
    arms: 0,
    lastHitAt: -10,
    intentX: x,
    signal: 0,
  };
}

function spawnPlayers(): Player[] {
  return [
    makePlayer(VISITOR, 168),
    makePlayer(MATE, 268),
    makePlayer(OPP_FRONT, 372),
    makePlayer(OPP_BACK, 478),
  ];
}

export function createMatch(seed = 1, reducedMotion = false): Match {
  const match: Match = {
    rng: mulberry32(seed),
    time: 0,
    phase: 'reset',
    phaseT: 0.35,
    ball: { x: 500, y: 70, vx: 0, vy: 0, spin: 0, rot: 0, squash: 0, held: true },
    players: spawnPlayers(),
    lastTouch: -1,
    lastSide: -1,
    touches: 0,
    homeTouches: 0,
    awayTouches: 0,
    serving: AWAY,
    serveTargetX: 170,
    pointWinner: -1,
    rallyTime: 0,
    rallies: 0,
    homePoints: 0,
    awayPoints: 0,
    lastHit: null,
    lastSpikeQuality: 0,
    hitStop: 0,
    shake: 0,
    trail: [],
    trailOn: false,
    netRipple: 0,
    netRippleX: NET_H,
    floorFlash: 0,
    reducedMotion,
    visitorEngaged: false,
    homeTouchPeak: 0,
    netCool: 0,
    events: [],
  };
  holdServe(match);
  return match;
}

export function snapshot(match: Match): Snapshot {
  return {
    time: match.time,
    phase: match.phase,
    ball: { ...match.ball },
    players: match.players.map((p) => ({ ...p })),
    lastTouch: match.lastTouch,
    touches: match.touches,
    serving: match.serving,
    pointWinner: match.pointWinner,
    rallies: match.rallies,
    homePoints: match.homePoints,
    awayPoints: match.awayPoints,
    lastHit: match.lastHit ? { ...match.lastHit } : null,
    hitStop: match.hitStop,
    shake: match.shake,
    trail: match.trail.map((p) => ({ ...p })),
    trailOn: match.trailOn,
    netRipple: match.netRipple,
    netRippleX: match.netRippleX,
    floorFlash: match.floorFlash,
  };
}

export function lerpSnapshot(a: Snapshot, b: Snapshot, t: number): Snapshot {
  const mixP = (p: Player, q: Player): Player => ({
    ...q,
    x: lerp(p.x, q.x, t),
    y: lerp(p.y, q.y, t),
    vx: lerp(p.vx, q.vx, t),
    vy: lerp(p.vy, q.vy, t),
    stride: lerp(p.stride, q.stride, t),
    glance: lerp(p.glance, q.glance, t),
    arms: lerp(p.arms, q.arms, t),
    poseBlend: lerp(p.poseBlend, q.poseBlend, t),
    diveT: lerp(p.diveT, q.diveT, t),
    jumpT: lerp(p.jumpT, q.jumpT, t),
    landT: lerp(p.landT, q.landT, t),
    signal: lerp(p.signal, q.signal, t),
  });
  return {
    ...b,
    ball: {
      ...b.ball,
      x: lerp(a.ball.x, b.ball.x, t),
      y: lerp(a.ball.y, b.ball.y, t),
      rot: lerp(a.ball.rot, b.ball.rot, t),
      squash: lerp(a.ball.squash, b.ball.squash, t),
    },
    players: b.players.map((p, i) => mixP(a.players[i], p)),
    shake: lerp(a.shake, b.shake, t),
    netRipple: lerp(a.netRipple, b.netRipple, t),
    floorFlash: lerp(a.floorFlash, b.floorFlash, t),
  };
}

function holdServe(match: Match): void {
  const server = match.serving === HOME ? match.players[VISITOR] : match.players[OPP_BACK];
  match.ball.held = true;
  match.ball.x = server.x + (match.serving === HOME ? 16 : -16);
  match.ball.y = 62;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.spin = 0;
  match.lastTouch = -1;
  match.lastSide = -1;
  match.touches = 0;
  match.homeTouches = 0;
  match.awayTouches = 0;
  match.trailOn = false;
  match.trail = [];
}

function pickServeTarget(match: Match): number {
  const toVisitor = match.rng() < 0.58;
  if (match.serving === AWAY) {
    return toVisitor ? randRange(match.rng, 108, 148) : randRange(match.rng, 252, 294);
  }
  return toVisitor ? randRange(match.rng, 430, 500) : randRange(match.rng, 500, 560);
}

function launchServe(match: Match): void {
  const fromHome = match.serving === HOME;
  const server = fromHome ? match.players[VISITOR] : match.players[OPP_BACK];
  match.serveTargetX = pickServeTarget(match);
  const targetX = match.serveTargetX;
  const targetY = 36;
  const flight = randRange(match.rng, 0.92, 1.12);
  const dx = targetX - server.x;
  match.ball.held = false;
  match.ball.x = server.x + (fromHome ? 18 : -18);
  match.ball.y = 78;
  match.ball.vx = dx / flight;
  match.ball.vy = (targetY - match.ball.y) / flight + 0.5 * BALL_GRAVITY * flight;
  match.ball.spin = (fromHome ? 1 : -1) * randRange(match.rng, 6, 10);
  match.lastTouch = server.id;
  match.lastSide = match.serving;
  match.touches = 1;
  if (fromHome) match.homeTouches = 1;
  else match.awayTouches = 1;
  server.pose = 'spike';
  server.posePrev = 'ready';
  server.poseBlend = 0;
  match.phase = 'rally';
  match.phaseT = 0;
  match.rallyTime = 0;
  match.homeTouchPeak = match.homeTouches;
  match.events.push('serve');
}

function reachOf(p: Player): number {
  if (p.diveT > 0) return REACH_DIVE;
  if (!p.onGround) return REACH_JUMP + p.y * 0.15;
  return REACH_STAND;
}

function canTouch(match: Match, p: Player): boolean {
  if (match.phase !== 'rally') return false;
  if (match.lastTouch === p.id) return false;
  if (p.recoverT > 0) return false;
  if (match.time - p.lastHitAt < 0.12) return false;
  const sideTouches = p.side === HOME ? match.homeTouches : match.awayTouches;
  if (match.lastSide === p.side && sideTouches >= MAX_TOUCHES) return false;
  return true;
}

function ballOnSide(ball: Ball, side: Side): boolean {
  return side === HOME ? ball.x < NET_X + 10 : ball.x > NET_X - 10;
}

function contactQuality(p: Player, ball: Ball): number {
  const dx = Math.abs(ball.x - p.x);
  const reachX = p.diveT > 0 ? 38 : p.id === VISITOR ? 20 : 24;
  if (dx > reachX + BALL_R) return 0;
  const top = p.y + reachOf(p);
  const bot = p.y + (p.diveT > 0 ? 8 : 26);
  if (ball.y > top + BALL_R || ball.y < bot - BALL_R) return 0;
  const xq = 1 - dx / (reachX + BALL_R);
  const ideal = p.onGround ? 52 : p.y + 78;
  const yq = 1 - clamp(Math.abs(ball.y - ideal) / 70, 0, 1);
  return clamp(0.35 + 0.45 * xq + 0.2 * yq, 0, 1);
}

function ballisticTo(ball: Ball, tx: number, ty: number, flight: number): { vx: number; vy: number } {
  const vx = (tx - ball.x) / flight;
  const vy = (ty - ball.y) / flight + 0.5 * BALL_GRAVITY * flight;
  return { vx, vy };
}

function applyHit(match: Match, p: Player, kind: HitKind, quality: number): void {
  const ball = match.ball;
  const mate = match.players[p.side === HOME ? (p.id === VISITOR ? MATE : VISITOR) : p.id === OPP_FRONT ? OPP_BACK : OPP_FRONT];
  const toward = p.side === HOME ? 1 : -1;
  let targetX = p.x;
  let targetY = 48;
  let flight = 0.7;
  let cleanSpike = false;

  if (kind === 'bump') {
    const setterX = p.side === HOME ? (p.id === VISITOR ? 268 : 214) : mate.x;
    targetX = setterX;
    targetY = 86;
    flight = lerp(0.82, 0.66, quality);
    const err = (1 - quality) * randRange(match.rng, -28, 28);
    targetX += err;
    if (p.id === MATE) targetX += randRange(match.rng, -8, 8);
  } else if (kind === 'set') {
    const attacker = mate;
    const approach = p.side === HOME ? (attacker.id === VISITOR ? 236 : 292) : attacker.x + toward * 10;
    targetX = approach;
    targetY = p.side === HOME ? 118 : 124;
    flight = lerp(0.92, 0.74, quality);
    targetX += (1 - quality) * randRange(match.rng, -16, 16);
  } else if (kind === 'spike') {
    const jumpPeak =
      p.id === VISITOR ? p.jumpT > 0.12 && p.jumpT < 0.34 : p.jumpT > 0.08 && p.jumpT < 0.42;
    const heightOk = ball.y > p.y + 62;
    const timing = jumpPeak && heightOk ? quality : quality * (p.id === VISITOR ? 0.45 : 0.7);
    cleanSpike = timing > 0.72 && !p.onGround;
    const speed = lerp(p.side === HOME ? 300 : 340, p.side === HOME ? 610 : 520, timing);
    const steep = lerp(p.side === HOME ? -50 : -90, p.side === HOME ? -340 : -280, timing);
    const aim = p.side === AWAY ? randRange(match.rng, 130, 250) : 0;
    ball.vx = toward * speed;
    if (p.side === AWAY) {
      const flight = Math.max(0.28, Math.abs(ball.x - aim) / speed);
      ball.vx = (aim - ball.x) / flight;
    }
    ball.vy = steep;
    ball.spin = toward * lerp(8, 18, timing);
    ball.squash = 1;
    p.lastHitAt = match.time;
    p.recoverT = 0.08;
    match.lastTouch = p.id;
    if (match.lastSide !== p.side) {
      match.touches = 1;
      if (p.side === HOME) {
        match.homeTouches = 1;
        match.awayTouches = 0;
      } else {
        match.awayTouches = 1;
        match.homeTouches = 0;
      }
    } else {
      match.touches += 1;
      if (p.side === HOME) match.homeTouches += 1;
      else match.awayTouches += 1;
    }
    match.lastSide = p.side;
    if (p.side === HOME) match.homeTouchPeak = Math.max(match.homeTouchPeak, match.homeTouches);
    match.lastHit = { player: p.id, kind, quality: timing, cleanSpike };
    match.lastSpikeQuality = timing;
    match.trailOn = cleanSpike && !match.reducedMotion;
    if (cleanSpike && !match.reducedMotion) {
      match.hitStop = 0.055;
      match.shake = 3.2;
    }
    setPose(p, 'spike');
    match.events.push(cleanSpike ? 'clean-spike' : 'spike');
    return;
  } else if (kind === 'block') {
    const towardOpp = p.side === HOME ? 1 : -1;
    const stuff = match.rng() < 0.62;
    if (stuff) {
      ball.vx = -towardOpp * randRange(match.rng, 80, 170);
      ball.vy = -randRange(match.rng, 200, 320);
    } else {
      ball.vx = towardOpp * randRange(match.rng, 90, 180);
      ball.vy = randRange(match.rng, 60, 160);
    }
    ball.spin = towardOpp * 8;
    ball.squash = 0.8;
    finishTouch(match, p, kind, quality, false);
    setPose(p, 'jump');
    return;
  } else if (kind === 'tip') {
    targetX = NET_X + toward * randRange(match.rng, 70, 140);
    targetY = 24;
    flight = 0.62;
  }

  const v = ballisticTo(ball, targetX, targetY, flight);
  ball.vx = v.vx;
  ball.vy = v.vy;
  ball.spin = toward * (kind === 'set' ? 4 : 7);
  ball.squash = kind === 'set' ? 0.45 : 0.75;
  finishTouch(match, p, kind, quality, false);
  setPose(p, kind === 'set' ? 'set' : p.diveT > 0 ? 'dive' : 'dig');
}

function finishTouch(match: Match, p: Player, kind: HitKind, quality: number, cleanSpike: boolean): void {
  p.lastHitAt = match.time;
  p.recoverT = 0.1;
  if (match.lastSide !== p.side) {
    match.touches = 1;
    if (p.side === HOME) {
      match.homeTouches = 1;
      match.awayTouches = 0;
    } else {
      match.awayTouches = 1;
      match.homeTouches = 0;
    }
  } else {
    match.touches += 1;
    if (p.side === HOME) match.homeTouches += 1;
    else match.awayTouches += 1;
  }
  match.lastTouch = p.id;
  match.lastSide = p.side;
  if (p.side === HOME) match.homeTouchPeak = Math.max(match.homeTouchPeak, match.homeTouches);
  match.lastHit = { player: p.id, kind, quality, cleanSpike };
  match.events.push(kind);
}

function setPose(p: Player, pose: PoseName): void {
  if (p.pose === pose) return;
  p.posePrev = p.pose;
  p.pose = pose;
  p.poseBlend = 0;
}

function chooseHit(match: Match, p: Player, visitorJump: boolean): HitKind | null {
  const ball = match.ball;
  const sideTouches = p.side === HOME ? match.homeTouches : match.awayTouches;
  const continuing = match.lastSide === p.side;
  const nextTouch = continuing ? sideTouches + 1 : 1;
  const nearNet = Math.abs(p.x - NET_X) < 78;
  const high = ball.y > p.y + 64;

  if (!p.onGround && high && nearNet && ball.vx * (p.side === HOME ? -1 : 1) > 40) {
    const q = match.lastSpikeQuality;
      const chance = q > 0.72 ? 0.22 : q > 0.45 ? 0.42 : 0.62;
    if (match.rng() < chance) return 'block';
    return null;
  }

  if (p.id === VISITOR) {
    if (!p.onGround && high && (visitorJump || p.jumpT > 0.08)) {
      if (nextTouch >= 2 || nearNet) return 'spike';
    }
    if (p.onGround && high && nextTouch === 3) return 'tip';
  } else if (!p.onGround && ball.y > p.y + 72 && nextTouch >= 2) {
    return 'spike';
  }

  if (nextTouch === 2) return ball.y < 40 ? 'bump' : 'set';
  if (nextTouch >= 3) return p.onGround ? 'tip' : 'spike';
  return 'bump';
}

function tryHits(match: Match, input: InputState): void {
  const ball = match.ball;
  let best: { p: Player; q: number } | null = null;
  for (const p of match.players) {
    if (!canTouch(match, p)) continue;
    if (p.id === VISITOR && !match.visitorEngaged) continue;
    if (!ballOnSide(ball, p.side) && Math.abs(ball.x - NET_X) > 18) continue;
    const q = contactQuality(p, ball);
    if (q <= 0) continue;
    if (
      p.side === AWAY &&
      match.lastHit?.kind === 'spike' &&
      match.lastHit.cleanSpike &&
      (Math.abs(ball.x - p.x) > 13 || ball.y < 42)
    ) {
      continue;
    }
    if (p.id === VISITOR) {
      const wantsSpike = input.jump || input.jumpPressed || !p.onGround;
      const high = ball.y > 78;
      if (high && !wantsSpike && match.lastSide === HOME && match.homeTouches >= 1) continue;
    }
    if (!best || q > best.q) best = { p, q };
  }
  if (!best) return;
  const kind = chooseHit(match, best.p, input.jump || input.jumpPressed);
  if (!kind) return;
  if (kind === 'block' && best.p.id === VISITOR && !match.visitorEngaged) return;
  applyHit(match, best.p, kind, best.q);
}

function predictLanding(ball: Ball, hitY: number): { x: number; t: number } {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  let t = 0;
  for (let i = 0; i < 240; i++) {
    vy -= BALL_GRAVITY * DT;
    vx *= 1 - AIR_DRAG * DT;
    x += vx * DT;
    y += vy * DT;
    t += DT;
    if (y <= hitY && vy < 0) return { x, t };
    if (t > 2.4) break;
  }
  return { x, t };
}

function moveToward(p: Player, tx: number, dt: number, speed = MOVE_SPEED): void {
  const dx = tx - p.x;
  const max = speed * dt;
  if (Math.abs(dx) <= max) {
    p.x = tx;
    p.vx = dx / Math.max(dt, 1e-4);
  } else {
    p.vx = sign(dx) * speed;
    p.x += p.vx * dt;
  }
}

function clampPlayer(p: Player): void {
  if (p.side === HOME) p.x = clamp(p.x, COURT_L + 10, NET_X - 16);
  else p.x = clamp(p.x, NET_X + 16, COURT_R - 10);
}

function jump(p: Player): void {
  if (!p.onGround || p.recoverT > 0 || p.diveT > 0) return;
  p.vy = JUMP_V;
  p.onGround = false;
  p.jumpT = 0;
  setPose(p, 'jump');
}

function updateVisitor(match: Match, input: InputState, dt: number): void {
  const p = match.players[VISITOR];
  if (p.diveT > 0) {
    p.diveT -= dt;
    p.x += p.facing * 70 * dt;
    clampPlayer(p);
    return;
  }
  if (p.recoverT > 0) p.recoverT -= dt;

  let tx = p.x;
  if (input.pointerX !== null) tx = input.pointerX;
  else if (input.axis !== 0) tx = p.x + input.axis * 80;
  if (input.pointerX !== null || input.axis !== 0) {
    moveToward(p, tx, dt, input.pointerX !== null ? MOVE_SPEED * 1.12 : MOVE_SPEED);
  } else {
    p.vx = damp(p.vx, 0, 10, dt);
    p.x += p.vx * dt;
  }
  clampPlayer(p);

  if (input.jumpPressed) jump(p);

  const ball = match.ball;
  const low = ball.y < 28 && ball.vy < 0 && Math.abs(ball.x - p.x) < 44 && Math.abs(ball.x - p.x) > 22;
  if (low && p.onGround && canTouch(match, p) && ballOnSide(ball, HOME) && (input.axis !== 0 || input.pointerX !== null)) {
    p.diveT = 0.38;
    p.facing = ball.x >= p.x ? 1 : -1;
    setPose(p, 'dive');
  }
}

function teammateBrain(match: Match, dt: number): void {
  const mate = match.players[MATE];
  const visitor = match.players[VISITOR];
  const ball = match.ball;
  if (mate.recoverT > 0) mate.recoverT -= dt;
  if (mate.diveT > 0) {
    mate.diveT -= dt;
    mate.x += mate.facing * 64 * dt;
    clampPlayer(mate);
    return;
  }

  const pred = predictLanding(ball, 46);
  const homeBall = ball.x < NET_X + 8 || ball.vx < 0;
  const visitorGap = Math.abs(visitor.x - pred.x);
  const mateGap = Math.abs(mate.x - pred.x);
  const visitorLeftSpace = visitor.x > 230;
  const coverX = visitorLeftSpace ? 150 : 272;
  mate.intentX = coverX;
  mate.signal = 0;
  mate.arms = damp(mate.arms, 0, 6, dt);

  let tx = coverX;
  const rally = match.phase === 'rally';
  const mateCan = canTouch(match, mate);

  if (rally && homeBall && mateCan) {
    const first = match.lastSide !== HOME;
    const second = match.lastSide === HOME && match.homeTouches === 1;
    const third = match.lastSide === HOME && match.homeTouches === 2;
    const visitorCloser = visitorGap + 8 < mateGap;
    const inMateZone = pred.x > 228;
    const visitorIdleish = Math.abs(visitor.vx) < 18 && visitorGap > 36;

    if (first && inMateZone && (!visitorCloser || visitorIdleish || !match.visitorEngaged)) {
      tx = pred.x;
      mate.signal = 0.4;
    } else if (first && !inMateZone) {
      tx = clamp(visitor.x + 78, 230, 292);
      mate.arms = damp(mate.arms, 1, 8, dt);
      mate.signal = 1;
    } else if (second && match.lastTouch === VISITOR) {
      tx = clamp(ball.x + 4, 236, 296);
      mate.arms = damp(mate.arms, 1, 10, dt);
      mate.signal = 1;
    } else if (second && match.lastTouch === MATE) {
      tx = clamp(NET_X - 52, 240, 292);
    } else if (third && match.lastTouch !== MATE) {
      tx = clamp(pred.x, 230, 300);
      if (ball.y > 90 && Math.abs(ball.x - mate.x) < 40) jump(mate);
    } else if (third && match.lastTouch === MATE) {
      tx = coverX;
    } else {
      tx = coverX;
    }
  } else if (match.phase === 'serve' || match.phase === 'reset') {
    tx = 268;
  }

  mate.intentX = tx;
  moveToward(mate, tx, dt, 230);
  clampPlayer(mate);

  if (rally && homeBall && mateCan && ball.y < 26 && ball.vy < 0) {
    const gap = Math.abs(ball.x - mate.x);
    if (gap > 20 && gap < 46) {
      mate.diveT = 0.36;
      mate.facing = ball.x >= mate.x ? 1 : -1;
      setPose(mate, 'dive');
    }
  }
}

function opponentBrain(match: Match, dt: number): void {
  const ball = match.ball;
  const pred = predictLanding(ball, 46);
  const awayBall = ball.x > NET_X - 8 || ball.vx > 0;
  const skill = 0.86;

  for (const id of [OPP_FRONT, OPP_BACK] as PlayerId[]) {
    const p = match.players[id];
    if (p.recoverT > 0) p.recoverT -= dt;
    if (p.diveT > 0) {
      p.diveT -= dt;
      p.x += p.facing * 60 * dt;
      clampPlayer(p);
      continue;
    }

    const homeSpot = id === OPP_FRONT ? 372 : 478;
    let tx = homeSpot;
    const can = canTouch(match, p);
    const err = (1 - skill) * 18 + (match.rng() - 0.5) * 10;

    if (match.phase === 'rally' && awayBall && can) {
      const first = match.lastSide !== AWAY;
      const second = match.lastSide === AWAY && match.awayTouches === 1;
      const third = match.lastSide === AWAY && match.awayTouches === 2;
      const frontTakes = pred.x < 430;
      const mine = id === OPP_FRONT ? frontTakes : !frontTakes;

      if (first && mine) tx = pred.x + err;
      else if (first && !mine) {
        tx = id === OPP_FRONT ? 368 : 455;
        p.arms = damp(p.arms, 1, 7, dt);
      } else if (second && match.lastTouch !== id) {
        tx = id === OPP_FRONT ? clamp(ball.x, 350, 410) : 430;
        p.arms = damp(p.arms, id === OPP_FRONT ? 1 : 0.2, 8, dt);
      } else if (third && match.lastTouch !== id) {
        tx = clamp(pred.x, 340, 500);
        if (ball.y > 118 && ball.vy < 40 && Math.abs(ball.x - p.x) < 32 && match.rng() < 0.88) jump(p);
      }

      if (ball.y > 96 && ball.x < NET_X + 56 && ball.vx > 60 && id === OPP_FRONT && match.lastSide === HOME) {
        tx = NET_X + 26;
        if (ball.y > 104 && p.onGround && match.rng() < 0.72) jump(p);
      }
    } else if (match.phase === 'serve' && match.serving === AWAY && id === OPP_BACK) {
      tx = 500;
    }

    const speed = 200 + skill * 30;
    moveToward(p, tx, dt, speed);
    clampPlayer(p);

    if (match.phase === 'rally' && awayBall && can && ball.y < 26 && ball.vy < 0) {
      const gap = Math.abs(ball.x - p.x);
      if (gap > 20 && gap < 44 && match.rng() < 0.7) {
        p.diveT = 0.34;
        p.facing = ball.x >= p.x ? 1 : -1;
        setPose(p, 'dive');
      }
    }
  }
}

function integratePlayer(p: Player, dt: number): void {
  if (!p.onGround) {
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    p.jumpT += dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.onGround = true;
      p.landT = 0.16;
      setPose(p, 'land');
    }
  } else {
    p.y = 0;
    if (p.landT > 0) p.landT -= dt;
  }

  if (p.poseBlend < 1) p.poseBlend = Math.min(1, p.poseBlend + dt / 0.12);

  const speed = Math.abs(p.vx);
  if (p.diveT > 0) setPose(p, 'dive');
  else if (!p.onGround && p.pose !== 'spike') setPose(p, p.pose === 'spike' ? 'spike' : 'jump');
  else if (p.landT > 0) setPose(p, 'land');
  else if (p.pose === 'dig' || p.pose === 'set' || p.pose === 'spike') {
    if (matchTimePoseHold(p)) {
      /* hold contact pose briefly via recoverT */
    } else if (speed > 28) setPose(p, 'stride');
    else setPose(p, 'ready');
  } else if (speed > 28) setPose(p, 'stride');
  else setPose(p, 'ready');

  if (p.pose === 'stride') p.stride += dt * (6 + speed * 0.02);
  p.facing = p.side === HOME ? (p.vx < -20 ? -1 : 1) : p.vx > 20 ? 1 : -1;
}

function matchTimePoseHold(p: Player): boolean {
  return p.recoverT > 0.02;
}

function integrateBall(match: Match, dt: number): void {
  const ball = match.ball;
  if (ball.held) {
    const server = match.serving === HOME ? match.players[VISITOR] : match.players[OPP_BACK];
    ball.x = server.x + (match.serving === HOME ? 16 : -16);
    ball.y = 62 + Math.sin(match.time * 3) * 1.5;
    return;
  }

  ball.vy -= BALL_GRAVITY * dt;
  ball.vx *= 1 - AIR_DRAG * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.rot += ball.spin * dt;
  ball.squash = damp(ball.squash, 0, 14, dt);

  match.netCool = Math.max(0, match.netCool - dt);
  const netL = NET_X - NET_W * 0.5;
  const netR = NET_X + NET_W * 0.5;
  if (match.netCool <= 0 && ball.y < NET_H + BALL_R && ball.x + BALL_R > netL && ball.x - BALL_R < netR) {
    if (ball.y >= NET_H - 4) {
      ball.y = NET_H + BALL_R + 0.4;
      if (Math.abs(ball.vx) < 55 && ball.vy < 80) {
        ball.vx = (ball.x <= NET_X ? -1 : 1) * 70;
        ball.vy = -40;
      } else {
        ball.vy = Math.abs(ball.vy) * 0.28 + 40;
        ball.vx *= 0.72;
      }
    } else if (ball.x < NET_X) {
      ball.x = netL - BALL_R - 0.4;
      ball.vx = -Math.abs(ball.vx) * 0.38 - 20;
      ball.vy *= 0.82;
    } else {
      ball.x = netR + BALL_R + 0.4;
      ball.vx = Math.abs(ball.vx) * 0.38 + 20;
      ball.vy *= 0.82;
    }
    ball.squash = 0.7;
    match.netCool = 0.08;
    match.netRipple = match.reducedMotion ? 0 : 1;
    match.netRippleX = clamp(ball.y, 8, NET_H);
    match.events.push('net');
  }

  if (Math.abs(ball.x - NET_X) < 18 && hypot(ball.vx, ball.vy) < 36 && ball.y > 16) {
    ball.vy = Math.min(ball.vy, -90);
    ball.vx += ball.x < NET_X ? -50 : 50;
  }

  if (ball.x < 8) {
    ball.x = 8;
    ball.vx = Math.abs(ball.vx) * 0.3;
  }
  if (ball.x > WORLD_W - 8) {
    ball.x = WORLD_W - 8;
    ball.vx = -Math.abs(ball.vx) * 0.3;
  }

  if (match.trailOn) {
    match.trail.push({ x: ball.x, y: ball.y });
    if (match.trail.length > 10) match.trail.shift();
  }

  match.netRipple = Math.max(0, match.netRipple - dt * 2.4);
}

function awardPoint(match: Match, winner: Side): void {
  match.phase = 'point';
  match.phaseT = 0;
  match.pointWinner = winner;
  match.rallies += 1;
  if (winner === HOME) match.homePoints += 1;
  else match.awayPoints += 1;
  match.serving = winner;
  match.floorFlash = 1;
  match.trailOn = false;
  match.events.push(winner === HOME ? 'home-point' : 'away-point');
}

function checkFloor(match: Match): void {
  const ball = match.ball;
  if (ball.held) return;
  if (ball.y - BALL_R > 0) return;
  ball.y = BALL_R;
  ball.vy = 0;
  ball.vx *= 0.2;
  const winner: Side = ball.x < NET_X ? AWAY : HOME;
  awardPoint(match, winner);
}

function updatePosesCosmetic(match: Match, dt: number): void {
  const ball = match.ball;
  for (const p of match.players) {
    const look = clamp((ball.x - p.x) / 80, -1, 1);
    p.glance = damp(p.glance, look, 8, dt);
    if (p.pose !== 'set') p.arms = damp(p.arms, p.signal > 0.8 ? 1 : 0, 5, dt);
    integratePlayer(p, dt);
  }
}

function resetPositions(match: Match): void {
  const spots = match.serving === HOME ? [168, 268, 372, 478] : [168, 268, 372, 500];
  match.players.forEach((p, i) => {
    p.x = damp(p.x, spots[i], 6, DT);
    p.vx = 0;
    p.y = 0;
    p.vy = 0;
    p.onGround = true;
    p.diveT = 0;
    p.recoverT = 0;
  });
  holdServe(match);
}

export function step(match: Match, input: InputState = IDLE, dt = DT): void {
  match.events = [];
  match.time += dt;
  match.shake = Math.max(0, match.shake - dt * 10);
  match.floorFlash = Math.max(0, match.floorFlash - dt * 1.8);

  if (match.hitStop > 0 && !match.reducedMotion) {
    match.hitStop -= dt;
    return;
  }

  if (match.phase === 'reset' || match.phase === 'point') {
    match.phaseT -= dt;
    resetPositions(match);
    updatePosesCosmetic(match, dt);
    if (match.phaseT <= 0) {
      match.phase = 'serve';
      match.phaseT = 0.42;
      holdServe(match);
    }
    return;
  }

  if (match.phase === 'serve') {
    match.phaseT -= dt;
    if (input.pointerX !== null || input.axis !== 0) match.visitorEngaged = true;
    updateVisitor(match, { ...input, jumpPressed: false, jump: false }, dt);
    teammateBrain(match, dt);
    opponentBrain(match, dt);
    updatePosesCosmetic(match, dt);
    holdServe(match);
    if (match.phaseT <= 0) launchServe(match);
    return;
  }

  match.rallyTime += dt;
  if (input.pointerX !== null || input.axis !== 0 || input.jump || input.jumpPressed) {
    match.visitorEngaged = true;
  }
  updateVisitor(match, input, dt);
  teammateBrain(match, dt);
  opponentBrain(match, dt);
  integrateBall(match, dt);
  tryHits(match, input);
  updatePosesCosmetic(match, dt);
  checkFloor(match);

  if (match.phase === 'rally' && match.rallyTime > RALLY_TIMEOUT) {
    const winner: Side = match.ball.x < NET_X ? AWAY : HOME;
    awardPoint(match, winner);
  }

  if (match.phase === 'point') {
    match.phase = 'reset';
    match.phaseT = RESET_TIME;
  }
}

export function idleInput(): InputState {
  return { axis: 0, pointerX: null, jump: false, jumpPressed: false };
}

export function rallyOver(match: Match): boolean {
  return match.phase === 'point' || match.phase === 'reset';
}
