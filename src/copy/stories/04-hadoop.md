---
slug: hadoop
order: 4
tier: earlier
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: Own the unowned bottleneck
summary: Tracing a shared Hadoop slowdown to my own team's job and cutting its cluster load by 90%.
deepDives:
  - title: "Why filtering before joining cut 90% of cluster load"
    body: "Distributed joins shuffle data across cluster nodes, so cost scales with input size. Our job already had a list of patients whose data had changed since the last run, yet it joined the entire patient population across three stages before filtering. Moving that filter ahead of the joins produced identical clinical observations while shrinking input volume dramatically—cutting that job's cluster utilization by 90% and speeding it up 3x across our team and roughly eight others using the same templates."
---

At Cerner I worked as a software engineer on Population Health analytics, supporting hospital programs for sepsis, readmission, and palliative care.

Our shared Hadoop cluster slowed down every couple of hours across multiple teams, with nobody assigned to own it. I investigated and traced the spikes to a recurring job on my own team that joined the full patient population even when only a small set of patients had changed.

Filtering changed patients before the joins cut that job's cluster utilization by 90%, made it 3x faster, and led roughly eight other teams on the same templates to fix the same flaw. It also clarified the ceiling of staying purely in engineering—pulling me upstream toward product.
