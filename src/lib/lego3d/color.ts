/** Small sRGB helpers shared by both renderers (channels are 0..1 display values). */
export type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean;
  const n = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n) || full.length < 6) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scale(a: Rgb, k: number): Rgb {
  return [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)];
}

/** WCAG relative luminance. */
export function luminance(c: Rgb): number {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

export function toCss(c: Rgb, alpha = 1): string {
  const ch = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return alpha >= 1
    ? `rgb(${ch(c[0])},${ch(c[1])},${ch(c[2])})`
    : `rgba(${ch(c[0])},${ch(c[1])},${ch(c[2])},${alpha.toFixed(3)})`;
}
