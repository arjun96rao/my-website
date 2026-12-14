/**
 * Home hero controller: owns the stage, the on-demand render loop, the orbit / zoom /
 * inspect gestures, the inspect pill and the two-way link with the timeline scrubber.
 *
 * Idle cost is zero: `requestAnimationFrame` only runs while something moves, and is
 * cancelled outright once the scene has settled. Any pointer, wheel, key, scrubber or
 * resize event wakes it for exactly as long as it is needed.
 */
import { hexToRgb, luminance, mix, toCss, type Rgb } from "./color";
import {
  DEFAULT_PITCH,
  DEFAULT_YAW,
  DOUBLE_TAP_MS_MOUSE,
  DOUBLE_TAP_MS_TOUCH,
  DOUBLE_TAP_PX,
  LIFT,
  MAX_DPR,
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
import { buildModel, FACE_DIRS, FACE_KEYS, type Model, type Piece } from "./model";
import { createCore, pickPiece } from "./physics";
import type { HeroRenderer, Palette, ViewState } from "./types";
import { frameFor, maxPan } from "./view";

/** Typed in `TimelineScrubber.astro`; read loosely here so neither side imports the other. */
interface ScrubberAdapter {
  selectEra(index: number): void;
}

export interface HeroStats {
  renderer: "webgl" | "canvas2d" | "pending";
  /** `idle` means the animation frame loop is fully stopped. */
  state: "active" | "idle";
  rafActive: boolean;
  framesRendered: number;
  drawCalls: number;
  triangles: number;
  dpr: number;
  size: [number, number];
  pieces: number;
  bricks: number;
  plates: number;
  studs: number;
  layoutErrors: string[];
  /** Frames in which a brick was off-axis with less than the hard stud clearance. */
  physicsViolations: number;
  minClearanceWhileSliding: number | null;
  gates: { studHeight: number; hardGate: number; slideGate: number; lift: number };
  activePiece: string | null;
  selection: "hover" | "tap" | null;
  focusEra: number;
  orbit: { yaw: number; pitch: number; zoom: number };
  meta: Record<string, string | number>;
}

export interface HeroApi {
  getStats(): HeroStats;
  /** Lights one era and ghosts the rest; -1 shows every era solid again. */
  focusEra(index: number): void;
  /** Pins a piece by id (as a tap would), or clears the selection with null. */
  selectPiece(id: string | null): boolean;
  resetView(): void;
  setOrbit(yawDeg: number, pitchDeg: number, zoom?: number): void;
  /** Stage pixel where the piece can currently be picked, or null if it is hidden. */
  locate(id: string): { x: number; y: number } | null;
  pickAt(x: number, y: number): string | null;
  /** Live lift and slide of one piece, to assert lift-then-slide ordering. */
  motionOf(id: string): { slide: number; horizontal: number; lift: number; clearance: number } | null;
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
const WHITE: Rgb = [1, 1, 1];

function resolvePalette(slot: HTMLElement, model: Model): Palette {
  const css = getComputedStyle(slot);
  const token = (name: string, fallback: string): Rgb => {
    const value = css.getPropertyValue(name).trim();
    return hexToRgb(/^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback);
  };
  const graphite = token("--graphite", "#1C2B40");
  const line = token("--line", "#2C3E57");
  const plate = mix(graphite, line, 0.55);
  const eraColor = model.eras.map((era) => (era.token ? token(era.token, era.color) : hexToRgb(era.color)));
  const body: Rgb[] = [];
  const edge: Rgb[] = [];
  const inkDark: number[] = [];
  for (const p of model.pieces) {
    const c = eraColor[p.era];
    if (p.kind === "plate") {
      // Dark architectural separator with a hairline in the era's own colour.
      body.push(plate);
      edge.push(mix(c, WHITE, 0.1));
      inkDark.push(0);
    } else {
      body.push(c);
      edge.push(mix(c, WHITE, 0.42));
      inkDark.push(luminance(c) > 0.27 ? 1 : 0);
    }
  }
  return {
    body,
    edge,
    inkDark,
    inkLight: token("--text", "#E8EEF6"),
    inkNavy: token("--navy", "#0B1B33"),
    floor: mix(line, [0.34, 0.58, 0.98], 0.55),
  };
}

export function mountHero(slot: HTMLElement): HeroHandle {
  const model = buildModel();
  if (!model.report.ok) console.warn("[hero-lego] blueprint problems:", model.report.errors);
  const core = createCore(model);
  const st = core.state;
  const palette = resolvePalette(slot, model);

  const surfaceEl = slot.querySelector<HTMLElement>("[data-hero-surface]");
  if (!surfaceEl) throw new Error("hero-lego: stage markup missing");
  const surface: HTMLElement = surfaceEl;
  const pill = slot.querySelector<HTMLElement>("[data-hero-pill]");
  const pillTitle = slot.querySelector<HTMLElement>("[data-pill-title]");
  const pillRange = slot.querySelector<HTMLElement>("[data-pill-range]");
  const pillHook = slot.querySelector<HTMLElement>("[data-pill-hook]");
  const pillLink = slot.querySelector<HTMLAnchorElement>("[data-pill-link]");
  const resetBtn = slot.querySelector<HTMLButtonElement>("[data-hero-reset]");

  const controller = new AbortController();
  const { signal } = controller;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reducedMotion = () => motionQuery.matches;

  const view: ViewState = { yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, zoom: 1, pan: 0, insetTop: 6, insetBottom: 60 };
  const cam = {
    yawVel: 0,
    pitchVel: 0,
    zoomTarget: 1,
    panTarget: 0,
    anim: null as { yaw: number; pitch: number; rate: number } | null,
  };
  const sel = { source: null as "hover" | "tap" | null, anchor: null as [number, number] | null };

  let renderer: HeroRenderer | null = null;
  let destroyed = false;
  let suspended = false;
  let raf = 0;
  let lastT = 0;
  let dirty = false;
  let quiet = 0;
  let frames = 0;
  let W = 1;
  let H = 1;
  let DPR = 1;

  // ------------------------------------------------------------ render loop
  function measure() {
    const r = slot.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    view.insetBottom = W <= 640 ? 84 : 60;
    renderer?.resize(W, H, DPR);
  }

  function setLoopState(state: "active" | "idle") {
    if (slot.dataset.state !== state) slot.dataset.state = state;
  }

  function invalidate() {
    dirty = true;
    if (!raf && renderer && !destroyed && !suspended) {
      lastT = 0;
      setLoopState("active");
      raf = requestAnimationFrame(tick);
    }
  }

  function tick(now: number) {
    raf = 0;
    if (destroyed || suspended || !renderer) return;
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

    const wasDirty = dirty;
    dirty = false;
    if (moving || wasDirty) {
      renderer.render(view);
      frames++;
      quiet = 0;
    } else {
      quiet++;
    }
    syncViewDirty();

    if (quiet < 2) {
      raf = requestAnimationFrame(tick);
    } else {
      // Settled: stop the loop completely until the next event.
      setLoopState("idle");
    }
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
      const gl = canvas.getContext("webgl2", {
        failIfMajorPerformanceCaveat: true,
        alpha: true,
        antialias: true,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        // The frame loop stops when idle; Safari blanks a stopped canvas without this.
        preserveDrawingBuffer: true,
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

  // -------------------------------------------------------- selection & pill
  const eraOf = (index: number) => model.eras[index];

  function showPill(piece: Piece | null, eraIndex: number) {
    if (!pill || !pillTitle || !pillHook || !pillLink || !pillRange) return;
    const era = eraOf(eraIndex);
    if (!era) return;
    const labelled = piece?.title ? piece : null;
    pillTitle.textContent = labelled ? labelled.title : era.title;
    pillTitle.dataset.kind = labelled ? "brick" : "era";
    pillRange.textContent = labelled ? "" : era.range;
    pillRange.hidden = Boolean(labelled);
    pillHook.textContent = labelled?.hook ?? era.hook;
    pillLink.href = `/timeline/#${era.id}`;
    pillLink.setAttribute("aria-label", `Open ${era.title} in the timeline`);
    const brick = model.pieces.find((p) => p.era === eraIndex && p.kind === "brick");
    if (brick) pill.style.setProperty("--era-color", toCss(palette.body[brick.index]));
    pill.classList.add("is-open");
    slot.dataset.hint = "off";
  }

  function hidePill() {
    pill?.classList.remove("is-open");
  }

  function select(index: number, source: "hover" | "tap", x = 0, y = 0) {
    if (index === st.active && source === sel.source) return;
    st.active = index;
    sel.source = index >= 0 ? source : null;
    sel.anchor = index >= 0 && source === "hover" ? [x, y] : null;
    // While a brick is only hovered, the other eras recede a little.
    st.hoverEra = index >= 0 && source === "hover" ? model.pieces[index].era : -1;
    invalidate();
  }

  function clearSelection() {
    st.active = -1;
    sel.source = null;
    sel.anchor = null;
    st.focusEra = -1;
    st.hoverEra = -1;
    lastTap = null;
    hidePill();
    invalidate();
  }

  /** A tap: pin the piece, light its era, move the scrubber there and show the pill. */
  function pin(index: number) {
    const piece = model.pieces[index];
    select(index, "tap");
    st.focusEra = piece.era;
    showPill(piece, piece.era);
    (window as unknown as { HOME_HERO_ADAPTER?: ScrubberAdapter }).HOME_HERO_ADAPTER?.selectEra(piece.era);
    invalidate();
  }

  /** Double-tap: go to the era on the timeline through the persistent client router. */
  function openTimeline(eraIndex: number) {
    const era = eraOf(eraIndex);
    if (!era || !pillLink) return;
    pillLink.href = `/timeline/#${era.id}`;
    pillLink.click();
  }

  function onEraChange(event: Event) {
    const index = (event as CustomEvent<{ index?: number }>).detail?.index;
    if (typeof index !== "number" || !eraOf(index)) return;
    const pinned = sel.source === "tap" && st.active >= 0 ? model.pieces[st.active] : null;
    if (st.active >= 0 && model.pieces[st.active].era !== index) {
      st.active = -1;
      sel.source = null;
      sel.anchor = null;
      st.hoverEra = -1;
    }
    st.focusEra = index;
    if (!pinned || pinned.era !== index) showPill(null, index);
    invalidate();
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

  function resetView() {
    clearSelection();
    cam.zoomTarget = 1;
    cam.panTarget = 0;
    setOrbit(DEFAULT_YAW, DEFAULT_PITCH);
  }

  function syncViewDirty() {
    const yawOff = Math.abs(Math.atan2(Math.sin(view.yaw - DEFAULT_YAW), Math.cos(view.yaw - DEFAULT_YAW)));
    const changed =
      yawOff > 0.03 ||
      Math.abs(view.pitch - DEFAULT_PITCH) > 0.03 ||
      Math.abs(cam.zoomTarget - 1) > 0.01 ||
      sel.source === "tap" ||
      st.focusEra >= 0;
    const flag = changed && st.introT < 0 ? "true" : "false";
    if (slot.dataset.viewDirty !== flag) slot.dataset.viewDirty = flag;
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
    // A stage focused from the keyboard keeps matching :focus-visible when it is then
    // clicked; flag pointer use so the ring goes until the keyboard is used again.
    surface.dataset.pointer = "true";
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
  }

  function onMove(e: PointerEvent) {
    if (!ptr.map.has(e.pointerId)) {
      if (e.pointerType !== "touch") onHover(e);
      return;
    }
    ptr.map.set(e.pointerId, [e.clientX, e.clientY]);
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
      clearSelection();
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
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), local(e)[1]);
  }

  function onKey(e: KeyboardEvent) {
    delete surface.dataset.pointer;
    let used = true;
    if (e.key === "ArrowLeft") cam.yawVel = -2.2;
    else if (e.key === "ArrowRight") cam.yawVel = 2.2;
    else if (e.key === "ArrowUp") cam.pitchVel = 1.6;
    else if (e.key === "ArrowDown") cam.pitchVel = -1.6;
    else if (e.key === "+" || e.key === "=") zoomBy(1.15, null);
    else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.15, null);
    else if (e.key === "Enter" && st.focusEra >= 0) openTimeline(st.focusEra);
    else if (e.key === "Escape") clearSelection();
    else if (e.key === "0") resetView();
    else used = false;
    if (!used) return;
    e.preventDefault();
    slot.dataset.hint = "off";
    if (e.key.startsWith("Arrow")) {
      cam.anim = null;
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
  surface.addEventListener("blur", () => delete surface.dataset.pointer, { signal });
  // The loop is stopped while idle: repaint when the tab or a cached page comes back,
  // in case the browser dropped the canvas backing store meanwhile.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") invalidate();
  }, { signal });
  window.addEventListener("pageshow", () => invalidate(), { signal });
  resetBtn?.addEventListener("click", resetView, { signal });
  window.addEventListener("home:era-change", onEraChange, { signal });

  const resizeObserver = new ResizeObserver(() => {
    measure();
    invalidate();
  });
  resizeObserver.observe(slot);

  // ------------------------------------------------------------- public API
  const byId = (id: string) => model.pieces.findIndex((p) => p.id === id);

  const api: HeroApi = {
    getStats: () => ({
      renderer: renderer?.kind ?? "pending",
      state: raf ? "active" : "idle",
      rafActive: raf !== 0,
      framesRendered: frames,
      drawCalls: renderer?.info.calls ?? 0,
      triangles: renderer?.info.triangles ?? 0,
      dpr: DPR,
      size: [W, H],
      pieces: model.report.pieces,
      bricks: model.report.bricks,
      plates: model.report.plates,
      studs: model.report.studs,
      layoutErrors: model.report.errors,
      physicsViolations: st.violations,
      minClearanceWhileSliding: Number.isFinite(st.minClearWhileSliding) ? +st.minClearWhileSliding.toFixed(4) : null,
      gates: { studHeight: STUD_HEIGHT, hardGate: STUD_CLEARANCE, slideGate: SLIDE_GATE, lift: LIFT },
      activePiece: st.active >= 0 ? model.pieces[st.active].id : null,
      selection: sel.source,
      focusEra: st.focusEra,
      orbit: { yaw: +((view.yaw * 180) / Math.PI).toFixed(2), pitch: +((view.pitch * 180) / Math.PI).toFixed(2), zoom: +view.zoom.toFixed(3) },
      meta: renderer?.meta ?? {},
    }),
    focusEra: (index) => {
      if (index < 0 || !eraOf(index)) clearSelection();
      else onEraChange(new CustomEvent("home:era-change", { detail: { index } }));
    },
    selectPiece: (id) => {
      if (id === null) {
        clearSelection();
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
      setOrbit((yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180);
    },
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
    pieceIds: () => model.pieces.map((p) => p.id),
  };
  window.HOME_HERO_LEGO = api;

  // ------------------------------------------------------------------- start
  slot.dataset.renderer = "pending";
  slot.dataset.state = "idle";
  slot.dataset.viewDirty = "false";

  void (async () => {
    // Give the label font a moment so the first paint already uses it.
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
      controller.abort();
      resizeObserver.disconnect();
      if (renderer) {
        renderer.canvas.removeEventListener("webglcontextlost", onContextLost);
        renderer.destroy();
        renderer = null;
      }
      hidePill();
      if (window.HOME_HERO_LEGO === api) delete window.HOME_HERO_LEGO;
      delete slot.dataset.renderer;
      delete slot.dataset.state;
      delete slot.dataset.viewDirty;
      delete surface.dataset.pointer;
    },
  };
}
