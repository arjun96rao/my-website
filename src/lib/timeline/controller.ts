/**
 * `/timeline/` interactive controller:
 *  - Sticky desktop split-field stage + collapsible mobile stage
 *  - Two-way sync between vertical scroll (2026 top → 2004 bottom) and the
 *    left-to-right 1996 → 2026 bottom rail (so dragging right→left scrolls down)
 *  - Smooth entry glide of the `aR` tracker from Home's departing norm to 2026
 *    (or to a deep-linked `#<era-or-beat>` year)
 *  - Tokyo Synth Glass / Bioluminescent Reef theme continuity with Home
 *  - 4-class tinted takeaway lens + interactive "Why?" Engine throughline lens
 *  - Sectioned slide-over deep-dive drawer with unclipped exhibit slot
 *  - Full teardown on `site:navigate-start` / `site:page-swap`
 */
import {
  TIMELINE_ERAS,
  TIMELINE_GROUPS,
  TIMELINE_MOMENTS,
  groupIndexForEra,
  normToYear,
  yearToNorm,
  type TimelineGroup,
} from "../../data/timeline";
import {
  SIGNAL_META,
  THROUGHLINE_META,
  TIMELINE_BEATS,
  TIMELINE_ERA_SECTIONS,
  getBeatById,
  type SignalKind,
  type ThroughlineId,
  type TimelineBeat,
} from "../../data/timeline-beats";
import {
  scrubberThemeColors,
  type ScrubberEraColors,
  type ThemeId,
} from "../lego3d/palettes";
import { NAVIGATE_START, PAGE_SWAP } from "../navigation";
import {
  consumeHandoffNorm,
  getSavedTheme,
  saveHandoffNorm,
  saveTheme,
} from "../site-state";
import { mountVisualSlot, type VisualModuleHandle } from "./visual-slot";

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

let activeCleanup: AbortController | null = null;

export function initTimelinePage(): void {
  activeCleanup?.abort();
  activeCleanup = null;

  const root = document.getElementById("timelinePage");
  if (!root) return;

  const controller = new AbortController();
  const { signal } = controller;
  activeCleanup = controller;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isReducedMotion = () => reducedMotionQuery.matches;

  // DOM references
  const beatEls = Array.from(root.querySelectorAll<HTMLElement>("[data-beat-id]"));
  const eraSections = Array.from(root.querySelectorAll<HTMLElement>("[data-era-section]"));
  const eraHeads = Array.from(root.querySelectorAll<HTMLElement>("[data-era-head]"));

  // Desktop sticky stage
  const stageEraTitle = root.querySelector<HTMLElement>("[data-stage-era-title]");
  const stageEraRange = root.querySelector<HTMLElement>("[data-stage-era-range]");
  const stageBeatTitle = root.querySelector<HTMLElement>("[data-stage-beat-title]");
  const stageViewport = root.querySelector<HTMLElement>("[data-stage-viewport]");
  const stagePanel = root.querySelector<HTMLElement>("[data-stage-panel]");

  // Mobile sticky era bar + collapsible stage
  const mobileBar = root.querySelector<HTMLElement>("[data-mobile-bar]");
  const mobileEraTitle = root.querySelector<HTMLElement>("[data-mobile-era-title]");
  const mobileEraRange = root.querySelector<HTMLElement>("[data-mobile-era-range]");
  const mobileStageToggle = root.querySelector<HTMLButtonElement>("[data-mobile-stage-toggle]");
  const mobileStageWrap = root.querySelector<HTMLElement>("[data-mobile-stage-wrap]");
  const mobileStageViewport = root.querySelector<HTMLElement>("[data-mobile-stage-viewport]");

  // Lenses & theme toggles
  const signalFilterBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-signal-filter]"));
  const throughlineBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-throughline-btn]"));
  const throughlineSummary = root.querySelector<HTMLElement>("[data-throughline-summary]");
  const themeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-tl-theme]"));

  // Drawer
  const drawerBackdrop = root.querySelector<HTMLElement>("[data-drawer-backdrop]");
  const drawerEl = root.querySelector<HTMLElement>("[data-drawer]");
  const drawerClose = root.querySelector<HTMLButtonElement>("[data-drawer-close]");
  const drawerEraLabel = root.querySelector<HTMLElement>("[data-drawer-era]");
  const drawerYearLabel = root.querySelector<HTMLElement>("[data-drawer-year]");
  const drawerTitle = root.querySelector<HTMLElement>("[data-drawer-title]");
  const drawerContext = root.querySelector<HTMLElement>("[data-drawer-context]");
  const drawerArch = root.querySelector<HTMLElement>("[data-drawer-arch]");
  const drawerOutcome = root.querySelector<HTMLElement>("[data-drawer-outcome]");
  const drawerHighlights = root.querySelector<HTMLElement>("[data-drawer-highlights]");
  const drawerSignals = root.querySelector<HTMLElement>("[data-drawer-signals]");
  const drawerExhibit = root.querySelector<HTMLElement>("[data-drawer-exhibit]");

  // Bottom proportional rail (1996 → 2026)
  const rail = document.getElementById("tlRail");
  const railTrack = document.getElementById("tlRailTrack");
  const railThumb = document.getElementById("tlRailThumb");
  const railEraSpan = document.getElementById("tlRailEraSpan");
  const railReadout = document.getElementById("tlRailReadout");
  const groupStems = rail ? Array.from(rail.querySelectorAll<HTMLElement>("[data-tl-group]")) : [];
  const momentStems = rail ? Array.from(rail.querySelectorAll<HTMLElement>("[data-tl-moment]")) : [];

  const beatMap = new Map<string, HTMLElement>();
  for (const el of beatEls) {
    const id = el.dataset.beatId;
    if (id) beatMap.set(id, el);
  }
  const eraMap = new Map<string, HTMLElement>();
  for (const el of eraSections) {
    const id = el.dataset.eraSection;
    if (id) eraMap.set(id, el);
  }

  let currentTheme: ThemeId = getSavedTheme();
  let palette: Readonly<Record<string, ScrubberEraColors>> = scrubberThemeColors(currentTheme);
  let activeBeatId = TIMELINE_BEATS[0]?.id ?? "";
  let activeEraId = TIMELINE_BEATS[0]?.eraId ?? "ambytech";
  let currentNorm = 1;
  let activeSignalFilter: SignalKind | null = null;
  let activeThroughline: ThroughlineId | null = null;

  let desktopVisual: VisualModuleHandle | null = null;
  let mobileVisual: VisualModuleHandle | null = null;
  let drawerVisual: VisualModuleHandle | null = null;
  let stageMountToken = 0;
  let drawerMountToken = 0;
  let lastTrigger: HTMLElement | null = null;
  let drawerBeatId: string | null = null;

  // Rail drag state
  let railDragging = false;
  let railPointerId: number | null = null;
  let railTrackLeft = 0;
  let railTrackWidth = 1;
  let shownGroup = -2;
  let shownNearMoment = -1;
  let glideTimeout = 0;

  const isMobileViewport = () => window.matchMedia("(max-width: 959px)").matches;

  function colorsFor(eraId: string): ScrubberEraColors {
    return (
      palette[eraId] ??
      palette.ambytech ?? {
        rest: "rgba(200, 150, 255, 0.5)",
        active: "#c896ff",
        bright: "#ecdaff",
        glow: "rgba(200, 150, 255, 0.55)",
        moment: "rgba(200, 150, 255, 0.72)",
      }
    );
  }

  // ------------------------------------------------------------------ Theme
  function applyRailSpanColors(group: TimelineGroup) {
    if (!railEraSpan) return;
    const first = colorsFor(group.eraIds[0]);
    if (group.eraIds.length > 1) {
      const second = colorsFor(group.eraIds[1]);
      const splitYear = TIMELINE_ERAS[group.eraIndices[1]].start;
      const spanL = yearToNorm(group.start);
      const spanR = yearToNorm(group.end);
      const splitPct = ((yearToNorm(splitYear) - spanL) / Math.max(1e-6, spanR - spanL)) * 100;
      railEraSpan.style.setProperty("--tl-span-c1", first.active);
      railEraSpan.style.setProperty("--tl-span-c2", first.bright);
      railEraSpan.style.setProperty("--tl-span-c3", second.active);
      railEraSpan.style.setProperty("--tl-span-c4", second.bright);
      railEraSpan.style.setProperty("--tl-span-s1", `${clamp(splitPct - 8, 5, 90).toFixed(1)}%`);
      railEraSpan.style.setProperty("--tl-span-s2", `${clamp(splitPct + 8, 10, 95).toFixed(1)}%`);
      railEraSpan.style.setProperty("--tl-span-glow-a", first.glow);
      railEraSpan.style.setProperty("--tl-span-glow-b", second.glow);
    } else {
      railEraSpan.style.setProperty("--tl-span-c1", first.active);
      railEraSpan.style.setProperty("--tl-span-c2", first.active);
      railEraSpan.style.setProperty("--tl-span-c3", first.bright);
      railEraSpan.style.setProperty("--tl-span-c4", first.bright);
      railEraSpan.style.setProperty("--tl-span-s1", "0%");
      railEraSpan.style.setProperty("--tl-span-s2", "100%");
      railEraSpan.style.setProperty("--tl-span-glow-a", first.glow);
      railEraSpan.style.setProperty("--tl-span-glow-b", "rgba(0, 0, 0, 0)");
    }
  }

  function applyTheme(next: ThemeId) {
    currentTheme = next;
    saveTheme(next);
    palette = scrubberThemeColors(next);
    root.dataset.theme = next;

    for (const btn of themeButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.tlTheme === next));
    }

    for (const section of eraSections) {
      const id = section.dataset.eraSection ?? "";
      const c = colorsFor(id);
      section.style.setProperty("--era-active", c.active);
      section.style.setProperty("--era-bright", c.bright);
      section.style.setProperty("--era-rest", c.rest);
      section.style.setProperty("--era-glow", c.glow);
    }

    for (const el of groupStems) {
      const c = colorsFor(el.dataset.eraId ?? "");
      el.style.setProperty("--stem-rest", c.rest);
      el.style.setProperty("--stem-active", c.active);
      el.style.setProperty("--stem-glow", c.glow);
    }
    for (const el of momentStems) {
      const c = colorsFor(el.dataset.eraId ?? "");
      el.style.setProperty("--moment-active", c.moment);
    }

    const activeColors = colorsFor(activeEraId);
    applyActiveEraTokens(activeColors);
    desktopVisual?.setTheme(next, activeColors);
    mobileVisual?.setTheme(next, activeColors);

    if (drawerBeatId && drawerEl) {
      const dBeat = getBeatById(drawerBeatId);
      if (dBeat) {
        const dc = colorsFor(dBeat.eraId);
        drawerEl.style.setProperty("--drawer-accent", dc.active);
        drawerEl.style.setProperty("--drawer-bright", dc.bright);
        drawerEl.style.setProperty("--drawer-glow", dc.glow);
        drawerVisual?.setTheme(next, dc);
      }
    }

    if (shownGroup >= 0 && TIMELINE_GROUPS[shownGroup]) {
      applyRailSpanColors(TIMELINE_GROUPS[shownGroup]);
    }
  }

  function applyActiveEraTokens(c: ScrubberEraColors) {
    if (stagePanel) {
      stagePanel.style.setProperty("--stage-accent", c.active);
      stagePanel.style.setProperty("--stage-bright", c.bright);
      stagePanel.style.setProperty("--stage-glow", c.glow);
    }
    if (mobileBar) {
      mobileBar.style.setProperty("--stage-accent", c.active);
      mobileBar.style.setProperty("--stage-bright", c.bright);
    }
    if (mobileStageWrap) {
      mobileStageWrap.style.setProperty("--stage-accent", c.active);
      mobileStageWrap.style.setProperty("--stage-bright", c.bright);
      mobileStageWrap.style.setProperty("--stage-glow", c.glow);
    }
  }

  // ------------------------------------------------------------------ Stage
  async function mountStageVisual(beat: TimelineBeat) {
    const token = ++stageMountToken;
    const c = colorsFor(beat.eraId);
    const reduced = isReducedMotion();

    desktopVisual?.onLeave();
    desktopVisual?.destroy();
    desktopVisual = null;
    mobileVisual?.onLeave();
    mobileVisual?.destroy();
    mobileVisual = null;

    if (stageViewport) {
      const handle = await mountVisualSlot({
        container: stageViewport,
        beat,
        theme: currentTheme,
        eraColors: c,
        reducedMotion: reduced,
        mode: "stage",
      });
      if (token !== stageMountToken || signal.aborted) {
        handle.destroy();
        return;
      }
      desktopVisual = handle;
      desktopVisual.onEnter();
    }

    if (mobileStageViewport) {
      const mHandle = await mountVisualSlot({
        container: mobileStageViewport,
        beat,
        theme: currentTheme,
        eraColors: c,
        reducedMotion: reduced,
        mode: "stage",
      });
      if (token !== stageMountToken || signal.aborted) {
        mHandle.destroy();
        return;
      }
      mobileVisual = mHandle;
      if (mobileStageWrap?.dataset.collapsed !== "true") {
        mobileVisual.onEnter();
      }
    }
  }

  function setActiveBeat(beat: TimelineBeat, forceVisual = false) {
    const changed = beat.id !== activeBeatId;
    activeBeatId = beat.id;
    activeEraId = beat.eraId;

    for (const el of beatEls) {
      el.dataset.active = el.dataset.beatId === beat.id ? "true" : "false";
    }

    const eraMeta = TIMELINE_ERA_SECTIONS.find((e) => e.id === beat.eraId);
    const c = colorsFor(beat.eraId);
    applyActiveEraTokens(c);

    if (eraMeta) {
      if (stageEraTitle) stageEraTitle.textContent = eraMeta.title;
      if (stageEraRange) stageEraRange.textContent = eraMeta.range;
      if (mobileEraTitle) mobileEraTitle.textContent = eraMeta.title;
      if (mobileEraRange) mobileEraRange.textContent = eraMeta.range;
    }
    if (stageBeatTitle) stageBeatTitle.textContent = beat.title;

    if (changed || forceVisual) {
      void mountStageVisual(beat);
    }
  }

  // ------------------------------------------------------------------ Rail
  function measureRailTrack() {
    if (!railTrack) return;
    const rect = railTrack.getBoundingClientRect();
    railTrackLeft = rect.left;
    railTrackWidth = Math.max(1, rect.width);
  }
  measureRailTrack();
  if (railTrack) {
    const ro = new ResizeObserver(measureRailTrack);
    ro.observe(railTrack);
    signal.addEventListener("abort", () => ro.disconnect(), { once: true });
  }

  function renderRail(norm: number, eraId: string, nearYear: number) {
    currentNorm = clamp(norm, 0, 1);
    if (railThumb) {
      railThumb.style.left = `${(currentNorm * 100).toFixed(3)}%`;
    }

    const eraIdx = TIMELINE_ERAS.findIndex((e) => e.id === eraId);
    const groupIdx = groupIndexForEra(eraIdx);
    const group = groupIdx >= 0 ? TIMELINE_GROUPS[groupIdx] : null;

    if (groupIdx !== shownGroup) {
      shownGroup = groupIdx;
      if (railEraSpan && group) {
        const spanL = yearToNorm(group.start) * 100;
        const spanR = yearToNorm(group.end) * 100;
        railEraSpan.style.left = `${spanL.toFixed(3)}%`;
        railEraSpan.style.width = `${Math.max(1.5, spanR - spanL).toFixed(3)}%`;
        applyRailSpanColors(group);
      }
      groupStems.forEach((el, i) => el.classList.toggle("is-active", i === groupIdx));
      momentStems.forEach((el) =>
        el.classList.toggle("in-era", group !== null && group.eraIds.includes(el.dataset.eraId ?? "")),
      );
    }

    // Highlight nearest moment stem
    let bestIdx = -1;
    let bestDiff = 0.45;
    for (let i = 0; i < TIMELINE_MOMENTS.length; i++) {
      const d = Math.abs(TIMELINE_MOMENTS[i].year - nearYear);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== shownNearMoment) {
      if (shownNearMoment >= 0) momentStems[shownNearMoment]?.classList.remove("is-near");
      if (bestIdx >= 0) momentStems[bestIdx]?.classList.add("is-near");
      shownNearMoment = bestIdx;
    }

    const displayYear = Math.min(2026, Math.max(1996, Math.round(nearYear)));
    const eraMeta = TIMELINE_ERA_SECTIONS.find((e) => e.id === eraId);
    if (railReadout) {
      railReadout.textContent = eraMeta ? `${displayYear} · ${eraMeta.title}` : String(displayYear);
    }
    if (railThumb) {
      railThumb.setAttribute("aria-valuenow", String(displayYear));
      railThumb.setAttribute("aria-valuetext", `${displayYear} — ${eraMeta?.title ?? "Timeline"}`);
    }
  }

  /**
   * Computes smooth, monotonic scroll → year interpolation across the descending
   * beat elements (`2026` top → `2004` bottom) so scrolling down glides the `aR`
   * tracker smoothly from right (`2026`) to left (`2004`).
   */
  let scrollRaf = 0;
  function syncFromScroll() {
    scrollRaf = 0;
    if (railDragging || beatEls.length === 0) return;

    const focusY = window.innerHeight * (isMobileViewport() ? 0.36 : 0.34);

    // At very top of page, pin cleanly to 2026 (right end of rail)
    if (window.scrollY <= 12) {
      const firstBeat = TIMELINE_BEATS[0];
      if (firstBeat) {
        setActiveBeat(firstBeat);
        renderRail(1, firstBeat.eraId, 2026.5);
      }
      return;
    }

    // At very bottom of page, pin cleanly to the earliest beat (2004/2005)
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll > 0 && window.scrollY >= maxScroll - 10) {
      const lastBeat = TIMELINE_BEATS[TIMELINE_BEATS.length - 1];
      if (lastBeat) {
        setActiveBeat(lastBeat);
        renderRail(yearToNorm(lastBeat.year), lastBeat.eraId, lastBeat.year);
      }
      return;
    }

    // Measure beat midpoints relative to viewport
    const centers = beatEls.map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + Math.min(r.height * 0.35, 72);
    });

    // Find active beat closest to focusY
    let activeIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < centers.length; i++) {
      const d = Math.abs(centers[i] - focusY);
      if (d < bestDist) {
        bestDist = d;
        activeIdx = i;
      }
    }

    const activeBeat = TIMELINE_BEATS[activeIdx];
    if (!activeBeat) return;
    setActiveBeat(activeBeat);

    // Smoothly interpolate year between surrounding beats so the aR thumb glides cleanly
    let interpYear = activeBeat.year;
    if (focusY <= centers[0]) {
      // Between top of page and first beat: interpolate 2026.5 → firstBeat.year
      const t = clamp((focusY - (centers[0] - 240)) / 240, 0, 1);
      interpYear = 2026.5 + (TIMELINE_BEATS[0].year - 2026.5) * t;
    } else if (focusY >= centers[centers.length - 1]) {
      interpYear = TIMELINE_BEATS[TIMELINE_BEATS.length - 1].year;
    } else {
      for (let i = 0; i < centers.length - 1; i++) {
        if (focusY >= centers[i] && focusY <= centers[i + 1]) {
          const span = Math.max(1, centers[i + 1] - centers[i]);
          const frac = clamp((focusY - centers[i]) / span, 0, 1);
          interpYear = TIMELINE_BEATS[i].year + (TIMELINE_BEATS[i + 1].year - TIMELINE_BEATS[i].year) * frac;
          break;
        }
      }
    }

    renderRail(yearToNorm(interpYear), activeBeat.eraId, interpYear);
  }

  function onScroll() {
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(syncFromScroll);
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  window.addEventListener("resize", onScroll, { passive: true, signal });

  /**
   * Maps a scrubbed rail position (`norm` 0..1, left=1996 → right=2026) directly
   * onto vertical scroll position (2026 at top → 2004 at bottom), so dragging
   * right-to-left smoothly scrolls down the page!
   */
  function scrollToNorm(norm: number, smooth = false) {
    const clampedNorm = clamp(norm, 0, 1);
    const year = normToYear(clampedNorm);

    // Find closest beat (and surrounding pair for smooth interpolation)
    let targetBeat = TIMELINE_BEATS[0];
    let targetY = 0;

    if (year >= TIMELINE_BEATS[0].year) {
      targetBeat = TIMELINE_BEATS[0];
      targetY = 0;
    } else if (year <= TIMELINE_BEATS[TIMELINE_BEATS.length - 1].year) {
      targetBeat = TIMELINE_BEATS[TIMELINE_BEATS.length - 1];
      const lastEl = beatEls[beatEls.length - 1];
      targetY = lastEl ? Math.max(0, lastEl.getBoundingClientRect().top + window.scrollY - scrollOffsetPx()) : 0;
    } else {
      let bestIdx = 0;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (let i = 0; i < TIMELINE_BEATS.length; i++) {
        const diff = Math.abs(TIMELINE_BEATS[i].year - year);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      targetBeat = TIMELINE_BEATS[bestIdx];

      // Interpolate scroll Y between the two bracketing beats (remember TIMELINE_BEATS is descending in year)
      for (let i = 0; i < TIMELINE_BEATS.length - 1; i++) {
        const hi = TIMELINE_BEATS[i];
        const lo = TIMELINE_BEATS[i + 1];
        if (year <= hi.year && year >= lo.year) {
          const frac = (hi.year - year) / Math.max(1e-6, hi.year - lo.year);
          const elHi = beatEls[i];
          const elLo = beatEls[i + 1];
          const yHi = elHi.getBoundingClientRect().top + window.scrollY - scrollOffsetPx();
          const yLo = elLo.getBoundingClientRect().top + window.scrollY - scrollOffsetPx();
          targetY = Math.max(0, yHi + (yLo - yHi) * frac);
          break;
        }
      }
    }

    setActiveBeat(targetBeat);
    renderRail(clampedNorm, targetBeat.eraId, year);
    window.scrollTo({
      top: targetY,
      behavior: smooth && !isReducedMotion() ? "smooth" : "instant",
    });
  }

  function scrollOffsetPx(): number {
    if (!isMobileViewport()) return 112;
    const barH = mobileBar?.getBoundingClientRect().height ?? 44;
    const stageH =
      mobileStageWrap && mobileStageWrap.dataset.collapsed !== "true"
        ? mobileStageWrap.getBoundingClientRect().height
        : 0;
    return 72 + barH + stageH + 16;
  }

  // Rail pointer & keyboard interaction
  function normFromClientX(clientX: number): number {
    return clamp((clientX - railTrackLeft) / railTrackWidth, 0, 1);
  }

  function endRailDrag() {
    if (!railDragging) return;
    railDragging = false;
    rail?.classList.remove("is-dragging");
    if (railPointerId !== null) {
      try {
        rail?.releasePointerCapture(railPointerId);
      } catch {
        // Already released.
      }
    }
    railPointerId = null;
  }

  rail?.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      measureRailTrack();
      railThumb?.classList.remove("is-gliding");
      clearTimeout(glideTimeout);
      railThumb?.focus({ preventScroll: true });
      railDragging = true;
      railPointerId = e.pointerId;
      rail.classList.add("is-dragging");
      try {
        rail.setPointerCapture(e.pointerId);
      } catch {
        // Best effort.
      }
      scrollToNorm(normFromClientX(e.clientX), false);
    },
    { signal },
  );

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!railDragging || e.pointerId !== railPointerId) return;
      scrollToNorm(normFromClientX(e.clientX), false);
    },
    { signal },
  );

  window.addEventListener("pointerup", (e) => {
    if (railDragging && e.pointerId === railPointerId) endRailDrag();
  }, { signal });
  window.addEventListener("pointercancel", (e) => {
    if (railDragging && e.pointerId === railPointerId) endRailDrag();
  }, { signal });
  rail?.addEventListener("lostpointercapture", endRailDrag, { signal });
  window.addEventListener("blur", endRailDrag, { signal });

  railThumb?.addEventListener(
    "keydown",
    (e) => {
      const idx = TIMELINE_BEATS.findIndex((b) => b.id === activeBeatId);
      if (idx < 0) return;
      let nextIdx = idx;
      // Left/Down = older (earlier year, further down the page)
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") nextIdx = Math.min(TIMELINE_BEATS.length - 1, idx + 1);
      // Right/Up = newer (later year, closer to top 2026)
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") nextIdx = Math.max(0, idx - 1);
      else if (e.key === "Home") nextIdx = TIMELINE_BEATS.length - 1;
      else if (e.key === "End") nextIdx = 0;
      else return;
      e.preventDefault();
      const targetBeat = TIMELINE_BEATS[nextIdx];
      scrollToBeat(targetBeat.id, true);
    },
    { signal },
  );

  // ------------------------------------------------------------------ Filters
  function setSignalFilter(kind: SignalKind | null) {
    activeSignalFilter = activeSignalFilter === kind ? null : kind;
    if (activeSignalFilter) root.dataset.signalFilter = activeSignalFilter;
    else delete root.dataset.signalFilter;

    for (const btn of signalFilterBtns) {
      btn.setAttribute("aria-pressed", String(btn.dataset.signalFilter === activeSignalFilter));
    }
  }

  for (const btn of signalFilterBtns) {
    btn.addEventListener(
      "click",
      () => setSignalFilter((btn.dataset.signalFilter as SignalKind) ?? null),
      { signal },
    );
  }

  function setThroughline(id: ThroughlineId | null) {
    activeThroughline = id;
    if (id) root.dataset.throughline = id;
    else delete root.dataset.throughline;

    for (const btn of throughlineBtns) {
      const btnVal = btn.dataset.throughlineBtn ?? "all";
      const pressed = id === null ? btnVal === "all" : btnVal === id;
      btn.setAttribute("aria-pressed", String(pressed));
    }

    if (throughlineSummary) {
      if (id) {
        throughlineSummary.textContent = THROUGHLINE_META[id].summary;
        throughlineSummary.hidden = false;
      } else {
        throughlineSummary.textContent = "";
        throughlineSummary.hidden = true;
      }
    }
  }

  for (const btn of throughlineBtns) {
    btn.addEventListener(
      "click",
      () => {
        const val = btn.dataset.throughlineBtn;
        setThroughline(val === "all" || !val ? null : (val as ThroughlineId));
      },
      { signal },
    );
  }

  for (const btn of themeButtons) {
    btn.addEventListener(
      "click",
      () => {
        const t = btn.dataset.tlTheme;
        if (t === "tokyo" || t === "reef") applyTheme(t);
      },
      { signal },
    );
  }

  // Mobile stage collapse toggle
  mobileStageToggle?.addEventListener(
    "click",
    () => {
      if (!mobileStageWrap) return;
      const collapsed = mobileStageWrap.dataset.collapsed === "true";
      const next = !collapsed;
      mobileStageWrap.dataset.collapsed = String(next);
      mobileStageToggle.setAttribute("aria-expanded", String(!next));
      mobileStageToggle.setAttribute("aria-label", next ? "Expand visual stage" : "Collapse visual stage");
      if (next) mobileVisual?.onLeave();
      else mobileVisual?.onEnter();
    },
    { signal },
  );

  // ------------------------------------------------------------------ Drawer
  async function openDrawer(beatId: string, trigger?: HTMLElement | null) {
    const beat = getBeatById(beatId);
    if (!beat || !drawerEl || !drawerBackdrop) return;
    drawerBeatId = beat.id;
    lastTrigger = trigger ?? null;

    const eraMeta = TIMELINE_ERA_SECTIONS.find((e) => e.id === beat.eraId);
    const c = colorsFor(beat.eraId);
    drawerEl.style.setProperty("--drawer-accent", c.active);
    drawerEl.style.setProperty("--drawer-bright", c.bright);
    drawerEl.style.setProperty("--drawer-glow", c.glow);

    if (drawerEraLabel) drawerEraLabel.textContent = eraMeta?.title ?? beat.eraId;
    if (drawerYearLabel) {
      drawerYearLabel.textContent = beat.spanLabel ? `${beat.yearLabel} — ${beat.spanLabel}` : beat.yearLabel;
    }
    if (drawerTitle) drawerTitle.textContent = beat.title;
    if (drawerContext) drawerContext.textContent = beat.drawer.context;
    if (drawerArch) drawerArch.textContent = beat.drawer.architecture;
    if (drawerOutcome) drawerOutcome.textContent = beat.drawer.outcome;

    if (drawerHighlights) {
      drawerHighlights.replaceChildren(
        ...beat.drawer.highlights.map((item) => {
          const li = document.createElement("li");
          li.textContent = item;
          return li;
        }),
      );
    }

    if (drawerSignals) {
      drawerSignals.replaceChildren(
        ...beat.signals.map((s) => {
          const span = document.createElement("span");
          span.className = `sig-chip sig-chip--${s.kind}`;
          span.innerHTML = `<span class="sig-kind">${SIGNAL_META[s.kind].label}</span>${s.text}`;
          return span;
        }),
      );
    }

    drawerBackdrop.hidden = false;
    drawerEl.hidden = false;
    requestAnimationFrame(() => {
      drawerBackdrop.dataset.open = "true";
      drawerEl.dataset.open = "true";
    });
    document.body.style.overflow = "hidden";
    drawerClose?.focus({ preventScroll: true });

    // Mount unclipped drawer exhibit slot
    const token = ++drawerMountToken;
    drawerVisual?.onLeave();
    drawerVisual?.destroy();
    drawerVisual = null;
    if (drawerExhibit) {
      const handle = await mountVisualSlot({
        container: drawerExhibit,
        beat,
        theme: currentTheme,
        eraColors: c,
        reducedMotion: isReducedMotion(),
        mode: "drawer",
      });
      if (token !== drawerMountToken || signal.aborted || drawerEl.hidden) {
        handle.destroy();
        return;
      }
      drawerVisual = handle;
      drawerVisual.onEnter();
    }
  }

  function closeDrawer() {
    if (!drawerEl || !drawerBackdrop || drawerEl.hidden) return;
    drawerBackdrop.dataset.open = "false";
    drawerEl.dataset.open = "false";
    drawerVisual?.onLeave();
    drawerVisual?.destroy();
    drawerVisual = null;
    drawerBeatId = null;
    document.body.style.overflow = "";

    const hide = () => {
      drawerBackdrop.hidden = true;
      drawerEl.hidden = true;
    };
    if (isReducedMotion()) hide();
    else window.setTimeout(hide, 220);

    lastTrigger?.focus({ preventScroll: true });
    lastTrigger = null;
  }

  drawerClose?.addEventListener("click", closeDrawer, { signal });
  drawerBackdrop?.addEventListener("click", closeDrawer, { signal });
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && drawerEl && !drawerEl.hidden) {
        e.preventDefault();
        closeDrawer();
      }
    },
    { signal },
  );

  // Beat trigger buttons & titles
  for (const el of beatEls) {
    const id = el.dataset.beatId;
    if (!id) continue;
    const triggers = el.querySelectorAll<HTMLElement>("[data-open-drawer]");
    for (const trig of triggers) {
      trig.addEventListener("click", () => void openDrawer(id, trig), { signal });
    }
  }

  // ------------------------------------------------------------------ Entrance rules
  if ("IntersectionObserver" in window && !isReducedMotion()) {
    const headObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.entered = "true";
            headObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.25 },
    );
    for (const h of eraHeads) headObserver.observe(h);
    signal.addEventListener("abort", () => headObserver.disconnect(), { once: true });
  } else {
    for (const h of eraHeads) h.dataset.entered = "true";
  }

  // ------------------------------------------------------------------ Hash arrival & glide
  function scrollToBeat(beatId: string, smooth = true) {
    const el = beatMap.get(beatId);
    const beat = getBeatById(beatId);
    if (!el || !beat) return;
    const y = Math.max(0, el.getBoundingClientRect().top + window.scrollY - scrollOffsetPx());
    window.scrollTo({ top: y, behavior: smooth && !isReducedMotion() ? "smooth" : "instant" });
    setActiveBeat(beat);
    renderRail(yearToNorm(beat.year), beat.eraId, beat.year);
  }

  function resolveInitialTarget(): { beat: TimelineBeat; norm: number; year: number; anchorEl: HTMLElement | null } {
    const rawHash = location.hash ? decodeURIComponent(location.hash.slice(1)) : "";
    if (rawHash) {
      const beat = getBeatById(rawHash);
      if (beat) {
        return { beat, norm: yearToNorm(beat.year), year: beat.year, anchorEl: beatMap.get(beat.id) ?? null };
      }
      const eraSection = eraMap.get(rawHash);
      const firstInEra = TIMELINE_BEATS.find((b) => b.eraId === rawHash);
      if (firstInEra) {
        return {
          beat: firstInEra,
          norm: firstInEra.eraId === "ambytech" ? 1 : yearToNorm(firstInEra.year),
          year: firstInEra.year,
          anchorEl: eraSection ?? beatMap.get(firstInEra.id) ?? null,
        };
      }
    }
    const topBeat = TIMELINE_BEATS[0];
    return { beat: topBeat, norm: 1, year: 2026.5, anchorEl: null };
  }

  // Persist current state if navigating away
  document.addEventListener(
    NAVIGATE_START,
    () => {
      saveTheme(currentTheme);
      saveHandoffNorm(currentNorm);
      if (drawerEl && !drawerEl.hidden) document.body.style.overflow = "";
    },
    { signal },
  );

  signal.addEventListener(
    "abort",
    () => {
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      clearTimeout(glideTimeout);
      endRailDrag();
      desktopVisual?.destroy();
      mobileVisual?.destroy();
      drawerVisual?.destroy();
      document.body.style.overflow = "";
    },
    { once: true },
  );

  // Boot sequence
  applyTheme(currentTheme);
  const initial = resolveInitialTarget();
  setActiveBeat(initial.beat, true);

  if (initial.anchorEl) {
    // Re-position cleanly accounting for sticky bar + mobile header
    const y = Math.max(0, initial.anchorEl.getBoundingClientRect().top + window.scrollY - scrollOffsetPx());
    window.scrollTo({ top: y, behavior: "instant" });
    initial.anchorEl.dataset.arrived = "true";
    window.setTimeout(() => {
      if (!signal.aborted) delete initial.anchorEl?.dataset.arrived;
    }, 1500);
  }

  // Smooth aR logo glide from Home's resting norm (default 0 / 1996) → 2026 (or target beat)
  const handoffNorm = consumeHandoffNorm();
  const startNorm = handoffNorm !== null ? handoffNorm : 0;
  if (!isReducedMotion() && railThumb && Math.abs(startNorm - initial.norm) > 0.02) {
    railThumb.classList.remove("is-gliding");
    railThumb.style.left = `${(startNorm * 100).toFixed(3)}%`;
    renderRail(startNorm, initial.beat.eraId, initial.year);
    requestAnimationFrame(() => {
      if (signal.aborted) return;
      railThumb.classList.add("is-gliding");
      renderRail(initial.norm, initial.beat.eraId, initial.year);
      glideTimeout = window.setTimeout(() => {
        railThumb.classList.remove("is-gliding");
      }, 660);
    });
  } else {
    renderRail(initial.norm, initial.beat.eraId, initial.year);
  }
}

export function registerTimelineLifecycle(): void {
  initTimelinePage();
  document.addEventListener(PAGE_SWAP, initTimelinePage);
}
