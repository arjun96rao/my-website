import { DT } from './constants';
import {
  createMatch,
  createSnapshot,
  lerpSnapshot,
  writeSnapshot,
  step,
  type InputState,
  type Match,
  type Snapshot,
} from './sim';
import { drawCourt, resizeCanvas, screenToWorldX, type View } from './render';

function isGameKey(k: string): boolean {
  return (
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
    k === 'Spacebar'
  );
}

export function mountVolleyball(root: HTMLElement): () => void {
  const canvas = root.querySelector('canvas');
  const jumpBtn = root.querySelector<HTMLButtonElement>('[data-jump]');
  const steer = root.querySelector<HTMLElement>('[data-steer]');
  if (!canvas) return () => {};

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const match: Match = createMatch((Date.now() % 100000) + 17, reducedMotion);
  const view: View = { cssW: 640, cssH: 300, dpr: 1, reducedMotion };
  const keys = new Set<string>();
  let pointerX: number | null = null;
  let dragId: number | null = null;
  let jumpQueued = false;
  let jumpHeld = false;
  let visible = true;
  let pageVisible = document.visibilityState === 'visible';
  const prev: Snapshot = createSnapshot();
  const curr: Snapshot = createSnapshot();
  const drawn: Snapshot = createSnapshot();
  writeSnapshot(match, prev);
  writeSnapshot(match, curr);
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let running = true;

  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const pointerWorld = (clientX: number) => screenToWorldX(view, clientX, canvas.getBoundingClientRect().left);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.activeElement !== canvas) return;
    const k = e.key;
    if (!isGameKey(k)) return;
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

  const beginDrag = (e: PointerEvent, target: HTMLElement) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (dragId !== null) return;
    canvas.focus({ preventScroll: true });
    target.setPointerCapture(e.pointerId);
    dragId = e.pointerId;
    pointerX = pointerWorld(e.clientX);
    if (e.pointerType === 'mouse' && target === canvas) jumpQueued = true;
  };

  const onCanvasDown = (e: PointerEvent) => beginDrag(e, canvas);
  const onSteerDown = (e: PointerEvent) => beginDrag(e, steer ?? canvas);

  const onPointerMove = (e: PointerEvent) => {
    if (dragId !== null) {
      if (e.pointerId !== dragId) return;
      pointerX = pointerWorld(e.clientX);
      return;
    }
    if (e.pointerType === 'mouse') pointerX = pointerWorld(e.clientX);
  };

  const onPointerUp = (e: PointerEvent) => {
    if (dragId === null || e.pointerId !== dragId) return;
    dragId = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

  const onJumpBtn = (e: Event) => {
    e.preventDefault();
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

  const stopLoop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const frame = (now: number) => {
    if (!running) return;
    if (!visible || !pageVisible) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
    const dtReal = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += dtReal;
    while (acc >= DT) {
      writeSnapshot(match, prev);
      step(match, readInput(), DT);
      writeSnapshot(match, curr);
      acc -= DT;
    }
    const alpha = acc / DT;
    lerpSnapshot(prev, curr, alpha, drawn);
    drawCourt(ctx, drawn, view);
  };

  const startLoop = () => {
    if (!running || raf || !visible || !pageVisible) return;
    last = performance.now();
    acc = 0;
    raf = requestAnimationFrame(frame);
  };

  const onResize = () => resizeCanvas(canvas, view);
  const ro = new ResizeObserver(onResize);
  ro.observe(canvas);
  onResize();

  const io = new IntersectionObserver(
    (entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible && pageVisible) startLoop();
      else stopLoop();
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  const onVis = () => {
    pageVisible = document.visibilityState === 'visible';
    if (visible && pageVisible) startLoop();
    else stopLoop();
  };

  const focusStage = () => canvas.focus({ preventScroll: true });

  canvas.addEventListener('pointerdown', onCanvasDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('click', focusStage);
  steer?.addEventListener('pointerdown', onSteerDown);
  steer?.addEventListener('pointermove', onPointerMove);
  steer?.addEventListener('pointerup', onPointerUp);
  steer?.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  jumpBtn?.addEventListener('pointerdown', onJumpBtn);
  root.addEventListener('pointerdown', focusStage);

  startLoop();

  return () => {
    running = false;
    stopLoop();
    ro.disconnect();
    io.disconnect();
    canvas.removeEventListener('pointerdown', onCanvasDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('click', focusStage);
    steer?.removeEventListener('pointerdown', onSteerDown);
    steer?.removeEventListener('pointermove', onPointerMove);
    steer?.removeEventListener('pointerup', onPointerUp);
    steer?.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVis);
    jumpBtn?.removeEventListener('pointerdown', onJumpBtn);
    root.removeEventListener('pointerdown', focusStage);
  };
}
