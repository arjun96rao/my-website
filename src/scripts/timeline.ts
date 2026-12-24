/**
 * The timeline page's behaviour. The page is complete, readable HTML without it; this
 * adds four things:
 *
 *  - the reading position: which beat is being read, shown on the spine, on the
 *    era's pinned dots and on its visual stage, and which era, shown on the era jump;
 *  - the era rule that stretches out as an era comes into view;
 *  - the drawer, a native `<dialog>` filled from the story markup each beat already carries;
 *  - the exhibit slots (`src/exhibits/registry.ts`), on the stage and in the drawer.
 *
 * It imports no copy: every word on the page comes from the HTML. Like every page
 * script behind the persistent shell, the module runs once per visit to the site and
 * mounts again on each `site:page-swap`.
 */
import { EXHIBITS, type ExhibitPlacement } from "../exhibits/registry";
import { PAGE_SWAP } from "../lib/navigation";

/** Where in the viewport a beat counts as "being read", from the top. */
const READING_LINE = 0.4;
/** Over the last stretch of the page the line slides down, so the final beats can be reached. */
const END_STRETCH = 0.6;
const END_LINE = 0.92;
/** How far under the title bar a chosen beat may slide before it is let go. */
const HOLD_SLACK_PX = 32;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

let teardown: AbortController | null = null;

function mount() {
  teardown?.abort();
  teardown = null;
  const root = document.querySelector<HTMLElement>("[data-tl]");
  if (!root) return;
  const controller = new AbortController();
  teardown = controller;
  const { signal } = controller;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  root.dataset.js = "";

  // ------------------------------------------------------------ exhibit slots
  /** Mounts the beat's exhibit into `host`, if it has one for this placement. */
  function mountExhibit(host: HTMLElement, beatId: string, placement: ExhibitPlacement, stop: AbortSignal, onReady: () => void) {
    const entry = Object.prototype.hasOwnProperty.call(EXHIBITS, beatId) ? EXHIBITS[beatId] : undefined;
    if (!entry || !entry.placements.includes(placement)) return;
    entry
      .load()
      .then((exhibit) => {
        if (stop.aborted) return;
        host.hidden = false;
        exhibit.mount(host, { beatId, placement, reducedMotion: reducedMotion.matches, signal: stop });
        onReady();
      })
      .catch((error) => {
        // A broken exhibit never takes the beat down with it: the icon stays.
        console.error(`[timeline] exhibit "${beatId}" failed`, error);
        host.hidden = true;
        host.replaceChildren();
      });
  }

  // --------------------------------------------------------- reading position
  const beats = [...root.querySelectorAll<HTMLElement>("[data-beat]")];
  let active: HTMLElement | null = null;
  let stageExhibit: AbortController | null = null;

  /** Marks one of an era's pinned parts (stage icon, dot) as the lit one. */
  function light(pin: Element, attribute: string, beatId: string) {
    for (const el of pin.querySelectorAll(`[${attribute}]`)) {
      el.toggleAttribute("data-on", el.getAttribute(attribute) === beatId);
    }
  }

  function setActive(beat: HTMLElement) {
    if (beat === active) return;
    active?.removeAttribute("data-active");
    active = beat;
    beat.setAttribute("data-active", "");

    stageExhibit?.abort();
    stageExhibit = null;

    // The closing beat stands outside the eras and has no pinned context.
    const era = beat.closest<HTMLElement>("[data-tl-era]");
    if (!era) return;
    light(era, "data-pin-icon", beat.id);
    light(era, "data-pin-dot", beat.id);
    const index = [...era.querySelectorAll("[data-beat]")].indexOf(beat);
    const count = era.querySelector("[data-pin-count]");
    if (count) count.textContent = String(index + 1).padStart(2, "0");

    const slot = era.querySelector<HTMLElement>("[data-tl-slot]");
    const host = slot?.querySelector<HTMLElement>("[data-exhibit-host]");
    // The stage only exists on wide screens: nothing is fetched for a slot that is not shown.
    if (!slot || !host || slot.offsetParent === null) return;
    const stop = new AbortController();
    stageExhibit = stop;
    stop.signal.addEventListener("abort", () => {
      host.hidden = true;
      host.replaceChildren();
      delete slot.dataset.exhibit;
    });
    mountExhibit(host, beat.id, "stage", stop.signal, () => {
      slot.dataset.exhibit = beat.id;
    });
  }

  /**
   * A beat the visitor chose (a link landed on it, or its story was opened) stays the
   * one being read while it sits where a link lands it: under the title bar and above
   * the reading line. A short beat would otherwise hand over to its neighbour at once.
   * It is judged by where the beat is, not by how far the page moved, so it holds
   * whether the browser jumps to the anchor before or after this script runs.
   */
  let held: HTMLElement | null = null;
  const barHeight = parseFloat(getComputedStyle(root).getPropertyValue("--bar-h")) || 0;

  function hold(beat: HTMLElement) {
    held = beat;
    setActive(beat);
  }

  // ------------------------------------------------------------------ era jump
  const eras = [...root.querySelectorAll<HTMLElement>("[data-tl-era]")];
  const jump = root.querySelector<HTMLElement>("[data-tl-jump]");
  const tabs = jump ? [...jump.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')] : [];
  let litEra: string | null = null;

  /**
   * Lights the tab of the era under the bar: the last era whose top has reached it.
   * Above the first era that is the first one; past the last era's end, none.
   */
  function lightEra() {
    if (!jump || !eras.length) return;
    const edge = jump.getBoundingClientRect().bottom + 1;
    let id = eras[0].id;
    for (const era of eras) {
      const box = era.getBoundingClientRect();
      if (box.top > edge) break;
      id = box.bottom > edge ? era.id : "";
    }
    if (id === litEra) return;
    litEra = id;
    for (const tab of tabs) {
      if (tab.hash === `#${id}`) tab.setAttribute("aria-current", "location");
      else tab.removeAttribute("aria-current");
    }
  }

  /** The last beat whose top has passed the reading line. */
  function readPosition() {
    lightEra();
    if (!beats.length) return;
    const viewport = window.innerHeight;
    const left = document.documentElement.scrollHeight - viewport - window.scrollY;
    const ending = clamp01(1 - left / (viewport * END_STRETCH));
    const line = viewport * (READING_LINE + (END_LINE - READING_LINE) * ending);
    if (held) {
      const top = held.getBoundingClientRect().top;
      if (top > barHeight - HOLD_SLACK_PX && top <= line) return;
      held = null;
    }
    let current = beats[0];
    for (const beat of beats) {
      if (beat.getBoundingClientRect().top > line) break;
      current = beat;
    }
    setActive(current);
  }

  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      readPosition();
    });
  };
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", schedule, { passive: true, signal });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    stageExhibit?.abort();
  });
  readPosition();

  // ------------------------------------------------------------------ era rule
  if ("IntersectionObserver" in window) {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          seen.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const era of eras) seen.observe(era);
    signal.addEventListener("abort", () => seen.disconnect());
  } else {
    for (const era of eras) era.classList.add("is-in");
  }

  // -------------------------------------------------------------- deep links
  /**
   * A link landed on a beat: wash it once in its era's hue. The client router moves
   * with `pushState`, which never sets `:target`, so the hash is read here instead.
   */
  function arrive() {
    let id = "";
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const target = id ? document.getElementById(id) : null;
    if (!target || !root!.contains(target) || !target.matches("[data-beat]")) return;
    target.classList.remove("is-arrived");
    // Restart the animation when the same beat is landed on twice.
    void target.offsetWidth;
    target.classList.add("is-arrived");
    hold(target);
  }
  window.addEventListener("hashchange", arrive, { signal });
  arrive();

  // -------------------------------------------------------------------- drawer
  const drawer = root.querySelector<HTMLDialogElement>("[data-tl-drawer]");
  const part = <T extends HTMLElement>(name: string) => drawer?.querySelector<T>(`[data-d-${name}]`) ?? null;
  const copies = (nodes: Iterable<Node>) => [...nodes].map((node) => node.cloneNode(true));
  let drawerExhibit: AbortController | null = null;

  function openStory(beat: HTMLElement) {
    const story = beat.querySelector<HTMLElement>("[data-tl-story]");
    if (!story) return;
    // No <dialog> in this browser: the story opens in place instead.
    if (!drawer || typeof drawer.showModal !== "function") {
      story.hidden = !story.hidden;
      return;
    }

    // The opened beat is the one being read, wherever the reading line happens to be.
    hold(beat);
    drawer.dataset.era = beat.dataset.eraId ?? "";
    const set = (name: string, nodes: Iterable<Node>) => part(name)?.replaceChildren(...copies(nodes));
    const text = (name: string, value: string | null | undefined) => {
      const el = part(name);
      if (el) el.textContent = value ?? "";
    };
    text("era", beat.dataset.eraTitle);
    text("title", beat.querySelector(".tl-title")?.textContent);
    text("hook", beat.querySelector(".tl-hook")?.textContent);
    set("icon", beat.querySelectorAll("[data-tl-open] > svg"));
    set("when", beat.querySelectorAll(".tl-when"));
    set("signals", beat.querySelectorAll(".tl-beat-main > .tl-signals"));
    set("story", story.querySelectorAll(".tl-facts"));
    const connects = story.querySelectorAll("[data-tl-connects]");
    set("connects", connects);
    const wrap = part("connects-wrap");
    if (wrap) wrap.hidden = connects.length === 0;

    drawer.showModal();
    const body = part("body");
    if (body) body.scrollTop = 0;

    const host = drawer.querySelector<HTMLElement>("[data-exhibit-host]");
    if (host) {
      const stop = new AbortController();
      drawerExhibit = stop;
      stop.signal.addEventListener("abort", () => {
        host.hidden = true;
        host.replaceChildren();
      });
      mountExhibit(host, beat.id, "drawer", stop.signal, () => {});
    }
  }

  root.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const opener = target?.closest("[data-tl-open]");
      const beat = opener?.closest<HTMLElement>("[data-beat]");
      if (beat) openStory(beat);
    },
    { signal },
  );

  if (drawer) {
    drawer.addEventListener(
      "click",
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        // Beside the panel, on the close button, or on a link to another beat: close.
        // A link then goes on to its beat by itself.
        if (target === drawer || target?.closest("[data-d-close]") || target?.closest('a[href^="#"]')) drawer.close();
      },
      { signal },
    );
    drawer.addEventListener(
      "close",
      () => {
        drawerExhibit?.abort();
        drawerExhibit = null;
      },
      { signal },
    );
    signal.addEventListener("abort", () => {
      drawerExhibit?.abort();
      if (drawer.open) drawer.close();
    });
  }
}

mount();
document.addEventListener(PAGE_SWAP, mount);
