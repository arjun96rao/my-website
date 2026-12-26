---
slug: agentic-platform
order: 1
where: AmbyTech
role: AI Product Manager
when: 2024-Present
title: Agentic AI integrated for ease-of-use
summary: At AmbyTech, I helped pivot from standalone AI features to a composable agentic platform built for messy factory manuals and technician videos. It now runs six live pilots, with chat accounting for just 10-20% of token use.
deepDives:
  - title: "More about why chat is only 10-20% of token use"
    body: "A chat turn looks cheap, but on scanned factory manuals it only answers from whatever survived parsing, and off-the-shelf parsers missed roughly half of the diagrams, icons, and technical context that mattered. Our pipeline spends most tokens before anyone types a question: running structure-aware dynamic chunking, enriching raw scans and videos, verifying each step against its source page, and compiling preventive-maintenance procedures, SOPs, FAQs, and error-code guides. Chat then sits on top of verified knowledge instead of guessing from raw PDFs."
  - title: "More about tenant configuration sets vs. agent builders"
    body: "Enterprise buyers do not want to pick foundation models, tune prompts, or maintain an agent builder. With Service-as-a-Software, every customer runs on the same core application code and differs only by a tenant configuration set encoding roles, profiles, industry context, and workflow bindings. That keeps upgrades shared across customers while turning onboarding into configuration instead of custom engineering."
---

Factories run on aging, critical machines whose original manufacturers have often been acquired or shut down. Much of what technicians need to keep them running sits in 1,000+ page scanned manuals full of wiring diagrams and icons, alongside walkthrough videos and tribal knowledge.

When I joined AmbyTech as one of the first three hires and the sole product manager, we were building standalone AI features one at a time. Partnering with our CEO, we changed direction and built a composable agentic platform core instead. I own the product and architecture with the team: designing the workflows, data structures, knowledge schemas, and screens, writing the product and technical specs, leading two AI engineers, and for roughly six months coordinating frontend and backend engineering so everything shipped together.

## Doing the hard work before anyone opens chat

Most teams picture enterprise AI as a chat box on top of PDFs. On our platform, answering technician chat questions is only 10-20% of token use. The heavy lifting happens upstream, turning scanned manuals and customer videos into structured artifacts maintenance teams already know how to run: preventive-maintenance procedures, SOPs, FAQs, and error-code guides. Every step links back to its exact source page so a plant expert can verify and edit it before anyone relies on it on the floor.

To keep technical meaning intact, we also moved away from fixed-size retrieval chunks. Cutting a factory manual every N tokens separates a wiring diagram from its legend or splits a safety warning off the procedure it governs. I pushed for structure-aware dynamic chunking that follows each manual's own sections, procedures, and diagrams.

## Upgrading models without rewriting the product

Frontier models turn over every few months, while 30-year-old machine manuals do not. We designed the workflows as modular steps across models and tools, storing enriched context in durable schemas so a stronger model can take over a stage without a code deploy.

Customers get that flexibility without having to manage AI plumbing. They describe their operational problems, and we assemble a tenant configuration set from reusable parts with no new application code per customer.

## Six pilots on one shared core

Today the platform is live in six pilots spanning aerospace manufacturing in the US and pharma and medical devices in India. Different industries and machines run on one core platform, configured around how each team actually works.
