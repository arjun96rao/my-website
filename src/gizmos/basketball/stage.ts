import {
  Color,
  DirectionalLight,
  HemisphereLight,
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
import { RIM, clamp } from './constants';
import { buildBall, buildCourt } from './court';
import { Figures } from './figures';
import { Game } from './game';
import { Markings } from './markings';
import { Net } from './net';

/** A press that moves less than this is a tap. */
const TAP = 12;
/** How close to a teammate a tap has to land, in CSS pixels. */
const REACH = 46;

interface Drag {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  moved: boolean;
  target: number;
}

/** Build the gizmo inside `host`. Returns a function that tears all of it down. */
export function mount(host: HTMLElement, whisper: (text: string) => void): () => void {
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute(
    'aria-label',
    'Half court basketball. Left and right arrows pass to a teammate. Hold space and let go to shoot.',
  );

  const coarse = matchMedia('(pointer: coarse)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  host.append(canvas);

  // ---- Copy: one line that says only what has not been tried yet ----

  let passed = false;
  let shot = false;
  let makes = 0;
  let shared = 0;
  const hint = () => {
    if (!passed && !shot) whisper('Tap a teammate to pass. Flick up to shoot.');
    else if (!passed) whisper('Tap a teammate to pass.');
    else if (!shot) whisper('Flick up to shoot.');
    else if (!makes) whisper('');
  };
  hint();

  const game = new Game({
    pass() {
      passed = true;
      hint();
    },
    shot() {
      shot = true;
      hint();
    },
    make(offPass) {
      makes += 1;
      if (offPass) shared += 1;
      whisper(`${makes} made${shared ? `, ${shared} off the pass` : ''}`);
    },
  });

  // ---- Scene ----

  const scene = new Scene();
  const camera = new CourtCamera(calm);
  const figures = new Figures(game.players);
  const markings = new Markings(game);
  const net = new Net();
  const ball = buildBall();
  const sun = new DirectionalLight(new Color(0xfff1dc), 2.5);
  sun.position.set(-7, 13, 9);
  sun.target.position.set(0, 0, 4.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(coarse ? 1536 : 2048);
  sun.shadow.radius = 3.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 3, far: 32 });
  scene.add(
    buildCourt(Math.min(8, renderer.capabilities.getMaxAnisotropy()), coarse),
    figures, markings, net.mesh, ball,
    sun, sun.target,
    new HemisphereLight(0xf4f8ff, 0xd9b48c, 1.75),
  );

  // ---- Size ----

  let width = 1;
  let height = 1;
  let density = Math.min(devicePixelRatio || 1, 2);
  const resize = () => {
    width = Math.max(host.clientWidth, 1);
    height = Math.max(host.clientHeight, 1);
    renderer.setPixelRatio(density);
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

  /** Read the flick as power and a sideways angle. Straight up and straight at the rim both count as true. */
  const aimFromDrag = (d: Drag) => {
    const up = d.y0 - d.y;
    const power = Math.max(up, 0) / clamp(height * 0.3, 110, 180);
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
    drag = { id: e.pointerId, x0: x, y0: y, x, y, moved: false, target: teammateAt(x, y) };
    markings.hover = drag.target;
    canvas.setPointerCapture(e.pointerId);
  };
  const moveTo = (e: PointerEvent) => {
    const [x, y] = at(e);
    if (!drag) {
      if (e.pointerType === 'mouse') {
        markings.hover = teammateAt(x, y);
        canvas.style.cursor = markings.hover >= 0 ? 'pointer' : 'grab';
      }
      return;
    }
    if (e.pointerId !== drag.id) return;
    drag.x = x;
    drag.y = y;
    // A dip before the flick is a wind-up: measure from the bottom of it.
    if (y > drag.y0) {
      drag.x0 = x;
      drag.y0 = y;
    }
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > TAP) {
      drag.moved = true;
      markings.hover = -1;
      canvas.style.cursor = 'grabbing';
    }
  };
  const lift = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    markings.hover = -1;
    canvas.style.cursor = 'grab';
    if (e.type === 'pointercancel') game.cancelAim();
    else if (!d.moved) {
      if (d.target >= 0) game.pass(d.target);
    } else {
      aimFromDrag(d);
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

  const advance = (dt: number) => {
    if (drag?.moved) aimFromDrag(drag);
    if (charge >= 0) {
      charge += dt;
      game.aimAt(charge * 1.5, 0);
    }
    game.update(dt);
    ball.position.copy(game.ball.p);
    const turn = game.ball.w.length();
    if (turn > 0.01) {
      axis.copy(game.ball.w).divideScalar(turn);
      ball.quaternion.premultiply(spin.setFromAxisAngle(axis, turn * dt)).normalize();
    }
    net.update(dt, game.ball.p);
    figures.update(dt, game.time, {
      ball: game.ball.p,
      holder: game.phase === 'shot' ? -1 : game.handler,
      power: game.aim.active ? game.aim.power : 0.8,
    });
    markings.update(dt);
    camera.update(dt, game.focus, game.phase === 'shot');
  };

  let frame = 0;
  let last = 0;
  let onScreen = true;
  let slow = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const elapsed = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    // Long stalls are skipped, not replayed. Uneven frames are split so motion stays stable.
    let dt = Math.min(elapsed, 0.066);
    for (const n = Math.ceil(dt / 0.02), step = dt / n; dt > 1e-6; dt -= step) advance(step);
    draw();
    // Trade sharpness for smoothness when a device cannot keep up.
    slow = elapsed > 0.021 && elapsed < 0.2 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 50 && density > 1) {
      density = Math.max(1, density - 0.5);
      slow = 0;
      resize();
    }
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
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const mat of [o.material].flat() as Material[]) {
        for (const value of Object.values(mat)) if (value instanceof Texture) value.dispose();
        mat.dispose();
      }
      if ('isInstancedMesh' in o) (o as unknown as { dispose(): void }).dispose();
    });
    sun.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
