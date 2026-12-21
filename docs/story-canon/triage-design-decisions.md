# Triage & Design Verdicts (Distilled From All 24 R1 + R2 Prototypes)

> Distilled from Arjun's 4-hour review of Round 1 (`P1–P8`) and Round 2 (`A1–D4`). Use this as the **Design Constitution** for both Track 1 (V1 Live Timeline) and Track 2 (Overnight Iterative Labs).

---

## 1. Layout & Shell Architecture Winners (Track 1 V1 Charter)

### What Won Clearly
| Source | Winning Principle to Carry Forward |
|---|---|
| **`R2 A3` (LOVE — Best of R2)** | **No-card vertical scrolling** (clean editorial lines & strong typographic scale—NO stacked React-card slop). Contextual custom icons beside each deep-dive button. Subtle line-stretch transition when entering a new section. Clean, uncluttered slide-over panel with clear visual hierarchy. |
| **`R1 P3` (LOVE — Best of R1)** | **Sticky split-field stage** (visual zone pinned left on desktop / top on mobile so the reader always knows where to look). Showing the takeaway/skill clearly (but bring it **up front before clicking**, fixing `P2`'s mistake). Highlighted overlapping vertical timeline spine on the left. |
| **`R2 B3` (Partial)** | **Era color-coding matching Home's Reef/Tokyo palette** (`scrubberThemeColors()` in `src/lib/lego3d/palettes.ts`), reused inside the expanded drawer. **Pinned era header/anchor** while scrolling vertically—bring this to **mobile too** (where B3 missed it). Relative-time proportional spacing on bottom rail + dot counts per era. |
| **`R2 C3` & `D4` (Partial)** | Minimal circular contextual icon buttons (subtle hover twist in `C3`), clean sectioned hierarchy inside side panels (`D4`), calm two-tone year typography (`D4`), unified clean mobile rhythm (`D2`/`D4`). |
| **`R1 P5` & `P7` (Micro-Cues)** | Smooth visual stage transitions between beats on scroll (`P7`) + subtle focus highlight / animation start when a beat enters view (`P5`). |
| **`R1 P8` & `R2 A1` (Scrubber)** | Bottom mobile-friendly scrubber that clicks/snaps cleanly to beats with quiet animated focus indicator (`A1`/`P8`)—but **MUST show relative passage of time** (not equal gaps!) and **MUST NOT be jittery**. |

### Hard Kills & Anti-Patterns (Never Repeat)
- **NO stacked identical card boxes** (`A1`, `P1`, `P2`, `D2` desktop).
- **NO repetitive chrome copy** (`"Tinker on stage"`, `"Read the story"` on every card) or repeated dates/org names (e.g., mentioning "UC San Diego" 3× or "i4NS" 4× in one card).
- **NO rainbow noise:** *"If everything is highlighted, it's as good as nothing being highlighted."* Reserve vibrant era colors for the spine/era header/accent; keep body calm.
- **NO broken scrolling or overlapping expanded sections** (`P1`, `P2`, `P6`).
- **NO clipped visualizations inside side panels** (`A4`).
- **NO hiding the "Why" / takeaway behind a click** (`P2`) — the takeaway is what *pulls* the visitor to read deeper.

---

## 2. Open Design Exploration for Track 1 V1 (Ideate Across Fable, Opus, Neon)
Arjun explicitly wants Track 1's 3 PRs to explore real variations on **Takeaway Signal Differentiation**:
- Not every beat is a hard "Skill"—beats also surface **Traits**, **Learnings**, and **Behaviors** (or a tighter 2-group or richer 4–6-group taxonomy).
- **Questions Track 1 agents should explore and ask Arjun about:**
  1. **Taxonomy count:** 2 categories (every beat has both) vs. 4 categories (`Skill / Trait / Learning / Behavior`, selective per beat) vs. more?
  2. **Visual language:** Word labels, icons only, or glyph + short label? Shape/border/weight differentiation vs. subtle tint?
  3. **Legend / Key:** Where does the key live so a first-time recruiter understands it in 2 seconds without cluttering the page?
  4. **Home ↔ Timeline flow & Brick Labels:** How clicking a Home LEGO era or brick lands on `/timeline/#<era-or-beat>`, and which brick labels in `src/lib/lego3d/blueprint.ts` should update to match the new Story Canon.

---

## 3. Chapter Visual Tier & Seed Summary (For Track 2 Background Workers)

| Tier | Chapters | Seed / Contamination Guard |
|---|---|---|
| **T1 · High Complexity** | **AmbyTech** (multi-beat), **Sitewise 3D Pivots**, **Custom Beyblades** (3D+2D physics), **Fusion Cooking 3D**, **Basketball (3D) & Volleyball (2D)** | AmbyTech: Fresh (`R1 P3` spirit only) · Sitewise: `R2` (fix pale colors) · Beyblade: Fresh (`R1 P3` customizability + decay graph, kill R2 ripcord) · Fusion: `R2` upgraded (drop Damascus) · Court Sports: `R2` upgraded (add free court & real volleyball fail state) |
| **T2 · Medium Complexity** | **Cerner** (multi-beat + Hadoop), **AI Native Day 1**, **UCSD Rady Clubs/Fluid UI**, **Publicis Sapient** (abstract UI), **Manipal CS/HCI/Sales**, **Poker EV**, **Pokémon ROM Builder**, **3D Printing / Additive Mfg** | Cerner: Blend `R1 P3` + `R2 A1` · AI Native: Blend (kill odometer) · Publicis: Fresh (abstract wireframes, auto-play) · Manipal: Fresh · Poker: Blend `R1 P3/P8` (auto-cycle + bet-size judgment, kill full table) · Pokémon ROM: Blend `R1 P3` lo-fi + short walk · 3D Print: Fresh lightweight |
| **T3 · Low / Auto-Play** | **i4NS Wildfire Radar**, **COVID Design Thinking**, **Dog Trainer → Biotech**, **Pokémon Type Icons**, **Bionicle & LEGO Technic**, **"Why?" Engine** | i4NS: `R2 A1` (95% ready!) · COVID: Fresh (kill 6-country hex) · Dog: `R1` (kill 7 paws & 3D wagging dog) · Pokémon Types: `R1 P3` icons + cycle · Bionicle: Fresh robotics/joints (no LEGO stack) · Why Engine: Fresh |

---

## 4. Reference Prototype Paths on Local Machine
- **Round 1 Timelines (`P1–P8`):** `D:\Personal\Personal Projects\my-website-gh-prototypes\timelines\`
- **Round 2 Prototypes (`A1–D4` & `forge/`):** `D:\Personal\Personal Projects\my-website-gh-prototypes-r2\`
- **Production Astro Repo:** `D:\Personal\Personal Projects\my-website-gh\`
