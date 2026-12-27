import { Vector3 } from 'three';
import { BALL_R, BOARD, G, NET_LENGTH, RIM, clamp, groundAt } from './constants';

export interface BallBody {
  p: Vector3;
  v: Vector3;
  /** Angular velocity, rad/s, world axes. */
  w: Vector3;
}

export const STEP = 1 / 240;

/** A hollow ball: how much of the slip at a contact friction can remove. */
const INERTIA = (2 / 3) * BALL_R * BALL_R;
const GRIP = 1 / (1 + (BALL_R * BALL_R) / INERTIA);

const n = new Vector3();
const arm = new Vector3();
const slip = new Vector3();

/** Bounce off a surface with normal `n`, trading spin for speed through friction. */
function bounce(ball: BallBody, restitution: number, friction: number) {
  const into = ball.v.dot(n);
  if (into >= 0) return;
  const push = -(1 + restitution) * into;
  ball.v.addScaledVector(n, push);

  arm.copy(n).multiplyScalar(-BALL_R);
  slip.crossVectors(ball.w, arm).add(ball.v);
  slip.addScaledVector(n, -slip.dot(n));
  const speed = slip.length();
  if (speed > 1e-5) {
    slip.multiplyScalar(-Math.min(speed * GRIP, friction * push) / speed);
    ball.v.add(slip);
    ball.w.add(arm.cross(slip).divideScalar(INERTIA));
  }
}

/** Advance the free ball one fixed step against floor, rim, backboard, and net. True on the step it drops through. */
export function stepBall(ball: BallBody): boolean {
  const { p, v, w } = ball;
  const dt = STEP;
  const yBefore = p.y;

  // Exact for constant gravity, so a solved shot lands where it was aimed.
  p.addScaledVector(v, dt);
  p.y -= 0.5 * G * dt * dt;
  v.y -= G * dt;

  const floor = groundAt(p.x, p.z);
  if (p.y < floor + BALL_R) {
    n.set(0, 1, 0);
    p.y = floor + BALL_R;
    const settled = v.y > -0.45;
    bounce(ball, settled ? 0 : 0.74, 0.55);
    if (settled) {
      const drag = Math.exp(-(floor < 0 ? 3.5 : 0.7) * dt);
      v.x *= drag;
      v.z *= drag;
    }
  }

  // Backboard: closest point on a thin box.
  n.set(
    p.x - clamp(p.x, -BOARD.halfW, BOARD.halfW),
    p.y - clamp(p.y, BOARD.y0, BOARD.y1),
    p.z - clamp(p.z, BOARD.z - BOARD.depth, BOARD.z),
  );
  let d = n.length();
  if (d < BALL_R) {
    if (d < 1e-6) n.set(0, 0, v.z > 0 ? -1 : 1);
    else n.divideScalar(d);
    p.addScaledVector(n, BALL_R - d);
    bounce(ball, 0.68, 0.3);
  }

  // Rim: closest point on the ring.
  const dx = p.x - RIM.x;
  const dz = p.z - RIM.z;
  const radial = Math.hypot(dx, dz);
  const reach = BALL_R + RIM.tube;
  if (Math.abs(p.y - RIM.y) < reach && radial > 1e-5) {
    n.set(dx - (dx / radial) * RIM.r, p.y - RIM.y, dz - (dz / radial) * RIM.r);
    d = n.length();
    if (d < reach && d > 1e-6) {
      n.divideScalar(d);
      p.addScaledVector(n, reach - d);
      bounce(ball, 0.5, 0.35);
    }
  }

  // Through the ring from above. The net then gathers the ball and lets it drop.
  if (radial > RIM.r || v.y > 0) return false;
  if (p.y < RIM.y && p.y > RIM.y - NET_LENGTH) {
    const hold = Math.exp(-16 * dt);
    v.x *= hold;
    v.z *= hold;
    // The weave narrows, so the ball is squeezed toward the middle on the way down.
    const depth = (RIM.y - p.y) / NET_LENGTH;
    const room = (RIM.r - BALL_R) * (1 - 0.8 * depth);
    if (radial > room) {
      const squeeze = (1 - room / radial) * (1 - Math.exp(-22 * dt));
      p.x -= dx * squeeze;
      p.z -= dz * squeeze;
    }
    if (v.y < -2.4) v.y += (-2.4 - v.y) * (1 - Math.exp(-11 * dt));
    w.multiplyScalar(Math.exp(-2 * dt));
  }
  return yBefore >= RIM.y - 0.06 && p.y < RIM.y - 0.06;
}

/** Launch velocity from `from` that falls through `to`, peaking `rise` above it. Returns flight time. */
export function solveArc(from: Vector3, to: Vector3, rise: number, out: Vector3): number {
  const apex = Math.max(from.y, to.y) + rise;
  const vy = Math.sqrt(2 * G * (apex - from.y));
  const time = vy / G + Math.sqrt((2 * (apex - to.y)) / G);
  out.set((to.x - from.x) / time, vy, (to.z - from.z) / time);
  return time;
}

/** Launch velocity that reaches `to` in exactly `time`. */
export function solveTimed(from: Vector3, to: Vector3, time: number, out: Vector3) {
  out.subVectors(to, from).divideScalar(time);
  out.y += 0.5 * G * time;
}
