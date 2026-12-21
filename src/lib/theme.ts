/**
 * The visitor's colour theme, for the whole site and across visits.
 *
 * The theme is picked on the Home sculpture (its settings pop-up) and colours every
 * era-coded surface: the sculpture, the Home scrubber and the timeline page. It is
 * kept in `localStorage`, so it holds across pages, reloads, new tabs and return
 * visits. With storage blocked (a private window, a strict browser) the site simply
 * runs on `DEFAULT_THEME`.
 *
 * `/timeline/` applies the stored theme with a tiny inline script before its first
 * paint, so that script reads `THEME_STORAGE_KEY` and `THEME_IDS` at build time.
 */
import { DEFAULT_THEME, THEMES, type ThemeId } from "./lego3d/palettes";

export const THEME_STORAGE_KEY = "site:theme";

export const THEME_IDS = Object.keys(THEMES) as readonly ThemeId[];

const isThemeId = (value: unknown): value is ThemeId =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(THEMES, value);

/** The stored theme, or the default when nothing valid is stored. */
export function readSiteTheme(): ThemeId {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    if (isThemeId(stored)) return stored;
  } catch {
    // Storage is blocked: fall through to the default.
  }
  return DEFAULT_THEME;
}

export function writeSiteTheme(theme: ThemeId): void {
  if (!isThemeId(theme)) return;
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is blocked or full: the theme still holds for this page.
  }
}
