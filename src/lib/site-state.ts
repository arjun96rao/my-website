/**
 * Cross-route UI continuity shared between Home and `/timeline/`.
 *
 * Keeps the active Reef/Tokyo palette and the scrubber's last `aR` tracker position
 * across client-side swaps so the bottom rail can smoothly glide from Home's resting
 * position (e.g. 1996 or a tapped brick's year) to 2026 (or a deep-linked beat).
 */
import { DEFAULT_THEME, THEMES, type ThemeId } from "./lego3d/palettes";

const THEME_KEY = "ar-site-theme";
const NORM_KEY = "ar-scrub-handoff-norm";

let memoryTheme: ThemeId | null = null;
let memoryHandoffNorm: number | null = null;

const isThemeId = (value: string | null | undefined): value is ThemeId =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(THEMES, value);

export function getSavedTheme(): ThemeId {
  if (memoryTheme) return memoryTheme;
  try {
    const stored = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(THEME_KEY) : null;
    if (isThemeId(stored)) {
      memoryTheme = stored;
      return stored;
    }
  } catch {
    // Storage unavailable (private mode / SSR).
  }
  return DEFAULT_THEME;
}

export function saveTheme(theme: ThemeId): void {
  if (!isThemeId(theme)) return;
  memoryTheme = theme;
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(THEME_KEY, theme);
  } catch {
    // Best effort.
  }
}

export function saveHandoffNorm(norm: number): void {
  if (!Number.isFinite(norm)) return;
  const clamped = norm < 0 ? 0 : norm > 1 ? 1 : norm;
  memoryHandoffNorm = clamped;
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(NORM_KEY, clamped.toFixed(4));
  } catch {
    // Best effort.
  }
}

/** Reads and clears the last departing scrubber position so an entry glide plays once. */
export function consumeHandoffNorm(): number | null {
  let value = memoryHandoffNorm;
  memoryHandoffNorm = null;
  try {
    if (typeof sessionStorage !== "undefined") {
      const raw = sessionStorage.getItem(NORM_KEY);
      sessionStorage.removeItem(NORM_KEY);
      if (value === null && raw !== null) {
        const parsed = Number.parseFloat(raw);
        if (Number.isFinite(parsed)) value = parsed;
      }
    }
  } catch {
    // Best effort.
  }
  if (value === null || !Number.isFinite(value)) return null;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
