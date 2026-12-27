import { DT, WORLD_H, WORLD_W } from './constants';
import { createMatch, idleInput, lerpSnapshot, snapshot, step, type InputState, type Match, type Snapshot } from './sim';
import { drawCourt, resizeCanvas, type View } from './render';

export { createMatch, step, snapshot, idleInput } from './sim';
export type { InputState, Match, Snapshot } from './sim';

function screenToWorldX(canvas: HTMLCanvasElement, clientX: number): number {
  const rect = canvas.getBoundingClientRect();
  const padX = 10;
  const sx = (rect.width - padX * 2) / WORLD_W;
  const sy = (rect.height - 16 - 22) / WORLD_H;
  const s = Math.min(sx, sy);
  const ox = (rect.width - WORLD_W * s) / 2;
  return (clientX - rect.left - ox) / s;
}

export function mountVolleyball(root: HTMLElement): () => void {
  const canvas = root.querySelector('canvas');
  const jumpBtn = root.querySelector<HTMLButtonElement>('[data-jump]');
  const dots = root.querySelector<HTMLElement>('[data-dots]');
  if (!canvas) return () => {};

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const match: Match = createMatch((Date.now() % 100000) + 17, reducedMotion);
  const view: View = { cssW: 640, cssH: 300, dpr: 1, reducedMotion };
  const keys = new Set<string>();
  let pointerX: number | null = null;
  let dragging = false;
  let jumpQueued = false;
  let jumpHeld = false;
  let active = false;
  let visible = true;
  let pageVisible = document.visibilityState === 'visible';
  let prev: Snapshot = snapshot(match);
  let curr: Snapshot = snapshot(match);
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let running = true;

  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const markActive = () => {
    active = true;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active && document.activeElement !== canvas) return;
    const k = e.key;
    const gameKey =
      k === 'ArrowLeft' ||
      k === 'ArrowRight' ||
      k === 'ArrowUp' ||
      k === 'a' ||
      k === 'A' ||
      k === 'd' ||
      k === 'D' ||
      k === 'w' ||
      k === 'W' ||
      k === ' ' ||
      k === 'Spacebar';
    if (!gameKey) return;
    if (k === 'Tab') return;
    e.preventDefault();
    keys.add(k.length === 1 ? k.toLowerCase() : k);
    if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') {
      if (!jumpHeld) jumpQueued = true;
      jumpHeld = true;
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key;
    keys.delete(k.length === 1 ? k.toLowerCase() : k);
    if (k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'w' || k === 'W') jumpHeld = false;
  };

  const pointerWorld = (e: PointerEvent) => screenToWorldX(canvas, e.clientX);

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    markActive();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    dragging = true;
    pointerX = pointerWorld(e);
    if (e.pointerType === 'mouse') jumpQueued = true;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging && e.pointerType !== 'mouse') return;
    if (e.pointerType === 'mouse' && !dragging && document.activeElement !== canvas && !active) {
      pointerX = pointerWorld(e);
      return;
    }
    pointerX = pointerWorld(e);
    if (e.pointerType === 'mouse') active = true;
  };

  const onPointerUp = (e: PointerEvent) => {
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

  const onJumpBtn = (e: Event) => {
    e.preventDefault();
    markActive();
    jumpQueued = true;
  };

  const readInput = (): InputState => {
    let axis = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) axis -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) axis += 1;
    const jumpPressed = jumpQueued;
    jumpQueued = false;
    return {
      axis,
      pointerX: axis !== 0 ? null : pointerX,
      jump: jumpHeld,
      jumpPressed,
    };
  };

  const drawDots = () => {
    if (!dots) return;
    const n = Math.min(8, match.homePoints);
    dots.replaceChildren();
    for (let i = 0; i < 8; i++) {
      const d = document.createElement('span');
      d.className = i < n ? 'dot on' : 'dot';
      dots.appendChild(d);
    }
  };

  const frame = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const paused = !visible || !pageVisible;
    const dtReal = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (paused) return;

    acc += dtReal;
    let stepped = false;
    while (acc >= DT) {
      prev = curr;
      step(match, readInput(), DT);
      curr = snapshot(match);
      acc -= DT;
      stepped = true;
    }
    const alpha = acc / DT;
    const snap = lerpSnapshot(prev, curr, alpha);
    drawCourt(ctx, snap, view);
    if (stepped) drawDots();
  };

  const onResize = () => resizeCanvas(canvas, view);
  const ro = new ResizeObserver(onResize);
  ro.observe(canvas);
  onResize();

  const io = new IntersectionObserver(
    (entries) => {
      visible = entries.some((e) => e.isIntersecting);
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  const onVis = () => {
    pageVisible = document.visibilityState === 'visible';
    last = performance.now();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('focus', markActive);
  canvas.addEventListener('blur', () => {
    active = false;
    keys.clear();
    jumpHeld = false;
  });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  jumpBtn?.addEventListener('pointerdown', onJumpBtn);

  drawDots();
  raf = requestAnimationFrame(frame);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVis);
    jumpBtn?.removeEventListener('pointerdown', onJumpBtn);
  };
}
