/**
 * Visual-Slot Plug-In Contract (Track 1 V1 → Track 2 Interactive Exhibits).
 *
 * Track 2 workers plug any T1/T2/T3 exhibit into `VISUAL_REGISTRY` by mapping
 * `beatId -> () => import("./exhibits/<beat>")` with zero changes to the timeline
 * shell, scroll observer, drawer, or persistent client router.
 *
 * In V1, every beat renders a lightweight, theme-reactive architectural SVG schematic
 * with subtle CSS micro-motion while active (paused off-screen & under reduced motion).
 */
import type { TimelineBeat } from "../../data/timeline-beats";
import type { ScrubberEraColors, ThemeId } from "../lego3d/palettes";

export interface VisualSlotContext {
  readonly container: HTMLElement;
  readonly beat: TimelineBeat;
  readonly theme: ThemeId;
  readonly eraColors: ScrubberEraColors;
  readonly reducedMotion: boolean;
  readonly mode: "stage" | "drawer";
}

export interface VisualModuleHandle {
  onEnter(): void;
  onLeave(): void;
  setTheme(theme: ThemeId, colors: ScrubberEraColors): void;
  resize?(width: number, height: number): void;
  destroy(): void;
}

export type VisualModuleFactory = (
  ctx: VisualSlotContext,
) => VisualModuleHandle | Promise<VisualModuleHandle>;

/**
 * Dynamic exhibit registry for Track 2 drop-ins.
 * Example: `"cerner-hadoop": () => import("./exhibits/cerner-hadoop").then((m) => m.create)`
 */
export const VISUAL_REGISTRY: Partial<Record<string, () => Promise<VisualModuleFactory>>> = {};

/**
 * Bespoke lightweight vector schematics per beat (360×210 coordinate grid).
 * Uses `var(--vs-accent)` and `var(--vs-bright)` so Tokyo/Reef swaps crossfade seamlessly.
 */
function schematicSvgFor(beatId: string): string {
  switch (beatId) {
    case "ambytech-ai-pm":
      return `
        <g class="vs-grid" opacity="0.22">
          <path d="M40 165H320M40 120H320M40 75H320M100 35V175M180 35V175M260 35V175" stroke="currentColor" stroke-width="0.6" stroke-dasharray="2 4"/>
        </g>
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <rect x="48" y="48" width="76" height="34" rx="6"/>
          <rect x="48" y="128" width="76" height="34" rx="6"/>
          <rect x="236" y="88" width="76" height="34" rx="6" stroke="var(--vs-bright)"/>
          <circle cx="180" cy="105" r="24" stroke="var(--vs-bright)" stroke-width="1.6"/>
          <path d="M124 65C148 65 148 92 157 98M124 145C148 145 148 118 157 112M204 105H236" class="vs-flow"/>
        </g>
        <g fill="currentColor" font-size="8.5" letter-spacing="1.2" text-anchor="middle" opacity="0.82">
          <text x="86" y="68">AI ENG</text>
          <text x="86" y="148">FE · BE</text>
          <text x="180" y="108" fill="var(--vs-bright)">PM</text>
          <text x="274" y="108">AGENTIC</text>
        </g>`;

    case "ambytech-context-layer":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="38" y="46" width="54" height="68" rx="4"/>
          <path d="M48 62H82M48 74H76M48 86H82M48 98H68" opacity="0.65"/>
          <rect x="132" y="54" width="24" height="22" rx="3" stroke="var(--vs-bright)"/>
          <rect x="132" y="82" width="44" height="30" rx="3" stroke="var(--vs-bright)"/>
          <rect x="132" y="118" width="32" height="18" rx="3"/>
          <rect x="218" y="48" width="104" height="112" rx="8" stroke="var(--vs-bright)" stroke-width="1.5"/>
          <path d="M92 80H128M176 96H216" class="vs-flow"/>
          <circle cx="250" cy="88" r="5" fill="var(--vs-bright)" class="vs-pulse"/>
          <circle cx="290" cy="78" r="4"/>
          <circle cx="284" cy="126" r="5"/>
          <circle cx="246" cy="130" r="3.5"/>
          <path d="M250 88L290 78L284 126L246 130Z" opacity="0.7"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="65" y="132">1K+ PDF</text>
          <text x="152" y="156">DYNAMIC CHUNKS</text>
          <text x="270" y="176" fill="var(--vs-bright)">CONTEXT LAYER</text>
        </g>`;

    case "ambytech-platform":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="44" y="42" width="74" height="106" rx="8"/>
          <path d="M62 56H100M56 76H106M56 92H92M56 108H102" opacity="0.6"/>
          <rect x="144" y="50" width="96" height="68" rx="6" stroke="var(--vs-bright)"/>
          <path d="M144 66H240M176 66V118" opacity="0.65"/>
          <rect x="144" y="132" width="172" height="30" rx="6" stroke="var(--vs-bright)"/>
          <path d="M118 96H144M192 118V132M278 96V132" class="vs-flow"/>
          <rect x="256" y="50" width="60" height="46" rx="6"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1" text-anchor="middle" opacity="0.8">
          <text x="81" y="164">FLUTTER</text>
          <text x="192" y="42">WORKBENCH</text>
          <text x="286" y="76">CONFIG</text>
          <text x="230" y="150" fill="var(--vs-bright)">CLOUD + AI BACKEND</text>
        </g>`;

    case "ambytech-pov-kit":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <!-- Unit 1: Separate Bone-Conduction Headset + Boom Mic -->
          <path d="M58 112C58 70 116 70 116 112" stroke-width="1.6"/>
          <rect x="48" y="106" width="16" height="24" rx="5" stroke="var(--vs-bright)"/>
          <rect x="110" y="106" width="16" height="24" rx="5"/>
          <path d="M64 124C76 140 94 142 108 138" stroke="var(--vs-bright)"/>
          <circle cx="111" cy="137" r="3" fill="var(--vs-bright)" class="vs-pulse"/>
          <!-- Divider -->
          <path d="M168 44V164" stroke="currentColor" stroke-dasharray="3 5" opacity="0.3"/>
          <!-- Unit 2: Safety Glasses + Top 3D-Printed Brow Clip POV Camera -->
          <path d="M196 104H318" stroke-width="1.6"/>
          <rect x="200" y="104" width="48" height="34" rx="10"/>
          <rect x="266" y="104" width="48" height="34" rx="10"/>
          <rect x="239" y="78" width="36" height="20" rx="4" stroke="var(--vs-bright)" stroke-width="1.6"/>
          <circle cx="257" cy="88" r="4.5" stroke="var(--vs-bright)" class="vs-pulse"/>
          <path d="M275 88C296 88 308 100 310 124" stroke-dasharray="2 3" opacity="0.7"/>
        </g>
        <g fill="currentColor" font-size="7.8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="87" y="162">UNIT 1 · BONE-COND + MIC</text>
          <text x="257" y="162" fill="var(--vs-bright)">UNIT 2 · GLASSES + TOP CLIP</text>
        </g>`;

    case "ai-native":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <path d="M40 156H320" opacity="0.35"/>
          <path d="M40 132C78 70 110 144 150 86C190 36 226 126 266 72C288 46 304 60 320 56" opacity="0.45" stroke-dasharray="4 4"/>
          <path d="M40 150C98 144 148 128 206 102C250 82 286 64 320 48" stroke="var(--vs-bright)" stroke-width="1.8" class="vs-flow"/>
          <circle cx="120" cy="134" r="3.5" fill="var(--vs-bright)"/>
          <circle cx="206" cy="102" r="4" fill="var(--vs-bright)"/>
          <circle cx="302" cy="56" r="4.5" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" opacity="0.78">
          <text x="44" y="48">HYPE WAVE</text>
          <text x="208" y="138" fill="var(--vs-bright)">SHIPPED RELIABILITY</text>
          <text x="40" y="174">NOV 2022</text>
          <text x="284" y="174">NOW</text>
        </g>`;

    case "ucsd-rady":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <polygon points="180,40 226,66 226,118 180,144 134,118 134,66" stroke="var(--vs-bright)"/>
          <circle cx="102" cy="126" r="24"/>
          <circle cx="258" cy="126" r="24"/>
          <circle cx="180" cy="92" r="14" stroke="var(--vs-bright)" class="vs-pulse"/>
          <path d="M126 116L138 110M234 116L222 110" opacity="0.7"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.82">
          <text x="102" y="129">TECH</text>
          <text x="180" y="95" fill="var(--vs-bright)">RSA</text>
          <text x="258" y="129">BIO</text>
          <text x="180" y="170">STEM MBA · DEAN'S AWARD</text>
        </g>`;

    case "ucsd-fluid-ui":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="42" y="48" width="96" height="106" rx="6" opacity="0.65"/>
          <rect x="52" y="60" width="76" height="14" rx="2"/>
          <rect x="52" y="82" width="34" height="60" rx="2"/>
          <rect x="94" y="82" width="34" height="26" rx="2"/>
          <rect x="94" y="116" width="34" height="26" rx="2"/>
          <path d="M150 101H208" stroke="var(--vs-bright)" class="vs-flow"/>
          <path d="M201 95L210 101L201 107" stroke="var(--vs-bright)"/>
          <rect x="222" y="48" width="96" height="106" rx="6" stroke="var(--vs-bright)"/>
          <rect x="232" y="60" width="76" height="44" rx="3" stroke="var(--vs-bright)" class="vs-pulse"/>
          <rect x="232" y="112" width="34" height="30" rx="2"/>
          <rect x="274" y="112" width="34" height="30" rx="2"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="90" y="172">FIXED SITE</text>
          <text x="270" y="172" fill="var(--vs-bright)">FLUID PERSONAL SCHEMA</text>
        </g>`;

    case "ucsd-3d-printing":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <path d="M96 152L180 176L264 152L180 128Z" opacity="0.5"/>
          <path d="M120 132L180 150L240 132"/>
          <path d="M120 116L180 134L240 116" stroke="var(--vs-bright)"/>
          <path d="M120 100L180 118L240 100" stroke="var(--vs-bright)" class="vs-pulse"/>
          <path d="M120 84L180 102L240 84" opacity="0.75"/>
          <path d="M180 38V68L170 78H190L180 68" stroke="var(--vs-bright)"/>
          <path d="M72 86V146M67 92L72 86L77 92M67 140L72 146L77 140" opacity="0.6"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="58" y="118">Z</text>
          <text x="292" y="114" fill="var(--vs-bright)">DFM STRESS</text>
        </g>`;

    case "ucsd-i4ns":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.2">
          <circle cx="180" cy="104" r="64" opacity="0.45"/>
          <circle cx="180" cy="104" r="42" stroke-dasharray="3 4" opacity="0.65"/>
          <circle cx="180" cy="104" r="20"/>
          <path d="M180 40V168M116 104H244" opacity="0.24"/>
          <path d="M180 104L226 60" stroke="var(--vs-bright)" stroke-width="1.6" class="vs-radar"/>
          <circle cx="212" cy="82" r="5" stroke="var(--vs-bright)" class="vs-pulse"/>
          <circle cx="154" cy="126" r="3.5" fill="var(--vs-accent)"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" opacity="0.78">
          <text x="252" y="64" fill="var(--vs-bright)">MQ-9 RECON</text>
          <text x="42" y="164">IGNITION → CONTAINMENT</text>
        </g>`;

    case "ucsd-publicis":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="34" y="66" width="60" height="68" rx="6"/>
          <rect x="112" y="56" width="60" height="88" rx="6"/>
          <rect x="190" y="66" width="60" height="68" rx="6" stroke="var(--vs-bright)"/>
          <rect x="268" y="50" width="60" height="100" rx="6" stroke="var(--vs-bright)"/>
          <path d="M94 100H112M172 100H190M250 100H268" class="vs-flow"/>
          <circle cx="64" cy="92" r="10"/>
          <path d="M124 76H160M124 92H154M124 108H160M202 86H238M202 104H228M280 74H316M280 94H316M280 120H304" opacity="0.72"/>
        </g>
        <g fill="currentColor" font-size="7.5" letter-spacing="1" text-anchor="middle" opacity="0.78">
          <text x="64" y="156">DISCOVER</text>
          <text x="142" y="164">COMPARE</text>
          <text x="220" y="156">PURCHASE</text>
          <text x="298" y="168" fill="var(--vs-bright)">OWN</text>
        </g>`;

    case "ucsd-sitewise":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <circle cx="72" cy="130" r="16" opacity="0.5"/>
          <circle cx="176" cy="76" r="16" opacity="0.65"/>
          <circle cx="282" cy="112" r="24" stroke="var(--vs-bright)" stroke-width="1.6"/>
          <circle cx="282" cy="112" r="10" stroke="var(--vs-bright)" class="vs-pulse"/>
          <path d="M88 122L160 84" stroke-dasharray="4 4"/>
          <path d="M192 82L258 104" stroke="var(--vs-bright)" class="vs-flow"/>
          <path d="M262 112H302M282 92V132" opacity="0.5"/>
        </g>
        <g fill="currentColor" font-size="7.8" letter-spacing="1" text-anchor="middle" opacity="0.8">
          <text x="72" y="164">01 WAREHOUSE</text>
          <text x="176" y="48">02 BIOTECH</text>
          <text x="282" y="154" fill="var(--vs-bright)">03 MESH</text>
        </g>`;

    case "covid-dog-biotech":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.35">
          <path d="M46 105C88 55 128 155 170 105C212 55 252 155 294 105" stroke="var(--vs-bright)" class="vs-flow"/>
          <path d="M46 105C88 155 128 55 170 105C212 155 252 55 294 105" opacity="0.65"/>
          <path d="M192 84V126M212 78V132M232 84V126M252 126V84M272 126V84" opacity="0.55"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="96" y="168">BEHAVIORAL LOOP</text>
          <text x="246" y="168" fill="var(--vs-bright)">VET BIOTECH</text>
        </g>`;

    case "covid-design-thinking":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <circle cx="100" cy="102" r="32"/>
          <circle cx="180" cy="102" r="32" stroke="var(--vs-bright)"/>
          <circle cx="260" cy="102" r="32"/>
          <path d="M132 102H148M212 102H228" stroke="var(--vs-bright)" class="vs-flow"/>
          <circle cx="180" cy="102" r="6" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="7.8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="100" y="154">EMPATHIZE</text>
          <text x="180" y="154" fill="var(--vs-bright)">ITERATE</text>
          <text x="260" y="154">PROTOTYPE</text>
        </g>`;

    case "cerner-hadoop":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <path d="M42 64H132L160 88H200L228 64H318"/>
          <path d="M42 140H132L160 116H200L228 140H318"/>
          <path d="M42 102H318" stroke="var(--vs-bright)" stroke-width="1.8" class="vs-flow"/>
          <rect x="154" y="84" width="52" height="36" rx="6" stroke="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8.2" letter-spacing="1.1" text-anchor="middle" opacity="0.82">
          <text x="90" y="48">−90% LOAD</text>
          <text x="270" y="48" fill="var(--vs-bright)">3× THROUGHPUT</text>
          <text x="180" y="168">MAPREDUCE REWRITE</text>
        </g>`;

    case "cerner-prod-ops":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="48" y="46" width="264" height="114" rx="8"/>
          <path d="M48 68H312" opacity="0.45"/>
          <circle cx="64" cy="57" r="2.5" fill="var(--vs-bright)"/>
          <circle cx="76" cy="57" r="2.5" fill="var(--vs-accent)"/>
          <path d="M68 92H154M68 110H220M68 128H188" opacity="0.65"/>
          <path d="M236 106L252 122L284 88" stroke="var(--vs-bright)" stroke-width="1.8" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="180" y="178">US + INDIA LIVE TRIAGE</text>
        </g>`;

    case "cerner-devcon":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <circle cx="116" cy="102" r="26" stroke="var(--vs-bright)"/>
          <path d="M156 80C172 90 172 114 156 124M172 68C196 86 196 118 172 136M190 56C222 80 222 124 190 148" class="vs-flow"/>
          <rect x="244" y="64" width="64" height="76" rx="6"/>
          <path d="M256 86L266 96L284 78M256 116H294" stroke="var(--vs-bright)"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="116" y="105" fill="var(--vs-bright)">2× TALK</text>
          <text x="276" y="158">FAIL-FIRST TESTS</text>
        </g>`;

    case "cerner-pop-health":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.4">
          <path d="M40 108H106L124 64L148 142L170 84L188 108H320" stroke="var(--vs-bright)" class="vs-flow"/>
          <circle cx="124" cy="64" r="4" fill="var(--vs-bright)" class="vs-pulse"/>
          <circle cx="170" cy="84" r="3.5"/>
          <path d="M40 148H320" opacity="0.25"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="180" y="170">SEPSIS · VTE · READMISSION ANALYTICS</text>
        </g>`;

    case "manipal-applied-cs":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.25">
          <rect x="44" y="62" width="102" height="80" rx="6" opacity="0.45" stroke-dasharray="4 4"/>
          <path d="M62 88H128M62 104H128M62 120H108" opacity="0.4"/>
          <polygon points="248,46 302,76 302,134 248,164 194,134 194,76" stroke="var(--vs-bright)" stroke-width="1.5"/>
          <path d="M194 76L248 106L302 76M248 106V164" stroke="var(--vs-bright)"/>
          <circle cx="248" cy="106" r="5" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="95" y="160">ROTE</text>
          <text x="248" y="182" fill="var(--vs-bright)">APPLIED CS + VR GLOVE</text>
        </g>`;

    case "manipal-sponsorships":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <circle cx="88" cy="104" r="20" stroke="var(--vs-bright)"/>
          <circle cx="272" cy="60" r="14"/>
          <circle cx="272" cy="104" r="14" stroke="var(--vs-bright)"/>
          <circle cx="272" cy="148" r="14"/>
          <path d="M108 100L258 60M108 104H258M108 108L258 148" class="vs-flow"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="88" y="107" fill="var(--vs-bright)">PITCH</text>
          <text x="272" y="178">LOCAL · STATE · NATIONAL</text>
        </g>`;

    case "manipal-poker":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <rect x="52" y="54" width="44" height="62" rx="5"/>
          <rect x="104" y="54" width="44" height="62" rx="5"/>
          <rect x="156" y="54" width="44" height="62" rx="5" stroke="var(--vs-bright)"/>
          <path d="M224 148C246 132 262 76 312 64" stroke="var(--vs-bright)" stroke-width="1.6" class="vs-flow"/>
          <path d="M224 148H316" opacity="0.35"/>
          <circle cx="284" cy="78" r="4" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="74" y="88">FLOP</text>
          <text x="126" y="88">TURN</text>
          <text x="178" y="88" fill="var(--vs-bright)">RIVER</text>
          <text x="270" y="168" fill="var(--vs-bright)">+EV CURVE</text>
        </g>`;

    case "origins-cooking":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <ellipse cx="180" cy="144" rx="76" ry="16"/>
          <ellipse cx="180" cy="122" rx="68" ry="14" stroke="var(--vs-bright)"/>
          <ellipse cx="180" cy="100" rx="62" ry="13"/>
          <ellipse cx="180" cy="78" rx="54" ry="11" stroke="var(--vs-bright)" class="vs-pulse"/>
          <path d="M84 62L134 78M276 62L226 78" class="vs-flow"/>
        </g>
        <g fill="currentColor" font-size="7.8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="68" y="54">SPICE</text>
          <text x="292" y="54">TECHNIQUE</text>
          <text x="180" y="178" fill="var(--vs-bright)">LAYERED FUSION</text>
        </g>`;

    case "origins-pokemon-roms":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.15">
          <rect x="68" y="42" width="224" height="120" rx="4"/>
          <path d="M100 42V162M132 42V162M164 42V162M196 42V162M228 42V162M260 42V162" opacity="0.28"/>
          <path d="M68 72H292M68 102H292M68 132H292" opacity="0.28"/>
          <rect x="100" y="72" width="32" height="30" fill="var(--vs-accent)" fill-opacity="0.16"/>
          <rect x="196" y="102" width="32" height="30" fill="var(--vs-bright)" fill-opacity="0.22" stroke="var(--vs-bright)"/>
          <path d="M84 117H180V87H244" stroke="var(--vs-bright)" stroke-width="1.7" class="vs-flow"/>
          <circle cx="244" cy="87" r="4" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="180" y="180">8-BIT ENCOUNTER &amp; MAP ENGINE</text>
        </g>`;

    case "origins-court-sports":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <path d="M44 152H316" opacity="0.4"/>
          <path d="M72 140Q178 28 282 104" stroke="var(--vs-bright)" stroke-width="1.6" stroke-dasharray="5 4" class="vs-flow"/>
          <circle cx="72" cy="140" r="8" stroke="var(--vs-bright)"/>
          <path d="M276 92V152M262 104H294" stroke-width="1.5"/>
          <circle cx="282" cy="104" r="4" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="180" y="174">TRAJECTORY &amp; TEAM RHYTHM</text>
        </g>`;

    case "origins-beyblades":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <circle cx="122" cy="102" r="44"/>
          <circle cx="122" cy="102" r="24" stroke="var(--vs-bright)" stroke-dasharray="6 4" class="vs-spin"/>
          <circle cx="122" cy="102" r="6" fill="var(--vs-bright)"/>
          <path d="M196 144H316M196 64V144" opacity="0.35"/>
          <path d="M198 70C226 76 254 96 312 136" stroke="var(--vs-bright)" stroke-width="1.6" class="vs-flow"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.78">
          <text x="122" y="166">MASS · TORQUE</text>
          <text x="256" y="166" fill="var(--vs-bright)">RPM DECAY</text>
        </g>`;

    case "origins-pokemon-types":
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.3">
          <polygon points="180,44 238,144 122,144"/>
          <circle cx="180" cy="44" r="10" stroke="var(--vs-bright)" fill="var(--navy)"/>
          <circle cx="238" cy="144" r="10" stroke="var(--vs-bright)" fill="var(--navy)"/>
          <circle cx="122" cy="144" r="10" stroke="var(--vs-bright)" fill="var(--navy)"/>
          <circle cx="180" cy="110" r="5" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="180" y="174">DUAL-TYPE INTERACTION GRAPH</text>
        </g>`;

    case "origins-bionicle":
    default:
      return `
        <g stroke="var(--vs-accent)" fill="none" stroke-width="1.35">
          <circle cx="94" cy="134" r="14"/>
          <circle cx="176" cy="96" r="18" stroke="var(--vs-bright)"/>
          <circle cx="264" cy="70" r="14"/>
          <circle cx="254" cy="142" r="12"/>
          <path d="M107 128L160 104M194 91L250 74M191 106L244 136" stroke="var(--vs-bright)" class="vs-flow"/>
          <circle cx="176" cy="96" r="5" fill="var(--vs-bright)" class="vs-pulse"/>
        </g>
        <g fill="currentColor" font-size="8" letter-spacing="1.1" text-anchor="middle" opacity="0.8">
          <text x="180" y="176">BALL-SOCKET JOINTS &amp; ELECTRONICS</text>
        </g>`;
  }
}

function createSchematicVisual(ctx: VisualSlotContext): VisualModuleHandle {
  const root = document.createElement("div");
  root.className = `vs-schematic vs-schematic--${ctx.mode}`;
  root.dataset.active = "false";
  root.style.setProperty("--vs-accent", ctx.eraColors.active);
  root.style.setProperty("--vs-bright", ctx.eraColors.bright);
  root.style.setProperty("--vs-glow", ctx.eraColors.glow);

  root.innerHTML =
    `<svg class="vs-svg" viewBox="0 0 360 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">` +
    schematicSvgFor(ctx.beat.id) +
    `</svg>` +
    `<p class="vs-caption">${ctx.beat.schematicCaption}</p>`;

  ctx.container.replaceChildren(root);

  return {
    onEnter() {
      root.dataset.active = ctx.reducedMotion ? "static" : "true";
    },
    onLeave() {
      root.dataset.active = "false";
    },
    setTheme(_theme, colors) {
      root.style.setProperty("--vs-accent", colors.active);
      root.style.setProperty("--vs-bright", colors.bright);
      root.style.setProperty("--vs-glow", colors.glow);
    },
    destroy() {
      root.remove();
    },
  };
}

/**
 * Mounts either a registered Track 2 interactive exhibit for `ctx.beat.id` or the
 * V1 architectural schematic fallback.
 */
export async function mountVisualSlot(ctx: VisualSlotContext): Promise<VisualModuleHandle> {
  const loader = VISUAL_REGISTRY[ctx.beat.id];
  if (loader) {
    try {
      const factory = await loader();
      return await factory(ctx);
    } catch (error) {
      console.warn(`[timeline] exhibit load failed for ${ctx.beat.id}, using schematic.`, error);
    }
  }
  return createSchematicVisual(ctx);
}
