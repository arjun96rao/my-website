/**
 * The parts bin. Lengths are centimetres, masses are grams, and every number
 * here is read by the physics, the 3D meshes and the picker icons alike, so a
 * part always behaves like it looks.
 */
export type Slot = 'ring' | 'disk' | 'tip';
export type Outline = (theta: number) => number;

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
}
export interface Tip extends Part {
  /** Radius of the contact patch. A wide patch is a drive wheel and a brake. */
  patch: number;
  /** Friction multiplier of the tip material. */
  grip: number;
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
  },
  {
    id: 'solid',
    name: 'Heavy solid',
    note: '18 g spread evenly, hardest to shove',
    mass: 18,
    inertia: 40,
    outline: polygon(10, 2.2),
  },
  {
    id: 'rim',
    name: 'Rim weight',
    note: '14 g at the edge, slowest to give up spin',
    mass: 14,
    inertia: 57,
    outline: polygon(8, 2.5),
  },
];

export const tips: Tip[] = [
  { id: 'flat', name: 'Flat', note: 'Grips and hunts, burns its own spin', patch: 0.182, grip: 1 },
  { id: 'ball', name: 'Ball', note: 'Drifts a little, wastes a little', patch: 0.089, grip: 0.75 },
  { id: 'sharp', name: 'Sharp', note: 'Holds the center and barely rubs', patch: 0.04, grip: 0.6 },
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

/** SVG path of an outline, for the picker icons. */
export function outlinePath(outline: Outline, scale: number, steps = 144) {
  let d = '';
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const r = outline(a) * scale;
    d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  }
  return `${d}Z`;
}
