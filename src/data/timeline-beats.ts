/**
 * The public story of the timeline: 27 beats, one per chapter, in chronological order.
 *
 * This is a curated, subtracted copy written for the site. The private story notes in
 * `docs/story-canon/` are never imported here or anywhere under `src/`; `npm run build`
 * fails if they are (see `scripts/check-leaks.mjs`). No customer company is ever named.
 *
 * Every beat is also a moment on the Home rail (`TIMELINE_MOMENTS` is derived from these
 * beats in `timeline.ts`), and a Home brick links to a beat through `BRICK_BEAT` in
 * `src/lib/home/topology.ts`. A beat's `year` must sit inside its own era's sculpture
 * level; `TOPOLOGY_ERRORS` reports one that does not.
 */

/**
 * The three kinds of takeaway a beat can leave behind, shown as glyphs. A trait covers
 * both who someone is and what they keep doing: the two read as one thing to a reader.
 */
export type SignalKind = "skill" | "trait" | "learning";

export const SIGNAL_NOUNS: Readonly<Record<SignalKind, string>> = {
  skill: "Skill",
  trait: "Trait",
  learning: "Learning",
};

export interface BeatSignal {
  /**
   * Stable id. A takeaway that shares its id with other beats shows up across stories:
   * the page marks it and links each occurrence to the next one in reading order.
   */
  readonly id: string;
  readonly kind: SignalKind;
  /** A short, HR-legible noun phrase. Never a sentence. */
  readonly text: string;
}

/** Contextual line icon of a beat (drawer button and visual poster). See `BeatIcon.astro`. */
export type BeatIconKey =
  | "compass" | "scan" | "glasses" | "layers"
  | "award" | "mesh" | "morph" | "flame" | "nozzle" | "layout"
  | "diploma" | "dna"
  | "pulse" | "presenter" | "terminal" | "gauge"
  | "play" | "gate" | "handpoints" | "ticket" | "cards"
  | "joint" | "triad" | "spin" | "ball" | "pixel" | "pan";

/**
 * What the visual zone shows for a beat. V1 renders a static poster (the beat's icon and,
 * when there is one, its figure). An `exhibitId` names a lazy-loaded interactive exhibit
 * registered in `src/exhibits/registry.ts`; until one is registered the poster stays.
 */
export interface VisualSlot {
  readonly exhibitId?: string;
  /** Build complexity from the triage notes, for planning exhibits only. */
  readonly tier: "T1" | "T2" | "T3";
  readonly figure?: { readonly value: string; readonly label: string };
}

export interface BeatDrawer {
  readonly context?: string;
  readonly work?: readonly string[];
  readonly outcome?: string;
}

export interface TimelineBeat {
  /** Anchor on `/timeline/` (`/timeline/#<id>`). Never change one: Home bricks link to it. */
  readonly id: string;
  /** Matches `TIMELINE_ERAS[].id`. */
  readonly eraId: string;
  /** Position of the beat's moment on the Home rail. */
  readonly year: number;
  /** Relative stem height on the Home rail (always below the shortest era stem). */
  readonly impact: number;
  /** Date line shown above the title. */
  readonly when: string;
  readonly title: string;
  /** Two lines or so, always visible. */
  readonly dek: string;
  /** One or two takeaways, always visible. */
  readonly signals: readonly BeatSignal[];
  readonly icon: BeatIconKey;
  readonly visual: VisualSlot;
  readonly drawer: BeatDrawer;
}

// Recurring traits (the "Why?" engine), shared by id across beats.
const STEPS_UP: BeatSignal = { id: "steps-up", kind: "trait", text: "Steps up unasked" };
const SELF_TAUGHT: BeatSignal = { id: "self-taught", kind: "trait", text: "Self-directed learning" };
const ASKS_WHY: BeatSignal = { id: "asks-why", kind: "trait", text: "Asks why before building" };
const REMIXES: BeatSignal = { id: "remixes", kind: "trait", text: "Remixes parts into new systems" };

// Other shared takeaways.
const DISCOVERY: BeatSignal = { id: "customer-discovery", kind: "skill", text: "Customer discovery" };

export const TIMELINE_BEATS: readonly TimelineBeat[] = [
  // ------------------------------------------------------------------ Origins
  {
    id: "origins-bionicle",
    eraId: "origins",
    year: 2005.0,
    impact: 0.2,
    when: "2004 — 2008",
    title: "Bionicle & Technic",
    dek: "An older brother's decade-old LEGO bucket, plus Bionicle and Technic kits, and never a manual. Ball-and-socket joints and motorized rovers started an interest in robotics and electronics.",
    signals: [REMIXES],
    icon: "joint",
    visual: { tier: "T3" },
    drawer: {
      context: "Mixed sets combined into bigger custom figures and machines.",
      outcome: "Grew into a college electronics bench: soldering iron, breadboards, transistors and LEDs.",
    },
  },
  {
    id: "origins-pokemon-types",
    eraId: "origins",
    year: 2006.5,
    impact: 0.16,
    when: "2006 — 2010",
    title: "Pokémon & Duel Masters",
    dek: "Deck building and type matchups taught an early lesson in systems: interacting variables, like dual types and status effects, beat raw stats.",
    signals: [{ id: "systems-thinking", kind: "skill", text: "Systems thinking" }],
    icon: "triad",
    visual: { tier: "T3" },
    drawer: {
      work: ["Custom decks tuned around combinations rather than single strong cards."],
    },
  },
  {
    id: "origins-beyblades",
    eraId: "origins",
    year: 2008.5,
    impact: 0.24,
    when: "2008 — 2011",
    title: "Custom competitive Beyblades",
    dek: "No stock builds. Defense rings, attack rings and bases swapped across tops to test torque, inertia and mass. Heavier is not always better: it depends on the opponent and the arena.",
    signals: [{ id: "tradeoffs", kind: "learning", text: "Context-dependent trade-offs" }, REMIXES],
    icon: "spin",
    visual: { tier: "T1" },
    drawer: {
      work: [
        "Single and double defense rings of different thickness, attack-ring shapes, base sizes.",
        "Pull speed and smoothness on the ripcord set launch speed and how fast it decays.",
      ],
      outcome: "Physics intuition from a plastic stadium and a homemade kadai-wok arena.",
    },
  },
  {
    id: "origins-court-sports",
    eraId: "origins",
    year: 2009.5,
    impact: 0.19,
    when: "2009 — 2014",
    title: "Basketball & volleyball",
    dek: "School and house teams from seventh grade on. Teamwork, the unspoken spatial rhythm of a good rally, and a competitive drive that stuck.",
    signals: [
      { id: "teamwork", kind: "trait", text: "Teamwork" },
      { id: "competitive-drive", kind: "trait", text: "Competitive drive" },
    ],
    icon: "ball",
    visual: { tier: "T1" },
    drawer: {},
  },
  {
    id: "origins-pokemon-roms",
    eraId: "origins",
    year: 2011.0,
    impact: 0.28,
    when: "2010 — 2013",
    title: "Building Pokémon ROM games",
    dek: "ROM editors found on YouTube, then about six custom Gen 1–3 games. Game design learned by doing: difficulty curves, encounter tables, rarity and map pacing.",
    signals: [{ id: "game-design", kind: "skill", text: "Systems & game design" }, SELF_TAUGHT],
    icon: "pixel",
    visual: { tier: "T2" },
    drawer: {
      outcome: "Why there is never a level 100 on Route 1: balance is a product decision.",
    },
  },
  {
    id: "origins-fusion-cooking",
    eraId: "origins",
    year: 2013.0,
    impact: 0.23,
    when: "2012 — 2014",
    title: "Fusion cooking",
    dek: "Food was the first love language. An upgraded Maggi first, then Indian flavors with global technique: paneer butter masala lasagna on roti sheets, and rajma shakshuka.",
    signals: [REMIXES, { id: "experimentation", kind: "trait", text: "Fearless experimentation" }],
    icon: "pan",
    visual: { tier: "T1" },
    drawer: {
      work: [
        "Lasagna layering with large roti sheets, shredded paneer and a hint of rose in the masala.",
        "Shakshuka's tomato base with Indian spices and rajma, eggs cracked straight into the sauce.",
      ],
    },
  },

  // -------------------------------------------------------------- MIT Manipal
  {
    id: "manipal-curiosity",
    eraId: "mit-manipal",
    year: 2015.0,
    impact: 0.22,
    when: "2014 — 2018",
    title: "Curiosity, suppressed and found",
    dek: "Rote, memorization-heavy exams flattened curiosity, and the GPA showed it. That friction started a lifelong habit of YouTube University: going wide and deep on its own terms.",
    signals: [{ id: "self-awareness", kind: "learning", text: "Self-awareness" }, SELF_TAUGHT],
    icon: "play",
    visual: { tier: "T2" },
    drawer: {
      context: "B.Tech in Computer Science & Engineering, Manipal Institute of Technology.",
      outcome: "Intellectual humility: the more you learn, the more you see how little you know.",
    },
  },
  {
    id: "manipal-applied-cs",
    eraId: "mit-manipal",
    year: 2016.2,
    impact: 0.21,
    when: "2015 — 2018",
    title: "Where computer science clicked",
    dek: "Rote exams never landed, but applied courses did: computer networks, cryptography, data structures and switching circuits. Anything that could be built and tested came easily.",
    signals: [{ id: "applied-cs", kind: "skill", text: "Applied computer science" }],
    icon: "gate",
    visual: { tier: "T2" },
    drawer: {},
  },
  {
    id: "manipal-hci-capstone",
    eraId: "mit-manipal",
    year: 2017.4,
    impact: 0.2,
    when: "2017 — 2018",
    title: "Reaching into 3D space",
    dek: "The final-year capstone in human-computer interaction asked how people could handle 3D digital objects directly, with prosthetics and sensor gloves as the input instead of a mouse.",
    signals: [{ id: "hci", kind: "skill", text: "Human-computer interaction" }],
    icon: "handpoints",
    visual: { tier: "T2" },
    drawer: {
      work: ["Explored prosthetics and sensor gloves as an input for 3D digital spaces in VR."],
    },
  },
  {
    id: "manipal-sponsorships",
    eraId: "mit-manipal",
    year: 2017.0,
    impact: 0.2,
    when: "2017",
    title: "Head of Sponsorships",
    dek: "Ran sponsorships for a major college fest in year three, cold-calling local, statewide and national sponsors to close deals. The first real sales and pitching work.",
    signals: [{ id: "b2b-sales", kind: "skill", text: "B2B sales" }, STEPS_UP],
    icon: "ticket",
    visual: { tier: "T2" },
    drawer: {
      outcome: "Social range, working across a wide student community far from the hometown bubble.",
    },
  },
  {
    id: "manipal-poker",
    eraId: "mit-manipal",
    year: 2017.8,
    impact: 0.26,
    when: "2010 — 2018",
    title: "Poker and expected value",
    dek: "Years of Texas Hold'em built a decision framework: judge the decision, not the outcome. Work out expected value with incomplete information, and re-size the bet as each card lands.",
    signals: [
      { id: "decision-quality", kind: "learning", text: "Decision quality over outcomes" },
      { id: "risk-sizing", kind: "skill", text: "Probabilistic risk sizing" },
    ],
    icon: "cards",
    visual: { tier: "T2" },
    drawer: {
      outcome: "A decision made yesterday does not lock in a decision tomorrow: fold or double down as the odds change.",
    },
  },

  // -------------------------------------------------------------------- Cerner
  {
    id: "cerner-pop-health",
    eraId: "cerner",
    year: 2018.8,
    impact: 0.24,
    when: "2018 — 2021",
    title: "Health tech, and asking why",
    dek: "Software engineer in Population Health, the big-data analytics org behind sepsis, readmission and palliative-care models. Went past sprint tickets and kept asking why each feature was built.",
    signals: [{ id: "health-data", kind: "skill", text: "Healthcare data systems" }, ASKS_WHY],
    icon: "pulse",
    visual: { tier: "T2" },
    drawer: {
      context: "Cerner (now Oracle Health), Bangalore. An overseas division where the norm was to keep your head down.",
      work: [
        "Long hours by choice, which earned trust and flexibility from leadership.",
        "Grew up around health insurance administration and health-tech investing, so the domain felt native.",
      ],
      outcome: "The habit of asking reps why features mattered, which later led to product management.",
    },
  },
  {
    id: "cerner-devcon",
    eraId: "cerner",
    year: 2019.2,
    impact: 0.22,
    when: "2019 — 2020",
    title: "DevCon speaker in year one",
    dek: "Presented twice at Cerner's annual developer conference alongside a senior engineering lead, starting in the first year. The craft behind it: code reviews and tests built to fail on fragile code.",
    signals: [
      { id: "test-design", kind: "skill", text: "Test design" },
      { id: "tech-communication", kind: "skill", text: "Technical communication" },
    ],
    icon: "presenter",
    visual: { tier: "T3", figure: { value: "2×", label: "DevCon talks" } },
    drawer: {
      context: "Almost unheard of for a junior engineer at a large multinational.",
    },
  },
  {
    id: "cerner-prod-ops",
    eraId: "cerner",
    year: 2019.9,
    impact: 0.27,
    when: "2019 — 2021",
    title: "First hand up in an outage",
    dek: "Joined an open live-incident channel where senior US and India engineers debugged production. Year one: listen and fetch logs. Year two: answer first when the leads were offline.",
    signals: [STEPS_UP, { id: "production-debugging", kind: "skill", text: "Production debugging" }],
    icon: "terminal",
    visual: { tier: "T3" },
    drawer: {
      work: [
        "Debugged across Splunk, Hadoop, Spinnaker, AWS S3 and on-prem systems.",
        "Solved incidents solo, or handed crisp triage to senior engineers.",
      ],
      outcome: "US engineering leadership started calling on this engineer by name during live outages.",
    },
  },
  {
    id: "cerner-hadoop",
    eraId: "cerner",
    year: 2020.3,
    impact: 0.36,
    when: "2020",
    title: "−90% load, 3× throughput",
    dek: "Spotted a recurring bottleneck in a distributed Hadoop pipeline that throttled clusters shared by hospital teams, proposed the fix, and rewrote the MapReduce algorithm.",
    signals: [{ id: "distributed-systems", kind: "skill", text: "Distributed-systems performance" }, { id: "ownership", kind: "trait", text: "Ownership under ambiguity" }],
    icon: "gauge",
    visual: { tier: "T2", figure: { value: "−90%", label: "cluster load · 3× throughput" } },
    drawer: {
      outcome: "90% lower cluster utilization and three times the throughput, which unblocked neighboring teams.",
    },
  },

  // ----------------------------------------------------------- COVID transition
  {
    id: "covid-dog-training",
    eraId: "covid-transition",
    year: 2019.5,
    impact: 0.2,
    when: "2019 — 2022",
    title: "From dog training to biotech",
    dek: "A first dog in 2019, a deep dive into behavioral training, then neighbors' dogs as paid clients. With health tech at home, it sparked a real interest in veterinary biotech.",
    signals: [{ id: "behavioral-empathy", kind: "trait", text: "Behavioral empathy" }, SELF_TAUGHT],
    icon: "dna",
    visual: { tier: "T3" },
    drawer: {
      outcome: "Led to genetics and protein-biology reading, the UCSD Life Sciences Club and shelter-dog volunteering.",
    },
  },
  {
    id: "covid-design-thinking",
    eraId: "covid-transition",
    year: 2021.5,
    impact: 0.31,
    when: "2021",
    title: "A deliberate reset",
    dek: "Used the COVID pause for a nine-month postgraduate diploma in innovation and design thinking, ending with a modern walking assistant for older adults and people recovering from injury.",
    signals: [
      { id: "design-thinking", kind: "skill", text: "Design thinking" },
      { id: "latent-needs", kind: "learning", text: "Latent needs over stated asks" },
    ],
    icon: "diploma",
    visual: { tier: "T3" },
    drawer: {
      work: [
        "Business Model Canvas, rapid iteration and needs discovery across three quarters.",
        "Three lean customer-discovery projects as the youngest member of a cross-functional, six-country cohort.",
      ],
      outcome: "A capstone design for a modernized walking assistant.",
    },
  },

  // -------------------------------------------------------------- UC San Diego
  {
    id: "ucsd-rady",
    eraId: "uc-san-diego",
    year: 2022.8,
    impact: 0.25,
    when: "2022 — 2024",
    title: "Front row, Dean's Award",
    dek: "A STEM MBA built on lean startup and customer discovery, where curiosity was rewarded. Front-row seat, questions for every professor, and the Dean's Award at graduation.",
    signals: [{ id: "curiosity", kind: "trait", text: "Relentless curiosity" }, DISCOVERY],
    icon: "award",
    visual: { tier: "T2" },
    drawer: {
      context: "UC San Diego, Rady School of Management.",
      work: [
        "Year-two leadership in three clubs: the Rady Student Association, Tech Club and Life Sciences Club.",
        "Volunteered training shelter dogs in San Diego.",
      ],
      outcome: "Dean's Award.",
    },
  },
  {
    id: "ucsd-sitewise",
    eraId: "uc-san-diego",
    year: 2023.2,
    impact: 0.32,
    when: "2022 — 2023",
    title: "Three pivots to a willing customer",
    dek: "Wi-Fi sensing for true 3D positioning, from a UCSD PhD partner. NSF I-Corps interviews moved the startup from warehouse robotics to biotech assets to live construction sites.",
    signals: [DISCOVERY, ASKS_WHY],
    icon: "mesh",
    visual: { tier: "T1", figure: { value: "3", label: "customer-driven pivots" } },
    drawer: {
      context: "Steel and concrete block wireless signal on big sites, so crews walked to trailers in the sun just to update drawings.",
      work: [
        "Warehouse robotics: the default market, but the economics did not work.",
        "Biotech assets: a strong technical fit, but no early customer would trial unproven tech.",
        "Construction: battery-powered routers in a self-adapting mesh that tells crews where to move nodes as the building rises.",
      ],
      outcome: "Silver runner-up at the StartR accelerator Demo Day, June 2023.",
    },
  },
  {
    id: "ucsd-publicis",
    eraId: "uc-san-diego",
    year: 2023.55,
    impact: 0.26,
    when: "2023",
    title: "Refused to ship a chatbot",
    dek: "A 10-week PM internship at Publicis Sapient early in the GenAI wave: a branded assistant for a global automaker. Not a text box: a different interface for each stage of the customer lifecycle.",
    signals: [{ id: "dynamic-ux", kind: "skill", text: "Dynamic UX design" }, ASKS_WHY],
    icon: "morph",
    visual: { tier: "T2", figure: { value: "4", label: "lifecycle interfaces" } },
    drawer: {
      work: [
        "Stages: brand awareness, shopping, purchase, and ownership and maintenance.",
        "A named assistant that honors the brand's legacy without copying it.",
      ],
      outcome: "Judged one of the top intern projects, and invited back to pitch the client and the group's CTO.",
    },
  },
  {
    id: "ucsd-i4ns",
    eraId: "uc-san-diego",
    year: 2023.82,
    impact: 0.3,
    when: "2023",
    title: "Drones before satellites",
    dek: "Innovating for National Security, sponsored by the National Guard. Interviews with Air Force and Navy stakeholders led to a pitch: fly idle drones right after ignition to track the fire line.",
    signals: [{ id: "problem-framing", kind: "skill", text: "Problem framing" }],
    icon: "flame",
    visual: { tier: "T3" },
    drawer: {
      context: "Wildfire detection data split across agencies, arriving too late to guide first responders.",
      work: ["Visited an Air Force facility to see MQ-9 Reaper drones up close."],
      outcome: "A plan to guide crews in the hours before satellites catch up.",
    },
  },
  {
    id: "ucsd-design-lab",
    eraId: "uc-san-diego",
    year: 2024.0,
    impact: 0.24,
    when: "2023 — 2025",
    title: "From the Design Lab to a DFM thesis",
    dek: "Deep dives into metal 3D printing led to UCSD's Design Lab, then a personal printer, then a thesis for software that predicts stress and surface finish before a part is printed.",
    signals: [{ id: "dfm", kind: "skill", text: "Design for manufacturing" }, SELF_TAUGHT],
    icon: "nozzle",
    visual: { tier: "T2" },
    drawer: {
      work: [
        "Hands-on with 3D printers, laser cutters and benchtop CNC.",
        "Explored print-in-place joints and found the gaps in existing tools.",
        "Thesis: DFM software that simulates material physics, slicing and print orientation, then suggests better designs.",
      ],
      outcome: "Physical intuition that paid off later on manufacturing floors.",
    },
  },
  {
    id: "ucsd-fluid-ui",
    eraId: "uc-san-diego",
    year: 2024.3,
    impact: 0.25,
    when: "2024",
    title: "Fluid UI, before dynamic UX",
    dek: "A Lab-to-Market capstone for interfaces that adapt to each person: a browser layer for consistent, personal layouts across sites, while site owners control what can change.",
    signals: [{ id: "product-concepting", kind: "skill", text: "Product concepting" }],
    icon: "layout",
    visual: { tier: "T2" },
    drawer: {
      context: "Rady Lab-to-Market capstone, year two.",
      outcome: "A concept that came before the mainstream dynamic-UX wave.",
    },
  },

  // ------------------------------------------------------------------ AmbyTech
  {
    id: "ambytech-sole-pm",
    eraId: "ambytech",
    year: 2024.6,
    impact: 0.36,
    when: "2024 — now",
    title: "Sole AI PM, hire number three",
    dek: "One of the first three hires, owning the whole AI roadmap. Drove the pivot from light AI features to an AI-first agentic platform, and led AI, frontend and backend engineers for six months.",
    signals: [STEPS_UP],
    icon: "compass",
    visual: { tier: "T1", figure: { value: "6 mo", label: "leading engineering" } },
    drawer: {
      context: "An industrial AI startup with no engineering lead for half a year.",
      work: [
        "Owned AI product decisions end to end, with the CEO's trust.",
        "Wrote technical specs alongside product specs and mockups, deep in agentic architecture with the AI engineers.",
        "AI native since the week ChatGPT launched in November 2022: a weekly diet of builders, researchers and investors.",
      ],
      outcome: "The product moved from low AI usage to an AI-first agentic platform.",
    },
  },
  {
    id: "ambytech-context-layer",
    eraId: "ambytech",
    year: 2025.0,
    impact: 0.32,
    when: "2024 — 2025",
    title: "Manuals no parser could read",
    dek: "Industrial machines come with 1,000-page scanned manuals full of circuit diagrams, and frontier parsers missed about half of what mattered. The answer: an upfront pipeline that builds a lasting context layer.",
    signals: [
      { id: "unstructured-data", kind: "skill", text: "Unstructured-data pipelines" },
      { id: "domain-intuition", kind: "learning", text: "Domain intuition over default advice" },
    ],
    icon: "scan",
    visual: { tier: "T1", figure: { value: "1,000+", label: "pages per manual" } },
    drawer: {
      work: [
        "Pushed for dynamic, variable-size RAG chunks over the uniform default, about six months before the industry moved the same way.",
        "LangChain for orchestration and agent evals; self-hosted Temporal for bulk ingestion of tens of thousands of pages per machine.",
        "Customer-curated video pipelines, so tribal knowledge stays editable.",
      ],
      outcome: "A context layer that improves as models improve, instead of a pipeline rebuilt for each one.",
    },
  },
  {
    id: "ambytech-field-kit",
    eraId: "ambytech",
    year: 2025.5,
    impact: 0.34,
    when: "2025",
    title: "A hands-free kit for loud floors",
    dek: "Off-the-shelf AR glasses failed on heat, battery, noise and safety. Rebuilt as two OSHA/ANSI-compliant units, then run in six live pilots across US aerospace and India pharma and medtech.",
    signals: [
      { id: "hardware-prototyping", kind: "skill", text: "Hardware prototyping" },
      { id: "field-reality", kind: "learning", text: "Field reality over spec sheets" },
    ],
    icon: "glasses",
    visual: { tier: "T1", figure: { value: "2 wks → 6 hrs", label: "machine outage, fixed live" } },
    drawer: {
      work: [
        "Unit one: a bone-conduction Bluetooth headset with a boom mic, worn with foam earplugs.",
        "Unit two: safety glasses with a wired POV camera in a 3D-printed clip on the brow bar.",
      ],
      outcome: "In one pilot, a two-week machine outage was fixed in six hours.",
    },
  },
  {
    id: "ambytech-platform",
    eraId: "ambytech",
    year: 2026.0,
    impact: 0.38,
    when: "2025 — now",
    title: "A platform that grows with the models",
    dek: "Customers name the problem; trained reps configure tenant-level instructions, roles and themes, with no code. When frontier models improve, the product upgrades without a new deploy.",
    signals: [
      { id: "platform-architecture", kind: "skill", text: "Platform architecture" },
      { id: "reliability", kind: "learning", text: "Reliability over AI novelty" },
    ],
    icon: "layers",
    visual: { tier: "T2", figure: { value: "3", label: "apps, one platform" } },
    drawer: {
      context: "Not everyone wants a chatbot. On a factory floor, bad software wastes real time and creates bad data.",
      work: [
        "Four default knowledge structures: preventive maintenance, SOPs, FAQs and error codes, plus custom modules.",
        "A Flutter app for technicians, a desktop workbench for experts and managers, and a cloud AI layer for live traffic and bulk ingestion.",
        "Now building an agentic software factory.",
      ],
      outcome: "Expanded from aerospace manufacturing into medical devices and pharma R&D equipment without custom code.",
    },
  },
];
