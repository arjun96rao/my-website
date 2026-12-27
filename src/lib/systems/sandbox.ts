import { ArenaRenderer, SpinDecayGraph } from './arena-view';
import {
  type ArenaId,
  type BuildConfig,
  computeBuildStats,
  DEFAULT_PLAYER_BUILD,
  DISKS,
  type DiskId,
  RINGS,
  type RingId,
  TIPS,
  type TipId,
} from './parts';
import { BeybladeSimulation } from './physics';
import { RipcordLauncher, type RipcordLaunchMetrics } from './ripcord';
import { BeybladeStudioView, type LayerKey } from './studio';

function cycleId<T extends string>(list: readonly { id: T }[], current: T): T {
  const idx = list.findIndex((item) => item.id === current);
  return list[(idx + 1) % list.length].id;
}

export function initSystemsSandbox(root: HTMLElement): void {
  const studioCanvas = root.querySelector<HTMLCanvasElement>('[data-studio-canvas]');
  const ripcordCanvas = root.querySelector<HTMLCanvasElement>('[data-ripcord-canvas]');
  const arenaCanvas = root.querySelector<HTMLCanvasElement>('[data-arena-canvas]');
  const graphCanvas = root.querySelector<HTMLCanvasElement>('[data-graph-canvas]');

  if (!studioCanvas || !ripcordCanvas || !arenaCanvas || !graphCanvas) return;

  const statusEl = root.querySelector<HTMLElement>('[data-match-status]');

  const build: BuildConfig = { ...DEFAULT_PLAYER_BUILD };
  let arenaId: ArenaId = 'plastic';
  let lastStatusPhase = '';

  const sim = new BeybladeSimulation(build, arenaId);
  const arenaView = new ArenaRenderer(arenaCanvas);
  const graphView = new SpinDecayGraph(graphCanvas);

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener?.('change', (e) => {
    reducedMotion = e.matches;
  });

  // Demand-driven animation loop state
  let isInView = true;
  let isTabVisible = !document.hidden;
  let rafId: number | null = null;
  let lastTime = performance.now();
  let lastGraphSamples = -1;

  let studioDirty = true;
  let ripcordDirty = true;
  let arenaDirty = true;
  let graphDirty = true;

  function needsLoop(): boolean {
    return (
      studio.isAnimating() ||
      ripcord.isAnimating() ||
      (sim.phase !== 'idle' && !sim.isSettled())
    );
  }

  function flushDirtyDraws(): void {
    if (!isInView || !isTabVisible) return;

    if (studioDirty || studio.isAnimating()) {
      studio.render();
      studioDirty = false;
    }
    if (ripcordDirty || ripcord.isAnimating()) {
      ripcord.render();
      ripcordDirty = false;
    }
    if (arenaDirty || (sim.phase !== 'idle' && !sim.isSettled())) {
      arenaView.render(sim);
      arenaDirty = false;
    }
    if (graphDirty || sim.samples.length !== lastGraphSamples) {
      graphView.render(sim);
      lastGraphSamples = sim.samples.length;
      graphDirty = false;
    }
  }

  function wake(): void {
    if (!isInView || !isTabVisible) return;
    flushDirtyDraws();
    if (needsLoop() && rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  const studio = new BeybladeStudioView(studioCanvas, build, {
    onLayerClick: (layer) => {
      if (layer === 'ring') {
        selectPart('ring', cycleId(RINGS, build.ring));
      } else if (layer === 'disk') {
        selectPart('disk', cycleId(DISKS, build.disk));
      } else {
        selectPart('tip', cycleId(TIPS, build.tip));
      }
    },
    onActivity: () => {
      studioDirty = true;
      wake();
    },
  });

  const ripcord = new RipcordLauncher(ripcordCanvas, {
    onLaunch: (metrics: RipcordLaunchMetrics) => {
      sim.launch(build, metrics.quality);
      lastStatusPhase = '';
      arenaDirty = true;
      graphDirty = true;
      updateMatchStatus();
      wake();
    },
    onActivity: () => {
      ripcordDirty = true;
      wake();
    },
  });

  function updatePartButtons(): void {
    root.querySelectorAll<HTMLButtonElement>('[data-part-layer]').forEach((btn) => {
      const layer = btn.dataset.partLayer as LayerKey;
      const val = btn.dataset.partValue;
      const active = build[layer] === val;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
  }

  function updateArenaButtons(): void {
    root.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
      const active = btn.dataset.arena === arenaId;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
  }

  function selectPart(layer: LayerKey, value: RingId | DiskId | TipId): void {
    if (build[layer] === value) {
      studio.setBuild(build, layer, reducedMotion);
      studioDirty = true;
      wake();
      return;
    }
    if (layer === 'ring') build.ring = value as RingId;
    if (layer === 'disk') build.disk = value as DiskId;
    if (layer === 'tip') build.tip = value as TipId;

    studio.setBuild(build, layer, reducedMotion);
    updatePartButtons();
    studioDirty = true;

    if (sim.phase !== 'running') {
      sim.updatePlayerBuild(build);
      lastStatusPhase = '';
      arenaDirty = true;
      graphDirty = true;
      updateMatchStatus();
    }
    wake();
  }

  function describeOutcome(): string {
    const out = sim.outcome;
    if (!out) return '';
    const stats = computeBuildStats(build);

    if (out.reason === 'ring-out') {
      if (out.winner === 'player') {
        return 'Your top drove the rival into a pocket.';
      }
      if (out.winner === 'rival') {
        return 'The rival knocked your top into a pocket.';
      }
      return 'Both tops cleared the rim together.';
    }

    if (out.winner === 'player') {
      return 'Your top outspun the rival.';
    }
    if (arenaId === 'wok' && (stats.grip >= 0.8 || stats.aeroDrag >= 1.2)) {
      return 'With no pockets in the wok, drag burned your spin first.';
    }
    return 'The rival outlasted your spin.';
  }

  function updateMatchStatus(): void {
    if (!statusEl) return;

    if (sim.phase === 'idle') {
      if (lastStatusPhase !== 'idle') {
        statusEl.textContent = 'Pull the cord to launch.';
        statusEl.dataset.tone = 'idle';
        lastStatusPhase = 'idle';
      }
      return;
    }

    if (sim.phase === 'running') {
      if (lastStatusPhase !== 'running') {
        statusEl.textContent = '';
        statusEl.dataset.tone = 'live';
        lastStatusPhase = 'running';
      }
      return;
    }

    if (sim.phase === 'finished' && lastStatusPhase !== 'finished') {
      statusEl.textContent = describeOutcome();
      statusEl.dataset.tone = 'done';
      lastStatusPhase = 'finished';
    }
  }

  // Bind part selector buttons (filter hover highlights strictly to mouse pointers)
  root.querySelectorAll<HTMLButtonElement>('[data-part-layer]').forEach((btn) => {
    const layer = btn.dataset.partLayer as LayerKey;
    const val = btn.dataset.partValue as RingId | DiskId | TipId;
    btn.addEventListener('click', () => selectPart(layer, val));
    btn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') {
        studio.setExternalHighlight(layer);
      }
    });
    btn.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        studio.setExternalHighlight(null);
      }
    });
  });

  // Arena toggle buttons
  root.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextArena = btn.dataset.arena as ArenaId;
      if (nextArena === arenaId) return;
      arenaId = nextArena;
      sim.setArena(arenaId, build);
      ripcord.resetReady();
      lastStatusPhase = '';
      updateArenaButtons();
      updateMatchStatus();
      ripcordDirty = true;
      arenaDirty = true;
      graphDirty = true;
      wake();
    });
  });

  // Keyboard accessible smooth launch on the ripcord itself
  ripcordCanvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      ripcord.triggerSmoothLaunch(0.91, reducedMotion);
    }
  });

  // Resize observer keeps every canvas razor-sharp on resize and orientation changes
  const ro = new ResizeObserver(() => {
    studio.resize();
    ripcord.resize();
    arenaView.resize();
    graphView.resize();
    studioDirty = true;
    ripcordDirty = true;
    arenaDirty = true;
    graphDirty = true;
    wake();
  });
  ro.observe(studioCanvas);
  ro.observe(ripcordCanvas);
  ro.observe(arenaCanvas);
  ro.observe(graphCanvas);

  // Pause loop completely when scrolled offscreen or tab is hidden
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        isInView = visible;
        if (!visible) {
          stopLoop();
        } else {
          studioDirty = true;
          ripcordDirty = true;
          arenaDirty = true;
          graphDirty = true;
          wake();
        }
      },
      { threshold: 0.01 },
    );
    io.observe(root);
  }

  document.addEventListener('visibilitychange', () => {
    isTabVisible = !document.hidden;
    if (!isTabVisible) {
      stopLoop();
    } else {
      studioDirty = true;
      ripcordDirty = true;
      arenaDirty = true;
      graphDirty = true;
      wake();
    }
  });

  const tick = (now: number) => {
    rafId = null;
    if (!isInView || !isTabVisible) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const wasStudioAnim = studio.isAnimating();
    const wasRipcordAnim = ripcord.isAnimating();
    const wasSimActive = sim.phase !== 'idle' && !sim.isSettled();

    studio.update(dt, reducedMotion);
    ripcord.update(dt, reducedMotion);
    sim.step(dt, reducedMotion);

    if (wasStudioAnim) studioDirty = true;
    if (wasRipcordAnim) ripcordDirty = true;
    if (wasSimActive) arenaDirty = true;

    if (sim.phase !== lastStatusPhase) {
      updateMatchStatus();
    }

    flushDirtyDraws();

    if (needsLoop()) {
      rafId = requestAnimationFrame(tick);
    }
  };

  updatePartButtons();
  updateArenaButtons();
  updateMatchStatus();
  wake();
}
