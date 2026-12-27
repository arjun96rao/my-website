/* One thread, one pull ring. Pulling unravels a scene; letting go knits the next. */
import {
  Spring, Wobble, clamp, lerp, normal, smooth,
  type Env, type Pt, type Scene,
} from './core';
import { mark } from './mark';
import { route } from './route';
import { print } from './print';
import { light } from './light';
import { cards } from './cards';
import { orbit } from './orbit';

/* Room below the scene for the ring, its travel, and the knots. */
const FOOT = 128;
/* How far a pull goes before the scene is fully unraveled. */
const PULL = 96;
const ROPE = 18;
const TICK = 1 / 120;

export function mount(root: HTMLElement): () => void {
  const find = <T extends Element>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const canvas = find<HTMLCanvasElement>('canvas'), stage = find<HTMLElement>('stage');
  const ring = find<HTMLButtonElement>('ring'), grab = find<HTMLElement>('grab');
  const slider = find<HTMLInputElement>('slider');
  const question = find<HTMLElement>('question'), note = find<HTMLElement>('note');
  const knots = [...root.querySelectorAll<HTMLButtonElement>('[data-knot]')];

  const scenes: Scene[] = [
    mark('Every good thing I know started as a loose thread.', 'Pull it.'),
    route(), print(), light(), cards(), orbit(),
  ];
  const encore = mark('There is always another why.', 'YouTube University has no graduation. Pull again.');
  let index = 0, scene = scenes[0], looped = false;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const env: Env = {
    ctx: canvas.getContext('2d')!, W: 0, B: 0, u: 1, t: 0,
    still: calm.matches, held: false, focused: false, wobble: new Wobble(),
  };

  /* idle: playable. out: unraveling. move: only the tail is left. in: knitting. */
  let phase: 'idle' | 'out' | 'move' | 'in' = 'in';
  let knit = 0, travel = 0, from: Pt = [0, 0], to: Pt = [0, 0], upcoming = 0;
  let H = 0, home: Pt = [0, 0], pull: Pt | null = null, pulled = 0;
  const rx = new Spring(0, 260, 13), ry = new Spring(0, 260, 13);
  let rope: { x: number; y: number; px: number; py: number }[] = [];
  let frame = 0, last = 0, spare = 0, onScreen = true, nudge = 2.2, told = '';

  /* ---------- copy ---------- */

  function say(el: HTMLElement, text: string) {
    if (el.textContent === text) return;
    el.textContent = text;
    if (!env.still) el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' });
  }
  function caption() {
    const text = scene.found ? scene.answer : scene.hint;
    if (text !== told) { told = text; say(note, text); note.classList.toggle('found', scene.found); }
  }
  function present() {
    say(question, scene.question);
    knots.forEach((k, i) => {
      if (i + 1 === index) k.setAttribute('aria-current', 'step');
      else k.removeAttribute('aria-current');
    });
    ring.setAttribute('aria-label', index === 0 ? 'Why? Pull the thread' : 'Why? Pull the thread to the next question');
    const c = scene.control;
    slider.hidden = !c;
    if (c) {
      slider.min = String(c.min); slider.max = String(c.max);
      slider.setAttribute('aria-label', c.label);
    }
    caption(); report(); zone();
  }
  function report() {
    const c = scene.control;
    if (!c) return;
    slider.value = String(c.get());
    slider.setAttribute('aria-valuetext', c.text());
  }
  function zone() {
    const z = scene.zone(env);
    grab.hidden = !z;
    if (z) Object.assign(grab.style, { left: `${z.x}px`, top: `${z.y}px`, width: `${z.w}px`, height: `${z.h}px` });
  }

  /* ---------- moving between scenes ---------- */

  function go(i: number) {
    upcoming = i;
    if (env.still) { knit = 0; arrive(); knit = 1; phase = 'idle'; settle(); return; }
    if (phase === 'in') knit = smooth(knit);
    if (phase !== 'move') phase = 'out';
  }
  const onward = () => go((index + 1) % scenes.length);

  function arrive() {
    from = scene.anchor(env);
    if (index === scenes.length - 1 && upcoming === 0) looped = true;
    index = upcoming;
    scene = index === 0 && looped ? encore : scenes[index];
    env.held = false;
    env.wobble.calm();
    scene.enter(env);
    scene.step(env, 0);
    to = scene.anchor(env);
    phase = 'move'; travel = 0;
    present();
  }

  /* ---------- the loose tail ---------- */

  function tie(a: Pt, b: Pt) {
    rope = Array.from({ length: ROPE }, (_, i) => {
      const k = i / (ROPE - 1), x = lerp(a[0], b[0], k), y = lerp(a[1], b[1], k);
      return { x, y, px: x, py: y };
    });
  }
  function hang(a: Pt, b: Pt, dt: number) {
    const gap = (Math.hypot(a[0] - b[0], a[1] - b[1]) * 1.05 + 6) / (ROPE - 1);
    for (const n of rope) {
      const vx = (n.x - n.px) * 0.985, vy = (n.y - n.py) * 0.985;
      n.px = n.x; n.py = n.y;
      n.x += vx; n.y += vy + 1500 * dt * dt;
    }
    for (let pass = 0; pass < 14; pass++) {
      const first = rope[0], end = rope[ROPE - 1];
      first.x = a[0]; first.y = a[1]; end.x = b[0]; end.y = b[1];
      for (let i = 0; i < ROPE - 1; i++) {
        const p = rope[i], q = rope[i + 1], dx = q.x - p.x, dy = q.y - p.y;
        const d = Math.hypot(dx, dy) || 1, f = ((d - gap) / d) * 0.5;
        p.x += dx * f; p.y += dy * f; q.x -= dx * f; q.y -= dy * f;
      }
    }
    rope[0].x = a[0]; rope[0].y = a[1];
    rope[ROPE - 1].x = b[0]; rope[ROPE - 1].y = b[1];
  }
  const ringAt = (): Pt => [home[0] + rx.x, home[1] + ry.x];
  const tail = (): Pt => {
    if (phase !== 'move') return scene.anchor(env);
    const k = smooth(travel);
    return [lerp(from[0], to[0], k), lerp(from[1], to[1], k) - Math.sin(k * Math.PI) * 18];
  };

  /* ---------- time ---------- */

  function advance(dt: number) {
    env.t += dt;
    if (pull) {
      /* The ring follows the finger but resists, more so the further it goes. */
      const [dx, dy] = pull, d = Math.hypot(dx, dy) || 1, give = 120 * (1 - Math.exp(-d / 120));
      rx.x = (dx / d) * give;
      ry.x = Math.min((dy / d) * give, H - home[1] - 24);
      rx.v = ry.v = 0;
    } else { rx.step(dt); ry.step(dt); }

    if (phase === 'idle') {
      const want = pull ? 1 - pulled : 1;
      knit += (want - knit) * (1 - Math.exp(-dt * 26));
      if (index === 0 && !looped && !pull && (nudge -= dt) < 0) { nudge = 3; ry.v += 190; env.wobble.pluck(0.03, 420); }
    } else if (phase === 'out') {
      knit -= dt / 0.5;
      if (knit <= 0) { knit = 0; arrive(); }
    } else if (phase === 'move') {
      travel += dt / 0.38;
      if (travel >= 1) phase = 'in';
    } else {
      knit = Math.min(1, knit + dt / 1.15);
      if (knit >= 1) phase = 'idle';
    }
    if (phase !== 'move' && phase !== 'out') scene.step(env, dt);
    env.wobble.step(dt);
    hang(tail(), ringAt(), dt);
  }

  function draw() {
    const { ctx } = env;
    ctx.clearRect(0, 0, env.W, H);
    ctx.beginPath();
    ctx.moveTo(rope[0].x, rope[0].y);
    for (let i = 1; i < ROPE - 1; i++) {
      const n = rope[i], m = rope[i + 1];
      ctx.quadraticCurveTo(n.x, n.y, (n.x + m.x) / 2, (n.y + m.y) / 2);
    }
    ctx.lineTo(rope[ROPE - 1].x, rope[ROPE - 1].y);
    ctx.strokeStyle = scene.tint;
    ctx.lineWidth = 2;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke();
    if (phase !== 'move') scene.draw(env, phase === 'in' ? smooth(knit) : knit);
    if (knit < 0.02) {
      const [x, y] = tail();
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7);
      ctx.fillStyle = scene.tint; ctx.fill();
    }
    ring.style.transform = `translate(${home[0] + rx.x}px, ${home[1] + ry.x}px) translate(-50%, -50%)`;
  }

  function loop(now: number) {
    frame = 0;
    spare += clamp((now - last) / 1000, 0, 0.05);
    last = now;
    while (spare >= TICK) { advance(TICK); spare -= TICK; }
    draw();
    if (phase === 'idle') caption();
    wake();
  }
  function wake() {
    if (frame || env.still || !onScreen || document.hidden) return;
    frame = requestAnimationFrame(loop);
  }
  function start() { last = performance.now(); wake(); }
  function sleep() { cancelAnimationFrame(frame); frame = 0; }

  /* Reduced motion: no loop at all. Redraw the outcome whenever something changes. */
  function settle() {
    if (!env.still) return;
    if (pull) { rx.x = clamp(pull[0], -80, 80); ry.x = clamp(pull[1], -80, H - home[1] - 24); } else { rx.jump(0); ry.jump(0); }
    scene.step(env, TICK);
    tie(tail(), ringAt());
    for (let i = 0; i < 160; i++) hang(tail(), ringAt(), TICK);
    draw();
    caption();
  }

  function resize() {
    const box = stage.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (!box.width) return;
    env.W = Math.round(box.width); H = Math.round(box.height);
    env.B = H - FOOT;
    env.u = clamp(Math.min(env.W / 640, env.B / 390), 0.55, 1.25);
    canvas.width = env.W * dpr; canvas.height = H * dpr;
    env.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    home = [Math.round(env.W / 2), H - 80];
    scene.layout(env);
    scene.step(env, 0);
    to = scene.anchor(env);
    tie(tail(), ringAt());
    zone();
    if (env.still) settle(); else draw();
  }

  /* ---------- hands ---------- */

  const life = new AbortController(), on = { signal: life.signal };
  const local = (ev: PointerEvent): Pt => {
    const b = stage.getBoundingClientRect();
    return [ev.clientX - b.left, ev.clientY - b.top];
  };

  let start0: Pt = [0, 0], dragged = false;
  ring.addEventListener('pointerdown', (ev) => {
    if (ev.button || pull) return;
    ring.setPointerCapture(ev.pointerId);
    start0 = local(ev); pull = [0, 0]; pulled = 0; dragged = false;
  }, on);
  ring.addEventListener('pointermove', (ev) => {
    if (!pull) return;
    const p = local(ev);
    pull = [p[0] - start0[0], p[1] - start0[1]];
    const d = Math.hypot(...pull);
    if (d > 5) dragged = true;
    pulled = clamp((d - 8) / PULL);
    settle();
  }, on);
  const letGo = (commit: boolean) => {
    if (!pull) return;
    const enough = pulled > 0.62;
    pull = null; pulled = 0;
    if (commit && dragged && enough) onward(); else settle();
  };
  ring.addEventListener('pointerup', () => letGo(true), on);
  ring.addEventListener('pointercancel', () => letGo(false), on);
  ring.addEventListener('click', (ev) => {
    /* The click that ends a drag is already handled. detail is 0 for keyboards. */
    if (dragged && ev.detail) { dragged = false; return; }
    ry.v += 620;
    onward();
  }, on);

  grab.addEventListener('pointerdown', (ev) => {
    if (ev.button || env.held || phase === 'out' || phase === 'move') return;
    grab.setPointerCapture(ev.pointerId);
    env.held = true;
    scene.press?.(env, ...local(ev));
    report(); settle();
  }, on);
  grab.addEventListener('pointermove', (ev) => {
    if (!env.held) return;
    scene.drag?.(env, ...local(ev));
    report(); settle();
  }, on);
  const drop = () => {
    if (!env.held) return;
    env.held = false;
    scene.release?.(env);
    report(); settle();
  };
  grab.addEventListener('pointerup', drop, on);
  grab.addEventListener('pointercancel', drop, on);

  slider.addEventListener('input', () => {
    scene.control?.set(Number(slider.value));
    report(); settle();
  }, on);
  slider.addEventListener('focus', () => { env.focused = slider.matches(':focus-visible'); settle(); }, on);
  slider.addEventListener('blur', () => { env.focused = false; settle(); }, on);
  knots.forEach((k, i) => k.addEventListener('click', () => go(i + 1), on));

  /* Brush past the thread and it hums. */
  let brush: Pt | null = null;
  stage.addEventListener('pointermove', (ev) => {
    const p = local(ev), was = brush;
    brush = p;
    if (!was || env.still || env.held || pull || !scene.strum || phase !== 'idle') return;
    const line = scene.line;
    let best = 18 * 18, at = -1;
    for (let i = 1; i < line.length - 1; i++) {
      const d = (line[i][0] - p[0]) ** 2 + (line[i][1] - p[1]) ** 2;
      if (d < best) { best = d; at = i; }
    }
    if (at < 0) return;
    const [nx, ny] = normal(line, at);
    const push = clamp(((p[0] - was[0]) * nx + (p[1] - was[1]) * ny) * 26, -300, 300);
    let along = 0, total = 0;
    for (let i = 1; i < line.length; i++) {
      total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (i === at) along = total;
    }
    env.wobble.pluck(along / (total || 1), push);
  }, on);
  stage.addEventListener('pointerleave', () => { brush = null; }, on);

  calm.addEventListener('change', () => {
    env.still = calm.matches;
    env.wobble.calm();
    if (env.still) { sleep(); knit = 1; phase = 'idle'; settle(); } else start();
  }, on);
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : start()), on);

  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) start(); else sleep();
  });
  const sized = new ResizeObserver(resize);

  const box = stage.getBoundingClientRect();
  env.W = box.width;
  scene.enter(env);
  resize();
  present();
  if (env.still) { knit = 1; phase = 'idle'; settle(); }
  seen.observe(stage);
  sized.observe(stage);
  root.dataset.ready = '';

  return () => { sleep(); life.abort(); seen.disconnect(); sized.disconnect(); };
}
