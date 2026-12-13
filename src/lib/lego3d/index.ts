import { SCULPTURE_MODEL } from "./layout";
import {
  DEFAULT_PITCH,
  DEFAULT_YAW,
  MAX_PITCH,
  MAX_ZOOM,
  MIN_PITCH,
  MIN_ZOOM,
  createPhysicsState,
  isViewModified,
  restartIntro,
  snapPhysicsToTarget,
  stepPhysics,
} from "./physics";
import { createCanvas2dBackend } from "./rendererCanvas2d";
import type {
  BrickInspectPayload,
  LegoHeroController,
  LegoHeroMountOptions,
  LegoHeroStats,
  LegoPieceSpec,
  LegoRendererBackend,
} from "./types";

const DRAG_THRESHOLD_PX = 7;
const DOUBLE_TAP_MS = 320;
const RAD_TO_DEG = 180 / Math.PI;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function toInspectPayload(p: LegoPieceSpec): BrickInspectPayload {
  return {
    pieceIndex: p.pieceIndex,
    pieceId: p.id,
    eraIndex: p.eraIndex,
    eraId: p.eraId,
    eraSubtitle: p.eraSubtitle,
    title: p.inspectTitle,
    hook: p.hook,
    accentHex: p.eraIndex === 5 ? "#F6C21A" : "#F26A1B",
    footprint: `${p.w}×${p.d}`,
    labeled: p.labeled,
  };
}

export function mountLegoHero(
  container: HTMLElement,
  options: LegoHeroMountOptions = {},
): LegoHeroController {
  const model = SCULPTURE_MODEL;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;

  const force2D =
    Boolean(options.force2D) ||
    new URLSearchParams(window.location.search).get("fallback2d") === "1";

  let backend: LegoRendererBackend | null = force2D ? createCanvas2dBackend(model) : null;

  const st = createPhysicsState(model, reducedMotion);

  let destroyed = false;
  let visible = true;
  let rafId = 0;
  let sleeping = false;
  let settleFrames = 0;
  let lastT = 0;
  let fps = 0;
  let vw = 640;
  let vh = 480;
  let dpr = 1;
  let lastDirtyFlag = false;

  const ac = new AbortController();
  const { signal } = ac;

  function attachBackend(nextBackend: LegoRendererBackend): void {
    backend = nextBackend;
    backend.canvas.style.cssText =
      "display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;";
    container.prepend(backend.canvas);
    measureAndResize();
  }

  function measureAndResize(): void {
    const rect = container.getBoundingClientRect();
    vw = Math.max(1, Math.round(rect.width || 640));
    vh = Math.max(1, Math.round(rect.height || 480));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    backend?.resize(vw, vh, dpr);
  }

  function computeBottomInset(): number {
    if (vw <= 600 && st.selectedPieceIdx >= 0) {
      return 74;
    }
    return 0;
  }

  function emitViewDirtyIfChanged(): void {
    const dirty = isViewModified(st);
    if (dirty !== lastDirtyFlag) {
      lastDirtyFlag = dirty;
      options.onViewDirtyChange?.(dirty);
    }
  }

  function tick(now: number): void {
    rafId = 0;
    if (destroyed || !backend) return;

    const dt = lastT > 0 ? clamp((now - lastT) / 1000, 0.001, 0.05) : 1 / 60;
    lastT = now;

    const instFps = 1 / dt;
    fps = fps === 0 ? instFps : fps * 0.85 + instFps * 0.15;

    const maxDelta = stepPhysics(st, model, dt, reducedMotion);
    backend.render(st, computeBottomInset());
    emitViewDirtyIfChanged();

    const canSleep = !st.dragging && !st.introActive && maxDelta < 0.00025;
    if (canSleep) {
      settleFrames++;
      if (settleFrames >= 3) {
        snapPhysicsToTarget(st);
        backend.render(st, computeBottomInset());
        sleeping = true;
        fps = 0;
        return; // 0% idle GPU — stops requestAnimationFrame completely
      }
    } else {
      settleFrames = 0;
    }

    if (visible) {
      sleeping = false;
      rafId = window.requestAnimationFrame(tick);
    } else {
      sleeping = true;
      fps = 0;
    }
  }

  function wake(): void {
    if (destroyed || !backend) return;
    settleFrames = 0;
    if (rafId === 0 && visible) {
      sleeping = false;
      lastT = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  // Automatic WebGL context-loss fallback to 2D Canvas
  function bindWebglContextLoss(b: LegoRendererBackend): void {
    if (b.mode !== "webgl") return;
    b.canvas.addEventListener(
      "webglcontextlost",
      (ev) => {
        ev.preventDefault();
        if (destroyed) return;
        b.destroy();
        attachBackend(createCanvas2dBackend(model));
        wake();
      },
      { signal },
    );
  }

  if (backend) {
    attachBackend(backend);
  } else {
    import("./rendererWebgl")
      .then(({ createWebglBackend }) => createWebglBackend(model))
      .then((built) => {
        if (destroyed) {
          built?.destroy();
          return;
        }
        const glBackend = built ?? createCanvas2dBackend(model);
        attachBackend(glBackend);
        bindWebglContextLoss(glBackend);
        wake();
      })
      .catch(() => {
        if (destroyed) return;
        attachBackend(createCanvas2dBackend(model));
        wake();
      });
  }

  // Pointer orbit, multi-touch pinch zoom, hover hysteresis, single-tap inspect & double-tap jump
  const pointers = new Map<number, { x: number; y: number }>();
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let lastMoveTime = 0;
  let maxMovedPx = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let wasMultiTouch = false;

  let hoverCandidate = -1;
  let hoverAnchor: [number, number] | null = null;
  let hoverTimer = 0;

  let lastTapTime = 0;
  let lastTapPieceIdx = -1;
  let lastTapPos: [number, number] = [0, 0];
  let lastTapOffset: [number, number, number] = [0, 0, 0];
  let lastTapBottomInset = 0;

  function localCoords(clientX: number, clientY: number): [number, number] {
    const r = container.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  }

  function pinchDistance(): number {
    if (pointers.size < 2) return 0;
    const pts = [...pointers.values()];
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function selectPiece(idx: number, syncEra: boolean): void {
    st.selectedPieceIdx = idx;
    if (idx >= 0) {
      const p = model.pieces[idx];
      st.focusedEraIdx = p.eraIndex;
      options.onInspectChange?.(toInspectPayload(p));
      if (syncEra) {
        options.onEraSelect?.(p.eraIndex, p.eraId);
      }
    } else {
      options.onInspectChange?.(null);
    }
    emitViewDirtyIfChanged();
    wake();
  }

  container.addEventListener(
    "pointerdown",
    (e: PointerEvent) => {
      // Let real buttons/links inside overlays (e.g. Inspect Pill / Reset View) handle their own clicks
      if (e.target instanceof Element && e.target.closest("[data-lego-ui]")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      window.clearTimeout(hoverTimer);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}

      if (pointers.size === 1) {
        dragStartX = lastPtrX = e.clientX;
        dragStartY = lastPtrY = e.clientY;
        lastMoveTime = performance.now();
        maxMovedPx = 0;
        st.dragging = false;
        wasMultiTouch = false;
        st.velYaw = 0;
        st.velPitch = 0;
      } else if (pointers.size === 2) {
        wasMultiTouch = true;
        st.dragging = true;
        pinchStartDist = pinchDistance();
        pinchStartZoom = st.targetZoom;
      }
      wake();
    },
    { signal },
  );

  window.addEventListener(
    "pointermove",
    (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) {
        // Desktop hover picking with hysteresis so extracting bricks never ping-pong under a still cursor
        if (!backend || e.pointerType === "touch") return;
        if (e.target instanceof Element && e.target.closest("[data-lego-ui]")) {
          backend.canvas.style.cursor = "grab";
          return;
        }
        const [lx, ly] = localCoords(e.clientX, e.clientY);
        if (lx < 0 || ly < 0 || lx > vw || ly > vh) return;

        const hit = backend.pick(lx, ly, st);
        const hitBrick = hit >= 0 && model.pieces[hit].kind === "brick" ? hit : -1;
        backend.canvas.style.cursor = hit >= 0 ? "pointer" : "grab";

        if (st.selectedPieceIdx >= 0) {
          hoverCandidate = hitBrick;
          return;
        }
        if (
          st.hoveredPieceIdx >= 0 &&
          hoverAnchor &&
          hitBrick >= 0 &&
          Math.abs(lx - hoverAnchor[0]) + Math.abs(ly - hoverAnchor[1]) < 11
        ) {
          return;
        }
        if (hitBrick === hoverCandidate) return;
        hoverCandidate = hitBrick;
        window.clearTimeout(hoverTimer);

        hoverTimer = window.setTimeout(
          () => {
            if (destroyed || pointers.size > 0 || st.selectedPieceIdx >= 0) return;
            st.hoveredPieceIdx = hoverCandidate;
            hoverAnchor = hoverCandidate >= 0 ? [lx, ly] : null;
            wake();
          },
          hitBrick >= 0 ? 70 : 170,
        );
        return;
      }

      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size >= 2) {
        const d = pinchDistance();
        if (pinchStartDist > 4 && d > 4) {
          st.targetZoom = clamp((pinchStartZoom * d) / pinchStartDist, MIN_ZOOM, MAX_ZOOM);
          wake();
        }
        return;
      }

      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      maxMovedPx = Math.max(maxMovedPx, Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY));

      if (!st.dragging && maxMovedPx >= DRAG_THRESHOLD_PX) {
        st.dragging = true;
        if (backend) backend.canvas.style.cursor = "grabbing";
      }

      if (st.dragging) {
        const now = performance.now();
        const dtMove = Math.max(0.005, (now - lastMoveTime) / 1000);
        const dYaw = -dx * 0.0065;
        const dPitch = dy * 0.0054;
        st.targetYaw += dYaw;
        st.targetPitch = clamp(st.targetPitch + dPitch, MIN_PITCH, MAX_PITCH);
        st.velYaw = clamp(dYaw / dtMove, -6.5, 6.5) * 0.5;
        st.velPitch = clamp(dPitch / dtMove, -4.8, 4.8) * 0.45;
        lastMoveTime = now;
        wake();
      }

      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    },
    { signal },
  );

  const onPointerEnd = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    try {
      container.releasePointerCapture(e.pointerId);
    } catch {}

    if (pointers.size > 0) return;

    const wasDrag = st.dragging || maxMovedPx >= DRAG_THRESHOLD_PX;
    st.dragging = false;
    if (backend) backend.canvas.style.cursor = hoverCandidate >= 0 ? "pointer" : "grab";

    if (wasDrag || wasMultiTouch) {
      if (wasMultiTouch || performance.now() - lastMoveTime > 95) {
        st.velYaw = 0;
        st.velPitch = 0;
      }
      wake();
      return;
    }

    if (e.type === "pointercancel" || !backend) return;

    const [lx, ly] = localCoords(e.clientX, e.clientY);
    const hit = backend.pick(lx, ly, st);
    const now = performance.now();

    const withinDoubleTapWindow =
      lastTapPieceIdx >= 0 &&
      now - lastTapTime <= DOUBLE_TAP_MS &&
      Math.hypot(lx - lastTapPos[0], ly - lastTapPos[1]) <= 26;

    const isSamePieceDoubleTap =
      withinDoubleTapWindow &&
      ((hit >= 0 && hit === lastTapPieceIdx) ||
        (lastTapPieceIdx === st.selectedPieceIdx &&
          backend.hitsPieceAtOffset(
            lx,
            ly,
            st,
            lastTapPieceIdx,
            lastTapOffset[0],
            lastTapOffset[1],
            lastTapOffset[2],
            lastTapBottomInset,
          )));

    if (isSamePieceDoubleTap) {
      const targetIdx = lastTapPieceIdx;
      const p = model.pieces[targetIdx];
      lastTapPieceIdx = -1;
      lastTapTime = 0;
      selectPiece(targetIdx, true);
      options.onEraNavigate?.(p.eraId, toInspectPayload(p));
      return;
    }

    if (hit >= 0) {
      const b3 = hit * 3;
      lastTapPieceIdx = hit;
      lastTapTime = now;
      lastTapPos = [lx, ly];
      lastTapOffset = [st.pieceOffset[b3], st.pieceOffset[b3 + 1], st.pieceOffset[b3 + 2]];
      lastTapBottomInset = computeBottomInset();
      st.hoveredPieceIdx = -1;
      selectPiece(hit, true);
    } else {
      // Clicked empty stage -> reseat brick and clear Ghost Mode focus cleanly
      lastTapPieceIdx = -1;
      lastTapTime = 0;
      st.hoveredPieceIdx = -1;
      st.focusedEraIdx = -1;
      selectPiece(-1, false);
    }
  };

  window.addEventListener("pointerup", onPointerEnd, { signal });
  window.addEventListener("pointercancel", onPointerEnd, { signal });

  container.addEventListener(
    "pointerleave",
    () => {
      if (pointers.size === 0) {
        window.clearTimeout(hoverTimer);
        hoverCandidate = -1;
        hoverAnchor = null;
        if (st.hoveredPieceIdx !== -1) {
          st.hoveredPieceIdx = -1;
          wake();
        }
      }
    },
    { signal },
  );

  // Smooth clamped wheel / trackpad zoom
  container.addEventListener(
    "wheel",
    (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.ctrlKey ? 0.011 : 0.0016;
      st.targetZoom = clamp(st.targetZoom * Math.exp(-e.deltaY * factor), MIN_ZOOM, MAX_ZOOM);
      emitViewDirtyIfChanged();
      wake();
    },
    { passive: false, signal },
  );

  // Accessible keyboard orbit, zoom, brick cycle, & Enter timeline jump
  container.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-lego-ui]")) return;
      const labeled = model.labeledPieces;
      let handled = true;

      if (e.key === "ArrowLeft") {
        st.targetYaw -= 0.18;
      } else if (e.key === "ArrowRight") {
        st.targetYaw += 0.18;
      } else if (e.key === "ArrowUp") {
        st.targetPitch = clamp(st.targetPitch + 0.14, MIN_PITCH, MAX_PITCH);
      } else if (e.key === "ArrowDown") {
        st.targetPitch = clamp(st.targetPitch - 0.14, MIN_PITCH, MAX_PITCH);
      } else if (e.key === "+" || e.key === "=") {
        st.targetZoom = clamp(st.targetZoom * 1.15, MIN_ZOOM, MAX_ZOOM);
      } else if (e.key === "-" || e.key === "_") {
        st.targetZoom = clamp(st.targetZoom / 1.15, MIN_ZOOM, MAX_ZOOM);
      } else if (e.key === "." || e.key === ">") {
        const curPos = labeled.findIndex((p) => p.pieceIndex === st.selectedPieceIdx);
        const next = labeled[(curPos + 1) % labeled.length];
        selectPiece(next.pieceIndex, true);
      } else if (e.key === "," || e.key === "<") {
        const curPos = labeled.findIndex((p) => p.pieceIndex === st.selectedPieceIdx);
        const prev = labeled[(curPos - 1 + labeled.length) % labeled.length];
        selectPiece(prev.pieceIndex, true);
      } else if (e.key === "Enter" && st.selectedPieceIdx >= 0) {
        const p = model.pieces[st.selectedPieceIdx];
        options.onEraNavigate?.(p.eraId, toInspectPayload(p));
      } else if (e.key === "Escape") {
        st.hoveredPieceIdx = -1;
        st.focusedEraIdx = -1;
        selectPiece(-1, false);
      } else {
        handled = false;
      }

      if (handled) {
        e.preventDefault();
        emitViewDirtyIfChanged();
        wake();
      }
    },
    { signal },
  );

  // Live prefers-reduced-motion listener
  motionQuery.addEventListener(
    "change",
    (ev) => {
      reducedMotion = ev.matches;
      if (reducedMotion && st.introActive) {
        restartIntro(st, model, true);
      }
      wake();
    },
    { signal },
  );

  // ResizeObserver + IntersectionObserver + Fontsource ready repaint
  const ro = new ResizeObserver(() => {
    if (destroyed) return;
    measureAndResize();
    wake();
  });
  ro.observe(container);

  const io = new IntersectionObserver((entries) => {
    const latest = entries[entries.length - 1];
    if (!latest) return;
    visible = latest.isIntersecting;
    if (visible) wake();
  });
  io.observe(container);

  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden && visible) wake();
    },
    { signal },
  );

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (destroyed || !backend) return;
      backend.repaintLabels();
      wake();
    });
  }

  // Kick off initial render & landing animation
  wake();

  return {
    focusEraFromScrubber: (eraIndex: number) => {
      if (eraIndex < 0 || eraIndex >= model.eras.length) {
        st.focusedEraIdx = -1;
        st.selectedPieceIdx = -1;
        options.onInspectChange?.(null);
      } else {
        st.focusedEraIdx = eraIndex;
        st.hoveredPieceIdx = -1;
        // If a brick from a DIFFERENT era was pinned, close its inspect card so era focus reads cleanly
        if (st.selectedPieceIdx >= 0 && model.pieces[st.selectedPieceIdx].eraIndex !== eraIndex) {
          st.selectedPieceIdx = -1;
          options.onInspectChange?.(null);
        }
      }
      emitViewDirtyIfChanged();
      wake();
    },

    clearSelection: () => {
      st.hoveredPieceIdx = -1;
      st.focusedEraIdx = -1;
      selectPiece(-1, false);
    },

    resetView: () => {
      st.targetYaw = DEFAULT_YAW;
      st.targetPitch = DEFAULT_PITCH;
      st.targetZoom = 1;
      st.velYaw = 0;
      st.velPitch = 0;
      st.hoveredPieceIdx = -1;
      st.focusedEraIdx = -1;
      selectPiece(-1, false);
    },

    replayIntro: () => {
      restartIntro(st, model, reducedMotion);
      options.onInspectChange?.(null);
      emitViewDirtyIfChanged();
      wake();
    },

    getStats: (): LegoHeroStats => {
      const m = backend ? backend.getMetrics() : { drawCalls: 0, triangles: 0, lineSegments: 0 };
      return {
        mode: backend ? backend.mode : "webgl",
        sleeping: sleeping && rafId === 0,
        fps: sleeping ? 0 : Math.round(fps),
        drawCalls: m.drawCalls,
        triangles: m.triangles,
        lineSegments: m.lineSegments,
        dpr,
        viewport: [vw, vh],
        pitchDeg: +(st.pitch * RAD_TO_DEG).toFixed(2),
        yawDeg: +(st.yaw * RAD_TO_DEG).toFixed(2),
        zoom: +st.zoom.toFixed(3),
        focusedEraIndex: st.focusedEraIdx,
        selectedPieceIndex: st.selectedPieceIdx,
        hoveredPieceIndex: st.hoveredPieceIdx,
        introActive: st.introActive,
        physicsViolations: st.physicsViolations,
        minClearanceWhileSliding:
          st.minClearanceWhileSliding === Number.POSITIVE_INFINITY
            ? null
            : +st.minClearanceWhileSliding.toFixed(4),
        layout: model.report,
      };
    },

    pickPieceAtClientPoint: (clientX: number, clientY: number) => {
      if (!backend) return -1;
      const [lx, ly] = localCoords(clientX, clientY);
      return backend.pick(lx, ly, st);
    },

    getPieceScreenCenter: (pieceIndex: number) => {
      if (!backend) return null;
      const pt = backend.projectPieceCenter(pieceIndex, st);
      if (!pt) return null;
      const r = container.getBoundingClientRect();
      return { x: r.left + pt.x, y: r.top + pt.y };
    },

    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      window.clearTimeout(hoverTimer);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ac.abort();
      ro.disconnect();
      io.disconnect();
      backend?.destroy();
    },
  };
}
