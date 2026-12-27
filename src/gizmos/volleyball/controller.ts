import { VolleyballRenderer } from './renderer';
import { captureSnapshot, createSimState, Rng, stepSim } from './sim';
import { WORLD, type InputState, type RenderSnapshot, type SimState } from './types';

export interface MountOptions {
  canvas: HTMLCanvasElement;
  jumpButton?: HTMLButtonElement | null;
}

export function mountVolleyball({ canvas, jumpButton }: MountOptions): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const renderer = new VolleyballRenderer();
  const rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);
  const state: SimState = createSimState('right');

  let prevSnap: RenderSnapshot = captureSnapshot(state);
  let currSnap: RenderSnapshot = captureSnapshot(state);

  const input: InputState = {
    pointerX: null,
    moveDir: 0,
    jumpPressed: false,
    jumpHeld: false,
  };

  // Keyboard state (only active when canvas is focused!)
  let leftDown = false;
  let rightDown = false;
  let activeDragPointerId: number | null = null;
  let isFocused = false;

  // Reduced motion preference
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  const onMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches;
  };
  motionQuery.addEventListener('change', onMotionChange);

  // Pause cleanly when tab hidden or canvas off screen
  let tabHidden = document.hidden;
  let inViewport = true;
  let rafId = 0;
  let lastTime = 0;
  let accumulator = 0;

  const isRunning = () => !tabHidden && inViewport;

  const resizeCanvas = () => {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, rect.width);
    const cssH = Math.max(150, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    renderer.resize(cssW, cssH, dpr);
    // Immediate crisp draw on resize
    renderer.render(ctx, state, prevSnap, currSnap, 1, 0, reducedMotion);
  };

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(canvas);
  resizeCanvas();

  const io = new IntersectionObserver(
    (entries) => {
      inViewport = entries.some((entry) => entry.isIntersecting);
      if (isRunning()) {
        startLoop();
      } else {
        stopLoop();
      }
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  const onVisibilityChange = () => {
    tabHidden = document.hidden;
    if (isRunning()) {
      startLoop();
    } else {
      stopLoop();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Pointer & Touch handling
  const updatePointerWorldX = (clientX: number) => {
    const rect = canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    input.pointerX = renderer.getWorldXFromCanvasX(localX);
  };

  const triggerJump = () => {
    input.jumpPressed = true;
    input.jumpHeld = true;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // On mouse click, native mousedown focuses <canvas tabindex="0"> without triggering :focus-visible;
    // on touch/pen, focus explicitly without scrolling.
    if (e.pointerType !== 'mouse' && document.activeElement !== canvas) {
      canvas.focus({ preventScroll: true });
    }

    if (e.pointerType === 'touch') {
      if (activeDragPointerId === null) {
        // First finger drags to move
        activeDragPointerId = e.pointerId;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors in synthetic test environments
        }
        updatePointerWorldX(e.clientX);
      } else {
        // Second simultaneous finger tap triggers Jump / Spike while dragging!
        triggerJump();
      }
    } else {
      // Desktop mouse/pen: move + click jumps/spikes!
      updatePointerWorldX(e.clientX);
      triggerJump();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (e.pointerId !== activeDragPointerId) return;
      updatePointerWorldX(e.clientX);
    } else {
      // Desktop hover steers smoothly (keyboard movement clears pointerX until mouse moves again)
      updatePointerWorldX(e.clientX);
    }
  };

  const onPointerUpOrCancel = (e: PointerEvent) => {
    if (e.pointerId === activeDragPointerId) {
      activeDragPointerId = null;
      input.pointerX = null;
    }
    input.jumpHeld = false;
  };

  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      input.pointerX = null;
    }
  };

  // Dedicated mobile Jump / Spike trigger (works simultaneously with canvas drag!)
  const onJumpBtnDown = (e: PointerEvent) => {
    e.preventDefault();
    triggerJump();
  };
  const onJumpBtnUp = () => {
    input.jumpHeld = false;
  };
  const onJumpBtnKeyDown = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      triggerJump();
    }
  };

  // Focus-scoped keyboard controls (never hijack page scroll or browser shortcuts, never trap Tab!)
  const syncMoveDir = () => {
    input.moveDir = (rightDown ? 1 : 0) - (leftDown ? 1 : 0) as -1 | 0 | 1;
    if (input.moveDir !== 0) {
      input.pointerX = null;
    }
  };

  const onFocus = () => {
    isFocused = true;
  };
  const onBlur = () => {
    isFocused = false;
    leftDown = false;
    rightDown = false;
    input.moveDir = 0;
    input.jumpHeld = false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isFocused) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        leftDown = true;
        syncMoveDir();
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        rightDown = true;
        syncMoveDir();
        break;
      case 'Space':
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        if (!e.repeat) {
          triggerJump();
        }
        break;
      case 'Escape':
        canvas.blur();
        break;
      default:
        // Never intercept Tab or any other navigation/assistive key
        break;
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        leftDown = false;
        syncMoveDir();
        break;
      case 'ArrowRight':
      case 'KeyD':
        rightDown = false;
        syncMoveDir();
        break;
      case 'Space':
      case 'ArrowUp':
      case 'KeyW':
        input.jumpHeld = false;
        break;
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUpOrCancel);
  canvas.addEventListener('pointercancel', onPointerUpOrCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('focus', onFocus);
  canvas.addEventListener('blur', onBlur);
  canvas.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  if (jumpButton) {
    jumpButton.addEventListener('pointerdown', onJumpBtnDown);
    jumpButton.addEventListener('pointerup', onJumpBtnUp);
    jumpButton.addEventListener('pointercancel', onJumpBtnUp);
    jumpButton.addEventListener('keydown', onJumpBtnKeyDown);
  }

  // Fixed-timestep loop with accumulator and interpolated rendering (identical at 60Hz & 144Hz)
  const tick = (now: number) => {
    if (!isRunning()) {
      rafId = 0;
      return;
    }

    if (lastTime === 0) lastTime = now;
    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    accumulator += rawDt;

    while (accumulator >= WORLD.FIXED_DT) {
      prevSnap = currSnap;
      stepSim(state, input, WORLD.FIXED_DT, rng, reducedMotion);
      // Edge-triggered jump is consumed on the first simulation step
      input.jumpPressed = false;
      currSnap = captureSnapshot(state);
      accumulator -= WORLD.FIXED_DT;
    }

    const alpha = accumulator / WORLD.FIXED_DT;
    renderer.render(ctx, state, prevSnap, currSnap, alpha, rawDt, reducedMotion);
    rafId = requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (rafId !== 0) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTime = 0;
  };

  if (isRunning()) startLoop();

  return () => {
    stopLoop();
    ro.disconnect();
    io.disconnect();
    motionQuery.removeEventListener('change', onMotionChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUpOrCancel);
    canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('focus', onFocus);
    canvas.removeEventListener('blur', onBlur);
    canvas.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    if (jumpButton) {
      jumpButton.removeEventListener('pointerdown', onJumpBtnDown);
      jumpButton.removeEventListener('pointerup', onJumpBtnUp);
      jumpButton.removeEventListener('pointercancel', onJumpBtnUp);
      jumpButton.removeEventListener('keydown', onJumpBtnKeyDown);
    }
  };
}
