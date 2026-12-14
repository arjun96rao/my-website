import type { Rgb } from "./color";

/** Orbit camera state shared by both renderers. */
export interface ViewState {
  yaw: number;
  pitch: number;
  zoom: number;
  /** Vertical shift of the orbit target, so a zoom can stay on what the pointer is over. */
  pan: number;
  /** Pixels of the stage kept clear of the sculpture (pill and hint live at the bottom). */
  insetTop: number;
  insetBottom: number;
}

export interface Ray {
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
}

/** Colours resolved once per mount (design tokens first, blueprint values as fallback). */
export interface Palette {
  /** Per piece: body colour and the slightly brighter edge of the same hue. */
  readonly body: Rgb[];
  readonly edge: Rgb[];
  /** Per piece: 1 when the label ink is dark (light bricks), 0 when it is light. */
  readonly inkDark: number[];
  readonly inkLight: Rgb;
  readonly inkNavy: Rgb;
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
