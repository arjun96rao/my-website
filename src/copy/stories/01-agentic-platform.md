---
slug: agentic-platform
order: 1
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: The Manual Outlives the Model
summary: When a machine's maker is gone, what's left is a scanned paper manual and whatever senior technicians remember. I lead the agentic platform that turns both into procedures experts can check—and chat turned out to be the small part.
---

Many of the critical machines our customers depend on have outlasted the companies that built them. The manufacturer has often been acquired or shut down, leaving nobody left to call. What survives is usually a scan of a paper original: a thousand pages or more of wiring diagrams, circuit drawings, and industrial icons, alongside videos and whatever senior technicians still carry in their heads.

When AmbyTech started, the plan was a few standalone AI features. The obvious recipe was to run those manuals through a good document parser, index the text, and let technicians ask questions.

Then we looked closely at what the parsers returned. The best off-the-shelf ones missed about half of what mattered—especially diagrams, schematics, and icon callouts. When a wiring diagram carries the meaning of a page, extracting clean paragraphs isn't enough. A better index wouldn't have saved it. The real job was to read those pages in steps, keep each procedure attached to its diagram, draft the maintenance documents a team actually uses, and leave every claim tied back to the page it came from.

So the CEO and I changed course and made an agentic platform the core of the product. I designed the workflows, the data structures and knowledge schemas underneath them, and the screens on top, writing the product and technical specs alongside the two AI engineers I lead and mentor—and for roughly six months when we had no engineering lead, coordinating frontend and backend engineering too.

### Do the hard work on the data once

One early disagreement was about where to cut a manual. The standard retrieval advice at the time was fixed-size chunks. A cut made by length, though, can separate step six from step seven, or slice a procedure away from its diagram. Industrial manuals already have a structure someone thought hard about. I pushed for dynamic chunking along each manual's own boundaries: sections, procedures, and diagrams.

Next came what to produce from those pieces. A maintenance team needs more than chat replies; it needs preventive maintenance procedures, SOPs, FAQs, and error-code guides. Our agents read the manuals and customer videos, enrich what they find, verify it, and compile those documents. Every step links back to its exact source page so a plant expert can check it and edit it. Nobody about to open a critical machine should have to take our word for what the manual says.

Answering technicians' questions—the part everyone pictures when they hear "AI for maintenance"—accounts for only 10–20% of our token use. Most of the work happens before anyone asks anything. That is why we put the heavy processing and design effort up front, storing the enriched structure where any newer model can put it to work. Models change every few months. A thirty-year-old machine's manual does not.

Model churn had a second consequence: no single model could be wired into the product. We built the workflows as modular, composable steps across models and tools so a stronger model or tool can take over a stage without a code deploy.

### What the customer shouldn't have to know

Enterprise customers don't want to choose which model to run, write prompts, or maintain an agent builder. They want their maintenance problem handled.

So they describe the operational problem and we do the configuring—delivering the service as software, where the customer gets working outcomes instead of a toolkit to learn. Each customer gets its own tenant configuration, assembled from reusable parts with no new application code and organized around how their people actually work: roles, profiles, and industry. The goal is a short setup in place of a slow legacy migration.

The platform is live in six pilots across aerospace manufacturing in the US and pharma and medical devices in India. The industries differ, but the system underneath is the same—built around the simple bet to put the hard work into the parts that still hold true when the next model ships.
