import type { Rgb } from "./color";

/** Orbit camera state shared by both renderers. */
export interface ViewState {
  yaw: number;
  pitch: number;
  zoom: number;
  /** Vertical shift of the orbit target, so a zoom can stay on what the pointer is over. */
  pan: number;
  /** Pixels of the stage kept clear of the sculpture (the hint lives at the bottom). */
  insetTop: number;
  insetBottom: number;
  /** 0..1 progress of an exploded view (its rise and its spread): the fit makes room for it. */
  rise: number;
  spread: number;
  /** Blueprint tier currently spreading laterally (-1 when none) and its extra silhouette radius. */
  layerTier: number;
  layerGrow: number;
}

export interface Ray {
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
}

/**
 * Live colours of the sculpture. The per-piece arrays are rewritten in place while a
 * theme change crossfades, so no renderer ever rebuilds anything for it.
 */
export interface Palette {
  /** Per piece × 3 (sRGB 0..1): glass body, luminous edge, and the ink of its face label. */
  readonly body: Float32Array;
  readonly edge: Float32Array;
  readonly ink: Float32Array;
  /** Per piece: opacity multiplier (structural bricks are a little quieter). */
  readonly quiet: Float32Array;
  /** Per-theme wall opacity lift (+0.15 Reef, +0.10 Tokyo), crossfaded smoothly with theme. */
  opacityBoost: number;
  /** Bumped every time the arrays change. */
  version: number;
  /** Cool navy behind a title: the frosted text face. */
  readonly frost: Rgb;
  readonly floor: Rgb;
}

export interface RendererInfo {
  calls: number;
  triangles: number;
}

export interface HeroRenderer {
  readonly kind: "webgl" | "canvas2d";
  /** Lowest and highest camera pitch (radians) this renderer can draw. */
  readonly pitchRange: readonly [number, number];
  readonly canvas: HTMLCanvasElement;
  readonly info: RendererInfo;
  readonly meta: Record<string, string | number>;
  resize(width: number, height: number, dpr: number): void;
  render(view: ViewState): void;
  /** Ray through a stage pixel, for picking; `at` casts it with an earlier camera. */
  rayAt(x: number, y: number, at?: ViewState): Ray;
  /** Stage pixel of a world point. */
  project(x: number, y: number, z: number): [number, number];
  repaintLabels(): void;
  destroy(): void;
}
