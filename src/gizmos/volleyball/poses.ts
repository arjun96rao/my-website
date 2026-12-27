import type { Player, PoseName } from './sim';
import { lerp, smoothstep } from './math';

export type Joints = {
  hipY: number;
  lean: number;
  head: number;
  lShoulder: number;
  lElbow: number;
  rShoulder: number;
  rElbow: number;
  lHip: number;
  lKnee: number;
  rHip: number;
  rKnee: number;
  crouch: number;
};

const READY: Joints = {
  hipY: 30,
  lean: 0.16,
  head: 0.06,
  lShoulder: 1.05,
  lElbow: 0.55,
  rShoulder: 0.85,
  rElbow: 0.5,
  lHip: 0.28,
  lKnee: 0.48,
  rHip: -0.22,
  rKnee: 0.42,
  crouch: 0.28,
};

const DIG: Joints = {
  hipY: 22,
  lean: 0.5,
  head: 0.22,
  lShoulder: 1.35,
  lElbow: 0.08,
  rShoulder: 1.28,
  rElbow: 0.06,
  lHip: 0.62,
  lKnee: 0.95,
  rHip: 0.4,
  rKnee: 0.9,
  crouch: 0.62,
};

const SET: Joints = {
  hipY: 34,
  lean: -0.06,
  head: -0.22,
  lShoulder: 2.75,
  lElbow: 0.6,
  rShoulder: 2.95,
  rElbow: 0.6,
  lHip: 0.14,
  lKnee: 0.28,
  rHip: -0.12,
  rKnee: 0.24,
  crouch: 0.1,
};

const JUMP: Joints = {
  hipY: 38,
  lean: 0.04,
  head: -0.16,
  lShoulder: 2.4,
  lElbow: 0.45,
  rShoulder: 3.4,
  rElbow: 1.9,
  lHip: 0.42,
  lKnee: 0.85,
  rHip: -0.18,
  rKnee: 0.62,
  crouch: 0,
};

const SPIKE: Joints = {
  hipY: 40,
  lean: 0.28,
  head: 0.12,
  lShoulder: 0.55,
  lElbow: 0.45,
  rShoulder: 2.9,
  rElbow: 0.1,
  lHip: 0.62,
  lKnee: 0.28,
  rHip: -0.55,
  rKnee: 0.18,
  crouch: 0,
};

const SPIKE_FOLLOW: Joints = {
  ...SPIKE,
  rShoulder: 1.0,
  rElbow: 0.18,
  lean: 0.38,
};

const DIVE: Joints = {
  hipY: 14,
  lean: 1.22,
  head: 0.38,
  lShoulder: 1.55,
  lElbow: 0.06,
  rShoulder: 1.48,
  rElbow: 0.05,
  lHip: 1.28,
  lKnee: 0.22,
  rHip: 0.95,
  rKnee: 0.32,
  crouch: 0.9,
};

const LAND: Joints = {
  hipY: 24,
  lean: 0.22,
  head: 0.1,
  lShoulder: 0.95,
  lElbow: 0.45,
  rShoulder: 0.7,
  rElbow: 0.4,
  lHip: 0.48,
  lKnee: 0.82,
  rHip: -0.32,
  rKnee: 0.74,
  crouch: 0.48,
};

function stridePose(phase: number): Joints {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  return {
    hipY: 33 + Math.abs(s) * 1.4,
    lean: 0.16,
    head: 0.02,
    lShoulder: 0.35 + c * 0.55,
    lElbow: 0.55,
    rShoulder: -0.3 - c * 0.55,
    rElbow: 0.55,
    lHip: 0.15 + s * 0.55,
    lKnee: 0.35 + Math.max(0, -s) * 0.55,
    rHip: -0.12 - s * 0.55,
    rKnee: 0.35 + Math.max(0, s) * 0.55,
    crouch: 0.16,
  };
}

function poseOf(name: PoseName, stride: number): Joints {
  if (name === 'stride') return stridePose(stride);
  if (name === 'dig') return DIG;
  if (name === 'set') return SET;
  if (name === 'jump') return JUMP;
  if (name === 'spike') return SPIKE;
  if (name === 'dive') return DIVE;
  if (name === 'land') return LAND;
  return READY;
}

function mix(a: Joints, b: Joints, t: number): Joints {
  const k = smoothstep(t);
  return {
    hipY: lerp(a.hipY, b.hipY, k),
    lean: lerp(a.lean, b.lean, k),
    head: lerp(a.head, b.head, k),
    lShoulder: lerp(a.lShoulder, b.lShoulder, k),
    lElbow: lerp(a.lElbow, b.lElbow, k),
    rShoulder: lerp(a.rShoulder, b.rShoulder, k),
    rElbow: lerp(a.rElbow, b.rElbow, k),
    lHip: lerp(a.lHip, b.lHip, k),
    lKnee: lerp(a.lKnee, b.lKnee, k),
    rHip: lerp(a.rHip, b.rHip, k),
    rKnee: lerp(a.rKnee, b.rKnee, k),
    crouch: lerp(a.crouch, b.crouch, k),
  };
}

export function jointsFor(p: Player): Joints {
  const from = poseOf(p.posePrev, p.stride);
  let to = poseOf(p.pose, p.stride);
  if (p.pose === 'spike' && p.spikeT > 0) {
    const u = Math.min(1, p.spikeT / 0.09);
    to = mix(SPIKE, SPIKE_FOLLOW, u);
  }
  const j = mix(from, to, p.poseBlend);
  j.head += p.glance * 0.18;
  if (p.arms > 0.05 && p.pose !== 'spike' && p.pose !== 'dive') {
    j.lShoulder = lerp(j.lShoulder, 2.75, p.arms);
    j.rShoulder = lerp(j.rShoulder, 2.95, p.arms);
    j.lElbow = lerp(j.lElbow, 0.6, p.arms);
    j.rElbow = lerp(j.rElbow, 0.6, p.arms);
    j.head = lerp(j.head, -0.16, p.arms);
  }
  return j;
}

export type Limb = { x: number; y: number };

export function solveLimbs(j: Joints, facing: number): {
  hip: Limb;
  neck: Limb;
  head: Limb;
  lElbow: Limb;
  lHand: Limb;
  rElbow: Limb;
  rHand: Limb;
  lKnee: Limb;
  lFoot: Limb;
  rKnee: Limb;
  rFoot: Limb;
} {
  const hip = { x: 0, y: j.hipY };
  const neck = {
    x: Math.sin(j.lean) * 22 * facing,
    y: j.hipY + Math.cos(j.lean) * 22,
  };
  const head = {
    x: neck.x + Math.sin(j.lean + j.head) * 11 * facing,
    y: neck.y + Math.cos(j.lean + j.head) * 11,
  };

  const arm = (shoulder: number, elbow: number, side: number) => {
    const sx = neck.x + side * 3 * facing;
    const sy = neck.y - 2;
    const ex = sx + Math.sin(shoulder) * 14 * facing;
    const ey = sy - Math.cos(shoulder) * 14;
    const hx = ex + Math.sin(shoulder + elbow) * 13 * facing;
    const hy = ey - Math.cos(shoulder + elbow) * 13;
    return { e: { x: ex, y: ey }, h: { x: hx, y: hy } };
  };

  const leg = (hipA: number, kneeA: number) => {
    const kx = hip.x + Math.sin(hipA) * 16 * facing;
    const ky = hip.y - Math.cos(hipA) * 16;
    const fx = kx + Math.sin(hipA + kneeA) * 16 * facing;
    const fy = ky - Math.cos(hipA + kneeA) * 16;
    return { k: { x: kx, y: ky }, f: { x: fx, y: Math.max(0, fy) } };
  };

  const la = arm(j.lShoulder, j.lElbow, -1);
  const ra = arm(j.rShoulder, j.rElbow, 1);
  const ll = leg(j.lHip, j.lKnee);
  const rl = leg(j.rHip, j.rKnee);

  return {
    hip,
    neck,
    head,
    lElbow: la.e,
    lHand: la.h,
    rElbow: ra.e,
    rHand: ra.h,
    lKnee: ll.k,
    lFoot: ll.f,
    rKnee: rl.k,
    rFoot: rl.f,
  };
}

export function reachWristTo(
  limbs: ReturnType<typeof solveLimbs>,
  targetX: number,
  targetY: number,
  weight: number,
): ReturnType<typeof solveLimbs> {
  if (weight <= 0.02) return limbs;
  const w = Math.min(1, weight);
  const pull = (hand: Limb, elbow: Limb) => {
    hand.x = lerp(hand.x, targetX, w);
    hand.y = lerp(hand.y, targetY, w);
    elbow.x = lerp(elbow.x, (elbow.x + targetX) * 0.5, w * 0.45);
    elbow.y = lerp(elbow.y, (elbow.y + targetY) * 0.5, w * 0.45);
  };
  pull(limbs.rHand, limbs.rElbow);
  pull(limbs.lHand, limbs.lElbow);
  if (w > 0.92) {
    limbs.lHand.x = targetX;
    limbs.lHand.y = targetY;
    limbs.rHand.x = targetX;
    limbs.rHand.y = targetY;
  }
  return limbs;
}
