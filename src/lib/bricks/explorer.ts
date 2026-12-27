import { BRICK_CHAPTERS } from '../../data/bricks';
import { BrickRenderer, type BrickPose, type CameraOrbit } from './renderer';
import { createSpring, stepSpring, type SpringConfig, type SpringState } from './spring';

interface BrickAnimState {
  extract: SpringState;
  upperLift: SpringState;
  highlight: SpringState;
  dim: SpringState;
  intro: SpringState;
}

const SPRING_EXTRACT: SpringConfig = { stiffness: 225, damping: 21.5 };
const SPRING_LIFT: SpringConfig = { stiffness: 260, damping: 26 };
const SPRING_HIGHLIGHT: SpringConfig = { stiffness: 320, damping: 28 };
const SPRING_DIM: SpringConfig = { stiffness: 180, damping: 24 };
const SPRING_INTRO: SpringConfig = { stiffness: 210, damping: 20 };
const SPRING_ORBIT: SpringConfig = { stiffness: 140, damping: 20 };

const DEFAULT_AZIMUTH = 0.64;
const DEFAULT_ELEVATION = 0.43;
const DEFAULT_DISTANCE = 236;
const MIN_ELEVATION = 0.14;
const MAX_ELEVATION = 1.12;
const DRAG_THRESHOLD_PX = 6;

export function mountBrickExplorer(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>('[data-stage]');
  const canvas = root.querySelector<HTMLCanvasElement>('[data-canvas]');
  const liveStatus = root.querySelector<HTMLElement>('[data-live-status]');
  const items = Array.from(root.querySelectorAll<HTMLLIElement>('[data-chapter-index]'));
  const triggers = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-chapter-trigger]'));

  if (!stage || !canvas || items.length !== BRICK_CHAPTERS.length) {
    return () => {};
  }

  let renderer: BrickRenderer;
  try {
    renderer = new BrickRenderer(canvas);
  } catch {
    return () => {};
  }

  if (!renderer.isReady()) {
    return () => {};
  }

  // Reveal WebGL stage and switch chapter list into interactive note mode
  stage.hidden = false;
  root.setAttribute('data-enhanced', 'webgl');
  root.setAttribute('data-has-selection', 'false');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;

  let selectedIndex = -1;
  let hoveredIndex = -1;
  let focusedIndex = -1;

  // Camera orbit state
  const orbit: CameraOrbit = {
    azimuth: DEFAULT_AZIMUTH,
    elevation: DEFAULT_ELEVATION,
    distance: DEFAULT_DISTANCE,
  };
  let velAz = 0;
  let velEl = 0;
  let orbitTargetAz: number | null = null;
  const azSpring = createSpring(DEFAULT_AZIMUTH);

  // Entrance stagger state
  let introElapsed = reducedMotion ? 10 : 0;
  let introDone = reducedMotion;

  const anims: BrickAnimState[] = BRICK_CHAPTERS.map(() => ({
    extract: createSpring(0),
    upperLift: createSpring(0),
    highlight: createSpring(0),
    dim: createSpring(0),
    intro: createSpring(reducedMotion ? 0 : 1),
  }));

  const poses: BrickPose[] = BRICK_CHAPTERS.map(() => ({
    dx: 0,
    dy: 0,
    dz: 0,
    rx: 0,
    rz: 0,
    highlight: 0,
    selected: 0,
    dim: 0,
  }));

  // Render-on-demand loop management
  let rafId = 0;
  let lastTime = 0;
  let isVisible = true;
  let isInView = true;
  let needsFrame = true;

  // Pointer drag state
  let activePointerId: number | null = null;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let isDragging = false;
  let dragDistance = 0;

  function syncDomSelection(): void {
    root.setAttribute('data-has-selection', selectedIndex >= 0 ? 'true' : 'false');
    for (let i = 0; i < items.length; i++) {
      const active = i === selectedIndex;
      items[i].setAttribute('data-selected', active ? 'true' : 'false');
      triggers[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (liveStatus) {
      if (selectedIndex >= 0) {
        const ch = BRICK_CHAPTERS[selectedIndex];
        liveStatus.textContent = `${ch.title}, ${ch.years}. ${ch.note}`;
      } else {
        liveStatus.textContent = 'No brick selected.';
      }
    }
  }

  function updateTargets(): void {
    const peekIndex = selectedIndex === -1 ? (hoveredIndex >= 0 ? hoveredIndex : focusedIndex) : -1;
    const activeLayer =
      selectedIndex >= 0
        ? BRICK_CHAPTERS[selectedIndex].gy
        : peekIndex >= 0
          ? BRICK_CHAPTERS[peekIndex].gy
          : 999;

    for (let i = 0; i < BRICK_CHAPTERS.length; i++) {
      const a = anims[i];
      const ch = BRICK_CHAPTERS[i];
      const isSel = i === selectedIndex;
      const isHoverOrFocus = i === hoveredIndex || i === focusedIndex;

      if (isSel) {
        a.extract.target = 1.0;
      } else if (isHoverOrFocus && selectedIndex === -1) {
        a.extract.target = 0.16;
      } else {
        a.extract.target = 0.0;
      }

      if (selectedIndex >= 0 && ch.gy > activeLayer) {
        a.upperLift.target = 1.0;
      } else if (peekIndex >= 0 && ch.gy > activeLayer) {
        a.upperLift.target = 0.56;
      } else {
        a.upperLift.target = 0.0;
      }

      a.highlight.target = isHoverOrFocus ? 1.0 : 0.0;
      a.dim.target = selectedIndex >= 0 && !isSel ? 1.0 : 0.0;
    }
  }

  function selectBrick(index: number): void {
    const next = index === selectedIndex ? -1 : index;
    if (next === selectedIndex) return;
    selectedIndex = next;
    syncDomSelection();
    updateTargets();
    wake();
  }

  function clearSelection(): void {
    if (selectedIndex === -1) return;
    selectedIndex = -1;
    syncDomSelection();
    updateTargets();
    wake();
  }

  function updateCursor(): void {
    if (isDragging) {
      canvas.style.cursor = 'grabbing';
    } else if (hoveredIndex >= 0) {
      canvas.style.cursor = 'pointer';
    } else {
      canvas.style.cursor = 'grab';
    }
  }

  function wake(): void {
    needsFrame = true;
    if (!rafId && isVisible && isInView && renderer.isReady()) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop(): void {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function stepSimulation(dt: number): boolean {
    let moving = false;

    // 1. Entrance staggered drop-in
    if (!introDone) {
      introElapsed += dt;
      let anyPending = false;
      for (let i = 0; i < anims.length; i++) {
        if (introElapsed >= i * 0.055) {
          anims[i].intro.target = 0;
        } else {
          anyPending = true;
        }
        if (stepSpring(anims[i].intro, dt, SPRING_INTRO, reducedMotion)) {
          moving = true;
        }
      }
      if (anyPending) {
        moving = true;
      } else if (!moving) {
        introDone = true;
      }
    }

    // 2. Orbit inertia or keyboard step spring
    if (orbitTargetAz !== null) {
      azSpring.target = orbitTargetAz;
      const azMoving = stepSpring(azSpring, dt, SPRING_ORBIT, reducedMotion);
      orbit.azimuth = azSpring.value;
      if (azMoving) {
        moving = true;
      } else {
        orbitTargetAz = null;
      }
    } else if (!isDragging) {
      if (reducedMotion) {
        velAz = 0;
        velEl = 0;
      } else if (Math.abs(velAz) > 1e-4 || Math.abs(velEl) > 1e-4) {
        const clampedDt = Math.min(dt, 0.05);
        orbit.azimuth += velAz * clampedDt;
        orbit.elevation += velEl * clampedDt;

        // Soft clamp elevation
        if (orbit.elevation < MIN_ELEVATION) {
          orbit.elevation = MIN_ELEVATION;
          velEl = 0;
        } else if (orbit.elevation > MAX_ELEVATION) {
          orbit.elevation = MAX_ELEVATION;
          velEl = 0;
        }

        const decay = Math.exp(-7.2 * clampedDt);
        velAz *= decay;
        velEl *= decay;
        moving = true;
      } else {
        velAz = 0;
        velEl = 0;
      }
    }

    // 3. Per-brick springs
    for (let i = 0; i < BRICK_CHAPTERS.length; i++) {
      const a = anims[i];
      const ch = BRICK_CHAPTERS[i];
      const m1 = stepSpring(a.extract, dt, SPRING_EXTRACT, reducedMotion);
      const m2 = stepSpring(a.upperLift, dt, SPRING_LIFT, reducedMotion);
      const m3 = stepSpring(a.highlight, dt, SPRING_HIGHLIGHT, reducedMotion);
      const m4 = stepSpring(a.dim, dt, SPRING_DIM, reducedMotion);
      if (m1 || m2 || m3 || m4) moving = true;

      const ext = a.extract.value;
      const lift = a.upperLift.value * 3.4;
      const drop = a.intro.value * 16.0;

      poses[i].dx = ch.extract[0] * ext;
      poses[i].dy = ch.extract[1] * ext + lift + drop;
      poses[i].dz = ch.extract[2] * ext;
      poses[i].rx = ch.tilt[0] * ext;
      poses[i].rz = ch.tilt[1] * ext;
      poses[i].highlight = a.highlight.value;
      poses[i].selected = Math.max(0, Math.min(1, ext));
      poses[i].dim = a.dim.value;
    }

    return moving;
  }

  function tick(now: number): void {
    rafId = 0;
    if (!isVisible || !isInView || !renderer.isReady()) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const stillMoving = stepSimulation(dt);
    renderer.render(orbit, poses);
    needsFrame = false;

    if (stillMoving || isDragging || needsFrame) {
      rafId = requestAnimationFrame(tick);
    }
  }

  // Size synchronization
  function handleResize(): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      renderer.resize(rect.width, rect.height);
      wake();
    }
  }

  const resizeObserver = new ResizeObserver(() => handleResize());
  resizeObserver.observe(stage);

  // Stop rendering when off-screen
  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      isInView = entry ? entry.isIntersecting : true;
      if (isInView) {
        wake();
      } else {
        stopLoop();
      }
    },
    { threshold: 0.01 },
  );
  intersectionObserver.observe(stage);

  // Pointer interactions
  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (activePointerId !== null) return;

    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = performance.now();
    dragDistance = 0;
    isDragging = false;
    orbitTargetAz = null;
    velAz = 0;
    velEl = 0;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer id
    }
    wake();
  }

  function onPointerMove(e: PointerEvent): void {
    if (activePointerId === e.pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      dragDistance = Math.hypot(e.clientX - downX, e.clientY - downY);

      if (!isDragging && dragDistance > DRAG_THRESHOLD_PX) {
        isDragging = true;
        hoveredIndex = -1;
        updateTargets();
        updateCursor();
      }

      if (isDragging) {
        const sensitivity = 0.0082;
        const dAz = -dx * sensitivity;
        const dEl = dy * sensitivity;

        orbit.azimuth += dAz;
        orbit.elevation = Math.max(MIN_ELEVATION, Math.min(MAX_ELEVATION, orbit.elevation + dEl));

        const now = performance.now();
        const dtSec = Math.max(0.004, (now - lastMoveTime) / 1000);
        if (!reducedMotion) {
          const instAz = Math.max(-6, Math.min(6, dAz / dtSec));
          const instEl = Math.max(-4, Math.min(4, dEl / dtSec));
          velAz = velAz * 0.45 + instAz * 0.55;
          velEl = velEl * 0.45 + instEl * 0.55;
        }
        lastMoveTime = now;
        wake();
      }

      lastX = e.clientX;
      lastY = e.clientY;
      return;
    }

    // Hover feedback only on hover-capable mouse pointers
    if (e.pointerType === 'mouse' && activePointerId === null) {
      const hit = renderer.pick(e.clientX, e.clientY);
      if (hit !== hoveredIndex) {
        hoveredIndex = hit;
        updateTargets();
        updateCursor();
        wake();
      }
    }
  }

  function finishPointer(e: PointerEvent, allowTap: boolean): void {
    if (activePointerId !== e.pointerId) return;
    const wasDragging = isDragging;
    activePointerId = null;
    isDragging = false;

    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    if (allowTap && !wasDragging && dragDistance <= DRAG_THRESHOLD_PX) {
      velAz = 0;
      velEl = 0;
      const hit = renderer.pick(e.clientX, e.clientY);
      if (hit >= 0) {
        selectBrick(hit);
      } else {
        clearSelection();
      }
    } else if (wasDragging && performance.now() - lastMoveTime > 90) {
      // Pointer paused before releasing -> stop coasting
      velAz = 0;
      velEl = 0;
    }

    if (e.pointerType === 'mouse') {
      hoveredIndex = renderer.pick(e.clientX, e.clientY);
      updateTargets();
    }
    updateCursor();
    wake();
  }

  function onPointerUp(e: PointerEvent): void {
    finishPointer(e, true);
  }

  function onPointerCancel(e: PointerEvent): void {
    finishPointer(e, false);
  }

  function onPointerLeave(): void {
    if (activePointerId !== null) return;
    if (hoveredIndex !== -1) {
      hoveredIndex = -1;
      updateTargets();
      updateCursor();
      wake();
    }
  }

  // Keyboard & trigger interactions
  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && selectedIndex >= 0) {
      e.preventDefault();
      clearSelection();
      return;
    }

    if (!root.contains(document.activeElement)) return;

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const step = (e.key === 'ArrowLeft' ? -1 : 1) * 0.58;
      azSpring.value = orbit.azimuth;
      azSpring.velocity = 0;
      orbitTargetAz = (orbitTargetAz ?? orbit.azimuth) + step;
      velAz = 0;
      velEl = 0;
      wake();
    }
  }

  const triggerHandlers: Array<{
    el: HTMLButtonElement;
    click: () => void;
    focus: () => void;
    blur: () => void;
    keydown: (e: KeyboardEvent) => void;
  }> = [];

  triggers.forEach((btn, idx) => {
    const onClick = () => {
      selectBrick(idx);
    };
    const onFocus = () => {
      focusedIndex = idx;
      updateTargets();
      wake();
    };
    const onBlur = () => {
      if (focusedIndex === idx) {
        focusedIndex = -1;
        updateTargets();
        wake();
      }
    };
    const onTriggerKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(triggers.length - 1, idx + 1);
        triggers[next].focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const prev = Math.max(0, idx - 1);
        triggers[prev].focus();
      }
    };

    btn.addEventListener('click', onClick);
    btn.addEventListener('focus', onFocus);
    btn.addEventListener('blur', onBlur);
    btn.addEventListener('keydown', onTriggerKey);
    triggerHandlers.push({ el: btn, click: onClick, focus: onFocus, blur: onBlur, keydown: onTriggerKey });
  });

  // Visibility, reduced motion, WebGL context loss, and bfcache lifecycle
  function onVisibilityChange(): void {
    isVisible = !document.hidden;
    if (isVisible) {
      wake();
    } else {
      stopLoop();
    }
  }

  function onMotionChange(e: MediaQueryListEvent): void {
    reducedMotion = e.matches;
    if (reducedMotion) {
      introDone = true;
      for (const a of anims) {
        a.intro.value = 0;
        a.intro.target = 0;
        a.intro.velocity = 0;
      }
      velAz = 0;
      velEl = 0;
      wake();
    }
  }

  function onContextLost(e: Event): void {
    e.preventDefault();
    stopLoop();
  }

  function onContextRestored(): void {
    if (renderer.initGl()) {
      handleResize();
      wake();
    }
  }

  function onPageHide(): void {
    stopLoop();
    renderer.dispose();
  }

  function onPageShow(e: PageTransitionEvent): void {
    if (e.persisted || !renderer.isReady()) {
      if (renderer.initGl()) {
        handleResize();
        wake();
      }
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  motionQuery.addEventListener('change', onMotionChange);

  // Initial layout, state, and render
  updateTargets();
  syncDomSelection();
  updateCursor();
  handleResize();

  // Render first frame synchronously if reduced motion so initial paint is settled
  if (reducedMotion) {
    stepSimulation(0.016);
    renderer.render(orbit, poses);
  } else {
    wake();
  }

  return () => {
    stopLoop();
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    motionQuery.removeEventListener('change', onMotionChange);
    for (const h of triggerHandlers) {
      h.el.removeEventListener('click', h.click);
      h.el.removeEventListener('focus', h.focus);
      h.el.removeEventListener('blur', h.blur);
      h.el.removeEventListener('keydown', h.keydown);
    }
    renderer.dispose();
  };
}
