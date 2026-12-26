---
slug: hadoop
order: 4
tier: earlier
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: Finding the Real Cause
summary: Tracing a recurring shared healthcare cluster slowdown to my own team—and moving toward product.
---

At Cerner, I worked as a software engineer in Population Health on pipelines supporting sepsis, readmission, and palliative care. We shared a Hadoop cluster with other teams, and every couple of hours it slowed to a crawl. Nobody had been assigned to investigate.

Curiosity got the better of me, so I started tracing the recurring spikes—and the trail pointed straight back to my own team. One of our recurring jobs was pulling the full patient population across three joins on every run, even though a changed-patient list already existed. We were recomputing the whole population just to update a small slice of it.

The fix was straightforward: filter for changed patients before the joins. That single change cut the job's cluster utilization by 90% and made it run 3x faster. Because the flaw lived in a shared template, roughly eight other teams checked their own pipelines and fixed the same issue.

I loved solving that puzzle and watching one quiet fix ripple across teams. Yet it also showed me the ceiling of staying purely inside engineering—pulling me upstream toward product, where you decide which problems deserve to be solved in the first place.
