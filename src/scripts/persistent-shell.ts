/**
 * Same-origin navigation that swaps `<main>` and leaves `<header>` mounted.
 *
 * The neon logo is a Web Animations sequence pinned to `document.timeline`.
 * A full document load, or a View Transition that snapshots the root, restarts
 * or freezes that sequence. This shell never detaches the header and never
 * calls `document.startViewTransition`.
 */

const STYLE_QUERY = 'link[rel="stylesheet"], style';

interface ShellState {
    persistentShell: true;
    scrollY: number;
}

let started = false;
let requestId = 0;
let inFlight: AbortController | null = null;
const pages = new Map<string, Promise<string>>();

function normalizePath(pathname: string): string {
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
}

function canonical(url: URL): string {
    return normalizePath(url.pathname) + url.search + url.hash;
}

function cacheKey(url: URL): string {
    return normalizePath(url.pathname) + url.search;
}

function isSameDocument(url: URL): boolean {
    return cacheKey(url) === cacheKey(new URL(window.location.href));
}

function isAbort(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name: string }).name === "AbortError"
    );
}

function navigableUrl(anchor: HTMLAnchorElement): URL | null {
    if (anchor.target && anchor.target !== "_self") return null;
    if (anchor.hasAttribute("download") || anchor.hasAttribute("data-full-load")) return null;
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("#")) return null;
    let url: URL;
    try {
        url = new URL(href, window.location.href);
    } catch {
        return null;
    }
    if (url.origin !== window.location.origin) return null;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
}

function styleKey(el: Element): string {
    if (el.tagName === "LINK") {
        const href = el.getAttribute("href") ?? "";
        try {
            const resolved = new URL(href, window.location.origin);
            return `link:${resolved.pathname}${resolved.search}`;
        } catch {
            return `link:${href}`;
        }
    }
    return `style:${el.textContent ?? ""}`;
}

function fetchPage(url: URL, signal?: AbortSignal): Promise<string> {
    const key = cacheKey(url);
    const cached = pages.get(key);
    if (cached) return cached;

    const pending = fetch(cacheKey(url), {
        signal,
        headers: { Accept: "text/html" },
        credentials: "same-origin",
    }).then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (new URL(res.url).origin !== window.location.origin) throw new Error("off-origin redirect");
        const type = res.headers.get("content-type") ?? "";
        if (type && !type.includes("text/html")) throw new Error(`unexpected content-type ${type}`);
        return res.text();
    });

    pages.set(key, pending);
    pending.catch(() => {
        if (pages.get(key) === pending) pages.delete(key);
    });
    return pending;
}

function allowPrefetch(): boolean {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return !connection?.saveData;
}

function prefetch(url: URL): void {
    if (!allowPrefetch() || isSameDocument(url)) return;
    void fetchPage(url).catch(() => {});
}

function waitForStylesheet(link: HTMLLinkElement): Promise<void> {
    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
        };
        link.addEventListener("load", finish, { once: true });
        link.addEventListener("error", finish, { once: true });
        document.head.appendChild(link);
        if (link.sheet) finish();
        else window.setTimeout(finish, 1500);
    });
}

/** Add route styles before the swap so `<main>` is never painted unstyled. Shared sheets stay put. */
async function ensureStyles(doc: Document): Promise<void> {
    const present = new Set([...document.head.querySelectorAll(STYLE_QUERY)].map(styleKey));
    const waits: Promise<void>[] = [];
    for (const node of doc.head.querySelectorAll(STYLE_QUERY)) {
        const key = styleKey(node);
        if (present.has(key)) continue;
        present.add(key);
        const copy = document.importNode(node, true);
        if (copy instanceof HTMLLinkElement) waits.push(waitForStylesheet(copy));
        else document.head.appendChild(copy);
    }
    await Promise.all(waits);
}

function pruneStyles(doc: Document): void {
    const keep = new Set([...doc.head.querySelectorAll(STYLE_QUERY)].map(styleKey));
    if (keep.size === 0) return;
    for (const node of [...document.head.querySelectorAll(STYLE_QUERY)]) {
        if (!keep.has(styleKey(node))) node.remove();
    }
}

function setActiveNav(pathname: string): void {
    const current = normalizePath(pathname);
    document.querySelectorAll<HTMLAnchorElement>("[data-nav-links] a[href]").forEach((anchor) => {
        let path = "/";
        try {
            path = new URL(anchor.getAttribute("href") || "/", window.location.origin).pathname;
        } catch {
            path = "/";
        }
        const active = normalizePath(path) === current;
        anchor.classList.toggle("active", active);
        if (active) anchor.setAttribute("aria-current", "page");
        else anchor.removeAttribute("aria-current");
    });
}

function syncDescription(doc: Document): void {
    const content = doc.head.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
    const current = document.head.querySelector('meta[name="description"]');
    if (current) current.setAttribute("content", content);
}

function swapMain(doc: Document): HTMLElement {
    const next = doc.querySelector("main");
    const current = document.querySelector("main");
    if (!next || !(current instanceof HTMLElement)) throw new Error("missing main");
    next.querySelectorAll("script").forEach((script) => script.remove());
    current.replaceChildren(...[...next.childNodes].map((node) => document.importNode(node, true)));
    current.removeAttribute("aria-busy");
    return current;
}

function scrollToTarget(url: URL, push: boolean): void {
    if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        const target = document.getElementById(id);
        if (target) {
            target.scrollIntoView();
            return;
        }
    }
    const state = history.state as ShellState | null;
    const y = push ? 0 : state && typeof state.scrollY === "number" ? state.scrollY : 0;
    window.scrollTo(0, y);
}

function closeTransientNav(): void {
    document.dispatchEvent(new CustomEvent("nav:route"));
}

async function navigate(url: URL, push: boolean): Promise<void> {
    const id = ++requestId;
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;

    const main = document.querySelector("main");
    main?.setAttribute("aria-busy", "true");
    closeTransientNav();

    try {
        const html = await fetchPage(url, controller.signal);
        if (id !== requestId) return;
        const doc = new DOMParser().parseFromString(html, "text/html");
        if (!doc.querySelector("main")) throw new Error("missing main");

        await ensureStyles(doc);
        if (id !== requestId) return;

        if (push) {
            const leaving: ShellState = { persistentShell: true, scrollY: window.scrollY };
            history.replaceState(leaving, "");
            const entering: ShellState = { persistentShell: true, scrollY: 0 };
            history.pushState(entering, "", canonical(url));
        }

        const region = swapMain(doc);
        document.title = doc.title;
        syncDescription(doc);
        setActiveNav(url.pathname);
        pruneStyles(doc);
        scrollToTarget(url, push);
        region.focus({ preventScroll: true });
    } catch (error) {
        if (isAbort(error) || id !== requestId) return;
        console.warn("Persistent navigation failed; loading the page normally.", error);
        window.location.assign(canonical(url));
    } finally {
        if (id === requestId) {
            document.querySelector("main")?.removeAttribute("aria-busy");
            inFlight = null;
        }
    }
}

function onClick(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a");
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const url = navigableUrl(anchor);
    if (!url) return;

    event.preventDefault();
    if (isSameDocument(url)) {
        closeTransientNav();
        const next = canonical(url);
        const here = canonical(new URL(window.location.href));
        if (next !== here) {
            const state: ShellState = { persistentShell: true, scrollY: window.scrollY };
            history.replaceState(state, "", next);
        }
        scrollToTarget(url, !url.hash);
        return;
    }
    void navigate(url, true);
}

function onIntent(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a");
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const url = navigableUrl(anchor);
    if (url) prefetch(url);
}

export function startPersistentShell(): void {
    if (started) return;
    started = true;
    document.documentElement.dataset.shell = "persistent";

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const initial: ShellState = { persistentShell: true, scrollY: window.scrollY };
    history.replaceState(initial, "");

    document.addEventListener("click", onClick, true);
    // pointerover bubbles; touch devices miss it, so idle-prefetch the other routes too.
    document.addEventListener("pointerover", onIntent, true);
    document.addEventListener("focusin", onIntent);

    window.addEventListener("popstate", () => {
        void navigate(new URL(window.location.href), false);
    });

    const warm = () => {
        document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((anchor) => {
            const url = navigableUrl(anchor);
            if (url) prefetch(url);
        });
    };
    if ("requestIdleCallback" in window) requestIdleCallback(warm);
    else window.setTimeout(warm, 200);
}
