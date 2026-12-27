import { createThread } from './thread';
import { LABS, type LabId, type LabInstance } from './types';
import { createRomLab } from './labs/romLab';
import { createPrintLab } from './labs/printLab';
import { createPokerLab } from './labs/pokerLab';
import { createOpticsLab } from './labs/opticsLab';

export function mountCuriosityEngine(root: HTMLElement): () => void {
  const threadCanvas = root.querySelector<HTMLCanvasElement>('[data-thread-canvas]');
  const stageCanvas = root.querySelector<HTMLCanvasElement>('[data-stage-canvas]');
  const questionEl = root.querySelector<HTMLElement>('[data-question]');
  const statusEl = root.querySelector<HTMLElement>('[data-status]');
  const statusDotEl = root.querySelector<HTMLElement>('[data-status-dot]');
  const captionEl = root.querySelector<HTMLElement>('[data-caption]');
  const hintEl = root.querySelector<HTMLElement>('[data-hint]');
  const controlsWrap = root.querySelector<HTMLElement>('[data-controls]');

  if (!threadCanvas || !stageCanvas || !questionEl || !statusEl || !captionEl || !hintEl || !controlsWrap) {
    return () => {};
  }

  const stageCtx = stageCanvas.getContext('2d')!;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const labs: Record<LabId, LabInstance> = {
    rom: createRomLab(),
    print: createPrintLab(),
    poker: createPokerLab(),
    optics: createOpticsLab(),
  };

  let activeIdx = 0;
  let activeLab: LabInstance = labs.rom;
  let stageWidth = 600;
  let stageHeight = 360;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let transitionFade = 1;
  let rafId = 0;
  let lastTime = performance.now();
  let destroyed = false;

  const setStatus = (text: string, accent?: string) => {
    statusEl.textContent = text;
    if (statusDotEl) {
      statusDotEl.style.backgroundColor = accent || LABS[activeIdx].accent;
    }
  };

  function sizeStage() {
    const rect = stageCanvas!.getBoundingClientRect();
    if (rect.width < 10) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    stageWidth = rect.width;
    stageHeight = rect.height;
    stageCanvas!.width = Math.round(stageWidth * dpr);
    stageCanvas!.height = Math.round(stageHeight * dpr);
    activeLab.resize(stageWidth, stageHeight, dpr);
  }

  function syncControlPanels(id: LabId) {
    const panels = controlsWrap!.querySelectorAll<HTMLElement>('[data-lab-controls]');
    panels.forEach((panel) => {
      const match = panel.dataset.labControls === id;
      panel.hidden = !match;
    });

    // Sync accessible tab buttons
    const tabBtns = root.querySelectorAll<HTMLButtonElement>('[data-lab-tab]');
    tabBtns.forEach((btn, idx) => {
      const selected = idx === activeIdx;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  }

  function syncInputsFromLab(id: LabId) {
    const state = labs[id].getState();
    const panel = controlsWrap!.querySelector<HTMLElement>(`[data-lab-controls="${id}"]`);
    if (!panel) return;

    panel.querySelectorAll<HTMLInputElement>('input[data-param]').forEach((input) => {
      const key = input.dataset.param!;
      if (key in state) {
        if (input.type === 'checkbox') {
          input.checked = Boolean(state[key]);
        } else {
          input.value = String(state[key]);
          const out = panel.querySelector<HTMLElement>(`[data-param-value="${key}"]`);
          if (out) out.textContent = formatParamValue(id, key, state[key]);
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

  function formatParamValue(id: LabId, key: string, value: number | string | boolean): string {
    if (id === 'rom' && key === 'wildLevel') return `Lv. ${value}`;
    if (id === 'print' && key === 'angle') return `${value}°`;
    if (id === 'poker' && key === 'call') return `$${value}`;
    return String(value);
  }

  function selectLab(index: number) {
    activeIdx = ((index % LABS.length) + LABS.length) % LABS.length;
    const meta = LABS[activeIdx];
    activeLab = labs[meta.id];
    transitionFade = reducedMotion ? 1 : 0.15;

    root.style.setProperty('--lab-accent', meta.accent);
    questionEl!.textContent = meta.question;
    captionEl!.textContent = meta.caption;
    hintEl!.textContent = meta.hint;

    syncControlPanels(meta.id);
    activeLab.resize(stageWidth, stageHeight, dpr);
    syncInputsFromLab(meta.id);

    // Trigger lab status refresh cleanly
    if (meta.id === 'rom') activeLab.setParam('wildLevel', activeLab.getState().wildLevel);
    if (meta.id === 'print') activeLab.resize(stageWidth, stageHeight, dpr);
    if (meta.id === 'poker') activeLab.setParam('call', activeLab.getState().call);
    if (meta.id === 'optics') activeLab.setParam('material', activeLab.getState().material);
  }

  const thread = createThread(
    threadCanvas,
    (idx) => {
      selectLab(idx);
    },
    reducedMotion,
  );

  // Initialize all 4 labs once so switching preserves live interactive state
  const initRect = stageCanvas.getBoundingClientRect();
  stageWidth = Math.max(300, initRect.width || 600);
  stageHeight = Math.max(260, initRect.height || 360);
  stageCanvas.width = Math.round(stageWidth * dpr);
  stageCanvas.height = Math.round(stageHeight * dpr);

  for (const meta of LABS) {
    labs[meta.id].init({
      width: stageWidth,
      height: stageHeight,
      dpr,
      reducedMotion,
      onStatusChange: (msg, accent) => {
        if (LABS[activeIdx].id === meta.id) {
          setStatus(msg, accent);
        }
      },
    });
  }

  // Wire pointer events on stage canvas
  function stagePoint(e: PointerEvent) {
    const r = stageCanvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onStagePointerDown(e: PointerEvent) {
    const pt = stagePoint(e);
    const handled = activeLab.onPointerDown(pt.x, pt.y, e.pointerId);
    if (handled) {
      stageCanvas!.setPointerCapture(e.pointerId);
      syncInputsFromLab(activeLab.id);
    }
  }

  function onStagePointerMove(e: PointerEvent) {
    const pt = stagePoint(e);
    activeLab.onPointerMove(pt.x, pt.y, e.pointerId);
    if (e.buttons > 0) {
      syncInputsFromLab(activeLab.id);
    }
  }

  function onStagePointerUp(e: PointerEvent) {
    const pt = stagePoint(e);
    activeLab.onPointerUp(pt.x, pt.y, e.pointerId);
    if (stageCanvas!.hasPointerCapture(e.pointerId)) {
      stageCanvas!.releasePointerCapture(e.pointerId);
    }
    syncInputsFromLab(activeLab.id);
  }

  // Wire declarative controls
  function onControlInput(e: Event) {
    const target = e.target as HTMLInputElement | null;
    if (!target || !target.dataset.param) return;
    const key = target.dataset.param;
    const val = target.type === 'checkbox' ? target.checked : Number(target.value);
    activeLab.setParam(key, val);
    const out = controlsWrap!.querySelector<HTMLElement>(
      `[data-lab-controls="${activeLab.id}"] [data-param-value="${key}"]`,
    );
    if (out) out.textContent = formatParamValue(activeLab.id, key, val);
  }

  function onControlClick(e: Event) {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.param && btn.dataset.value !== undefined) {
      const key = btn.dataset.param;
      const raw = btn.dataset.value;
      const parsed: string | number | boolean =
        raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? Number(raw) : raw;
      activeLab.setParam(key, parsed);
      syncInputsFromLab(activeLab.id);
      return;
    }
    if (btn.dataset.action) {
      activeLab.triggerAction(btn.dataset.action);
      syncInputsFromLab(activeLab.id);
    }
  }

  function onRootClick(e: Event) {
    const tabBtn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-lab-tab]');
    if (tabBtn) {
      const idx = Number(tabBtn.dataset.labTab);
      if (!Number.isNaN(idx)) {
        thread.setActive(idx, 200);
        selectLab(idx);
      }
      return;
    }
    const nextBtn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-next-why]');
    if (nextBtn) {
      const next = (activeIdx + 1) % LABS.length;
      thread.setActive(next, -240);
      selectLab(next);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (activeLab.onKeyDown && activeLab.onKeyDown(e.key)) {
      e.preventDefault();
    }
  }

  const ro = new ResizeObserver(() => {
    thread.resize();
    sizeStage();
  });
  ro.observe(stageCanvas);
  ro.observe(threadCanvas);

  stageCanvas.addEventListener('pointerdown', onStagePointerDown);
  stageCanvas.addEventListener('pointermove', onStagePointerMove);
  stageCanvas.addEventListener('pointerup', onStagePointerUp);
  stageCanvas.addEventListener('pointercancel', onStagePointerUp);
  controlsWrap.addEventListener('input', onControlInput);
  controlsWrap.addEventListener('click', onControlClick);
  root.addEventListener('click', onRootClick);
  window.addEventListener('keydown', onKeyDown);

  selectLab(0);

  function frame(now: number) {
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (transitionFade < 1) {
      transitionFade = Math.min(1, transitionFade + dt * 5.2);
    }

    activeLab.update(dt, now / 1000);
    activeLab.draw(stageCtx, now / 1000);

    if (transitionFade < 1) {
      stageCtx.save();
      stageCtx.scale(dpr, dpr);
      stageCtx.fillStyle = `rgba(255, 255, 255, ${1 - transitionFade})`;
      stageCtx.fillRect(0, 0, stageWidth, stageHeight);
      stageCtx.restore();
    }

    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(rafId);
    ro.disconnect();
    thread.destroy();
    for (const meta of LABS) {
      labs[meta.id].destroy();
    }
    stageCanvas.removeEventListener('pointerdown', onStagePointerDown);
    stageCanvas.removeEventListener('pointermove', onStagePointerMove);
    stageCanvas.removeEventListener('pointerup', onStagePointerUp);
    stageCanvas.removeEventListener('pointercancel', onStagePointerUp);
    controlsWrap.removeEventListener('input', onControlInput);
    controlsWrap.removeEventListener('click', onControlClick);
    root.removeEventListener('click', onRootClick);
    window.removeEventListener('keydown', onKeyDown);
  };
}
