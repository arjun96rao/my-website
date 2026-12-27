import { Vector3 } from 'three';

/**
 * World coordinate system (meters):
 * - Hoop rim center sits at (0, RIM_Y, 0).
 * - Baseline sits at z = BASELINE_Z (-1.22m), backboard face at z = BACKBOARD_Z (-0.38m).
 * - Half-court extends in +Z toward midcourt (z = COURT_HALF_Z_MAX).
 * - +X is offensive right wing, -X is offensive left wing.
 */

export const COURT_WIDTH = 13.4;
export const COURT_Z_MIN = -1.55; // slightly behind baseline for stanchion
export const COURT_Z_MAX = 9.45;
export const COURT_LENGTH = COURT_Z_MAX - COURT_Z_MIN;
export const COURT_CENTER_Z = (COURT_Z_MIN + COURT_Z_MAX) * 0.5;
export const COURT_SLAB_HEIGHT = 0.24;

export const BASELINE_Z = -1.22;
export const BACKBOARD_Z = -0.38;
export const BACKBOARD_WIDTH = 1.83;
export const BACKBOARD_HEIGHT = 1.07;
export const BACKBOARD_BOTTOM_Y = 2.9;
export const BACKBOARD_CENTER_Y = BACKBOARD_BOTTOM_Y + BACKBOARD_HEIGHT * 0.5;

export const RIM_Y = 3.05;
export const RIM_RADIUS = 0.245; // slightly generous over 0.228m for joyful shooting touch
export const RIM_TUBE_RADIUS = 0.014;
export const NET_HEIGHT = 0.44;

export const BALL_RADIUS = 0.122;
export const GRAVITY = -10.2; // crisp, responsive arc feel

export const PALETTE = {
  paper: 0xffffff,
  ink: 0x181818,
  quiet: 0x6a6a6a,
  mapleLight: '#efe0c8',
  mapleMid: '#e6d2b3',
  mapleDark: '#dbc29d',
  keyFill: '#dec3a0',
  courtLine: '#fcfaf5',
  slabSide: '#3a342e',
  stanchion: 0x262626,
  rimOrange: 0xd95626,
  netIvory: 0xf6f3ec,
  ballOrange: '#cf5a2b',
  ballSeam: '#211d1a',
  offenseJersey: 0xf6f3ec,
  offenseTrim: 0xcf5a2b,
  offenseShorts: 0x242424,
  defenseJersey: 0x354352,
  defenseTrim: 0x7c8e9e,
  defenseShorts: 0x1d232a,
  skinTone: 0xd6b394,
  shoeOffense: 0x2a2725,
  shoeDefense: 0x232930,
  openRing: 0xcf5a2b,
  guardedRing: 0x8b959e,
} as const;

export interface OffensiveSpot {
  id: number;
  label: string;
  basePos: Vector3;
  /** Subtle off-ball drift direction when ball is on the opposite side */
  driftOffset: Vector3;
}

/**
 * 4-out half-court spacing tuned so every teammate remains clearly visible
 * and effortlessly tappable on both desktop and 390px mobile viewports.
 */
export const OFFENSIVE_SPOTS: readonly OffensiveSpot[] = [
  {
    id: 0,
    label: 'Left wing',
    basePos: new Vector3(-3.85, 0, 3.05),
    driftOffset: new Vector3(-0.22, 0, -0.35),
  },
  {
    id: 1,
    label: 'Left slot',
    basePos: new Vector3(-1.62, 0, 5.65),
    driftOffset: new Vector3(-0.18, 0, 0.12),
  },
  {
    id: 2,
    label: 'Right slot',
    basePos: new Vector3(1.62, 0, 5.65),
    driftOffset: new Vector3(0.18, 0, 0.12),
  },
  {
    id: 3,
    label: 'Right wing',
    basePos: new Vector3(3.85, 0, 3.05),
    driftOffset: new Vector3(0.22, 0, -0.35),
  },
];

export const HOOP_CENTER = new Vector3(0, RIM_Y, 0);
export const HOOP_GROUND = new Vector3(0, 0, 0);
