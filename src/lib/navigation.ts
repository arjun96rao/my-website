/**
 * Shared by the build (active-link markup) and the browser (client router and navbar).
 */

/** Fired on `document` when a client-side navigation starts (link click or Back/Forward). */
export const NAVIGATE_START = "site:navigate-start";

/**
 * Fired on `document` right after the new page's `<main>` is in place and
 * `location` points at it. Page scripts that must run on every visit listen for it.
 */
export const PAGE_SWAP = "site:page-swap";

/** `/timeline/` and `/timeline` are the same page: drop trailing slashes, keep `/`. */
export const normalizePath = (pathname: string): string => {
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
};
