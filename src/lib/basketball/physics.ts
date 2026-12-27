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

export interface BallFlightState {
  pos: Vector3;
  vel: Vector3;
  angVel: Vector3;
  wasAboveRim: boolean;
  scored: boolean;
  bounces: number;
  flightTime: number;
  deflected: boolean;
  rimStallTime: number;
}

export interface ShotInput {
  from: Vector3;
  powerSignal: number;
  aimX: number;
  contestLevel: number;
}

export interface ShotSolution {
  velocity: Vector3;
  angularVelocity: Vector3;
}

export interface StepResult {
  justScored: boolean;
  floorBounce: boolean;
}

const _target = new Vector3();

function solveIdealShotVelocity(
  from: Vector3,
  target: Vector3,
  entryAngleDeg: number,
  out: Vector3
): Vector3 {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const horizDist = Math.hypot(dx, dz);
  const dy = target.y - from.y;
  const g = Math.abs(GRAVITY);

  const tanEntry = Math.tan(MathUtils.degToRad(entryAngleDeg));
  const halfGT2 = Math.max(0.85, horizDist * tanEntry + dy);
  const T = Math.sqrt((2 * halfGT2) / g);

  return out.set(dx / T, (dy + 0.5 * g * T * T) / T, dz / T);
}

export function computeShotFromGesture(
  input: ShotInput,
  out: ShotSolution
): ShotSolution {
  const { from, powerSignal, aimX, contestLevel } = input;

  const toHoopX = HOOP_CENTER.x - from.x;
  const toHoopZ = HOOP_CENTER.z - from.z;
  const horizLen = Math.hypot(toHoopX, toHoopZ) || 1;
  const fwdX = toHoopX / horizLen;
  const fwdZ = toHoopZ / horizLen;
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const lateralOffset = aimX * (1.05 + contestLevel * 0.35);
  const rawDelta = powerSignal - 1.0;
  const softness = MathUtils.lerp(1.26, 0.92, contestLevel);
  const shapedDelta = Math.sign(rawDelta) * Math.pow(Math.abs(rawDelta), softness);
  const depthOffset = MathUtils.clamp(shapedDelta * 2.05, -1.65, 1.85);

  _target.set(
    HOOP_CENTER.x + fwdX * depthOffset + rightX * lateralOffset,
    HOOP_CENTER.y,
    HOOP_CENTER.z + fwdZ * depthOffset + rightZ * lateralOffset
  );

  let entryAngle = MathUtils.clamp(49.5 + shapedDelta * 4.5, 43, 55);

  if (contestLevel > 0.42) {
    const pressure = (contestLevel - 0.42) / 0.58;
    const lateralJitter = (Math.random() - 0.5) * 0.72 * pressure;
    const depthJitter = (Math.random() - 0.42) * 0.85 * pressure;
    _target.x += rightX * lateralJitter + fwdX * depthJitter;
    _target.z += rightZ * lateralJitter + fwdZ * depthJitter;
    entryAngle -= pressure * 4.5 + (Math.random() - 0.5) * 4 * pressure;
  }

  solveIdealShotVelocity(from, _target, entryAngle, out.velocity);

  // Positive rotation around +right gives authentic backspin
  const backspinSpeed = 10.5 + Math.max(0, powerSignal) * 3.5;
  out.angularVelocity.set(rightX * backspinSpeed, 0, rightZ * backspinSpeed);

  return out;
}

export function stepBallPhysics(
  state: BallFlightState,
  dt: number,
  net: AnimatedNet,
  out: StepResult,
  defenderHandPos?: Vector3
): StepResult {
  out.justScored = false;
  out.floorBounce = false;

  const subSteps = 4;
  const subDt = Math.min(dt, 0.035) / subSteps;
  const halfBoardW = BACKBOARD_WIDTH * 0.5;
  const boardTopY = BACKBOARD_BOTTOM_Y + BACKBOARD_HEIGHT;
  const boardBackZ = BACKBOARD_Z - 0.036;
  const scorePlaneY = RIM_Y - 0.05;
  const makeRadius = RIM_RADIUS - BALL_RADIUS * 0.35;
  const deflectDistSq = (BALL_RADIUS + 0.14) * (BALL_RADIUS + 0.14);

  for (let i = 0; i < subSteps; i++) {
    const prevY = state.pos.y;
    state.flightTime += subDt;

    state.vel.y += GRAVITY * subDt;
    state.pos.addScaledVector(state.vel, subDt);

    if (state.pos.y > RIM_Y + 0.06) {
      state.wasAboveRim = true;
    }

    // 1. Real 3D proximity check against contesting defender's raised hand
    if (
      !state.deflected &&
      defenderHandPos &&
      state.flightTime < 0.45 &&
      state.pos.distanceToSquared(defenderHandPos) < deflectDistSq
    ) {
      state.deflected = true;
      const dx = state.pos.x - defenderHandPos.x;
      const sideSign = dx >= 0 ? 1 : -1;
      state.vel.x += sideSign * (1.15 + Math.random() * 0.55);
      state.vel.y = Math.max(2.0, state.vel.y * 0.72);
      state.vel.z *= 0.76;
      state.angVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
    }

    // 2. Full backboard AABB collision (both front and back faces + edges)
    const cx = MathUtils.clamp(state.pos.x, -halfBoardW, halfBoardW);
    const cy = MathUtils.clamp(state.pos.y, BACKBOARD_BOTTOM_Y, boardTopY);
    const cz = MathUtils.clamp(state.pos.z, boardBackZ, BACKBOARD_Z);
    const bx = state.pos.x - cx;
    const by = state.pos.y - cy;
    const bz = state.pos.z - cz;
    const bDistSq = bx * bx + by * by + bz * bz;

    if (bDistSq < BALL_RADIUS * BALL_RADIUS) {
      let nx = 0;
      let ny = 0;
      let nz = state.vel.z <= 0 ? 1 : -1;
      if (bDistSq > 1e-8) {
        const bDist = Math.sqrt(bDistSq);
        nx = bx / bDist;
        ny = by / bDist;
        nz = bz / bDist;
        state.pos.set(
          cx + nx * BALL_RADIUS,
          cy + ny * BALL_RADIUS,
          cz + nz * BALL_RADIUS
        );
      } else {
        state.pos.z = nz > 0 ? BACKBOARD_Z + BALL_RADIUS : boardBackZ - BALL_RADIUS;
      }

      const vn = state.vel.x * nx + state.vel.y * ny + state.vel.z * nz;
      if (vn < 0) {
        const j = -1.62 * vn;
        state.vel.x = (state.vel.x + j * nx) * 0.88;
        state.vel.y = (state.vel.y + j * ny) * 0.88;
        state.vel.z += j * nz;
        state.angVel.multiplyScalar(0.65);
      }
    }

    // 3. Rim mount bracket collision
    if (
      Math.abs(state.pos.x) < 0.1 + BALL_RADIUS &&
      state.pos.z < -RIM_RADIUS &&
      state.pos.z > BACKBOARD_Z &&
      Math.abs(state.pos.y - (RIM_Y - 0.02)) < 0.05 + BALL_RADIUS &&
      state.vel.y < 0 &&
      state.pos.y > RIM_Y - 0.02
    ) {
      state.pos.y = RIM_Y + 0.03 + BALL_RADIUS;
      state.vel.y = Math.abs(state.vel.y) * 0.5;
      state.vel.z += 0.6;
    }

    // 4. 3D Rim torus collision
    const horizR = Math.hypot(state.pos.x, state.pos.z);
    const nearRim =
      Math.abs(state.pos.y - RIM_Y) < BALL_RADIUS + RIM_TUBE_RADIUS + 0.08 &&
      horizR < RIM_RADIUS + BALL_RADIUS + RIM_TUBE_RADIUS + 0.08;

    if (nearRim) {
      const dirX = horizR > 0.0001 ? state.pos.x / horizR : 1;
      const dirZ = horizR > 0.0001 ? state.pos.z / horizR : 0;
      const rcx = dirX * RIM_RADIUS;
      const rcz = dirZ * RIM_RADIUS;

      const nx = state.pos.x - rcx;
      const ny = state.pos.y - RIM_Y;
      const nz = state.pos.z - rcz;
      const dist = Math.hypot(nx, ny, nz);
      const minDist = BALL_RADIUS + RIM_TUBE_RADIUS;

      if (dist < minDist && dist > 0.00001) {
        const inv = 1 / dist;
        const unx = nx * inv;
        const uny = ny * inv;
        const unz = nz * inv;

        state.pos.set(
          rcx + unx * minDist,
          RIM_Y + uny * minDist,
          rcz + unz * minDist
        );

        const vn = state.vel.x * unx + state.vel.y * uny + state.vel.z * unz;
        if (vn < 0) {
          const j = -1.54 * vn;
          state.vel.x = (state.vel.x + j * unx) * 0.92;
          state.vel.y = (state.vel.y + j * uny) * 0.92;
          state.vel.z = (state.vel.z + j * unz) * 0.92;
          state.angVel.multiplyScalar(0.72);
        }
      }

      // Rim-top stall nudge so a ball never balances or micro-bounces forever
      if (Math.abs(state.vel.y) < 0.4 && Math.hypot(state.vel.x, state.vel.z) < 0.25) {
        state.rimStallTime += subDt;
        if (state.rimStallTime > 0.35) {
          const side = horizR < RIM_RADIUS ? -1 : 1;
          state.vel.x += dirX * side * 0.65;
          state.vel.z += dirZ * side * 0.65;
          state.rimStallTime = 0;
        }
      } else {
        state.rimStallTime = 0;
      }
    } else {
      state.rimStallTime = 0;
    }

    // 5. Net position projection & gentle drag
    if (
      state.pos.y <= RIM_Y &&
      state.pos.y >= RIM_Y - NET_HEIGHT - 0.08 &&
      horizR < RIM_RADIUS + 0.08
    ) {
      net.projectBallContact(state.pos, state.vel);
      if (state.scored) {
        state.vel.x *= 1 - 3.6 * subDt;
        state.vel.z *= 1 - 3.6 * subDt;
      }
    }

    // 6. Tightened make detection inside rim cylinder
    if (
      !state.scored &&
      state.wasAboveRim &&
      prevY >= scorePlaneY &&
      state.pos.y < scorePlaneY &&
      state.vel.y < -0.2 &&
      horizR < makeRadius
    ) {
      state.scored = true;
      out.justScored = true;
      net.scheduleSwish(state.vel);
    }

    // 7. Hardwood floor collision
    if (state.pos.y <= BALL_RADIUS) {
      state.pos.y = BALL_RADIUS;
      if (state.vel.y < -0.55) {
        state.vel.y = -state.vel.y * 0.72;
        state.vel.x *= 0.88;
        state.vel.z *= 0.88;
        state.angVel.set(state.vel.z / BALL_RADIUS, 0, -state.vel.x / BALL_RADIUS);
        state.bounces += 1;
        out.floorBounce = true;
      } else {
        state.vel.y = 0;
        state.vel.x *= 1 - 2.4 * subDt;
        state.vel.z *= 1 - 2.4 * subDt;
        state.angVel.set(state.vel.z / BALL_RADIUS, 0, -state.vel.x / BALL_RADIUS);
      }
    }

    // Court slab bounds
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

  return out;
}
