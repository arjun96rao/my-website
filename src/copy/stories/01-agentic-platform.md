---
slug: agentic-platform
order: 1
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: The Work Before the Answer
summary: Building an AI platform that prepares verified maintenance knowledge before anyone asks a question.
---

Early on at AmbyTech, we were building AI the way most teams start: one standalone feature at a time. Each one looked promising in a demo, and each one left us maintaining a separate pocket of glue code. Sitting down with our CEO, we chose a harder, cleaner path—pivoting away from one-off features toward a single composable agentic core where every improvement could compound.

As the sole product manager, I designed the workflows, data structures, knowledge schemas, and screens, wrote the product and technical specs, and lead our two AI engineers—alongside roughly six months coordinating frontend and backend engineers as the platform took shape. Working that closely with sharp engineers is my favorite kind of building: small enough to move fast, close enough that product judgment and system detail constantly sharpen each other.

The real bottleneck had almost nothing to do with chat. Many of the industrial machines our customers rely on are older machines documented in 1,000+ page scanned manuals dense with diagrams and icons, alongside technician videos. When we ran off-the-shelf parsers over them, they missed roughly half of what mattered. Putting a chat box on top of half-read manuals only produces confident wrong answers.

So we moved the hard work upstream. Chat uses only 10–20% of our tokens. The rest turns manuals and videos into verified, source-linked preventive-maintenance procedures, SOPs, FAQs, and error-code guides—each traceable back to its original page or clip. To preserve the meaning carried by layouts and visuals, we built structure-aware dynamic chunking rather than slicing documents into fixed-size blocks.

* * *

We also built assuming the models underneath us would keep shifting. Modular workflows across models and tools let us upgrade capabilities as models improve, without waiting on code deploys. Just as important, we designed around what enterprise customers actually want. Teams running complex operations don't want to pick models or build their own agents; they want reliable software that fits how they work. New customers are set up through tenant configuration sets shaped around roles, profiles, and industry context—with no new application code.

Today that core powers six live pilots across US aerospace and Indian pharma and medical devices. When the upstream work is done with care, dependable AI doesn't draw attention to itself—it just feels like someone already read the whole manual before you walked into the room.
