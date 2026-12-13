/**
 * Client router for the persistent site shell.
 *
 * Every page is still a complete static HTML file, so direct loads and refreshes
 * work on any static host. Once a page has loaded, same-site links are fetched
 * and only `<main>` (plus the `<head>` differences) is swapped. The header, its
 * logo animation and the mobile menu are never detached, re-rendered or
 * snapshotted: there is no View Transition, so nothing freezes or restarts.
 *
 * Anything unexpected (network error, non-HTML or non-2xx response, a page
 * without the shell) falls back to a normal full navigation.
 */
import { NAVIGATE_START, PAGE_SWAP, normalizePath } from "../lib/navigation";

type Mode = "push" | "pop";

interface Fetched {
    /** Final URL after any redirect, e.g. `/timeline` → `/timeline/`. */
    url: string;
    html: string;
}

interface ScrollState {
    siteScroll: true;
    x: number;
    y: number;
}

/** Marker every shell page carries on `<body>`; pages without it get a full load. */
const SHELL_ATTR = "data-site-shell";
/** Opt a link out of client routing. */
const NATIVE_ATTR = "data-native-nav";
/** A hover/focus prefetch is reused for this long, then fetched again. */
const PREFETCH_TTL_MS = 30_000;
/** Never hold a navigation hostage to a stylesheet that will not load. */
const STYLESHEET_TIMEOUT_MS = 3_000;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** The page currently shown, as normalized path + query. */
const pageKey = (url: URL | Location) => normalizePath(url.pathname) + url.search;
let currentPage = pageKey(location);

// ---------------------------------------------------------------------------
// Scroll positions live in history.state so Back/Forward restores them.

const readScroll = (state: unknown): ScrollState | null =>
    state && typeof state === "object" && (state as ScrollState).siteScroll
        ? (state as ScrollState)
        : null;

const saveScroll = () => {
    const base = history.state && typeof history.state === "object" ? history.state : {};
    const state: ScrollState = { ...base, siteScroll: true, x: scrollX, y: scrollY };
    history.replaceState(state, "");
};

// ---------------------------------------------------------------------------
// Scripts: like Astro, run each distinct script once per visit to the site.

const executedScripts = new Set<string>();
const scriptKey = (s: HTMLScriptElement) =>
    s.src ? new URL(s.getAttribute("src")!, location.href).href : (s.textContent ?? "");
const isRunnable = (s: HTMLScriptElement) =>
    !s.type || s.type === "module" || s.type === "text/javascript";

/** Recreate a parsed (inert) script so the browser executes it. */
const activate = (inert: HTMLScriptElement) => {
    const live = document.createElement("script");
    for (const { name, value } of inert.attributes) live.setAttribute(name, value);
    live.textContent = inert.textContent;
    return live;
};

const runNewScripts = (main: HTMLElement, doc: Document) => {
    // Scripts inside the new <main> are already in place: swap each for a live copy.
    for (const s of main.querySelectorAll("script")) {
        if (!isRunnable(s)) continue;
        const key = scriptKey(s);
        if (!s.hasAttribute("data-rerun") && executedScripts.has(key)) continue;
        executedScripts.add(key);
        s.replaceWith(activate(s));
    }
    // Page-level scripts outside <main> (in <head> or the body) that this visit
    // has not run yet. The shell's own scripts always match and are skipped.
    for (const s of doc.querySelectorAll("script")) {
        if (!isRunnable(s)) continue;
        const key = scriptKey(s);
        if (!s.hasAttribute("data-rerun") && executedScripts.has(key)) continue;
        executedScripts.add(key);
        document.body.append(activate(s));
    }
};

// ---------------------------------------------------------------------------
// Fetching, with hover/focus/touch prefetch.

const fetchPage = async (href: string, signal?: AbortSignal): Promise<Fetched | null> => {
    try {
        const res = await fetch(href, { signal, headers: { Accept: "text/html" } });
        const type = res.headers.get("content-type") ?? "";
        if (!res.ok || !type.includes("text/html")) return null;
        return { url: res.url || href, html: await res.text() };
    } catch {
        return null;
    }
};

const prefetched = new Map<string, { at: number; page: Promise<Fetched | null> }>();

const prefetch = (url: URL) => {
    const key = pageKey(url);
    if (key === currentPage) return;
    const hit = prefetched.get(key);
    if (hit && performance.now() - hit.at < PREFETCH_TTL_MS) return;
    const page = fetchPage(url.href);
    prefetched.set(key, { at: performance.now(), page });
    page.then((result) => {
        if (!result) prefetched.delete(key);
    });
};

/** Use a fresh prefetch (even one still in flight) once, otherwise fetch now. */
const load = (url: URL, signal: AbortSignal) => {
    const key = pageKey(url);
    const hit = prefetched.get(key);
    prefetched.delete(key);
    if (hit && performance.now() - hit.at < PREFETCH_TTL_MS) return hit.page;
    return fetchPage(url.href, signal);
};

const parse = (html: string): Document | null => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return doc.body.hasAttribute(SHELL_ATTR) && doc.querySelector("main") ? doc : null;
};

// ---------------------------------------------------------------------------
// <head>: add what the next page needs, drop what only the old page used.

const headKey = (el: Element) => el.outerHTML;
const isStylesheet = (el: Element): el is HTMLLinkElement =>
    el instanceof HTMLLinkElement && el.relList.contains("stylesheet");

/**
 * Only remove `<head>` elements that originated from the site's own HTML (initial
 * load or prior swaps), leaving browser-extension or third-party injected nodes intact.
 */
const ownedHeadNodes = new WeakSet<Element>();

const whenLoaded = (link: HTMLLinkElement) =>
    new Promise<void>((resolve) => {
        const done = () => resolve();
        link.addEventListener("load", done, { once: true });
        link.addEventListener("error", done, { once: true });
        setTimeout(done, STYLESHEET_TIMEOUT_MS);
    });

/**
 * Inserts the next page's new styles now (and waits for new stylesheets so its
 * content never paints unstyled); returns the step that finishes the head swap.
 * Scripts are left alone: they are handled by `runNewScripts`.
 */
const prepareHead = async (doc: Document) => {
    const current = [...document.head.children].filter((el) => el.localName !== "script");
    const next = [...doc.head.children].filter((el) => el.localName !== "script");
    const currentKeys = new Set(current.map(headKey));
    const nextKeys = new Set(next.map(headKey));

    const added = next.filter((el) => !currentKeys.has(headKey(el)));
    const stale = current.filter((el) => ownedHeadNodes.has(el) && !nextKeys.has(headKey(el)));

    const styles = added.filter((el) => isStylesheet(el) || el.localName === "style");
    const others = added.filter((el) => !styles.includes(el));

    const pending: Promise<void>[] = [];
    for (const el of styles) {
        const node = document.adoptNode(el);
        ownedHeadNodes.add(node);
        if (isStylesheet(node)) pending.push(whenLoaded(node));
        document.head.append(node);
    }
    if (pending.length) await Promise.all(pending);

    return () => {
        for (const el of others) {
            const node = document.adoptNode(el);
            ownedHeadNodes.add(node);
            document.head.append(node);
        }
        for (const el of stale) el.remove();
    };
};

const syncRootAttributes = (doc: Document) => {
    const root = document.documentElement;
    const next = doc.documentElement;
    for (const { name } of [...root.attributes]) {
        if (!next.hasAttribute(name)) root.removeAttribute(name);
    }
    for (const { name, value } of next.attributes) root.setAttribute(name, value);
};

// ---------------------------------------------------------------------------
// Accessibility: announce the new page; keep focus somewhere sensible.

const announcer = document.createElement("div");
announcer.setAttribute("aria-live", "polite");
announcer.setAttribute("aria-atomic", "true");
announcer.setAttribute("data-route-announcer", "");
announcer.style.cssText =
    "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;" +
    "clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;";
document.body.append(announcer);

const announce = () => {
    announcer.textContent = "";
    // Screen readers miss a change that lands in the same tick as the clear.
    setTimeout(() => {
        announcer.textContent =
            document.title || document.querySelector("h1")?.textContent?.trim() || location.pathname;
    }, 60);
};

// ---------------------------------------------------------------------------
// Navigation.

let navigationId = 0;
let controller: AbortController | null = null;

const scrollToTarget = (url: URL, state: ScrollState | null) => {
    if (state) {
        scrollTo({ left: state.x, top: state.y, behavior: "instant" });
        return;
    }
    const id = url.hash ? decodeURIComponent(url.hash.slice(1)) : "";
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView({ behavior: "instant" });
    else scrollTo({ left: 0, top: 0, behavior: "instant" });
};

const navigate = async (url: URL, mode: Mode, historyState: unknown = null) => {
    const id = ++navigationId;
    controller?.abort();
    controller = new AbortController();
    document.dispatchEvent(new CustomEvent(NAVIGATE_START, { detail: { url: url.href } }));

    const fetched = await load(url, controller.signal);
    if (id !== navigationId) return; // A newer navigation took over.
    const doc = fetched ? parse(fetched.html) : null;
    if (!fetched || !doc) {
        // Let the browser handle it: a real navigation (or a reload for Back/Forward,
        // where the address bar already shows the target).
        if (mode === "push") location.assign(url.href);
        else location.reload();
        return;
    }

    const finishHead = await prepareHead(doc);
    if (id !== navigationId) return;

    const finalUrl = new URL(fetched.url, location.href);
    finalUrl.hash = url.hash;

    const oldMain = document.querySelector("main")!;
    const newMain = document.adoptNode(doc.querySelector("main")!);
    const focused = document.activeElement;
    const focusInContent =
        !focused ||
        focused === document.body ||
        oldMain.contains(focused) ||
        (focused instanceof Element && Boolean(focused.closest("[data-mobile-menu]")));

    // Everything below runs in one task, so the browser paints old → new in a single frame.
    if (mode === "push") {
        saveScroll();
        history.pushState({ siteScroll: true, x: 0, y: 0 } satisfies ScrollState, "", finalUrl.href);
    } else if (finalUrl.href !== location.href) {
        // A redirect on Back/Forward: keep the entry, fix its URL.
        history.replaceState(history.state, "", finalUrl.href);
    }
    currentPage = pageKey(finalUrl);

    syncRootAttributes(doc);
    finishHead();
    oldMain.replaceWith(newMain);
    runNewScripts(newMain, doc);
    scrollToTarget(finalUrl, mode === "pop" ? readScroll(historyState) : null);

    document.dispatchEvent(new CustomEvent(PAGE_SWAP, { detail: { url: finalUrl.href } }));

    if (focusInContent) newMain.focus({ preventScroll: true });
    announce();
    scheduleWarmNavLinks();
};

// ---------------------------------------------------------------------------
// Wiring.

const isRoutableAnchor = (el: HTMLAnchorElement): boolean => {
    if ((el.target && el.target !== "_self") || el.hasAttribute("download") || el.hasAttribute(NATIVE_ATTR)) {
        return false;
    }
    const url = new URL(el.href);
    if (url.origin !== location.origin) return false;
    // Files such as /resume.pdf or /icons/*.svg are not pages.
    const last = url.pathname.split("/").pop() ?? "";
    if (last.includes(".") && !last.endsWith(".html")) return false;
    return true;
};

/** The same-site page link an event came from, or null if the browser should handle it. */
const routableLink = (event: Event): HTMLAnchorElement | null => {
    const el = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(el instanceof HTMLAnchorElement)) return null;
    return isRoutableAnchor(el) ? el : null;
};

const isSaveData = () =>
    Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

/** Warm visible navbar links during idle time using the non-abortable prefetch map. */
const warmNavLinks = () => {
    if (isSaveData()) return;
    document.querySelectorAll<HTMLAnchorElement>("[data-nav-root] a[href]").forEach((link) => {
        if (isRoutableAnchor(link)) prefetch(new URL(link.href));
    });
};

const scheduleWarmNavLinks = () => {
    if (isSaveData()) return;
    if ("requestIdleCallback" in window) {
        window.requestIdleCallback(warmNavLinks, { timeout: 1500 });
    } else {
        window.setTimeout(warmNavLinks, 250);
    }
};

const start = () => {
    for (const s of document.scripts) executedScripts.add(scriptKey(s));
    for (const el of document.head.children) {
        if (el.localName !== "script") ownedHeadNodes.add(el);
    }

    history.scrollRestoration = "manual";
    const restored = readScroll(history.state);
    if (restored) scrollTo(restored.x, restored.y); // A reload of an entry we managed.
    else saveScroll();

    let scrollTimer: number | undefined;
    addEventListener(
        "scroll",
        () => {
            clearTimeout(scrollTimer);
            scrollTimer = window.setTimeout(saveScroll, 150);
        },
        { passive: true },
    );

    document.addEventListener("click", (event) => {
        if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
        ) {
            return;
        }
        const link = routableLink(event);
        if (!link) return;
        const url = new URL(link.href);

        if (pageKey(url) === currentPage) {
            // Cancel any pending navigation (change-of-mind) and close transient mobile nav.
            ++navigationId;
            controller?.abort();
            controller = null;
            document.dispatchEvent(new CustomEvent(NAVIGATE_START, { detail: { url: url.href } }));
            if (url.hash) return; // In-page anchor: native jump.
            event.preventDefault(); // Already here: no reload, just go to the top.
            scrollTo({ left: 0, top: 0, behavior: reducedMotion.matches ? "instant" : "smooth" });
            return;
        }

        event.preventDefault();
        void navigate(url, "push");
    });

    addEventListener("popstate", (event) => {
        const url = new URL(location.href);
        if (pageKey(url) === currentPage) return; // Hash-only change on the same page.
        void navigate(url, "pop", event.state);
    });

    // Warm the cache on intent and during idle time so clicks swap immediately.
    if (!isSaveData()) {
        const onIntent = (event: Event) => {
            const link = routableLink(event);
            if (link) prefetch(new URL(link.href));
        };
        document.addEventListener("pointerover", onIntent, { passive: true });
        document.addEventListener("focusin", onIntent);
        document.addEventListener("touchstart", onIntent, { passive: true });
        scheduleWarmNavLinks();
    }
};

if ("pushState" in history && "DOMParser" in window && document.body.hasAttribute(SHELL_ATTR)) {
    start();
}
