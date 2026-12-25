---
slug: agentic-platform
order: 1
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: An AI platform designed to outlast the models it runs on
summary: Models turn over every few months while industrial manuals stay the same for decades, so I architected AmbyTech's agentic platform to structure customer knowledge once and keep models replaceable.
bullets:
  - "Ownership & traction: sole PM owning workflows, knowledge schemas, screens, and specs; six live pilots"
  - "Data-first compute: chat is only 10–20% of token use; most tokens turn manuals and videos into verified procedures"
  - "Composable delivery: models and tools swap without code deploys, and new tenants deploy via configuration sets"
---

AmbyTech's platform is live in six pilots across aerospace manufacturing in the US and pharma and medical devices in India. These plants run aging, critical machines whose original manufacturers have often been acquired or shut down. What survives is a scanned paper manual, a handful of technician videos, and whatever senior operators remember.

When I joined as the sole PM, our early plan was a few standalone AI features answering questions against raw PDFs. That broke immediately on complex diagrams and multi-step procedures. Partnering with our CEO, I pivoted the product to an agentic platform core—owning the workflow architecture, underlying data structures, knowledge schemas, UI screens, and product and technical specs. I lead and mentor the two AI engineers building it, and for about six months without an engineering lead, I also coordinated frontend and backend engineering.

## Most of the work happens before anyone opens a chat

Chat is the part of an AI product people notice. In practice, answering technicians' questions accounts for only 10–20% of our token usage, by design. Most tokens run upstream: reading, enriching, verifying, and transforming scanned manuals and customer videos into structured operational knowledge.

The source material forces that split. Industrial manuals often run past 1,000 pages of scanned paper packed with wiring diagrams, circuit drawings, and specialized icons. Frontier off-the-shelf parsers missed roughly half of what mattered—especially diagram callouts, schematics, and iconography. Putting a chat box on top of raw parser output would have answered from half a manual.

Instead, multi-step workflows produce artifacts a maintenance team already knows how to run: preventive maintenance procedures, SOPs, FAQs, and error-code guides. Every step links back to its exact source page so a plant expert can verify and edit it before technicians rely on it on the floor.

## Let the manual's layout set the chunk boundaries

The simpler default for retrieval was fixed-size chunking. That works for prose you can slice anywhere. In a factory manual, a fixed cutoff separates a wiring diagram from its legend or splits a safety warning off the procedure it governs.

I pushed for structure-aware dynamic chunking along each manual's own boundaries—its sections, procedures, and diagrams. It took more engineering upfront than a fixed window, and it keeps together the context a technician needs to read as one unit.

## Keep models replaceable so the data work compounds

Tying core logic to one model release creates rework every time a stronger model arrives, even though the manuals underneath haven't changed. We invest the heavy processing into durable knowledge schemas and source-linked structures stored where newer models can use them immediately.

The orchestration layer is composable across models and tools—broken into modular steps for reading, enriching, verifying, and transforming content—so we can adopt a better model without rewriting the pipeline or shipping a code deploy. We pay more design and ingestion work upfront so every model upgrade builds on knowledge already structured.

## Customers describe the problem, and we configure the tenant

Enterprise B2B teams do not want to pick foundation models, tune prompts, or maintain an agent builder. Handing them a DIY toolkit would have handed them our job.

Instead, we deliver the outcome as Service-as-a-Software. Customers describe their operational problems, and we assemble a tenant configuration set from reusable platform parts—tailored to their roles, site profiles, and industry context—with no new application code per customer. Every plant runs on the same core platform, turning what usually looks like a long custom integration into a short configuration setup.
