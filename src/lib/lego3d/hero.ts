/**
 * Home hero controller: owns the stage, the render loop, the orbit / zoom / inspect
 * gestures and the control cluster with its settings pop-up.
 *
 * What is in focus, pinned, hovered, exploded and themed lives in the Home store
 * (`src/lib/home/store.ts`), which the timeline scrubber shares. The controller turns
 * gestures into store actions and draws whatever the store says; it never talks to the
 * scrubber. The camera (orbit, zoom, pan, idle spin) is the stage's own business and
 * stays out of the store, so zooming or turning the sculpture can never move the rail.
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
  HOVER_GLOW,
  HOVER_REPICK_MS,
  IDLE_FRAME_MS,
  LIFT,
  MAX_DPR,
  MOMENT_GLOW,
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
import { TIMELINE_MOMENTS } from "../../data/timeline";
import type { HomeDriver, HomePhase, HomeState, HomeStore } from "../home/store";
import { joinMoments, TOPOLOGY_ERRORS } from "../home/topology";
import { LABEL_FONT_PROBE } from "./labels";
import { buildModel, FACE_DIRS, FACE_KEYS, type Model } from "./model";
import { FILLER_QUIET, pieceColors, type PieceColors, type ThemeId } from "./palettes";
import { createCore, pickPiece } from "./physics";
import type { HeroRenderer, Palette, ViewState } from "./types";
import { frameFor, maxPan } from "./view";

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
  /** The pinned brick, else the hovered one. */
  activePiece: string | null;
  selection: "hover" | "tap" | null;
  /** Where the sculpture is in its life: explode only opens while it is `ready`. */
  phase: HomePhase;
  /** Who holds the gesture lease: the rail, the stage, or nobody. */
  driver: HomeDriver;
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
  /** Taps a piece by id (a brick is pinned, a build plate focuses its era), or lets go of the pinned brick with null. */
  selectPiece(id: string | null): boolean;
  resetView(): void;
  setOrbit(yawDeg: number, pitchDeg: number, zoom?: number): void;
  setTheme(theme: ThemeId): void;
  setAutoRotate(on: boolean): void;
  /** Holds the exploded view open, or collapses it. Ignored while the sculpture is landing or lifting off. */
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

export function mountHero(slot: HTMLElement, store: HomeStore): HeroHandle {
  const model = buildModel();
  const moments = joinMoments(model.pieces);
  const problems = [...model.report.errors, ...TOPOLOGY_ERRORS, ...moments.errors];
  if (problems.length) console.warn("[hero-lego] blueprint problems:", problems);
  const core = createCore(model);
  const st = core.state;
  /** The Home state as of the last store change; `onHome` keeps it current. */
  let home = store.get();
  const palette = createPalette(slot, model, pieceColors(model, home.theme));
  /** A theme change in flight: where the colours came from and where they go. */
  let fade: { from: PieceColors; to: PieceColors; t0: number } | null = null;

  const surfaceEl = slot.querySelector<HTMLElement>("[data-hero-surface]");
  if (!surfaceEl) throw new Error("hero-lego: stage markup missing");
  const surface: HTMLElement = surfaceEl;
  /** Escape and Enter are heard anywhere in the Home shell, not only on the stage. */
  const shell: HTMLElement = slot.closest<HTMLElement>(".home-shell") ?? slot;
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
  };
  const cam = {
    yawVel: 0,
    pitchVel: 0,
    zoomTarget: 1,
    panTarget: 0,
    anim: null as { yaw: number; pitch: number; rate: number } | null,
    /** True once the visitor has turned or zoomed the sculpture themselves (the idle spin does not count). */
    orbitDirty: false,
  };
  /** Idle spin: its live speed, and when the visitor last drove the stage. */
  const spin = { speed: 0, lastInput: Number.NEGATIVE_INFINITY, turning: false, timer: 0 };

  let renderer: HeroRenderer | null = null;
  /** True once the first renderer is attached and the sculpture has started to land. */
  let booted = false;
  let destroyed = false;
  let suspended = false;
  let inView = true;
  let raf = 0;
  let lastT = 0;
  let lastRenderT = 0;
  let frameMs = 0;
  let dirty = false;
  /** True inside `tick`: a store change made there must not start a second frame loop. */
  let ticking = false;
  let quiet = 0;
  let frames = 0;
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
    if (!raf && !ticking && canRun()) {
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

  /** The spin turns only when nothing else wants the stage (hover and scrubbing do not pause it). */
  function spinWanted(now: number) {
    return (
      home.autoRotate &&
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
    ticking = true;
    try {
      frame(now, renderer);
    } finally {
      ticking = false;
    }
    if (quiet < 2 || dirty) {
      raf = requestAnimationFrame(tick);
    } else {
      // Settled: stop the loop completely until the next event, or until the spin is due.
      setLoopState("idle");
      scheduleSpin();
    }
  }

  /** One frame: advance the camera and the motion core, then draw if anything moved. */
  function frame(now: number, target: HeroRenderer) {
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
    if (core.step(dt)) moving = true;
    // A landing or a lift-off may have begun or ended inside that step.
    syncPhase();
    view.rise = st.rise;
    view.spread = st.spread;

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

    // The sculpture turned or moved under a resting pointer: look the hover up again, now and then.
    if (moving && hoverAt && now - hoverPickT >= HOVER_REPICK_MS) pickHover(now);

    const wasDirty = dirty;
    dirty = false;
    if (moving || wasDirty) {
      target.render(view);
      frames++;
      if (lastRenderT) frameMs = now - lastRenderT;
      lastRenderT = now;
      quiet = 0;
    } else {
      quiet++;
    }
  }

  /** Wakes the stopped loop when the pause after the last interaction runs out. */
  function scheduleSpin() {
    clearTimeout(spin.timer);
    if (!canRun() || !home.autoRotate || reducedMotion()) return;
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

  // ------------------------------------------------------- the Home store
  const eraOf = (index: number) => model.eras[index];

  /** Screen readers hear the selected brick's title, and nothing else. */
  function announce(text: string | null) {
    if (live) live.textContent = text ?? "";
  }

  function hintOff() {
    if (slot.dataset.hint !== "off") slot.dataset.hint = "off";
  }

  /**
   * Hands the store's decisions to the motion core. The core clears the pin and the
   * explode on its own when a landing starts, so this is also what brings the two back
   * in line: it runs on every store change, and a phase change is one.
   */
  function syncCore() {
    st.active = home.pinnedBrick;
    st.focusEra = home.focusEra;
    st.exploded = home.exploded;
  }

  /** Pieces whose glow floor is raised right now. */
  const lit: number[] = [];

  /** Quiet glow, no movement: the hovered brick, and the bricks of the moment being scrubbed. */
  function syncGlowFloor() {
    for (const k of lit) st.glowFloor[k] = 0;
    lit.length = 0;
    if (home.hoverBrick >= 0) {
      st.glowFloor[home.hoverBrick] = HOVER_GLOW;
      lit.push(home.hoverBrick);
    }
    if (home.nearMoment >= 0) {
      for (const k of moments.piecesOf[home.nearMoment] ?? []) {
        st.glowFloor[k] = Math.max(st.glowFloor[k], MOMENT_GLOW);
        lit.push(k);
      }
    }
  }

  /** The Explode button and the slot only ever show what the store holds. */
  function syncExploded() {
    slot.dataset.exploded = String(home.exploded);
    explodeBtn?.setAttribute("aria-pressed", String(home.exploded));
  }

  /** Tells the store where the sculpture is in its life (the core is the one that knows). */
  function syncPhase() {
    const phase: HomePhase = !booted ? "booting" : st.burstT >= 0 ? "rebuilding" : st.introT >= 0 ? "landing" : "ready";
    if (phase !== store.get().phase) store.setPhase(phase);
  }

  /** Reduced motion: whatever just changed is shown at rest, at once. */
  function settleIfReduced() {
    if (!reducedMotion()) return;
    core.settle();
    syncPhase();
  }

  /** Every change of the Home state lands here, whoever made it: the rail, the stage or the API. */
  function onHome(next: HomeState, prev: HomeState) {
    home = next;
    syncCore();
    if (next.hoverBrick !== prev.hoverBrick || next.nearMoment !== prev.nearMoment) syncGlowFloor();
    if (next.focusEra !== prev.focusEra) slot.dataset.era = String(next.focusEra);
    if (next.exploded !== prev.exploded) syncExploded();
    if (next.pinnedBrick !== prev.pinnedBrick) {
      announce(next.pinnedBrick >= 0 ? model.pieces[next.pinnedBrick].label : null);
      // The brick went home: its tap is no longer half of a double tap.
      if (next.pinnedBrick < 0) lastTap = null;
    }
    if (next.theme !== prev.theme) applyColors();
    if (next.theme !== prev.theme || next.autoRotate !== prev.autoRotate) syncOptions();
    // The visitor is on the rail: the stage hint has done its job. The idle spin carries on.
    if (next.driver === "scrubber" || next.norm !== prev.norm) hintOff();
    // A thumb that moves inside one era, or a lease that changes hands, moves nothing on
    // the stage: no frame is owed, and the idle spin keeps its own 30 fps pace.
    const staged =
      next.focusEra !== prev.focusEra ||
      next.pinnedBrick !== prev.pinnedBrick ||
      next.hoverBrick !== prev.hoverBrick ||
      next.nearMoment !== prev.nearMoment ||
      next.exploded !== prev.exploded ||
      next.phase !== prev.phase ||
      next.theme !== prev.theme ||
      next.autoRotate !== prev.autoRotate;
    if (!staged) return;
    settleIfReduced();
    invalidate();
  }

  /**
   * A tap on a piece. A brick is pinned: it lifts and slides out, its era takes the
   * focus and the thumb goes to the brick's moment (or to the start of its era). A build
   * plate has nowhere to slide and is never pinned: its tap focuses its era and lets go
   * of any brick. False when the rail holds the gesture lease, so nothing moved.
   */
  function select(index: number): boolean {
    const piece = model.pieces[index];
    if (piece.kind === "brick") {
      const moment = moments.momentOf[index];
      return store.pinBrick(index, piece.era, moment >= 0 ? TIMELINE_MOMENTS[moment].year : null, "stage");
    }
    // An exploded view is for looking at everything: it holds, and only the pick is dropped.
    const allowed = home.exploded ? store.unpin("stage") : store.focusEra(piece.era, "stage", true);
    if (allowed) announce(piece.label);
    return allowed;
  }

  /**
   * Double-tap (or Enter): open the timeline through the persistent client router, at
   * the brick's beat when it has one (`BRICK_BEAT`), otherwise at the era.
   */
  function openTimeline(eraIndex: number, brick = -1) {
    const era = eraOf(eraIndex);
    if (!era || !timelineLink) return;
    const moment = brick >= 0 ? moments.momentOf[brick] : -1;
    timelineLink.href = `/timeline/#${moment >= 0 ? TIMELINE_MOMENTS[moment].beatId : era.id}`;
    timelineLink.click();
  }

  function rebuild() {
    if (!store.beginRebuild("stage")) return;
    lastTap = null;
    core.rebuild(!reducedMotion());
    settleIfReduced();
    syncPhase();
    noteInteraction();
    invalidate();
  }

  // ---------------------------------------------------------------- settings
  function syncOptions() {
    const current: Record<string, string> = {
      theme: home.theme,
      rotate: home.autoRotate ? "on" : "off",
    };
    for (const button of optionButtons) {
      const on = current[button.dataset.setting ?? ""] === button.dataset.value;
      button.setAttribute("aria-checked", String(on));
    }
    slot.dataset.theme = home.theme;
    slot.dataset.autoRotate = home.autoRotate ? "on" : "off";
  }

  /** Crossfades every piece to the multi-hue colours & density of the current theme. */
  function applyColors() {
    const to = pieceColors(model, home.theme);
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
    invalidate();
  }

  /** The scrubber follows the same store, so its colours crossfade in step with these. */
  const setTheme = (theme: ThemeId) => store.setTheme(theme);

  function setAutoRotate(on: boolean) {
    store.setAutoRotate(on);
    // Switched on by hand: start turning now rather than after the usual pause.
    if (on) spin.lastInput = Number.NEGATIVE_INFINITY;
    clearTimeout(spin.timer);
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
    cam.orbitDirty = true;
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
    store.unpin("stage");
    cam.zoomTarget = 1;
    cam.panTarget = 0;
    cam.orbitDirty = false;
    noteInteraction();
    setOrbit(DEFAULT_YAW, DEFAULT_PITCH);
  }

  // ----------------------------------------------------------------- pointer
  const ptr = {
    map: new Map<number, [number, number]>(),
    /** The `pointerType` of every pointer in `map`. */
    kinds: new Map<number, string>(),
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
  /** Where a mouse or pen rests over the stage: the hover is looked up again as the sculpture turns under it. */
  let hoverAt: [number, number] | null = null;
  let hoverPickT = 0;
  let cursor = "";

  const local = (e: PointerEvent | WheelEvent): [number, number] => {
    const r = surface.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const pick = (x: number, y: number) => (renderer ? pickPiece(model, st, renderer.rayAt(x, y)) : -1);

  function setCursor(value: "grab" | "grabbing" | "pointer") {
    if (cursor === value) return;
    cursor = value;
    surface.style.cursor = value;
  }

  /**
   * Hover is a pointer cursor and a quiet glow on the brick, nothing more: it never
   * lifts or slides a brick and never takes the focus. Only a tap does that.
   */
  function pickHover(now: number) {
    hoverPickT = now;
    const hit = hoverAt ? pick(hoverAt[0], hoverAt[1]) : -1;
    setCursor(hit >= 0 ? "pointer" : "grab");
    store.hover(hit >= 0 && model.pieces[hit].kind === "brick" ? hit : -1);
  }

  function onHover(e: PointerEvent) {
    hoverAt = local(e);
    pickHover(performance.now());
  }

  function endHover() {
    hoverAt = null;
    store.hover(-1);
  }

  /**
   * Lets go of every pointer at once. A lost capture, a blurred window or a hidden tab
   * may never deliver the `pointerup`, and a pointer left in the map would block the
   * idle spin, the hover and the rail (through the gesture lease) for good.
   */
  function dropPointers() {
    if (!ptr.map.size && !ptr.dragging) return;
    for (const id of ptr.map.keys()) {
      try {
        surface.releasePointerCapture(id);
      } catch {
        // Already released.
      }
    }
    ptr.map.clear();
    ptr.kinds.clear();
    ptr.dragging = false;
    ptr.multi = false;
    cam.yawVel = 0;
    cam.pitchVel = 0;
    lastTap = null;
    setCursor("grab");
    // Where the pointer is by now is unknown: its next move brings the hover back.
    endHover();
    store.release("stage");
    invalidate();
  }

  const overStage = (e: PointerEvent) => {
    const r = surface.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };

  const pinchDistance = () => {
    const pts = [...ptr.map.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
  };

  function onDown(e: PointerEvent) {
    if (e.button > 0) return;
    hintOff();
    noteInteraction();
    try {
      surface.setPointerCapture(e.pointerId);
    } catch {
      // Capture is best effort.
    }
    // A new primary pointer means every earlier pointer of its kind has lifted: one that
    // is still in the map never got its `pointerup`, and would turn this drag into a
    // pinch against a ghost. A pointer of another kind (the mouse button held while a
    // finger lands) may well be live, and is left alone.
    if (e.isPrimary && !ptr.map.has(e.pointerId)) {
      for (const [id, kind] of [...ptr.kinds]) if (kind === e.pointerType) endPointer(id, null);
    }
    // The stage takes the gesture lease for as long as a pointer is down. Without it (the
    // rail is being dragged) the camera still turns and zooms, but a tap changes nothing.
    if (ptr.map.size === 0) store.acquire("stage");
    ptr.map.set(e.pointerId, [e.clientX, e.clientY]);
    ptr.kinds.set(e.pointerId, e.pointerType);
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
      endHover();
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
      endHover();
      setCursor("grabbing");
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
    if (ptr.map.has(e.pointerId)) endPointer(e.pointerId, e.type === "pointerup" ? e : null);
  }

  /** The capture went away without a `pointerup` (or just after one, when this is a no-op). */
  function onLostCapture(e: PointerEvent) {
    if (ptr.map.has(e.pointerId)) endPointer(e.pointerId, null);
  }

  /** One pointer is gone: lifted (`up`), or cancelled / lost (null, which is never a tap). */
  function endPointer(id: number, up: PointerEvent | null) {
    ptr.map.delete(id);
    ptr.kinds.delete(id);
    noteInteraction();
    try {
      surface.releasePointerCapture(id);
    } catch {
      // Already released.
    }
    if (ptr.map.size > 0) {
      const rest = ptr.map.values().next().value;
      if (ptr.map.size === 1 && rest) {
        // A pinch became a one-finger drag. The drag anchor still holds where the first
        // finger was before the pinch: carry on from where the remaining finger is now,
        // at rest, or the camera would jump by the whole distance on its next move.
        ptr.lx = rest[0];
        ptr.ly = rest[1];
        ptr.lt = performance.now();
        cam.yawVel = 0;
        cam.pitchVel = 0;
      } else {
        // Still a pinch, perhaps between another pair of fingers: measure from here.
        ptr.pinch0 = pinchDistance();
        ptr.zoom0 = cam.zoomTarget;
      }
      return;
    }
    const wasDrag = ptr.dragging;
    const multi = ptr.multi;
    ptr.dragging = false;
    setCursor("grab");
    if (wasDrag || multi) {
      if (multi || reducedMotion() || performance.now() - ptr.lt > 90) {
        cam.yawVel = 0;
        cam.pitchVel = 0;
      }
      cam.yawVel = clamp(cam.yawVel, -7, 7);
      cam.pitchVel = clamp(cam.pitchVel, -5, 5);
      invalidate();
    } else if (up) {
      onTap(local(up), up.timeStamp, up.pointerType === "mouse");
    } else {
      lastTap = null;
    }
    // `pointerleave` is not heeded while a pointer is down, so the pointer may have left
    // the stage during this press: the hover is kept only when it lifted over the stage.
    if (hoverAt && !(up && overStage(up))) endHover();
    store.release("stage");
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

  /** `now` is the event's own time, so a busy main thread cannot stretch a double tap. */
  function onTap(p: [number, number], now: number, mouse: boolean) {
    // While the sculpture lands or lifts off, every brick is on the move: such a tap
    // still selects, but it is never half of a double tap.
    const busy = st.introT >= 0 || st.burstT >= 0;
    if (busy) lastTap = null;
    if (lastTap && isSecondTap(p, now, mouse)) {
      const target = lastTap.piece;
      lastTap = null;
      if (select(target)) openTimeline(model.pieces[target].era, target);
      return;
    }
    const hit = pick(p[0], p[1]);
    if (hit < 0) {
      // Empty stage: let go of the pinned brick. The era in focus stays where the rail put it.
      lastTap = null;
      store.unpin("stage");
      return;
    }
    // Snapshot before the selection starts moving anything.
    const first = busy
      ? null
      : { t: now, piece: hit, p, scene: { off: st.off.slice(), visible: st.visible.slice() }, view: { ...view } };
    lastTap = select(hit) ? first : null;
  }

  function onLeave() {
    if (ptr.map.size) return;
    endHover();
    setCursor("grab");
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    hintOff();
    noteInteraction();
    // The picture under the pointer changes: a tap before and a tap after are two taps.
    lastTap = null;
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), local(e)[1]);
  }

  /** Stage keyboard: orbit, zoom and reset. Escape and Enter belong to the whole Home shell (`onShellKey`). */
  function onKey(e: KeyboardEvent) {
    let used = true;
    if (e.key === "ArrowLeft") cam.yawVel = -2.2;
    else if (e.key === "ArrowRight") cam.yawVel = 2.2;
    else if (e.key === "ArrowUp") cam.pitchVel = 1.6;
    else if (e.key === "ArrowDown") cam.pitchVel = -1.6;
    else if (e.key === "+" || e.key === "=") zoomBy(1.15, null);
    else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.15, null);
    else if (e.key === "0") resetView();
    else used = false;
    if (!used) return;
    e.preventDefault();
    hintOff();
    noteInteraction();
    lastTap = null;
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

  /**
   * Escape steps back (lets go of the pinned brick, then leaves the era for the base
   * view) and Enter opens the timeline at the pinned brick's beat, else at the era in focus
   * (the one under the thumb). Both are heard on the window
   * for the whole Home shell, so they work right after scrubbing, while the thumb still
   * has the keyboard focus, and with the focus on the page itself.
   */
  function onShellKey(e: KeyboardEvent) {
    if (e.key !== "Escape" && e.key !== "Enter") return;
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || panelOpen()) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target && target !== document.body && target !== document.documentElement && !shell.contains(target)) return;
    if (e.key === "Enter") {
      // On a button, a link or a field, Enter keeps its own meaning.
      if (target?.closest("button, a[href], input, select, textarea, [contenteditable]")) return;
      if (home.focusEra < 0) return;
      e.preventDefault();
      // A pinned brick always stands on the level in focus: open its beat.
      openTimeline(home.focusEra, home.pinnedBrick);
    } else {
      if (home.pinnedBrick < 0 && home.focusEra < 0) return;
      if (!store.stepBack(target?.closest(".rail") ? "scrubber" : "stage")) return;
      e.preventDefault();
    }
    // Only a key pressed on the stage itself counts as driving the stage.
    if (target === surface) {
      hintOff();
      noteInteraction();
      invalidate();
    }
  }

  surface.addEventListener("pointerdown", onDown, { signal });
  surface.addEventListener("pointermove", onMove, { signal });
  surface.addEventListener("pointerup", onUp, { signal });
  surface.addEventListener("pointercancel", onUp, { signal });
  surface.addEventListener("lostpointercapture", onLostCapture, { signal });
  window.addEventListener("blur", dropPointers, { signal });
  window.addEventListener("keydown", onShellKey, { signal });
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
      dropPointers();
    }
  }, { signal });
  window.addEventListener("pageshow", () => invalidate(), { signal });
  motionQuery.addEventListener("change", () => {
    settleIfReduced();
    invalidate();
  }, { signal });
  store.subscribe(onHome, signal);

  explodeBtn?.addEventListener("click", () => {
    // A click that is refused (the sculpture is still landing) does not hold the idle spin back.
    if (store.setExploded(!home.exploded, "stage")) noteInteraction();
  }, { signal });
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
      // Nothing is drawn out of view, so nothing has to wake the loop for the idle spin.
      clearTimeout(spin.timer);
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
      layoutErrors: problems,
      physicsViolations: st.violations,
      minClearanceWhileSliding: Number.isFinite(st.minClearWhileSliding) ? +st.minClearWhileSliding.toFixed(4) : null,
      gates: { studHeight: STUD_HEIGHT, hardGate: STUD_CLEARANCE, slideGate: SLIDE_GATE, lift: LIFT, explodeGap: EXPLODE_GAP },
      activePiece: model.pieces[home.pinnedBrick >= 0 ? home.pinnedBrick : home.hoverBrick]?.id ?? null,
      selection: home.pinnedBrick >= 0 ? "tap" : home.hoverBrick >= 0 ? "hover" : null,
      phase: home.phase,
      driver: home.driver,
      focusEra: home.focusEra,
      theme: home.theme,
      opacityBoost: +palette.opacityBoost.toFixed(3),
      autoRotate: home.autoRotate,
      rotating: raf !== 0 && spin.turning,
      exploded: home.exploded,
      spread: +st.spread.toFixed(4),
      inView,
      titlesShown: titled.filter((p) => st.textOp[p.index] > 0.5).length,
      titles: titled.length,
      orbit: { yaw: +((view.yaw * 180) / Math.PI).toFixed(2), pitch: +((view.pitch * 180) / Math.PI).toFixed(2), zoom: +view.zoom.toFixed(3) },
      meta: renderer?.meta ?? {},
    }),
    focusEra: (index) => {
      store.focusEra(index >= 0 && eraOf(index) ? index : -1, "stage");
    },
    selectPiece: (id) => {
      if (id === null) return store.unpin("stage");
      const index = byId(id);
      return index >= 0 && select(index);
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
    setExploded: (on) => {
      noteInteraction();
      store.setExploded(on, "stage");
    },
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
  slot.dataset.settings = "closed";
  // Whatever the store already holds (the rail may have been used first) is what shows.
  slot.dataset.era = String(home.focusEra);
  syncCore();
  syncGlowFloor();
  syncExploded();
  syncOptions();
  syncPhase();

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
    booted = true;
    if (!reducedMotion()) {
      core.startIntro();
      // The landing cleared the core's own pin and explode: the store still decides them.
      syncCore();
      // A slow quarter-turn settles while the levels land. A visitor who is already
      // turning or zooming the stage (the surface takes drags, the wheel and keys before
      // the renderer is up) keeps their own view: neither the yaw nor their drag is overwritten.
      if (!cam.orbitDirty && !cam.anim && ptr.map.size === 0) {
        view.yaw = DEFAULT_YAW - 0.4;
        cam.anim = { yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, rate: 1.6 };
      }
    } else {
      core.settle();
    }
    syncPhase();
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
      clearTimeout(spin.timer);
      // Unsubscribes from the store along with every listener, then hands back what the
      // stage held there, so a scrubber that outlives this hero is not left locked out.
      controller.abort();
      store.release("stage");
      store.hover(-1);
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
