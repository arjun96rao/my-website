/**
 * `/timeline/` behaviour. The page is complete static HTML (every beat, poster and drawer
 * is rendered at build time); this script only adds:
 *  - the active beat: the one crossing a thin band near the top third of the viewport
 *    lights its spine node and drives the sticky stage (era header, mini rail, poster);
 *  - arrival: `/timeline/#<beat>` (a double-tapped Home brick) focuses that beat and holds
 *    it until the visitor scrolls;
 *  - the drawer: one shared `<dialog>` filled from the beat's `<template>`;
 *  - the theme picked on Home (Reef / Tokyo) for this session;
 *  - exhibits from `src/exhibits/registry.ts` in the stage slot (none ship in V1).
 *
 * Like the Home hero, it mounts on every visit (the client router swaps `<main>` and fires
 * `PAGE_SWAP`) and tears everything down before the next mount.
 */
import { PAGE_SWAP } from "../lib/navigation";
import { DEFAULT_THEME } from "../lib/lego3d/palettes";
import { savedTheme } from "../lib/theme-memory";
import { EXHIBITS, type ExhibitHandle } from "../exhibits/registry";

/** Listeners, observers and the exhibit of the mounted page, ended together. */
let mounted: AbortController | null = null;

function mount() {
  mounted?.abort();
  mounted = null;

  const root = document.querySelector<HTMLElement>("[data-timeline]");
  if (!root) return;
  const controller = new AbortController();
  const { signal } = controller;
  mounted = controller;

  const theme = savedTheme() ?? DEFAULT_THEME;
  root.dataset.theme = theme;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const wide = window.matchMedia("(min-width: 1024px)");
  const coarse = window.matchMedia("(pointer: coarse)");

  const beats = Array.from(root.querySelectorAll<HTMLElement>("[data-beat]"));
  const sections = Array.from(root.querySelectorAll<HTMLElement>("[data-era-section]"));
  const byId = <T extends HTMLElement>(selector: string, key: string) =>
    new Map(Array.from(root.querySelectorAll<T>(selector)).map((el) => [el.dataset[key] ?? "", el]));
  const posters = byId<HTMLElement>("[data-poster]", "poster");
  const ticks = byId<HTMLElement>("[data-tick]", "tick");
  const dots = byId<HTMLElement>("[data-dot]", "dot");

  const stage = root.querySelector<HTMLElement>("[data-stage]");
  const stageEra = root.querySelector<HTMLElement>("[data-stage-era]");
  const stageRange = root.querySelector<HTMLElement>("[data-stage-range]");
  const exhibitHost = root.querySelector<HTMLElement>("[data-exhibit-host]");

  /** The exhibit in the stage slot, and the beat it belongs to (see `syncExhibit`). */
  let exhibit: ExhibitHandle | null = null;
  let exhibitFor = "";
  let exhibitToken = 0;

  // ------------------------------------------------------------- active beat
  let active: HTMLElement | null = null;

  function activate(beat: HTMLElement) {
    if (beat === active) return;
    const prev = active?.id ?? "";
    active?.classList.remove("is-active");
    posters.get(prev)?.classList.remove("is-active");
    ticks.get(prev)?.classList.remove("is-active");
    dots.get(prev)?.classList.remove("is-active");

    active = beat;
    const id = beat.id;
    const era = beat.dataset.era ?? "";
    beat.classList.add("is-active");
    posters.get(id)?.classList.add("is-active");
    ticks.get(id)?.classList.add("is-active");
    dots.get(id)?.classList.add("is-active");

    if (stage && stage.dataset.era !== era) {
      stage.dataset.era = era;
      const section = beat.closest<HTMLElement>("[data-era-section]");
      if (stageEra) stageEra.textContent = section?.dataset.eraTitle ?? "";
      if (stageRange) stageRange.textContent = section?.dataset.eraRange ?? "";
    }
    void syncExhibit(id, era);
  }

  /** After an arrival, the arrived beat holds until the visitor moves the page themselves. */
  let held = false;
  const release = () => {
    held = false;
  };
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"] as const) {
    window.addEventListener(type, release, { passive: true, signal });
  }

  // A thin band at ~40% of the viewport: the beat crossing it is the one being read.
  const beatObserver = new IntersectionObserver(
    (entries) => {
      if (held) return;
      for (const entry of entries) {
        if (entry.isIntersecting) activate(entry.target as HTMLElement);
      }
    },
    { rootMargin: "-38% 0px -58% 0px" },
  );
  for (const beat of beats) beatObserver.observe(beat);

  // The rule under an era header stretches in the first time the era comes into view.
  const eraObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-entered");
        eraObserver.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  for (const section of sections) eraObserver.observe(section);

  signal.addEventListener(
    "abort",
    () => {
      beatObserver.disconnect();
      eraObserver.disconnect();
    },
    { once: true },
  );

  // ------------------------------------------------------------------ arrival
  function arrive() {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target || !root!.contains(target)) return;
    const beat = target.matches("[data-beat]") ? target : target.querySelector<HTMLElement>("[data-beat]");
    if (!beat) return;
    held = true;
    activate(beat);
    if (target !== beat) return;
    // Replay the arrival pulse even when the same beat is targeted twice.
    beat.classList.remove("is-arrived");
    void beat.offsetWidth;
    beat.classList.add("is-arrived");
  }

  if (beats[0]) activate(beats[0]);
  arrive();
  window.addEventListener("hashchange", arrive, { signal });

  // ----------------------------------------------------------------- exhibits
  async function syncExhibit(beatId: string, eraId: string) {
    if (exhibitFor === beatId) return;
    exhibitFor = beatId;
    const token = ++exhibitToken;
    exhibit?.destroy();
    exhibit = null;
    if (!exhibitHost) return;
    exhibitHost.hidden = true;
    exhibitHost.replaceChildren();
    stage?.removeAttribute("data-exhibit-live");

    const exhibitId = posters.get(beatId)?.dataset.exhibit;
    const load = exhibitId ? EXHIBITS[exhibitId] : undefined;
    // The stage only exists on wide screens; exhibits never load where it is hidden.
    if (!load || !wide.matches) return;
    try {
      const module = await load();
      if (token !== exhibitToken || signal.aborted) return;
      exhibitHost.hidden = false;
      stage?.setAttribute("data-exhibit-live", "");
      exhibit = module.mount(exhibitHost, {
        beatId,
        eraId,
        theme,
        reducedMotion: reducedMotion.matches,
      });
    } catch (error) {
      console.error("[timeline] exhibit failed:", error);
    }
  }

  signal.addEventListener(
    "abort",
    () => {
      exhibitToken++;
      exhibit?.destroy();
      exhibit = null;
    },
    { once: true },
  );

  // ------------------------------------------------------------------- drawer
  const dialog = root.querySelector<HTMLDialogElement>("[data-drawer-dialog]");
  const drawerBody = dialog?.querySelector<HTMLElement>("[data-drawer-body]") ?? null;
  const drawerTitle = dialog?.querySelector<HTMLElement>("[data-drawer-title]") ?? null;
  const drawerEra = dialog?.querySelector<HTMLElement>("[data-drawer-era]") ?? null;
  const drawerWhen = dialog?.querySelector<HTMLElement>("[data-drawer-when]") ?? null;

  const unlockScroll = () => {
    document.documentElement.style.removeProperty("overflow");
  };

  function openDrawer(id: string) {
    const beat = document.getElementById(id);
    const template = beat?.querySelector<HTMLTemplateElement>("template[data-drawer]");
    if (!dialog || !drawerBody || !beat || !template || typeof dialog.showModal !== "function") return;
    const section = beat.closest<HTMLElement>("[data-era-section]");
    dialog.dataset.era = beat.dataset.era ?? "";
    if (drawerTitle) drawerTitle.textContent = beat.querySelector("h3")?.textContent ?? "";
    if (drawerEra) drawerEra.textContent = section?.dataset.eraTitle ?? "";
    if (drawerWhen) drawerWhen.textContent = beat.querySelector("[data-when]")?.textContent ?? "";
    drawerBody.replaceChildren(template.content.cloneNode(true));
    drawerBody.scrollTop = 0;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
  }

  dialog?.addEventListener(
    "close",
    () => {
      unlockScroll();
      drawerBody?.replaceChildren();
    },
    { signal },
  );
  // A click on the dimmed backdrop lands on the dialog itself: close.
  dialog?.addEventListener(
    "click",
    (event) => {
      if (event.target === dialog) dialog.close();
    },
    { signal },
  );
  dialog?.querySelector("[data-drawer-close]")?.addEventListener("click", () => dialog.close(), { signal });

  signal.addEventListener(
    "abort",
    () => {
      if (dialog?.open) dialog.close();
      unlockScroll();
    },
    { once: true },
  );

  // ---------------------------------------------------------- glyph tooltips
  // A takeaway shows its glyph only; a tap on a touch screen names the kind briefly
  // (a pointer gets the native tooltip from `title`).
  let tip: HTMLElement | null = null;
  let tipTimer = 0;
  const hideTip = () => tip?.classList.remove("is-on");

  function showTip(glyph: HTMLElement) {
    if (!coarse.matches) return;
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "tl-tip";
      tip.setAttribute("aria-hidden", "true");
      root!.append(tip);
    }
    tip.textContent = glyph.dataset.noun ?? "";
    const rect = glyph.getBoundingClientRect();
    tip.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    tip.style.top = `${Math.round(rect.top)}px`;
    tip.classList.add("is-on");
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(hideTip, 1600);
  }

  window.addEventListener("scroll", hideTip, { passive: true, signal });
  signal.addEventListener(
    "abort",
    () => {
      window.clearTimeout(tipTimer);
      tip?.remove();
    },
    { once: true },
  );

  root.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const opener = target?.closest<HTMLElement>("[data-open]");
      if (opener?.dataset.open) {
        openDrawer(opener.dataset.open);
        return;
      }
      const glyph = target?.closest<HTMLElement>("[data-noun]");
      if (glyph) showTip(glyph);
    },
    { signal },
  );

  root.dataset.ready = "";
}

mount();
document.addEventListener(PAGE_SWAP, mount);
