/**
 * Whiteboard blueprint of the Home hero sculpture: one stud is one month.
 *
 * Every era is a thin build plate whose stud count equals the era's months, topped by
 * one or two full layers of standard bricks. Coordinates are stud cells: `x` runs
 * left → right, `z` runs back → front (the front face looks at the default camera).
 * Only a few bricks carry a label; the rest are plain structural bricks. No dates
 * anywhere: those live on the timeline scrubber.
 *
 * Six eras stand on five levels. Cerner and the COVID transition share level 2 side by
 * side (Cerner in front, COVID behind it, a thin reveal between them), each on its own
 * plate; the UC San Diego plate above bridges both, so the tower has no narrow waist.
 *
 * `model.ts` proves this layout cell by cell (full coverage, no overlap, standard
 * sizes, support under every piece, a free axis for every brick that slides out).
 */
export type FaceKey = "+x" | "-x" | "+z" | "-z";

export interface BrickSpec {
  /** Min-corner stud cell inside the era footprint. */
  readonly x: number;
  readonly z: number;
  /** Studs along X and along Z. */
  readonly w: number;
  readonly d: number;
  /** Short title printed on the brick. Leave out for a structural brick. */
  readonly title?: string;
  /**
   * Stable id of a labelled brick inside its era (the piece id is `<era>/<id>`). Links
   * such as `BRICK_BEAT` key on it, so a title can be reworded without breaking them.
   * Falls back to a slug of the title.
   */
  readonly id?: string;
  /** Exposed side faces that carry the label (the first one leads the slide-out). */
  readonly faces?: readonly FaceKey[];
}

export interface EraBlueprint {
  /** Matches `TIMELINE_ERAS[].id`. */
  readonly id: string;
  readonly months: number;
  /** Vertical tier, bottom → top. Eras with the same level stand side by side on it. */
  readonly level: number;
  /** Min-corner stud cell of the build plate on the base grid, then its size. */
  readonly origin: readonly [number, number];
  readonly size: readonly [number, number];
  /** Exposed, wide side faces of the build plate that carry the era's name. */
  readonly plateFaces: readonly FaceKey[];
  /** Brick layers, bottom → top. Each one fills the whole build plate. */
  readonly layers: readonly (readonly BrickSpec[])[];
}

/** Base grid in studs: the Origins plate, 12 wide and 10 deep (120 months). */
export const GRID_X = 12;
export const GRID_Z = 10;

/** Footprints (studs along X × studs along Z) allowed anywhere in the sculpture. */
export const STANDARD_SIZES: readonly (readonly [number, number])[] = [
  [1, 2], [1, 3], [1, 4], [2, 2], [2, 3], [2, 4], [2, 6], [4, 4],
];

export const ERA_BLUEPRINTS: readonly EraBlueprint[] = [
  {
    id: "origins",
    months: 120,
    level: 0,
    origin: [0, 0],
    size: [12, 10],
    plateFaces: ["+z", "+x", "-z", "-x"],
    layers: [
      [
        // Back row
        { x: 0, z: 0, w: 6, d: 2, title: "Pokémon & Duel Masters", id: "pokemon-duel-masters", faces: ["-z"] },
        { x: 6, z: 0, w: 4, d: 2, title: "Court Sports", id: "court-sports", faces: ["-z"] },
        { x: 10, z: 0, w: 2, d: 2 },
        // Left and right columns
        { x: 0, z: 2, w: 2, d: 4, title: "Fusion Cooking", id: "fusion-cooking", faces: ["-x"] },
        { x: 0, z: 6, w: 2, d: 2 },
        { x: 10, z: 2, w: 2, d: 2 },
        { x: 10, z: 4, w: 2, d: 4, title: "Pokémon ROMs", id: "pokemon-roms", faces: ["+x"] },
        // Front row
        { x: 0, z: 8, w: 4, d: 2, title: "Bionicle & Technic", id: "bionicle-technic", faces: ["+z"] },
        { x: 4, z: 8, w: 2, d: 2 },
        { x: 6, z: 8, w: 4, d: 2, title: "Beyblades", id: "beyblades", faces: ["+z"] },
        { x: 10, z: 8, w: 2, d: 2 },
        // Core, under the next era's plate
        { x: 2, z: 2, w: 4, d: 4 },
        { x: 6, z: 2, w: 4, d: 2 },
        { x: 6, z: 4, w: 4, d: 2 },
        { x: 2, z: 6, w: 3, d: 2 },
        { x: 5, z: 6, w: 3, d: 2 },
        { x: 8, z: 6, w: 2, d: 2 },
      ],
    ],
  },
  {
    id: "mit-manipal",
    months: 48,
    level: 1,
    origin: [2, 2],
    size: [8, 6],
    plateFaces: ["+z", "+x", "-z", "-x"],
    layers: [
      [
        // Labels on the front and the back only: Cerner's plate overhangs both sides,
        // and its name would sit across a title there.
        { x: 0, z: 4, w: 6, d: 2, title: "Applied CS & HCI", id: "applied-cs", faces: ["+z"] },
        { x: 6, z: 4, w: 2, d: 2, title: "Sponsorships", id: "sponsorships", faces: ["+z"] },
        { x: 0, z: 0, w: 4, d: 2, title: "VR Glove Capstone", id: "vr-glove", faces: ["-z"] },
        { x: 4, z: 0, w: 4, d: 2, title: "Poker & EV", id: "poker-ev", faces: ["-z"] },
        { x: 0, z: 2, w: 2, d: 2 },
        { x: 2, z: 2, w: 4, d: 2 },
        { x: 6, z: 2, w: 2, d: 2 },
      ],
    ],
  },
  {
    // Front half of level 2: one stud proud of MIT Manipal on the left and on the right.
    id: "cerner",
    months: 40,
    level: 2,
    origin: [1, 4],
    size: [10, 4],
    plateFaces: ["+z", "+x", "-x"],
    layers: [
      [
        // The Hadoop rewrite is the era's biggest brick. Nothing is labelled on the
        // back (-z) side: that is the seam against the COVID transition.
        { x: 0, z: 0, w: 2, d: 4, title: "Live Prod Ops", id: "prod-ops", faces: ["-x"] },
        { x: 2, z: 2, w: 6, d: 2, title: "Hadoop MapReduce", id: "hadoop-mapreduce", faces: ["+z"] },
        { x: 8, z: 2, w: 2, d: 2, title: "Population Health", id: "population-health", faces: ["+z", "+x"] },
        { x: 8, z: 0, w: 2, d: 2, title: "DevCon Speaker", id: "devcon", faces: ["+x"] },
        { x: 2, z: 0, w: 4, d: 2 },
        { x: 6, z: 0, w: 2, d: 2 },
      ],
    ],
  },
  {
    // Back half of level 2. Its labels face backwards, so they sweep into view as the
    // tower turns (its side faces stand behind Cerner's, where a title would only
    // show through as clutter).
    id: "covid-transition",
    months: 12,
    level: 2,
    origin: [3, 2],
    size: [6, 2],
    plateFaces: ["-z"],
    layers: [
      [
        { x: 0, z: 0, w: 4, d: 2, title: "Design Thinking", id: "design-thinking", faces: ["-z"] },
        { x: 4, z: 0, w: 2, d: 2, title: "Dog Training", id: "dog-training", faces: ["-z"] },
      ],
    ],
  },
  {
    // Bridges both halves of level 2: three rows on Cerner, one on the COVID transition.
    id: "uc-san-diego",
    months: 24,
    level: 3,
    origin: [3, 3],
    size: [6, 4],
    plateFaces: ["+z", "+x", "-z", "-x"],
    layers: [
      [
        { x: 0, z: 2, w: 2, d: 2, title: "Publicis GenAI", id: "publicis-genai", faces: ["+z"] },
        { x: 2, z: 2, w: 4, d: 2, title: "Sitewise Pivots", id: "sitewise", faces: ["+z"] },
        { x: 0, z: 0, w: 2, d: 2, title: "i4NS Wildfire", id: "i4ns-wildfire", faces: ["-z"] },
        { x: 2, z: 0, w: 4, d: 2, title: "Design Lab & DFM", id: "design-lab", faces: ["-z"] },
      ],
      [
        // Both end bricks run front to back, bridging the long seam of the layer below.
        // Fluid UI is labelled on its front end: the next era's plate overhangs the sides.
        { x: 0, z: 0, w: 1, d: 4 },
        { x: 1, z: 2, w: 3, d: 2, title: "Rady MBA", id: "rady-mba", faces: ["+z"] },
        { x: 4, z: 0, w: 2, d: 4, title: "Fluid UI", id: "fluid-ui", faces: ["+z"] },
        { x: 1, z: 0, w: 3, d: 2, title: "Club Leadership", id: "club-leadership", faces: ["-z"] },
      ],
    ],
  },
  {
    id: "ambytech",
    months: 32,
    level: 4,
    origin: [2, 3],
    size: [8, 4],
    plateFaces: ["+z", "+x", "-z", "-x"],
    layers: [
      [
        { x: 0, z: 2, w: 4, d: 2, title: "Context Layer", id: "context-layer", faces: ["+z"] },
        { x: 4, z: 2, w: 4, d: 2, title: "Field Support Kit", id: "field-kit", faces: ["+z"] },
        { x: 0, z: 0, w: 2, d: 2 },
        { x: 2, z: 0, w: 4, d: 2, title: "Tenant Platform", id: "tenant-platform", faces: ["-z"] },
        { x: 6, z: 0, w: 2, d: 2, title: "AI Native", id: "ai-native", faces: ["+x"] },
      ],
      [
        // A 1×4 at each end bridges the long seam of the layer below; no joint of this
        // layer sits over a joint of that one.
        { x: 0, z: 0, w: 1, d: 4 },
        { x: 1, z: 2, w: 4, d: 2, title: "Sole AI PM", id: "sole-ai-pm", faces: ["+z"] },
        { x: 5, z: 2, w: 2, d: 2, title: "Software Factory", id: "software-factory", faces: ["+z"] },
        { x: 7, z: 0, w: 1, d: 4 },
        { x: 1, z: 0, w: 3, d: 2 },
        { x: 4, z: 0, w: 3, d: 2 },
      ],
    ],
  },
];
