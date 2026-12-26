---
slug: agentic-platform
order: 1
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: One core beats a pile of point tools
summary: Turning 1,000-page factory manuals and videos into verified procedures on a composable agentic platform—now live in six pilots.
deepDives:
  - title: "Why chat is only 10–20% of token use"
    body: "A chat turn looks cheap, but on scanned factory manuals it only answers from whatever survived parsing—and off-the-shelf parsers missed roughly half of the diagrams, icons, and technical context that mattered. So our pipeline spends most tokens before anyone types a question: running structure-aware dynamic chunking, enriching raw scans and videos, verifying each step against its source page, and compiling preventive-maintenance procedures, SOPs, FAQs, and error-code guides. Chat then sits on top of verified knowledge instead of guessing from raw PDFs."
  - title: "Tenant configuration sets over DIY agent builders"
    body: "Enterprise buyers don't want to pick models, tune prompts, or maintain an agent builder. With Service-as-a-Software, every customer runs on the same core application code and differs only by a tenant configuration set—encoding roles, profiles, industry context, and workflow bindings. That keeps upgrades shared across customers while turning onboarding into configuration instead of custom engineering."
---

When I joined AmbyTech as the sole PM, we were building standalone AI features one by one. Partnering with our CEO, we pivoted to a composable agentic core—workflows, data structures, and knowledge schemas that compound across every customer.

I own the product and architecture with our team: designing the workflows, schemas, screens, and product and technical specs, leading two AI engineers, and for roughly six months coordinating frontend and backend work so every piece shipped together.

Factories run aging machines documented in 1,000+ page scanned manuals and technician videos. Rather than slapping chat on raw documents, we do the heavy work upstream—chat is only 10–20% of token use—turning messy legacy sources into verified, source-linked operational procedures experts can audit and edit.

Because frontier models shift every few months while 30-year-old manuals do not, we kept workflows modular across models and tools so capabilities upgrade without code deploys. New plants deploy via tenant configuration rather than new application code. Today that single core powers six live pilots across US aerospace and Indian pharma and medical devices.
