import {
  AIR_DRAG,
  AWAY,
  BALL_EASE,
  BALL_GRAVITY,
  BALL_R,
  COURT_L,
  COURT_R,
  DT,
  GRAVITY,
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
  POINT_BOUNCE,
  POSE_HOLD,
  POSE_IN,
  POSE_OUT,
  PREP_WINDOW,
  REACH_DIVE,
  REACH_JUMP,
  REACH_STAND,
  SERVE_HOLD,
  TEAMMATE_GAP,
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
  faceT: number;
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
  spikeT: number;
  contactW: number;
  holdT: number;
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
  kick: number;
  trail: { x: number; y: number }[];
  trailOn: boolean;
  netRipple: number;
  netRippleX: number;
  floorFlash: number;
  reducedMotion: boolean;
  homeTouchPeak: number;
  netCool: number;
  easeFromX: number;
  easeFromY: number;
  stillT: number;
};

export type Snapshot = {
  time: number;
  phase: Phase;
  ball: Ball;
  players: Player[];
  lastTouch: PlayerId | -1;
  serving: Side;
  pointWinner: Side | -1;
  rallies: number;
  homePoints: number;
  awayPoints: number;
  lastHit: HitEvent | null;
  hitStop: number;
  kick: number;
  trail: { x: number; y: number }[];
  trailOn: boolean;
  netRipple: number;
  netRippleX: number;
  floorFlash: number;
};

const IDLE: InputState = { axis: 0, pointerX: null, jump: false, jumpPressed: false };
const TRAIL_MAX = 10;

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
    faceT: 0,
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
    spikeT: 0,
    contactW: 0,
    holdT: 0,
  };
}

function spawnPlayers(): Player[] {
  return [
    makePlayer(VISITOR, 230),
    makePlayer(MATE, 300),
    makePlayer(OPP_FRONT, 372),
    makePlayer(OPP_BACK, 478),
  ];
}

function copyPlayer(dst: Player, src: Player): void {
  dst.id = src.id;
  dst.side = src.side;
  dst.x = src.x;
  dst.y = src.y;
  dst.vx = src.vx;
  dst.vy = src.vy;
  dst.facing = src.facing;
  dst.faceT = src.faceT;
  dst.onGround = src.onGround;
  dst.pose = src.pose;
  dst.posePrev = src.posePrev;
  dst.poseBlend = src.poseBlend;
  dst.stride = src.stride;
  dst.diveT = src.diveT;
  dst.recoverT = src.recoverT;
  dst.jumpT = src.jumpT;
  dst.landT = src.landT;
  dst.glance = src.glance;
  dst.arms = src.arms;
  dst.lastHitAt = src.lastHitAt;
  dst.intentX = src.intentX;
  dst.signal = src.signal;
  dst.spikeT = src.spikeT;
  dst.contactW = src.contactW;
  dst.holdT = src.holdT;
}

function copyBall(dst: Ball, src: Ball): void {
  dst.x = src.x;
  dst.y = src.y;
  dst.vx = src.vx;
  dst.vy = src.vy;
  dst.spin = src.spin;
  dst.rot = src.rot;
  dst.squash = src.squash;
  dst.held = src.held;
}

export function createSnapshot(): Snapshot {
  return {
    time: 0,
    phase: 'reset',
    ball: { x: 0, y: 0, vx: 0, vy: 0, spin: 0, rot: 0, squash: 0, held: true },
    players: spawnPlayers(),
    lastTouch: -1,
    serving: AWAY,
    pointWinner: -1,
    rallies: 0,
    homePoints: 0,
    awayPoints: 0,
    lastHit: null,
    hitStop: 0,
    kick: 0,
    trail: Array.from({ length: TRAIL_MAX }, () => ({ x: 0, y: 0 })),
    trailOn: false,
    netRipple: 0,
    netRippleX: NET_H,
    floorFlash: 0,
  };
}

export function writeSnapshot(match: Match, out: Snapshot): Snapshot {
  out.time = match.time;
  out.phase = match.phase;
  copyBall(out.ball, match.ball);
  for (let i = 0; i < 4; i++) copyPlayer(out.players[i], match.players[i]);
  out.lastTouch = match.lastTouch;
  out.serving = match.serving;
  out.pointWinner = match.pointWinner;
  out.rallies = match.rallies;
  out.homePoints = match.homePoints;
  out.awayPoints = match.awayPoints;
  if (match.lastHit) {
    if (!out.lastHit) out.lastHit = { player: 0, kind: 'bump', quality: 0, cleanSpike: false };
    out.lastHit.player = match.lastHit.player;
    out.lastHit.kind = match.lastHit.kind;
    out.lastHit.quality = match.lastHit.quality;
    out.lastHit.cleanSpike = match.lastHit.cleanSpike;
  } else {
    out.lastHit = null;
  }
  out.hitStop = match.hitStop;
  out.kick = match.kick;
  const n = match.trail.length;
  out.trail.length = n;
  for (let i = 0; i < n; i++) {
    if (!out.trail[i]) out.trail[i] = { x: 0, y: 0 };
    out.trail[i].x = match.trail[i].x;
    out.trail[i].y = match.trail[i].y;
  }
  out.trailOn = match.trailOn;
  out.netRipple = match.netRipple;
  out.netRippleX = match.netRippleX;
  out.floorFlash = match.floorFlash;
  return out;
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
    kick: 0,
    trail: [],
    trailOn: false,
    netRipple: 0,
    netRippleX: NET_H,
    floorFlash: 0,
    reducedMotion,
    homeTouchPeak: 0,
    netCool: 0,
    easeFromX: 500,
    easeFromY: 70,
    stillT: 0,
  };
  holdServe(match);
  return match;
}

export function snapshot(match: Match): Snapshot {
  return writeSnapshot(match, createSnapshot());
}

export function lerpSnapshot(a: Snapshot, b: Snapshot, t: number, out?: Snapshot): Snapshot {
  const dst = out ?? createSnapshot();
  const mixP = (p: Player, q: Player, o: Player): void => {
    copyPlayer(o, q);
    o.x = lerp(p.x, q.x, t);
    o.y = lerp(p.y, q.y, t);
    o.vx = lerp(p.vx, q.vx, t);
    o.vy = lerp(p.vy, q.vy, t);
    o.stride = lerp(p.stride, q.stride, t);
    o.glance = lerp(p.glance, q.glance, t);
    o.arms = lerp(p.arms, q.arms, t);
    o.poseBlend = lerp(p.poseBlend, q.poseBlend, t);
    o.diveT = lerp(p.diveT, q.diveT, t);
    o.jumpT = lerp(p.jumpT, q.jumpT, t);
    o.landT = lerp(p.landT, q.landT, t);
    o.signal = lerp(p.signal, q.signal, t);
    o.spikeT = lerp(p.spikeT, q.spikeT, t);
    o.contactW = lerp(p.contactW, q.contactW, t);
  };
  dst.time = lerp(a.time, b.time, t);
  dst.phase = b.phase;
  copyBall(dst.ball, b.ball);
  dst.ball.x = lerp(a.ball.x, b.ball.x, t);
  dst.ball.y = lerp(a.ball.y, b.ball.y, t);
  dst.ball.rot = lerp(a.ball.rot, b.ball.rot, t);
  dst.ball.squash = lerp(a.ball.squash, b.ball.squash, t);
  for (let i = 0; i < 4; i++) mixP(a.players[i], b.players[i], dst.players[i]);
  dst.lastTouch = b.lastTouch;
  dst.serving = b.serving;
  dst.pointWinner = b.pointWinner;
  dst.rallies = b.rallies;
  dst.homePoints = b.homePoints;
  dst.awayPoints = b.awayPoints;
  dst.lastHit = b.lastHit;
  dst.hitStop = b.hitStop;
  dst.kick = lerp(a.kick, b.kick, t);
  dst.trailOn = b.trailOn;
  dst.trail.length = b.trail.length;
  for (let i = 0; i < b.trail.length; i++) {
    if (!dst.trail[i]) dst.trail[i] = { x: 0, y: 0 };
    dst.trail[i].x = b.trail[i].x;
    dst.trail[i].y = b.trail[i].y;
  }
  dst.netRipple = lerp(a.netRipple, b.netRipple, t);
  dst.netRippleX = b.netRippleX;
  dst.floorFlash = lerp(a.floorFlash, b.floorFlash, t);
  return dst;
}

function holdServe(match: Match): void {
  const server = match.serving === HOME ? match.players[VISITOR] : match.players[OPP_BACK];
  match.ball.held = true;
  match.ball.x = server.x + (match.serving === HOME ? 16 : -16);
  match.ball.y = 64;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.spin = 0;
  match.lastTouch = -1;
  match.lastSide = -1;
  match.homeTouches = 0;
  match.awayTouches = 0;
  match.trailOn = false;
  match.trail.length = 0;
}

function pickServeTarget(match: Match): number {
  if (match.serving === AWAY) {
    return match.rng() < 0.52 ? randRange(match.rng, 102, 124) : randRange(match.rng, 258, 292);
  }
  return match.rng() < 0.5 ? randRange(match.rng, 400, 470) : randRange(match.rng, 500, 560);
}

function launchServe(match: Match): void {
  const fromHome = match.serving === HOME;
  const server = fromHome ? match.players[VISITOR] : match.players[OPP_BACK];
  match.serveTargetX = pickServeTarget(match);
  const targetX = match.serveTargetX;
  const startX = server.x + (fromHome ? 18 : -18);
  const startY = 86;
  const peak = fromHome ? 172 : 158;
  const vy = Math.sqrt(Math.max(40, 2 * BALL_GRAVITY * (peak - startY)));
  const tUp = vy / BALL_GRAVITY;
  const drop = peak - 40;
  const tDown = Math.sqrt((2 * drop) / BALL_GRAVITY);
  const flight = tUp + tDown;
  const dragKeep = Math.max(0.62, 1 - AIR_DRAG * flight * 0.42);
  match.ball.held = false;
  match.ball.x = startX;
  match.ball.y = startY;
  match.ball.vx = (targetX - startX) / flight / dragKeep;
  match.ball.vy = vy;
  match.ball.spin = (fromHome ? 1 : -1) * randRange(match.rng, 6, 10);
  match.lastTouch = server.id;
  match.lastSide = match.serving;
  if (fromHome) match.homeTouches = 1;
  else match.awayTouches = 1;
  match.lastHit = { player: server.id, kind: 'serve', quality: 1, cleanSpike: false };
  server.pose = 'spike';
  server.posePrev = 'ready';
  server.poseBlend = 0;
  server.spikeT = 0;
  match.phase = 'rally';
  match.phaseT = 0;
  match.rallyTime = 0;
  match.homeTouchPeak = match.homeTouches;
  match.stillT = 0;
}

function reachOf(p: Player): number {
  if (p.diveT > 0) return REACH_DIVE;
  if (!p.onGround) {
    const rise = clamp((p.y - 18) / 52, 0, 1);
    return lerp(REACH_STAND, REACH_JUMP, rise);
  }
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
  const reachX = p.diveT > 0 ? 40 : p.id === VISITOR ? 22 : 26;
  if (dx > reachX + BALL_R) return 0;
  const top = p.y + reachOf(p);
  const bot = p.y + (p.diveT > 0 ? 8 : 24);
  if (ball.y > top + BALL_R || ball.y < bot - BALL_R) return 0;
  const xq = 1 - dx / (reachX + BALL_R);
  const ideal = p.onGround ? 54 : p.y + 80;
  const yq = 1 - clamp(Math.abs(ball.y - ideal) / 70, 0, 1);
  return clamp(0.35 + 0.45 * xq + 0.2 * yq, 0, 1);
}

function ballisticTo(ball: Ball, tx: number, ty: number, flight: number): { vx: number; vy: number } {
  const vx = (tx - ball.x) / flight;
  const vy = (ty - ball.y) / flight + 0.5 * BALL_GRAVITY * flight;
  return { vx, vy };
}

function loftTo(ball: Ball, tx: number, peakY: number, hang: number): { vx: number; vy: number } {
  const peak = Math.max(ball.y + 18, peakY);
  const vy = Math.sqrt(Math.max(16, 2 * BALL_GRAVITY * (peak - ball.y)));
  const tUp = vy / BALL_GRAVITY;
  const flight = tUp + hang;
  return { vx: (tx - ball.x) / flight, vy };
}

function heightAtNet(ball: Ball, vx: number, vy: number): number {
  const dx = NET_X - ball.x;
  if (Math.abs(vx) < 8) return ball.y;
  const t = dx / vx;
  if (t <= 0) return ball.y;
  return ball.y + vy * t - 0.5 * BALL_GRAVITY * t * t;
}

function aimSpike(ball: Ball, toward: number, timing: number): { vx: number; vy: number } {
  const landX = clamp(NET_X + toward * lerp(110, 230, timing), COURT_L + 16, COURT_R - 16);
  const speed = lerp(300, 580, timing);
  const flight = Math.max(0.28, Math.abs(landX - ball.x) / speed);
  let vx = toward * speed;
  let vy = (BALL_R + 2 - ball.y) / flight + 0.5 * BALL_GRAVITY * flight;
  const yNet = heightAtNet(ball, vx, vy);
  const clearY = NET_H + BALL_R + 12;
  if (timing >= 0.7) vy = Math.min(vy, lerp(-70, -150, timing));
  const yNet2 = heightAtNet(ball, vx, vy);
  if (timing >= 0.55 && yNet2 < clearY) {
    const tNet = Math.abs(NET_X - ball.x) / Math.max(40, Math.abs(vx));
    vy += (clearY - yNet2) / Math.max(0.08, tNet);
  }
  if (timing < 0.52) {
    vy -= lerp(80, 20, timing / 0.52);
    vx *= 0.88;
  }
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

  p.contactW = 1;

  if (kind === 'bump') {
    const setterX = p.side === HOME ? (p.id === VISITOR ? 292 : 276) : mate.x;
    targetX = setterX;
    targetX += (1 - quality) * randRange(match.rng, -28, 28);
    if (p.id === MATE) targetX += randRange(match.rng, -8, 8);
    const bump = loftTo(ball, targetX, Math.max(150, ball.y + 28), lerp(0.62, 0.5, quality));
    ball.vx = bump.vx;
    ball.vy = bump.vy;
    ball.spin = toward * 7;
    ball.squash = 0.7;
    p.holdT = POSE_HOLD;
    p.recoverT = POSE_HOLD + POSE_OUT;
    finishTouch(match, p, kind, quality, false);
    setPose(p, p.diveT > 0 ? 'dive' : 'dig');
    return;
  } else if (kind === 'set') {
    const attacker = mate;
    const approach = p.side === HOME ? (attacker.id === VISITOR ? 268 : 300) : attacker.x + toward * 10;
    targetX = approach;
    targetX += (1 - quality) * randRange(match.rng, -16, 16);
    const set = loftTo(ball, targetX, p.side === HOME ? 158 : 160, lerp(0.62, 0.5, quality));
    ball.vx = set.vx;
    ball.vy = set.vy;
    ball.spin = toward * 4;
    ball.squash = 0.4;
    p.holdT = POSE_HOLD;
    p.recoverT = POSE_HOLD + POSE_OUT;
    finishTouch(match, p, kind, quality, false);
    setPose(p, 'set');
    return;
  } else if (kind === 'spike') {
    const jumpPeak = p.jumpT > 0.12 && p.jumpT < 0.38 && p.y > 42;
    const heightOk = ball.y > p.y + 64;
    const late = p.id === VISITOR && (p.jumpT < 0.11 || p.y < 40);
    const timing = jumpPeak && heightOk && !late ? quality * (p.id === VISITOR || p.side === AWAY ? 1 : 0.5) : quality * (p.id === VISITOR ? 0.4 : 0.34);
    cleanSpike = timing > 0.72 && !p.onGround && jumpPeak && heightOk && !late;
    const aim = aimSpike(ball, toward, timing);
    ball.vx = aim.vx;
    ball.vy = aim.vy;
    ball.spin = toward * lerp(8, 18, timing);
    ball.squash = 1;
    p.lastHitAt = match.time;
    p.recoverT = POSE_HOLD + POSE_OUT;
    p.holdT = POSE_HOLD;
    p.spikeT = 0.0001;
    finishTouch(match, p, kind, timing, cleanSpike);
    match.lastSpikeQuality = timing;
    match.trailOn = cleanSpike && !match.reducedMotion;
    if (cleanSpike && !match.reducedMotion) {
      match.hitStop = 0.055;
      match.kick = 1;
    }
    setPose(p, 'spike');
    return;
  } else if (kind === 'block') {
    const towardOpp = p.side === HOME ? 1 : -1;
    const stuff = match.rng() < 0.62;
    if (stuff) {
      ball.vx = towardOpp * randRange(match.rng, 160, 260);
      ball.vy = -randRange(match.rng, 180, 280);
    } else {
      ball.vx = -towardOpp * randRange(match.rng, 90, 180);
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
    flight = 1.05;
  }

  const v = ballisticTo(ball, targetX, targetY, flight);
  ball.vx = v.vx;
  ball.vy = v.vy;
  ball.spin = toward * (kind === 'set' ? 4 : 7);
  ball.squash = kind === 'set' ? 0.4 : 0.7;
  p.holdT = POSE_HOLD;
  p.recoverT = POSE_HOLD + POSE_OUT;
  finishTouch(match, p, kind, quality, false);
  setPose(p, kind === 'set' ? 'set' : p.diveT > 0 ? 'dive' : 'dig');
}

function finishTouch(match: Match, p: Player, kind: HitKind, quality: number, cleanSpike: boolean): void {
  p.lastHitAt = match.time;
  if (match.lastSide !== p.side) {
    if (p.side === HOME) {
      match.homeTouches = 1;
      match.awayTouches = 0;
    } else {
      match.awayTouches = 1;
      match.homeTouches = 0;
    }
  } else if (p.side === HOME) match.homeTouches += 1;
  else match.awayTouches += 1;
  match.lastTouch = p.id;
  match.lastSide = p.side;
  if (p.side === HOME) match.homeTouchPeak = Math.max(match.homeTouchPeak, match.homeTouches);
  match.lastHit = { player: p.id, kind, quality, cleanSpike };
}

function setPose(p: Player, pose: PoseName): void {
  if (p.pose === pose) return;
  p.posePrev = p.pose;
  p.pose = pose;
  p.poseBlend = 0;
}

function isServe(match: Match): boolean {
  return match.lastHit?.kind === 'serve';
}

function chooseHit(match: Match, p: Player): HitKind | null {
  const ball = match.ball;
  const sideTouches = p.side === HOME ? match.homeTouches : match.awayTouches;
  const continuing = match.lastSide === p.side;
  const nextTouch = continuing ? sideTouches + 1 : 1;
  const nearNet = Math.abs(p.x - NET_X) < 78;
  const high = ball.y > p.y + 64;
  const opponentAttack =
    match.lastSide !== p.side &&
    match.lastSide !== -1 &&
    !isServe(match) &&
    (match.lastHit?.kind === 'spike' || match.lastHit?.kind === 'tip' || match.lastHit?.kind === 'block');

  if (!p.onGround && high && nearNet && opponentAttack && ball.vx * (p.side === HOME ? -1 : 1) > 40) {
    const q = match.lastSpikeQuality;
    const chance = q > 0.72 ? 0.12 : q > 0.45 ? 0.28 : 0.46;
    if (match.rng() < chance) return 'block';
    return null;
  }

  const spikeHigh = ball.y > 112 && ball.y > p.y + 70;
  if (p.id === VISITOR) {
    if (!p.onGround && spikeHigh && p.jumpT > 0.12) {
      if (nextTouch >= 2 || nearNet) return 'spike';
    }
    if (p.onGround && ball.y > 78 && nextTouch === 3 && nearNet) return 'tip';
  } else if (!p.onGround && spikeHigh && p.jumpT > 0.12 && nextTouch >= 2) {
    return 'spike';
  }

  if (nextTouch === 2) return ball.y < 36 ? 'bump' : 'set';
  if (nextTouch >= 3) {
    if (!p.onGround && spikeHigh) return 'spike';
    if (p.onGround && nearNet && ball.y > 78) return 'tip';
    return p.onGround ? 'bump' : null;
  }
  return 'bump';
}

function tryHits(match: Match, input: InputState): void {
  const ball = match.ball;
  let best: { p: Player; q: number } | null = null;
  for (const p of match.players) {
    if (!canTouch(match, p)) continue;
    if (!ballOnSide(ball, p.side) && Math.abs(ball.x - NET_X) > 18) continue;
    const q = contactQuality(p, ball);
    if (q <= 0) continue;
    if (!best || q > best.q) best = { p, q };
  }
  if (!best) return;
  const kind = chooseHit(match, best.p);
  if (!kind) return;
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

function timeToContact(p: Player, ball: Ball): number {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  let t = 0;
  while (t < PREP_WINDOW) {
    vy -= BALL_GRAVITY * DT;
    vx *= 1 - AIR_DRAG * DT;
    x += vx * DT;
    y += vy * DT;
    t += DT;
    const dx = Math.abs(x - p.x);
    const reachX = (p.diveT > 0 ? 40 : 24) + BALL_R;
    const top = p.y + reachOf(p) + BALL_R;
    const bot = p.y + 16;
    if (dx <= reachX && y <= top && y >= bot) return t;
  }
  return Infinity;
}

function prepPoses(match: Match, input: InputState): void {
  if (match.phase !== 'rally' || match.ball.held) return;
  for (const p of match.players) {
    if (p.holdT > 0 || p.recoverT > POSE_OUT) continue;
    if (!canTouch(match, p) && p.id !== VISITOR) continue;
    const tHit = timeToContact(p, match.ball);
    if (tHit > PREP_WINDOW) continue;
    const sideTouches = p.side === HOME ? match.homeTouches : match.awayTouches;
    const continuing = match.lastSide === p.side;
    const nextTouch = continuing ? sideTouches + 1 : 1;
    const high = match.ball.y > p.y + 60;
    if (p.id === VISITOR && !p.onGround && high && (input.jump || input.jumpPressed || p.jumpT > 0.06)) {
      setPose(p, 'spike');
    } else if (!p.onGround && high && nextTouch >= 2) {
      setPose(p, p.pose === 'spike' ? 'spike' : 'jump');
    } else if (nextTouch === 2 && match.ball.y > 42) {
      setPose(p, 'set');
    } else if (p.diveT > 0) {
      setPose(p, 'dive');
    } else {
      setPose(p, 'dig');
    }
    p.contactW = Math.max(p.contactW, 1 - tHit / PREP_WINDOW);
  }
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
  if (p.holdT > 0) p.holdT -= dt;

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
  const low = ball.y < 30 && ball.vy < 0 && Math.abs(ball.x - p.x) < 46 && Math.abs(ball.x - p.x) > 22;
  if (low && p.onGround && canTouch(match, p) && ballOnSide(ball, HOME) && (input.axis !== 0 || input.pointerX !== null)) {
    p.diveT = 0.38;
    p.facing = ball.x >= p.x ? 1 : -1;
    setPose(p, 'dive');
  }
}

function separateFromVisitor(tx: number, visitorX: number): number {
  if (Math.abs(tx - visitorX) >= TEAMMATE_GAP) return tx;
  const dir = tx >= visitorX ? 1 : -1;
  return visitorX + dir * TEAMMATE_GAP;
}

function teammateBrain(match: Match, dt: number): void {
  const mate = match.players[MATE];
  const visitor = match.players[VISITOR];
  const ball = match.ball;
  if (mate.recoverT > 0) mate.recoverT -= dt;
  if (mate.holdT > 0) mate.holdT -= dt;
  if (mate.diveT > 0) {
    mate.diveT -= dt;
    mate.x += mate.facing * 64 * dt;
    clampPlayer(mate);
    return;
  }

  const pred = predictLanding(ball, 50);
  const homeBall = ball.x < NET_X + 8 || ball.vx < 0;
  const visitorGap = Math.abs(visitor.x - pred.x);
  const mateGap = Math.abs(mate.x - pred.x);
  const mid = (COURT_L + NET_X) * 0.5;
  const visitorFront = visitor.x > mid;
  const coverX = visitorFront ? 138 : 258;
  mate.intentX = coverX;
  mate.signal = 0;
  mate.arms = damp(mate.arms, 0, 6, dt);

  let tx = coverX;
  const rally = match.phase === 'rally';
  const mateCan = canTouch(match, mate);
  const visitorAttacking =
    match.lastSide === HOME && match.homeTouches === 2 && match.lastTouch === MATE;

  if (match.phase === 'serve' && match.serving === HOME) {
    tx = 292;
    mate.x = Math.max(mate.x, 280);
  } else if (rally && homeBall && mateCan) {
    const first = match.lastSide !== HOME;
    const second = match.lastSide === HOME && match.homeTouches === 1;
    const third = match.lastSide === HOME && match.homeTouches === 2;
    const visitorCloser = visitorGap + 10 < mateGap;
    const inMateZone = pred.x > 220;
    const visitorIdleish = Math.abs(visitor.vx) < 18 && visitorGap > 40;

    if (first && inMateZone && (!visitorCloser || visitorIdleish)) {
      tx = pred.x;
      mate.signal = 0.4;
    } else if (first && !inMateZone) {
      tx = clamp(visitor.x + TEAMMATE_GAP + 8, 230, 296);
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
    } else if (third && match.lastTouch === MATE) {
      tx = coverX;
    } else {
      tx = coverX;
    }
  } else if (rally && !homeBall) {
    tx = coverX;
  } else if (match.phase === 'serve' || match.phase === 'reset' || match.phase === 'point') {
    tx = match.serving === HOME ? 292 : 262;
  }

  tx = separateFromVisitor(tx, visitor.x);
  tx = clamp(tx, COURT_L + 12, NET_X - 18);
  mate.intentX = tx;
  moveToward(mate, tx, dt, 230);
  clampPlayer(mate);

  if (rally && homeBall && mateCan && !visitorAttacking && ball.y > 118 && Math.abs(ball.x - mate.x) < 36) {
    const finishing = match.lastSide === HOME && match.homeTouches === 2 && match.lastTouch !== MATE;
    if (finishing) jump(mate);
  }

  if (rally && homeBall && mateCan && ball.y < 28 && ball.vy < 0) {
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
  const pred = predictLanding(ball, 50);
  const awayBall = ball.x > NET_X - 8 || ball.vx > 0;
  const skill = 0.93;

  for (const id of [OPP_FRONT, OPP_BACK] as PlayerId[]) {
    const p = match.players[id];
    if (p.recoverT > 0) p.recoverT -= dt;
    if (p.holdT > 0) p.holdT -= dt;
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
      const fast = hypot(ball.vx, ball.vy) > 340;

      if (first && mine) {
        if (fast && match.rng() > 0.42) tx = homeSpot + (match.rng() - 0.5) * 40;
        else tx = pred.x + err + (fast ? (match.rng() - 0.5) * 48 : 0);
      }
      else if (first && !mine) {
        tx = id === OPP_FRONT ? 368 : 455;
        p.arms = damp(p.arms, 1, 7, dt);
      } else if (second && match.lastTouch !== id) {
        tx = id === OPP_FRONT ? clamp(ball.x, 350, 410) : 430;
        p.arms = damp(p.arms, id === OPP_FRONT ? 1 : 0.2, 8, dt);
      } else if (third && match.lastTouch !== id) {
        tx = clamp(pred.x, 340, 500);
        if (ball.y > 124 && ball.vy < 50 && Math.abs(ball.x - p.x) < 34 && match.rng() < 0.94) jump(p);
      }

      const opponentAttack =
        match.lastSide === HOME &&
        !isServe(match) &&
        (match.lastHit?.kind === 'spike' || match.lastHit?.kind === 'tip');
      if (opponentAttack && ball.y > 96 && ball.x < NET_X + 56 && ball.vx > 60 && id === OPP_FRONT) {
        tx = NET_X + 26;
        if (ball.y > 104 && p.onGround && match.rng() < 0.72) jump(p);
      }
    } else if (match.phase === 'serve' && match.serving === AWAY && id === OPP_BACK) {
      tx = 500;
    }

    const speed = 188 + skill * 24;
    moveToward(p, tx, dt, speed);
    clampPlayer(p);

    if (match.phase === 'rally' && awayBall && can && ball.y < 28 && ball.vy < 0) {
      const gap = Math.abs(ball.x - p.x);
      if (gap > 20 && gap < 44 && match.rng() < 0.7) {
        p.diveT = 0.34;
        p.facing = ball.x >= p.x ? 1 : -1;
        setPose(p, 'dive');
      }
    }
  }
}

function updateFacing(p: Player, dt: number): void {
  if (!p.onGround || p.diveT > 0) return;
  if (p.vx > 26) p.faceT = Math.min(0.2, p.faceT + dt);
  else if (p.vx < -26) p.faceT = Math.max(-0.2, p.faceT - dt);
  else p.faceT *= 0.86;
  if (p.faceT > 0.08) p.facing = 1;
  if (p.faceT < -0.08) p.facing = -1;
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

  if (p.spikeT > 0) p.spikeT += dt;
  p.contactW = Math.max(0, p.contactW - dt * 4);

  const blendDur = p.holdT > 0 ? POSE_IN : p.recoverT > 0 ? POSE_OUT : 0.12;
  if (p.poseBlend < 1) p.poseBlend = Math.min(1, p.poseBlend + dt / blendDur);

  const speed = Math.abs(p.vx);
  if (p.diveT > 0) setPose(p, 'dive');
  else if (!p.onGround && p.pose !== 'spike') setPose(p, 'jump');
  else if (p.landT > 0) setPose(p, 'land');
  else if (p.pose === 'dig' || p.pose === 'set' || p.pose === 'spike') {
    if (p.recoverT > 0.02 || p.holdT > 0) {
      /* hold contact pose */
    } else if (speed > 28) setPose(p, 'stride');
    else setPose(p, 'ready');
  } else if (speed > 28) setPose(p, 'stride');
  else setPose(p, 'ready');

  if (p.pose === 'stride') p.stride += dt * (6 + speed * 0.02);
  updateFacing(p, dt);
}

function bounceFloor(match: Match): void {
  const ball = match.ball;
  if (ball.y - BALL_R > 0) return;
  ball.y = BALL_R;
  if (ball.vy < 0) {
    ball.vy = -ball.vy * 0.42;
    ball.vx *= 0.72;
    ball.squash = 0.85;
    if (Math.abs(ball.vy) < 38) ball.vy = 0;
  }
}

function integrateBall(match: Match, dt: number, live: boolean): void {
  const ball = match.ball;
  if (ball.held) {
    const server = match.serving === HOME ? match.players[VISITOR] : match.players[OPP_BACK];
    ball.x = server.x + (match.serving === HOME ? 16 : -16);
    ball.y = 64 + Math.sin(match.time * 3) * 1.5;
    return;
  }

  ball.vy -= BALL_GRAVITY * dt;
  ball.vx *= 1 - AIR_DRAG * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.rot += ball.spin * dt;
  ball.squash = damp(ball.squash, 0, 22, dt);

  if (!live) {
    bounceFloor(match);
    if (ball.x < 8) {
      ball.x = 8;
      ball.vx = Math.abs(ball.vx) * 0.3;
    }
    if (ball.x > WORLD_W - 8) {
      ball.x = WORLD_W - 8;
      ball.vx = -Math.abs(ball.vx) * 0.3;
    }
    return;
  }

  match.netCool = Math.max(0, match.netCool - dt);
  const netL = NET_X - NET_W * 0.5;
  const netR = NET_X + NET_W * 0.5;
  if (match.netCool <= 0 && ball.y < NET_H + BALL_R && ball.x + BALL_R > netL && ball.x - BALL_R < netR) {
    const onTape = ball.y >= NET_H - 2 && ball.vy <= 40;
    if (onTape) {
      ball.y = NET_H + BALL_R + 0.4;
      if (ball.vy < 0) ball.vy = Math.abs(ball.vy) * 0.32 + 36;
      ball.vx = ball.vx * 0.55 + (ball.x <= NET_X ? -1 : 1) * 55;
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
  }

  const speed = hypot(ball.vx, ball.vy);
  if (speed < 18 && ball.y > BALL_R + 1) {
    match.stillT += dt;
    if (match.stillT > 0.55) {
      ball.vy = Math.min(ball.vy, -90);
    }
  } else {
    match.stillT = 0;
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
    if (match.trail.length > TRAIL_MAX) match.trail.shift();
  }

  match.netRipple = Math.max(0, match.netRipple - dt * 2.4);
}

function awardPoint(match: Match, winner: Side): void {
  match.phase = 'point';
  match.phaseT = POINT_BOUNCE;
  match.pointWinner = winner;
  match.rallies += 1;
  if (winner === HOME) match.homePoints += 1;
  else match.awayPoints += 1;
  match.serving = winner;
  match.floorFlash = 1;
  match.trailOn = false;
  match.ball.held = false;
}

function checkFloor(match: Match): void {
  const ball = match.ball;
  if (ball.held) return;
  if (ball.y - BALL_R > 0) return;
  ball.y = BALL_R;
  if (ball.vy < 0) ball.vy = -ball.vy * 0.38;
  ball.vx *= 0.55;
  ball.squash = 0.9;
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

function resetPositions(match: Match, dt: number): void {
  const spots = match.serving === HOME ? [168, 292, 372, 478] : [230, 300, 372, 500];
  match.players.forEach((p, i) => {
    p.x = damp(p.x, spots[i], 6, dt);
    p.vx = 0;
    if (p.onGround) {
      p.y = 0;
      p.vy = 0;
    }
    p.diveT = 0;
  });
}

function serverHoldPoint(match: Match): { x: number; y: number } {
  const server = match.serving === HOME ? match.players[VISITOR] : match.players[OPP_BACK];
  return { x: server.x + (match.serving === HOME ? 16 : -16), y: 64 };
}

export function step(match: Match, input: InputState = IDLE, dt = DT): void {
  match.time += dt;
  match.kick = Math.max(0, match.kick - dt / 0.09);
  match.floorFlash = Math.max(0, match.floorFlash - dt * 1.8);

  if (match.hitStop > 0 && !match.reducedMotion) {
    match.hitStop -= dt;
    return;
  }

  if (match.phase === 'point') {
    match.phaseT -= dt;
    updateVisitor(match, { ...input, jumpPressed: false, jump: false }, dt);
    teammateBrain(match, dt);
    opponentBrain(match, dt);
    integrateBall(match, dt, false);
    updatePosesCosmetic(match, dt);
    if (match.phaseT <= 0) {
      match.phase = 'reset';
      match.phaseT = BALL_EASE;
      match.easeFromX = match.ball.x;
      match.easeFromY = match.ball.y;
      match.ball.vx = 0;
      match.ball.vy = 0;
    }
    return;
  }

  if (match.phase === 'reset') {
    match.phaseT -= dt;
    resetPositions(match, dt);
    updatePosesCosmetic(match, dt);
    const dest = serverHoldPoint(match);
    const u = 1 - clamp(match.phaseT / BALL_EASE, 0, 1);
    const k = u * u * (3 - 2 * u);
    match.ball.held = false;
    match.ball.x = lerp(match.easeFromX, dest.x, k);
    match.ball.y = lerp(match.easeFromY, dest.y, k);
    match.ball.vx = 0;
    match.ball.vy = 0;
    if (match.phaseT <= 0) {
      match.phase = 'serve';
      match.phaseT = SERVE_HOLD;
      holdServe(match);
    }
    return;
  }

  if (match.phase === 'serve') {
    match.phaseT -= dt;
    updateVisitor(match, { ...input, jumpPressed: false, jump: false }, dt);
    teammateBrain(match, dt);
    opponentBrain(match, dt);
    updatePosesCosmetic(match, dt);
    holdServe(match);
    if (match.phaseT <= 0) launchServe(match);
    return;
  }

  match.rallyTime += dt;
  updateVisitor(match, input, dt);
  teammateBrain(match, dt);
  opponentBrain(match, dt);
  integrateBall(match, dt, true);
  prepPoses(match, input);
  tryHits(match, input);
  updatePosesCosmetic(match, dt);
  checkFloor(match);
}

export function idleInput(): InputState {
  return { axis: 0, pointerX: null, jump: false, jumpPressed: false };
}
