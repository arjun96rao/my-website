/**
 * Remembers the sculpture theme (Reef or Tokyo) for the rest of the browser session, so
 * the timeline page and a later Home visit open in the theme the visitor picked.
 *
 * Storage can be missing or throw (private windows, blocked site data, the server):
 * every read falls back to null and every write is best effort.
 */
import { THEMES, type ThemeId } from "./lego3d/palettes";

const KEY = "site:lego-theme";

export function savedTheme(): ThemeId | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return value && Object.prototype.hasOwnProperty.call(THEMES, value) ? (value as ThemeId) : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme: ThemeId): void {
  try {
    sessionStorage.setItem(KEY, theme);
  } catch {
    // Best effort: the theme simply resets on the next page.
  }
}
