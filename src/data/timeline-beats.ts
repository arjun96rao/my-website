/**
 * Curated, public-safe timeline narrative data for `/timeline/`.
 *
 * Strictly subtracted editorial copy — never imports or exposes private vault notes,
 * never names AmbyTech customer companies, and excludes side projects completely.
 * Ordered reverse-chronologically (2026 at top → 2004 at bottom) while every beat's
 * numeric `year` decreases monotonically so the 1996 → 2026 bottom rail glides
 * smoothly right-to-left as the visitor scrolls down.
 */

export type SignalKind = "skill" | "behavior" | "learning" | "trait";

export type ThroughlineId = "health-biotech" | "making-robotics";

export type VisualTier = "T1" | "T2" | "T3" | "read-only";

export type BeatIconId =
  | "compass"
  | "layers"
  | "sliders"
  | "glasses"
  | "spark"
  | "graduation"
  | "grid-morph"
  | "printer"
  | "radar"
  | "wireframe"
  | "mesh"
  | "helix"
  | "iterate"
  | "pipeline"
  | "terminal"
  | "mic"
  | "pulse"
  | "glove"
  | "handshake"
  | "cards"
  | "flame"
  | "gamepad"
  | "court"
  | "spin"
  | "diamond"
  | "joint";

export interface TakeawaySignal {
  readonly kind: SignalKind;
  readonly text: string;
}

export interface BeatDrawer {
  readonly context: string;
  readonly architecture: string;
  readonly outcome: string;
  readonly highlights: readonly string[];
}

export interface TimelineBeat {
  readonly id: string;
  readonly eraId: string;
  /** Strictly descending timestamp matching the 1996 → 2026 proportional rail. */
  readonly year: number;
  readonly yearLabel: string;
  readonly spanLabel?: string;
  readonly title: string;
  readonly hook: string;
  readonly icon: BeatIconId;
  readonly tier: VisualTier;
  readonly schematicCaption: string;
  readonly signals: readonly TakeawaySignal[];
  readonly throughlines?: readonly ThroughlineId[];
  readonly drawer: BeatDrawer;
}

export interface TimelineEraSection {
  readonly id: string;
  readonly title: string;
  readonly range: string;
  readonly subtitle: string;
  readonly start: number;
  readonly end: number;
}

export const SIGNAL_META: Record<
  SignalKind,
  { readonly label: string; readonly hint: string }
> = {
  skill: { label: "Skill", hint: "Technical & product craft" },
  behavior: { label: "Behavior", hint: "Ownership under ambiguity" },
  learning: { label: "Learning", hint: "Mental models & judgment" },
  trait: { label: "Trait", hint: "Enduring curiosity & wiring" },
};

export const SIGNAL_ORDER: readonly SignalKind[] = ["skill", "behavior", "learning", "trait"];

export const THROUGHLINE_META: Record<
  ThroughlineId,
  { readonly label: string; readonly shortLabel: string; readonly summary: string }
> = {
  "health-biotech": {
    label: "Health-Tech → Biotech",
    shortLabel: "Health → Biotech",
    summary: "Healthcare foundations → Cerner Pop Health → behavioral science → UCSD life sciences & vet biotech.",
  },
  "making-robotics": {
    label: "Making → Robotics & Mfg",
    shortLabel: "Making → Robotics",
    summary: "Bionicle & Technic → electronics bench → UCSD Design Lab & 3D printing → AmbyTech factory floors.",
  },
};

export const THROUGHLINE_ORDER: readonly ThroughlineId[] = ["health-biotech", "making-robotics"];

/** Six eras ordered reverse-chronologically (2026 at top → 2004 at bottom). */
export const TIMELINE_ERA_SECTIONS: readonly TimelineEraSection[] = [
  {
    id: "ambytech",
    title: "AMBYTECH",
    range: "2024 — 2026",
    subtitle: "Zero-to-one industrial AI platform, engineering leadership & field hardware",
    start: 2024.5,
    end: 2026.5,
  },
  {
    id: "uc-san-diego",
    title: "UC SAN DIEGO",
    range: "2022 — 2024",
    subtitle: "Rady STEM MBA, four venture/product crucibles & additive manufacturing",
    start: 2022.72,
    end: 2024.5,
  },
  {
    id: "covid-transition",
    title: "COVID TRANSITION",
    range: "2021 — 2022",
    subtitle: "Creative reset into human-centered innovation & behavioral science",
    start: 2021.2,
    end: 2022.72,
  },
  {
    id: "cerner",
    title: "CERNER",
    range: "2018 — 2021",
    subtitle: "Population Health distributed engineering, live prod-ops & DevCon",
    start: 2018.5,
    end: 2021.2,
  },
  {
    id: "mit-manipal",
    title: "MIT MANIPAL",
    range: "2014 — 2018",
    subtitle: "Applied computer science, VR-glove HCI, early B2B sales & expected value",
    start: 2014.6,
    end: 2018.5,
  },
  {
    id: "origins",
    title: "ORIGINS",
    range: "2004 — 2014",
    subtitle: "Systems intuition forged through remixing, mechanics, games & kitchens",
    start: 2004.0,
    end: 2014.6,
  },
];

export const TIMELINE_BEATS: readonly TimelineBeat[] = [
  // =========================================================================
  // ERA 1 · AMBYTECH (2024 – 2026)
  // =========================================================================
  {
    id: "ambytech-ai-pm",
    eraId: "ambytech",
    year: 2026.35,
    yearLabel: "2024",
    spanLabel: "Present · Sole AI PM",
    title: "Sole AI PM & 6-Month Engineering Lead",
    hook: "Joined as one of the first three hires, drove the pivot to an AI-first agentic platform, and led AI, frontend, and backend engineers for six months without an engineering lead.",
    icon: "compass",
    tier: "T1",
    schematicCaption: "Zero-to-one product + engineering convergence & agentic software factory",
    signals: [
      { kind: "behavior", text: "Full-stack ambiguity ownership" },
      { kind: "skill", text: "Agentic workflow architecture" },
      { kind: "learning", text: "Technical specs earn eng trust" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Stepped into an early industrial startup with high ambiguity and light AI usage. Earned CEO trust to own the end-to-end AI roadmap and pivoted the product strategy toward an agentic platform—now extending into an agentic software factory.",
      architecture:
        "Operated directly across product specs, UI flows, and backend architecture with AI engineers. When the team lacked an engineering lead for roughly six months, coordinated sprint execution and architectural decisions across AI, frontend, and backend engineers.",
      outcome:
        "Turned an early concept into a multi-surface industrial AI platform deployed across live manufacturing and R&D environments while maintaining velocity through a critical leadership gap.",
      highlights: [
        "One of the first three hires; sole owner of AI product roadmap",
        "Pivoted product from low-AI utility to an AI-first agentic platform",
        "Led AI, frontend & backend engineering execution for ~6 months",
      ],
    },
  },
  {
    id: "ambytech-context-layer",
    eraId: "ambytech",
    year: 2026.0,
    yearLabel: "2025",
    spanLabel: "2026 · Data Pipeline",
    title: "Upfront Context Layer & Dynamic RAG",
    hook: "Built an ingestion and enrichment pipeline for 1,000+ page scanned machine manuals with circuit diagrams, pushing dynamic RAG chunking six months ahead of industry consensus.",
    icon: "layers",
    tier: "T1",
    schematicCaption: "Bulk PDF + circuit iconography → Temporal orchestration → durable context layer",
    signals: [
      { kind: "skill", text: "Dynamic RAG & Temporal + LangChain" },
      { kind: "learning", text: "Structure beats uniform chunking" },
      { kind: "behavior", text: "Betting on first-principles intuition" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Aging industrial machines rely on 1,000+ page scanned paper manuals filled with dense circuit diagrams and domain iconography—plus tribal knowledge locked in technicians' heads. Frontier parsers alone missed roughly half of critical details.",
      architecture:
        "Designed an upfront bulk ingestion and enrichment layer orchestrated on self-hosted Temporal (handling tens of thousands of pages per machine) with LangChain for agent workflows and evals. Rejected uniform fixed-size RAG chunks in favor of dynamic variable-sized chunks aligned to manual structure, alongside editable customer video pipelines for tribal knowledge.",
      outcome:
        "Created a durable, model-agnostic context layer that compounds in accuracy as foundation models improve, without forcing teams to re-index from scratch.",
      highlights: [
        "Solved ~50% information loss from frontier parsers on scanned circuit manuals",
        "Championed dynamic variable-size RAG chunking ~6 months before mainstream convergence",
        "Paired self-hosted Temporal bulk pipelines with editable tribal-knowledge videos",
      ],
    },
  },
  {
    id: "ambytech-platform",
    eraId: "ambytech",
    year: 2025.6,
    yearLabel: "2025",
    spanLabel: "Platform Architecture",
    title: "Tenant-Configurable Zero-Deploy Platform",
    hook: "Architected a three-surface platform where tenant config sets adapt workflows across aerospace, medtech, and pharma R&D—upgrading with frontier models with zero code deploys.",
    icon: "sliders",
    tier: "T1",
    schematicCaption: "Flutter Field App · Desktop Workbench · Dual-Scale Cloud & AI Layer",
    signals: [
      { kind: "skill", text: "Multi-tenant platform design" },
      { kind: "learning", text: "Never force users to build agents" },
      { kind: "skill", text: "Cross-industry abstraction" },
    ],
    throughlines: ["making-robotics", "health-biotech"],
    drawer: {
      context:
        "Industrial operators want machine uptime, not an agent-builder canvas. The core philosophy became selling a system that grows alongside each customer and upgrades automatically as frontier models leap forward.",
      architecture:
        "Structured three coordinated surfaces—a Flutter mobile/web app for technicians, a desktop workbench for experts and admins to curate knowledge and tickets, and a dual-scale cloud/AI backend handling live traffic plus bulk uploads. Shipped four default knowledge primitives (Preventative Maintenance, SOPs, FAQs, Error Codes) configurable per tenant without custom code.",
      outcome:
        "Unlocked rapid expansion beyond US aerospace manufacturing into medical device and pharmaceutical R&D equipment without maintaining forked codebases.",
      highlights: [
        "Zero-code tenant config sets for roles, instructions, and UI themes",
        "4 core knowledge structures: PM, SOPs, FAQs, and Error Codes",
        "Expanded cleanly from aerospace manufacturing into medtech & pharma R&D",
      ],
    },
  },
  {
    id: "ambytech-pov-kit",
    eraId: "ambytech",
    year: 2025.2,
    yearLabel: "2025",
    spanLabel: "Hardware & Field",
    title: "2-Unit OSHA Remote Support Kit & Pilots",
    hook: "When all-in-one AR glasses failed factory heat, battery, and noise, assembled a two-unit OSHA-compliant POV kit validated across six US and India pilots—cutting a 2-week outage to 6 hours.",
    icon: "glasses",
    tier: "T1",
    schematicCaption: "Unit 1: Bone-conduction boom headset · Unit 2: Safety glasses + 3D-printed top POV clip",
    signals: [
      { kind: "skill", text: "Hardware-software ergonomics" },
      { kind: "behavior", text: "Field-driven rapid iteration" },
      { kind: "learning", text: "Physical constraints decide adoption" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Off-the-shelf all-in-one AR headsets overheated, ran dry mid-shift, and clashed with hearing protection on loud factory floors.",
      architecture:
        "Decoupled the problem into two ergonomic, OSHA/ANSI-compliant units: (1) a separate bone-conduction Bluetooth headset with a boom mic worn alongside foam earplugs, and (2) standard safety glasses fitted with a wired POV camera housed inside a 3D-printed clip snapped onto the top brow bar.",
      outcome:
        "Validated across six live industrial pilots spanning US aerospace manufacturing and India pharma/medtech floors, helping slash a two-week machine outage down to six hours live.",
      highlights: [
        "Decoupled 2-unit assembly beats integrated AR on heat, weight & battery",
        "Custom 3D-printed brow clip mounts wired POV optics onto standard safety glasses",
        "Field-validated across 6 US & India pilots (2-week outage → 6 hours)",
      ],
    },
  },
  {
    id: "ai-native",
    eraId: "ambytech",
    year: 2024.65,
    yearLabel: "2022",
    spanLabel: "Present · Continuous",
    title: "AI Native Since Day 1",
    hook: "Grew alongside generative AI from the week ChatGPT launched—turning an obsessive builder/podcast flywheel into clear judgment on when to trust models and when not to.",
    icon: "spark",
    tier: "T2",
    schematicCaption: "Hype wave vs. grounded reliability & compounding human-in-the-loop data",
    signals: [
      { kind: "trait", text: "Audio-visual learning velocity" },
      { kind: "learning", text: "Not everyone wants a chatbot" },
      { kind: "learning", text: "Reliable UX compounds data flywheels" },
    ],
    drawer: {
      context:
        "Used AI from November 2022 as a breadth-and-depth learning multiplier rather than an answer shortcut—tracking engineers, designers, PMs, and researchers week by week.",
      architecture:
        "Translated frontier releases into reliable software boundaries: dynamic RAG, eval harnesses, source traceability, and human-in-the-loop editing where factory safety and harsh environments punish brittle demos.",
      outcome:
        "Built a repeatable instinct for separating transient model hype from durable product leverage—software that stays out of the way until needed, producing cleaner data that compounds every model generation.",
      highlights: [
        "Continuous AI fluency since Nov 2022 across academic & production environments",
        "Bridges frontier research to high-reliability physical-world workflows",
        "Designs human-in-the-loop data flywheels that appreciate with newer models",
      ],
    },
  },

  // =========================================================================
  // ERA 2 · UC SAN DIEGO (2022 – 2024)
  // =========================================================================
  {
    id: "ucsd-rady",
    eraId: "uc-san-diego",
    year: 2024.3,
    yearLabel: "2022",
    spanLabel: "2024 · STEM MBA",
    title: "Rady STEM MBA, Dean's Award & 3 Clubs",
    hook: "In an environment that rewarded curiosity, sat in the front row, graduated with the Dean's Award, and led three Year-2 clubs across student governance, tech, and life sciences.",
    icon: "graduation",
    tier: "T2",
    schematicCaption: "Rady Student Association · Tech Club · Life Sciences Club",
    signals: [
      { kind: "trait", text: "Front-bencher curiosity turnaround" },
      { kind: "behavior", text: "Cross-disciplinary community leadership" },
      { kind: "skill", text: "Lean startup & customer discovery" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "Chose Rady's technical, data-driven STEM MBA specifically for its entrepreneurship and lean-discovery DNA—and immediately thrived in a classroom culture that welcomed hard questions.",
      architecture:
        "Balanced four hands-on venture/innovation programs alongside Year-2 leadership roles in the Rady Student Association (RSA), Tech Club, and Life Sciences Club (genetics, microbiology, pharmacology), while volunteering to train shelter dogs at The Animal Pad.",
      outcome:
        "Graduated with the Dean's Award, proving that when curiosity is encouraged rather than rote-tested, depth and leadership compound rapidly.",
      highlights: [
        "Dean's Award recipient in technical STEM MBA",
        "Led 3 clubs simultaneously: RSA, Tech Club & Life Sciences Club",
        "Volunteered training shelter dogs at The Animal Pad in San Diego",
      ],
    },
  },
  {
    id: "ucsd-fluid-ui",
    eraId: "uc-san-diego",
    year: 2024.1,
    yearLabel: "2024",
    spanLabel: "Lab-to-Market",
    title: "Fluid UI · Personalized Dynamic Interfaces",
    hook: "Designed an early-AI capstone for adaptive browser interfaces that reshape site layouts to each user's preferences while giving site owners structured control over exposed elements.",
    icon: "grid-morph",
    tier: "T2",
    schematicCaption: "Consistent personal layout schema adapting across arbitrary web domains",
    signals: [
      { kind: "skill", text: "Dynamic UX systems thinking" },
      { kind: "trait", text: "Ahead-of-curve product intuition" },
      { kind: "learning", text: "Balancing user agency & owner control" },
    ],
    drawer: {
      context:
        "Before generative and dynamic UI became mainstream, explored why users must re-learn navigation and layout conventions across every single website in the same category.",
      architecture:
        "Proposed a browser/plugin abstraction layer that maps structured site components into a user's preferred personal layout grammar while preserving publisher/brand guardrails over what can be recomposed.",
      outcome:
        "Completed as the Year-2 Rady Lab-to-Market capstone, sharpening an enduring thesis on malleable software interfaces.",
      highlights: [
        "Early-AI product vision predating mainstream dynamic-UX patterns",
        "Dual-sided architecture serving both reader ergonomics and site-owner control",
      ],
    },
  },
  {
    id: "ucsd-3d-printing",
    eraId: "uc-san-diego",
    year: 2023.95,
    yearLabel: "2023",
    spanLabel: "2025 · Additive Mfg",
    title: "UCSD Design Lab → Personal 3D Printer & DFM",
    hook: "Moved from UCSD Design Lab CNCs and printers to a personal 3D printer, developing a product thesis for physics-aware Design for Manufacturing software.",
    icon: "printer",
    tier: "T2",
    schematicCaption: "Print orientation · anisotropic stress/strain · print-in-place joint geometry",
    signals: [
      { kind: "skill", text: "Additive manufacturing & DFM intuition" },
      { kind: "trait", text: "Hands-on physical systems curiosity" },
      { kind: "learning", text: "Orientation governs part strength" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Sparked by deep dives into aerospace metal additive manufacturing, spent Year 2 getting hands-on inside UCSD's Design Lab with 3D printers, laser cutters, and benchtop CNCs.",
      architecture:
        "Bought a personal 3D printer to dissect print-in-place joints, tolerances, and slicing trade-offs firsthand—later informing a thesis for end-to-end DFM software that simulates material physics, slicing strategy, and print orientation to predict directional stress/strain and propose stronger geometries.",
      outcome:
        "Built real shop-floor intuition that paid immediate dividends when walking manufacturing floors and iterating custom 3D-printed hardware clips at AmbyTech.",
      highlights: [
        "Hands-on fabrication across 3D printers, laser cutters & benchtop CNCs",
        "Product thesis for physics-simulated slicing & automated DFM suggestions",
        "Direct physical bridge to AmbyTech factory floors & 3D-printed POV clip",
      ],
    },
  },
  {
    id: "ucsd-i4ns",
    eraId: "uc-san-diego",
    year: 2023.82,
    yearLabel: "Fall 2023",
    spanLabel: "10-Week Sprint",
    title: "i4NS · Wildfire Situational Awareness",
    hook: "Sponsored by the National Guard, interviewed Air Force and Navy stakeholders and pitched deploying off-duty MQ-9 Reaper drones right after ignition to bridge satellite blind spots.",
    icon: "radar",
    tier: "T3",
    schematicCaption: "Ignition detection → off-duty MQ-9 recon → live fire-line containment loop",
    signals: [
      { kind: "skill", text: "Defense & stakeholder discovery" },
      { kind: "behavior", text: "High-tempo 10-week synthesis" },
      { kind: "learning", text: "Latency kills situational awareness" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Wildfire first responders face fragmented intelligence between initial ignition and orbital satellite passes—exactly when fire lines shift fastest.",
      architecture:
        "Inside Innovating for National Security (i4NS), interviewed Air Force and Navy operators and visited an Air Force facility to study MQ-9 Reaper capabilities up close. Proposed routing off-duty aerial recon assets immediately post-ignition to stream shifting perimeter telemetry to ground teams.",
      outcome:
        "Delivered a grounded operational concept aligning existing defense assets with urgent civilian emergency response.",
      highlights: [
        "Sponsored by the National Guard; interviewed Air Force & Navy stakeholders",
        "On-site Air Force facility visit inspecting MQ-9 Reaper systems",
        "Targeted the critical detection-to-containment latency window",
      ],
    },
  },
  {
    id: "ucsd-publicis",
    eraId: "uc-san-diego",
    year: 2023.55,
    yearLabel: "Summer 2023",
    spanLabel: "Chicago · PM Intern",
    title: "Publicis Sapient · GenAI Vehicle Lifecycle UX",
    hook: "Refused to ship a generic text chatbot—designed a morphing GenAI assistant adapting its interface across awareness, shopping, purchase, and ownership for a global automaker.",
    icon: "wireframe",
    tier: "T2",
    schematicCaption: "Abstract UI morphology shifting across 4 automotive lifecycle stages",
    signals: [
      { kind: "skill", text: "Lifecycle product design" },
      { kind: "behavior", text: "Rejecting generic chatbot defaults" },
      { kind: "learning", text: "UI form must follow user intent" },
    ],
    drawer: {
      context:
        "During a 10-week PM internship in Chicago early in the GenAI wave, teamed with engineers and fellow PM interns to envision an AI customer experience for one of the world's largest automakers.",
      architecture:
        "Crafted a distinct branded assistant identity honoring legacy heritage without clashing, and mapped structurally different visual interfaces for each lifecycle stage—from enthusiast discovery and comparison to purchase and ongoing vehicle ownership.",
      outcome:
        "Recognized by judges as one of the top internship projects for holistic customer thinking; invited back to pitch both the automaker's representative and the consulting group's CTO.",
      highlights: [
        "4 distinct lifecycle interface states instead of a one-size chat box",
        "Selected as a top internship project for customer-journey depth",
        "Invited to pitch the automaker client rep and consulting CTO",
      ],
    },
  },
  {
    id: "ucsd-sitewise",
    eraId: "uc-san-diego",
    year: 2023.35,
    yearLabel: "2022",
    spanLabel: "2023 · StartR Silver",
    title: "NSF I-Corps & Sitewise Networks (3 Pivots)",
    hook: "Partnered with a UCSD PhD on 3D Wi-Fi sensing, running 25–50+ discovery interviews across three pivots—from warehouse robotics and biotech to live construction mesh networks.",
    icon: "mesh",
    tier: "T1",
    schematicCaption: "Pivot 1: Warehouses → Pivot 2: Biotech Assets → Pivot 3: Construction Mesh",
    signals: [
      { kind: "skill", text: "Deep-tech customer discovery" },
      { kind: "learning", text: "Urgent pain beats technical fit" },
      { kind: "behavior", text: "Disciplined evidence-led pivoting" },
    ],
    throughlines: ["making-robotics", "health-biotech"],
    drawer: {
      context:
        "Commercializing high-accuracy true 3D (X-Y-Z) Wi-Fi wireless sensing out of a UCSD lab required finding early adopters willing to deploy unproven hardware today.",
      architecture:
        "Executed three crisp customer-driven pivots across NSF I-Corps and the StartR Accelerator: (1) warehouse robotics (tough unit economics), (2) high-value biotech assets (strong form-factor fit, slow trial willingness), and (3) evolving battery-powered mesh routers on active UCSD construction sites where steel and concrete starved crews of CAD connectivity.",
      outcome:
        "Earned Silver Runner-Up at StartR Inclusion-Impact Demo Day (Jun 2023), validating an urgent wedge that kept crews productive on site instead of trekking back to office trailers.",
      highlights: [
        "25–50+ customer discovery interviews driving 3 structured market pivots",
        "Solved concrete/steel dead zones with self-adapting construction mesh guidance",
        "StartR Inclusion-Impact Accelerator Silver Runner-Up",
      ],
    },
  },

  // =========================================================================
  // ERA 3 · COVID TRANSITION (2021 – 2022)
  // =========================================================================
  {
    id: "covid-dog-biotech",
    eraId: "covid-transition",
    year: 2021.9,
    yearLabel: "2019",
    spanLabel: "2022 · Behavioral Spark",
    title: "Self-Taught Dog Trainer → Veterinary Biotech",
    hook: "Turned self-taught behavioral training into paid local clients—fusing with family health-tech roots to ignite a lasting interest in veterinary biotech and life sciences.",
    icon: "helix",
    tier: "T3",
    schematicCaption: "Behavioral feedback loops → genetics, protein biology & veterinary biotech",
    signals: [
      { kind: "trait", text: "High-agency self-directed mastery" },
      { kind: "behavior", text: "Behavioral empathy & observation" },
      { kind: "trait", text: "Authentic biotech & life-science pull" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "After getting his own dog in 2019, dove deeply into canine behavioral conditioning and began taking on neighbors' dogs as paid training clients.",
      architecture:
        "Practiced systematic reinforcement, clear signaling, and calm feedback loops—while pairing that hands-on animal care with lifelong exposure to healthcare via his father's health-tech background.",
      outcome:
        "Catalyzed a genuine curiosity for veterinary biotech, genetics, and protein biology that carried straight into UCSD's Life Sciences Club and shelter volunteering.",
      highlights: [
        "Built paid local dog-training practice purely through self-study",
        "Bridged behavioral empathy + health-tech roots into vet biotech interest",
      ],
    },
  },
  {
    id: "covid-design-thinking",
    eraId: "covid-transition",
    year: 2021.3,
    yearLabel: "2021",
    spanLabel: "9-Month Reset",
    title: "Design Thinking Diploma & Mobility Capstone",
    hook: "Took a deliberate 9-month creative reset (Emeritus PGDID) to formalize human-centered innovation—culminating in a modernized walking-assistant capstone for seniors and recovery patients.",
    icon: "iterate",
    tier: "T3",
    schematicCaption: "Empathize → frame latent need → Business Model Canvas → rapid prototype",
    signals: [
      { kind: "skill", text: "Design thinking & Business Model Canvas" },
      { kind: "learning", text: "Uncovering latent human needs" },
      { kind: "behavior", text: "Intentional career reinvention" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "Used the pandemic pause to deliberately step out of pure engineering execution and build formal muscles in innovation, product framing, and user empathy.",
      architecture:
        "Completed three intensive quarters covering customer discovery, Business Model Canvas iteration, and rapid prototyping as the youngest member of a cross-functional global cohort (legal, mechanical PhD, design engineering, HR). Designed a modernized walking assistant addressing dignity and ergonomics for elderly and post-injury users.",
      outcome:
        "Formalized the bridge from backend software engineering to human-centered product management ahead of Rady MBA.",
      highlights: [
        "9-month Post Graduate Diploma in Innovation & Design Thinking",
        "Final capstone: modernized walking assistant for seniors & injury recovery",
        "Youngest teammate across cross-functional engineering, PhD & design peers",
      ],
    },
  },

  // =========================================================================
  // ERA 4 · CERNER / ORACLE HEALTH (2018 – 2021)
  // =========================================================================
  {
    id: "cerner-hadoop",
    eraId: "cerner",
    year: 2020.6,
    yearLabel: "2020",
    spanLabel: "Distributed Systems",
    title: "Hadoop MapReduce Rewrite (−90% Load, 3× Speed)",
    hook: "Independently spotted a distributed pipeline bottleneck throttling shared hospital-team clusters, pitched the redesign, and cut cluster utilization by 90% at 3× throughput.",
    icon: "pipeline",
    tier: "T2",
    schematicCaption: "Bottleneck expansion → 3× throughput surge → 90% lighter cluster footprint",
    signals: [
      { kind: "skill", text: "Distributed Hadoop MapReduce tuning" },
      { kind: "behavior", text: "Proactive root-cause initiative" },
      { kind: "learning", text: "Shared infra bottlenecks multiply pain" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "A recurring data pipeline bottleneck was saturating shared analytics clusters across hospital engineering teams, slowing downstream jobs well beyond Arjun's own squad.",
      architecture:
        "Profiled execution stages, traced the algorithmic choke point, proposed a cleaner MapReduce rewrite without waiting to be assigned, and shipped the optimized pipeline into production.",
      outcome:
        "Slashed cluster resource consumption by 90% while boosting throughput 3×—immediately unblocking neighboring healthcare analytics teams.",
      highlights: [
        "90% reduction in shared cluster resource utilization",
        "3× faster end-to-end distributed job throughput",
        "Self-initiated investigation, proposal, and production rollout",
      ],
    },
  },
  {
    id: "cerner-prod-ops",
    eraId: "cerner",
    year: 2020.0,
    yearLabel: "2019",
    spanLabel: "2021 · Live Incidents",
    title: "Unasked Live Production-Ops Ownership",
    hook: "Voluntarily camped in an open US+India incident channel debugging Splunk, Hadoop, Spinnaker, and S3 outages—until US senior engineering leads started calling him out by name.",
    icon: "terminal",
    tier: "read-only",
    schematicCaption: "Silent Year-1 log triage → Year-2 solo live incident resolution across US & India",
    signals: [
      { kind: "behavior", text: "Volunteering into high-stakes outages" },
      { kind: "skill", text: "Splunk, Spinnaker, Hadoop & S3 triage" },
      { kind: "learning", text: "Reliability is learned in production" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "In a large overseas engineering center where the default norm was staying inside sprint tickets, joined an open Microsoft Teams channel where senior US and India engineers fought live production fires.",
      architecture:
        "Spent Year 1 observing silently and fetching logs or links to save seniors minutes. By Year 2, raised his hand first whenever incidents dropped while leads were offline—resolving bugs solo or delivering crisp triage across Splunk, Hadoop, Spinnaker, AWS S3, and on-prem infra.",
      outcome:
        "Earned direct cross-timezone trust until US senior engineering leadership actively paged and credited him by name during live incidents.",
      highlights: [
        "Unasked ownership across Splunk, Hadoop, Spinnaker, AWS S3 & on-prem",
        "Progressed from Year-1 log helper to trusted live-incident responder",
        "Called out by name by US senior engineering leadership during outages",
      ],
    },
  },
  {
    id: "cerner-devcon",
    eraId: "cerner",
    year: 2019.4,
    yearLabel: "2019",
    spanLabel: "2020 · 2× Speaker",
    title: "Cerner DevCon Speaker (2×, Starting Year 1)",
    hook: "Advocated writing tests engineered to break fragile code—and presented twice at Cerner's annual developer conference alongside his senior lead starting in Year 1.",
    icon: "mic",
    tier: "read-only",
    schematicCaption: "Adversarial testing discipline · Year-1 & Year-2 DevCon technical talks",
    signals: [
      { kind: "behavior", text: "Raising engineering bar as a junior" },
      { kind: "skill", text: "Adversarial testing & code review" },
      { kind: "skill", text: "Technical storytelling on stage" },
    ],
    drawer: {
      context:
        "Speaking at a multinational's flagship annual developer conference as a first-year engineer was virtually unheard of.",
      architecture:
        "Championed rigorous code reviews and failure-seeking test suites—tests written to expose fragile edge cases rather than rubber-stamp green builds—and co-presented two DevCon sessions with his senior engineering lead.",
      outcome:
        "Built lasting communication confidence translating deep systems craftsmanship to large engineering audiences.",
      highlights: [
        "2× Cerner DevCon speaker beginning in first year out of college",
        "Advocated failure-seeking tests over checkbox coverage",
      ],
    },
  },
  {
    id: "cerner-pop-health",
    eraId: "cerner",
    year: 2018.8,
    yearLabel: "2018",
    spanLabel: "Bangalore · Pop Health",
    title: "Population Health & Health-Tech Origin Bridge",
    hook: "Built large-scale clinical analytics for sepsis, readmission, and palliative care—while family roots in Indian health-insurance TPA sparked the habit of asking customers why.",
    icon: "pulse",
    tier: "read-only",
    schematicCaption: "Clinical risk streams (sepsis · VTE · readmission) + product 'Why?' spark",
    signals: [
      { kind: "skill", text: "Large-scale clinical data pipelines" },
      { kind: "trait", text: "Native healthcare domain fluency" },
      { kind: "behavior", text: "Asking customer reps 'why' before coding" },
    ],
    throughlines: ["health-biotech"],
    drawer: {
      context:
        "Joined Cerner's forward-looking Population Health big-data org in Bangalore alongside exposure to legacy EHR/EMR workflows. Growing up around his father's third-party health insurance administration (TPA) and health-tech investing gave immediate fluency in healthcare incentives.",
      architecture:
        "Worked on real-time large-scale customer data fetches supporting clinical programs like sepsis risk, readmission, VTE, and palliative care—putting in curious extra hours while proactively questioning customer reps on the 'why' behind feature requests.",
      outcome:
        "Planted the unmistakable seed for transitioning from pure software engineering into technical product management.",
      highlights: [
        "Engineered Population Health analytics across sepsis, VTE & readmission",
        "Healthcare domain fluency rooted in family health-insurance TPA background",
        "Habit of interrogating feature 'why' sparked the pivot to Product Management",
      ],
    },
  },

  // =========================================================================
  // ERA 5 · MIT MANIPAL (2014 – 2018)
  // =========================================================================
  {
    id: "manipal-applied-cs",
    eraId: "mit-manipal",
    year: 2018.1,
    yearLabel: "2014",
    spanLabel: "2018 · B.Tech CS",
    title: "Applied CS, VR-Glove HCI & Curiosity Reframe",
    hook: "Rote exams suppressed curiosity and kept undergrad GPA modest—yet applied systems (Networks, Crypto, Switching) and a VR sensor-glove HCI capstone lit up YouTube University for life.",
    icon: "glove",
    tier: "T2",
    schematicCaption: "Rote memorization friction vs. Applied CS + VR prosthetic sensor-glove HCI",
    signals: [
      { kind: "learning", text: "Environment shapes curiosity depth" },
      { kind: "skill", text: "Networks, Cryptography & HCI prototyping" },
      { kind: "trait", text: "Intellectual humility via self-study" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Honest self-awareness: rote exam-memorization classes stifled engagement before the high-agency muscle had matured—forming a sharp contrast with the later front-bencher Dean's Award turnaround at Rady.",
      architecture:
        "Came alive whenever courses focused on real protocols, systems, and labs—Computer Networks, Cryptography, Data Structures, and Switching Circuits—culminating in an HCI capstone exploring prosthetics/sensor gloves to manipulate 3D digital spaces in VR.",
      outcome:
        "Friction with rigid classrooms launched a lifelong habit of self-paced learning across 'YouTube University,' instilling deep intellectual humility.",
      highlights: [
        "Thrived in applied labs: Computer Networks, Cryptography & Switching Circuits",
        "Final HCI capstone: sensor/prosthetic gloves for 3D VR interaction",
        "Launched lifelong self-directed learning across wide technical domains",
      ],
    },
  },
  {
    id: "manipal-sponsorships",
    eraId: "mit-manipal",
    year: 2017.1,
    yearLabel: "2017",
    spanLabel: "Year 3 · Early Sales",
    title: "Head of Sponsorships (Early B2B Cold-Call Sales)",
    hook: "Led sponsorships for a major college festival—picking up the phone for direct cold calls to close local, statewide, and national brand partners.",
    icon: "handshake",
    tier: "T2",
    schematicCaption: "Cold outreach → value framing → local, state & national sponsor closes",
    signals: [
      { kind: "behavior", text: "Zero-fear cold-call pitching" },
      { kind: "skill", text: "B2B negotiation & partner closing" },
      { kind: "trait", text: "High social adaptability" },
    ],
    drawer: {
      context:
        "Stepping far outside his hometown bubble into a diverse campus community, took ownership of funding a large-scale student festival.",
      architecture:
        "Ran end-to-end outbound pitching—cold-calling decision makers, tailoring audience value propositions, and negotiating deliverables with local, state, and national sponsors.",
      outcome:
        "Built early commercial muscle and comfort hearing 'no' that later carried directly into enterprise customer discovery and startup pitching.",
      highlights: [
        "Head of Sponsorships for flagship Year-3 college festival",
        "Closed local, statewide, and national sponsors via direct cold calls",
      ],
    },
  },
  {
    id: "manipal-poker",
    eraId: "mit-manipal",
    year: 2015.8,
    yearLabel: "2010",
    spanLabel: "2018 · Risk Sizing",
    title: "Poker & Expected Value Under Uncertainty",
    hook: "Years of Texas Hold'em forged a durable product framework: separate decision quality from short-term outcomes, compute EV live, and never let yesterday's bet lock tomorrow's move.",
    icon: "cards",
    tier: "T2",
    schematicCaption: "Flop → Turn → River Bayesian update · EV quality vs. noisy outcome",
    signals: [
      { kind: "learning", text: "Decision quality ≠ short-term outcome" },
      { kind: "learning", text: "Dynamic commitment as new info lands" },
      { kind: "skill", text: "Probabilistic EV & risk sizing" },
    ],
    drawer: {
      context:
        "Played Texas Hold'em across high school and college—not as gambling, but as a live laboratory for decisions under incomplete information.",
      architecture:
        "Internalized dynamic probability updating as each card lands (flop → turn → river), sizing bets strictly against pot odds and expected value rather than sunk cost or ego.",
      outcome:
        "A product-judgment mental model used every week: yesterday's roadmap bet never locks you into tomorrow's decision once sharper evidence arrives.",
      highlights: [
        "Separates process quality from outcome variance",
        "Dynamic commitment: fold or double down as new information arrives",
        "Direct foundation for startup pivoting and roadmap prioritization",
      ],
    },
  },

  // =========================================================================
  // ERA 6 · ORIGINS (2004 – 2014)
  // =========================================================================
  {
    id: "origins-cooking",
    eraId: "origins",
    year: 2013.2,
    yearLabel: "2012",
    spanLabel: "2014+ · Culinary Remix",
    title: "Fusion Cooking",
    hook: "From Indianized ramen-style Maggi to Paneer Butter Masala Lasagna (roti sheets + shredded paneer) and Rajma Shakshuka—learning fearless remixing by combining global technique with bold flavor.",
    icon: "flame",
    tier: "T1",
    schematicCaption: "Two culinary grammars converging: roti-sheet lasagna & simmering rajma shakshuka",
    signals: [
      { kind: "trait", text: "Fearless cross-domain remixing" },
      { kind: "skill", text: "Iterative flavor & technique synthesis" },
      { kind: "learning", text: "Great fusion respects both structures" },
    ],
    drawer: {
      context:
        "Food was the original love language. Watching global chefs dissect technique sparked an instinct to deconstruct dishes into structural roles rather than rigid recipes.",
      architecture:
        "Progressed from late-night curry-leaf + raw-egg Maggi upgrades to structured culinary fusion: Paneer Butter Masala Lasagna (swapping pasta for large roti sheets and mozzarella for shredded paneer with hints of rose) and Rajma Shakshuka (simmering spiced rajma tomato-onion base with eggs cracked straight into the pan).",
      outcome:
        "Trained an enduring creative reflex: borrow proven structural techniques from one domain and recombine them boldly with deep native craft from another.",
      highlights: [
        "Paneer Butter Masala Lasagna: roti sheets + shredded paneer + rose notes",
        "Rajma Shakshuka: Indian-spiced rajma base + poached eggs in the pan",
        "Treats recipes as composable systems rather than fixed checklists",
      ],
    },
  },
  {
    id: "origins-pokemon-roms",
    eraId: "origins",
    year: 2011.6,
    yearLabel: "2010",
    spanLabel: "2013 · Game Design",
    title: "Building Custom Pokémon ROM Games",
    hook: "Discovered ROM editors on YouTube and built ~6 custom Gen 1–3 games—intuitively learning systems design, encounter curves, rarity math, and why Route 1 can't hold a Level 100.",
    icon: "gamepad",
    tier: "T2",
    schematicCaption: "8-bit tile grid · wild encounter probability tables · difficulty pacing",
    signals: [
      { kind: "skill", text: "Systems & difficulty-curve balancing" },
      { kind: "trait", text: "Self-taught builder via YouTube" },
      { kind: "learning", text: "Constraints make experiences fun" },
    ],
    drawer: {
      context:
        "Not content just playing Pokémon, tracked down community ROM-hacking toolchains on YouTube and built roughly six custom editions across Gen 1–3 engines.",
      architecture:
        "Edited maps, wild encounter tables, rarity distributions, trainer rosters, and level curves—learning quickly through playtesting why unbalanced power spikes break progression.",
      outcome:
        "Earliest hands-on taste of shipping an interactive software world end-to-end and tuning rules for another human's experience.",
      highlights: [
        "Built ~6 custom Gen 1–3 ROM games (FireRed, Emerald, Gold/Silver eras)",
        "Intuitively mastered pacing, progression curves & probability tables",
      ],
    },
  },
  {
    id: "origins-court-sports",
    eraId: "origins",
    year: 2010.2,
    yearLabel: "2009",
    spanLabel: "2014 · School Teams",
    title: "Competitive Basketball & Volleyball",
    hook: "Played competitively for school teams and houses from 7th grade—forging unspoken spatial rhythm, trust under pressure, and a genuine competitive edge.",
    icon: "court",
    tier: "T1",
    schematicCaption: "Shot arc geometry · 2-player rally timing & spatial anticipation",
    signals: [
      { kind: "behavior", text: "Team-first spatial anticipation" },
      { kind: "trait", text: "Competitive composure under pressure" },
    ],
    drawer: {
      context:
        "Spent middle and high school competing across school teams and intraschool houses in both basketball and volleyball.",
      architecture:
        "Learned to read teammates' timing without speaking—setting up rallies, adjusting spacing on the fly, and owning mistakes immediately on the next possession.",
      outcome:
        "Built the collaborative rhythm and calm intensity that still shows up in tight engineering sprints and live customer deployments.",
      highlights: [
        "Competitive school & house basketball and volleyball from 7th grade",
        "High-trust team coordination and real-time spatial awareness",
      ],
    },
  },
  {
    id: "origins-beyblades",
    eraId: "origins",
    year: 2009.0,
    yearLabel: "2008",
    spanLabel: "2011 · Arena Physics",
    title: "Custom Competitive Beyblades",
    hook: "Never ran stock Gen-1 builds—swapped metal weight disks, defense rings, and bases across plastic stadiums and homemade kadai wok arenas to explore torque, inertia, and spin decay.",
    icon: "spin",
    tier: "T1",
    schematicCaption: "Layered part swaps · ripcord launch RPM · rotational speed-decay trade-off",
    signals: [
      { kind: "learning", text: "Heavier isn't always better—context wins" },
      { kind: "trait", text: "Hardware hacking & empirical testing" },
      { kind: "skill", text: "Intuitive rotational physics" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "First-generation clip-together plastic-and-metal Beyblades were an irresistible playground for physical experimentation.",
      architecture:
        "Cross-swapped single vs. double defense rings, attack-ring profiles, internal columns, and bases—testing how mass distribution, zipper-tooth ripcord pull smoothness, and bowl curvature (plastic dome vs. makeshift metal kadai wok) shifted RPM decay and knockouts.",
      outcome:
        "Intuitively grasped that optimal engineering always depends on the operating environment and opponent—never a single spec in isolation.",
      highlights: [
        "Empirical trade-offs across torque, rotational inertia, mass & friction",
        "Tested builds across both plastic stadiums and homemade kadai wok arenas",
        "Connected ripcord launch smoothness directly to RPM decay curves",
      ],
    },
  },
  {
    id: "origins-pokemon-types",
    eraId: "origins",
    year: 2007.2,
    yearLabel: "2006",
    spanLabel: "2010 · Rule Systems",
    title: "Pokémon & Duel Masters Combinatorial Systems",
    hook: "Deck-building and dual-type matchup matrices taught an early systems truth: interacting variables and synergies consistently outperform brute-force stats.",
    icon: "diamond",
    tier: "T3",
    schematicCaption: "Dual-type interaction matrix & combinatorial synergy graph",
    signals: [
      { kind: "learning", text: "Interactions beat raw individual stats" },
      { kind: "trait", text: "Pattern recognition in rule systems" },
    ],
    drawer: {
      context:
        "Immersed early in Pokémon battle mechanics and Duel Masters trading card deck optimization.",
      architecture:
        "Studied how dual-type multipliers, status effects, and card-draw curves interacted across multi-turn sequences.",
      outcome:
        "Planted an intuitive appreciation for combinatorial systems design long before writing a line of code.",
      highlights: [
        "Dual-type matchup matrices and status-effect synergies",
        "Early intuition for combinatorial trade-offs over raw stats",
      ],
    },
  },
  {
    id: "origins-bionicle",
    eraId: "origins",
    year: 2005.0,
    yearLabel: "2004",
    spanLabel: "2008 · First Builds",
    title: "Bionicle, LEGO Technic & College Electronics",
    hook: "Inherited a 10-year mixed LEGO bucket and tossed the manuals—moving from Bionicle ball-and-socket robotics and motorized Technic kits to a personal college electronics bench.",
    icon: "joint",
    tier: "T3",
    schematicCaption: "Articulated ball-and-socket joints · Technic kinematics · breadboard electronics",
    signals: [
      { kind: "trait", text: "Never-follow-the-manual builder instinct" },
      { kind: "skill", text: "Mechanical joints & basic electronics" },
    ],
    throughlines: ["making-robotics"],
    drawer: {
      context:
        "Started with an older brother's decade-old mixed LEGO bucket, then added Bionicles and motorized LEGO Technic boats and rovers—always remixing sets into bigger custom creations.",
      architecture:
        "Bionicles sparked fascination with humanoid robotics and articulated ball-and-socket kinematics; Technic planted an itch for motors and circuits that later led to assembling a personal college electronics bench (soldering iron, breadboards, resistors, capacitors, transistors, LEDs).",
      outcome:
        "The earliest root of the making → robotics → advanced manufacturing throughline running straight to today.",
      highlights: [
        "Remixed multi-set Bionicle humanoid joints & motorized LEGO Technic builds",
        "Carried mechanical curiosity into a personal college soldering & breadboard bench",
      ],
    },
  },
];

export function getBeatById(id: string): TimelineBeat | undefined {
  return TIMELINE_BEATS.find((b) => b.id === id);
}

export function getBeatsForEra(eraId: string): readonly TimelineBeat[] {
  return TIMELINE_BEATS.filter((b) => b.eraId === eraId);
}
