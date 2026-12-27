import type { PlayerState, SimState, Vec2 } from './types';

export const ANATOMY = {
  L_THIGH: 0.45,
  L_SHIN: 0.45,
  L_TORSO: 0.5,
  L_NECK: 0.19,
  HEAD_R: 0.145,
  L_UPPER_ARM: 0.33,
  L_FOREARM: 0.33,
} as const;

// Pose targets in player-local space: +x = facing direction, +y = up from player (x, y)
export interface PoseTargets {
  hipX: number;
  hipY: number;
  torsoLean: number; // radians; + leans forward toward facing
  headTilt: number; // radians relative to vertical; + looks up
  footFX: number;
  footFY: number;
  footBX: number;
  footBY: number;
  handFX: number;
  handFY: number;
  handBX: number;
  handBY: number;
  elbowBendF: 1 | -1;
  elbowBendB: 1 | -1;
}

export interface SolvedSkeleton {
  hip: Vec2;
  shoulder: Vec2;
  head: Vec2;
  kneeF: Vec2;
  footF: Vec2;
  kneeB: Vec2;
  footB: Vec2;
  elbowF: Vec2;
  handF: Vec2;
  elbowB: Vec2;
  handB: Vec2;
  torsoLean: number;
  headTilt: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Analytical 2-bone IK solver in 2D (world or local space).
// bendDir = +1 bends joint to the left of (root -> target), -1 to the right.
export function solveTwoBone(
  root: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bendDir: 1 | -1,
): { mid: Vec2; end: Vec2 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = l1 + l2 - 0.004;
  const minReach = Math.abs(l1 - l2) + 0.02;
  const d = clamp(rawDist, minReach, maxReach);

  const ux = rawDist > 1e-5 ? dx / rawDist : 0;
  const uy = rawDist > 1e-5 ? dy / rawDist : -1;

  const end: Vec2 =
    rawDist > maxReach
      ? { x: root.x + ux * maxReach, y: root.y + uy * maxReach }
      : { x: target.x, y: target.y };

  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Perpendicular unit vector (-uy, ux)
  const px = -uy * bendDir;
  const py = ux * bendDir;

  const mid: Vec2 = {
    x: root.x + (ux * cosA + px * sinA) * l1,
    y: root.y + (uy * cosA + py * sinA) * l1,
  };

  return { mid, end };
}

export function createInitialPose(): PoseTargets {
  return {
    hipX: -0.04,
    hipY: 0.79,
    torsoLean: 0.24,
    headTilt: 0.15,
    footFX: 0.24,
    footFY: 0,
    footBX: -0.26,
    footBY: 0,
    handFX: 0.36,
    handFY: 0.98,
    handBX: 0.26,
    handBY: 0.94,
    elbowBendF: -1,
    elbowBendB: -1,
  };
}

export function computeTargetPose(p: PlayerState, state: SimState): PoseTargets {
  const f = p.facing;
  const breath = Math.sin(state.time * 2.8 + (p.side === 'left' ? 0 : 1.7)) * 0.015;

  // Compute natural look-at-ball/partner tilt
  const lookDx = (p.aiLookTarget.x - p.x) * f;
  const lookDy = p.aiLookTarget.y - (p.y + 1.55);
  const headTilt = clamp(Math.atan2(lookDy, Math.max(0.45, Math.abs(lookDx) + 0.35)), -0.45, 0.72);

  const dur = Math.max(p.actionDuration, 0.01);
  const u = clamp(1 - p.actionTimer / dur, 0, 1);

  // 1. DIVE (full-extension sprawling pancake dig!)
  if (p.action === 'dive') {
    const dirLocal: 1 | -1 = p.diveDir * f >= 0 ? 1 : -1;
    if (u < 0.62) {
      const k = Math.sin(clamp(u / 0.32, 0, 1) * Math.PI * 0.5);
      return {
        hipX: -0.06 * dirLocal,
        hipY: lerp(0.68, 0.34, k),
        torsoLean: dirLocal * lerp(0.45, 1.2, k),
        headTilt: 0.38,
        footFX: -dirLocal * lerp(0.24, 0.78, k),
        footFY: lerp(0, 0.16, k),
        footBX: -dirLocal * lerp(0.32, 0.92, k),
        footBY: lerp(0, 0.34, k),
        handFX: dirLocal * lerp(0.44, 1.12, k),
        handFY: lerp(0.85, 0.54, k),
        handBX: dirLocal * lerp(0.38, 1.04, k),
        handBY: lerp(0.82, 0.5, k),
        elbowBendF: -1,
        elbowBendB: -1,
      };
    }
    // Push-up recovery
    const rec = clamp((u - 0.62) / 0.38, 0, 1);
    return {
      hipX: -0.05 * dirLocal,
      hipY: lerp(0.32, 0.74, rec),
      torsoLean: dirLocal * lerp(1.05, 0.32, rec),
      headTilt: 0.2,
      footFX: lerp(-0.35 * dirLocal, 0.22, rec),
      footFY: 0,
      footBX: lerp(-0.62 * dirLocal, -0.26, rec),
      footBY: lerp(0.14, 0, rec),
      handFX: lerp(0.55 * dirLocal, 0.36, rec),
      handFY: lerp(0.06, 0.95, rec),
      handBX: lerp(0.38 * dirLocal, 0.26, rec),
      handBY: lerp(0.12, 0.92, rec),
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 2. SPIKE (contact happens at u = 0! Whip explosively from high contact through follow-through!)
  if (p.action === 'spike') {
    const snap = 1 - Math.pow(1 - clamp(u / 0.62, 0, 1), 2.4);
    // Hitting hand starts fully extended HIGH over the ball at contact (angle +0.92 rad),
    // then drives cleanly forward and down through follow-through (-0.52 rad)
    const lean = lerp(-0.12, 0.34, snap);
    const shX = lerp(-0.02, 0.04, snap) + Math.sin(lean) * ANATOMY.L_TORSO;
    const shY = 0.87 + Math.cos(lean) * ANATOMY.L_TORSO;
    const handAngle = lerp(0.95, -0.52, snap);
    const reach = lerp(0.64, 0.56, snap);
    return {
      hipX: lerp(-0.02, 0.04, snap),
      hipY: 0.87,
      torsoLean: lean,
      headTilt: lerp(0.42, -0.1, snap),
      footFX: lerp(-0.1, 0.28, snap),
      footFY: lerp(0.12, 0.16, snap),
      footBX: lerp(-0.28, -0.06, snap),
      footBY: lerp(0.24, 0.1, snap),
      handFX: shX + Math.cos(handAngle) * reach,
      handFY: shY + Math.sin(handAngle) * reach,
      handBX: lerp(0.32, -0.04, snap),
      handBY: lerp(1.88, 1.14, snap),
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 3. JUMP (airborne bow-and-arrow or descending prep)
  if (!p.grounded || p.action === 'jump') {
    const rising = p.vy > 0.6;
    if (rising) {
      const lift = clamp(p.vy / 6.4, 0, 1);
      return {
        hipX: -0.05,
        hipY: 0.89,
        torsoLean: -0.14 * lift,
        headTilt: 0.48,
        footFX: -0.14 * lift,
        footFY: 0.12 * lift,
        footBX: -0.34 * lift,
        footBY: 0.24 * lift,
        handFX: -0.32,
        handFY: 1.72,
        handBX: 0.34,
        handBY: 1.98,
        elbowBendF: -1,
        elbowBendB: -1,
      };
    }
    return {
      hipX: 0.0,
      hipY: 0.86,
      torsoLean: 0.14,
      headTilt: headTilt,
      footFX: 0.16,
      footFY: 0.03,
      footBX: -0.18,
      footBY: 0.05,
      handFX: 0.24,
      handFY: 1.24,
      handBX: -0.18,
      handBY: 1.18,
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 4. DIG (Straight locked forearm pass platform!)
  if (p.action === 'dig') {
    const extend = Math.sin(u * Math.PI);
    const lean = 0.44 - extend * 0.12;
    const hipY = 0.72 + extend * 0.11;
    const shX = -0.04 + Math.sin(lean) * ANATOMY.L_TORSO;
    const shY = hipY + Math.cos(lean) * ANATOMY.L_TORSO;
    // Near-full 0.64m arm extension angled forward-downward -> crisp straight bump platform!
    const platAng = -0.55 + extend * 0.42;
    const reach = 0.645;
    return {
      hipX: -0.04,
      hipY,
      torsoLean: lean,
      headTilt: 0.26 + extend * 0.22,
      footFX: 0.28,
      footFY: 0,
      footBX: -0.26,
      footBY: 0,
      handFX: shX + Math.cos(platAng) * reach,
      handFY: shY + Math.sin(platAng) * reach,
      handBX: shX + Math.cos(platAng - 0.04) * (reach - 0.03),
      handBY: shY + Math.sin(platAng - 0.04) * (reach - 0.03),
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 5. SET (Overhead cupped-hands loft with natural forward/outward elbows!)
  if (p.action === 'set') {
    const push = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI);
    const lean = 0.04 - push * 0.06;
    const hipY = 0.81 + push * 0.1;
    const shX = Math.sin(lean) * ANATOMY.L_TORSO;
    const shY = hipY + Math.cos(lean) * ANATOMY.L_TORSO;
    return {
      hipX: 0.0,
      hipY,
      torsoLean: lean,
      headTilt: 0.58,
      footFX: 0.18,
      footFY: push * 0.025,
      footBX: -0.2,
      footBY: push * 0.02,
      handFX: shX + 0.24 + push * 0.08,
      handFY: shY + 0.36 + push * 0.24,
      handBX: shX + 0.16 + push * 0.07,
      handBY: shY + 0.38 + push * 0.24,
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 6. LAND (Soft athletic shock absorption)
  if (p.action === 'land') {
    const cushion = Math.sin((1 - u) * Math.PI * 0.5);
    return {
      hipX: -0.05,
      hipY: lerp(0.8, 0.66, cushion),
      torsoLean: lerp(0.24, 0.38, cushion),
      headTilt: headTilt,
      footFX: 0.27,
      footFY: 0,
      footBX: -0.27,
      footBY: 0,
      handFX: 0.34,
      handFY: lerp(0.98, 0.84, cushion),
      handBX: -0.22,
      handBY: lerp(0.94, 0.82, cushion),
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 7. STRIDE (Athletic running / backpedaling cycle)
  if (p.action === 'stride') {
    const speedRatio = clamp(Math.abs(p.vx) / 4.8, 0.15, 1);
    const forwardMove = p.vx * f >= 0;
    const phase = p.stridePhase * (forwardMove ? 1 : -1);
    const s1 = Math.sin(phase);
    const c1 = Math.cos(phase);
    const s2 = Math.sin(phase + Math.PI);
    const c2 = Math.cos(phase + Math.PI);
    const strideLen = 0.4 * speedRatio;
    const liftH = 0.17 * speedRatio;

    // If running into set position, keep hands slightly higher and ready!
    const settingPrep = p.intent === 'set' && state.phase === 'play';

    return {
      hipX: forwardMove ? 0.03 * speedRatio : -0.04 * speedRatio,
      hipY: 0.81 + Math.abs(c1) * 0.045 * speedRatio,
      torsoLean: forwardMove ? 0.18 + 0.22 * speedRatio : 0.12,
      headTilt,
      footFX: s1 * strideLen,
      footFY: Math.max(0, c1 * liftH),
      footBX: s2 * strideLen,
      footBY: Math.max(0, c2 * liftH),
      handFX: settingPrep ? 0.26 : -s1 * 0.32 * speedRatio + 0.14,
      handFY: settingPrep ? 1.46 : 1.06 + Math.abs(s1) * 0.14,
      handBX: settingPrep ? 0.16 : -s2 * 0.32 * speedRatio + 0.06,
      handBY: settingPrep ? 1.48 : 1.04 + Math.abs(s2) * 0.14,
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  // 8. READY (balanced athletic stance with clear partner-intent cues!)
  if (p.intent === 'set' && state.phase === 'play' && state.ball.y > 1.8) {
    // Teammate / setter planted with raised cupped hands: clear "I've got the set!" signal
    return {
      hipX: -0.01,
      hipY: 0.84 + breath,
      torsoLean: 0.08,
      headTilt: Math.max(headTilt, 0.45),
      footFX: 0.19,
      footFY: 0,
      footBX: -0.2,
      footBY: 0,
      handFX: 0.28,
      handFY: 1.64 + breath,
      handBX: 0.2,
      handBY: 1.66 + breath,
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  if (p.intent === 'receive' && state.phase === 'play') {
    // Low athletic receive stance
    return {
      hipX: -0.04,
      hipY: 0.76 + breath,
      torsoLean: 0.32,
      headTilt,
      footFX: 0.25,
      footFY: 0,
      footBX: -0.25,
      footBY: 0,
      handFX: 0.5,
      handFY: 0.92 + breath,
      handBX: 0.44,
      handBY: 0.9 + breath,
      elbowBendF: -1,
      elbowBendB: -1,
    };
  }

  return {
    hipX: -0.02,
    hipY: 0.835 + breath,
    torsoLean: 0.2,
    headTilt,
    footFX: 0.2,
    footFY: 0,
    footBX: -0.22,
    footBY: 0,
    handFX: 0.36,
    handFY: 1.02 + breath,
    handBX: 0.26,
    handBY: 0.99 + breath,
    elbowBendF: -1,
    elbowBendB: -1,
  };
}

export function blendPose(
  curr: PoseTargets,
  target: PoseTargets,
  action: PlayerState['action'],
  dt: number,
): void {
  const rate =
    action === 'spike' || action === 'dig' || action === 'dive'
      ? 24
      : action === 'set' || action === 'jump'
        ? 19
        : 15;
  const t = 1 - Math.exp(-rate * dt);

  curr.hipX = lerp(curr.hipX, target.hipX, t);
  curr.hipY = lerp(curr.hipY, target.hipY, t);
  curr.torsoLean = lerp(curr.torsoLean, target.torsoLean, t);
  curr.headTilt = lerp(curr.headTilt, target.headTilt, t);
  curr.footFX = lerp(curr.footFX, target.footFX, t);
  curr.footFY = lerp(curr.footFY, target.footFY, t);
  curr.footBX = lerp(curr.footBX, target.footBX, t);
  curr.footBY = lerp(curr.footBY, target.footBY, t);
  curr.handFX = lerp(curr.handFX, target.handFX, t);
  curr.handFY = lerp(curr.handFY, target.handFY, t);
  curr.handBX = lerp(curr.handBX, target.handBX, t);
  curr.handBY = lerp(curr.handBY, target.handBY, t);
  curr.elbowBendF = target.elbowBendF;
  curr.elbowBendB = target.elbowBendB;
}

export function solveSkeleton(
  worldX: number,
  worldY: number,
  facing: 1 | -1,
  pose: PoseTargets,
): SolvedSkeleton {
  const f = facing;
  const toWorld = (lx: number, ly: number): Vec2 => ({
    x: worldX + lx * f,
    y: worldY + ly,
  });

  const hip = toWorld(pose.hipX, pose.hipY);
  const shLocalX = pose.hipX + Math.sin(pose.torsoLean) * ANATOMY.L_TORSO;
  const shLocalY = pose.hipY + Math.cos(pose.torsoLean) * ANATOMY.L_TORSO;
  const shoulder = toWorld(shLocalX, shLocalY);

  const headAngle = pose.torsoLean * 0.55 - pose.headTilt * 0.32;
  const head = toWorld(
    shLocalX + Math.sin(headAngle) * ANATOMY.L_NECK,
    shLocalY + Math.cos(headAngle) * ANATOMY.L_NECK,
  );

  // Knees bend forward (+facing direction).
  // In local coords (+x forward, +y up), vector hip -> foot points roughly down (0, -1).
  // Left-perp of (0, -1) is (+1, 0) = forward! So bendDir = +1 in local space!
  const solveLocal = (
    rootL: Vec2,
    targetL: Vec2,
    l1: number,
    l2: number,
    bendLocal: 1 | -1,
  ): { mid: Vec2; end: Vec2 } => {
    const res = solveTwoBone(rootL, targetL, l1, l2, bendLocal);
    return {
      mid: toWorld(res.mid.x, res.mid.y),
      end: toWorld(res.end.x, res.end.y),
    };
  };

  const hipL: Vec2 = { x: pose.hipX, y: pose.hipY };
  const shL: Vec2 = { x: shLocalX, y: shLocalY };

  const legF = solveLocal(
    hipL,
    { x: pose.footFX, y: pose.footFY },
    ANATOMY.L_THIGH,
    ANATOMY.L_SHIN,
    1,
  );
  const legB = solveLocal(
    hipL,
    { x: pose.footBX, y: pose.footBY },
    ANATOMY.L_THIGH,
    ANATOMY.L_SHIN,
    1,
  );
  const armF = solveLocal(
    shL,
    { x: pose.handFX, y: pose.handFY },
    ANATOMY.L_UPPER_ARM,
    ANATOMY.L_FOREARM,
    pose.elbowBendF,
  );
  const armB = solveLocal(
    shL,
    { x: pose.handBX, y: pose.handBY },
    ANATOMY.L_UPPER_ARM,
    ANATOMY.L_FOREARM,
    pose.elbowBendB,
  );

  return {
    hip,
    shoulder,
    head,
    kneeF: legF.mid,
    footF: legF.end,
    kneeB: legB.mid,
    footB: legB.end,
    elbowF: armF.mid,
    handF: armF.end,
    elbowB: armB.mid,
    handB: armB.end,
    torsoLean: pose.torsoLean,
    headTilt: pose.headTilt,
  };
}
