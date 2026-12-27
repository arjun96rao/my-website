import { CylinderGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from 'three';
import { BALL_R, NET_LENGTH, RIM } from './constants';

const COLS = 12;
const ROWS = 7;
const STEP = 1 / 120;
const UP = new Vector3(0, 1, 0);

interface Cord {
  a: number;
  b: number;
  rest: number;
}

const d = new Vector3();
const m = new Matrix4();
const x = new Vector3();
const y = new Vector3();
const z = new Vector3();

/** A diamond-weave net: point masses on cords, hung from the ring and pushed around by the ball. */
export class Net {
  readonly mesh: InstancedMesh;
  private readonly now: Vector3[] = [];
  private readonly last: Vector3[] = [];
  private readonly cords: Cord[] = [];
  private debt = 0;
  /** Seconds of motion left worth simulating. */
  private awake = 1;

  /** `thick` cords stay legible on a phone. */
  constructor(thick: boolean) {
    const at = (row: number, col: number) => row * COLS + ((col + COLS) % COLS);
    for (let row = 0; row < ROWS; row++) {
      const t = row / (ROWS - 1);
      const radius = RIM.r * (1 - 0.42 * Math.sin((t * Math.PI) / 2) + 0.05 * t * t);
      for (let col = 0; col < COLS; col++) {
        const a = ((col + (row % 2) / 2) / COLS) * Math.PI * 2;
        const p = new Vector3(RIM.x + Math.cos(a) * radius, RIM.y - t * NET_LENGTH, RIM.z + Math.sin(a) * radius);
        this.now.push(p);
        this.last.push(p.clone());
      }
    }
    for (let row = 0; row < ROWS - 1; row++) {
      for (let col = 0; col < COLS; col++) {
        for (const next of [col, col + (row % 2 ? 1 : -1)]) {
          const a = at(row, col);
          const b = at(row + 1, next);
          this.cords.push({ a, b, rest: this.now[a].distanceTo(this.now[b]) });
        }
      }
    }
    const radius = thick ? 0.008 : 0.0062;
    this.mesh = new InstancedMesh(
      new CylinderGeometry(radius, radius, 1, 5, 1, true),
      new MeshLambertMaterial({ color: 0xcfcac2 }),
      this.cords.length,
    );
    this.mesh.frustumCulled = false;
    this.draw();
  }

  update(dt: number, ball: Vector3) {
    const close = Math.abs(ball.x - RIM.x) < 0.6 && Math.abs(ball.z - RIM.z) < 0.6 &&
      ball.y < RIM.y + 0.3 && ball.y > RIM.y - NET_LENGTH - 0.4;
    if (close) this.awake = 1.8;
    this.awake -= dt;
    if (this.awake <= 0) return;
    this.debt = Math.min(this.debt + dt, 0.05);
    while (this.debt >= STEP) {
      this.debt -= STEP;
      this.step(ball);
    }
    this.draw();
  }

  private step(ball: Vector3) {
    const { now, last } = this;
    for (let i = COLS; i < now.length; i++) {
      const p = now[i];
      const q = last[i];
      d.subVectors(p, q).multiplyScalar(0.972);
      q.copy(p);
      p.add(d);
      p.y -= 9.81 * STEP * STEP;
      // Lifts and flutters, but never turns inside out over the ring.
      p.y = Math.min(p.y, RIM.y - 0.022 * Math.floor(i / COLS));
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const c of this.cords) {
        const a = now[c.a];
        const b = now[c.b];
        d.subVectors(b, a);
        const len = d.length() || 1e-6;
        // Cord pulls when taut and only gently resists folding.
        const give = len > c.rest ? 1 : 0.12;
        d.multiplyScalar(((len - c.rest) / len) * give);
        if (c.a < COLS) b.sub(d);
        else {
          a.addScaledVector(d, 0.5);
          b.addScaledVector(d, -0.5);
        }
      }
      for (let i = COLS; i < now.length; i++) {
        d.subVectors(now[i], ball);
        const len = d.length();
        const min = BALL_R + 0.008;
        if (len < min && len > 1e-5) now[i].addScaledVector(d, (min - len) / len);
      }
    }
  }

  private draw() {
    this.cords.forEach((c, i) => {
      const a = this.now[c.a];
      const b = this.now[c.b];
      y.subVectors(b, a);
      const len = y.length() || 1e-6;
      y.divideScalar(len);
      x.crossVectors(y, Math.abs(y.y) > 0.99 ? d.set(1, 0, 0) : UP).normalize();
      z.crossVectors(x, y);
      m.makeBasis(x, y.multiplyScalar(len), z);
      m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
