import {
  BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Material,
  Mesh,
  PCFShadowMap,
  Quaternion,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CourtCamera } from './camera';
import { RIM, clamp, smoothstep } from './constants';
import { buildBall, buildCourt } from './court';
import { Figures, type FigureContext } from './figures';
import { Game } from './game';
import { Markings } from './markings';
import { Net } from './net';

/** A press that travels less than this is a tap. */
const TAP = 18;
/** A wobblier press still counts, if it began on a teammate and never went up like a shot. */
const TAP_LOOSE = 22;
const TAP_RISE = 16;
/** How close to a teammate a tap has to land, in CSS pixels. */
const REACH = 46;

/** How much of the recent past the release speed is read from, in ms. */
const RECENT = 80;

interface Drag {
  id: number;
  /** Where the finger landed. */
  pressX: number;
  pressY: number;
  /** Where the flick starts, and when: the press, or the bottom of a wind-up. */
  x0: number;
  y0: number;
  t0: number;
  x: number;
  y: number;
  /** Farthest the finger has been from the press. */
  travel: number;
  moved: boolean;
  target: number;
  /** Recent heights, for the speed at release. */
  trail: { y: number; t: number }[];
}

/**
 * Power of a flick that rose `up` pixels in `ms`, leaving at `speed` pixels per ms.
 * A slow drag is exactly its length. A quick thumb flick is short but fast, so its speed
 * carries it on, up to a true shot and never past one.
 */
function flickPower(up: number, full: number, ms: number, speed: number) {
  const drawn = Math.max(up, 0) / full;
  const carried = Math.min((up + Math.max(speed, 0) * 90) / full, 1.06);
  return drawn + Math.max(carried - drawn, 0) * smoothstep(220, 170, ms);
}

/**
 * Build the gizmo inside `host`. `learned` is called once both moves have been tried.
 * Returns a function that tears all of it down.
 */
export function mount(host: HTMLElement, learned: () => void): () => void {
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Half court basketball game. Tap a teammate to pass. Flick up to shoot.');

  const coarse = matchMedia('(pointer: coarse)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  host.append(canvas);

  let passed = false;
  let shot = false;
  const game = new Game({
    pass() {
      passed = true;
      if (shot) learned();
    },
    shot() {
      shot = true;
      if (passed) learned();
    },
  });

  // ---- Scene ----

  const scene = new Scene();
  const camera = new CourtCamera(calm);
  const figures = new Figures(game.players);
  const markings = new Markings(game, coarse, calm);
  const net = new Net(coarse);
  const ball = buildBall();
  const sun = new DirectionalLight(0xfff1dc, 2.1);
  sun.position.set(-7, 13, 9);
  sun.target.position.set(0, 0, 4.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  sun.shadow.radius = 3.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 3, far: 32 });
  const sky = new HemisphereLight(0xf4f8ff, 0xd9b48c, 1.35);
  scene.add(
    buildCourt(Math.min(8, renderer.capabilities.getMaxAnisotropy())),
    figures, markings, net.mesh, ball,
    sun, sun.target, sky,
  );

  // ---- Size ----

  let width = 1;
  let height = 1;
  const resize = () => {
    width = Math.max(host.clientWidth, 1);
    height = Math.max(host.clientHeight, 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.resize(width / height);
    draw();
  };

  // ---- Input ----

  const screen = new Vector3();
  const head = new Vector3();
  const project = (out: Vector3, x: number, y: number, z: number) => {
    out.set(x, y, z).project(camera);
    return out.set(((out.x + 1) / 2) * width, ((1 - out.y) / 2) * height, 0);
  };

  /** The teammate nearest a point on screen, measured to the whole standing figure. */
  const teammateAt = (x: number, y: number) => {
    let best = -1;
    let bestDist = REACH;
    for (const p of game.offense) {
      if (p.id === game.focus) continue;
      project(screen, p.x, 0, p.z);
      project(head, p.x, 1.9 * p.size, p.z);
      const dx = head.x - screen.x;
      const dy = head.y - screen.y;
      const t = clamp(((x - screen.x) * dx + (y - screen.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const dist = Math.hypot(x - screen.x - dx * t, y - screen.y - dy * t);
      if (dist < bestDist) {
        bestDist = dist;
        best = p.id;
      }
    }
    return best;
  };

  let drag: Drag | null = null;
  let charge = -1;

  /**
   * Read the flick as power and a sideways angle. Straight up and straight at the rim both count as true.
   * `now` is the time of release. While the finger is still down there is none, and only distance counts.
   */
  const aimFromDrag = (d: Drag, now = Infinity) => {
    const up = d.y0 - d.y;
    const recent = d.trail.find((s) => now - s.t <= RECENT);
    const speed = recent ? (recent.y - d.y) / Math.max(now - recent.t, 8) : 0;
    const power = flickPower(up, clamp(height * 0.3, 110, 180), now - d.t0, speed);
    const p = game.offense[game.focus];
    project(screen, p.x, 1.4, p.z);
    project(head, RIM.x, RIM.y, RIM.z);
    const rim = Math.atan2(head.x - screen.x, Math.max(screen.y - head.y, 1));
    const angle = Math.atan2(d.x - d.x0, Math.max(up, 1));
    const side = angle - clamp(angle, Math.min(rim, 0), Math.max(rim, 0));
    game.aimAt(power, side);
  };

  const at = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top] as const;
  };

  const down = (e: PointerEvent) => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    const [x, y] = at(e);
    const t = e.timeStamp;
    drag = {
      id: e.pointerId, pressX: x, pressY: y, x0: x, y0: y, t0: t, x, y,
      travel: 0, moved: false, target: teammateAt(x, y), trail: [{ y, t }],
    };
    markings.hover = drag.target;
    canvas.setPointerCapture(e.pointerId);
  };
  const moveTo = (e: PointerEvent) => {
    const [x, y] = at(e);
    if (!drag) {
      if (e.pointerType === 'mouse') {
        markings.hover = teammateAt(x, y);
        canvas.style.cursor = markings.hover >= 0 ? 'pointer' : 'default';
      }
      return;
    }
    if (e.pointerId !== drag.id) return;
    const t = e.timeStamp;
    drag.x = x;
    drag.y = y;
    // A dip before the flick is a wind-up: measure from the bottom of it.
    if (y > drag.y0) {
      drag.x0 = x;
      drag.y0 = y;
      drag.t0 = t;
      drag.trail.length = 0;
    }
    drag.trail.push({ y, t });
    while (t - drag.trail[0].t > RECENT) drag.trail.shift();
    // Counted from the press, so a swipe down off a teammate is not mistaken for a tap.
    drag.travel = Math.max(drag.travel, Math.hypot(x - drag.pressX, y - drag.pressY));
    if (!drag.moved && drag.travel > TAP) {
      drag.moved = true;
      markings.hover = -1;
      canvas.style.cursor = 'default';
    }
  };
  const lift = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    markings.hover = -1;
    canvas.style.cursor = 'default';
    const tap = !d.moved || (d.travel < TAP_LOOSE && d.y0 - d.y < TAP_RISE);
    if (e.type === 'pointercancel') game.cancelAim();
    else if (tap && d.target >= 0) {
      game.cancelAim();
      game.pass(d.target);
    } else if (d.moved) {
      aimFromDrag(d, e.timeStamp);
      if (game.aim.power < 0.35) game.cancelAim();
      else game.release();
    }
  };

  const keydown = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) charge = 0;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const sign = e.key === 'ArrowLeft' ? -1 : 1;
      const here = game.offense[game.focus];
      const x0 = project(screen, here.x, 1, here.z).x;
      // The next player over in that direction, or around to the far side.
      const row = game.offense
        .filter((p) => p !== here)
        .map((p) => ({ id: p.id, off: (project(screen, p.x, 1, p.z).x - x0) * sign }))
        .sort((a, b) => a.off - b.off);
      game.pass((row.find((p) => p.off > 0) ?? row[0]).id);
    }
  };
  const keyup = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || charge < 0) return;
    charge = -1;
    if (game.aim.power < 0.35) game.cancelAim();
    else game.release();
  };
  const blur = () => {
    charge = -1;
    drag = null;
    game.cancelAim();
  };

  // ---- Loop ----

  const spin = new Quaternion();
  const axis = new Vector3();
  const draw = () => renderer.render(scene, camera);

  const held: FigureContext = { ball: game.ball.p, holder: 0, power: 0 };

  /** Uneven frames are split so the simulation stays stable. Everything that only shows it runs once. */
  const advance = (dt: number) => {
    if (drag?.moved) aimFromDrag(drag);
    if (charge >= 0) {
      charge += dt;
      game.aimAt(charge * 1.5, 0);
    }
    const n = Math.ceil(dt / 0.02);
    const step = dt / n;
    for (let i = 0; i < n; i++) {
      game.update(step);
      const turn = game.ball.w.length();
      if (turn > 0.01) {
        axis.copy(game.ball.w).divideScalar(turn);
        ball.quaternion.premultiply(spin.setFromAxisAngle(axis, turn * step)).normalize();
      }
      net.update(step, game.ball.p);
    }
    ball.position.copy(game.ball.p);
    held.holder = game.phase === 'shot' ? -1 : game.handler;
    held.power = game.aim.active ? game.aim.power : 0.8;
    figures.update(dt, game.time, held);
    markings.update(dt);
    camera.update(dt, game.focus, game.phase === 'shot');
  };

  let frame = 0;
  let last = 0;
  let onScreen = true;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const elapsed = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    // Long stalls are skipped, not replayed.
    advance(Math.min(elapsed, 0.066));
    draw();
  };
  const sync = () => {
    const run = onScreen && !document.hidden;
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      blur();
    }
  };

  const ears = new AbortController();
  const { signal } = ears;
  canvas.addEventListener('pointerdown', down, { signal });
  canvas.addEventListener('pointermove', moveTo, { signal });
  canvas.addEventListener('pointerup', lift, { signal });
  canvas.addEventListener('pointercancel', lift, { signal });
  canvas.addEventListener('pointerleave', () => { if (!drag) markings.hover = -1; }, { signal });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  canvas.addEventListener('keydown', keydown, { signal });
  canvas.addEventListener('keyup', keyup, { signal });
  canvas.addEventListener('blur', blur, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  const sizes = new ResizeObserver(resize);
  sizes.observe(host);
  const sight = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  });
  sight.observe(host);

  advance(1 / 60);
  resize();
  sync();

  return () => {
    cancelAnimationFrame(frame);
    ears.abort();
    sizes.disconnect();
    sight.disconnect();
    // Several meshes share a geometry, material, or texture. Let each go exactly once.
    const owned = new Set<BufferGeometry | Material | Texture | InstancedMesh>();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o instanceof InstancedMesh) owned.add(o);
      owned.add(o.geometry);
      const material = o.material as Material;
      owned.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) owned.add(value);
    });
    for (const resource of owned) resource.dispose();
    sun.dispose();
    sky.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
