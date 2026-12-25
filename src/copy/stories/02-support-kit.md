---
slug: support-kit
order: 2
tier: flagship
tag: Hardware + Software Product
where: AmbyTech
role: AI Product Manager
when: 2024–Present
title: "A Hands-Free Remote Support Kit for Factory Repairs"
dek: "Repairs ran past an hour while AR glasses lasted 20 minutes, so I rebuilt the kit around modular parts and a one-tap call."
summary: "Redesigned AmbyTech's remote support kit across hardware and software—cutting kit cost from over $3,000 to ~$1,200 across ten live factory repairs."
snapshot:
  problem: "Hour-long break-fix calls broke AR glasses (~20 min battery, overheating, obstructed sightlines, multi-step QR join)."
  coreCall: "Unbundle camera, earplug-safe audio, and compute; retire our custom calling app for one-tap Microsoft Teams on iPad."
  outcome: "Cost cut from >$3,000 to ~$1,200; ten live repairs across four factories, including a projected two-week outage resolved in six hours."
deepDives:
  - title: "From QR codes on AR glasses to one-tap Teams"
    intro: >-
      Our earliest software wasn't badly engineered; it was a rational response to bad input hardware. Industrial AR glasses had no keyboard and relied on tapping a tiny touchpad on the frame. Typing a meeting code was unworkable, so we used the glasses' camera to scan a QR code, followed by multi-step navigation menus to enter the call.
    outro: >-
      In a quiet demo, that sequence looked fine. Beside a stopped production line, every extra tap was a friction point where technicians stalled. Watching live calls shifted our design question from "how do we polish this flow?" to "why are we making technicians learn a flow at all?" Retiring the custom app in favor of native Teams on an iPad took software learning out of the critical path entirely.
  - title: "Three failed carry mounts before the tool-holder clip"
    intro: >-
      Once an iPad became the call hub, we had to figure out how a moving technician carries a tablet without losing either hand. Three early prototypes failed real floor ergonomics:
    bullets:
      - lead: "Pilot kneeboards"
        text: "got in the way the moment a technician knelt or crouched."
      - lead: "Heavy belt rigs"
        text: "added unnecessary bulk around tight machinery."
      - lead: "Pocket satchel"
        text: "felt fine standing upright, then twisted sideways whenever someone crawled on the floor."
    outro: >-
      The solution borrowed from gear technicians already trust: a belt clip modeled on a standard tool holder, paired with an iPad case whose back we rebuilt around a magnetic ring. It rides securely on the hip while walking, then pops off cleanly and stands upright beside the machine with zero training.
---

## Why AR Glasses Failed Live Repairs

In 2024, industrial AR glasses running a custom app felt like the obvious default for remote factory support—devices like HoloLens, Xreal, and smart glasses made head-worn hardware look inevitable, and our first kit demoed cleanly.

Real factory break-fix calls exposed four hardware failures immediately:

- Calls routinely ran past an hour, while the glasses streamed video for roughly 20 minutes on internal battery.
- External battery packs ran uncomfortably hot against the forehead and temples.
- A display over one eye obstructed sightlines beside running machinery.
- Loud factory floors defeated standard headset audio.

No app update could solve physics. Asking one headset on a technician's face to handle camera, display, battery, and audio broke every requirement of a real shift.

## Splitting the Hardware Apart

I owned the support kit end to end, across hardware and software, and broke the all-in-one headset into three single-purpose pieces:

**Camera.** A small wired POV camera sits inside a 3D-printed clip snapped onto the brow bar of standard safety glasses—keeping sightlines unobstructed.

**Audio.** A separate bone-conduction headset with a boom mic works cleanly over foam earplugs on loud floors.

**Screen and call hub.** An iPad runs the call. Technicians already carry iPhones for work, Apple hardware clears plant IT security reviews smoothly, and it runs Microsoft Teams natively.

The tradeoff was more parts and a wire. In return, technicians got clear vision, hearing protection, and a battery that lasted the repair.

## Retiring Our App to Reach One Tap

Fixing the hardware only solved half the incident. Because our first software had been designed around glasses with no keyboard and a cramped frame touchpad, joining a call required scanning a QR code and stepping through several menus.

Watching technicians struggle with that under incident pressure pushed me to cut clicks, taps, and custom screens iteration by iteration until the brief collapsed to one question: how do you join a video call in one tap when a line is down? Answering it meant retiring our own custom calling app and standardizing on Microsoft Teams on the iPad—giving technicians an interface nobody had to learn during an outage.

## Making the iPad Wearable

An iPad doesn't fit in a pocket, and technicians need both hands to climb, kneel, and crawl. After three carrying prototypes failed on the floor, we modeled the mount on a belt tool holder—one pull off the hip, then propped beside the machine.

## What Shipped

Unit kit cost dropped from a little over $3,000 to about $1,200, most of it the iPad. The kit has supported ten live repairs across four factories—including one incident where a machine expected to be down for two weeks was running again in six hours.
