import { MathUtils, Vector3 } from 'three';
import {
  BACKBOARD_BOTTOM_Y,
  BACKBOARD_HEIGHT,
  BACKBOARD_WIDTH,
  BACKBOARD_Z,
  BALL_RADIUS,
  COURT_WIDTH,
  COURT_Z_MAX,
  COURT_Z_MIN,
  GRAVITY,
  HOOP_CENTER,
  NET_HEIGHT,
  RIM_RADIUS,
  RIM_TUBE_RADIUS,
  RIM_Y,
} from './constants';
import type { AnimatedNet } from './court';

export type MakeType = 'swish' | 'rim' | 'bank';

export interface BallFlightState {
  pos: Vector3;
  vel: Vector3;
  angVel: Vector3;
  hitRim: boolean;
  hitBackboard: boolean;
  wasAboveRim: boolean;
  scored: boolean;
  makeType: MakeType | null;
  bounces: number;
  flightTime: number;
  /** If heavily contested, defender tips the ball shortly after release */
  pendingDeflection: boolean;
  deflected: boolean;
  deflectionTime: number;
}

/**
 * Computes the exact parabolic launch velocity from `from` to `target`
 * so the ball descends into the hoop at a graceful `entryAngleDeg` (~49°).
 */
export function solveIdealShotVelocity(
  from: Vector3,
  target: Vector3 = HOOP_CENTER,
  entryAngleDeg = 49
): Vector3 {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const horizDist = Math.hypot(dx, dz);
  const dy = target.y - from.y;
  const g = Math.abs(GRAVITY);

  // Entry slope tan(entryAngle) = -vy_end / v_horiz
  // Using kinematics: vy0 = (dy + 0.5*g*T^2)/T, vy_end = vy0 - g*T = (dy - 0.5*g*T^2)/T
  // Therefore tan(entryAngle) = (0.5*g*T^2 - dy) / horizDist
  // => 0.5*g*T^2 = horizDist * tan(entryAngle) + dy
  const tanEntry = Math.tan(MathUtils.degToRad(entryAngleDeg));
  const halfGT2 = Math.max(0.85, horizDist * tanEntry + dy);
  const T = Math.sqrt((2 * halfGT2) / g);

  const vx = dx / T;
  const vz = dz / T;
  const vy = (dy + 0.5 * g * T * T) / T;

  return new Vector3(vx, vy, vz);
}

export interface ShotInput {
  from: Vector3;
  /** Normalized upward power signal where ~1.0 is the natural sweet spot */
  powerSignal: number;
  /** Normalized horizontal aim offset (-1 left .. +1 right) */
  aimX: number;
  /** 0 = wide open, 1 = smothered by defender */
  contestLevel: number;
  /** Preview mode skips random contest perturbation so trajectory dots remain steady */
  isPreview?: boolean;
}

export interface ShotSolution {
  velocity: Vector3;
  angularVelocity: Vector3;
  willDeflect: boolean;
}

/**
 * Translates a PaperToss-inspired swipe/drag gesture + defensive contest level
 * into a 3D launch velocity and crisp backspin angular velocity.
 */
export function computeShotFromGesture(input: ShotInput): ShotSolution {
  const { from, powerSignal, aimX, contestLevel, isPreview = false } = input;

  // Direction from shooter to hoop in XZ plane
  const toHoopX = HOOP_CENTER.x - from.x;
  const toHoopZ = HOOP_CENTER.z - from.z;
  const horizLen = Math.hypot(toHoopX, toHoopZ) || 1;
  const fwdX = toHoopX / horizLen;
  const fwdZ = toHoopZ / horizLen;
  // Perpendicular right vector in XZ plane: (fwd x up) = (-fwdZ, 0, fwdX)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  // Lateral aim target offset (allows natural bank shots off the wing or misses if crooked)
  const lateralScale = 1.05 + contestLevel * 0.35;
  const lateralOffset = aimX * lateralScale;

  // Map powerSignal around 1.0:
  // When open, a gentle touch curve around 1.0 rewards clean rhythm.
  // When contested, the make window narrows noticeably.
  const rawDelta = powerSignal - 1.0;
  const softness = MathUtils.lerp(1.26, 0.92, contestLevel);
  const shapedDelta =
    Math.sign(rawDelta) * Math.pow(Math.abs(rawDelta), softness);

  // Depth offset along shooter-to-hoop ray (in meters)
  const depthScale = 2.05;
  const depthOffset = MathUtils.clamp(shapedDelta * depthScale, -1.65, 1.85);

  const target = new Vector3(
    HOOP_CENTER.x + fwdX * depthOffset + rightX * lateralOffset,
    HOOP_CENTER.y,
    HOOP_CENTER.z + fwdZ * depthOffset + rightZ * lateralOffset
  );

  // Higher contest forces a rushed, slightly flatter or altered release
  let entryAngle = MathUtils.clamp(
    49.5 + shapedDelta * 4.5,
    43,
    55
  );

  let willDeflect = false;
  if (!isPreview && contestLevel > 0.42) {
    const pressure = (contestLevel - 0.42) / 0.58; // 0..1
    // Contest pressure adds realistic release variance
    const lateralJitter = (Math.random() - 0.5) * 0.72 * pressure;
    const depthJitter = (Math.random() - 0.42) * 0.85 * pressure;
    target.x += rightX * lateralJitter + fwdX * depthJitter;
    target.z += rightZ * lateralJitter + fwdZ * depthJitter;
    entryAngle += (Math.random() - 0.5) * 6 * pressure;

    // Heavily smothered shot right in a defender's chest risks a fingertip deflection
    if (contestLevel > 0.76 && Math.random() < (contestLevel - 0.7) * 2.1) {
      willDeflect = true;
    }
  }

  const velocity = solveIdealShotVelocity(from, target, entryAngle);

  // Authentic backspin axis perpendicular to shot direction
  const backspinSpeed = 10.5 + Math.max(0, powerSignal) * 3.5;
  const angularVelocity = new Vector3(
    -rightX * backspinSpeed,
    0,
    -rightZ * backspinSpeed
  );

  return { velocity, angularVelocity, willDeflect };
}

export interface StepResult {
  justScored: MakeType | null;
  justDeflected: boolean;
  rimHitImpulse: number;
  floorBounce: boolean;
}

/**
 * Advances basketball flight with 8 sub-steps per frame for rock-solid rim torus,
 * backboard bank-shot, and floor collisions.
 */
export function stepBallPhysics(
  state: BallFlightState,
  dt: number,
  net: AnimatedNet,
  defenderHandPos?: Vector3
): StepResult {
  const result: StepResult = {
    justScored: null,
    justDeflected: false,
    rimHitImpulse: 0,
    floorBounce: false,
  };

  const subSteps = 8;
  const subDt = Math.min(dt, 0.035) / subSteps;

  for (let i = 0; i < subSteps; i++) {
    const prevY = state.pos.y;
    state.flightTime += subDt;

    // Check scheduled fingertip contest deflection near release apex
    if (
      state.pendingDeflection &&
      !state.deflected &&
      state.flightTime >= state.deflectionTime
    ) {
      state.deflected = true;
      state.pendingDeflection = false;
      // Subtle realistic fingertip deflection alters trajectory & slows forward pace
      const sideSign = Math.random() > 0.5 ? 1 : -1;
      state.vel.x += sideSign * (1.1 + Math.random() * 0.7);
      state.vel.y = Math.max(2.1, state.vel.y * 0.72);
      state.vel.z *= 0.78;
      state.angVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
      if (defenderHandPos) {
        // Nudge ball slightly from defender's hand plane
        state.pos.y = Math.max(state.pos.y, defenderHandPos.y - 0.05);
      }
      result.justDeflected = true;
    }

    // Pure ballistic gravity (exact match with solveIdealShotVelocity and aim preview arc)
    state.vel.y += GRAVITY * subDt;

    // Integrate position
    state.pos.addScaledVector(state.vel, subDt);

    // Track whether the ball rose above the rim plane
    if (state.pos.y > RIM_Y + 0.06) {
      state.wasAboveRim = true;
    }

    // 1. Backboard collision (front face at z = BACKBOARD_Z)
    const halfW = BACKBOARD_WIDTH * 0.5 + BALL_RADIUS * 0.4;
    const boardTopY = BACKBOARD_BOTTOM_Y + BACKBOARD_HEIGHT;
    if (
      Math.abs(state.pos.x) <= halfW &&
      state.pos.y >= BACKBOARD_BOTTOM_Y - BALL_RADIUS * 0.3 &&
      state.pos.y <= boardTopY + BALL_RADIUS * 0.3
    ) {
      const frontLimit = BACKBOARD_Z + BALL_RADIUS;
      if (state.pos.z < frontLimit && state.pos.z > BACKBOARD_Z - 0.28 && state.vel.z < 0) {
        state.pos.z = frontLimit;
        state.vel.z = -state.vel.z * 0.62;
        // Backspin friction slows ball slightly downward into soft bank-shot drop
        state.vel.x *= 0.84;
        state.vel.y *= 0.86;
        state.angVel.multiplyScalar(0.65);
        state.hitBackboard = true;
      }
    }

    // 2. Rim mount bracket collision (between backboard and back of rim)
    if (
      Math.abs(state.pos.x) < 0.1 + BALL_RADIUS &&
      state.pos.z < -RIM_RADIUS &&
      state.pos.z > BACKBOARD_Z &&
      Math.abs(state.pos.y - (RIM_Y - 0.02)) < 0.05 + BALL_RADIUS
    ) {
      if (state.vel.y < 0 && state.pos.y > RIM_Y - 0.02) {
        state.pos.y = RIM_Y - 0.02 + 0.05 + BALL_RADIUS;
        state.vel.y = Math.abs(state.vel.y) * 0.5;
        state.vel.z += 0.6;
        state.hitRim = true;
      }
    }

    // 3. True 3D Rim Torus collision (centered at (0, RIM_Y, 0))
    const horizR = Math.hypot(state.pos.x, state.pos.z);
    if (
      Math.abs(state.pos.y - RIM_Y) < BALL_RADIUS + RIM_TUBE_RADIUS + 0.08 &&
      horizR < RIM_RADIUS + BALL_RADIUS + RIM_TUBE_RADIUS + 0.08
    ) {
      const dirX = horizR > 0.0001 ? state.pos.x / horizR : 1;
      const dirZ = horizR > 0.0001 ? state.pos.z / horizR : 0;

      // Closest point on rim centerline ring
      const cx = dirX * RIM_RADIUS;
      const cy = RIM_Y;
      const cz = dirZ * RIM_RADIUS;

      const nx = state.pos.x - cx;
      const ny = state.pos.y - cy;
      const nz = state.pos.z - cz;
      const dist = Math.hypot(nx, ny, nz);
      const minDist = BALL_RADIUS + RIM_TUBE_RADIUS;

      if (dist < minDist && dist > 0.00001) {
        const inv = 1 / dist;
        const unx = nx * inv;
        const uny = ny * inv;
        const unz = nz * inv;

        // Separate penetration
        state.pos.x = cx + unx * minDist;
        state.pos.y = cy + uny * minDist;
        state.pos.z = cz + unz * minDist;

        const vn = state.vel.x * unx + state.vel.y * uny + state.vel.z * unz;
        if (vn < 0) {
          // Soft-touch rim restitution allows satisfying shooter's rolls
          const restitution = 0.54;
          const j = -(1 + restitution) * vn;
          state.vel.x += j * unx;
          state.vel.y += j * uny;
          state.vel.z += j * unz;

          // Tangential friction dampens wild pinball kicks
          state.vel.multiplyScalar(0.92);
          state.angVel.multiplyScalar(0.72);
          state.hitRim = true;
          result.rimHitImpulse = Math.max(result.rimHitImpulse, Math.abs(vn));
        }
      }
    }

    // 4. Net interaction & make detection
    if (
      state.pos.y <= RIM_Y &&
      state.pos.y >= RIM_Y - NET_HEIGHT - 0.08 &&
      horizR < RIM_RADIUS + 0.08
    ) {
      net.applyBallImpulse(state.pos, state.vel, state.scored ? 1.15 : 0.7);
      // Gentle net drag slows the falling ball realistically after swishing through
      if (state.scored) {
        state.vel.x *= 1 - 3.6 * subDt;
        state.vel.z *= 1 - 3.6 * subDt;
      }
    }

    // Detect clean crossing downward through rim plane inside the cylinder
    const scorePlaneY = RIM_Y - 0.05;
    if (
      !state.scored &&
      state.wasAboveRim &&
      prevY >= scorePlaneY &&
      state.pos.y < scorePlaneY &&
      state.vel.y < -0.2 &&
      horizR < RIM_RADIUS - 0.015
    ) {
      state.scored = true;
      const makeType: MakeType = state.hitBackboard
        ? 'bank'
        : state.hitRim
          ? 'rim'
          : 'swish';
      state.makeType = makeType;
      result.justScored = makeType;
      net.triggerSwish(state.vel);
    }

    // 5. Hardwood floor collision
    if (state.pos.y <= BALL_RADIUS) {
      state.pos.y = BALL_RADIUS;
      if (state.vel.y < -0.55) {
        state.vel.y = -state.vel.y * 0.72;
        state.vel.x *= 0.88;
        state.vel.z *= 0.88;
        state.angVel.set(state.vel.z / BALL_RADIUS, 0, -state.vel.x / BALL_RADIUS);
        state.bounces += 1;
        result.floorBounce = true;
      } else {
        state.vel.y = 0;
        state.vel.x *= 1 - 2.4 * subDt;
        state.vel.z *= 1 - 2.4 * subDt;
        state.angVel.set(state.vel.z / BALL_RADIUS, 0, -state.vel.x / BALL_RADIUS);
      }
    }

    // Keep ball within reasonable bounds near the court slab
    const maxX = COURT_WIDTH * 0.56;
    if (Math.abs(state.pos.x) > maxX) {
      state.pos.x = Math.sign(state.pos.x) * maxX;
      state.vel.x *= -0.5;
    }
    if (state.pos.z < COURT_Z_MIN - 0.8) {
      state.pos.z = COURT_Z_MIN - 0.8;
      state.vel.z *= -0.5;
    } else if (state.pos.z > COURT_Z_MAX + 1.2) {
      state.pos.z = COURT_Z_MAX + 1.2;
      state.vel.z *= -0.5;
    }
  }

  return result;
}
