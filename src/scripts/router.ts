import { normalizePath } from "../config/site";

interface FetchResult {
  html: string;
  finalUrl: URL;
}

interface RouterHistoryState {
  __siteNav?: boolean;
  scrollX?: number;
  scrollY?: number;
  [key: string]: unknown;
}

const ROUTER_INIT_KEY = "__sitePersistentRouterInit";

function routeKey(url: URL): string {
  return `${normalizePath(url.pathname)}${url.search}`;
}

function getScriptKey(script: HTMLScriptElement): string {
  return script.src ? new URL(script.src, location.href).href : script.textContent ?? "";
}

function shouldSaveData(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return Boolean(nav.connection?.saveData);
}

function isInternalAnchor(anchor: HTMLAnchorElement): boolean {
  if (
    anchor.hasAttribute("download") ||
    anchor.hasAttribute("data-reload") ||
    (anchor.target && anchor.target !== "_self")
  ) {
    return false;
  }

  const rawHref = anchor.getAttribute("href");
  if (!rawHref || rawHref.startsWith("#")) return false;

  let url: URL;
  try {
    url = new URL(anchor.href, location.href);
  } catch {
    return false;
  }

  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.origin === location.origin
  );
}

function waitForStylesheet(link: HTMLLinkElement): Promise<void> {
  return new Promise((resolve) => {
    const done = () => resolve();
    link.addEventListener("load", done, { once: true });
    link.addEventListener("error", done, { once: true });
  });
}

function scrollToHash(hash: string): boolean {
  if (!hash || hash === "#") return false;
  const id = decodeURIComponent(hash.slice(1));
  const target = document.getElementById(id) ?? document.querySelector(`[name="${CSS.escape(id)}"]`);
  if (!target) return false;
  target.scrollIntoView({ behavior: "instant" });
  return true;
}

export function initPersistentRouter(): void {
  const win = window as Window & { [ROUTER_INIT_KEY]?: boolean };
  if (win[ROUTER_INIT_KEY]) return;
  win[ROUTER_INIT_KEY] = true;

  const mainEl = document.querySelector<HTMLElement>("[data-page-main]");
  if (!mainEl) return;

  const announcerEl = document.querySelector<HTMLElement>("[data-route-announcer]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const parser = new DOMParser();

  // Track already-executed scripts so persistent shell scripts never re-run,
  // while future route-specific scripts can execute on first visit.
  const executedScripts = new Set<string>();
  for (const script of document.scripts) {
    executedScripts.add(getScriptKey(script));
  }

  // In-memory HTML cache keyed by normalized path + search.
  const pageCache = new Map<string, Promise<FetchResult | null>>();

  let currentUrl = new URL(location.href);
  let activeNavId = 0;
  let activeController: AbortController | null = null;
  let announceTimer: number | undefined;

  const saveScrollState = () => {
    const prev = (history.state && typeof history.state === "object"
      ? history.state
      : {}) as RouterHistoryState;
    history.replaceState(
      { ...prev, __siteNav: true, scrollX: window.scrollX, scrollY: window.scrollY },
      "",
    );
  };

  if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
  }
  saveScrollState();

  const announceRoute = (title: string) => {
    if (!announcerEl) return;
    window.clearTimeout(announceTimer);
    announcerEl.textContent = "";
    announceTimer = window.setTimeout(() => {
      announcerEl.textContent = title || document.querySelector("h1")?.textContent?.trim() || location.pathname;
    }, 50);
  };

  const fetchPage = (url: URL, signal?: AbortSignal): Promise<FetchResult | null> => {
    const key = routeKey(url);
    const cached = pageCache.get(key);
    if (cached) return cached;

    const promise = (async (): Promise<FetchResult | null> => {
      try {
        const res = await fetch(url.href, {
          signal,
          credentials: "same-origin",
          headers: { Accept: "text/html" },
        });
        if (!res.ok) return null;

        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().includes("text/html")) return null;

        let finalUrl = new URL(url.href);
        if (res.redirected) {
          const redirected = new URL(res.url, location.origin);
          if (redirected.origin !== location.origin) return null;
          // Preserve clean target URL when redirect only alters trailing slash;
          // follow semantic path redirects.
          if (normalizePath(redirected.pathname) !== normalizePath(url.pathname)) {
            finalUrl = redirected;
            finalUrl.hash = url.hash;
          }
        }

        const html = await res.text();
        return { html, finalUrl };
      } catch {
        return null;
      }
    })();

    pageCache.set(key, promise);
    // Evict failed/aborted entries so later clicks retry cleanly.
    promise.then((result) => {
      if (result === null && pageCache.get(key) === promise) {
        pageCache.delete(key);
      }
    });

    return promise;
  };

  const prefetchUrl = (url: URL) => {
    if (shouldSaveData()) return;
    if (routeKey(url) === routeKey(currentUrl)) return;
    void fetchPage(url);
  };

  const syncHeadStyles = async (nextDoc: Document): Promise<() => void> => {
    const toRemoveAfterSwap: Element[] = [];
    const pendingLoads: Promise<void>[] = [];

    // 1. External stylesheets (`<link rel="stylesheet">`)
    const existingLinks = new Map<string, HTMLLinkElement>();
    for (const el of document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
      const href = el.getAttribute("href");
      if (href) existingLinks.set(new URL(href, location.href).href, el);
    }

    const nextLinkHrefs = new Set<string>();
    for (const el of nextDoc.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
      const rawHref = el.getAttribute("href");
      if (!rawHref) continue;
      const absHref = new URL(rawHref, location.href).href;
      nextLinkHrefs.add(absHref);

      if (!existingLinks.has(absHref)) {
        const clone = document.createElement("link");
        for (const attr of el.attributes) {
          clone.setAttribute(attr.name, attr.value);
        }
        pendingLoads.push(waitForStylesheet(clone));
        document.head.appendChild(clone);
      }
    }

    for (const [href, el] of existingLinks) {
      if (!nextLinkHrefs.has(href)) {
        toRemoveAfterSwap.push(el);
      }
    }

    // 2. Vite dev-mode styles (`<style data-vite-dev-id="...">`)
    const existingDevStyles = new Map<string, HTMLStyleElement>();
    for (const el of document.head.querySelectorAll<HTMLStyleElement>("style[data-vite-dev-id]")) {
      const id = el.getAttribute("data-vite-dev-id");
      if (id) existingDevStyles.set(id, el);
    }

    const nextDevIds = new Set<string>();
    for (const el of nextDoc.head.querySelectorAll<HTMLStyleElement>("style[data-vite-dev-id]")) {
      const id = el.getAttribute("data-vite-dev-id");
      if (!id) continue;
      nextDevIds.add(id);

      if (!existingDevStyles.has(id)) {
        document.head.appendChild(document.importNode(el, true));
      }
    }

    for (const [id, el] of existingDevStyles) {
      if (!nextDevIds.has(id)) {
        toRemoveAfterSwap.push(el);
      }
    }

    // 3. Astro build-inlined `<style>` tags (without `data-vite-dev-id`)
    const existingInlineStyles = new Map<string, HTMLStyleElement>();
    for (const el of document.head.querySelectorAll<HTMLStyleElement>("style:not([data-vite-dev-id])")) {
      const css = (el.textContent ?? "").trim();
      if (css) existingInlineStyles.set(css, el);
    }

    const nextInlineCss = new Set<string>();
    for (const el of nextDoc.head.querySelectorAll<HTMLStyleElement>("style:not([data-vite-dev-id])")) {
      const css = (el.textContent ?? "").trim();
      if (!css) continue;
      nextInlineCss.add(css);

      if (!existingInlineStyles.has(css)) {
        document.head.appendChild(document.importNode(el, true));
      }
    }

    for (const [css, el] of existingInlineStyles) {
      if (!nextInlineCss.has(css)) {
        toRemoveAfterSwap.push(el);
      }
    }

    if (pendingLoads.length > 0) {
      await Promise.all(pendingLoads);
    }

    return () => {
      for (const el of toRemoveAfterSwap) {
        el.remove();
      }
    };
  };

  const runNewScripts = (nextDoc: Document) => {
    for (const script of nextDoc.scripts) {
      const type = script.getAttribute("type");
      if (type && type !== "module" && type !== "text/javascript") continue;

      const key = getScriptKey(script);
      if (!script.hasAttribute("data-rerun") && executedScripts.has(key)) continue;
      executedScripts.add(key);

      const clone = document.createElement("script");
      for (const attr of script.attributes) {
        clone.setAttribute(attr.name, attr.value);
      }
      clone.textContent = script.textContent;
      document.body.appendChild(clone);
    }
  };

  const navigate = async (
    targetUrl: URL,
    options: { mode: "push" | "pop"; popState?: RouterHistoryState | null },
  ) => {
    const navId = ++activeNavId;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    if (options.mode === "push") {
      saveScrollState();
    }

    const result = await fetchPage(targetUrl, controller.signal);
    if (navId !== activeNavId || controller.signal.aborted) return;

    if (!result) {
      if (options.mode === "push") {
        window.location.assign(targetUrl.href);
      } else {
        window.location.reload();
      }
      return;
    }

    const resolvedUrl = new URL(result.finalUrl.href);
    resolvedUrl.hash = targetUrl.hash;

    const nextDoc = parser.parseFromString(result.html, "text/html");
    const nextMain = nextDoc.querySelector<HTMLElement>("[data-page-main]");
    if (!nextMain) {
      if (options.mode === "push") {
        window.location.assign(resolvedUrl.href);
      } else {
        window.location.reload();
      }
      return;
    }

    const cleanupOldStyles = await syncHeadStyles(nextDoc);
    if (navId !== activeNavId || controller.signal.aborted) return;

    const focusWasInMain =
      document.activeElement instanceof Node && mainEl.contains(document.activeElement);

    // Sync page metadata without touching shared head tags or `<header>`.
    document.title = nextDoc.title;
    const nextDesc = nextDoc.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    const currDesc = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (nextDesc && currDesc) {
      currDesc.setAttribute("content", nextDesc.getAttribute("content") ?? "");
    }

    // Swap ONLY the `<main>` content underneath the permanently mounted `<header>`.
    const importedChildren = [...nextMain.childNodes].map((node) => document.importNode(node, true));
    mainEl.replaceChildren(...importedChildren);
    cleanupOldStyles();

    if (options.mode === "push") {
      history.pushState({ __siteNav: true, scrollX: 0, scrollY: 0 }, "", resolvedUrl.href);
    }

    currentUrl = new URL(location.href);

    if (options.mode === "pop") {
      const savedX = typeof options.popState?.scrollX === "number" ? options.popState.scrollX : 0;
      const savedY = typeof options.popState?.scrollY === "number" ? options.popState.scrollY : 0;
      window.scrollTo({ left: savedX, top: savedY, behavior: "instant" });
    } else if (!scrollToHash(resolvedUrl.hash)) {
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    }

    if (!reducedMotion.matches && typeof mainEl.animate === "function") {
      mainEl.animate(
        [
          { opacity: 0.01, transform: "translateY(4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }

    if (focusWasInMain) {
      mainEl.focus({ preventScroll: true });
    }

    document.dispatchEvent(
      new CustomEvent("site:navigate", {
        detail: { pathname: currentUrl.pathname, url: currentUrl },
      }),
    );

    announceRoute(document.title);
    runNewScripts(nextDoc);
    scheduleWarmNavLinks();
  };

  // Intercept same-origin link clicks.
  document.addEventListener("click", (ev) => {
    if (
      ev.defaultPrevented ||
      ev.button !== 0 ||
      ev.metaKey ||
      ev.ctrlKey ||
      ev.shiftKey ||
      ev.altKey
    ) {
      return;
    }

    const target = ev.target instanceof Element ? ev.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!target || !isInternalAnchor(target)) return;

    const nextUrl = new URL(target.href, location.href);
    if (routeKey(nextUrl) === routeKey(currentUrl)) {
      document.dispatchEvent(new Event("site:close-menu"));
      if (nextUrl.hash) return;
      ev.preventDefault();
      if (window.scrollY > 0) {
        window.scrollTo({
          top: 0,
          behavior: reducedMotion.matches ? "instant" : "smooth",
        });
      }
      return;
    }

    ev.preventDefault();
    void navigate(nextUrl, { mode: "push" });
  });

  // Handle browser Back / Forward navigation.
  window.addEventListener("popstate", (ev) => {
    const nextUrl = new URL(location.href);
    if (routeKey(nextUrl) === routeKey(currentUrl)) {
      currentUrl = nextUrl;
      document.dispatchEvent(new Event("site:close-menu"));
      return;
    }

    const popState = (ev.state && typeof ev.state === "object"
      ? ev.state
      : null) as RouterHistoryState | null;
    void navigate(nextUrl, { mode: "pop", popState });
  });

  // Save scroll position smoothly on scroll end for Back/Forward restoration.
  if ("onscrollend" in window) {
    window.addEventListener("scrollend", saveScrollState, { passive: true });
  } else {
    let scrollTimer: number | undefined;
    window.addEventListener(
      "scroll",
      () => {
        window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(saveScrollState, 120);
      },
      { passive: true },
    );
  }

  // Prefetch internal links on pointer hover or keyboard focus.
  const handlePrefetchIntent = (ev: Event) => {
    const target = ev.target instanceof Element ? ev.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!target || !isInternalAnchor(target)) return;
    prefetchUrl(new URL(target.href, location.href));
  };
  document.addEventListener("pointerenter", handlePrefetchIntent, { capture: true, passive: true });
  document.addEventListener("focusin", handlePrefetchIntent, { capture: true, passive: true });

  // Warm cache for visible navbar links during browser idle time so switches are instant.
  const warmNavLinks = () => {
    if (shouldSaveData()) return;
    document.querySelectorAll<HTMLAnchorElement>("[data-nav-root] a[href]").forEach((link) => {
      if (isInternalAnchor(link)) {
        prefetchUrl(new URL(link.href, location.href));
      }
    });
  };
  const scheduleWarmNavLinks = () => {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(warmNavLinks, { timeout: 1500 });
    } else {
      window.setTimeout(warmNavLinks, 250);
    }
  };
  scheduleWarmNavLinks();
}

initPersistentRouter();
