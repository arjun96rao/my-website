/**
 * Interactive exhibits that can take over a beat's visual slot on `/timeline/`.
 *
 * Contract for an exhibit module (Track 2 plugs in here; V1 ships none, so every slot
 * shows its static poster):
 *  - Register it below under the `exhibitId` its beat names in `timeline-beats.ts`.
 *  - The loader is a dynamic import, so nothing downloads until the beat is in view.
 *  - `mount` draws into `host` (already sized by the page) and returns a handle. The
 *    page calls `destroy` when the beat leaves the stage or the page is swapped, and
 *    `suspend` / `resume` while it is hidden; `setTheme` follows Reef / Tokyo.
 *  - Respect `reducedMotion`: settle to a still frame instead of auto-playing.
 *  - Never name a customer company and never read `docs/`.
 */
import type { ThemeId } from "../lib/lego3d/palettes";

export interface ExhibitContext {
  readonly beatId: string;
  readonly eraId: string;
  readonly theme: ThemeId;
  readonly reducedMotion: boolean;
}

export interface ExhibitHandle {
  destroy(): void;
  suspend?(): void;
  resume?(): void;
  setTheme?(theme: ThemeId): void;
}

export interface ExhibitModule {
  mount(host: HTMLElement, context: ExhibitContext): ExhibitHandle;
}

export const EXHIBITS: Readonly<Record<string, () => Promise<ExhibitModule>>> = {
  // Example: "cerner-hadoop": () => import("./cerner-hadoop"),
};
