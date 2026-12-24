/**
 * Exhibits: the interactive or animated visuals that can stand in a story beat's
 * visual slot on `/timeline/`. V1 ships none: every beat shows its contextual icon.
 * This file is the whole contract for adding one, and the page needs no change for it.
 *
 * To add an exhibit
 *  1. Write a module under `src/exhibits/` that exports `mount(host, context)`.
 *  2. Register it below under the beat's id (`TIMELINE_BEATS[].id`), with a dynamic
 *     `import()` so it is only fetched when its beat is reached.
 *
 * The slot
 *  - `stage`: the pinned visual stage of the beat's era, 4 : 3, shown on wide screens
 *    while that beat is the one being read. The beat's icon gives way to the exhibit.
 *  - `drawer`: the top of the beat's drawer, 16 : 10, on every screen size.
 *  The host element has a fixed aspect ratio and clips nothing by itself: fill it
 *  (`width: 100%; height: 100%`), size from it (a `ResizeObserver` or container units),
 *  and never give it a pixel size, so nothing shifts or gets cut off.
 *
 * What an exhibit must do
 *  - Take its colours from the CSS variables the host inherits: `--era` (the era's
 *    hue), `--era-bright`, `--era-glow` and `--era-rest`, over `--navy`. They follow
 *    the visitor's theme, so never hard-code an era colour.
 *  - Stop everything (frames, timers, listeners, WebGL contexts) when
 *    `context.signal` aborts: the visitor moved to another beat, closed the drawer or
 *    left the page. The host is emptied right after.
 *  - Start still, and stay still, when `context.reducedMotion` is true.
 *  - Carry only curated copy: never import from `docs/`, never name an AmbyTech customer.
 */
export type ExhibitPlacement = "stage" | "drawer";

export interface ExhibitContext {
  /** The beat the exhibit is mounted for (`TIMELINE_BEATS[].id`). */
  readonly beatId: string;
  readonly placement: ExhibitPlacement;
  /** The visitor asked for reduced motion when the exhibit was mounted. */
  readonly reducedMotion: boolean;
  /** Aborts when the exhibit has to stop and let go of everything it holds. */
  readonly signal: AbortSignal;
}

export interface ExhibitModule {
  mount(host: HTMLElement, context: ExhibitContext): void;
}

export interface ExhibitEntry {
  /** Where the exhibit may stand. */
  readonly placements: readonly ExhibitPlacement[];
  readonly load: () => Promise<ExhibitModule>;
}

/**
 * Beat id → exhibit. Example:
 *
 *   "cerner-hadoop": { placements: ["stage", "drawer"], load: () => import("./hadoop-bottleneck") },
 */
export const EXHIBITS: Readonly<Record<string, ExhibitEntry>> = {};
