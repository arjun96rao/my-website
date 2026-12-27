import { BRICK_CHAPTERS } from '../../data/bricks';
import { BrickRenderer, type BrickPose, type CameraOrbit } from './renderer';

interface Spring { value: number; velocity: number; target: number; }
type SpringCfg = readonly [number, number];

const SPRING_EXTRACT: SpringCfg = [225, 22.5];
const SPRING_HIGHLIGHT: SpringCfg = [320, 28];
const SPRING_INTRO: SpringCfg = [210, 20];
const SPRING_ORBIT: SpringCfg = [140, 20];

const DEFAULT_AZIMUTH = 0.64, DEFAULT_ELEVATION = 0.43, DEFAULT_DISTANCE = 212;
const MIN_EL = 0.14, MAX_EL = 1.12, DRAG_PX = 6, TRAIL_MS = 90, SENS = 0.0082;
const UPPER_LIFT = 5.6, BASE_LIFT = 0.8, CLEAR_LIFT = 2.6;

const makeSpring = (v = 0): Spring => ({ value: v, velocity: 0, target: v });

function stepSpring(s: Spring, dt: number, [k, d]: SpringCfg, instant: boolean): boolean {
  if (instant) {
    const moved = Math.abs(s.target - s.value) > 1e-5;
    s.value = s.target; s.velocity = 0;
    return moved;
  }
  let rem = Math.min(dt, 0.05);
  while (rem > 1e-6) {
    const h = rem > 1 / 240 ? 1 / 240 : rem;
    s.velocity += ((s.target - s.value) * k - s.velocity * d) * h;
    s.value += s.velocity * h;
    rem -= h;
  }
  if (Math.abs(s.target - s.value) < 1e-4 && Math.abs(s.velocity) < 1e-4) {
    s.value = s.target; s.velocity = 0;
    return false;
  }
  return true;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function mountBrickExplorer(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>('[data-stage]');
  const canvas = root.querySelector<HTMLCanvasElement>('[data-canvas]');
  const liveStatus = root.querySelector<HTMLElement>('[data-live-status]');
  const items = Array.from(root.querySelectorAll<HTMLLIElement>('[data-chapter-index]'));
  const triggers = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-chapter-trigger]'));
  if (!stage || !canvas || items.length !== BRICK_CHAPTERS.length) return () => {};

  let renderer: BrickRenderer;
  try { renderer = new BrickRenderer(canvas); } catch { return () => {}; }
  if (!renderer.isReady()) return () => {};

  stage.hidden = false;
  root.setAttribute('data-enhanced', 'webgl');
  root.setAttribute('data-has-selection', 'false');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  let selectedIndex = -1, hoveredIndex = -1, focusedIndex = -1;

  const orbit: CameraOrbit = { azimuth: DEFAULT_AZIMUTH, elevation: DEFAULT_ELEVATION, distance: DEFAULT_DISTANCE };
  let velAz = 0, velEl = 0, orbitTargetAz: number | null = null;
  const azSpring = makeSpring(DEFAULT_AZIMUTH);
  let introElapsed = reducedMotion ? 10 : 0, introDone = reducedMotion;

  const anims = BRICK_CHAPTERS.map(() => ({
    extract: makeSpring(0), highlight: makeSpring(0), intro: makeSpring(reducedMotion ? 0 : 1),
  }));
  const poses: BrickPose[] = BRICK_CHAPTERS.map(() => ({
    dx: 0, dy: 0, dz: 0, rx: 0, rz: 0, highlight: 0, selected: 0,
  }));
  const layerGap = new Float32Array(BRICK_CHAPTERS.reduce((m, c) => Math.max(m, c.gy), 0) + 1);

  let rafId = 0, lastTime = 0, isVisible = true, isInView = true;
  const activePointers = new Set<number>();
  let activePointerId: number | null = null, multiTouch = false;
  let downX = 0, downY = 0, lastX = 0, lastY = 0, isDragging = false, dragDistance = 0;
  const trail: Array<[number, number, number]> = [];

  function syncDom(): void {
    root.setAttribute('data-has-selection', selectedIndex >= 0 ? 'true' : 'false');
    items.forEach((item, i) => {
      const on = i === selectedIndex ? 'true' : 'false';
      item.setAttribute('data-selected', on);
      triggers[i].setAttribute('aria-pressed', on);
    });
    if (liveStatus) {
      liveStatus.textContent = selectedIndex >= 0
        ? `${BRICK_CHAPTERS[selectedIndex].title}, ${BRICK_CHAPTERS[selectedIndex].years}. ${BRICK_CHAPTERS[selectedIndex].note}`
        : 'No brick selected.';
    }
  }

  function updateTargets(): void {
    anims.forEach((a, i) => {
      const isCue = i === hoveredIndex || i === focusedIndex;
      // Hover stays within the pure vertical lift zone (< 0.30) so bricks lift off studs without shearing.
      a.extract.target = i === selectedIndex ? 1.0 : isCue && selectedIndex === -1 ? 0.16 : 0.0;
      a.highlight.target = isCue ? 1.0 : 0.0;
    });
  }

  function selectBrick(index: number): void {
    const next = index === selectedIndex ? -1 : index;
    if (next === selectedIndex) return;
    selectedIndex = next;
    syncDom(); updateTargets(); wake();
  }

  const updateCursor = () => {
    canvas.style.cursor = isDragging ? 'grabbing' : hoveredIndex >= 0 ? 'pointer' : 'grab';
  };
  const wake = () => {
    if (!rafId && isVisible && isInView && renderer.isReady()) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  const stopLoop = () => { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } };

  function stepSimulation(dt: number): boolean {
    let moving = false;

    if (!introDone) {
      introElapsed += dt;
      let pending = false;
      for (let i = 0; i < anims.length; i++) {
        if (introElapsed >= i * 0.055) anims[i].intro.target = 0;
        else pending = true;
        if (stepSpring(anims[i].intro, dt, SPRING_INTRO, reducedMotion)) moving = true;
      }
      if (pending) moving = true;
      else if (!moving) introDone = true;
    }

    if (orbitTargetAz !== null) {
      azSpring.target = orbitTargetAz;
      const azMoving = stepSpring(azSpring, dt, SPRING_ORBIT, reducedMotion);
      orbit.azimuth = azSpring.value;
      if (azMoving) moving = true;
      else orbitTargetAz = null;
    } else if (!isDragging) {
      if (reducedMotion || (Math.abs(velAz) <= 1e-4 && Math.abs(velEl) <= 1e-4)) {
        velAz = velEl = 0;
      } else {
        const cdt = Math.min(dt, 0.05);
        orbit.azimuth += velAz * cdt;
        orbit.elevation += velEl * cdt;
        if (orbit.elevation < MIN_EL) { orbit.elevation = MIN_EL; velEl = 0; }
        else if (orbit.elevation > MAX_EL) { orbit.elevation = MAX_EL; velEl = 0; }
        const decay = Math.exp(-7.2 * cdt);
        velAz *= decay; velEl *= decay;
        moving = true;
      }
    }

    layerGap.fill(0);
    for (let i = 0; i < BRICK_CHAPTERS.length; i++) {
      const a = anims[i];
      if (stepSpring(a.extract, dt, SPRING_EXTRACT, reducedMotion)) moving = true;
      if (stepSpring(a.highlight, dt, SPRING_HIGHLIGHT, reducedMotion)) moving = true;
      const gap = smoothstep(0.0, 0.26, a.extract.value) * UPPER_LIFT;
      const gy = BRICK_CHAPTERS[i].gy;
      if (gap > layerGap[gy]) layerGap[gy] = gap;
    }

    // Phased lift-then-slide keeps bricks clear of 1.7mm studs both opening and closing.
    for (let i = 0; i < BRICK_CHAPTERS.length; i++) {
      const a = anims[i], ch = BRICK_CHAPTERS[i], ext = a.extract.value;
      let cumLift = 0;
      for (let g = 0; g < ch.gy; g++) cumLift += layerGap[g];
      const baseLift = ch.gy === 0 ? BASE_LIFT : CLEAR_LIFT;
      const liftY = baseLift * smoothstep(0.04, 0.30, ext);
      const u = Math.max(0, (ext - 0.30) / 0.70);
      const slideT = (1.08 * u * u) / (u + 0.08);
      poses[i].dx = ch.extract[0] * slideT;
      poses[i].dy = cumLift + liftY + (ch.extract[1] - baseLift) * slideT + a.intro.value * 16.0;
      poses[i].dz = ch.extract[2] * slideT;
      poses[i].rx = ch.tilt[0] * slideT;
      poses[i].rz = ch.tilt[1] * slideT;
      poses[i].highlight = a.highlight.value;
      poses[i].selected = Math.max(0, Math.min(1, ext));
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
    if (stillMoving || isDragging) rafId = requestAnimationFrame(tick);
  }

  const handleResize = () => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { renderer.resize(r.width, r.height); wake(); }
  };

  const ro = new ResizeObserver(handleResize);
  ro.observe(stage);
  const io = new IntersectionObserver(([e]) => {
    isInView = e ? e.isIntersecting : true;
    if (isInView) wake(); else stopLoop();
  }, { threshold: 0.01 });
  io.observe(stage);

  const ac = new AbortController();
  const sig = { signal: ac.signal };
  const pruneTrail = (now: number) => { while (trail.length > 2 && now - trail[0][0] > TRAIL_MS) trail.shift(); };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) { multiTouch = true; return; }
    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    downX = lastX = e.clientX; downY = lastY = e.clientY;
    dragDistance = 0; isDragging = false; orbitTargetAz = null; velAz = velEl = 0;
    trail.length = 0; trail.push([performance.now(), e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    wake();
  }, sig);

  canvas.addEventListener('pointermove', (e) => {
    if (activePointerId === e.pointerId) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      dragDistance = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (!isDragging && dragDistance > DRAG_PX) {
        isDragging = true; hoveredIndex = -1; updateTargets(); updateCursor();
      }
      if (isDragging) {
        orbit.azimuth -= dx * SENS;
        orbit.elevation = Math.max(MIN_EL, Math.min(MAX_EL, orbit.elevation + dy * SENS));
        const now = performance.now();
        trail.push([now, e.clientX, e.clientY]); pruneTrail(now);
        wake();
      }
      lastX = e.clientX; lastY = e.clientY;
      return;
    }
    if (e.pointerType === 'mouse' && activePointerId === null) {
      const hit = renderer.pick(e.clientX, e.clientY);
      if (hit !== hoveredIndex) { hoveredIndex = hit; updateTargets(); updateCursor(); wake(); }
    }
  }, sig);

  function finishPointer(e: PointerEvent, allowTap: boolean): void {
    activePointers.delete(e.pointerId);
    const hadMulti = multiTouch;
    if (activePointers.size === 0) multiTouch = false;
    if (activePointerId !== e.pointerId) return;

    const wasDragging = isDragging;
    activePointerId = null; isDragging = false;
    try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch {}

    if (allowTap && !hadMulti && !wasDragging && dragDistance <= DRAG_PX) {
      velAz = velEl = 0;
      const hit = renderer.pick(e.clientX, e.clientY);
      if (hit >= 0) selectBrick(hit);
      else if (selectedIndex >= 0) selectBrick(selectedIndex);
    } else if (wasDragging && !reducedMotion) {
      const now = performance.now();
      pruneTrail(now);
      const first = trail[0], last = trail[trail.length - 1];
      const dtSec = first && last ? (last[0] - first[0]) / 1000 : 0;
      if (last && now - last[0] <= TRAIL_MS && dtSec > 0.008) {
        velAz = Math.max(-6, Math.min(6, (-(last[1] - first[1]) * SENS) / dtSec));
        velEl = Math.max(-4, Math.min(4, ((last[2] - first[2]) * SENS) / dtSec));
      } else velAz = velEl = 0;
    }
    if (e.pointerType === 'mouse') { hoveredIndex = renderer.pick(e.clientX, e.clientY); updateTargets(); }
    updateCursor(); wake();
  }

  canvas.addEventListener('pointerup', (e) => finishPointer(e, true), sig);
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, false), sig);
  canvas.addEventListener('pointerleave', () => {
    if (activePointerId === null && hoveredIndex !== -1) { hoveredIndex = -1; updateTargets(); updateCursor(); wake(); }
  }, sig);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selectedIndex >= 0) { e.preventDefault(); selectBrick(selectedIndex); return; }
    if (!root.contains(document.activeElement)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      azSpring.value = orbit.azimuth; azSpring.velocity = 0;
      orbitTargetAz = (orbitTargetAz ?? orbit.azimuth) + (e.key === 'ArrowLeft' ? -0.58 : 0.58);
      velAz = velEl = 0; wake();
    }
  }, sig);

  triggers.forEach((btn, idx) => {
    btn.addEventListener('click', () => selectBrick(idx), sig);
    btn.addEventListener('focus', () => { focusedIndex = idx; updateTargets(); wake(); }, sig);
    btn.addEventListener('blur', () => { if (focusedIndex === idx) { focusedIndex = -1; updateTargets(); wake(); } }, sig);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        triggers[Math.max(0, Math.min(triggers.length - 1, idx + (e.key === 'ArrowUp' ? 1 : -1)))].focus();
      }
    }, sig);
  });

  document.addEventListener('visibilitychange', () => { isVisible = !document.hidden; if (isVisible) wake(); else stopLoop(); }, sig);
  motionQuery.addEventListener('change', (e) => {
    reducedMotion = e.matches;
    if (reducedMotion) {
      introDone = true;
      for (const a of anims) a.intro.value = a.intro.target = a.intro.velocity = 0;
      velAz = velEl = 0; wake();
    }
  }, sig);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stopLoop(); renderer.handleContextLost(); }, sig);
  canvas.addEventListener('webglcontextrestored', () => { if (renderer.initGl()) { handleResize(); wake(); } }, sig);
  window.addEventListener('pagehide', (e) => { stopLoop(); if (!e.persisted) renderer.dispose(); }, sig);
  window.addEventListener('pageshow', (e) => { if ((e.persisted || !renderer.isReady()) && renderer.initGl()) { handleResize(); wake(); } }, sig);

  updateTargets(); syncDom(); updateCursor(); handleResize();
  if (reducedMotion) { stepSimulation(0.016); renderer.render(orbit, poses); }
  else wake();

  return () => { stopLoop(); ro.disconnect(); io.disconnect(); ac.abort(); renderer.dispose(); };
}
