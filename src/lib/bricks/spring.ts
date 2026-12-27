export interface SpringState {
  value: number;
  velocity: number;
  target: number;
}

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

export function createSpring(initial = 0): SpringState {
  return { value: initial, velocity: 0, target: initial };
}

/**
 * Frame-rate independent damped harmonic oscillator using fixed 240Hz sub-stepping.
 * Returns true if the spring is still in motion.
 */
export function stepSpring(
  s: SpringState,
  dt: number,
  config: SpringConfig,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion) {
    const moved = Math.abs(s.target - s.value) > 1e-5;
    s.value = s.target;
    s.velocity = 0;
    return moved;
  }

  const clampedDt = Math.min(dt, 0.05);
  const subStep = 1 / 240;
  let remaining = clampedDt;

  while (remaining > 1e-6) {
    const step = remaining > subStep ? subStep : remaining;
    const force = (s.target - s.value) * config.stiffness;
    const damp = -s.velocity * config.damping;
    s.velocity += (force + damp) * step;
    s.value += s.velocity * step;
    remaining -= step;
  }

  if (Math.abs(s.target - s.value) < 1e-4 && Math.abs(s.velocity) < 1e-4) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  return true;
}
