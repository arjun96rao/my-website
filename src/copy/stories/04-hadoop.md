---
slug: hadoop
order: 4
tier: earlier
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: Take on the problem nobody owns
summary: I traced a recurring shared-cluster slowdown to my own team's job, cut its cluster utilization by 90%, and saw why I wanted to move into product.
---

At Cerner I was a software engineer on Population Health, working from frontend screens to data pipelines behind hospital programs for sepsis, readmission, and palliative care.

Our pipelines ran on a Hadoop cluster shared with other teams, and every couple of hours it slowed down for everyone. Nobody had been assigned to investigate, so I started looking.

## The cause was ours

I traced the slowdown to a recurring job owned by my own team. On every run it pulled the full patient population across three joins, even though the system already stored which patients had changed since the last run.

Moving that filter ahead of the joins cut the job's cluster utilization by 90% and made it run 3x faster. Because other pipelines shared the same templates, roughly eight other teams found and fixed the same flaw.

## Why I moved on

Solving that bottleneck showed me the ceiling of my engineering seat. I could make a job far faster, yet I had little say in what we built or why—the questions that pulled me toward product.
