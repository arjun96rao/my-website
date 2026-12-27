import { createThread } from './thread';
import { LABS, type LabId, type LabInstance } from './types';
import { createRomLab } from './labs/romLab';

const labLoaders: Record<Exclude<LabId, 'rom'>, () => Promise<LabInstance>> = {
  print: () => import('./labs/printLab').then((m) => m.createPrintLab()),
  poker: () => import('./labs/pokerLab').then((m) => m.createPokerLab()),
  optics: () => import('./labs/opticsLab').then((m) => m.createOpticsLab()),
};

export function mountCuriosityEngine(root: HTMLElement): () => void {
  const threadCanvas = root.querySelector<HTMLCanvasElement>('[data-thread-canvas]');
  const stageCanvas = root.querySelector<HTMLCanvasElement>('[data-stage-canvas]');
  const questionEl = root.querySelector<HTMLElement>('[data-question]');
  const captionEl = root.querySelector<HTMLElement>('[data-caption]');
  const controlsWrap = root.querySelector<HTMLElement>('[data-controls]');
  const tabListEl = root.querySelector<HTMLElement>('[role="tablist"]');

  if (!threadCanvas || !stageCanvas || !questionEl || !captionEl || !controlsWrap) {
    return () => {};
  }

  const stageCtx = stageCanvas.getContext('2d')!;
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;

  const labs: Partial<Record<LabId, LabInstance>> = {};
  const loadingLabs: Partial<Record<LabId, Promise<LabInstance>>> = {};
  const lastSyncedState: Partial<Record<LabId, string>> = {};

  let activeIdx = 0;
  let activeLab: LabInstance | null = null;
  let selectToken = 0;

  let stageWidth = 600;
  let stageHeight = 348;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cachedStageRect: DOMRect | null = null;

  let rafId = 0;
  let lastTime = performance.now();
  let destroyed = false;
  let isPageVisible = !document.hidden;
  let isInViewport = true;

  let threadDirty = true;
  let stageDirty = true;
  let threadAwake = false;
  let stageAwake = false;

  function scheduleFrame() {
    if (destroyed || !isPageVisible || !isInViewport || rafId !== 0) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function wakeThread() {
    threadDirty = true;
    threadAwake = true;
    scheduleFrame();
  }

  function wakeStage() {
    stageDirty = true;
    stageAwake = true;
    scheduleFrame();
  }

  function pauseLoop() {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function refreshStageRect() {
    const rect = stageCanvas!.getBoundingClientRect();
    if (rect.width >= 10) cachedStageRect = rect;
  }

  function sizeStage() {
    const rect = stageCanvas!.getBoundingClientRect();
    if (rect.width < 10) return;
    cachedStageRect = rect;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    stageWidth = rect.width;
    stageHeight = rect.height;
    stageCanvas!.width = Math.round(stageWidth * dpr);
    stageCanvas!.height = Math.round(stageHeight * dpr);
    if (activeLab) {
      activeLab.resize(stageWidth, stageHeight, dpr);
      wakeStage();
    }
  }

  function syncControlPanels(id: LabId) {
    const panels = controlsWrap!.querySelectorAll<HTMLElement>('[data-lab-controls]');
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.labControls !== id;
    });

    const tabBtns = root.querySelectorAll<HTMLButtonElement>('[data-lab-tab]');
    tabBtns.forEach((btn, idx) => {
      const selected = idx === activeIdx;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.setAttribute('tabindex', selected ? '0' : '-1');
    });
  }

  function formatParamValue(id: LabId, key: string, value: number | string | boolean): string {
    if (id === 'rom' && key === 'wildLevel') return `Lv. ${value}`;
    if (id === 'print' && key === 'angle') return `${value}°`;
    if (id === 'poker' && key === 'call') return `$${value}`;
    return String(value);
  }

  function syncInputsFromLab(lab: LabInstance, force = false) {
    const state = lab.getState();
    const serialized = JSON.stringify(state);
    if (!force && lastSyncedState[lab.id] === serialized) return;
    lastSyncedState[lab.id] = serialized;

    const panel = controlsWrap!.querySelector<HTMLElement>(`[data-lab-controls="${lab.id}"]`);
    if (!panel) return;

    panel.querySelectorAll<HTMLInputElement>('input[data-param]').forEach((input) => {
      const key = input.dataset.param!;
      if (key in state) {
        if (input.type === 'checkbox') {
          const nextChecked = Boolean(state[key]);
          if (input.checked !== nextChecked) input.checked = nextChecked;
        } else {
          const nextVal = String(state[key]);
          if (input.value !== nextVal) input.value = nextVal;
          const out = panel.querySelector<HTMLElement>(`[data-param-value="${key}"]`);
          if (out) out.textContent = formatParamValue(lab.id, key, state[key]);
        }
      }
    });

    panel.querySelectorAll<HTMLButtonElement>('button[data-param]').forEach((btn) => {
      const key = btn.dataset.param!;
      const val = btn.dataset.value!;
      const active = String(state[key]) === val;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function initLabInstance(id: LabId, instance: LabInstance): LabInstance {
    instance.init({
      width: stageWidth,
      height: stageHeight,
      dpr,
      reducedMotion,
      onCaptionChange: (text) => {
        if (LABS[activeIdx].id === id && captionEl!.textContent !== text) {
          captionEl!.textContent = text;
        }
      },
      requestRender: () => {
        if (LABS[activeIdx].id === id) {
          wakeStage();
        }
      },
    });
    labs[id] = instance;
    return instance;
  }

  function ensureLab(id: LabId): Promise<LabInstance> {
    if (labs[id]) return Promise.resolve(labs[id]!);
    if (id === 'rom') {
      return Promise.resolve(initLabInstance('rom', createRomLab()));
    }
    if (!loadingLabs[id]) {
      loadingLabs[id] = labLoaders[id]().then((inst) => {
        delete loadingLabs[id];
        if (destroyed) {
          inst.destroy();
          return inst;
        }
        return initLabInstance(id, inst);
      });
    }
    return loadingLabs[id]!;
  }

  function activateLab(lab: LabInstance) {
    activeLab = lab;
    lab.setReducedMotion(reducedMotion);
    lab.resize(stageWidth, stageHeight, dpr);
    syncInputsFromLab(lab, true);
    wakeStage();
  }

  function selectLab(index: number) {
    activeIdx = ((index % LABS.length) + LABS.length) % LABS.length;
    const token = ++selectToken;
    const meta = LABS[activeIdx];

    root.style.setProperty('--lab-accent', meta.accent);
    questionEl!.textContent = meta.question;
    stageCanvas!.setAttribute('aria-label', meta.ariaLabel);
    captionEl!.textContent = meta.caption;
    syncControlPanels(meta.id);

    const existing = labs[meta.id];
    if (existing) {
      activateLab(existing);
      return;
    }

    // Clear canvas cleanly while lazy chunk loads
    activeLab = null;
    stageCtx.clearRect(0, 0, stageCanvas!.width, stageCanvas!.height);

    ensureLab(meta.id).then((loaded) => {
      if (destroyed || token !== selectToken) return;
      activateLab(loaded);
    });
  }

  const thread = createThread(
    threadCanvas,
    (idx) => {
      selectLab(idx);
    },
    wakeThread,
    reducedMotion,
  );

  // Measure initial stage dimensions
  const initRect = stageCanvas.getBoundingClientRect();
  cachedStageRect = initRect.width >= 10 ? initRect : null;
  stageWidth = Math.max(300, initRect.width || 600);
  stageHeight = Math.max(260, initRect.height || 348);
  stageCanvas.width = Math.round(stageWidth * dpr);
  stageCanvas.height = Math.round(stageHeight * dpr);

  function stagePoint(e: PointerEvent) {
    const r = cachedStageRect ?? stageCanvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function safeReleaseStageCapture(pointerId: number) {
    try {
      if (stageCanvas!.hasPointerCapture(pointerId)) {
        stageCanvas!.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore release errors
    }
  }

  function onStagePointerEnter() {
    refreshStageRect();
  }

  function onStagePointerDown(e: PointerEvent) {
    if (e.button !== 0 || !activeLab) return;
    refreshStageRect();
    const pt = stagePoint(e);
    const handled = activeLab.onPointerDown(pt.x, pt.y, e.pointerId);
    if (handled) {
      try {
        stageCanvas!.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      syncInputsFromLab(activeLab);
      wakeStage();
    }
  }

  function onStagePointerMove(e: PointerEvent) {
    if (!activeLab) return;
    const pt = stagePoint(e);
    activeLab.onPointerMove(pt.x, pt.y, e.pointerId);
    if (e.buttons > 0) {
      syncInputsFromLab(activeLab);
    }
  }

  function onStagePointerUp(e: PointerEvent) {
    if (!activeLab) return;
    const pt = stagePoint(e);
    activeLab.onPointerUp(pt.x, pt.y, e.pointerId);
    safeReleaseStageCapture(e.pointerId);
    syncInputsFromLab(activeLab);
    wakeStage();
  }

  function onStagePointerCancel(e: PointerEvent) {
    if (!activeLab) return;
    const pt = stagePoint(e);
    activeLab.onPointerUp(pt.x, pt.y, e.pointerId);
    safeReleaseStageCapture(e.pointerId);
    wakeStage();
  }

  function onControlInput(e: Event) {
    const target = e.target as HTMLInputElement | null;
    if (!target || !target.dataset.param || !activeLab) return;
    const key = target.dataset.param;
    const val = target.type === 'checkbox' ? target.checked : Number(target.value);
    activeLab.setParam(key, val);
    syncInputsFromLab(activeLab);
    wakeStage();
  }

  function onControlClick(e: Event) {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
    if (!btn || !activeLab) return;
    if (btn.dataset.param && btn.dataset.value !== undefined) {
      const key = btn.dataset.param;
      const raw = btn.dataset.value;
      const parsed: string | number | boolean =
        raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? Number(raw) : raw;
      activeLab.setParam(key, parsed);
      syncInputsFromLab(activeLab);
      wakeStage();
      return;
    }
    if (btn.dataset.action) {
      activeLab.triggerAction(btn.dataset.action);
      syncInputsFromLab(activeLab);
      wakeStage();
    }
  }

  function onTabListClick(e: Event) {
    const tabBtn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-lab-tab]');
    if (!tabBtn) return;
    const idx = Number(tabBtn.dataset.labTab);
    if (!Number.isNaN(idx)) {
      thread.setActive(idx, 195);
      selectLab(idx);
    }
  }

  function onTabListKeyDown(e: KeyboardEvent) {
    if (!tabListEl) return;
    const tabs = Array.from(tabListEl.querySelectorAll<HTMLButtonElement>('[data-lab-tab]'));
    if (tabs.length === 0) return;

    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (activeIdx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (activeIdx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx !== -1) {
      e.preventDefault();
      thread.setActive(nextIdx, 195);
      selectLab(nextIdx);
      tabs[nextIdx]?.focus();
    }
  }

  function onStageKeyDown(e: KeyboardEvent) {
    if (!activeLab || !activeLab.onKeyDown) return;
    if (activeLab.onKeyDown(e.key)) {
      e.preventDefault();
      syncInputsFromLab(activeLab);
      wakeStage();
    }
  }

  function onVisibilityChange() {
    isPageVisible = !document.hidden;
    if (!isPageVisible) {
      pauseLoop();
    } else if (threadAwake || stageAwake || threadDirty || stageDirty) {
      scheduleFrame();
    }
  }

  function onMotionChange(e: MediaQueryListEvent) {
    reducedMotion = e.matches;
    thread.setReducedMotion(reducedMotion);
    for (const lab of Object.values(labs)) {
      lab?.setReducedMotion(reducedMotion);
    }
    wakeThread();
    wakeStage();
  }

  const ro = new ResizeObserver(() => {
    thread.resize();
    sizeStage();
    wakeThread();
  });
  ro.observe(stageCanvas);
  ro.observe(threadCanvas);

  const io = new IntersectionObserver(
    (entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      isInViewport = visible;
      if (!visible) {
        pauseLoop();
      } else if (threadAwake || stageAwake || threadDirty || stageDirty) {
        scheduleFrame();
      }
    },
    { threshold: 0.01 },
  );
  io.observe(root);

  stageCanvas.addEventListener('pointerenter', onStagePointerEnter);
  stageCanvas.addEventListener('pointerdown', onStagePointerDown);
  stageCanvas.addEventListener('pointermove', onStagePointerMove);
  stageCanvas.addEventListener('pointerup', onStagePointerUp);
  stageCanvas.addEventListener('pointercancel', onStagePointerCancel);
  stageCanvas.addEventListener('keydown', onStageKeyDown);
  controlsWrap.addEventListener('input', onControlInput);
  controlsWrap.addEventListener('click', onControlClick);
  tabListEl?.addEventListener('click', onTabListClick);
  tabListEl?.addEventListener('keydown', onTabListKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  motionQuery.addEventListener('change', onMotionChange);

  function frame(now: number) {
    rafId = 0;
    if (destroyed || !isPageVisible || !isInViewport) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (threadAwake || threadDirty) {
      threadAwake = thread.step(dt);
      thread.draw();
      threadDirty = false;
    }

    if (activeLab && (stageAwake || stageDirty)) {
      stageAwake = activeLab.update(dt, now / 1000);
      activeLab.draw(stageCtx, now / 1000);
      stageDirty = false;
    }

    if (threadAwake || stageAwake || threadDirty || stageDirty) {
      rafId = requestAnimationFrame(frame);
    }
  }

  selectLab(0);
  wakeThread();

  return function cleanup() {
    destroyed = true;
    pauseLoop();
    ro.disconnect();
    io.disconnect();
    thread.destroy();
    for (const lab of Object.values(labs)) {
      lab?.destroy();
    }
    stageCanvas.removeEventListener('pointerenter', onStagePointerEnter);
    stageCanvas.removeEventListener('pointerdown', onStagePointerDown);
    stageCanvas.removeEventListener('pointermove', onStagePointerMove);
    stageCanvas.removeEventListener('pointerup', onStagePointerUp);
    stageCanvas.removeEventListener('pointercancel', onStagePointerCancel);
    stageCanvas.removeEventListener('keydown', onStageKeyDown);
    controlsWrap.removeEventListener('input', onControlInput);
    controlsWrap.removeEventListener('click', onControlClick);
    tabListEl?.removeEventListener('click', onTabListClick);
    tabListEl?.removeEventListener('keydown', onTabListKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    motionQuery.removeEventListener('change', onMotionChange);
  };
}
