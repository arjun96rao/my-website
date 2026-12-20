/**
 * Zero-allocation shared state channel between TimelineScrubber and HeroLego3D.
 *
 * Writing numeric fields here and waking the hero's on-demand rAF loop avoids
 * dispatching per-pixel DOM CustomEvents at 60-240 Hz while letting the hero
 * coalesce pointer updates naturally once per animation frame.
 */
export interface ScrubChannel {
  /** Monotonic counter bumped only when the active era or open factor changes. */
  seq: number;
  /** Primary era index in `TIMELINE_ERAS` for the active group, or -1 in pre-era. */
  era: number;
  /** Normalized 0..1 lateral-spread target for the active era's layer. */
  open: number;
  /** Wakes the hero's on-demand render loop; registered by `mountHero()`. */
  wake: (() => void) | null;
}

export const scrubChannel: ScrubChannel = {
  seq: 0,
  era: -1,
  open: 0,
  wake: null,
};

/** Publishes a new `(era, open)` target and wakes the hero only if it changed. */
export function publishScrub(era: number, open: number): void {
  const clamped = open < 0 ? 0 : open > 1 ? 1 : open;
  if (era === scrubChannel.era && Math.abs(clamped - scrubChannel.open) < 1e-4) return;
  scrubChannel.era = era;
  scrubChannel.open = clamped;
  scrubChannel.seq++;
  scrubChannel.wake?.();
}
