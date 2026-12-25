---
slug: agentic-platform
order: 1
tier: flagship
tag: AI Systems Architecture
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: "An Agentic AI Platform for Legacy Factory Machines"
dek: "Models turn over every few months and 30-year-old manuals don't, so we structured the data once and kept the models replaceable."
summary: "Architected AmbyTech's composable agentic pipeline—turning 1,000-page scanned manuals and videos into source-linked procedures now live in six US and India pilots."
snapshot:
  problem: "Off-the-shelf parsers missed ~50% of wiring diagrams, schematics, and iconography in 1,000+ page scanned manuals."
  coreCall: "Build a modular upstream enrichment pipeline with structure-aware chunking, durable schemas, and tenant config sets."
  outcome: "Six live pilots across US aerospace manufacturing and Indian pharma and medical devices."
deepDives:
  - title: "Why chat is only 10–20% of our token spend"
    intro: >-
      Most enterprise AI tools spend their tokens at query time, re-reading messy chunks every time someone types a question. On scanned factory manuals, that pattern inherits every parser miss at the exact moment a technician needs a reliable answer. Our token budget runs upstream across four distinct stages:
    bullets:
      - lead: "Read"
        text: "extract scanned pages, wiring diagrams, circuit drawings, icons, and customer videos."
      - lead: "Enrich"
        text: "attach structural relationships and machine context raw scans lack."
      - lead: "Verify"
        text: "anchor every extracted step to its source page so domain experts can audit and edit it."
      - lead: "Transform"
        text: "compile verified context into reusable maintenance artifacts (PM schedules, SOPs, FAQs, error-code guides)."
    outro: >-
      Doing that work once upfront gives plants auditable procedures even when nobody opens chat—and lets future models operate on structured knowledge instead of raw scans.
  - title: "Inside a tenant config set (vs. customer-built agents)"
    intro: >-
      Giving enterprise operations teams a blank prompt editor or visual agent builder sounds flexible, but plant leaders have no interest in operating AI plumbing. Building one-off customer code forks doesn't scale either. Instead, every tenant runs on the same core platform and differs by a configuration set assembled with no new application code:
    bullets:
      - lead: "Roles & profiles"
        text: "operator, technician, and expert permissions and views."
      - lead: "Industry & machine context"
        text: "domain vocabulary, safety checks, and procedure schemas."
      - lead: "Workflow & tool bindings"
        text: "which reusable ingestion, verification, and output modules run for that site."
    outro: >-
      The honest tradeoff is that onboarding configuration sits with our team rather than self-serve. Reusable parts keep that practical—turning a new plant deployment into configuration rather than custom engineering.
---

## The Constraint

Industrial plants depend on decades-old, mission-critical machines whose original manufacturers have often been acquired or shut down. What survives is usually a 1,000+ page scanned paper manual dense with wiring diagrams, circuit schematics, and specialized icons—plus senior technicians' walkthrough videos and unwritten tribal knowledge.

When we tested frontier off-the-shelf document parsers on those scans, they missed roughly half of the technical detail that mattered, especially diagram callouts and iconography. Dropping a chatbot onto broken extraction cannot be trusted on a factory floor, where one bad step halts production.

## Architecture Ownership

I joined as the only PM when the roadmap was a few standalone AI features. Partnering with our CEO, I helped replace that plan with an agentic platform core. I owned the system shape end to end—defining the workflow stages, underlying data structures, knowledge schemas, expert-review screens, and product and technical specs. I lead and mentor the two AI engineers building it, and for roughly six months when we had no engineering lead, I also coordinated frontend and backend engineering.

## Three Core Architecture Calls

**Structure the data once upstream.** Chat is only 10–20% of our token usage, by design. Most compute runs before anyone asks a question—turning scanned manuals and videos into structured artifacts maintenance teams already use: preventive maintenance procedures, SOPs, FAQs, and error-code guides. Every step links back to its exact source page so a plant expert can verify and edit it.

**Chunk along the manual's own structure.** Fixed-size RAG windows work for prose, not factory manuals, where an arbitrary cut separates a procedure from its wiring diagram or splits a warning off the step it governs. I pushed for structure-aware dynamic chunking along each manual's real boundaries—sections, procedures, and schematics—paying more build effort upfront to keep technical context intact.

**Keep models and tools replaceable.** Frontier models improve every few months while legacy machine manuals stay unchanged. We structured the workflows as composable modules across models and tools, storing enriched context in durable schemas so a stronger model can take over a step without a code deploy.

## Delivery Model

Enterprise customers never pick a model, write a prompt, or maintain an agent builder. They describe an operational problem, and we assemble their setup from reusable parts—Service-as-a-Software, trading self-serve setup for fast, dependable deployment across six live pilots in US aerospace manufacturing and Indian pharma and medical devices.
