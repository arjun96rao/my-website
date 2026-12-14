/**
 * Whiteboard blueprint of the Home hero sculpture: one stud is one month.
 *
 * Every era is a thin build plate whose stud count equals the era's months, topped by
 * one or two full layers of standard bricks. Coordinates are stud cells: `x` runs
 * left → right, `z` runs back → front (the front face looks at the default camera).
 * Only a few bricks carry a label; the rest are plain structural bricks. No dates
 * anywhere: those live on the timeline scrubber.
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
  /** One line for the inspect pill. */
  readonly hook?: string;
  /** Exposed side faces that carry the label (the first one leads the slide-out). */
  readonly faces?: readonly FaceKey[];
}

export interface EraBlueprint {
  /** Matches `TIMELINE_ERAS[].id`. */
  readonly id: string;
  readonly months: number;
  /** Min-corner stud cell of the build plate on the base grid, then its size. */
  readonly origin: readonly [number, number];
  readonly size: readonly [number, number];
  /** One cohesive colour for every brick of the era. */
  readonly color: string;
  /** Design token that overrides `color` when the page defines it. */
  readonly token?: string;
  readonly hook: string;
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
    origin: [0, 0],
    size: [12, 10],
    color: "#4A6A9B",
    hook: "Ten years of building, modding and tuning whatever was within reach.",
    layers: [
      [
        // Back row
        { x: 0, z: 0, w: 6, d: 2 },
        {
          x: 6, z: 0, w: 4, d: 2, title: "Court Sports", faces: ["-z"],
          hook: "Basketball and volleyball: reading teammates a split second ahead.",
        },
        { x: 10, z: 0, w: 2, d: 2 },
        // Left and right columns
        {
          x: 0, z: 2, w: 2, d: 4, title: "Fusion Cooking", faces: ["-x"],
          hook: "South Indian spices, global technique and a love for Damascus knives.",
        },
        { x: 0, z: 6, w: 2, d: 2 },
        { x: 10, z: 2, w: 2, d: 2 },
        {
          x: 10, z: 4, w: 2, d: 4, title: "Pokémon ROMs", faces: ["+x"],
          hook: "Custom maps, trainers and difficulty curves: a first taste of product design.",
        },
        // Front row
        {
          x: 0, z: 8, w: 4, d: 2, title: "LEGO & Technic", faces: ["+z"],
          hook: "A hand-me-down bucket of parts, and inventing machines from whatever snapped together.",
        },
        { x: 4, z: 8, w: 2, d: 2 },
        {
          x: 6, z: 8, w: 4, d: 2, title: "Beyblades", faces: ["+z"],
          hook: "Swapping rings, weight disks and tips to tune stadium physics.",
        },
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
    origin: [2, 2],
    size: [8, 6],
    color: "#3F5FD0",
    hook: "A back-bencher who lit up whenever logic, protocols or a live lab showed up.",
    layers: [
      [
        {
          x: 0, z: 4, w: 6, d: 2, title: "CS & Networks", faces: ["+z"],
          hook: "B.Tech in Computer Science: networks, data structures and switching circuits clicked.",
        },
        { x: 6, z: 4, w: 2, d: 2 },
        {
          x: 6, z: 0, w: 2, d: 4, title: "Poker & EV", faces: ["+x"],
          hook: "Judging a decision by its expected value, not by the river card.",
        },
        {
          x: 0, z: 0, w: 2, d: 4, title: "Cryptography & Labs", faces: ["-x"],
          hook: "Aced every lab and anything built on logic; tuned out the rote exams.",
        },
        { x: 2, z: 0, w: 4, d: 2 },
        { x: 2, z: 2, w: 2, d: 2 },
        { x: 4, z: 2, w: 2, d: 2 },
      ],
    ],
  },
  {
    id: "cerner",
    months: 40,
    origin: [2, 2],
    size: [8, 5],
    color: "#2FA3C4",
    hook: "Three years shipping hospital analytics on distributed Hadoop clusters.",
    layers: [
      [
        // The Hadoop rewrite is the era's biggest brick; the internship its smallest.
        {
          x: 0, z: 3, w: 6, d: 2, title: "Hadoop MapReduce", faces: ["+z"],
          hook: "Rewrote a bottlenecked job: 90% less cluster load and 3× faster.",
        },
        {
          x: 6, z: 3, w: 2, d: 2, title: "Population Health", faces: ["+z"],
          hook: "Software engineer on the population health platform at Cerner (Oracle Health).",
        },
        {
          x: 6, z: 1, w: 2, d: 2, title: "Cerner Internship", faces: ["+x"],
          hook: "The internship that turned into three years of engineering.",
        },
        { x: 6, z: 0, w: 2, d: 1 },
        {
          x: 0, z: 0, w: 2, d: 3, title: "Hospital Analytics", faces: ["-x"],
          hook: "Full-stack analytics for sepsis risk, readmission, VTE and palliative care.",
        },
        { x: 2, z: 0, w: 4, d: 1 },
        { x: 2, z: 1, w: 2, d: 2 },
        { x: 4, z: 1, w: 2, d: 2 },
      ],
    ],
  },
  {
    id: "covid-transition",
    months: 12,
    origin: [3, 4],
    size: [6, 2],
    color: "#8590D2",
    hook: "A deliberate reset: design thinking, dog training and a turn toward product.",
    layers: [
      [
        {
          x: 0, z: 0, w: 4, d: 2, title: "Emeritus PGDID", faces: ["+z", "-z"],
          hook: "Design thinking with a six-country team, across three innovation projects.",
        },
        {
          x: 4, z: 0, w: 2, d: 2, title: "Dog Training", faces: ["+z", "-z"],
          hook: "Training my own dog turned into seven paying clients.",
        },
      ],
    ],
  },
  {
    id: "uc-san-diego",
    months: 24,
    origin: [3, 3],
    size: [6, 4],
    color: "#F26A1B",
    token: "--orange",
    hook: "Venture labs, three leadership roles and the first GenAI builds.",
    layers: [
      [
        {
          x: 0, z: 2, w: 2, d: 2, title: "Publicis GenAI", faces: ["+z"],
          hook: "A four-stage GenAI assistant that follows a vehicle from discovery to ownership.",
        },
        {
          x: 2, z: 2, w: 4, d: 2, title: "Sitewise 3D", faces: ["+z"],
          hook: "3D wireless sensing through NSF I-Corps, and StartR Silver runner-up.",
        },
        {
          x: 0, z: 0, w: 2, d: 2, title: "i4NS Wildfire", faces: ["-z"],
          hook: "A 10-week national security sprint on wildfire detection with the National Guard.",
        },
        { x: 2, z: 0, w: 4, d: 2 },
      ],
      [
        // Both end bricks run front to back, bridging the long seam of the layer below.
        // RSA Club is labelled on its front end: the next era's plate overhangs the sides.
        { x: 0, z: 0, w: 1, d: 4 },
        {
          x: 1, z: 2, w: 3, d: 2, title: "Rady MBA", faces: ["+z"],
          hook: "Front and center this time, and graduated with the Dean's Award.",
        },
        {
          x: 4, z: 0, w: 2, d: 4, title: "RSA Club", faces: ["+z"],
          hook: "Led the Rady Student Association: student-body socials and cultural events.",
        },
        {
          x: 1, z: 0, w: 3, d: 2, title: "Tech & Bio Clubs", faces: ["-z"],
          hook: "Leadership roles in the Tech Club and the Life Sciences Club.",
        },
      ],
    ],
  },
  {
    id: "ambytech",
    months: 32,
    origin: [2, 3],
    size: [8, 4],
    color: "#F6C21A",
    token: "--yellow",
    hook: "Sole AI PM across hardware and agentic AI, zero to one.",
    layers: [
      [
        {
          x: 0, z: 2, w: 4, d: 2, title: "POV Optics Kit", faces: ["+z"],
          hook: "A custom OSHA/ANSI-compliant POV camera kit built onto safety glasses.",
        },
        {
          x: 4, z: 2, w: 4, d: 2, title: "6 Factory Pilots", faces: ["+z"],
          hook: "Six live factory pilots: four in the US and two in India.",
        },
        { x: 0, z: 0, w: 2, d: 2 },
        { x: 2, z: 0, w: 4, d: 2 },
        {
          x: 6, z: 0, w: 2, d: 2, title: "AI Native", faces: ["+x"],
          hook: "Hands-on with every major model release since the day ChatGPT launched.",
        },
      ],
      [
        // A 1×4 at each end bridges the long seam of the layer below; no joint of this
        // layer sits over a joint of that one.
        { x: 0, z: 0, w: 1, d: 4 },
        {
          x: 1, z: 2, w: 4, d: 2, title: "Agentic Workflows", faces: ["+z"],
          hook: "Agentic maintenance workflows that cut a two-week machine outage to six hours.",
        },
        {
          x: 5, z: 2, w: 2, d: 2, title: "Software Factory", faces: ["+z"],
          hook: "Now building an agentic software factory.",
        },
        { x: 7, z: 0, w: 1, d: 4 },
        { x: 1, z: 0, w: 3, d: 2 },
        { x: 4, z: 0, w: 3, d: 2 },
      ],
    ],
  },
];
