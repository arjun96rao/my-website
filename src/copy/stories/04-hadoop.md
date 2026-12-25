---
slug: hadoop
order: 4
tier: earlier
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: One misplaced filter was slowing down everyone's cluster
summary: I traced an unowned slowdown on a shared Hadoop cluster to my own team's job, cutting its cluster use by 90% and prompting roughly eight other teams to fix the same flaw.
---

At Cerner, I worked on the Population Health analytics team—spanning frontend interfaces to distributed data pipelines—supporting hospital programs for sepsis, readmission, and palliative care. Multiple teams shared the same Hadoop cluster, and every couple of hours it slowed down for everyone.

A shared symptom with no ticket assigned is easy to treat as someone else's problem. I started digging into the cluster load anyway and traced the spikes back to a recurring job my own team owned.

## The job read every patient to update a few

The job's purpose was narrow: emit new clinical observations whenever a patient's data changed. Across three separate joins, however, it pulled every patient record in the entire population—including patients whose records had not changed at all.

The system already stored which patients had changed since the last run. The filter simply sat too late in the pipeline, after the expensive joins had already run. Moving that filter ahead of all three joins cut the job's cluster resource utilization by 90% and made it run 3x faster, immediately freeing capacity for neighboring teams.

Because many Population Health pipelines inherited the same internal templates, documenting the root cause multiplied the win: roughly eight other teams audited their own jobs and fixed the exact same flaw.

## The fix was small. Noticing was the work.

Writing the code change took very little time; asking why a shared cluster kept stalling—and being willing to find the culprit in our own code—was the real work. I still look for problems everybody feels and nobody owns.

It also made the ceiling of my engineering seat unmistakable. I could cut a pipeline's cluster load by 90% and triple its speed, yet I had no say in which hospital workflows we built or why they existed. Wanting a hand in those decisions is what led me into product management.
