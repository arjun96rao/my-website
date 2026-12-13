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
  href: string;
  /** Set to `true` once content is ready to expose the item in navigation. */
  visible: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Home", href: "/", visible: true },
  // Hidden while Projects is empty — flip `visible: true` once projects are added.
  { label: "Projects", href: "/projects", visible: false },
  { label: "Timeline", href: "/timeline", visible: true },
];

/** Normalize route paths so `/`, `/index.html`, `/timeline`, and `/timeline/` match consistently. */
export function normalizePath(pathname: string): string {
  const withoutIndex = pathname.replace(/\/index\.html$/i, "");
  const trimmed = withoutIndex.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}
