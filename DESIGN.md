# Design System

Tokens live in `src/styles/globals.css`. Use the variables and never hard-code hex values in components.

## Color

| Token | Hex | Role |
|---|---|---|
| `--orange` | `#F26A1B` | Title bar background, small accents (dots, focus). Same orange as the logo. |
| `--orange-bright` | `#FF8A3D` | Accent **text** on navy: taglines, links, highlights. |
| `--yellow` | `#F6C21A` | Logo yellow. Rare highlight only. |
| `--navy` | `#0B1B33` | Page background, and text on the orange bar. |
| `--graphite` | `#1C2B40` | Third color (blue-gray surface): cards, chips, panels. |
| `--line` | `#2C3E57` | Borders and dividers on navy or graphite. |
| `--text` | `#E8EEF6` | Primary text on navy. |
| `--muted` | `#93A3B8` | Secondary text on navy. |

**Proportions:** navy about 70% (the canvas), graphite about 20% (surfaces), orange about 10% (bar and accents).

**Contrast (WCAG 2.1):**

| Pair | Ratio | Result |
|---|---|---|
| navy on orange (bar text) | 5.62 | AA |
| text on navy | 14.76 | AAA |
| muted on navy | 6.70 | AA |
| text on graphite | 12.25 | AAA |
| muted on graphite | 5.56 | AA |
| orange-bright on navy | 7.35 | AAA |
| orange on navy | 5.62 | AA (for large text or accents) |

## Logo

- Use the three supplied files in `public/icons/` exactly as provided. Never recolor them or put a tile or background behind them.
- Place the logo directly on the orange bar. The arrows sit inside the black body, so they stay visible.
- The navbar logo loops through the three files in shuffled order at irregular 4–20 s intervals (`src/components/Logo.astro`). The same file never shows twice in a row. It stays fixed on `aR-logo-yellow-orange` when the visitor has turned on reduced motion, and the loop pauses while the tab is hidden.
- Favicon: `aR-logo-yellow-orange.svg`.

## Typography

Both fonts are self-hosted via Fontsource packages, with no Google Fonts requests.

| Role | Font | Weights | Use |
|---|---|---|---|
| Display | **Michroma** (`--font-display`) | 400 only | Wordmark, h1/h2, hero name. Wide letterforms, so keep it short. |
| Body / UI | **Space Grotesk Variable** (`--font-body`) | 300–700 | 400 body, 500 taglines, 600 nav/UI labels, 700 h3 and emphasis. |

**Scale:**

| Element | Font | Size |
|---|---|---|
| H1 | Michroma | `clamp(2.25rem, 7vw, 5rem)` |
| H2 | Michroma | about 1.5rem |
| H3 | Space Grotesk 700 | 1.125rem |
| Body | Space Grotesk 400 | 1rem, line-height 1.6 |
| Nav | Space Grotesk 600 | 0.875rem, uppercase, letter-spacing 0.08em |
| Tagline | Space Grotesk 500 | uppercase, letter-spacing 0.2em, `--orange-bright` |

## Shape and layout

- Radius: `--radius` = 10px.
- Bar height: `--bar-h` = 72px.
- Content max width: 1200px, with 1.25rem side padding.
- Nav items are disabled (45% opacity, `aria-disabled`) until their pages exist. They hide below 520px.
