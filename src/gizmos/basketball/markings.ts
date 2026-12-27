import {
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { BALL_R, clamp, ease, groundAt, smoothstep } from './constants';
import { blobTexture } from './court';
import type { Game } from './game';

const DOTS = 11;
/** Seconds the ring swells for when a player comes open. */
const PULSE = 0.15;
const m = new Matrix4();

/**
 * The quiet cues drawn on the floor and in the air: contact shadows, a ring at each
 * player's feet that closes as they come open, and a short trail while aiming.
 */
export class Markings extends Group {
  /** Teammate under the pointer or keyboard, or -1. */
  hover = -1;

  private readonly rings: Mesh<PlaneGeometry, ShaderMaterial>[];
  private readonly feet: InstancedMesh;
  private readonly ballShadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly dots: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  /** Per player: seconds since they last came open, or -1 while covered. */
  private readonly since: number[];
  private readonly sizes = [1, 1, 1, 1];
  private readonly path = Array.from({ length: DOTS }, () => new Vector3());

  constructor(private readonly game: Game, coarse: boolean, private readonly calm: boolean) {
    super();
    this.since = game.offense.map(() => PULSE);
    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const blob = blobTexture();

    this.rings = game.offense.map(() => {
      const ring = new Mesh(flat, new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { sweep: { value: 0 }, alpha: { value: 0 }, turn: { value: 0 }, wide: { value: coarse ? 0.07 : 0.05 } },
        vertexShader: `
          varying vec2 at;
          void main() {
            at = uv * 2.0 - 1.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          varying vec2 at;
          uniform float sweep, alpha, turn, wide;
          void main() {
            float r = length(at);
            float w = fwidth(r);
            float line = 1.0 - smoothstep(wide, wide + w, abs(r - 0.88));
            float a = abs(mod(atan(at.x, at.y) - turn + 9.42478, 6.28319) - 3.14159) / 3.14159;
            float on = smoothstep(sweep + 0.02, sweep, a) * smoothstep(0.0, 0.04, sweep);
            gl_FragColor = vec4(0.1, 0.09, 0.08, line * alpha * mix(0.22, 1.0, on));
          }`,
      }));
      ring.renderOrder = 2;
      this.add(ring);
      return ring;
    });

    this.feet = new InstancedMesh(flat, new MeshBasicMaterial({
      map: blob, transparent: true, opacity: 0.34, depthWrite: false,
    }), game.players.length);
    this.feet.frustumCulled = false;
    this.feet.renderOrder = 1;
    this.add(this.feet);

    this.ballShadow = new Mesh(flat, new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    this.ballShadow.renderOrder = 3;
    this.add(this.ballShadow);

    this.dots = new InstancedMesh(
      new SphereGeometry(0.045, 10, 8),
      new MeshBasicMaterial({ color: 0x1a1512, transparent: true, opacity: 0, depthWrite: false }),
      DOTS,
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    this.add(this.dots);
  }

  update(dt: number) {
    const { game } = this;
    const { ball } = game;

    game.offense.forEach((p, i) => {
      const { sweep, alpha, turn } = this.rings[i].material.uniforms;
      const size = 1.16 + (this.hover === i ? 0.14 : 0);
      const at = this.rings[i];
      at.position.set(p.x, groundAt(p.x, p.z) + 0.012, p.z);
      // One small beat, right as they come open.
      if (p.open < 0.7) this.since[i] = -1;
      else if (this.since[i] >= 0) this.since[i] = Math.min(this.since[i] + dt, PULSE);
      else if (p.open > 0.85) this.since[i] = 0;
      const beat = this.calm ? 0 : 0.09 * Math.sin((Math.max(this.since[i], 0) / PULSE) * Math.PI);
      this.sizes[i] += (size - this.sizes[i]) * ease(16, dt);
      at.scale.setScalar(this.sizes[i] * (1 + beat));
      sweep.value = p.open;
      turn.value = -Math.PI + Math.atan2(p.x, p.z - 1.6);
      const calm = game.phase === 'shot' || p.y > 0.02 ? 0 : 1;
      const want = calm * (this.hover === i ? 0.95 : i === game.focus ? 0.62 : 0.18 + 0.52 * p.open);
      alpha.value += (want - alpha.value) * ease(9, dt);
    });

    game.players.forEach((p, i) => {
      const s = 1.05 * (1 - Math.min(p.y, 1) * 0.35);
      m.makeScale(s, 1, s).setPosition(p.x, groundAt(p.x, p.z) + 0.008, p.z);
      this.feet.setMatrixAt(i, m);
    });
    this.feet.instanceMatrix.needsUpdate = true;

    // The ball's shadow tightens and darkens as it comes down.
    const floor = groundAt(ball.p.x, ball.p.z);
    const height = clamp((ball.p.y - floor - BALL_R) / 4.4, 0, 1);
    this.ballShadow.position.set(ball.p.x, floor + 0.015, ball.p.z);
    this.ballShadow.scale.setScalar(BALL_R * (2.7 + height * 3.4));
    this.ballShadow.material.opacity = 0.55 - 0.3 * Math.sqrt(height);

    // Aiming trail: firms up when the flick is about right, thins out under pressure.
    const shooter = game.offense[game.handler];
    const aiming = game.aim.active && game.phase === 'live' && game.aim.power > 0.3;
    const { material } = this.dots;
    const trust = smoothstep(0.45, 0.05, Math.abs(game.aim.power - 1.05)) * (0.45 + 0.55 * shooter.open);
    material.opacity += ((aiming ? 0.16 + 0.6 * trust : 0) - material.opacity) * ease(aiming ? 18 : 10, dt);
    this.dots.visible = material.opacity > 0.01;
    if (aiming) {
      game.preview(0.56, this.path);
      this.path.forEach((p, i) => {
        const s = 1 - (i / DOTS) * 0.65;
        this.dots.setMatrixAt(i, m.makeScale(s, s, s).setPosition(p));
      });
      this.dots.instanceMatrix.needsUpdate = true;
    }
  }
}
