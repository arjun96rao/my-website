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

- Bounded-box isometric `original-framed` (`Original + Frame`, 1.7:1 ratio, `w = 28.9`, `g = 17.4`, `t = 24`, twin arrows `Ha = Hr = 28.9`) hexagonal aR SVGs live in `public/icons/b4/` and `public/icons/a2/`.
  - **B4 (`public/icons/b4/`, live default):** Midnight Navy (`#0B1B33`) hex ring and letters over Bright Orange (`#F26A1B`) core — unifies with `--navy` typography on the `--orange` bar.
  - **A2 (`public/icons/a2/`, saved alternate):** Carbon Black (`#050608`) hex ring and letters over Bright Orange (`#F26A1B`) core.
  - Switch between variants in `src/config/site.ts` (`ACTIVE_LOGO_VARIANT`).
- Place the logo directly on the orange bar (`44 × 51px`, matching the `276.48 : 319.25` hex aspect ratio). Never put a box or tile behind it.
- The navbar logo neon-flickers between the three stacked state SVGs inlined at build time (`src/components/Logo.astro`). Once per visit (the header persists across page navigations, see below), a script generates a random 100-step sequence and compiles it into Web Animations API opacity tracks (`element.animate`, `steps(1, end)`), one per stacked layer. After that the browser loops the sequence and no JavaScript runs.
  - **Timing:** each step holds for 20–700 ms. Holds are heavily skewed toward quick 20–250 ms bursts, with an occasional longer hold of up to 700 ms (`20 + random^2.5 × 680`).
  - **Order:** step 0 is the statically lit `aR-hex-yellow-orange.svg`, so starting the animation never jumps away from the frame already on screen. Because all three SVGs are inlined at build time, no frame can paint blank while decoding. Each later step switches to one of the two *other* files, so the same file never shows twice in a row. The last step also differs from the first, so the loop seam never repeats either. Exactly one layer is visible at any moment.
  - **Reduced motion:** when the visitor turns on reduced motion (checked live), the animations are cancelled and the logo stays fixed on `aR-hex-yellow-orange.svg`. The same static frame shows if the browser has no Web Animations support.
  - Each `<Logo />` instance animates on its own, so several on one page never interfere.
- Favicon: dedicated 16px optical master (`/icons/b4/favicon.svg`, solid `aR` silhouettes with 1.39px whole-pixel gaps and no sub-pixel arrow noise).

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
- Navigation items are configured in `src/config/site.ts` (`Home`, `Projects`, `Timeline`; `Projects` is hidden via `visible: false` until projects exist). Hrefs use the canonical trailing slash (`/timeline/`), matching the `timeline/index.html` build output, so static hosts never redirect.
- The title bar is persistent. Every page is a complete static HTML file, but once one has loaded, `src/scripts/router.ts` fetches same-site pages (with hover/focus/touch and idle navbar prefetch) and swaps only `<main>` and page-owned `<head>` differences. The header, logo animation and menu are never re-rendered, and there is no View Transition snapshot. The active tab, `aria-current` and the mobile menu follow every navigation, including Back/Forward and same-page taps. Anything unexpected (including 404s served by `src/pages/404.astro`) falls back to a normal page load. Add `data-native-nav` to a link to opt it out, or `data-rerun` on a page `<script>` (or listen for `site:page-swap`) to re-run on revisits.
- `html` reserves the scrollbar gutter (`scrollbar-gutter: stable`) so pages of different heights never shift the centered bar.
- Navigation buttons use uniform raised embossed 60° elongated hexagon keycaps (`--hx-k = 0.288675`, matching the hexagonal logo geometry) across both desktop (`38px` tall) and mobile (`46px` tall), with a directional bevel, tactile inset clickdown on press, and no dark outer outline.
  - **Active state (Variant C3):** bold `--navy` text (`700`) framed by a parallel `4px` `--navy` inner hex border inside the raised keycap face, matching the weight of the B4 logo hex frame (`~3.8px`) and mobile hamburger bars (`4px`).
  - Every keycap reserves its bold width (a hidden bold copy of the label on `::after`; the keycap face sits on `::before` and the inner ring is absolutely positioned), so moving the active state never shifts its neighbours.
- Desktop (`> 640px`): visible keycaps appear in plain view on the right of the `--orange` bar.
- Mobile (`<= 640px`): inline keycaps collapse into a borderless `--navy` hamburger icon whose `4px` bar thickness matches the hexagon ring (`t = 24` at 44px width ≈ 3.8px). Opening the menu dims the home screen behind a non-interactive backdrop and floats dynamic-width raised hex keycaps below the icon.

## Timeline (`/timeline/`)

The Home tower, unrolled: six eras, newest first, so the top of the page is the top brick. Copy lives in `src/data/timeline-beats.ts` only (a curated subset; nothing from `docs/story-canon/` is ever imported or bundled) and ships as HTML, never as a JavaScript bundle.

- **No cards.** A beat is a row on its era's spine, separated by hairlines: date, title, what happened (one verb sentence), then what it shows. Lead beats are set large, compact beats take a line or two. A date is shown only when it says more than the era's range.
- **Nothing above the first era.** The page opens with its title, the era jump and the newest era; there is no lede, legend or era index.
- **Era jump.** One bar for the whole page, pinned under the title bar (`src/components/timeline/EraJump.astro`): the six eras as tabs in page order, a short word (`short` in `TIMELINE_PAGE_ERAS`) on a rule of that era's hue, `40px` tall on touch screens. The script lights the tab of the era being read. It is the only way to skip between eras and there is exactly one of it: never repeat it inside an era.
- **Pinned era context.** Under the era jump each era pins its own name and range (and, on wide screens, a blurb and a visual stage): a sticky left column from `900px` up, a slim sticky bar below that.
- **Icons are pictures of the story, never controls.** A beat's icon sits on a button, so it must not be a glyph that already means an action in everyday apps (a funnel filters, a microphone records, a phone calls, a sparkle generates, a gear or sliders open settings). Draw something from the story instead: a lectern for a talk, a headset for a VR capstone, bunting for a college fest.
- **Voice.** Arjun tells it himself: first person, full sentences, commas at most (no colons, semicolons or dashes inside a sentence). A title names the thing itself (the job, the program, the project) and the line under it says what happened there. "Era" is this site's own word and never appears in the copy. The build checks the punctuation and the "era" rule.
- **Era colour** comes from the sculpture's palettes (`scrubberThemeColors()`), as `--era`, `--era-bright`, `--era-glow` and `--era-rest`. It lights only the spine, the era's name and rule, the active dot and the drawer's accent. Body copy stays `--text` / `--muted`.
- **Takeaway signals** are told apart by glyph and type, never by colour:

  | Kind | Means | Glyph | Set as |
  |---|---|---|---|
  | Skill | can do | stud | noun, tracked capitals |
  | Trait | how the work gets done | logo hexagon | adjective, sentence case |
  | Lesson | what stuck | quotation mark | one italic sentence, at most one per beat |

  Skills and traits come from two closed vocabularies; a beat carries one to three. What happened (the behaviour) is not a tag: it is the beat's hook line. The page shows no legend: the glyph and the type carry the kind, a tooltip names it, and a screen reader hears it in front of each signal.
- **Deep dive.** The round button holding the beat's own icon opens a drawer (`<dialog>`): a right slide-over on wide screens, a bottom sheet on narrow ones, with Story, What it shows and Connects to. Without JavaScript the stories stand open in place.
- **Home → Timeline.** A double-tap on a brick (or Enter while it is pinned) lands on that brick's beat, `/timeline/#<era>-<beat>`; a build plate lands on its era. The join is `BRICK_BEAT` in `src/lib/home/topology.ts`, and the build fails if a brick, a beat or a link is missing (`src/data/timeline-check.ts`).
- **Exhibits.** Every beat has a visual slot on the stage (4 : 3) and in the drawer (16 : 10). V1 shows the beat's icon; an exhibit takes the slot by registering under the beat's id in `src/exhibits/registry.ts`, which documents the whole contract.

## Theme

Two era palettes, Tokyo Synth Glass (default) and Bioluminescent Reef, picked in the Home sculpture's settings. The choice is the visitor's for the whole site: it is stored (`src/lib/theme.ts`, `localStorage`) and worn by the sculpture, the Home scrubber and the timeline across pages, reloads and return visits. Era-coded parts must read the `--era*` variables (or `scrubberThemeColors()`), never a fixed hue.
