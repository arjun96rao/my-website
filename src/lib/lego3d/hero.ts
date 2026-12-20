/**
 * Home hero controller: owns the stage, the render loop, the orbit / zoom / inspect
 * gestures, the control cluster with its settings pop-up, and the two-way link with
 * the timeline scrubber.
 *
 * The loop runs on demand: `requestAnimationFrame` only runs while something moves
 * and is cancelled outright once the scene has settled. The one thing that keeps it
 * alive is the slow idle spin, which is held to 30 frames a second and stops with the
 * tab, with the hero scrolled out of view, with reduced motion and with its toggle.
 */
import { hexToRgb, mix, type Rgb } from "./color";
import {
  AUTO_ROTATE_EASE,
  AUTO_ROTATE_RESUME_MS,
  AUTO_ROTATE_SPEED,
  DEFAULT_PITCH,
  DEFAULT_YAW,
  DOUBLE_TAP_MS_MOUSE,
  DOUBLE_TAP_MS_TOUCH,
  DOUBLE_TAP_PX,
  EXPLODE_GAP,
  IDLE_FRAME_MS,
  LIFT,
  MAX_DPR,
  PALETTE_FADE_MS,
  PITCH_MAX,
  PITCH_MIN,
  SLIDE_GATE,
  STUD_CLEARANCE,
  STUD_HEIGHT,
  TAP_SLOP_PX,
  ZOOM_MAX,
  ZOOM_MIN,
} from "./constants";
import { LABEL_FONT_PROBE } from "./labels";
import { buildModel, FACE_DIRS, FACE_KEYS, type Model } from "./model";
import { DEFAULT_THEME, FILLER_QUIET, pieceColors, THEMES, type PieceColors, type ThemeId } from "./palettes";
import { createCore, pickPiece } from "./physics";
import type { HeroRenderer, Palette, ViewState } from "./types";
import { frameFor, maxPan } from "./view";
import { scrubChannel } from "../scrub-channel";

/** Typed in `TimelineScrubber.astro`; read loosely here so neither side imports the other. */
interface ScrubberAdapter {
  /** -1 is the pre-era zone: the full-stack base view. */
  selectEra(index: number): void;
}

export interface HeroStats {
  renderer: "webgl" | "canvas2d" | "pending";
  /** `idle` means the animation frame loop is fully stopped. */
  state: "active" | "idle";
  rafActive: boolean;
  framesRendered: number;
  /** Milliseconds between the last two rendered frames. */
  frameMs: number;
  drawCalls: number;
  triangles: number;
  dpr: number;
  size: [number, number];
  pieces: number;
  bricks: number;
  plates: number;
  studs: number;
  levels: number;
  /** Per build plate: studs of the level below it stands on, out of its own. */
  plateSupport: Record<string, string>;
  layoutErrors: string[];
  /** Frames in which a piece was off-axis with less than the hard stud clearance. */
  physicsViolations: number;
  minClearanceWhileSliding: number | null;
  gates: { studHeight: number; hardGate: number; slideGate: number; lift: number; explodeGap: number };
  activePiece: string | null;
  selection: "hover" | "tap" | null;
  /** Era in focus, or -1 for the full-stack base view. */
  focusEra: number;
  theme: ThemeId;
  opacityBoost: number;
  autoRotate: boolean;
  /** True while the idle spin is actually turning the sculpture. */
  rotating: boolean;
  exploded: boolean;
  /** 0..1 progress of the exploded spread. */
  spread: number;
  /** Per blueprint tier: 0..1 live lateral spread progress. */
  tierSpread: number[];
  inView: boolean;
  /** Brick titles currently readable, out of all of them. */
  titlesShown: number;
  titles: number;
  orbit: { yaw: number; pitch: number; zoom: number };
  meta: Record<string, string | number>;
}

export interface HeroApi {
  getStats(): HeroStats;
  /** Focuses one era (moving the scrubber with it); -1 returns to the full-stack base view. */
  focusEra(index: number): void;
  /** Pins a piece by id (as a tap would), or clears the selection with null. */
  selectPiece(id: string | null): boolean;
  resetView(): void;
  setOrbit(yawDeg: number, pitchDeg: number, zoom?: number): void;
  setTheme(theme: ThemeId): void;
  setAutoRotate(on: boolean): void;
  /** Holds the exploded view open, or collapses it. */
  setExploded(on: boolean): void;
  /** Clears the sculpture and lands it again from scratch. */
  rebuild(): void;
  /** Stage pixel where the piece can currently be picked, or null if it is hidden. */
  locate(id: string): { x: number; y: number } | null;
  pickAt(x: number, y: number): string | null;
  /** Live lift and slide of one piece, to assert lift-then-slide ordering. */
  motionOf(id: string): { slide: number; horizontal: number; lift: number; clearance: number } | null;
  /** Live opacity of the label on a piece (brick title or era name), or null. */
  labelOpacity(id: string): number | null;
  pieceIds(): string[];
}

export interface HeroHandle {
  readonly api: HeroApi;
  /** Stops the loop and input while a navigation is in flight. */
  suspend(): void;
  resume(): void;
  /** Releases the WebGL context, the loop and every listener. */
  destroy(): void;
}

declare global {
  interface Window {
    HOME_HERO_LEGO?: HeroApi;
  }
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Live palette: the per-piece multi-hue colours of one theme, ready to crossfade in place. */
function createPalette(slot: HTMLElement, model: Model, colors: PieceColors): Palette {
  const css = getComputedStyle(slot);
  const token = (name: string, fallback: string): Rgb => {
    const value = css.getPropertyValue(name).trim();
    return hexToRgb(/^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback);
  };
  const navy = token("--navy", "#0B1B33");
  const line = token("--line", "#2C3E57");
  return {
    body: colors.body.slice(),
    edge: colors.edge.slice(),
    ink: colors.ink.slice(),
    quiet: Float32Array.from(model.pieces, (p) => (p.kind === "brick" && !p.title ? FILLER_QUIET : 1)),
    opacityBoost: colors.opacityBoost,
    version: 0,
    // Cool navy-smoked glass behind a title: the page navy, lifted a touch towards blue.
    frost: mix(navy, [0.2, 0.33, 0.56], 0.2),
    floor: mix(line, [0.34, 0.58, 0.98], 0.55),
  };
}

export function mountHero(slot: HTMLElement): HeroHandle {
  const model = buildModel();
  if (!model.report.ok) console.warn("[hero-lego] blueprint problems:", model.report.errors);
  const core = createCore(model);
  const st = core.state;
  const settings = { theme: DEFAULT_THEME as ThemeId, autoRotate: true };
  const palette = createPalette(slot, model, pieceColors(model, settings.theme));
  /** A theme change in flight: where the colours came from and where they go. */
  let fade: { from: PieceColors; to: PieceColors; t0: number } | null = null;

  const surfaceEl = slot.querySelector<HTMLElement>("[data-hero-surface]");
  if (!surfaceEl) throw new Error("hero-lego: stage markup missing");
  const surface: HTMLElement = surfaceEl;
  const live = slot.querySelector<HTMLElement>("[data-hero-live]");
  const timelineLink = slot.querySelector<HTMLAnchorElement>("[data-hero-link]");
  const explodeBtn = slot.querySelector<HTMLButtonElement>("[data-hero-explode]");
  const rebuildBtn = slot.querySelector<HTMLButtonElement>("[data-hero-rebuild]");
  const settingsBtn = slot.querySelector<HTMLButtonElement>("[data-hero-settings]");
  const panel = slot.querySelector<HTMLElement>("[data-hero-panel]");
  const panelClose = slot.querySelector<HTMLButtonElement>("[data-hero-panel-close]");
  const optionButtons = Array.from(slot.querySelectorAll<HTMLButtonElement>("[data-setting]"));

  const controller = new AbortController();
  const { signal } = controller;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reducedMotion = () => motionQuery.matches;

  const view: ViewState = {
    yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, zoom: 1, pan: 0, insetTop: 8, insetBottom: 44, rise: 0, spread: 0,
    layerTier: -1, layerGrow: 0,
  };
  const cam = {
    yawVel: 0,
    pitchVel: 0,
    zoomTarget: 1,
    panTarget: 0,
    anim: null as { yaw: number; pitch: number; rate: number } | null,
    /** True once the visitor has turned the sculpture themselves (the idle spin does not count). */
    orbitDirty: false,
  };
  const sel = { source: null as "hover" | "tap" | null, anchor: null as [number, number] | null };
  /** Idle spin: its live speed, and when the visitor last drove the stage. */
  const spin = { speed: 0, lastInput: Number.NEGATIVE_INFINITY, turning: false, timer: 0 };

  let renderer: HeroRenderer | null = null;
  let destroyed = false;
  let suspended = false;
  let inView = true;
  let raf = 0;
  let lastT = 0;
  let lastRenderT = 0;
  let frameMs = 0;
  let dirty = false;
  let quiet = 0;
  let frames = 0;
  let lastScrubSeq = -1;
  /** True when the last frame moved nothing but the idle spin: such frames run at 30 fps. */
  let spinOnly = false;
  let W = 1;
  let H = 1;
  let DPR = 1;

  // ------------------------------------------------------------ render loop
  function measure() {
    const r = slot.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    renderer?.resize(W, H, DPR);
  }

  function setLoopState(state: "active" | "idle") {
    if (slot.dataset.state !== state) slot.dataset.state = state;
  }

  const canRun = () =>
    Boolean(renderer) && !destroyed && !suspended && inView && document.visibilityState === "visible";

  function invalidate() {
    dirty = true;
    if (!raf && canRun()) {
      lastT = 0;
      setLoopState("active");
      raf = requestAnimationFrame(tick);
    }
  }

  /** A direct drag, tap, zoom or key on the stage pauses the idle spin for AUTO_ROTATE_RESUME_MS. */
  function noteInteraction() {
    spin.lastInput = performance.now();
    spin.speed = 0;
  }

  /** The spin turns only when nothing else wants the stage (hover does not pause it). */
  function spinWanted(now: number) {
    return (
      settings.autoRotate &&
      !reducedMotion() &&
      document.visibilityState === "visible" &&
      st.introT < 0 &&
      st.burstT < 0 &&
      ptr.map.size === 0 &&
      !cam.anim &&
      cam.yawVel === 0 &&
      cam.pitchVel === 0 &&
      now - spin.lastInput >= AUTO_ROTATE_RESUME_MS
    );
  }

  function tick(now: number) {
    raf = 0;
    if (!canRun() || !renderer) return;
    // Pure idle spin: let display frames pass until a 30 fps interval has gone by.
    if (spinOnly && !dirty && lastT && now - lastT < IDLE_FRAME_MS - 1.5) {
      raf = requestAnimationFrame(tick);
      return;
    }
    const dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 1 / 60;
    lastT = now;
    let moving = false;

    if (cam.anim) {
      const k = 1 - Math.exp(-cam.anim.rate * dt);
      view.yaw += (cam.anim.yaw - view.yaw) * k;
      view.pitch += (cam.anim.pitch - view.pitch) * k;
      if (Math.abs(cam.anim.yaw - view.yaw) < 0.0008 && Math.abs(cam.anim.pitch - view.pitch) < 0.0008) {
        view.yaw = cam.anim.yaw;
        view.pitch = cam.anim.pitch;
        cam.anim = null;
      }
      moving = true;
    } else if (!ptr.dragging && (cam.yawVel || cam.pitchVel)) {
      // Inertia after a drag.
      view.yaw += cam.yawVel * dt;
      view.pitch = clampPitch(view.pitch + cam.pitchVel * dt);
      const damp = Math.exp(-4.4 * dt);
      cam.yawVel *= damp;
      cam.pitchVel *= damp;
      if (Math.abs(cam.yawVel) < 0.004 && Math.abs(cam.pitchVel) < 0.004) {
        cam.yawVel = 0;
        cam.pitchVel = 0;
      }
      moving = true;
    }
    if (view.zoom !== cam.zoomTarget || view.pan !== cam.panTarget) {
      const k = 1 - Math.exp(-12 * dt);
      view.zoom += (cam.zoomTarget - view.zoom) * k;
      view.pan += (cam.panTarget - view.pan) * k;
      if (Math.abs(view.zoom - cam.zoomTarget) < 0.0008) view.zoom = cam.zoomTarget;
      if (Math.abs(view.pan - cam.panTarget) < 0.0008) view.pan = cam.panTarget;
      moving = true;
    }
    if (scrubChannel.seq !== lastScrubSeq) {
      lastScrubSeq = scrubChannel.seq;
      syncTierTargets();
      if (reducedMotion()) core.settle();
    }
    if (core.step(dt)) moving = true;
    view.rise = st.rise;
    view.spread = st.spread;

    // Smooth camera framing for an actively spreading layer: hold on any outgoing spread tier
    // until it finishes closing so switching eras never causes a one-frame distance jump.
    const focusTier = !st.exploded && st.focusEra >= 0 ? (eraOf(st.focusEra)?.level ?? -1) : -1;
    let activeSpreadTier = -1;
    let bestSpread = 0.05;
    for (let t = 0; t < st.tierSpread.length; t++) {
      if (st.tierSpread[t] > bestSpread) {
        bestSpread = st.tierSpread[t];
        activeSpreadTier = t;
      }
    }
    let growTarget = 0;
    if (activeSpreadTier >= 0) {
      growTarget =
        activeSpreadTier === focusTier && (st.tierTarget[focusTier] > 0 || st.tierSpread[focusTier] > 0)
          ? core.tierGrow[activeSpreadTier]
          : core.tierGrow[activeSpreadTier] * st.tierSpread[activeSpreadTier];
    } else if (focusTier >= 0 && st.tierTarget[focusTier] > 0) {
      activeSpreadTier = focusTier;
      growTarget = core.tierGrow[focusTier];
    }
    if (activeSpreadTier >= 0) view.layerTier = activeSpreadTier;
    if (view.layerGrow !== growTarget) {
      if (reducedMotion()) {
        view.layerGrow = growTarget;
      } else {
        const k = 1 - Math.exp(-6 * dt);
        view.layerGrow += (growTarget - view.layerGrow) * k;
        if (Math.abs(view.layerGrow - growTarget) < 0.002) view.layerGrow = growTarget;
      }
      moving = true;
    }
    if (view.layerGrow === 0 && growTarget === 0) view.layerTier = -1;

    if (fade) {
      // Theme crossfade: live colours & opacity density glide; nothing is rebuilt.
      const k = clamp((performance.now() - fade.t0) / PALETTE_FADE_MS, 0, 1);
      const e = k * k * (3 - 2 * k);
      for (let i = 0; i < palette.body.length; i++) {
        palette.body[i] = fade.from.body[i] + (fade.to.body[i] - fade.from.body[i]) * e;
        palette.edge[i] = fade.from.edge[i] + (fade.to.edge[i] - fade.from.edge[i]) * e;
        palette.ink[i] = fade.from.ink[i] + (fade.to.ink[i] - fade.from.ink[i]) * e;
      }
      palette.opacityBoost = fade.from.opacityBoost + (fade.to.opacityBoost - fade.from.opacityBoost) * e;
      palette.version++;
      if (k >= 1) fade = null;
      moving = true;
    }

    // Idle spin, last: it only turns while everything above is at rest with the visitor.
    const others = moving || dirty;
    spin.turning = spinWanted(now);
    if (spin.turning) {
      spin.speed += (AUTO_ROTATE_SPEED - spin.speed) * (1 - Math.exp((-3 * dt) / AUTO_ROTATE_EASE));
      view.yaw += spin.speed * dt;
      if (view.yaw > Math.PI) view.yaw -= 2 * Math.PI;
      moving = true;
    } else {
      spin.speed = 0;
    }
    spinOnly = spin.turning && !others;

    const wasDirty = dirty;
    dirty = false;
    if (moving || wasDirty) {
      renderer.render(view);
      frames++;
      if (lastRenderT) frameMs = now - lastRenderT;
      lastRenderT = now;
      quiet = 0;
    } else {
      quiet++;
    }

    if (quiet < 2) {
      raf = requestAnimationFrame(tick);
    } else {
      // Settled: stop the loop completely until the next event, or until the spin is due.
      setLoopState("idle");
      scheduleSpin();
    }
  }

  /** Wakes the stopped loop when the pause after the last interaction runs out. */
  function scheduleSpin() {
    clearTimeout(spin.timer);
    if (!canRun() || !settings.autoRotate || reducedMotion()) return;
    const wait = AUTO_ROTATE_RESUME_MS - (performance.now() - spin.lastInput);
    if (wait > 0) spin.timer = window.setTimeout(invalidate, wait + 30);
  }

  // --------------------------------------------------------------- renderer
  /** True when WebGL is emulated on the CPU (SwiftShader, llvmpipe, WARP…). */
  function isSoftwareGL(gl: WebGL2RenderingContext) {
    let name = String(gl.getParameter(gl.RENDERER) ?? "");
    // Chromium masks RENDERER; Firefox reports it directly (and deprecates the extension).
    if (!name || /^webkit webgl$/i.test(name)) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "");
    }
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  }

  async function createRenderer(preferWebGL: boolean): Promise<HeroRenderer> {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    if (preferWebGL) {
      // Probe the context ourselves so a missing GPU falls back without console noise.
      // The drawing buffer is not preserved (that costs a copy per frame on mobile
      // GPUs); one frame is repainted when the tab or a cached page comes back.
      const gl = canvas.getContext("webgl2", {
        failIfMajorPerformanceCaveat: true,
        alpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: "default",
      });
      if (gl && isSoftwareGL(gl)) {
        // A CPU rasteriser draws the 2D view far more smoothly than this scene.
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      } else if (gl) {
        try {
          // Two parallel chunks: three's renderer, and the scene it draws.
          const [{ createWebGLRenderer }, { createScene }] = await Promise.all([
            import("./renderer-webgl"),
            import("./scene-webgl"),
          ]);
          const coarse = window.matchMedia("(pointer: coarse)").matches;
          return createWebGLRenderer(model, st, palette, canvas, gl, coarse, createScene);
        } catch (error) {
          console.warn("[hero-lego] WebGL unavailable, using the 2D view.", error);
          // Do not leave the probed context alive behind the 2D view.
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        }
      }
    }
    const { createCanvas2DRenderer } = await import("./renderer-canvas2d");
    return createCanvas2DRenderer(model, st, palette, document.createElement("canvas"));
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    if (destroyed) return;
    // A real GPU loss: carry on in the 2D view rather than showing an empty stage.
    void attachRenderer(false);
  }

  function clampPitch(pitch: number) {
    const [lo, hi] = renderer?.pitchRange ?? [PITCH_MIN, PITCH_MAX];
    return clamp(pitch, lo, hi);
  }

  async function attachRenderer(preferWebGL: boolean) {
    const next = await createRenderer(preferWebGL);
    if (destroyed) {
      next.destroy();
      return;
    }
    if (renderer) {
      // Our own forceContextLoss() must not be mistaken for a GPU loss.
      renderer.canvas.removeEventListener("webglcontextlost", onContextLost);
      renderer.destroy();
    }
    renderer = next;
    next.canvas.setAttribute("aria-hidden", "true");
    if (next.kind === "webgl") next.canvas.addEventListener("webglcontextlost", onContextLost);
    slot.insertBefore(next.canvas, slot.firstChild);
    slot.dataset.renderer = next.kind;
    // The painter's-algorithm fallback cannot look from below: keep the view in range.
    view.pitch = clampPitch(view.pitch);
    if (cam.anim) cam.anim.pitch = clampPitch(cam.anim.pitch);
    measure();
    invalidate();
  }

  // ------------------------------------------------- selection, focus, modes
  const eraOf = (index: number) => model.eras[index];
  const sameLevel = (a: number, b: number) => a >= 0 && b >= 0 && eraOf(a)?.level === eraOf(b)?.level;
  const scrubber = () => (window as unknown as { HOME_HERO_ADAPTER?: ScrubberAdapter }).HOME_HERO_ADAPTER;

  /** Screen readers hear the selected brick's title, and nothing else. */
  function announce(text: string | null) {
    if (live) live.textContent = text ?? "";
  }

  function select(index: number, source: "hover" | "tap", x = 0, y = 0) {
    if (index === st.active && source === sel.source) return;
    st.active = index;
    sel.source = index >= 0 ? source : null;
    sel.anchor = index >= 0 && source === "hover" ? [x, y] : null;
    // While a brick is hovered its era takes the focus: the other titles fade out.
    // An exploded view is for looking at everything, so there it stays as it is.
    st.hoverEra = index >= 0 && source === "hover" && !st.exploded ? model.pieces[index].era : -1;
    invalidate();
  }

  /** Lets go of the inspected brick; the era in focus stays. */
  function unpin() {
    st.active = -1;
    sel.source = null;
    sel.anchor = null;
    st.hoverEra = -1;
    lastTap = null;
    announce(null);
    invalidate();
  }

  /** Syncs per-tier lateral spread targets from the focused era and the zero-alloc scrub channel. */
  function syncTierTargets() {
    const focusTier = !st.exploded && st.focusEra >= 0 ? (eraOf(st.focusEra)?.level ?? -1) : -1;
    const scrubTier = scrubChannel.era >= 0 ? (eraOf(scrubChannel.era)?.level ?? -1) : -1;
    for (let t = 0; t < st.tierTarget.length; t++) {
      const open =
        focusTier >= 0 && t === focusTier
          ? reducedMotion()
            ? 1
            : scrubTier === focusTier
              ? scrubChannel.open
              : 1
          : 0;
      core.setTierTarget(t, open);
    }
  }

  /** The era in focus (-1 is the full-stack base view). Focusing an era ends an exploded view. */
  function setFocusEra(index: number) {
    st.focusEra = index;
    slot.dataset.era = String(index);
    if (index >= 0 && st.exploded) setExploded(false);
    syncTierTargets();
    if (reducedMotion()) core.settle();
    invalidate();
  }

  /** Back to the full-stack base view, taking the scrubber to its pre-era zone. */
  function toBase() {
    unpin();
    setFocusEra(-1);
    scrubber()?.selectEra(-1);
  }

  /** A tap: pin the piece, focus its era and move the scrubber there. */
  function pin(index: number) {
    const piece = model.pieces[index];
    select(index, "tap");
    announce(piece.label);
    // In an exploded view a tap only picks the piece out: the view holds.
    if (st.exploded) return;
    setFocusEra(piece.era);
    scrubber()?.selectEra(piece.era);
  }

  /** Double-tap: go to the era on the timeline through the persistent client router. */
  function openTimeline(eraIndex: number) {
    const era = eraOf(eraIndex);
    if (!era || !timelineLink) return;
    timelineLink.href = `/timeline/#${era.id}`;
    timelineLink.click();
  }

  /** The scrubber moved to another era, or back before the first one (-1). */
  function onEraChange(event: Event) {
    const index = (event as CustomEvent<{ index?: number }>).detail?.index;
    if (typeof index !== "number" || (index !== -1 && !eraOf(index))) return;
    if (st.active >= 0 && !sameLevel(model.pieces[st.active].era, index)) unpin();
    // Preserve the tapped sub-era when the scrubber echoes back the same shared level.
    if (!(st.active >= 0 && sameLevel(st.focusEra, index))) setFocusEra(index);
  }

  function setExploded(on: boolean) {
    if (on === st.exploded) return;
    // The exploded view belongs to the full-stack base view.
    if (on && st.focusEra >= 0) toBase();
    unpin();
    st.exploded = on;
    slot.dataset.exploded = String(on);
    explodeBtn?.setAttribute("aria-pressed", String(on));
    syncTierTargets();
    if (reducedMotion()) core.settle();
    noteInteraction();
    invalidate();
  }

  function rebuild() {
    unpin();
    core.rebuild(!reducedMotion());
    slot.dataset.exploded = "false";
    explodeBtn?.setAttribute("aria-pressed", "false");
    noteInteraction();
    invalidate();
  }

  // ---------------------------------------------------------------- settings
  function syncOptions() {
    const current: Record<string, string> = {
      theme: settings.theme,
      rotate: settings.autoRotate ? "on" : "off",
    };
    for (const button of optionButtons) {
      const on = current[button.dataset.setting ?? ""] === button.dataset.value;
      button.setAttribute("aria-checked", String(on));
    }
    slot.dataset.theme = settings.theme;
    slot.dataset.autoRotate = settings.autoRotate ? "on" : "off";
  }

  /** Crossfades every piece to the multi-hue colours & density of the current theme. */
  function applyColors() {
    const to = pieceColors(model, settings.theme);
    if (reducedMotion()) {
      palette.body.set(to.body);
      palette.edge.set(to.edge);
      palette.ink.set(to.ink);
      palette.opacityBoost = to.opacityBoost;
      palette.version++;
      fade = null;
    } else {
      fade = {
        from: {
          body: palette.body.slice(),
          edge: palette.edge.slice(),
          ink: palette.ink.slice(),
          opacityBoost: palette.opacityBoost,
        },
        to,
        t0: performance.now(),
      };
    }
    syncOptions();
    invalidate();
  }

  const emitTheme = () =>
    window.dispatchEvent(new CustomEvent("home:theme-change", { detail: { theme: settings.theme } }));

  function setTheme(theme: ThemeId) {
    if (!THEMES[theme] || theme === settings.theme) return;
    settings.theme = theme;
    applyColors();
    emitTheme();
  }

  function setAutoRotate(on: boolean) {
    settings.autoRotate = on;
    // Switched on by hand: start turning now rather than after the usual pause.
    if (on) spin.lastInput = Number.NEGATIVE_INFINITY;
    clearTimeout(spin.timer);
    syncOptions();
    invalidate();
  }

  const panelOpen = () => Boolean(panel && !panel.hidden);

  function openPanel(open: boolean) {
    if (!panel || open === panelOpen()) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = !open;
    slot.dataset.settings = open ? "open" : "closed";
    settingsBtn?.setAttribute("aria-expanded", String(open));
    if (open) panelClose?.focus({ preventScroll: true });
    else if (hadFocus) settingsBtn?.focus({ preventScroll: true });
  }

  function onOption(event: Event) {
    const button = event.currentTarget as HTMLButtonElement;
    const value = button.dataset.value ?? "";
    if (button.dataset.setting === "theme") setTheme(value as ThemeId);
    else if (button.dataset.setting === "rotate") setAutoRotate(value === "on");
  }

  // ------------------------------------------------------------------ camera
  function zoomBy(factor: number, pointerY: number | null) {
    const from = cam.zoomTarget;
    const to = clamp(from * factor, ZOOM_MIN, ZOOM_MAX);
    if (to === from) return;
    if (pointerY !== null) {
      // Keep what is under the pointer at the same height while zooming.
      const frame = frameFor(W, H, { ...view, zoom: from, pan: cam.panTarget }, model);
      const above = (H / 2 - frame.shift - pointerY) * frame.upp;
      cam.panTarget += (above * (1 - from / to)) / Math.max(0.4, Math.cos(view.pitch));
    }
    const limit = maxPan(to, model.height);
    cam.panTarget = clamp(cam.panTarget, -limit, limit);
    cam.zoomTarget = to;
    invalidate();
  }

  function setOrbit(yaw: number, pitch: number) {
    // Take the short way round.
    view.yaw = yaw + Math.atan2(Math.sin(view.yaw - yaw), Math.cos(view.yaw - yaw));
    cam.yawVel = 0;
    cam.pitchVel = 0;
    const target = clampPitch(pitch);
    if (reducedMotion()) {
      view.yaw = yaw;
      view.pitch = target;
      cam.anim = null;
    } else {
      cam.anim = { yaw, pitch: target, rate: 6 };
    }
    invalidate();
  }

  /** Back to the opening orbit and zoom; lets go of an inspected brick on the way. */
  function resetView() {
    if (st.active >= 0) unpin();
    cam.zoomTarget = 1;
    cam.panTarget = 0;
    cam.orbitDirty = false;
    noteInteraction();
    setOrbit(DEFAULT_YAW, DEFAULT_PITCH);
  }

  // ----------------------------------------------------------------- pointer
  const ptr = {
    map: new Map<number, [number, number]>(),
    dragging: false,
    multi: false,
    moved: 0,
    sx: 0,
    sy: 0,
    lx: 0,
    ly: 0,
    lt: 0,
    pinch0: 0,
    zoom0: 1,
  };
  /**
   * The first tap of a possible double tap, with the scene exactly as it stood then:
   * the tap pins the brick, which lifts and slides it away (and can move the camera),
   * so the second tap is judged against where the brick was, not where it has gone.
   */
  let lastTap: {
    t: number;
    piece: number;
    p: [number, number];
    scene: { off: Float32Array; visible: Uint8Array };
    view: ViewState;
  } | null = null;
  let hoverCandidate = -2;
  let hoverTimer = 0;

  const local = (e: PointerEvent | WheelEvent): [number, number] => {
    const r = surface.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const pick = (x: number, y: number) => (renderer ? pickPiece(model, st, renderer.rayAt(x, y)) : -1);

  function scheduleHoverRelease() {
    clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => {
      if (sel.source === "hover" && hoverCandidate < 0) select(-1, "hover");
    }, 300);
  }

  function onHover(e: PointerEvent) {
    const p = local(e);
    const hit = pick(p[0], p[1]);
    surface.style.cursor = hit >= 0 ? "pointer" : "grab";
    // A pinned brick stays put; hovering elsewhere only changes the cursor.
    if (sel.source === "tap" || reducedMotion()) {
      hoverCandidate = hit;
      return;
    }
    // An extracted brick moves out from under a still cursor: ignore jitter near the anchor.
    if (sel.source === "hover" && sel.anchor && hit >= 0 &&
        Math.abs(p[0] - sel.anchor[0]) + Math.abs(p[1] - sel.anchor[1]) < 14) return;
    if (hit === hoverCandidate) return;
    hoverCandidate = hit;
    clearTimeout(hoverTimer);
    if (hit < 0) {
      scheduleHoverRelease();
    } else if (hit !== st.active && model.pieces[hit].kind === "brick") {
      hoverTimer = window.setTimeout(() => {
        if (hoverCandidate === hit && !ptr.map.size && !destroyed) select(hit, "hover", p[0], p[1]);
      }, st.active >= 0 ? 200 : 120);
    }
  }

  const pinchDistance = () => {
    const pts = [...ptr.map.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
  };

  function onDown(e: PointerEvent) {
    if (e.button > 0) return;
    slot.dataset.hint = "off";
    noteInteraction();
    try {
      surface.setPointerCapture(e.pointerId);
    } catch {
      // Capture is best effort.
    }
    ptr.map.set(e.pointerId, [e.clientX, e.clientY]);
    clearTimeout(hoverTimer);
    if (ptr.map.size === 1) {
      ptr.sx = ptr.lx = e.clientX;
      ptr.sy = ptr.ly = e.clientY;
      ptr.lt = performance.now();
      ptr.moved = 0;
      ptr.dragging = false;
      ptr.multi = false;
      cam.yawVel = 0;
      cam.pitchVel = 0;
    } else if (ptr.map.size === 2) {
      ptr.multi = true;
      ptr.dragging = true;
      lastTap = null;
      ptr.pinch0 = pinchDistance();
      ptr.zoom0 = cam.zoomTarget;
    }
    invalidate();
  }

  function onMove(e: PointerEvent) {
    if (!ptr.map.has(e.pointerId)) {
      if (e.pointerType !== "touch") onHover(e);
      return;
    }
    ptr.map.set(e.pointerId, [e.clientX, e.clientY]);
    noteInteraction();
    if (ptr.map.size >= 2) {
      const d = pinchDistance();
      if (ptr.pinch0 > 0 && d > 0) {
        const pts = [...ptr.map.values()];
        const midY = (pts[0][1] + pts[1][1]) / 2 - surface.getBoundingClientRect().top;
        zoomBy((ptr.zoom0 * d) / ptr.pinch0 / cam.zoomTarget, midY);
      }
      return;
    }
    let dx = e.clientX - ptr.lx;
    let dy = e.clientY - ptr.ly;
    ptr.moved = Math.max(ptr.moved, Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy));
    if (!ptr.dragging && ptr.moved >= TAP_SLOP_PX) {
      ptr.dragging = true;
      // A drag is never half of a double tap.
      lastTap = null;
      cam.anim = null;
      cam.orbitDirty = true;
      surface.style.cursor = "grabbing";
      dx = 0;
      dy = 0;
    }
    if (ptr.dragging) {
      const now = performance.now();
      const dt = Math.max(0.004, (now - ptr.lt) / 1000);
      const dyaw = -dx * 0.0056;
      const dpitch = dy * 0.0046;
      view.yaw += dyaw;
      view.pitch = clampPitch(view.pitch + dpitch);
      cam.yawVel = cam.yawVel * 0.55 + (dyaw / dt) * 0.45;
      cam.pitchVel = cam.pitchVel * 0.55 + (dpitch / dt) * 0.45;
      ptr.lt = now;
      invalidate();
    }
    ptr.lx = e.clientX;
    ptr.ly = e.clientY;
  }

  function onUp(e: PointerEvent) {
    if (!ptr.map.has(e.pointerId)) return;
    ptr.map.delete(e.pointerId);
    noteInteraction();
    try {
      surface.releasePointerCapture(e.pointerId);
    } catch {
      // Already released.
    }
    if (ptr.map.size > 0) return;
    const wasDrag = ptr.dragging;
    const multi = ptr.multi;
    ptr.dragging = false;
    surface.style.cursor = "grab";
    if (wasDrag || multi) {
      if (multi || reducedMotion() || performance.now() - ptr.lt > 90) {
        cam.yawVel = 0;
        cam.pitchVel = 0;
      }
      cam.yawVel = clamp(cam.yawVel, -7, 7);
      cam.pitchVel = clamp(cam.pitchVel, -5, 5);
      invalidate();
      return;
    }
    if (e.type !== "pointercancel") onTap(local(e), e.timeStamp, e.pointerType === "mouse");
    else lastTap = null;
  }

  /**
   * True when a second tap at `p` lands on the brick of the first tap, judged on the
   * scene as it stood (and was seen) at that first tap. Being merely close is not
   * enough: a neighbouring brick or empty stage a few pixels away is another target.
   * Where the brick is by now does not count either: 100 ms after the first tap it
   * has already lifted into the place of the brick above it.
   */
  function isSecondTap(p: [number, number], now: number, mouse: boolean): boolean {
    if (!lastTap || !renderer) return false;
    if (now - lastTap.t > (mouse ? DOUBLE_TAP_MS_MOUSE : DOUBLE_TAP_MS_TOUCH)) return false;
    if (Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) > DOUBLE_TAP_PX) return false;
    return pickPiece(model, lastTap.scene, renderer.rayAt(p[0], p[1], lastTap.view)) === lastTap.piece;
  }

  /** One step back: let go of the brick, else leave the era for the full-stack base view. */
  function stepBack() {
    if (st.active >= 0) unpin();
    else if (st.focusEra >= 0) toBase();
  }

  /** `now` is the event's own time, so a busy main thread cannot stretch a double tap. */
  function onTap(p: [number, number], now: number, mouse: boolean) {
    if (lastTap && isSecondTap(p, now, mouse)) {
      const target = lastTap.piece;
      lastTap = null;
      pin(target);
      openTimeline(model.pieces[target].era);
      return;
    }
    const hit = pick(p[0], p[1]);
    if (hit >= 0) {
      // Snapshot before pin() starts moving anything.
      lastTap = { t: now, piece: hit, p, scene: { off: st.off.slice(), visible: st.visible.slice() }, view: { ...view } };
      pin(hit);
    } else {
      lastTap = null;
      stepBack();
    }
  }

  function onLeave() {
    if (!ptr.map.size) {
      hoverCandidate = -1;
      scheduleHoverRelease();
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    slot.dataset.hint = "off";
    noteInteraction();
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), local(e)[1]);
  }

  function onKey(e: KeyboardEvent) {
    let used = true;
    if (e.key === "ArrowLeft") cam.yawVel = -2.2;
    else if (e.key === "ArrowRight") cam.yawVel = 2.2;
    else if (e.key === "ArrowUp") cam.pitchVel = 1.6;
    else if (e.key === "ArrowDown") cam.pitchVel = -1.6;
    else if (e.key === "+" || e.key === "=") zoomBy(1.15, null);
    else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.15, null);
    else if (e.key === "Enter" && st.focusEra >= 0) openTimeline(st.focusEra);
    else if (e.key === "Escape") stepBack();
    else if (e.key === "0") resetView();
    else used = false;
    if (!used) return;
    e.preventDefault();
    slot.dataset.hint = "off";
    noteInteraction();
    if (e.key.startsWith("Arrow")) {
      cam.anim = null;
      cam.orbitDirty = true;
      if (reducedMotion()) {
        // No coasting: take one fixed step instead.
        view.yaw += cam.yawVel * 0.12;
        view.pitch = clampPitch(view.pitch + cam.pitchVel * 0.12);
        cam.yawVel = 0;
        cam.pitchVel = 0;
      }
    }
    invalidate();
  }

  surface.addEventListener("pointerdown", onDown, { signal });
  surface.addEventListener("pointermove", onMove, { signal });
  surface.addEventListener("pointerup", onUp, { signal });
  surface.addEventListener("pointercancel", onUp, { signal });
  surface.addEventListener("pointerleave", onLeave, { signal });
  surface.addEventListener("wheel", onWheel, { passive: false, signal });
  surface.addEventListener("keydown", onKey, { signal });
  surface.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  // Stop immediately when hidden; repaint one frame when the tab or cached page returns.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      invalidate();
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(spin.timer);
      setLoopState("idle");
    }
  }, { signal });
  window.addEventListener("pageshow", () => invalidate(), { signal });
  motionQuery.addEventListener("change", () => invalidate(), { signal });
  window.addEventListener("home:era-change", onEraChange, { signal });
  // Dismiss the stage hint when the visitor uses the scrubber, while letting the idle spin continue.
  window.addEventListener("home:scrub", () => {
    if (slot.dataset.hint !== "off") slot.dataset.hint = "off";
  }, { signal });
  scrubChannel.wake = invalidate;

  explodeBtn?.addEventListener("click", () => setExploded(!st.exploded), { signal });
  rebuildBtn?.addEventListener("click", rebuild, { signal });
  settingsBtn?.addEventListener("click", () => openPanel(!panelOpen()), { signal });
  panelClose?.addEventListener("click", () => openPanel(false), { signal });
  for (const button of optionButtons) button.addEventListener("click", onOption, { signal });
  // The pop-up closes on a click anywhere outside it, and on Escape.
  document.addEventListener("pointerdown", (e) => {
    if (!panelOpen() || !(e.target instanceof Node)) return;
    if (panel?.contains(e.target) || settingsBtn?.contains(e.target)) return;
    openPanel(false);
  }, { capture: true, signal });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !panelOpen()) return;
    e.preventDefault();
    e.stopPropagation();
    openPanel(false);
  }, { capture: true, signal });

  const resizeObserver = new ResizeObserver(() => {
    measure();
    invalidate();
  });
  resizeObserver.observe(slot);

  // Scrolled out of view: stop rendering altogether.
  const viewObserver = new IntersectionObserver((entries) => {
    const visible = entries[entries.length - 1]?.isIntersecting ?? true;
    if (visible === inView) return;
    inView = visible;
    if (!visible) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      setLoopState("idle");
    } else {
      invalidate();
    }
  });
  viewObserver.observe(slot);

  // ------------------------------------------------------------- public API
  const byId = (id: string) => model.pieces.findIndex((p) => p.id === id);
  const titled = model.pieces.filter((p) => p.title);

  const api: HeroApi = {
    getStats: () => ({
      renderer: renderer?.kind ?? "pending",
      state: raf ? "active" : "idle",
      rafActive: raf !== 0,
      framesRendered: frames,
      frameMs: +frameMs.toFixed(2),
      drawCalls: renderer?.info.calls ?? 0,
      triangles: renderer?.info.triangles ?? 0,
      dpr: DPR,
      size: [W, H],
      pieces: model.report.pieces,
      bricks: model.report.bricks,
      plates: model.report.plates,
      studs: model.report.studs,
      levels: model.report.levels,
      plateSupport: model.report.plateSupport,
      layoutErrors: model.report.errors,
      physicsViolations: st.violations,
      minClearanceWhileSliding: Number.isFinite(st.minClearWhileSliding) ? +st.minClearWhileSliding.toFixed(4) : null,
      gates: { studHeight: STUD_HEIGHT, hardGate: STUD_CLEARANCE, slideGate: SLIDE_GATE, lift: LIFT, explodeGap: EXPLODE_GAP },
      activePiece: st.active >= 0 ? model.pieces[st.active].id : null,
      selection: sel.source,
      focusEra: st.focusEra,
      theme: settings.theme,
      opacityBoost: +palette.opacityBoost.toFixed(3),
      autoRotate: settings.autoRotate,
      rotating: raf !== 0 && spin.turning,
      exploded: st.exploded,
      spread: +st.spread.toFixed(4),
      tierSpread: Array.from(st.tierSpread, (v) => +v.toFixed(4)),
      inView,
      titlesShown: titled.filter((p) => st.textOp[p.index] > 0.5).length,
      titles: titled.length,
      orbit: { yaw: +((view.yaw * 180) / Math.PI).toFixed(2), pitch: +((view.pitch * 180) / Math.PI).toFixed(2), zoom: +view.zoom.toFixed(3) },
      meta: renderer?.meta ?? {},
    }),
    focusEra: (index) => {
      if (index < 0 || !eraOf(index)) {
        toBase();
        return;
      }
      if (st.active >= 0 && !sameLevel(model.pieces[st.active].era, index)) unpin();
      setFocusEra(index);
      scrubber()?.selectEra(index);
    },
    selectPiece: (id) => {
      if (id === null) {
        unpin();
        return true;
      }
      const index = byId(id);
      if (index >= 0) pin(index);
      return index >= 0;
    },
    resetView,
    setOrbit: (yawDeg, pitchDeg, zoom) => {
      if (typeof zoom === "number") {
        cam.zoomTarget = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
        cam.panTarget = clamp(cam.panTarget, -maxPan(cam.zoomTarget, model.height), maxPan(cam.zoomTarget, model.height));
      }
      cam.orbitDirty = true;
      noteInteraction();
      setOrbit((yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180);
    },
    setTheme,
    setAutoRotate,
    setExploded,
    rebuild,
    locate: (id) => {
      const index = byId(id);
      if (index < 0 || !renderer) return null;
      const p = model.pieces[index];
      const x = p.cx + st.off[index * 3];
      const y = p.y0 + st.off[index * 3 + 1];
      const z = p.cz + st.off[index * 3 + 2];
      const candidates: [number, number, number][] = FACE_KEYS.map((key) => {
        const d = FACE_DIRS[key];
        return [x + d.x * p.hx, y + p.h / 2, z + d.z * p.hz];
      });
      candidates.push([x, y + p.h, z]);
      for (const c of candidates) {
        const [sx, sy] = renderer.project(c[0], c[1], c[2]);
        if (sx >= 0 && sy >= 0 && sx <= W && sy <= H && pick(sx, sy) === index) return { x: sx, y: sy };
      }
      return null;
    },
    pickAt: (x, y) => {
      const index = pick(x, y);
      return index >= 0 ? model.pieces[index].id : null;
    },
    motionOf: (id) => {
      const index = byId(id);
      if (index < 0) return null;
      const p = model.pieces[index];
      const below = p.slab > 0 ? st.gap[p.slab] : Number.POSITIVE_INFINITY;
      const above = p.slab + 1 < model.slabs.length ? st.gap[p.slab + 1] : Number.POSITIVE_INFINITY;
      return {
        slide: +st.slide[index].toFixed(4),
        horizontal: +Math.hypot(st.off[index * 3], st.off[index * 3 + 2]).toFixed(4),
        lift: +st.off[index * 3 + 1].toFixed(4),
        clearance: +Math.min(below, above).toFixed(4),
      };
    },
    labelOpacity: (id) => {
      const index = byId(id);
      return index >= 0 && model.pieces[index].label ? +st.textOp[index].toFixed(3) : null;
    },
    pieceIds: () => model.pieces.map((p) => p.id),
  };
  window.HOME_HERO_LEGO = api;

  // ------------------------------------------------------------------- start
  slot.dataset.renderer = "pending";
  slot.dataset.state = "idle";
  slot.dataset.era = "-1";
  slot.dataset.exploded = "false";
  slot.dataset.settings = "closed";
  syncOptions();
  emitTheme();

  void (async () => {
    // Give Michroma a moment so the label atlas is painted in it the first time.
    const fonts = document.fonts;
    let fontReady = false;
    const fontLoad = fonts.load(LABEL_FONT_PROBE).then(
      () => {
        fontReady = true;
      },
      () => {},
    );
    await Promise.race([fontLoad, new Promise((resolve) => setTimeout(resolve, 700))]);
    if (destroyed) return;
    await attachRenderer(true);
    if (destroyed) return;
    if (!reducedMotion()) {
      core.startIntro();
      // A slow quarter-turn settles while the levels land.
      view.yaw = DEFAULT_YAW - 0.4;
      cam.anim = { yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, rate: 1.6 };
    }
    invalidate();
    if (!fontReady) {
      void fontLoad.then(() => {
        if (destroyed || !fontReady) return;
        renderer?.repaintLabels();
        invalidate();
      });
    }
  })();

  return {
    api,
    suspend() {
      suspended = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(spin.timer);
      setLoopState("idle");
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      invalidate();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(hoverTimer);
      clearTimeout(spin.timer);
      if (scrubChannel.wake === invalidate) scrubChannel.wake = null;
      controller.abort();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      if (renderer) {
        renderer.canvas.removeEventListener("webglcontextlost", onContextLost);
        renderer.destroy();
        renderer = null;
      }
      if (panel) panel.hidden = true;
      announce(null);
      if (window.HOME_HERO_LEGO === api) delete window.HOME_HERO_LEGO;
      for (const key of ["renderer", "state", "era", "exploded", "settings", "theme", "autoRotate"]) {
        delete slot.dataset[key];
      }
    },
  };
}
