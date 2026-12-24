/**
 * Curated public copy of the `/timeline/` page: six eras, newest first, and the story
 * beats inside each one.
 *
 * This file is the only place timeline copy lives. It is a deliberately subtracted
 * selection written for the public page; the private notes under `docs/story-canon/`
 * are never imported, copied or bundled. House rules for every line here:
 *  - no customer of AmbyTech is ever named (sectors and geographies only);
 *  - side projects are not part of the timeline;
 *  - Arjun tells it himself: first person, full sentences, the way he would say it;
 *  - no colons, semicolons or dashes inside a sentence, commas at most;
 *  - "era" is this site's own word and never appears in the copy;
 *  - a title names the thing itself (the job, the program, the project), and the
 *    hook under it says what happened there;
 *  - a date is shown only when it says more than the era's own range.
 * The build checks the punctuation and the "era" rule (`timeline-check.ts`).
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
  /** What happened, in a sentence or two. Always visible: it is the pull to read on. */
  readonly hook: string;
  readonly skills: readonly SkillId[];
  readonly traits: readonly TraitId[];
  readonly lesson?: string;
  /** Contextual icon: the beat's deep-dive button, and its stand-in on the visual stage. */
  readonly icon: IconId;
  /** The deep dive, a sentence or two per line. Shown in the drawer. */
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
  { id: "ambytech", short: "AmbyTech", blurb: "I am the sole AI product manager at an industrial AI startup that builds for factory floors." },
  { id: "uc-san-diego", short: "UCSD", blurb: "I did a STEM MBA at the Rady School of Management, with four innovation programs and a design lab along the way." },
  { id: "covid-transition", short: "COVID", blurb: "I took a deliberate reset, studied design thinking and trained dogs." },
  { id: "cerner", short: "Cerner", blurb: "I worked as a software engineer in Population Health in Bangalore." },
  { id: "mit-manipal", short: "Manipal", blurb: "I studied computer science and engineering for my B.Tech." },
  { id: "origins", short: "Origins", blurb: "I was building, playing and cooking long before I had a job title." },
];

export const TIMELINE_BEATS: readonly TimelineBeat[] = [
  // ------------------------------------------------------------------ AmbyTech
  {
    id: "ambytech-sole-ai-pm",
    era: "ambytech",
    weight: "lead",
    title: "Sole AI product manager at AmbyTech",
    hook: "I joined as one of the first three hires and took on the entire AI roadmap. When the company had no engineering lead, I led the frontend, backend and AI engineers for six months.",
    skills: ["ai-product", "eng-lead"],
    traits: ["ownership"],
    icon: "helm",
    story: [
      "I own the AI product roadmap end to end under heavy ambiguity, with the CEO's trust behind each call.",
      "I drove the pivot from a product that barely used AI to an agentic platform built around it.",
      "I write technical specs alongside product specs and mockups, and I work through the agentic workflow architecture with the AI engineers.",
      "For about six months I also led the AI, frontend and backend engineering teams.",
    ],
    connects: ["ambytech-context-layer", "cerner-prod-ops"],
  },
  {
    id: "ambytech-context-layer",
    era: "ambytech",
    weight: "lead",
    title: "Building the context layer for 1,000 page machine manuals",
    hook: "I pushed for variable sized chunks shaped to industrial manuals while uniform chunking was still the standard advice. The wider field moved the same way about six months later.",
    skills: ["context"],
    traits: ["first-principles"],
    icon: "manual",
    story: [
      "Our industrial customers run aging machines documented in unstructured PDFs of more than 1,000 pages. Many are scans of paper manuals full of circuit diagrams and industrial symbols, and some of the knowledge exists only in videos.",
      "The best document parsers available missed roughly half of the critical information on those pages.",
      "I designed an upfront ingestion and enrichment pipeline that builds a durable context layer. It adapts as the models change, and customers keep editing the video pipelines themselves.",
      "I chose LangChain for open source orchestration and its eval roadmap, and I self hosted Temporal for bulk pipelines of tens of thousands of pages per machine.",
    ],
    connects: ["ambytech-tenant-platform"],
  },
  {
    id: "ambytech-tenant-platform",
    era: "ambytech",
    weight: "lead",
    title: "One platform, configured for each customer without new code",
    hook: "I refused to make customers build their own agents. They state the problem, and configuration for each tenant does the rest with no new code deployment.",
    skills: ["platform"],
    traits: ["pragmatic"],
    lesson: "Don't sell perfect. Sell a system that upgrades as the models do.",
    icon: "bricks",
    story: [
      "Trained product and sales reps set the role, the profile, the industry instructions and the UI theme for each tenant, with no custom code.",
      "It ships with four default knowledge structures, which are preventative maintenance, SOPs, FAQs and error codes. Together they cover everything from basic operational help to complex break and fix work.",
      "The platform has three parts. There is a mobile and web app for technicians, a desktop workbench for admins and experts, and a cloud AI layer sized for both live traffic and bulk ingestion.",
      "The same platform expanded from aerospace manufacturing into medical devices and pharmaceutical R&D equipment.",
    ],
    connects: ["ambytech-context-layer", "ambytech-software-factory"],
  },
  {
    id: "ambytech-software-factory",
    era: "ambytech",
    weight: "compact",
    title: "Building an agentic software factory at AmbyTech",
    when: { a: "2026", b: "now" },
    hook: "I am now building an agentic software factory inside the company.",
    skills: ["agentic"],
    traits: ["early"],
    icon: "factory",
    story: [
      "This is my newest thread at AmbyTech, and I started it in late 2026.",
      "It turns the agentic patterns behind our product onto the way the software itself gets built.",
    ],
    connects: ["ambytech-ai-native"],
  },
  {
    id: "ambytech-hands-free-kit",
    era: "ambytech",
    weight: "lead",
    title: "A hands free remote support kit for factory floors",
    when: { a: "2025" },
    hook: "All in one AR glasses failed on heat, battery, noise and safety, so I rebuilt remote support from off the shelf parts. In one live pilot, a two week machine outage was closed in six hours.",
    skills: ["hardware"],
    traits: ["builder"],
    icon: "glasses",
    story: [
      "The kit is two separate units, and both meet OSHA and ANSI requirements.",
      "The first is a bone conduction Bluetooth headset with a boom microphone, worn with foam earplugs on loud floors.",
      "The second is a pair of safety glasses carrying a wired point of view camera in a 3D printed clip on the brow bar.",
      "I validated it across six live pilots in US aerospace manufacturing and in pharma and medtech in India.",
    ],
    connects: ["uc-san-diego-3d-printing", "origins-bionicle-technic"],
  },
  {
    id: "ambytech-ai-native",
    era: "ambytech",
    weight: "lead",
    title: "Building with AI since the day ChatGPT launched",
    when: { a: "Nov 2022", b: "now" },
    hook: "I started building with ChatGPT the day it launched. Every week I listen to engineers, builders, designers, PMs and investors, and I use AI to learn faster instead of skipping the learning.",
    skills: ["ai-product"],
    traits: ["early", "curious"],
    lesson: "Not everyone wants a chatbot.",
    icon: "dawn",
    story: [
      "Through my MBA I used AI as a learning aid and not as an answer engine. It gave me wider breadth and faster depth in new domains.",
      "On a factory floor, safety is critical and connectivity is harsh. Bad software there wastes real time and creates bad data.",
      "Software that stays out of the way and works when it is needed earns richer human input, and that compounds as the models improve.",
      "Knowing when to trust AI and when not to became product features, such as dynamic retrieval, evals, source traceability and human in the loop editing.",
    ],
    connects: ["uc-san-diego-publicis", "uc-san-diego-fluid-ui", "why-engine"],
  },

  // -------------------------------------------------------------- UC San Diego
  {
    id: "uc-san-diego-rady-mba",
    era: "uc-san-diego",
    weight: "lead",
    title: "MBA at the Rady School of Management, UC San Diego",
    hook: "I sat in the front row of a data driven STEM MBA, questioned my professors relentlessly and led three student clubs in my second year. I graduated with the Dean's Award.",
    skills: ["discovery"],
    traits: ["curious"],
    lesson: "Curiosity compounds where it is rewarded.",
    icon: "cap",
    story: [
      "It is a technical MBA built around entrepreneurship, lean startup and customer discovery.",
      "In my second year I led the Rady Student Association, the Tech Club and the Life Sciences Club. The first ran student government, socials and cultural events, and the last hosted talks on genetics, microbiology and pharmacology.",
      "I also volunteered training shelter dogs at The Animal Pad in San Diego.",
    ],
    connects: ["mit-manipal-curiosity", "covid-transition-dog-trainer"],
  },
  {
    id: "uc-san-diego-3d-printing",
    era: "uc-san-diego",
    weight: "compact",
    title: "The UC San Diego Design Lab and my own 3D printer",
    when: { a: "2023", b: "25" },
    hook: "YouTube deep dives on aerospace metal printing took me to the campus Design Lab. Then I bought my own printer and wrote a product thesis for design for manufacturing software.",
    skills: ["dfm"],
    traits: ["builder"],
    icon: "printer",
    story: [
      "I got hands on with 3D printers, laser cutters and benchtop CNCs in the UC San Diego Design Lab.",
      "That physical intuition paid off later when I walked onto customers' manufacturing floors.",
      "Exploring print in place joints on my own printer exposed real gaps in the existing tooling.",
      "My thesis is end to end software that simulates material physics, slicing and print orientation to predict stress, strain and surface finish, and then suggests better part designs on its own.",
    ],
    connects: ["ambytech-hands-free-kit", "origins-bionicle-technic"],
  },
  {
    id: "uc-san-diego-fluid-ui",
    era: "uc-san-diego",
    weight: "compact",
    title: "Fluid UI, my Lab to Market capstone",
    when: { a: "2024" },
    hook: "I pitched a browser layer that reshapes any site to a person's preferred layout, before dynamic UX went mainstream.",
    skills: ["ux"],
    traits: ["early"],
    icon: "window",
    story: [
      "This was my Lab to Market capstone at Rady.",
      "People get one consistent, personal layout across sites of the same kind, such as shopping sites or a genre of content.",
      "Site owners keep control over which elements are exposed.",
    ],
    connects: ["uc-san-diego-publicis", "ambytech-ai-native"],
  },
  {
    id: "uc-san-diego-i4ns",
    era: "uc-san-diego",
    weight: "compact",
    title: "Innovating for National Security with the National Guard",
    when: { a: "Fall 2023" },
    hook: "I interviewed Air Force and Navy stakeholders, stood next to MQ-9 Reapers and pitched sending off duty drones up right after a wildfire ignites.",
    skills: ["discovery", "sales"],
    traits: [],
    icon: "recon",
    story: [
      "It was one intense ten week quarter in a course called Innovating for National Security, sponsored by the National Guard.",
      "The problem was that wildfire detection data is fragmented.",
      "Our pitch was to have off duty drones track shifting fire lines and guide first responders before satellites catch up.",
    ],
  },
  {
    id: "uc-san-diego-publicis",
    era: "uc-san-diego",
    weight: "lead",
    title: "Product management internship at Publicis Sapient",
    when: { a: "Summer 2023" },
    hook: "I refused to build a text only chatbot for one of the world's largest automakers. I designed GenAI that changes shape with the customer instead, with a different interface for each stage of owning a car.",
    skills: ["ux", "ai-product"],
    traits: ["empathy"],
    icon: "morph",
    story: [
      "This was a ten week product management internship at Publicis Sapient in Chicago, early in the GenAI wave.",
      "I designed a named, branded assistant whose logo honored the brand's legacy without clashing with it.",
      "It had distinct visual and interactive interfaces for brand awareness, shopping, purchase, and ownership and maintenance.",
      "It was judged one of the top internship projects, and I was invited back to pitch the client's representative and the consulting group's CTO.",
    ],
    connects: ["uc-san-diego-fluid-ui", "ambytech-ai-native"],
  },
  {
    id: "uc-san-diego-sitewise",
    era: "uc-san-diego",
    weight: "lead",
    title: "Sitewise Networks, three pivots to a customer who cared",
    when: { a: "2022", b: "23" },
    hook: "I took Wi-Fi 3D positioning through dozens of customer interviews and three markets before finding crews who needed it right away.",
    skills: ["discovery"],
    traits: ["adaptable"],
    lesson: "Technical fit is not a market until someone will trial it.",
    icon: "triangulate",
    story: [
      "I partnered with a UC San Diego PhD whose Wi-Fi sensing could do true 3D positioning. We went through NSF I-Corps first and then the StartR accelerator, where we were the Silver runner up at Demo Day in June 2023.",
      "The first market was warehouse robotics, the default for indoor tracking, and the economics did not hold.",
      "The second was small, high value biotech assets. The technical fit was strong, but no early customer would trial unproven tech.",
      "The third was live construction sites. Steel and concrete block the signal there, so crews were walking back to office trailers in the heat just to update drawings and forms.",
      "Our answer was a mesh of battery powered routers that tells crews which nodes to move as the building rises.",
    ],
  },

  // ---------------------------------------------------------- COVID transition
  {
    id: "covid-transition-design-thinking",
    era: "covid-transition",
    weight: "lead",
    title: "Postgraduate diploma in innovation and design thinking",
    when: { a: "2021" },
    hook: "I took a deliberate nine month creative reset to study innovation and design thinking. It ended with a redesigned walking assistant for the elderly and for people recovering from injury.",
    skills: ["design-thinking"],
    traits: ["empathy"],
    icon: "diamonds",
    story: [
      "The diploma was three courses across three quarters, covering the business model canvas, rapid iteration and uncovering latent human needs.",
      "I ran three lean customer discovery projects as the youngest member of a cross functional, international cohort.",
    ],
    connects: ["uc-san-diego-sitewise"],
  },
  {
    id: "covid-transition-dog-trainer",
    era: "covid-transition",
    weight: "compact",
    title: "Training dogs, first mine and then the neighbors'",
    when: { a: "2019", b: "22" },
    hook: "I got a dog, got obsessed with behavioral training and ended up training my neighbors' dogs as paid clients.",
    skills: [],
    traits: ["self-taught", "agency"],
    icon: "paw",
    story: [
      "Together with my family's background in health, it sparked a lasting interest in veterinary biotech and the life sciences.",
      "That interest came with me to San Diego, where I followed genetics and protein biology and volunteered with shelter dogs.",
    ],
    connects: ["cerner-pop-health", "uc-san-diego-rady-mba"],
  },

  // -------------------------------------------------------------------- Cerner
  {
    id: "cerner-hadoop",
    era: "cerner",
    weight: "lead",
    title: "Hadoop pipeline rewrite at Cerner, 90% less load and 3× faster",
    when: { a: "2020" },
    hook: "I spotted a recurring pipeline bottleneck that was throttling clusters shared by hospital teams. I proposed the fix without being asked and rewrote the algorithm.",
    skills: ["distributed"],
    traits: ["agency"],
    icon: "reduce",
    story: [
      "A distributed MapReduce pipeline kept starving the clusters that neighboring teams depended on.",
      "My rewrite cut cluster resource use by 90% and tripled throughput.",
      "That unblocked those teams.",
    ],
  },
  {
    id: "cerner-prod-ops",
    era: "cerner",
    weight: "lead",
    title: "Volunteering on live production incidents at Cerner",
    hook: "I camped in the production issues channel shared by the US and India teams. I spent a year listening and fetching logs, and after that I was the first hand up whenever an incident hit while the senior leads were offline.",
    skills: ["prod-ops"],
    traits: ["ownership"],
    icon: "siren",
    story: [
      "Senior engineers on two continents debugged live infrastructure incidents there, across Splunk, Hadoop, Spinnaker, AWS S3 and on premises systems.",
      "In my first year I listened and volunteered for the unglamorous work of fetching logs and links.",
      "In my second year I solved production bugs on my own or handed crisp triage to the senior engineers.",
      "By the end, US engineering leadership was asking for me by name during live outages.",
    ],
    connects: ["ambytech-sole-ai-pm"],
  },
  {
    id: "cerner-devcon",
    era: "cerner",
    weight: "compact",
    title: "Speaking at Cerner DevCon, twice",
    hook: "I presented at Cerner's annual developer conference alongside a senior engineering lead, starting in my first year as an engineer.",
    skills: ["speaking", "testing"],
    traits: [],
    lesson: "Write tests meant to fail on fragile code.",
    icon: "lectern",
    story: [
      "That was close to unheard of for a junior engineer at a large multinational.",
      "The thread behind both talks was craft, meaning serious code review and tests built to break fragile code instead of rubber stamping it.",
    ],
  },
  {
    id: "cerner-pop-health",
    era: "cerner",
    weight: "compact",
    title: "Software engineer in Population Health at Cerner",
    hook: "I kept asking customer reps why a feature was being built. That habit later became product management.",
    skills: ["healthtech"],
    traits: ["curious"],
    icon: "stethoscope",
    story: [
      "Population Health was the analytics and big data group at Cerner, which is now Oracle Health. We built sepsis risk, readmission, VTE and palliative care models over large customer data sets.",
      "Healthcare was already familiar ground, because my father ran a health insurance administration business in India and invested in health tech.",
      "I went past the sprint tickets in a division where the norm was to keep your head down, and it earned me leadership's trust and flexibility.",
    ],
    connects: ["covid-transition-dog-trainer", "why-engine"],
  },

  // --------------------------------------------------------------- MIT Manipal
  {
    id: "mit-manipal-curiosity",
    era: "mit-manipal",
    weight: "lead",
    title: "Computer science at MIT Manipal",
    hook: "I checked out of rote classes built on memorizing for exams and came alive in anything applied. The agency to make room for that curiosity came later.",
    skills: [],
    traits: ["self-aware", "self-taught"],
    lesson: "The more you learn, the more you see how little you know.",
    icon: "sprout",
    story: [
      "The honest version is that curiosity needs room, and I had not yet built the high agency muscle to make that room.",
      "The friction started a lasting habit I call YouTube University, which is learning at my own pace, wide and deep.",
      "The contrast arrived at UC San Diego, where questions were rewarded.",
    ],
    connects: ["uc-san-diego-rady-mba", "why-engine"],
  },
  {
    id: "mit-manipal-applied-cs",
    era: "mit-manipal",
    weight: "compact",
    title: "Applied computer science and a VR glove capstone",
    when: { a: "Final year" },
    hook: "I thrived wherever a class meant logic, systems, protocols or labs. I closed with a capstone on sensor gloves for working inside 3D space in VR.",
    skills: ["systems"],
    traits: ["builder"],
    icon: "visor",
    story: [
      "The classes that landed were computer networks, cryptography, data structures and switching circuits.",
      "My capstone was in human computer interaction design, and it explored prosthetics and sensor gloves as input for 3D digital spaces.",
    ],
    connects: ["uc-san-diego-fluid-ui"],
  },
  {
    id: "mit-manipal-sponsorships",
    era: "mit-manipal",
    weight: "compact",
    title: "Head of Sponsorships for a college fest",
    when: { a: "Year three" },
    hook: "I cold called local, state and national sponsors to fund a major college fest. It was my first real sales job.",
    skills: ["sales"],
    traits: ["adaptable"],
    icon: "bunting",
    story: [
      "This was my earliest hands on experience of sales and pitching.",
      "Working across a wide and diverse student community, far from home, built my social range.",
    ],
  },
  {
    id: "mit-manipal-poker",
    era: "mit-manipal",
    weight: "compact",
    title: "Texas Hold'em and expected value",
    when: { a: "2010", b: "18" },
    hook: "I played Texas Hold'em for years through school and college, and I kept the decision framework.",
    skills: ["probabilistic"],
    traits: [],
    lesson: "A decision made yesterday does not lock in tomorrow's.",
    icon: "card",
    story: [
      "I learned to separate the quality of a decision from its short term outcome.",
      "I learned to compute expected value under imperfect information.",
      "I learned to look again as each card lands, from flop to turn to river, and to size the risk again before folding or doubling down.",
    ],
  },

  // ------------------------------------------------------------------- Origins
  {
    id: "origins-fusion-cooking",
    era: "origins",
    weight: "compact",
    title: "Fusion cooking",
    when: { a: "2012", b: "now" },
    hook: "I started by upgrading Maggi with curry leaves and a raw egg, ramen style. I have kept marrying bold Indian flavors with global technique ever since.",
    skills: [],
    traits: ["experimental"],
    icon: "pan",
    story: [
      "My paneer butter masala lasagna uses Italian layering with large roti sheets for pasta, shredded paneer for mozzarella and a hint of rose in the sauce.",
      "My rajma shakshuka takes the tomato and onion base of shakshuka, adds Indian spices and rajma beans, and has the eggs cracked straight into the simmering sauce.",
      "Food is the original love language.",
    ],
  },
  {
    id: "origins-pokemon-roms",
    era: "origins",
    weight: "lead",
    title: "Building custom Pokémon games with ROM editors",
    when: { a: "2010", b: "13" },
    hook: "I found ROM editors on YouTube and built about six custom games on the first three Pokémon generations. I learned difficulty curves by breaking them.",
    skills: ["systems"],
    traits: ["self-taught"],
    lesson: "A Level 100 can't live on Route 1.",
    icon: "handheld",
    story: [
      "I built on FireRed and LeafGreen, on Ruby, Sapphire and Emerald, and on Gold, Silver and Crystal.",
      "I learned systems and game design by trial, balancing difficulty, encounter tables, rarity and map pacing.",
    ],
    connects: ["origins-pokemon-duel", "why-engine"],
  },
  {
    id: "origins-court-sports",
    era: "origins",
    weight: "compact",
    title: "School basketball and volleyball",
    when: { a: "2009", b: "14" },
    hook: "I played competitively for my school teams and houses from seventh grade.",
    skills: [],
    traits: ["team", "competitive"],
    icon: "ball",
    story: [
      "It built teamwork, an unspoken spatial rhythm with my teammates and a competitive drive.",
    ],
  },
  {
    id: "origins-beyblades",
    era: "origins",
    weight: "lead",
    title: "Custom competitive Beyblades",
    when: { a: "2008", b: "11" },
    hook: "I never kept a stock build. I swapped rings, bases and cores across first generation Beyblades to trade torque against inertia for each opponent and each arena.",
    skills: [],
    traits: ["experimental", "first-principles"],
    lesson: "More weight is not always better.",
    icon: "top",
    story: [
      "The parts in play were single and double defense rings of different thickness, attack rings of different shapes and sizes, bases of different sizes and internal columns.",
      "The right build depended on the opponent and on the surface, which was either a plastic stadium or a kadai wok pressed into service at home.",
      "How fast and how smoothly I pulled the ripcord set the launch RPM and how quickly the spin decayed.",
    ],
    connects: ["origins-bionicle-technic"],
  },
  {
    id: "origins-pokemon-duel",
    era: "origins",
    weight: "compact",
    title: "Pokémon and Duel Masters trading cards",
    when: { a: "2006", b: "10" },
    hook: "I built and rebuilt trading card decks, and I learned dual type matchups and status effects inside out.",
    skills: ["systems"],
    traits: [],
    lesson: "Interacting variables beat raw stats.",
    icon: "deck",
    story: [
      "Customizing decks and learning Pokémon's rule systems gave me my first taste of combinatorial strategy.",
    ],
    connects: ["origins-pokemon-roms", "mit-manipal-poker"],
  },
  {
    id: "origins-bionicle-technic",
    era: "origins",
    weight: "compact",
    title: "Bionicle and LEGO Technic",
    when: { a: "2004", b: "08" },
    hook: "I inherited my older brother's LEGO bucket, ten years in the making, added Bionicle and Technic kits and never followed the manuals.",
    skills: [],
    traits: ["builder", "curious"],
    icon: "joint",
    story: [
      "With Bionicle I built humanoid figures on ball and socket joints and remixed several sets into bigger custom builds.",
      "With Technic I built motorized boats and rovers, and I felt an early pull toward mechanics and electronics.",
      "That pull led to an electronics bench in college, with a soldering iron, breadboards, resistors, capacitors, transistors and LEDs.",
    ],
    connects: ["uc-san-diego-3d-printing", "ambytech-hands-free-kit"],
  },
];

/** The closing beat under the last era: the thread that runs through all six. */
export const WHY_ENGINE = {
  id: "why-engine",
  title: "I ask why, then I go and find out",
  hook: "This is how I live. I ask why, and then I go and find out on my own.",
  /** The rest of the answer, a paragraph each. */
  story: [
    "I ask the experts, and I ask people who may simply know more about a topic or see it differently.",
    "YouTube is my search engine because I am an audiovisual learner. I start with videos and then read the articles they lead me to.",
  ],
  icon: "why" as IconId,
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
        { label: "My family's work in health", beat: null },
        { label: "Population Health", beat: "cerner-pop-health" },
        { label: "Dog training", beat: "covid-transition-dog-trainer" },
        { label: "Life Sciences Club", beat: "uc-san-diego-rady-mba" },
      ],
    },
    {
      name: "Making to manufacturing",
      steps: [
        { label: "Bionicle & Technic", beat: "origins-bionicle-technic" },
        { label: "My college electronics bench", beat: null },
        { label: "Design Lab and my 3D printer", beat: "uc-san-diego-3d-printing" },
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
