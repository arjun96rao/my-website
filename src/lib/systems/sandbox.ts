import { ArenaRenderer, SpinDecayGraph } from './arena-view';
import {
  ARENAS,
  type ArenaId,
  type BuildConfig,
  computeBuildStats,
  computeLaunchRpm,
  DEFAULT_PLAYER_BUILD,
  DISKS,
  type DiskId,
  getDisk,
  getRing,
  getTip,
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

  const explodeBtn = root.querySelector<HTMLButtonElement>('[data-explode-toggle]');
  const pullBtn = root.querySelector<HTMLButtonElement>('[data-pull-button]');
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-reset-button]');
  const specsEl = root.querySelector<HTMLElement>('[data-build-specs]');
  const ringNoteEl = root.querySelector<HTMLElement>('[data-note-ring]');
  const diskNoteEl = root.querySelector<HTMLElement>('[data-note-disk]');
  const tipNoteEl = root.querySelector<HTMLElement>('[data-note-tip]');
  const pullReadoutEl = root.querySelector<HTMLElement>('[data-pull-readout]');
  const arenaCaptionEl = root.querySelector<HTMLElement>('[data-arena-caption]');
  const statusEl = root.querySelector<HTMLElement>('[data-match-status]');
  const prevLegendEl = root.querySelector<HTMLElement>('[data-prev-legend]');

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
  });

  const ripcord = new RipcordLauncher(ripcordCanvas, {
    onLaunch: (metrics: RipcordLaunchMetrics) => {
      const stats = computeBuildStats(build);
      const peakRpm = computeLaunchRpm(stats, metrics.quality);
      if (pullReadoutEl) {
        pullReadoutEl.textContent = `${peakRpm.toLocaleString()} RPM · ${metrics.label}`;
        pullReadoutEl.dataset.state = metrics.slipCount > 0 ? 'slip' : 'clean';
      }
      sim.launch(build, metrics.quality);
      lastStatusPhase = '';
      updatePrevLegend();
      updateControlsState();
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

    const ring = getRing(build.ring);
    const disk = getDisk(build.disk);
    const tip = getTip(build.tip);
    const stats = computeBuildStats(build);

    if (ringNoteEl) ringNoteEl.textContent = ring.shortNote;
    if (diskNoteEl) diskNoteEl.textContent = disk.shortNote;
    if (tipNoteEl) tipNoteEl.textContent = tip.shortNote;
    if (specsEl) {
      specsEl.textContent = `${stats.mass.toFixed(1)} g · Inertia ${stats.inertiaLabel} · Drag ${stats.dragLabel} · Grip ${stats.gripLabel}`;
    }
  }

  function updateArenaButtons(): void {
    root.querySelectorAll<HTMLButtonElement>('[data-arena]').forEach((btn) => {
      const active = btn.dataset.arena === arenaId;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
    if (arenaCaptionEl) {
      arenaCaptionEl.textContent = ARENAS[arenaId].caption;
    }
  }

  function updatePrevLegend(): void {
    if (prevLegendEl) {
      prevLegendEl.hidden = !sim.previousRun;
    }
  }

  function updateControlsState(): void {
    if (resetBtn) {
      resetBtn.disabled = sim.phase === 'idle';
    }
  }

  function selectPart(layer: LayerKey, value: RingId | DiskId | TipId): void {
    if (build[layer] === value) {
      // Still give a subtle explode/clip confirmation if clicked directly
      studio.setBuild(build, layer);
      return;
    }
    if (layer === 'ring') build.ring = value as RingId;
    if (layer === 'disk') build.disk = value as DiskId;
    if (layer === 'tip') build.tip = value as TipId;

    studio.setBuild(build, layer);
    updatePartButtons();

    if (sim.phase !== 'running') {
      sim.updatePlayerBuild(build);
      lastStatusPhase = '';
      updatePrevLegend();
      updateControlsState();
    }
  }

  function describeOutcome(): string {
    const out = sim.outcome;
    if (!out) return '';
    const tStr = `${out.t.toFixed(1)}s`;
    const stats = computeBuildStats(build);

    if (out.reason === 'ring-out') {
      if (out.winner === 'player') {
        return `Ring-Out Knockout (${tStr}) · High impact drove the rival into a pocket.`;
      }
      if (out.winner === 'rival') {
        return `Ring-Out by Rival (${tStr}) · Rival knocked your top into a pocket.`;
      }
      return `Double Ring-Out (${tStr}) · Both tops cleared the rim together.`;
    }

    // Outspin resolution
    if (out.winner === 'player') {
      return `Outspin Finish (${tStr}) · Your top held ${out.playerEndRpm.toLocaleString()} RPM to spare.`;
    }
    if (arenaId === 'wok' && (stats.grip >= 0.8 || stats.aeroDrag >= 1.2)) {
      return `Outspun by Rival (${tStr}) · No pockets in the wok; high drag burned your spin first.`;
    }
    return `Outspun by Rival (${tStr}) · Rival held ${out.rivalEndRpm.toLocaleString()} RPM when you toppled.`;
  }

  function updateMatchStatus(): void {
    if (!statusEl) return;

    if (sim.phase === 'idle') {
      if (lastStatusPhase !== 'idle') {
        statusEl.textContent = 'Your custom build vs. stock mid-weight rival. Pull the cord to launch.';
        statusEl.dataset.tone = 'idle';
        lastStatusPhase = 'idle';
      }
      return;
    }

    if (sim.phase === 'running') {
      const pRpm = Math.round(sim.player.rpm).toLocaleString();
      const rRpm = Math.round(sim.rival.rpm).toLocaleString();
      statusEl.textContent = `Yours ${pRpm} RPM · Rival ${rRpm} RPM · ${sim.elapsed.toFixed(1)}s`;
      statusEl.dataset.tone = 'live';
      lastStatusPhase = 'running';
      return;
    }

    if (sim.phase === 'finished' && lastStatusPhase !== 'finished') {
      statusEl.textContent = describeOutcome();
      statusEl.dataset.tone = sim.outcome?.winner === 'player' ? 'win' : 'loss';
      lastStatusPhase = 'finished';
      updateControlsState();
    }
  }

  // Bind part selector buttons
  root.querySelectorAll<HTMLButtonElement>('[data-part-layer]').forEach((btn) => {
    const layer = btn.dataset.partLayer as LayerKey;
    const val = btn.dataset.partValue as RingId | DiskId | TipId;
    btn.addEventListener('click', () => selectPart(layer, val));
    btn.addEventListener('pointerenter', () => studio.setExternalHighlight(layer));
    btn.addEventListener('pointerleave', () => studio.setExternalHighlight(null));
  });

  // Explode / Assemble studio toggle
  explodeBtn?.addEventListener('click', () => {
    const next = !studio.isManualExplode();
    studio.setManualExplode(next);
    explodeBtn.setAttribute('aria-pressed', String(next));
    explodeBtn.textContent = next ? 'Assemble' : 'Explode';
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
      if (pullReadoutEl) {
        pullReadoutEl.textContent = 'Ready · Smooth, fast pull for peak RPM';
        pullReadoutEl.dataset.state = 'idle';
      }
      updateArenaButtons();
      updatePrevLegend();
      updateControlsState();
    });
  });

  // Keyboard & button accessible ripcord launch
  const triggerKeyboardLaunch = () => {
    ripcord.triggerSmoothLaunch(0.91);
  };
  pullBtn?.addEventListener('click', triggerKeyboardLaunch);
  ripcordCanvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerKeyboardLaunch();
    }
  });

  // Reset button
  resetBtn?.addEventListener('click', () => {
    if (sim.samples.length > 4) {
      sim.previousRun = {
        arenaId: sim.arena.id,
        samples: sim.samples.slice(),
        outcome: sim.outcome ? { ...sim.outcome } : null,
      };
    }
    sim.reset(build);
    ripcord.resetReady();
    lastStatusPhase = '';
    if (pullReadoutEl) {
      pullReadoutEl.textContent = 'Ready · Smooth, fast pull for peak RPM';
      pullReadoutEl.dataset.state = 'idle';
    }
    updatePrevLegend();
    updateControlsState();
  });

  // Resize observer keeps every canvas razor-sharp on resize & mobile rotation
  const ro = new ResizeObserver(() => {
    studio.resize();
    ripcord.resize();
    arenaView.resize();
    graphView.resize();
  });
  ro.observe(studioCanvas);
  ro.observe(ripcordCanvas);
  ro.observe(arenaCanvas);
  ro.observe(graphCanvas);

  updatePartButtons();
  updateArenaButtons();
  updatePrevLegend();
  updateControlsState();

  // Main 60fps animation loop
  let lastTime = performance.now();
  let statusTick = 0;

  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    studio.update(dt, reducedMotion);
    ripcord.update(dt);
    sim.step(dt);

    studio.render();
    ripcord.render();
    arenaView.render(sim);
    graphView.render(sim);

    statusTick += dt;
    if (sim.phase !== 'running' || statusTick >= 0.08) {
      updateMatchStatus();
      statusTick = 0;
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}
