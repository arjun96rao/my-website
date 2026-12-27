import { WORLD, type PlayerState, type SimState, type Vec2 } from './types';

export const ANATOMY = {
  L_THIGH: 0.45,
  L_SHIN: 0.45,
  L_TORSO: 0.5,
  L_NECK: 0.19,
  HEAD_R: 0.145,
  L_UPPER_ARM: 0.33,
  L_FOREARM: 0.33,
} as const;

export interface PoseTargets {
  hipX: number; hipY: number; torsoLean: number; headTilt: number;
  footFX: number; footFY: number; footBX: number; footBY: number;
  handFX: number; handFY: number; handBX: number; handBY: number;
  elbowBendF: 1 | -1; elbowBendB: 1 | -1;
}

export interface SolvedSkeleton {
  hip: Vec2; shoulder: Vec2; head: Vec2;
  kneeF: Vec2; footF: Vec2; kneeB: Vec2; footB: Vec2;
  elbowF: Vec2; handF: Vec2; elbowB: Vec2; handB: Vec2;
  torsoLean: number; headTilt: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function timeToDescentY(y0: number, vy: number, targetY: number): number {
  const g = WORLD.BALL_GRAVITY;
  if (y0 <= targetY && vy <= 0) return 0;
  const disc = vy * vy - 2 * g * (targetY - y0);
  if (disc < 0) return Infinity;
  const t = (vy + Math.sqrt(disc)) / g;
  return t >= 0 ? t : Infinity;
}

function solveTwoBoneInto(
  rx: number, ry: number, tx: number, ty: number, l1: number, l2: number, bend: 1 | -1,
  wx: number, wy: number, f: 1 | -1, outMid: Vec2, outEnd: Vec2,
): void {
  const dx = tx - rx, dy = ty - ry, raw = Math.hypot(dx, dy);
  const maxR = l1 + l2 - 0.004;
  const d = clamp(raw, Math.abs(l1 - l2) + 0.02, maxR);
  const ux = raw > 1e-5 ? dx / raw : 0, uy = raw > 1e-5 ? dy / raw : -1;
  const ex = raw > maxR ? rx + ux * maxR : tx;
  const ey = raw > maxR ? ry + uy * maxR : ty;
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  outMid.x = wx + (rx + (ux * cosA - uy * bend * sinA) * l1) * f;
  outMid.y = wy + ry + (uy * cosA + ux * bend * sinA) * l1;
  outEnd.x = wx + ex * f;
  outEnd.y = wy + ey;
}

export function createInitialPose(): PoseTargets {
  return {
    hipX: -0.04, hipY: 0.79, torsoLean: 0.24, headTilt: 0.15,
    footFX: 0.24, footFY: 0, footBX: -0.26, footBY: 0,
    handFX: 0.36, handFY: 0.98, handBX: 0.26, handBY: 0.94,
    elbowBendF: -1, elbowBendB: -1,
  };
}

export function createSkeleton(): SolvedSkeleton {
  const p = (): Vec2 => ({ x: 0, y: 0 });
  return {
    hip: p(), shoulder: p(), head: p(), kneeF: p(), footF: p(),
    kneeB: p(), footB: p(), elbowF: p(), handF: p(), elbowB: p(), handB: p(),
    torsoLean: 0, headTilt: 0,
  };
}

function setPose(
  out: PoseTargets, hipX: number, hipY: number, torsoLean: number, headTilt: number,
  footFX: number, footFY: number, footBX: number, footBY: number,
  handFX: number, handFY: number, handBX: number, handBY: number,
): void {
  out.hipX = hipX; out.hipY = hipY; out.torsoLean = torsoLean; out.headTilt = headTilt;
  out.footFX = footFX; out.footFY = footFY; out.footBX = footBX; out.footBY = footBY;
  out.handFX = handFX; out.handFY = handFY; out.handBX = handBX; out.handBY = handBY;
  out.elbowBendF = -1; out.elbowBendB = -1;
}

function applyDigPose(out: PoseTargets, lx: number, ly: number, headTilt: number): void {
  // Keep torso behind the ball so the forearm platform extends cleanly forward under the ball
  const hipX = clamp(lx - 0.58, -0.38, -0.12);
  const hipY = clamp(ly - 0.26, 0.54, 0.74);
  const lean = clamp(0.36 - (ly - 0.55) * 0.2, 0.18, 0.4);
  setPose(out, hipX, hipY, lean, headTilt, 0.24, 0, -0.32, 0, lx, ly, lx - 0.05, ly - 0.02);
}

function aimGroundedContact(p: PlayerState, state: SimState, headTilt: number, out: PoseTargets): boolean {
  if (state.phase !== 'play' || !p.grounded || p.touchCooldown > 0 || state.lastTouchPlayerId === p.id) return false;
  const ball = state.ball;
  const isLeft = p.side === 'left';
  if ((isLeft && ball.x > 0.35) || (!isLeft && ball.x < -0.35)) return false;

  const sideTouches = state.activeSide === p.side ? state.sideTouches : 0;
  if (sideTouches >= 3) return false;
  const nextTouch = sideTouches + 1;

  const partner = state.players[p.id === 'player' ? 1 : p.id === 'teammate' ? 0 : p.id === 'oppA' ? 3 : 2];
  if (state.lastTouchPlayerId !== partner.id && Math.abs(ball.x - partner.x) + 0.25 < Math.abs(ball.x - p.x)) return false;

  const f = p.facing;
  const targetBallY = ball.y - WORLD.BALL_RADIUS;

  if (nextTouch === 2 && ball.y >= 1.68 && ball.vy <= 3.0) {
    const tSet = timeToDescentY(ball.y, ball.vy, 1.98);
    if (tSet <= 0.14 && Math.abs(ball.x + ball.vx * tSet - p.x) < 0.72) {
      const lx = clamp((ball.x - p.x) * f, -0.22, 0.5);
      const ly = clamp(targetBallY, 1.52, 1.98);
      setPose(out, 0, 0.88, clamp(lx * 0.35, -0.15, 0.2), Math.max(headTilt, 0.52), 0.18, 0, -0.2, 0, lx, ly, lx - 0.06, ly + 0.02);
      return true;
    }
  }

  if (ball.vy < 1.8) {
    const tDig = timeToDescentY(ball.y, ball.vy, 1.18);
    if (tDig <= 0.15 && Math.abs(ball.x + ball.vx * tDig - p.x) < 0.78) {
      const lx = clamp((ball.x - p.x) * f, 0.05, 0.62);
      const ly = clamp(targetBallY, 0.55, 1.25);
      applyDigPose(out, lx, ly, clamp(headTilt, 0.15, 0.5));
      return true;
    }
  }
  return false;
}

export function computeTargetPose(p: PlayerState, state: SimState, out: PoseTargets): void {
  const f = p.facing;
  const breath = Math.sin(state.time * 2.8 + (p.side === 'left' ? 0 : 1.7)) * 0.015;
  const lookDx = (p.aiLookTarget.x - p.x) * f;
  const headTilt = clamp(Math.atan2(p.aiLookTarget.y - (p.y + 1.55), Math.max(0.45, Math.abs(lookDx) + 0.35)), -0.45, 0.72);
  const u = clamp(1 - p.actionTimer / Math.max(p.actionDuration, 0.01), 0, 1);

  if (p.action === 'dive') {
    const d: 1 | -1 = p.diveDir * f >= 0 ? 1 : -1;
    if (u < 0.62) {
      const k = Math.sin(clamp(u / 0.3, 0, 1) * Math.PI * 0.5);
      let hfx = d * lerp(0.44, 1.12, k), hfy = lerp(0.82, 0.54, k);
      if (state.phase === 'play' && state.lastTouchPlayerId !== p.id && Math.abs(state.ball.x - p.x) < 1.35) {
        hfx = clamp((state.ball.x - p.x) * f, 0.45, 1.18);
        hfy = clamp(state.ball.y - WORLD.BALL_RADIUS, 0.35, 0.92);
      }
      setPose(out, -0.06 * d, lerp(0.68, 0.34, k), d * lerp(0.45, 1.2, k), 0.38,
        -d * lerp(0.24, 0.78, k), lerp(0, 0.16, k), -d * lerp(0.32, 0.92, k), lerp(0, 0.34, k),
        hfx, hfy, hfx - 0.08 * d, hfy - 0.04);
      return;
    }
    const rec = clamp((u - 0.62) / 0.38, 0, 1);
    setPose(out, -0.05 * d, lerp(0.32, 0.74, rec), d * lerp(1.05, 0.32, rec), 0.2,
      lerp(-0.35 * d, 0.22, rec), 0, lerp(-0.62 * d, -0.26, rec), lerp(0.14, 0, rec),
      lerp(0.55 * d, 0.36, rec), lerp(0.06, 0.95, rec), lerp(0.38 * d, 0.26, rec), lerp(0.12, 0.92, rec));
    return;
  }

  if (p.action === 'spike') {
    const snap = 1 - Math.pow(1 - clamp(u / 0.62, 0, 1), 2.4);
    const lean = lerp(-0.12, 0.34, snap);
    const hipX = lerp(-0.02, 0.04, snap);
    const shX = hipX + Math.sin(lean) * ANATOMY.L_TORSO;
    const shY = 0.87 + Math.cos(lean) * ANATOMY.L_TORSO;
    const ang = lerp(0.95, -0.52, snap);
    const reach = lerp(0.64, 0.56, snap);
    setPose(out, hipX, 0.87, lean, lerp(0.42, -0.1, snap),
      lerp(-0.1, 0.28, snap), lerp(0.12, 0.16, snap), lerp(-0.28, -0.06, snap), lerp(0.24, 0.1, snap),
      shX + Math.cos(ang) * reach, shY + Math.sin(ang) * reach, lerp(0.32, -0.04, snap), lerp(1.88, 1.14, snap));
    return;
  }

  if (!p.grounded || p.action === 'jump') {
    if (p.vy > 0.6) {
      const lift = clamp(p.vy / 7.2, 0, 1);
      setPose(out, -0.05, 0.89, -0.14 * lift, 0.48, -0.14 * lift, 0.12 * lift, -0.34 * lift, 0.24 * lift, -0.18, 2.02, 0.22, 2.1);
      return;
    }
    setPose(out, 0, 0.86, 0.14, headTilt, 0.16, 0.03, -0.18, 0.05, 0.24, 1.24, -0.18, 1.18);
    return;
  }

  if (p.action === 'dig') {
    const follow = Math.sin(u * Math.PI);
    const lx = clamp((p.contactX - p.x) * f, 0.05, 0.62);
    const ly = clamp(p.contactY + follow * 0.2, 0.55, 1.32);
    applyDigPose(out, lx, ly, 0.26 + follow * 0.22);
    return;
  }

  if (p.action === 'set') {
    const push = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI);
    const lx = clamp((p.contactX - p.x) * f, -0.18, 0.48);
    const ly = Math.min(2.04, clamp(p.contactY, 1.52, 1.98) + push * 0.14);
    setPose(out, 0, 0.84 + push * 0.08, clamp(lx * 0.25 - push * 0.06, -0.14, 0.16), 0.58,
      0.18, push * 0.025, -0.2, push * 0.02, lx, ly, lx - 0.06, ly + 0.02);
    return;
  }

  if (aimGroundedContact(p, state, headTilt, out)) return;

  if (p.action === 'land') {
    const c = Math.sin((1 - u) * Math.PI * 0.5);
    setPose(out, -0.05, lerp(0.8, 0.66, c), lerp(0.24, 0.38, c), headTilt,
      0.27, 0, -0.27, 0, 0.34, lerp(0.98, 0.84, c), -0.22, lerp(0.94, 0.82, c));
    return;
  }

  // Raise set-ready hands only after Touch 1 when the pass is under 350 ms away
  const awaitingSet =
    p.intent === 'set' && state.phase === 'play' && state.activeSide === p.side && state.sideTouches === 1 && state.ball.y >= 1.75;
  const raiseSetHands = awaitingSet && timeToDescentY(state.ball.y, state.ball.vy, 1.95) < 0.35;

  if (p.action === 'stride') {
    const sr = clamp(Math.abs(p.vx) / 4.8, 0.15, 1);
    const fwd = p.vx * f >= 0;
    const ph = p.stridePhase * (fwd ? 1 : -1);
    const s1 = Math.sin(ph), c1 = Math.cos(ph), s2 = Math.sin(ph + Math.PI), c2 = Math.cos(ph + Math.PI);
    const setMode = p.intent === 'set' && state.phase === 'play';
    const setH = raiseSetHands ? 1.62 : 1.25;
    setPose(out, fwd ? 0.03 * sr : -0.04 * sr, 0.81 + Math.abs(c1) * 0.045 * sr, fwd ? 0.18 + 0.22 * sr : 0.12, headTilt,
      s1 * 0.4 * sr, Math.max(0, c1 * 0.17 * sr), s2 * 0.4 * sr, Math.max(0, c2 * 0.17 * sr),
      setMode ? 0.26 : -s1 * 0.32 * sr + 0.14, setMode ? setH : 1.06 + Math.abs(s1) * 0.14,
      setMode ? 0.18 : -s2 * 0.32 * sr + 0.06, setMode ? setH + 0.02 : 1.04 + Math.abs(s2) * 0.14);
    return;
  }

  if (p.intent === 'set' && state.phase === 'play') {
    const handY = (raiseSetHands ? 1.64 : 1.25) + breath;
    setPose(out, -0.01, 0.84 + breath, raiseSetHands ? 0.08 : 0.16, raiseSetHands ? Math.max(headTilt, 0.45) : headTilt,
      0.19, 0, -0.2, 0, 0.28, handY, 0.2, handY + 0.02);
    return;
  }

  if (p.intent === 'receive' && state.phase === 'play') {
    setPose(out, -0.04, 0.76 + breath, 0.32, headTilt, 0.25, 0, -0.25, 0, 0.5, 0.92 + breath, 0.44, 0.9 + breath);
    return;
  }

  setPose(out, -0.02, 0.835 + breath, 0.2, headTilt, 0.2, 0, -0.22, 0, 0.36, 1.02 + breath, 0.26, 0.99 + breath);
}

export function blendPose(curr: PoseTargets, target: PoseTargets, action: PlayerState['action'], dt: number): void {
  const rate = action === 'spike' || action === 'dig' || action === 'dive' ? 30 : action === 'set' || action === 'jump' ? 22 : 16;
  const t = 1 - Math.exp(-rate * dt);
  curr.hipX = lerp(curr.hipX, target.hipX, t); curr.hipY = lerp(curr.hipY, target.hipY, t);
  curr.torsoLean = lerp(curr.torsoLean, target.torsoLean, t); curr.headTilt = lerp(curr.headTilt, target.headTilt, t);
  curr.footFX = lerp(curr.footFX, target.footFX, t); curr.footFY = lerp(curr.footFY, target.footFY, t);
  curr.footBX = lerp(curr.footBX, target.footBX, t); curr.footBY = lerp(curr.footBY, target.footBY, t);
  curr.handFX = lerp(curr.handFX, target.handFX, t); curr.handFY = lerp(curr.handFY, target.handFY, t);
  curr.handBX = lerp(curr.handBX, target.handBX, t); curr.handBY = lerp(curr.handBY, target.handBY, t);
  curr.elbowBendF = target.elbowBendF; curr.elbowBendB = target.elbowBendB;
}

export function solveSkeleton(wx: number, wy: number, f: 1 | -1, pose: PoseTargets, out: SolvedSkeleton): void {
  out.hip.x = wx + pose.hipX * f;
  out.hip.y = wy + pose.hipY;
  const shLX = pose.hipX + Math.sin(pose.torsoLean) * ANATOMY.L_TORSO;
  const shLY = pose.hipY + Math.cos(pose.torsoLean) * ANATOMY.L_TORSO;
  out.shoulder.x = wx + shLX * f;
  out.shoulder.y = wy + shLY;
  const headAng = pose.torsoLean * 0.55 - pose.headTilt * 0.32;
  out.head.x = wx + (shLX + Math.sin(headAng) * ANATOMY.L_NECK) * f;
  out.head.y = wy + shLY + Math.cos(headAng) * ANATOMY.L_NECK;

  solveTwoBoneInto(pose.hipX, pose.hipY, pose.footFX, pose.footFY, ANATOMY.L_THIGH, ANATOMY.L_SHIN, 1, wx, wy, f, out.kneeF, out.footF);
  solveTwoBoneInto(pose.hipX, pose.hipY, pose.footBX, pose.footBY, ANATOMY.L_THIGH, ANATOMY.L_SHIN, 1, wx, wy, f, out.kneeB, out.footB);
  solveTwoBoneInto(shLX, shLY, pose.handFX, pose.handFY, ANATOMY.L_UPPER_ARM, ANATOMY.L_FOREARM, pose.elbowBendF, wx, wy, f, out.elbowF, out.handF);
  solveTwoBoneInto(shLX, shLY, pose.handBX, pose.handBY, ANATOMY.L_UPPER_ARM, ANATOMY.L_FOREARM, pose.elbowBendB, wx, wy, f, out.elbowB, out.handB);
  out.torsoLean = pose.torsoLean;
  out.headTilt = pose.headTilt;
}
