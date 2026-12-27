/** Units are metres and seconds. The baseline is z = 0 and the court runs toward +z. */
export const G = 9.81;

export const BALL_R = 0.135;

export const RIM = { x: 0, y: 3.05, z: 1.6, r: 0.262, tube: 0.017 };
export const NET_LENGTH = 0.44;
export const BOARD = { z: 1.17, depth: 0.045, halfW: 0.91, y0: 2.88, y1: 3.95 };
/** The steel bracket between the glass and the back of the ring. */
export const NECK = { halfW: 0.08, y0: RIM.y - 0.035, y1: RIM.y + 0.015, z1: RIM.z - RIM.r };

/** The wooden slab the court is laid on, and how high it sits above the page. */
export const SLAB = { x: 7.15, z0: -1.15, z1: 9.85, height: 0.16 };

export const ARC_R = 5.72;

export interface Spot {
  x: number;
  z: number;
}

/** Four out: top of the key, both wings, and one corner. */
export const SPOTS: Spot[] = [
  { x: 0.5, z: 7.85 },
  { x: -4.6, z: 5.5 },
  { x: 4.7, z: 5.3 },
  { x: -5.8, z: 1.85 },
];

/** Floor height under a point: the court, or the page around it. */
export const groundAt = (x: number, z: number) =>
  Math.abs(x) < SLAB.x && z > SLAB.z0 && z < SLAB.z1 ? 0 : -SLAB.height;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent easing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const angleDelta = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
export const flat = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
