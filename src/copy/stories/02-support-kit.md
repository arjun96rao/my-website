---
slug: support-kit
order: 2
tier: flagship
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: We dropped the AR glasses and got technicians into a call in one tap
summary: Industrial AR glasses won the conference-room demo and failed live repairs, so I redesigned our remote support kit—hardware and software together—around what technicians already know.
bullets:
  - "Hardware unbundling: split one headset into a clip-on POV camera, bone-conduction audio, and an iPad"
  - "Software reset: retired our custom AR app and QR-code flow for one-tap Microsoft Teams join"
  - "Field proof: ten live repairs across four factories—including a projected two-week outage resolved in six hours—with kit cost down from just over $3,000 to about $1,200"
---

Our remote support kit has supported ten live repairs across four factories—including one incident where a machine expected to stay down for two weeks was running again in six hours. The kit itself is deliberately ordinary: safety glasses with a clip-on camera, a bone-conduction headset, and an iPad.

We didn't start there. When a critical machine stops, a technician needs both hands free while a remote expert sees the work. In 2024, devices like HoloLens, Xreal, and smart glasses made head-worn hardware look inevitable. I owned our remote support product end to end, hardware and software. We started with industrial AR glasses and a custom app, and people loved the demo. Watching technicians during live break-fix calls changed the hardware and the join flow together.

## One headset couldn't survive an hour-long repair

Real break-fix calls routinely run past an hour. Our AR glasses streamed video for roughly 20 minutes on internal battery, and external battery packs grew hot against the forehead and temples. A display hovering over one eye obstructed sightlines beside moving machinery, and loud factory floors defeated standard audio.

No app tweak could fix those constraints. We were asking one device strapped to a technician's face to handle vision, screen, battery, and audio at once.

I split those jobs into modular parts built for plant conditions. A small wired POV camera sits in a 3D-printed clip snapped onto the brow bar of standard safety glasses, keeping sightlines clear. A separate bone-conduction headset with a boom mic works cleanly over foam earplugs. An iPad runs the call. We traded the futuristic headset for a kit that lasted the shift.

## The best join flow was the one nobody had to learn

The glasses had warped our software from day one. Typing was nearly impossible and navigation depended on tapping a tiny touchpad on the frame, so our early join flow relied on scanning a QR code and stepping through several menus. Every step was a workaround for awkward hardware.

Under real incident pressure, every extra tap was a failure point. As we watched technicians on live calls, I kept cutting clicks, taps, and instructions until the software design came down to one question: how do you get into a video call in one tap when a line is down?

Answering it meant retiring our own custom calling app. Moving the call onto an iPad running native Microsoft Teams gave technicians a tool they already knew—most already carried iPhones for work—cleared plant IT security reviews more easily, and collapsed joining a call to a single tap. Nobody should have to learn a video-call interface during a critical breakdown.

## An iPad doesn't fit in a pocket

Solving the call created a physical carry problem, because technicians bend, kneel, and crawl around equipment with both hands busy. We tested pilot kneeboards, heavy belt rigs, and a pocket satchel that twisted sideways whenever someone crawled on the floor.

What held up was a belt clip modeled on a tool holder, paired with an iPad case rebuilt around a magnetic ring on the back. Technicians carry it at the hip, pop it off in one motion, and stand it beside the machine with zero training.

Dropping the all-in-one headset also cut kit cost from a little over $3,000 to about $1,200—most of it the iPad. Across both hardware and software, every real improvement came from stripping out friction instead of asking technicians to learn something new.
