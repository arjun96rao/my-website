---
slug: hadoop
order: 4
tier: earlier
tag: Distributed Data Systems
where: Cerner
role: Software Engineer, Population Health
when: 2018–2021
title: "The Shared Hadoop Slowdown Nobody Owned"
dek: "One filter, moved ahead of three joins, cut a job's cluster load by 90% and tripled its speed."
summary: "Traced an unowned recurring slowdown on Cerner's shared Hadoop cluster to my own team's pipeline—freeing capacity and prompting roughly eight other teams to fix the same flaw."
snapshot:
  problem: "Shared hospital-analytics Hadoop cluster slowed every couple of hours across multiple teams with no assigned owner."
  coreCall: "Trace the recurring load to my own team's job and move an existing changed-patient filter ahead of three full-population joins."
  outcome: "Job used 90% less cluster capacity and ran 3x faster; ~8 other teams fixed the same template flaw."
deepDives:
  - title: "Why changing join order cut 90% of the job's cluster load"
    intro: >-
      Distributed joins on Hadoop are expensive because matching records requires shuffling large volumes of data across cluster nodes—so compute and network load scale directly with input size.
    bullets:
      - lead: "Before"
        text: "each of the three joins ingested the entire patient population, shuffling unchanged patient records across the cluster even though they could never emit a new observation."
      - lead: "After"
        text: "the pipeline filtered first against the existing list of patients whose data had changed since the last run, then executed the same three joins on that much smaller subset."
    outro: >-
      No new change-tracking infrastructure was needed—only reversing the order of operations. Because the job still produced accurate observations, the waste stayed invisible until someone traced why neighboring teams were waiting on the cluster.
---

## An Unowned Shared Symptom

I was a software engineer on Cerner's Population Health analytics team, working from frontend screens to distributed data pipelines supporting hospital programs for sepsis, readmission, and palliative care.

Multiple teams shared a Hadoop cluster that bogged down every couple of hours. Because the drag hit everyone across shared infrastructure rather than a single team's ticket, nobody had been assigned to investigate. I started digging into the cluster load and traced the recurring spikes back to a scheduled job on my own team.

## Moving One Filter

The job's purpose was narrow: generate new observations whenever a patient's data changed. Yet across three separate joins, it pulled every patient record in the entire population—including patients whose data hadn't changed. The system already stored which patients had changed since the last run; the filter was just running too late.

Moving that filter ahead of all three joins cut the job's cluster utilization by 90% and made it run 3x faster, immediately returning capacity to neighboring teams. Because many teams built pipelines from shared internal templates, sharing the root cause prompted roughly eight other teams to find and fix the exact same flaw.

The code change was small. Noticing was the work. It also drew a clear line around my engineering seat: I could make a pipeline 3x faster and still have no say in which hospital workflows we chose to build.
