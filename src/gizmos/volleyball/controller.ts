import { VolleyballRenderer } from './renderer';
import { createSimState, createSnapshot, Rng, stepSim, writeSnapshot } from './sim';
import { WORLD, type InputState, type RenderSnapshot, type SimState } from './types';

export interface MountOptions {
  canvas: HTMLCanvasElement;
  dragSurface?: HTMLElement | null;
  jumpButton?: HTMLButtonElement | null;
}

export function mountVolleyball({ canvas, dragSurface, jumpButton }: MountOptions): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const surface: HTMLElement = dragSurface ?? canvas;
  const renderer = new VolleyballRenderer();
  const rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);
  const state: SimState = createSimState('right');
  let prevSnap: RenderSnapshot = createSnapshot(state);
  let currSnap: RenderSnapshot = createSnapshot(state);

  const input: InputState = { pointerX: null, moveDir: 0, jumpPressed: false };
  let leftDown = false, rightDown = false, isFocused = false;
  let activeDragPointerId: number | null = null;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  const onMotionChange = (e: MediaQueryListEvent) => { reducedMotion = e.matches; };
  motionQuery.addEventListener('change', onMotionChange);

  let tabHidden = document.hidden, inViewport = true, rafId = 0, lastTime = 0, accumulator = 0;
  const isRunning = () => !tabHidden && inViewport;

  const resizeCanvas = () => {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, rect.width), cssH = Math.max(150, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    renderer.resize(cssW, cssH, dpr);
    renderer.render(ctx, state, prevSnap, currSnap, 1, 0, reducedMotion);
  };

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(canvas);
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  const syncLoop = () => { if (isRunning()) startLoop(); else stopLoop(); };
  const io = new IntersectionObserver((entries) => { inViewport = entries.some((e) => e.isIntersecting); syncLoop(); }, { threshold: 0.05 });
  io.observe(canvas);
  const onVisibilityChange = () => { tabHidden = document.hidden; syncLoop(); };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const updatePointerWorldX = (clientX: number) => {
    input.pointerX = renderer.getWorldXFromCanvasX(clientX - canvas.getBoundingClientRect().left);
  };
  const triggerJump = () => { input.jumpPressed = true; };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType !== 'mouse' && document.activeElement !== canvas) canvas.focus({ preventScroll: true });

    if (e.pointerType === 'touch') {
      if (activeDragPointerId === null) {
        activeDragPointerId = e.pointerId;
        const capEl = e.target === canvas ? canvas : surface;
        try { capEl.setPointerCapture(e.pointerId); } catch {}
        updatePointerWorldX(e.clientX);
      } else {
        triggerJump();
      }
    } else {
      updatePointerWorldX(e.clientX);
      triggerJump();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && e.pointerId !== activeDragPointerId) return;
    updatePointerWorldX(e.clientX);
  };

  const onPointerUpOrCancel = (e: PointerEvent) => {
    if (e.pointerId === activeDragPointerId) { activeDragPointerId = null; input.pointerX = null; }
  };
  const onPointerLeave = (e: PointerEvent) => { if (e.pointerType === 'mouse') input.pointerX = null; };
  const onJumpBtnDown = (e: PointerEvent) => { e.preventDefault(); triggerJump(); };
  const onJumpBtnKeyDown = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); triggerJump(); } };

  const syncMoveDir = () => {
    input.moveDir = ((rightDown ? 1 : 0) - (leftDown ? 1 : 0)) as -1 | 0 | 1;
    if (input.moveDir !== 0) input.pointerX = null;
  };
  const onFocus = () => { isFocused = true; };
  const onBlur = () => { isFocused = false; leftDown = false; rightDown = false; input.moveDir = 0; };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isFocused || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); leftDown = true; syncMoveDir(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); rightDown = true; syncMoveDir(); }
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); if (!e.repeat) triggerJump(); }
    else if (e.code === 'Escape') canvas.blur();
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { leftDown = false; syncMoveDir(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { rightDown = false; syncMoveDir(); }
  };

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerUpOrCancel);
  surface.addEventListener('pointercancel', onPointerUpOrCancel);
  surface.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('focus', onFocus);
  canvas.addEventListener('blur', onBlur);
  canvas.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  if (jumpButton) {
    jumpButton.addEventListener('pointerdown', onJumpBtnDown);
    jumpButton.addEventListener('keydown', onJumpBtnKeyDown);
  }

  const tick = (now: number) => {
    if (!isRunning()) { rafId = 0; return; }
    if (lastTime === 0) lastTime = now;
    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    accumulator += rawDt;

    while (accumulator >= WORLD.FIXED_DT) {
      const tmp = prevSnap; prevSnap = currSnap; currSnap = tmp;
      stepSim(state, input, WORLD.FIXED_DT, rng, reducedMotion);
      input.jumpPressed = false;
      writeSnapshot(state, currSnap);
      accumulator -= WORLD.FIXED_DT;
    }

    renderer.render(ctx, state, prevSnap, currSnap, accumulator / WORLD.FIXED_DT, rawDt, reducedMotion);
    rafId = requestAnimationFrame(tick);
  };

  const startLoop = () => { if (rafId === 0) { lastTime = 0; rafId = requestAnimationFrame(tick); } };
  const stopLoop = () => { if (rafId !== 0) { cancelAnimationFrame(rafId); rafId = 0; } lastTime = 0; };
  if (isRunning()) startLoop();

  return () => {
    stopLoop();
    ro.disconnect();
    io.disconnect();
    window.removeEventListener('resize', resizeCanvas);
    motionQuery.removeEventListener('change', onMotionChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('pointermove', onPointerMove);
    surface.removeEventListener('pointerup', onPointerUpOrCancel);
    surface.removeEventListener('pointercancel', onPointerUpOrCancel);
    surface.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('focus', onFocus);
    canvas.removeEventListener('blur', onBlur);
    canvas.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    if (jumpButton) {
      jumpButton.removeEventListener('pointerdown', onJumpBtnDown);
      jumpButton.removeEventListener('keydown', onJumpBtnKeyDown);
    }
  };
}
