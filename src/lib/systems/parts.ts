export type RingId = 'tri-blade' | 'hex-wing' | 'smooth';
export type DiskId = 'compact' | 'eight-wide' | 'wide-rim';
export type TipId = 'flat' | 'semi-flat' | 'sharp';
export type ArenaId = 'plastic' | 'wok';

export interface RingPart {
  id: RingId;
  name: string;
  shortNote: string;
  mass: number; // grams
  inertiaFactor: number;
  aeroDrag: number; // dimensionless drag coefficient
  recoil: number; // collision knockback transfer multiplier
  radius: number; // normalized bowl radius units
}

export interface DiskPart {
  id: DiskId;
  name: string;
  shortNote: string;
  mass: number; // grams
  gyrationR: number; // effective radius of gyration (0..1)
}

export interface TipPart {
  id: TipId;
  name: string;
  shortNote: string;
  mass: number; // grams
  grip: number; // lateral orbital drive (0..1)
  baseFriction: number; // contact torque drag
  stability: number; // resistance to precession tilt
}

export interface BuildConfig {
  ring: RingId;
  disk: DiskId;
  tip: TipId;
}

export interface ComputedStats {
  mass: number;
  inertia: number;
  aeroDrag: number;
  recoil: number;
  grip: number;
  baseFriction: number;
  radius: number;
  stability: number;
  inertiaLabel: string;
  dragLabel: string;
  gripLabel: string;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  caption: string;
  hasPockets: boolean;
  pocketAngles: number[]; // radians
  pocketHalfArc: number; // radians
  surfaceFriction: number; // multiplier on grip & tip drag
  gravityScale: number;
  wallRestitution: number;
  wallRadius: number;
}

export const RINGS: RingPart[] = [
  {
    id: 'tri-blade',
    name: 'Tri-Blade',
    shortNote: 'High recoil, higher air drag',
    mass: 11.0,
    inertiaFactor: 0.94,
    aeroDrag: 1.52,
    recoil: 1.42,
    radius: 0.118,
  },
  {
    id: 'hex-wing',
    name: 'Hex-Wing',
    shortNote: 'Balanced deflection and drag',
    mass: 12.0,
    inertiaFactor: 1.0,
    aeroDrag: 0.86,
    recoil: 1.02,
    radius: 0.114,
  },
  {
    id: 'smooth',
    name: 'Smooth',
    shortNote: 'Low drag, glancing contact',
    mass: 11.5,
    inertiaFactor: 1.05,
    aeroDrag: 0.34,
    recoil: 0.68,
    radius: 0.11,
  },
];

export const DISKS: DiskPart[] = [
  {
    id: 'compact',
    name: 'Compact',
    shortNote: 'Center mass, fast spin-up',
    mass: 14.0,
    gyrationR: 0.58,
  },
  {
    id: 'eight-wide',
    name: 'Eight-Wide',
    shortNote: 'Mid mass, balanced inertia',
    mass: 18.0,
    gyrationR: 0.78,
  },
  {
    id: 'wide-rim',
    name: 'Wide Rim',
    shortNote: 'Outer rim mass, high inertia',
    mass: 21.5,
    gyrationR: 0.97,
  },
];

export const TIPS: TipPart[] = [
  {
    id: 'flat',
    name: 'Flat Grip',
    shortNote: 'Hunts fast, burns spin faster',
    mass: 6.0,
    grip: 1.0,
    baseFriction: 0.44,
    stability: 0.84,
  },
  {
    id: 'semi-flat',
    name: 'Semi-Flat',
    shortNote: 'Mid orbit, moderate drag',
    mass: 6.0,
    grip: 0.48,
    baseFriction: 0.16,
    stability: 0.92,
  },
  {
    id: 'sharp',
    name: 'Sharp',
    shortNote: 'Holds center, minimal friction',
    mass: 5.5,
    grip: 0.1,
    baseFriction: 0.06,
    stability: 0.78,
  },
];

export const ARENAS: Record<ArenaId, ArenaSpec> = {
  plastic: {
    id: 'plastic',
    name: 'Plastic Stadium',
    caption: 'Sloped polymer dish, 3 knockout pockets, high grip',
    hasPockets: true,
    pocketAngles: [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6],
    pocketHalfArc: 0.4,
    surfaceFriction: 1.0,
    gravityScale: 2.05,
    wallRestitution: 0.66,
    wallRadius: 0.96,
  },
  wok: {
    id: 'wok',
    name: 'Kadai Wok',
    caption: 'Deep spun stainless steel, zero pockets, slick surface',
    hasPockets: false,
    pocketAngles: [],
    pocketHalfArc: 0,
    surfaceFriction: 0.55,
    gravityScale: 3.85,
    wallRestitution: 0.76,
    wallRadius: 0.96,
  },
};

export const DEFAULT_PLAYER_BUILD: BuildConfig = {
  ring: 'tri-blade',
  disk: 'wide-rim',
  tip: 'flat',
};

export const RIVAL_BUILD: BuildConfig = {
  ring: 'hex-wing',
  disk: 'eight-wide',
  tip: 'semi-flat',
};

export function getRing(id: RingId): RingPart {
  return RINGS.find((r) => r.id === id) ?? RINGS[0];
}

export function getDisk(id: DiskId): DiskPart {
  return DISKS.find((d) => d.id === id) ?? DISKS[0];
}

export function getTip(id: TipId): TipPart {
  return TIPS.find((t) => t.id === id) ?? TIPS[0];
}

export function computeBuildStats(build: BuildConfig): ComputedStats {
  const ring = getRing(build.ring);
  const disk = getDisk(build.disk);
  const tip = getTip(build.tip);

  const mass = Math.round((ring.mass + disk.mass + tip.mass) * 10) / 10;
  const inertia =
    (disk.mass * disk.gyrationR * disk.gyrationR +
      ring.mass * 0.72 * ring.inertiaFactor +
      tip.mass * 0.25) /
    15;

  const inertiaLabel = inertia >= 1.75 ? 'High' : inertia >= 1.25 ? 'Mid' : 'Low';
  const dragLabel = ring.aeroDrag >= 1.2 ? 'High' : ring.aeroDrag >= 0.7 ? 'Mid' : 'Low';
  const gripLabel = tip.grip >= 0.8 ? 'High' : tip.grip >= 0.35 ? 'Mid' : 'Low';

  return {
    mass,
    inertia,
    aeroDrag: ring.aeroDrag,
    recoil: ring.recoil,
    grip: tip.grip,
    baseFriction: tip.baseFriction,
    radius: ring.radius,
    stability: tip.stability,
    inertiaLabel,
    dragLabel,
    gripLabel,
  };
}

export function computeLaunchRpm(stats: ComputedStats, pullQuality: number): number {
  const q = Math.max(0.15, Math.min(1, pullQuality));
  const base = 4250;
  return Math.round(base * (0.28 + 0.72 * q) * (1.26 / Math.pow(stats.inertia, 0.36)));
}
