import { PerspectiveCamera, Vector3 } from 'three';
import { BOARD, RIM, SLAB, SPOTS, clamp, ease, lerp } from './constants';

/** Everything that must stay in frame, whichever way the camera faces. */
const SUBJECTS: Vector3[] = [
  ...SPOTS.flatMap(({ x, z }) => [
    new Vector3(x - 0.45, 0, z + 0.2),
    new Vector3(x + 0.45, 0, z + 0.2),
    new Vector3(x - 0.3, 2.05, z),
    new Vector3(x + 0.3, 2.05, z),
    // The top of a shot from here.
    new Vector3((x + RIM.x) / 2, 4.85, (z + RIM.z) / 2),
  ]),
  new Vector3(-BOARD.halfW, BOARD.y1, BOARD.z),
  new Vector3(BOARD.halfW, BOARD.y1, BOARD.z),
];
const CORNERS = [SLAB.z0, SLAB.z1].flatMap((z) => [
  new Vector3(-SLAB.x, 0, z),
  new Vector3(SLAB.x, 0, z),
]);

const f = new Vector3();
const r = new Vector3();
const u = new Vector3();
const eye = new Vector3();
const span = { lo: 0, hi: 0 };

/**
 * Orbits to sit behind whoever has the ball. The position is solved from the angle,
 * so all four players and the hoop stay framed at every moment of the swing.
 */
export class CourtCamera extends PerspectiveCamera {
  private yaw: number;
  private spin = 0;
  private push = 0;

  constructor(private readonly calm: boolean) {
    super(30, 1, 1, 90);
    this.yaw = this.yawFor(0);
  }

  /** 0 on a wide screen, 1 on a phone held upright, where a wider lens brings the ball-handler closer. */
  private get tall() {
    return clamp((1.4 - this.aspect) / 0.45, 0, 1);
  }

  private yawFor(focus: number) {
    if (this.calm) return 0;
    const { x, z } = SPOTS[focus];
    // Straight on, the defender hides behind the ball-handler. Step to the side a little.
    return Math.atan2(x - RIM.x, z - RIM.z) * 0.5 + (focus === 0 ? 0.24 : 0);
  }

  resize(aspect: number) {
    this.aspect = aspect;
    this.fov = lerp(35, 64, this.tall);
    this.frame();
  }

  update(dt: number, focus: number, shooting: boolean) {
    // Critically damped, so the swing starts and stops without a jerk.
    const stiffness = 5.6;
    const pull = (this.yawFor(focus) - this.yaw) * stiffness * stiffness - this.spin * 2 * stiffness;
    this.spin += pull * dt;
    this.yaw += this.spin * dt;
    this.push += ((shooting && !this.calm ? 1 : 0) - this.push) * ease(2.4, dt);
    this.frame();
  }

  /** Where the eye may sit along `axis`, at `depth`, with everything in view. False when there is nowhere. */
  private room(axis: Vector3, depth: number, players: number, floor: number) {
    span.lo = -Infinity;
    span.hi = Infinity;
    for (const [points, slope] of [[SUBJECTS, players], [CORNERS, floor]] as const) {
      for (const p of points) {
        const at = p.dot(axis);
        const reach = (p.dot(f) - depth) * slope;
        span.lo = Math.max(span.lo, at - reach);
        span.hi = Math.min(span.hi, at + reach);
      }
    }
    return span.lo <= span.hi;
  }

  private frame() {
    const { yaw, tall } = this;
    const pitch = lerp(0.36, 0.47, tall);
    f.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    r.set(Math.cos(yaw), 0, -Math.sin(yaw));
    u.crossVectors(r, f);

    // Find the closest position from which every subject sits inside the view planes.
    const ty = Math.tan((this.fov * Math.PI) / 360);
    const tx = ty * this.aspect;
    // On a wide screen the whole floor fits. On a phone it may run off the sides.
    const slack = lerp(0.98, 1.6, tall);
    let near = -60;
    let far = 12;
    for (let i = 0; i < 24; i++) {
      const mid = (near + far) / 2;
      const fits = this.room(r, mid, tx * 0.94, tx * slack) && this.room(u, mid, ty * 0.95, ty * 0.98);
      if (fits) near = mid;
      else far = mid;
    }
    this.room(r, near, tx * 0.94, tx * slack);
    eye.copy(f).multiplyScalar(near).addScaledVector(r, (span.lo + span.hi) / 2);
    this.room(u, near, ty * 0.95, ty * 0.98);
    eye.addScaledVector(u, (span.lo + span.hi) / 2);
    this.position.copy(eye);
    this.lookAt(eye.add(f));
    this.zoom = 1 + this.push * 0.035;
    this.updateProjectionMatrix();
    this.updateMatrixWorld();
  }
}
