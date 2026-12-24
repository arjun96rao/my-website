/**
 * Curated public copy of the `/timeline/` page: six eras, newest first, and the story
 * beats inside each one.
 *
 * This file is the only place timeline copy lives. It is a deliberately subtracted
 * selection written for the public page; the private notes under `docs/story-canon/`
 * are never imported, copied or bundled. House rules for every line here:
 *  - no customer of AmbyTech is ever named (sectors and geographies only);
 *  - side projects are not part of the timeline;
 *  - no pronouns: resume-style sentences that start with the verb;
 *  - a date is shown only when it says more than the era's own range.
 *
 * The page imports this module in its build-time frontmatter only. No client script
 * imports it, so the copy ships as HTML and never as a JavaScript bundle.
 *
 * A beat's `id` is a public contract: it is the anchor in `/timeline/#<id>`, the target
 * of the Home bricks (`BRICK_BEAT` in `src/lib/home/topology.ts`) and the key an
 * exhibit registers under (`src/exhibits/registry.ts`). Rename one and update all three.
 */
import type { IconId } from "./timeline-icons";

/**
 * Takeaway signals. Three kinds, told apart by glyph and by typographic form, never
 * by colour (colour belongs to the eras):
 *  - a Skill is something that can be done: a noun, set in tracked capitals;
 *  - a Trait is how the work gets done: an adjective, set in sentence case;
 *  - a Lesson is what stuck: one short sentence, set in italics, at most one per beat.
 * What happened (the behaviour) is not a tag: it is the beat's `hook`, a verb sentence.
 *
 * Skills and traits come from the two closed vocabularies below, so the same signal
 * reads the same in every era. Lessons are free text.
 */
export const SKILLS = {
  "ai-product": "AI product strategy",
  "eng-lead": "Engineering leadership",
  context: "Context engineering",
  platform: "Platform design",
  agentic: "Agentic workflows",
  hardware: "Hardware prototyping",
  discovery: "Customer discovery",
  ux: "Dynamic UX",
  dfm: "Design for manufacturing",
  sales: "Sales & pitching",
  "design-thinking": "Design thinking",
  distributed: "Distributed systems",
  "prod-ops": "Production debugging",
  speaking: "Technical speaking",
  testing: "Testing craft",
  healthtech: "Health-tech fluency",
  systems: "Systems thinking",
  probabilistic: "Probabilistic thinking",
} as const;

export const TRAITS = {
  ownership: "High ownership",
  agency: "High agency",
  curious: "Relentlessly curious",
  "first-principles": "First-principles",
  pragmatic: "Pragmatic",
  "self-taught": "Self-taught",
  "self-aware": "Self-aware",
  team: "Team player",
  empathy: "Empathetic",
  builder: "Hands-on builder",
  early: "Early adopter",
  adaptable: "Adaptable",
  experimental: "Experimental",
  competitive: "Competitive",
} as const;

export type SkillId = keyof typeof SKILLS;
export type TraitId = keyof typeof TRAITS;

/**
 * The three kinds of takeaway: a skill (can do), a trait (how the work gets done) and
 * a lesson (what stuck). The page carries no legend; each kind's glyph and type say it.
 */
export type SignalKind = "skill" | "trait" | "lesson";

/** A date in two tones: `a` reads bright, `b` (the far end of a range) reads quiet. */
export interface BeatWhen {
  readonly a: string;
  readonly b?: string;
}

export interface TimelineBeat {
  /** `<era>-<slug>`: the page anchor. See the contract note at the top of this file. */
  readonly id: string;
  /** Matches `TIMELINE_ERAS[].id`. */
  readonly era: string;
  /** A lead beat is set large; a compact beat takes a line or two. */
  readonly weight: "lead" | "compact";
  readonly title: string;
  /** Left out when it would only repeat the era's range. */
  readonly when?: BeatWhen;
  /** What happened, as one verb sentence. Always visible: it is the pull to read on. */
  readonly hook: string;
  readonly skills: readonly SkillId[];
  readonly traits: readonly TraitId[];
  readonly lesson?: string;
  /** Contextual icon: the beat's deep-dive button, and its stand-in on the visual stage. */
  readonly icon: IconId;
  /** The deep dive, as short statements. Shown in the drawer. */
  readonly story: readonly string[];
  /** Other beats (or `why-engine`) this one leads to or grows from. */
  readonly connects?: readonly string[];
}

export interface TimelinePageEra {
  /** Matches `TIMELINE_ERAS[].id`. */
  readonly id: string;
  /** The era's name on its tab in the era jump: one short word, so six fit a phone. */
  readonly short: string;
  /** One line of context under the era's name. */
  readonly blurb: string;
}

/** Page order: newest first, the Home tower read from its top brick down to its base. */
export const TIMELINE_PAGE_ERAS: readonly TimelinePageEra[] = [
  { id: "ambytech", short: "AmbyTech", blurb: "Sole AI PM at an industrial AI startup, building for factory floors." },
  { id: "uc-san-diego", short: "UCSD", blurb: "Rady STEM MBA, four innovation programs and a design lab." },
  { id: "covid-transition", short: "COVID", blurb: "A deliberate reset: design thinking, and dogs." },
  { id: "cerner", short: "Cerner", blurb: "Software engineer in Population Health, Bangalore." },
  { id: "mit-manipal", short: "Manipal", blurb: "B.Tech in Computer Science & Engineering." },
  { id: "origins", short: "Origins", blurb: "Builds, games and kitchens, long before any job title." },
];

export const TIMELINE_BEATS: readonly TimelineBeat[] = [
  // ------------------------------------------------------------------ AmbyTech
  {
    id: "ambytech-sole-ai-pm",
    era: "ambytech",
    weight: "lead",
    title: "Sole AI PM, then engineering lead too",
    hook: "Joined as one of the first three hires, took on the entire AI roadmap, and led frontend, backend and AI engineers for six months when the company had no engineering lead.",
    skills: ["ai-product", "eng-lead"],
    traits: ["ownership"],
    icon: "compass",
    story: [
      "Owned the AI product roadmap end to end under heavy ambiguity, with the CEO's trust behind each call.",
      "Drove the pivot from a product that barely used AI to an AI-first agentic platform.",
      "Wrote technical specs alongside product specs and mockups, and worked through agentic workflow architecture with the AI engineers.",
      "Stepped in to lead AI, frontend and backend engineering for about six months.",
    ],
    connects: ["ambytech-context-layer", "cerner-prod-ops"],
  },
  {
    id: "ambytech-context-layer",
    era: "ambytech",
    weight: "lead",
    title: "A context layer for 1,000-page scanned manuals",
    hook: "Pushed for variable-sized chunks shaped to industrial manuals while uniform chunking was still the standard advice, about six months before the wider field moved the same way.",
    skills: ["context"],
    traits: ["first-principles"],
    icon: "layers",
    story: [
      "Industrial customers run aging machines documented in unstructured PDFs of 1,000+ pages: often scans of paper manuals full of circuit diagrams and industrial iconography, plus tribal knowledge that only exists in videos.",
      "Frontier document parsers missed roughly half of the critical information on those pages.",
      "Designed an upfront ingestion and enrichment pipeline that builds a durable context layer, one that adapts as models change, with video pipelines customers keep editing themselves.",
      "Chose LangChain for open-source orchestration and its eval roadmap, and self-hosted Temporal for bulk pipelines of tens of thousands of pages per machine.",
    ],
    connects: ["ambytech-tenant-platform"],
  },
  {
    id: "ambytech-tenant-platform",
    era: "ambytech",
    weight: "lead",
    title: "A platform that grows with the models",
    hook: "Refused to make customers build their own agents: they state the problem, and tenant-level configuration does the rest with no new code deployment.",
    skills: ["platform"],
    traits: ["pragmatic"],
    lesson: "Don't sell perfect. Sell a system that upgrades as the models do.",
    icon: "sliders",
    story: [
      "Trained product and sales reps set role, profile and industry-specific instructions and UI themes per tenant. No custom code.",
      "Ships with four default knowledge structures: preventative maintenance, SOPs, FAQs and error codes, spanning basic operational help through complex break-fix.",
      "Three parts: a technician mobile and web app, a desktop workbench for admins and experts, and a cloud AI layer sized for both live traffic and bulk ingestion.",
      "The same platform expanded from aerospace manufacturing into medical devices and pharmaceutical R&D equipment.",
    ],
    connects: ["ambytech-context-layer", "ambytech-software-factory"],
  },
  {
    id: "ambytech-software-factory",
    era: "ambytech",
    weight: "compact",
    title: "Agentic software factory",
    when: { a: "2026", b: "now" },
    hook: "Now pioneering an agentic software factory inside the company.",
    skills: ["agentic"],
    traits: ["early"],
    icon: "factory",
    story: [
      "The newest thread at AmbyTech, started in late 2026.",
      "Turns the agentic patterns behind the product onto the way the software itself gets built.",
    ],
    connects: ["ambytech-ai-native"],
  },
  {
    id: "ambytech-hands-free-kit",
    era: "ambytech",
    weight: "lead",
    title: "A hands-free support kit, proven on live floors",
    when: { a: "2025" },
    hook: "Rebuilt remote support from off-the-shelf parts after all-in-one AR glasses failed on heat, battery, noise and safety. In one live pilot, a two-week machine outage closed in six hours.",
    skills: ["hardware"],
    traits: ["builder"],
    icon: "glasses",
    story: [
      "Two separate units, both OSHA/ANSI compliant.",
      "One: a bone-conduction Bluetooth headset with a boom microphone, worn with foam earplugs on loud floors.",
      "Two: safety glasses carrying a wired POV camera in a 3D-printed clip on the brow bar.",
      "Validated across six live pilots in US aerospace manufacturing and in India pharma and medtech.",
    ],
    connects: ["uc-san-diego-3d-printing", "origins-bionicle-technic"],
  },
  {
    id: "ambytech-ai-native",
    era: "ambytech",
    weight: "lead",
    title: "AI native since day one",
    when: { a: "Nov 2022", b: "now" },
    hook: "Started building with ChatGPT the day it launched and kept a weekly diet of engineers, builders, designers, PMs and investors, using AI to learn faster rather than to skip the learning.",
    skills: ["ai-product"],
    traits: ["early", "curious"],
    lesson: "Not everyone wants a chatbot.",
    icon: "spark",
    story: [
      "Through the MBA, AI was a learning aid and not an answer engine: wider breadth, faster depth in new domains.",
      "On a factory floor, safety is critical and connectivity is harsh. Bad software there wastes real time and creates bad data.",
      "Software that stays out of the way and works when needed earns richer human input, which compounds as the models improve.",
      "Knowing when to trust AI, and when not to, became product features: dynamic retrieval, evals, source traceability and human-in-the-loop editing.",
    ],
    connects: ["uc-san-diego-publicis", "uc-san-diego-fluid-ui", "why-engine"],
  },

  // -------------------------------------------------------------- UC San Diego
  {
    id: "uc-san-diego-rady-mba",
    era: "uc-san-diego",
    weight: "lead",
    title: "Front row at Rady, out with the Dean's Award",
    hook: "Sat in the front row of a data-driven STEM MBA, questioned professors relentlessly, and led three student clubs in year two.",
    skills: ["discovery"],
    traits: ["curious"],
    lesson: "Curiosity compounds where it is rewarded.",
    icon: "cap",
    story: [
      "A technical MBA built around entrepreneurship, lean startup and customer discovery.",
      "Year-two leadership: the Rady Student Association (student government, socials and cultural events), the Tech Club, and the Life Sciences Club with its genetics, microbiology and pharmacology talks.",
      "Volunteered training shelter dogs at The Animal Pad in San Diego.",
    ],
    connects: ["mit-manipal-curiosity", "covid-transition-dog-trainer"],
  },
  {
    id: "uc-san-diego-3d-printing",
    era: "uc-san-diego",
    weight: "compact",
    title: "Design Lab to a 3D printer at home",
    when: { a: "2023", b: "25" },
    hook: "Went from YouTube deep dives on aerospace metal printing to the campus Design Lab, then bought a printer and wrote a product thesis for design-for-manufacturing software.",
    skills: ["dfm"],
    traits: ["builder"],
    icon: "printer",
    story: [
      "Hands-on with 3D printers, laser cutters and benchtop CNCs in the UC San Diego Design Lab.",
      "That physical intuition paid off later, walking onto customers' manufacturing floors.",
      "Exploring print-in-place joints on a personal printer exposed real gaps in existing tooling.",
      "The thesis: end-to-end DFM software that simulates material physics, slicing and print orientation to predict stress, strain and surface finish, and suggests better part designs on its own.",
    ],
    connects: ["ambytech-hands-free-kit", "origins-bionicle-technic"],
  },
  {
    id: "uc-san-diego-fluid-ui",
    era: "uc-san-diego",
    weight: "compact",
    title: "Fluid UI",
    when: { a: "2024" },
    hook: "Pitched a browser layer that reshapes any site to a person's preferred layout, before dynamic UX went mainstream.",
    skills: ["ux"],
    traits: ["early"],
    icon: "window",
    story: [
      "The Lab-to-Market capstone at Rady.",
      "People get one consistent, personal layout across sites of the same kind, such as shopping or a content genre.",
      "Site owners keep control over which elements are exposed.",
    ],
    connects: ["uc-san-diego-publicis", "ambytech-ai-native"],
  },
  {
    id: "uc-san-diego-i4ns",
    era: "uc-san-diego",
    weight: "compact",
    title: "Wildfire recon for the National Guard",
    when: { a: "Fall 2023" },
    hook: "Interviewed Air Force and Navy stakeholders, stood next to MQ-9 Reapers, and pitched sending off-duty drones up right after ignition.",
    skills: ["discovery", "sales"],
    traits: [],
    icon: "flame",
    story: [
      "One intense ten-week quarter in Innovating for National Security, sponsored by the National Guard.",
      "The problem: wildfire detection data is fragmented.",
      "The pitch: off-duty drones track shifting fire lines and guide first responders before satellites catch up.",
    ],
  },
  {
    id: "uc-san-diego-publicis",
    era: "uc-san-diego",
    weight: "lead",
    title: "GenAI that changes shape with the customer",
    when: { a: "Summer 2023" },
    hook: "Refused to build a text-only chatbot for one of the world's largest automakers, and mapped a different interface to each stage of owning a car.",
    skills: ["ux", "ai-product"],
    traits: ["empathy"],
    icon: "morph",
    story: [
      "A ten-week PM internship at Publicis Sapient in Chicago, early in the GenAI wave.",
      "Designed a named, branded assistant whose logo honored the brand's legacy without clashing with it.",
      "Distinct visual and interactive interfaces for brand awareness, shopping, purchase, and ownership and maintenance.",
      "Judged one of the top internship projects, then invited back to pitch the client's representative and the consulting group's CTO.",
    ],
    connects: ["uc-san-diego-fluid-ui", "ambytech-ai-native"],
  },
  {
    id: "uc-san-diego-sitewise",
    era: "uc-san-diego",
    weight: "lead",
    title: "Sitewise: three pivots to a customer who cared",
    when: { a: "2022", b: "23" },
    hook: "Took Wi-Fi 3D positioning through dozens of customer interviews and three markets before finding crews who needed it right away.",
    skills: ["discovery"],
    traits: ["adaptable"],
    lesson: "Technical fit is not a market until someone will trial it.",
    icon: "wifi",
    story: [
      "Partnered with a UC San Diego PhD on Wi-Fi sensing capable of true X-Y-Z positioning. NSF I-Corps first, then the StartR accelerator: Silver runner-up at Demo Day in June 2023.",
      "Pivot one, warehouse robotics: the default market for indoor tracking, and the economics did not hold.",
      "Pivot two, small high-value biotech assets: strong technical fit, but no early customer willing to trial unproven tech.",
      "Pivot three, live construction sites: steel and concrete block signal, so crews walked back to office trailers in the heat just to update drawings and forms.",
      "The answer there: battery-powered routers forming a mesh that tells crews which nodes to move as the building rises.",
    ],
  },

  // ---------------------------------------------------------- COVID transition
  {
    id: "covid-transition-design-thinking",
    era: "covid-transition",
    weight: "lead",
    title: "A nine-month reset in design thinking",
    when: { a: "2021" },
    hook: "Took a deliberate creative reset: a postgraduate diploma in innovation and design thinking, ending in a redesigned walking assistant for the elderly and people recovering from injury.",
    skills: ["design-thinking"],
    traits: ["empathy"],
    icon: "diamonds",
    story: [
      "Three courses across three quarters: business model canvas, rapid iteration, and uncovering latent human needs.",
      "Ran three lean customer-discovery projects as the youngest member of a cross-functional, international cohort.",
    ],
    connects: ["uc-san-diego-sitewise"],
  },
  {
    id: "covid-transition-dog-trainer",
    era: "covid-transition",
    weight: "compact",
    title: "Self-taught dog trainer",
    when: { a: "2019", b: "22" },
    hook: "Got a dog, got obsessed with behavioral training, and ended up training neighbors' dogs as paid clients.",
    skills: [],
    traits: ["self-taught", "agency"],
    icon: "paw",
    story: [
      "Together with a family background in health, it sparked a lasting interest in veterinary biotech and the life sciences.",
      "That interest carried into San Diego: genetics, protein biology, and volunteering with shelter dogs.",
    ],
    connects: ["cerner-pop-health", "uc-san-diego-rady-mba"],
  },

  // -------------------------------------------------------------------- Cerner
  {
    id: "cerner-hadoop",
    era: "cerner",
    weight: "lead",
    title: "Hadoop rewrite: 90% less load, 3× faster",
    when: { a: "2020" },
    hook: "Spotted a recurring pipeline bottleneck throttling clusters shared by hospital teams, proposed the fix unprompted, and rewrote the algorithm.",
    skills: ["distributed"],
    traits: ["agency"],
    icon: "funnel",
    story: [
      "A distributed MapReduce pipeline kept starving the clusters that neighboring teams depended on.",
      "The rewrite cut cluster resource use by 90% and tripled throughput.",
      "Those teams were unblocked as a result.",
    ],
  },
  {
    id: "cerner-prod-ops",
    era: "cerner",
    weight: "lead",
    title: "The live-incident channel nobody assigned",
    hook: "Camped in the US and India production-issues channel: a year of listening and fetching logs, then the first hand up whenever an incident hit and the senior leads were offline.",
    skills: ["prod-ops"],
    traits: ["ownership"],
    icon: "pulse",
    story: [
      "Senior engineers on two continents debugged live infrastructure incidents there, across Splunk, Hadoop, Spinnaker, AWS S3 and on-prem systems.",
      "Year one: listened, and volunteered for the unglamorous log and link fetches.",
      "Year two: solved production bugs solo, or handed crisp triage to the senior engineers.",
      "By the end, US engineering leadership was asking by name during live outages.",
    ],
    connects: ["ambytech-sole-ai-pm"],
  },
  {
    id: "cerner-devcon",
    era: "cerner",
    weight: "compact",
    title: "DevCon speaker, twice, from year one",
    hook: "Presented at the company's annual developer conference alongside a senior engineering lead, starting as a first-year engineer.",
    skills: ["speaking", "testing"],
    traits: [],
    lesson: "Write tests meant to fail on fragile code.",
    icon: "mic",
    story: [
      "Close to unheard of for a junior engineer at a large multinational.",
      "The thread behind both talks was craft: serious code review, and tests built to break fragile code rather than to rubber-stamp it.",
    ],
  },
  {
    id: "cerner-pop-health",
    era: "cerner",
    weight: "compact",
    title: "Population Health, and asking why",
    hook: "Kept asking customer reps why a feature was being built: the habit that later became product management.",
    skills: ["healthtech"],
    traits: ["curious"],
    icon: "cross",
    story: [
      "Population Health was the analytics and big-data group at Cerner (now Oracle Health): sepsis risk, readmission, VTE and palliative-care models over large customer data sets.",
      "Healthcare was already familiar ground, from a father who ran a health-insurance administration business in India and invested in health-tech.",
      "Went past the sprint tickets in a division where the norm was to keep heads down, and earned leadership's trust and flexibility for it.",
    ],
    connects: ["covid-transition-dog-trainer", "why-engine"],
  },

  // --------------------------------------------------------------- MIT Manipal
  {
    id: "mit-manipal-curiosity",
    era: "mit-manipal",
    weight: "lead",
    title: "Curiosity, suppressed and then switched on",
    hook: "Checked out of rote, exam-memorization classes and came alive in anything applied. The agency to make room for that curiosity came later.",
    skills: [],
    traits: ["self-aware", "self-taught"],
    lesson: "The more you learn, the more you see how little you know.",
    icon: "toggle",
    story: [
      "The honest version: curiosity needs room, and the high-agency muscle to make that room was not built yet.",
      "The friction started a lasting habit, YouTube University: self-paced learning, wide and deep.",
      "The contrast arrived at UC San Diego, where questions were rewarded.",
    ],
    connects: ["uc-san-diego-rady-mba", "why-engine"],
  },
  {
    id: "mit-manipal-applied-cs",
    era: "mit-manipal",
    weight: "compact",
    title: "Applied CS and a VR-glove capstone",
    when: { a: "Final year" },
    hook: "Thrived wherever a class meant logic, systems, protocols or labs, and closed with a capstone on sensor gloves for working inside 3D space in VR.",
    skills: ["systems"],
    traits: ["builder"],
    icon: "hand",
    story: [
      "The classes that landed: computer networks, cryptography, data structures and switching circuits.",
      "The capstone, in human-computer interaction design, explored prosthetics and sensor gloves as input for 3D digital spaces.",
    ],
    connects: ["uc-san-diego-fluid-ui"],
  },
  {
    id: "mit-manipal-sponsorships",
    era: "mit-manipal",
    weight: "compact",
    title: "Head of Sponsorships",
    when: { a: "Year three" },
    hook: "Cold-called local, state and national sponsors to fund a major college fest: the first real sales job.",
    skills: ["sales"],
    traits: ["adaptable"],
    icon: "phone",
    story: [
      "The earliest hands-on sales and pitching experience.",
      "Working across a wide, diverse student community, far from home, built social range.",
    ],
  },
  {
    id: "mit-manipal-poker",
    era: "mit-manipal",
    weight: "compact",
    title: "Poker and expected value",
    when: { a: "2010", b: "18" },
    hook: "Played years of Texas Hold'em through school and college, and kept the decision framework.",
    skills: ["probabilistic"],
    traits: [],
    lesson: "A decision made yesterday does not lock in tomorrow's.",
    icon: "card",
    story: [
      "Separate decision quality from short-term outcomes.",
      "Compute expected value under imperfect information.",
      "Re-evaluate as each card lands, flop to turn to river, and size the risk again: fold, or double down.",
    ],
  },

  // ------------------------------------------------------------------- Origins
  {
    id: "origins-fusion-cooking",
    era: "origins",
    weight: "compact",
    title: "Fusion cooking",
    when: { a: "2012", b: "now" },
    hook: "Started by upgrading Maggi with curry leaves and a raw egg, ramen style, and kept marrying bold Indian flavors with global technique.",
    skills: [],
    traits: ["experimental"],
    icon: "pan",
    story: [
      "Paneer butter masala lasagna: Italian layering with large roti sheets for pasta, shredded paneer for mozzarella, and a hint of rose in the sauce.",
      "Rajma shakshuka: the tomato and onion base of shakshuka with Indian spices and rajma beans, eggs cracked straight into the simmering sauce.",
      "Food is the original love language.",
    ],
  },
  {
    id: "origins-pokemon-roms",
    era: "origins",
    weight: "lead",
    title: "Six custom Pokémon games",
    when: { a: "2010", b: "13" },
    hook: "Found ROM editors on YouTube and built about six custom Gen 1 to 3 games, learning difficulty curves by breaking them.",
    skills: ["systems"],
    traits: ["self-taught"],
    lesson: "A Level 100 can't live on Route 1.",
    icon: "handheld",
    story: [
      "Built on FireRed and LeafGreen, on Ruby, Sapphire and Emerald, and on Gold, Silver and Crystal.",
      "Systems and game design by trial: balancing difficulty, encounter tables, rarity and map pacing.",
    ],
    connects: ["origins-pokemon-duel", "why-engine"],
  },
  {
    id: "origins-court-sports",
    era: "origins",
    weight: "compact",
    title: "Basketball and volleyball",
    when: { a: "2009", b: "14" },
    hook: "Played competitively for school teams and houses from seventh grade.",
    skills: [],
    traits: ["team", "competitive"],
    icon: "ball",
    story: ["What it built: teamwork, an unspoken spatial rhythm with teammates, and competitive drive."],
  },
  {
    id: "origins-beyblades",
    era: "origins",
    weight: "lead",
    title: "Custom competitive Beyblades",
    when: { a: "2008", b: "11" },
    hook: "Never kept a stock build: swapped rings, bases and cores across first-generation Beyblades to trade torque against inertia for each opponent and each arena.",
    skills: [],
    traits: ["experimental", "first-principles"],
    lesson: "More weight is not always better.",
    icon: "top",
    story: [
      "The parts in play: single and double defense rings of different thickness, attack-ring shapes and sizes, base sizes, internal columns.",
      "The right build depended on the opponent and on the surface: a plastic stadium, or a kadai wok pressed into service at home.",
      "Pull speed and smoothness on the ripcord set the launch RPM, and how quickly the spin decayed.",
    ],
    connects: ["origins-bionicle-technic"],
  },
  {
    id: "origins-pokemon-duel",
    era: "origins",
    weight: "compact",
    title: "Pokémon and Duel Masters",
    when: { a: "2006", b: "10" },
    hook: "Built and rebuilt trading-card decks, and learned dual-type matchups and status effects inside out.",
    skills: ["systems"],
    traits: [],
    lesson: "Interacting variables beat raw stats.",
    icon: "cycle",
    story: ["Deck customization and Pokémon's rule systems were a first taste of combinatorial strategy."],
    connects: ["origins-pokemon-roms", "mit-manipal-poker"],
  },
  {
    id: "origins-bionicle-technic",
    era: "origins",
    weight: "compact",
    title: "Bionicle and LEGO Technic",
    when: { a: "2004", b: "08" },
    hook: "Inherited an older brother's ten-year LEGO bucket, added Bionicles and Technic kits, and never followed the manuals.",
    skills: [],
    traits: ["builder", "curious"],
    icon: "joint",
    story: [
      "Bionicles: humanoid figures, ball-and-socket joints, and several sets remixed into bigger custom builds.",
      "Technic: motorized boats and rovers, and an early pull toward mechanics and electronics.",
      "That pull led to an electronics bench in college: soldering iron, breadboards, resistors, capacitors, transistors and LEDs.",
    ],
    connects: ["uc-san-diego-3d-printing", "ambytech-hands-free-kit"],
  },
];

/** The closing beat under the last era: the thread that runs through all six. */
export const WHY_ENGINE = {
  id: "why-engine",
  title: "The “Why?” engine",
  hook: "One habit sits under every era: ask why, then go and find out. Mostly on YouTube University.",
  icon: "question" as IconId,
  domains: [
    "Applied AI",
    "Robotics",
    "Optics & hardware",
    "Advanced manufacturing",
    "Biotech & vet biotech",
    "Material science",
    "Astrophysics & space",
    "Math",
  ],
  /** Two threads that cross the eras; a step links to the beat that carries it, when one does. */
  threads: [
    {
      name: "Health to biotech",
      steps: [
        { label: "A family in health", beat: null },
        { label: "Population Health", beat: "cerner-pop-health" },
        { label: "Dog training", beat: "covid-transition-dog-trainer" },
        { label: "Life Sciences Club", beat: "uc-san-diego-rady-mba" },
      ],
    },
    {
      name: "Making to manufacturing",
      steps: [
        { label: "Bionicle & Technic", beat: "origins-bionicle-technic" },
        { label: "College electronics bench", beat: null },
        { label: "Design Lab & 3D printer", beat: "uc-san-diego-3d-printing" },
        { label: "Factory floors", beat: "ambytech-hands-free-kit" },
      ],
    },
  ],
} as const;

/** Every anchor on the page that a link may point at: the eras, the beats and the closing beat. */
export const TIMELINE_ANCHORS: readonly string[] = [
  ...TIMELINE_PAGE_ERAS.map((era) => era.id),
  ...TIMELINE_BEATS.map((beat) => beat.id),
  WHY_ENGINE.id,
];
