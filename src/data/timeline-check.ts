/**
 * Build-time proof that the timeline's data holds together. The timeline page runs
 * it in its frontmatter and fails the build on any problem, so a renamed brick, a
 * mistyped beat id or a dead "connects to" link can never reach the live site.
 *
 * Checked: the sculpture's own layout report, the brick → moment join, the brick →
 * beat join (both ends exist, same era, every labelled brick joined), and the beats
 * (unique ids, known eras, at least one signal, live links).
 *
 * Build only: nothing in the browser imports this module.
 */
import { BRICK_BEAT, joinMoments, TOPOLOGY_ERRORS } from "../lib/home/topology";
import { buildModel } from "../lib/lego3d/model";
import { EXHIBITS } from "../exhibits/registry";
import { TIMELINE_ERAS } from "./timeline";
import { TIMELINE_ANCHORS, TIMELINE_BEATS, TIMELINE_PAGE_ERAS, WHY_ENGINE } from "./timeline-beats";

export function timelineProblems(): string[] {
  const problems: string[] = [];
  const model = buildModel();
  problems.push(...model.report.errors, ...TOPOLOGY_ERRORS, ...joinMoments(model.pieces).errors);

  const eraIds = new Set(TIMELINE_ERAS.map((era) => era.id));
  const pageEraIds = TIMELINE_PAGE_ERAS.map((era) => era.id);
  for (const id of pageEraIds) if (!eraIds.has(id)) problems.push(`PAGE_ERA_UNKNOWN ${id}`);
  for (const id of eraIds) if (!pageEraIds.includes(id)) problems.push(`ERA_NOT_ON_PAGE ${id}`);

  const anchors = new Set<string>();
  for (const id of TIMELINE_ANCHORS) {
    if (anchors.has(id)) problems.push(`DUPLICATE_ANCHOR ${id}`);
    anchors.add(id);
  }

  const beats = new Map(TIMELINE_BEATS.map((beat) => [beat.id, beat]));
  for (const beat of TIMELINE_BEATS) {
    if (!eraIds.has(beat.era)) problems.push(`BEAT_ERA_UNKNOWN ${beat.id}`);
    if (!beat.id.startsWith(`${beat.era}-`)) problems.push(`BEAT_ID_PREFIX ${beat.id}`);
    if (beat.skills.length + beat.traits.length + (beat.lesson ? 1 : 0) === 0) problems.push(`BEAT_NO_SIGNAL ${beat.id}`);
    if (beat.story.length === 0) problems.push(`BEAT_NO_STORY ${beat.id}`);
    for (const target of beat.connects ?? []) {
      if (!anchors.has(target)) problems.push(`CONNECTS_DEAD ${beat.id} → ${target}`);
      if (target === beat.id) problems.push(`CONNECTS_SELF ${beat.id}`);
    }
  }
  for (const thread of WHY_ENGINE.threads) {
    for (const step of thread.steps) {
      if (step.beat !== null && !beats.has(step.beat)) problems.push(`THREAD_DEAD ${thread.name} → ${step.beat}`);
    }
  }

  const bricks = new Map(model.pieces.filter((piece) => piece.kind === "brick").map((piece) => [piece.id, piece]));
  for (const [brickId, beatId] of Object.entries(BRICK_BEAT)) {
    const brick = bricks.get(brickId);
    const beat = beats.get(beatId);
    if (!brick) problems.push(`BRICK_BEAT_NO_BRICK ${brickId}`);
    if (!beat) problems.push(`BRICK_BEAT_NO_BEAT ${brickId} → ${beatId}`);
    if (brick && beat && model.eras[brick.era].id !== beat.era) problems.push(`BRICK_BEAT_OTHER_ERA ${brickId} → ${beatId}`);
  }
  for (const [id, brick] of bricks) {
    if (brick.title && !(id in BRICK_BEAT)) problems.push(`BRICK_WITHOUT_BEAT ${id}`);
  }

  for (const beatId of Object.keys(EXHIBITS)) {
    if (!beats.has(beatId)) problems.push(`EXHIBIT_NO_BEAT ${beatId}`);
  }

  // The voice rules of the copy: commas at most, and never the site's own word "era".
  const copy: [string, string][] = [
    ...TIMELINE_PAGE_ERAS.map((era): [string, string] => [era.id, era.blurb]),
    ...TIMELINE_BEATS.flatMap((beat) =>
      [beat.title, beat.hook, beat.lesson ?? "", ...beat.story].map((text): [string, string] => [beat.id, text]),
    ),
    ...[WHY_ENGINE.title, WHY_ENGINE.hook, ...WHY_ENGINE.story, ...WHY_ENGINE.domains].map((text): [string, string] => [WHY_ENGINE.id, text]),
    ...WHY_ENGINE.threads.flatMap((thread) =>
      [thread.name, ...thread.steps.map((step) => step.label)].map((text): [string, string] => [WHY_ENGINE.id, text]),
    ),
  ];
  for (const [where, text] of copy) {
    if (/[:;—–]| - /.test(text)) problems.push(`COPY_PUNCTUATION ${where}: ${text}`);
    if (/\beras?\b/i.test(text)) problems.push(`COPY_SAYS_ERA ${where}: ${text}`);
  }

  return problems;
}
