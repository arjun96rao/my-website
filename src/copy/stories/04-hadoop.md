---
order: 4
title: The slow cluster nobody asked me to fix
where: Cerner, Bangalore
role: Software Engineer, Population Health
when: 2018 to 2021
dek: A shared Hadoop cluster kept slowing down for every team on it. I traced the cause to one of my own team's jobs and cut its use of the cluster by 90 percent with one simple filter.
---

I was a software engineer on population health, the analytics behind hospital programs for sepsis, readmission and palliative care. My work ran from the front end to the data pipelines.

Our Hadoop cluster was shared by several teams, and every couple of hours it slowed down for all of them. Nobody had been asked to find out why. I went looking and traced it to a recurring job my own team ran.

The job's purpose was to produce new observations when a patient's data changed. But in three separate joins it pulled in every patient record in the population, including people with no changes at all. We already stored which patients had changed since the last run. I put that filter ahead of the three joins.

The job's use of the cluster fell by 90 percent and it finished three times faster, which gave capacity back to the other teams. The fix was easy. Noticing was the work. Many pipelines had been built from the same templates, and after mine about eight other teams found the same flaw in theirs.

It was also the limit of what I could change as an engineer, and that is what sent me toward product.
