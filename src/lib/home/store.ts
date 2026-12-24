/**
 * The one Home state shared by the timeline scrubber and the 3D hero.
 *
 * Both components subscribe to the same store and render from it; neither talks to
 * the other. A change therefore has exactly one path (action → state → subscribers),
 * so nothing can echo, and the two views cannot disagree about the era in focus.
 *
 * Invariants the actions keep:
 *  - the level of `focusEra` is the level under the thumb (`norm`);
 *  - `pinnedBrick` is a brick of the level in focus, or any brick in an exploded view;
 *  - an era in focus and an exploded view never hold together;
 *  - `nearMoment` is only set while the rail is being dragged;
 *  - while one side holds the gesture lease (`driver`), the other side's actions on
 *    focus, pin, thumb and explode are refused, so a tap on the stage cannot move the
 *    thumb out from under a finger on the rail, and the other way round.
 *
 * A store belongs to one Home shell element. A client-side navigation builds a new
 * shell, hence a new store: no state survives in the module between visits. The one
 * thing that outlives a shell is the colour theme, which is the visitor's choice for
 * the whole site: a new store starts from the stored theme and `setTheme` stores it
 * (`src/lib/theme.ts`), so the timeline page and the next visit wear the same colours.
 */
import { normToYear, yearToNorm } from "../../data/timeline";
import { THEMES, type ThemeId } from "../lego3d/palettes";
import { readSiteTheme, writeSiteTheme } from "../theme";
import { eraForYear, eraHomeNorm, levelOfEra, momentNearYear } from "./topology";

/** Who is holding a pointer gesture: the rail, the stage, or nobody. */
export type HomeDriver = "none" | "scrubber" | "stage";
/** A side that asks for a change. */
export type HomeActor = Exclude<HomeDriver, "none">;
/** `landing` and `rebuilding` are the two animations during which the sculpture is not standing. */
export type HomePhase = "booting" | "landing" | "ready" | "rebuilding";

export interface HomeState {
  readonly phase: HomePhase;
  /** Era in focus, or -1 for the full-stack base view. Alone decides what is lit and what is dimmed. */
  readonly focusEra: number;
  /** Piece index of the brick that is lifted and slid out, or -1. Never a build plate. */
  readonly pinnedBrick: number;
  /** Piece index of the brick under the pointer, or -1. Glow only: it never takes the focus. */
  readonly hoverBrick: number;
  /** Index into `TIMELINE_MOMENTS` of the moment the dragged thumb is next to, or -1. */
  readonly nearMoment: number;
  /** Thumb position on the rail, 0..1. */
  readonly norm: number;
  readonly exploded: boolean;
  readonly theme: ThemeId;
  readonly autoRotate: boolean;
  readonly driver: HomeDriver;
}

export type HomeListener = (state: HomeState, prev: HomeState) => void;

export interface HomeStore {
  get(): HomeState;
  /** Calls `listener` after every change; the subscription ends with `signal`. */
  subscribe(listener: HomeListener, signal: AbortSignal): void;
  /** Takes the gesture lease; false while the other side holds it. */
  acquire(who: HomeActor): boolean;
  release(who: HomeActor): void;

  // Each action below answers whether it was allowed (not whether anything changed).
  /** The thumb moves to `norm`: the era under it takes the focus. */
  scrub(norm: number, by: HomeActor): boolean;
  /** Focuses an era at its resting thumb position; -1 is the full-stack base view. `unpin` lets go of any brick. */
  focusEra(era: number, by: HomeActor, unpin?: boolean): boolean;
  /** Pins a brick of `era`; `year` is its moment on the rail, or null for the start of the era. */
  pinBrick(brick: number, era: number, year: number | null, by: HomeActor): boolean;
  unpin(by: HomeActor): boolean;
  /** One step back: lets go of the pinned brick, else leaves the era for the base view. */
  stepBack(by: HomeActor): boolean;
  setExploded(on: boolean, by: HomeActor): boolean;
  /** Clears what a rebuild cannot keep (explode, pin). False while the sculpture is not built yet or already lifting off. */
  beginRebuild(by: HomeActor): boolean;

  hover(brick: number): void;
  setPhase(phase: HomePhase): void;
  setTheme(theme: ThemeId): void;
  setAutoRotate(on: boolean): void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createHomeStore(): HomeStore {
  let state: HomeState = {
    phase: "booting",
    focusEra: -1,
    pinnedBrick: -1,
    hoverBrick: -1,
    nearMoment: -1,
    norm: 0,
    exploded: false,
    theme: readSiteTheme(),
    autoRotate: true,
    driver: "none",
  };
  /** The last state the listeners were told about. */
  let told = state;
  let telling = false;
  const listeners = new Set<HomeListener>();

  function commit(patch: Partial<HomeState>) {
    let changed = false;
    for (const key in patch) {
      if (patch[key as keyof HomeState] !== state[key as keyof HomeState]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, ...patch };
    // A listener that acts on the store does not recurse: the running loop tells everyone the newest state.
    if (telling) return;
    telling = true;
    try {
      while (told !== state) {
        const prev = told;
        told = state;
        for (const listener of listeners) {
          // One side failing must not leave the other side a state behind.
          try {
            listener(told, prev);
          } catch (error) {
            console.error(error);
          }
        }
      }
    } finally {
      telling = false;
    }
  }

  const free = (by: HomeActor) => state.driver === "none" || state.driver === by;

  return {
    get: () => state,
    subscribe(listener, signal) {
      if (signal.aborted) return;
      listeners.add(listener);
      signal.addEventListener("abort", () => listeners.delete(listener), { once: true });
    },
    acquire(who) {
      if (!free(who)) return false;
      commit({ driver: who });
      return true;
    },
    release(who) {
      if (state.driver === who) commit({ driver: "none", nearMoment: -1 });
    },

    scrub(norm, by) {
      if (!free(by)) return false;
      const next = clamp01(norm);
      const year = normToYear(next);
      const era = eraForYear(year);
      commit({
        norm: next,
        focusEra: era,
        // A pinned brick stays out while the thumb stays on its level.
        pinnedBrick: levelOfEra(era) === levelOfEra(state.focusEra) ? state.pinnedBrick : -1,
        nearMoment: state.driver === "scrubber" ? momentNearYear(year) : -1,
        exploded: era >= 0 ? false : state.exploded,
      });
      return true;
    },
    focusEra(era, by, unpin = false) {
      if (!free(by)) return false;
      const keep = !unpin && era >= 0 && levelOfEra(era) === levelOfEra(state.focusEra);
      commit({
        focusEra: era,
        norm: eraHomeNorm(era),
        pinnedBrick: keep ? state.pinnedBrick : -1,
        nearMoment: -1,
        exploded: era >= 0 ? false : state.exploded,
      });
      return true;
    },
    pinBrick(brick, era, year, by) {
      if (!free(by)) return false;
      // In an exploded view a tap only picks the brick out: the view holds.
      if (state.exploded) commit({ pinnedBrick: brick });
      else commit({ pinnedBrick: brick, focusEra: era, norm: year === null ? eraHomeNorm(era) : yearToNorm(year), nearMoment: -1 });
      return true;
    },
    unpin(by) {
      if (!free(by)) return false;
      commit({ pinnedBrick: -1 });
      return true;
    },
    stepBack(by) {
      if (!free(by)) return false;
      if (state.pinnedBrick >= 0) commit({ pinnedBrick: -1 });
      else if (state.focusEra >= 0) commit({ focusEra: -1, norm: 0, nearMoment: -1 });
      return true;
    },
    setExploded(on, by) {
      // The sculpture explodes from rest only: never while it is landing or lifting off.
      if (!free(by) || state.phase !== "ready") return false;
      if (on === state.exploded) return true;
      // The exploded view belongs to the full-stack base view.
      if (on) commit({ exploded: true, pinnedBrick: -1, focusEra: -1, norm: state.focusEra >= 0 ? 0 : state.norm, nearMoment: -1 });
      else commit({ exploded: false, pinnedBrick: -1 });
      return true;
    },
    beginRebuild(by) {
      if (!free(by) || state.phase === "booting" || state.phase === "rebuilding") return false;
      commit({ exploded: false, pinnedBrick: -1 });
      return true;
    },

    hover(brick) {
      commit({ hoverBrick: brick });
    },
    setPhase(phase) {
      commit({ phase });
    },
    setTheme(theme) {
      if (!Object.prototype.hasOwnProperty.call(THEMES, theme)) return;
      writeSiteTheme(theme);
      commit({ theme });
    },
    setAutoRotate(on) {
      commit({ autoRotate: on });
    },
  };
}

const stores = new WeakMap<Element, HomeStore>();

/**
 * The store of the Home shell that holds `element`. Both components resolve it from
 * their own markup, so they share one instance without either mounting first, and a
 * shell that leaves the page takes its store with it.
 */
export function homeStoreFor(element: Element): HomeStore {
  const shell = element.closest(".home-shell") ?? element;
  let store = stores.get(shell);
  if (!store) {
    store = createHomeStore();
    stores.set(shell, store);
  }
  return store;
}
