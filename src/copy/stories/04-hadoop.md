---
slug: hadoop
order: 4
where: Cerner
role: Software Engineer, Population Health
when: 2018-2021
title: Fixing a shared Hadoop bottleneck at Cerner
summary: As a software engineer at Cerner, I tracked down a recurring slowdown on a shared Hadoop cluster nobody owned. Moving one filter cut our job's cluster load by 90% and pointed me toward product.
deepDives:
  - title: "More about why filtering before joining cut 90% of cluster load"
    body: "Distributed joins on Hadoop shuffle large volumes of data across cluster nodes, so compute and network cost scale directly with input size. Our job already had a stored list of patients whose records had changed since the previous run, yet it joined the entire patient population across three stages before filtering. Moving that filter ahead of the joins produced identical clinical observations while shrinking input volume dramatically, cutting that job's cluster utilization by 90% and speeding it up 3x across our team and roughly eight others using the same templates."
---

At Cerner, I worked as a software engineer on Population Health analytics, spanning frontend screens to distributed data pipelines behind hospital programs for sepsis, readmission, and palliative care.

## Tracing an unowned slowdown

Multiple teams shared a Hadoop cluster that slowed to a crawl every couple of hours. Because the drag hit shared infrastructure rather than a single team's ticket, nobody had been assigned to investigate. I started digging into the cluster load and traced the spikes straight back to a recurring job on my own team.

## Moving one filter ahead of three joins

The job's purpose was narrow: generate new observations whenever a patient's data changed. Yet across three separate joins, it pulled every patient record in the entire population, including patients whose data had not changed. The system already stored which patients had changed since the last run, so moving that filter ahead of the joins cut our job's cluster utilization by 90% and made it run 3x faster.

Because other pipelines had been built from shared internal templates, documenting the fix prompted roughly eight other teams to audit their own jobs and resolve the same flaw.

## Seeing the ceiling of pure engineering

The code change was simple; noticing was the work. It also showed me the limit of staying purely inside engineering. I could make a pipeline 3x faster, yet I had little say in which hospital workflows we chose to build or why, which is what pulled me toward product management.
