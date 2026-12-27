/* One thread, one pull ring. Pulling unravels a scene; letting go knits the next. */
import {
  LULL, Spring, Wobble, clamp, lerp, normal, smooth,
  type Env, type Pt, type Scene,
} from './core';
import { mark } from './mark';
import { route } from './route';
import { print } from './print';
import { light } from './light';
import { cards } from './cards';
import { orbit } from './orbit';

/* Sizes that depend on how tall the stage is. rest: the ring's height above the
   bottom edge. foot: all the room below the scene. pull: finger travel that
   unravels a scene completely. */
const TALL = { rest: 104, foot: 148, pull: 96 };
const SHORT = { rest: 98, foot: 142, pull: 72 };
/* The ring stops here, just above the knots. */
const FLOOR = 55;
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
    mark('One question leads to the next.', 'Pull the thread.'),
    route(), print(), light(), cards(), orbit(),
  ];
  const encore = mark('There is always another why.', '');
  let index = 0, scene = scenes[0], looped = false;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const env: Env = {
    ctx: canvas.getContext('2d')!, W: 0, B: 0, u: 1, t: 0,
    still: calm.matches, held: false, focused: false, lull: 0, air: 1, wobble: new Wobble(),
  };

  /* idle: playable. out: unraveling. move: only the tail is left. in: knitting. */
  let phase: 'idle' | 'out' | 'move' | 'in' = 'in';
  let knit = 0, travel = 0, from: Pt = [0, 0], to: Pt = [0, 0], upcoming = 0;
  let H = 0, dpr = 0, size = TALL, home: Pt = [0, 0], pull: Pt | null = null, pulled = 0;
  const rx = new Spring(0, 260, 13), ry = new Spring(0, 260, 13);
  const rope = Array.from({ length: ROPE }, () => ({ x: 0, y: 0, px: 0, py: 0 }));
  let frame = 0, last = 0, spare = 0, onScreen = true, nudge = 2.2, told = '', placed = '';
  let bounds: DOMRect | null = null;

  /* ---------- copy ---------- */

  function say(el: HTMLElement, text: string) {
    if (el.textContent === text) return;
    el.textContent = text;
    bounds = null; /* Longer copy can push the stage down. */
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
    }
    caption(); report(); zone();
  }
  function report() {
    const c = scene.control;
    if (!c) return;
    slider.value = String(c.get());
    slider.setAttribute('aria-label', c.label);
    slider.setAttribute('aria-valuetext', c.text());
  }
  function zone() {
    const z = scene.zone(env);
    grab.hidden = !z;
    if (!z) return;
    /* The slider sits over the handle too, so a screen reader outlines the right thing. */
    const box = { left: `${z.x}px`, top: `${z.y}px`, width: `${z.w}px`, height: `${z.h}px` };
    Object.assign(grab.style, box, { clipPath: z.clip ?? 'none' });
    Object.assign(slider.style, box);
  }

  /* ---------- moving between scenes ---------- */

  function go(i: number) {
    upcoming = i;
    env.lull = 0;
    if (env.still) { knit = 0; arrive(); knit = 1; phase = 'idle'; settle(); return; }
    if (phase === 'in') knit = smooth(knit);
    if (phase !== 'move') phase = 'out';
    wake();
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

  /* Lay the tail in its resting sag at once: a parabola a little longer than the gap. */
  function drape(a: Pt, b: Pt) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const sag = Math.sqrt((3 * L * (L * 0.05 + 6)) / 8) * (Math.abs(dx) / L);
    rope.forEach((n, i) => {
      const k = i / (ROPE - 1);
      n.x = n.px = a[0] + dx * k;
      n.y = n.py = a[1] + dy * k + sag * 4 * k * (1 - k);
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
  const swinging = () => rope.some((n) => Math.abs(n.x - n.px) + Math.abs(n.y - n.py) > 0.01);
  const ringAt = (): Pt => [home[0] + rx.x, home[1] + ry.x];
  const tail = (): Pt => {
    if (phase !== 'move') return scene.anchor(env);
    const k = smooth(travel);
    return [lerp(from[0], to[0], k), lerp(from[1], to[1], k) - Math.sin(k * Math.PI) * 18];
  };

  /* ---------- time ---------- */

  function advance(dt: number) {
    env.t += dt;
    env.lull += dt;
    env.air += ((env.lull < LULL ? 1 : 0) - env.air) * (1 - Math.exp(-dt * 2));
    if (env.lull >= LULL && env.air < 0.01) env.air = 0;
    if (pull) {
      /* The ring follows the finger but resists, more so the further it goes. */
      const [dx, dy] = pull, d = Math.hypot(dx, dy) || 1, give = 120 * (1 - Math.exp(-d / 120));
      rx.x = (dx / d) * give;
      ry.x = Math.min((dy / d) * give, size.rest - FLOOR);
      rx.v = ry.v = 0;
    } else { rx.step(dt); ry.step(dt); }

    if (phase === 'idle') {
      const want = pull ? 1 - pulled : 1;
      knit += (want - knit) * (1 - Math.exp(-dt * 26));
      if (Math.abs(want - knit) < 0.0005) knit = want;
      if (index === 0 && !looped && !pull && env.lull < LULL && (nudge -= dt) < 0) { nudge = 3; ry.v += 190; env.wobble.pluck(0.03, 420); }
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
    /* translate, not transform, so the stylesheet can own the press scale. */
    const spot = `${(home[0] + rx.x).toFixed(1)}px ${(home[1] + ry.x).toFixed(1)}px`;
    if (spot !== placed) ring.style.translate = placed = spot;
  }

  function loop(now: number) {
    frame = 0;
    spare += clamp((now - last) / 1000, 0, 0.05);
    last = now;
    while (spare >= TICK) { advance(TICK); spare -= TICK; }
    draw();
    if (phase === 'idle') caption();
    if (active()) frame = requestAnimationFrame(loop);
  }
  /* Anything still moving? If not, the loop stops until somebody touches something. */
  const active = () => onScreen && !document.hidden && (
    phase !== 'idle' || pull !== null || env.held || knit !== 1
    || !rx.calm || !ry.calm || !env.wobble.isCalm() || !scene.settled(env) || swinging()
  );
  function wake() {
    if (frame || env.still || !onScreen || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
  function sleep() { cancelAnimationFrame(frame); frame = 0; }
  /* The visitor is here. Only start the loop if that changes something. */
  function stir() {
    env.lull = 0;
    if (!frame && !env.still && active()) wake();
  }
  /* Something changed: redraw once, or start moving again. */
  function refresh() {
    env.lull = 0;
    if (env.still) settle(); else wake();
  }

  /* Reduced motion: no loop at all. Redraw the outcome whenever something changes. */
  function settle() {
    if (!env.still) return;
    if (pull) { rx.x = clamp(pull[0], -80, 80); ry.x = clamp(pull[1], -80, size.rest - FLOOR); } else { rx.jump(0); ry.jump(0); }
    scene.step(env, TICK);
    drape(tail(), ringAt());
    draw();
    caption();
  }

  /* Read the stage. False when nothing changed, or when it is not laid out. */
  function measure() {
    const box = stage.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(box.width), h = Math.round(box.height);
    bounds = null;
    if (!w || (w === env.W && h === H && ratio === dpr)) return false;
    env.W = w; H = h; dpr = ratio;
    size = H < 480 ? SHORT : TALL;
    env.B = H - size.foot;
    env.u = clamp(Math.min(env.W / 640, env.B / 390), 0.55, 1.25);
    canvas.width = Math.round(env.W * dpr); canvas.height = Math.round(H * dpr);
    env.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    home = [Math.round(env.W / 2), H - size.rest];
    return true;
  }
  function place() {
    scene.step(env, 0);
    to = scene.anchor(env);
    drape(tail(), ringAt());
    zone();
    draw();
    refresh();
  }
  function resize() {
    if (!measure()) return;
    scene.layout(env);
    place();
  }

  /* ---------- hands ---------- */

  const life = new AbortController(), on = { signal: life.signal };
  const local = (ev: PointerEvent): Pt => {
    bounds ??= stage.getBoundingClientRect();
    return [ev.clientX - bounds.left, ev.clientY - bounds.top];
  };
  addEventListener('scroll', () => { bounds = null; }, { ...on, passive: true, capture: true });
  /* Capture throws if the pointer is already gone. The drag still works without it. */
  const capture = (el: Element, ev: PointerEvent) => {
    try { el.setPointerCapture(ev.pointerId); } catch { /* nothing to hold */ }
  };

  let start0: Pt = [0, 0], dragged = false;
  ring.addEventListener('pointerdown', (ev) => {
    if (ev.button || pull) return;
    capture(ring, ev);
    start0 = local(ev); pull = [0, 0]; pulled = 0; dragged = false;
    refresh();
  }, on);
  ring.addEventListener('pointermove', (ev) => {
    if (!pull) return;
    const p = local(ev);
    pull = [p[0] - start0[0], p[1] - start0[1]];
    const d = Math.hypot(...pull);
    if (d > 5) dragged = true;
    pulled = clamp((d - 8) / size.pull);
    refresh();
  }, on);
  const letGo = (commit: boolean) => {
    if (!pull) return;
    const enough = pulled > 0.62;
    pull = null; pulled = 0;
    if (commit && dragged && enough) onward(); else refresh();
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
    capture(grab, ev);
    env.held = true;
    scene.press?.(env, ...local(ev));
    report(); refresh();
  }, on);
  grab.addEventListener('pointermove', (ev) => {
    if (!env.held) return;
    scene.drag?.(env, ...local(ev));
    report(); refresh();
  }, on);
  const drop = () => {
    if (!env.held) return;
    env.held = false;
    scene.release?.(env);
    report(); zone(); refresh();
  };
  grab.addEventListener('pointerup', drop, on);
  grab.addEventListener('pointercancel', drop, on);

  slider.addEventListener('input', () => {
    scene.control?.set(Number(slider.value));
    report(); zone(); refresh();
  }, on);
  slider.addEventListener('keydown', (ev) => {
    env.focused = true; /* A click may have focused it first, without the ring. */
    if (!scene.act || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    if (ev.repeat) return;
    scene.act(env);
    report(); zone(); refresh();
  }, on);
  slider.addEventListener('focus', () => { env.focused = slider.matches(':focus-visible'); refresh(); }, on);
  slider.addEventListener('blur', () => { env.focused = false; refresh(); }, on);
  knots.forEach((k, i) => k.addEventListener('click', () => go(i + 1), on));

  /* Brush past the thread and it hums. */
  let brush: Pt | null = null;
  stage.addEventListener('pointermove', (ev) => {
    stir();
    if (env.still || env.held || pull || !scene.strum || phase !== 'idle') { brush = null; return; }
    const p = local(ev), was = brush;
    brush = p;
    if (!was) return;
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
    wake();
  }, on);
  stage.addEventListener('pointerleave', () => { brush = null; }, on);

  calm.addEventListener('change', () => {
    env.still = calm.matches;
    env.wobble.calm();
    if (env.still) { sleep(); knit = 1; phase = 'idle'; settle(); } else wake();
  }, on);
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()), on);

  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) wake(); else sleep();
  });
  const sized = new ResizeObserver(resize);

  measure();
  scene.enter(env);
  present();
  place();
  if (env.still) { knit = 1; phase = 'idle'; settle(); }
  seen.observe(stage);
  sized.observe(stage);
  root.dataset.ready = '';

  return () => { sleep(); life.abort(); seen.disconnect(); sized.disconnect(); };
}
