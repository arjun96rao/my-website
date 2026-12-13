export type LogoVariant = "b4" | "a2";

/**
 * Active navbar & favicon logo variant.
 * Both verified bounded-box variants live in `public/icons/`:
 * - "b4": Midnight Navy (#0B1B33) frame & letters with Bright Orange core (live default)
 * - "a2": Dark Frame (#050608) & letters with Bright Orange core (saved alternate)
 */
export const ACTIVE_LOGO_VARIANT: LogoVariant = "b4";

export interface NavItem {
  label: string;
  /**
   * Canonical URL. Pages build to `<name>/index.html`, which static hosts such as
   * Cloudflare Pages serve at `/<name>/` (and 308-redirect `/<name>` to), so keep
   * the trailing slash to avoid a redirect on every navigation.
   */
  href: string;
  /** Set to `true` once content is ready to expose the item in navigation. */
  visible: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Home", href: "/", visible: true },
  // Hidden while Projects is empty — flip `visible: true` once projects are added.
  { label: "Projects", href: "/projects/", visible: false },
  { label: "Timeline", href: "/timeline/", visible: true },
];
