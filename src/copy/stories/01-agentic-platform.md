---
slug: agentic-platform
order: 1
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: AI systems built to outlast the model
summary: I own AmbyTech's composable agentic platform—turning scanned factory manuals and videos into verified, source-linked procedures across six live pilots.
---

Factories run on aging machines, and much of what people need to know about them is buried. A manual can run past a thousand scanned pages, packed with wiring diagrams and icons. Other knowledge lives only in videos and senior technicians' heads. When a machine stops, a technician needs a dependable answer—and a way to check where it came from.

We could have kept bolting on standalone AI features. Instead, the CEO and I changed direction and built a composable agentic platform from reusable parts.

I own that product end to end. I designed its workflows, data structures, knowledge schemas, and screens, and I write the product and technical specs. I lead two AI engineers, and for about six months without an engineering lead, I also coordinated frontend and backend work so the whole system shipped together.

## The work before chat

Chat is the part people see, but it's only 10–20% of our token use. Most of the work happens upstream, in pipelines that turn scanned manuals and customer videos into artifacts a maintenance team actually uses: preventive-maintenance procedures, SOPs, FAQs, and error-code guides. Every step is verified and linked back to its source page.

The first obstacle was reading the manuals at all. Off-the-shelf parsers missed about half of what mattered—especially icons and labeled diagrams where the real instruction lives. We also replaced standard fixed-size retrieval chunks with structure-aware dynamic chunking that follows each manual's own sections, procedures, and diagrams, keeping related context intact.

## Upgrades without a deploy

Models and tools improve every few months while 30-year-old machine manuals do not. Our workflows stay modular across models and tools so we can upgrade a step without deploying new code.

Customers get that flexibility without having to operate it. Enterprise teams don't want to pick models, tune prompts, or build their own agents—they want the maintenance problem solved. We deliver Service-as-a-Software through tenant configuration sets structured around roles, profiles, and industry context, with no new application code per customer.

## Six pilots, one platform

The platform is live in six pilots spanning aerospace manufacturing in the US and pharma and medical devices in India—different industries and equipment running on one shared core.
