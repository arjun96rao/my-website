/**
 * The parts bin. Lengths are centimetres, masses are grams, and every number
 * here is read by the physics, the 3D meshes and the picker icons alike, so a
 * part always behaves like it looks.
 */
export type Slot = 'ring' | 'disk' | 'tip';
export type Outline = (theta: number) => number;
/** Half of a side view: [radius, height] from the floor up. */
export type Profile = [number, number][];

interface Part {
  id: string;
  name: string;
  note: string;
}
export interface Ring extends Part {
  mass: number;
  inertia: number;
  /** Radius where it meets the other top. */
  reach: number;
  /** How far a tooth tilts the contact normal, in radians. Zero is a perfect circle. */
  bite: number;
  /** Air drag coefficient. */
  drag: number;
  outline: Outline;
}
export interface Disk extends Part {
  mass: number;
  inertia: number;
  outline: Outline;
  hole: Outline;
  /** Outer radius of the thick boss around the axle, if it has one. */
  boss?: number;
  /** A hoop on spokes, with this inner radius, instead of a plate. */
  hoop?: number;
}
export interface Tip extends Part {
  /** Radius of the contact patch. A wide patch is a drive wheel and a brake. */
  patch: number;
  /** Friction multiplier of the tip material. */
  grip: number;
  body: Profile;
  foot: Profile;
}

const TAU = Math.PI * 2;
const frac = (x: number) => x - Math.floor(x);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const polygon = (sides: number, radius: number): Outline => (theta) => {
  const step = TAU / sides;
  return (radius * Math.cos(step / 2)) / Math.cos(frac(theta / step) * step - step / 2);
};

/** A round hole with two slots, so a layer can drop over the locking lugs. */
const slotted = (radius: number, at: number): Outline => (theta) => {
  const half = TAU / 2;
  const off = Math.abs(((((theta - at) % half) + half * 1.5) % half) - half / 2);
  return off < 0.2 ? 1.28 : radius;
};
/** Turn between the ring dropping over the lugs and locking under them. */
export const LOCK = 0.6;
export const ringHole = slotted(1, LOCK);
const plateHole = slotted(0.86, 0);

export const rings: Ring[] = [
  {
    id: 'notched',
    name: 'Notched',
    note: 'Bites hard, and kicks back just as hard',
    mass: 7,
    inertia: 27,
    reach: 2.7,
    bite: 0.113,
    drag: 1.7,
    // Three hooked blades, each with a smaller step cut into its back.
    outline: (theta) => {
      const u = frac((theta * 3) / TAU);
      return u < 0.36 ? 2.02 + 0.32 * smooth(0, 0.36, u) : 2.2 + 0.62 * smooth(0.3, 0.92, u);
    },
  },
  {
    id: 'winged',
    name: 'Winged',
    note: 'Four soft lobes, a bit of everything',
    mass: 6.5,
    inertia: 23,
    reach: 2.52,
    bite: 0.056,
    drag: 1.25,
    outline: (theta) => 2.12 + 0.44 * smooth(0.12, 0.88, 0.5 + 0.5 * Math.cos(theta * 4)),
  },
  {
    id: 'round',
    name: 'Round',
    note: 'Slips blows, cuts through the air',
    mass: 6.5,
    inertia: 24,
    reach: 2.46,
    bite: 0.0084,
    drag: 0.85,
    outline: (theta) => 2.43 + 0.035 * Math.cos(theta * 12),
  },
];

export const disks: Disk[] = [
  {
    id: 'core',
    name: 'Light core',
    note: '10 g near the axle, spins up fastest',
    mass: 10,
    inertia: 11,
    outline: polygon(6, 1.8),
    hole: plateHole,
    boss: 1.42,
  },
  {
    id: 'solid',
    name: 'Heavy solid',
    note: '18 g spread evenly, hardest to shove',
    mass: 18,
    inertia: 40,
    outline: polygon(10, 2.2),
    hole: plateHole,
  },
  {
    id: 'rim',
    name: 'Rim weight',
    note: '14 g at the edge, slowest to give up spin',
    mass: 14,
    inertia: 57,
    outline: polygon(8, 2.5),
    hole: () => 1.28,
    hoop: 1.9,
  },
];

export const tips: Tip[] = [
  {
    id: 'flat',
    name: 'Flat',
    note: 'Grips and hunts, burns its own spin',
    patch: 0.182,
    grip: 1,
    body: [[0, 0.42], [0.74, 0.42], [0.86, 0.52], [1.02, 0.74], [1.72, 0.92], [1.84, 1], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
    foot: [[0, 0], [0.5, 0], [0.56, 0.06], [0.56, 0.44]],
  },
  {
    id: 'ball',
    name: 'Ball',
    note: 'Drifts a little, wastes a little',
    patch: 0.089,
    grip: 0.75,
    body: [[0, 0.34], [0.4, 0.34], [0.62, 0.62], [0.9, 0.8], [1.72, 0.96], [1.84, 1.02], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
    foot: Array.from({ length: 9 }, (_, i): [number, number] => {
      const a = (i / 8) * (TAU / 3.4);
      return [Math.sin(a) * 0.27, 0.27 - Math.cos(a) * 0.27];
    }),
  },
  {
    id: 'sharp',
    name: 'Sharp',
    note: 'Holds the center and barely rubs',
    patch: 0.04,
    grip: 0.6,
    body: [[0, 0.5], [0.34, 0.5], [0.42, 0.74], [0.66, 0.9], [1.72, 1], [1.84, 1.05], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
    foot: [[0, 0], [0.05, 0.015], [0.26, 0.52]],
  },
];

export interface Build {
  ring: Ring;
  disk: Disk;
  tip: Tip;
}
export const bins = { ring: rings, disk: disks, tip: tips };

const find = <T extends Part>(list: T[], id: string) => list.find((part) => part.id === id) ?? list[0];
export const build = (ring: string, disk: string, tip: string): Build => ({
  ring: find(rings, ring),
  disk: find(disks, disk),
  tip: find(tips, tip),
});

/** The opponent never changes. Only your build and the arena do. */
export const rival = build('notched', 'solid', 'ball');

const loop = (points: number[][]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

function outlinePath(outline: Outline, steps = 144) {
  return loop(Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * TAU;
    return [Math.cos(a) * outline(a) * 5, Math.sin(a) * outline(a) * 5];
  }));
}

/** SVG path of a part: rings and disks from above, tips from the side. Fill it even-odd. */
export function iconPath(part: Ring | Disk | Tip): string {
  if ('body' in part) {
    const floor = part.body[0][1];
    const foot = part.foot.filter(([, y]) => y < floor);
    // One silhouette, drawn a little taller than life so the points read.
    const half: Profile = [...foot, [part.foot[part.foot.length - 1][0], floor], ...part.body.slice(1, -1)];
    const place = (side: number) => ([r, y]: [number, number]) => [side * r * 7.6, (0.62 - y) * 12];
    return loop([...half.map(place(1)), ...half.map(place(-1)).reverse()]);
  }
  if (!('hole' in part)) return outlinePath(part.outline) + outlinePath(ringHole);
  let d = outlinePath(part.outline) + outlinePath(part.hole);
  if (part.hoop) {
    const [a, b] = [1.45 * 5, part.hoop * 5 + 0.1];
    d += outlinePath(() => part.hoop!) + outlinePath(() => 1.5);
    for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]])
      d += loop([[x * a - y, y * a - x], [x * b - y, y * b - x], [x * b + y, y * b + x], [x * a + y, y * a + x]]);
  }
  return d;
}
