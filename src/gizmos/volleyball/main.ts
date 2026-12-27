// Wires the game to a page: the clock, the controls, and when to rest.

import { DT, Sim } from './sim';
import { Scene } from './render';

/** People aim with their hands, which are held a little in front of the feet. */
const HANDS_AHEAD = 0.18;
/** A thumb covers less ground than a player does. */
const DRAG_GAIN = 1.35;

export function mount(stage: HTMLElement, canvas: HTMLCanvasElement, jump: HTMLButtonElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const sim = new Sim();
  const scene = new Scene(ctx, sim);

  const less = matchMedia('(prefers-reduced-motion: reduce)');
  const readMotion = () => { scene.calm = less.matches; };
  less.addEventListener('change', readMotion);
  readMotion();

  // ---- Clock. Fixed steps, drawn in between, asleep when nobody can see it.

  let last = 0;
  let owed = 0;
  let hold = 0;
  let frame = 0;
  let seen = false;

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    let dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
    last = now;
    if (hold > 0) {
      const held = Math.min(hold, dt);
      hold -= held;
      dt -= held;
    }
    owed += dt;
    while (owed >= DT) {
      sim.step();
      owed -= DT;
      const rest = scene.step(sim.events.splice(0));
      if (rest) {
        // Freeze on the hit itself, then carry on.
        hold = rest;
        owed = 0;
      }
    }
    scene.draw(hold > 0 ? 1 : owed / DT);
  };
  const wake = () => {
    const run = seen && !document.hidden;
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      letGo();
    }
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { threshold: 0.2 }).observe(canvas);
  document.addEventListener('visibilitychange', wake);

  const fit = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // On touch screens the stage is taller than the court, to leave room for thumbs.
    const thumbs = parseFloat(getComputedStyle(canvas).getPropertyValue('--thumbs')) || 0;
    scene.resize(width, height, height - thumbs, dpr);
    scene.draw(1);
  };
  new ResizeObserver(fit).observe(canvas);
  // Zooming changes the pixel ratio without always changing the box.
  window.addEventListener('resize', fit);

  // ---- Pointer. A mouse leads the player. A finger drags them, from anywhere.

  let drag: { id: number; x: number; from: number; at: number; moved: number } | null = null;
  const canvasX = (e: PointerEvent) => e.clientX - canvas.getBoundingClientRect().left;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      sim.aimAt(scene.worldX(canvasX(e)) - HANDS_AHEAD);
      sim.press();
      return;
    }
    // One finger moves. Any second finger jumps, the moment it lands.
    if (drag) return sim.press();
    drag = { id: e.pointerId, x: e.clientX, from: sim.human.x, at: e.timeStamp, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return sim.aimAt(scene.worldX(canvasX(e)) - HANDS_AHEAD);
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    drag.moved = Math.max(drag.moved, Math.abs(dx));
    if (drag.moved < 4) return;
    const to = drag.from + (dx * DRAG_GAIN) / scene.metre;
    sim.aimAt(to);
    // Past the edge of the court, start counting from the edge.
    const spare = to - sim.goalX;
    if (spare) drag.from -= spare;
  });
  const lift = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    // A quick tap that went nowhere is a jump.
    if (e.type === 'pointerup' && drag.moved < 10 && e.timeStamp - drag.at < 260) sim.press();
    drag = null;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  jump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sim.press();
  });
  // Reached by keyboard or a screen reader, where there is no pointer.
  jump.addEventListener('click', (e) => { if (e.detail === 0) sim.press(); });
  stage.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });

  // ---- Keys. Only while the canvas has focus, and never with a modifier held.

  const held = new Set<string>();
  const steer = () => sim.hold(Number(held.has('right')) - Number(held.has('left')));
  const KEYS: Record<string, string> = {
    arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', ' ': 'jump', arrowup: 'jump', w: 'jump',
  };
  const letGo = () => {
    drag = null;
    if (!held.size) return;
    held.clear();
    steer();
  };
  canvas.addEventListener('keydown', (e) => {
    const act = KEYS[e.key.toLowerCase()];
    if (!act || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (e.repeat) return;
    if (act === 'jump') return sim.press();
    held.add(act);
    steer();
  });
  canvas.addEventListener('keyup', (e) => { if (held.delete(KEYS[e.key.toLowerCase()])) steer(); });
  canvas.addEventListener('blur', letGo);
  window.addEventListener('blur', letGo);
}
