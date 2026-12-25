---
slug: hadoop
order: 4
tier: earlier
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: Three Joins, Every Two Hours
summary: A Hadoop cluster shared across hospital analytics teams kept slowing to a crawl, and nobody owned the problem. I got curious and started pulling the thread.
---

At Cerner I was a software engineer on the Population Health analytics team, building across the stack—from frontend screens to data pipelines behind hospital programs for sepsis, readmission, and palliative care.

Those pipelines ran on a Hadoop cluster shared with other teams, and every couple of hours it bogged down for many of us at once. A slowdown like that is easy to let linger: it affects everyone a little, passes on its own, and belongs to no single ticket. Nobody had been assigned to investigate it.

I started digging into cluster timings anyway and traced the spikes to a recurring job. It was one of ours.

The job's purpose was sensible. Whenever a patient's data changed, it generated new observations for that patient. Across three separate joins, though, it pulled every patient record in the entire population, including all the patients for whom nothing had changed. It was doing an enormous amount of work to arrive at a small answer.

What made it almost funny was that the system already knew the small answer. It stored which patients had changed since the last run—the filter was simply being applied too late, after the expensive joins were over. I moved it ahead of all three joins.

The job's cluster utilization dropped by 90%, and it ran 3x faster, returning capacity to the other teams sharing the cluster. The flaw turned out not to be ours alone. Once I shared what I had found, roughly eight other teams built on the same pipeline templates checked their own jobs and fixed the exact same thing.

I have never thought of this as a story about clever code. Any engineer who looked closely at those joins would have spotted it. The real work was noticing, and deciding that an unowned slowdown was worth an afternoon's curiosity.

It also showed me where my reach ended. I could cut a job's cluster load by 90% and give capacity back to neighboring teams, yet from that seat I couldn't influence what the software was for or which hospital problems mattered most. That limit is what turned me toward product.
