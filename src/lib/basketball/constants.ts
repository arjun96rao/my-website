import { Vector3 } from 'three';

// World coordinates (meters): hoop rim at (0, RIM_Y, 0), half-court extends in +Z.
export const COURT_WIDTH = 13.4;
export const COURT_Z_MIN = -1.55;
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
export const RIM_RADIUS = 0.245;
export const RIM_TUBE_RADIUS = 0.018;
export const NET_HEIGHT = 0.44;

export const BALL_RADIUS = 0.122;
export const GRAVITY = -10.2;

export const PALETTE = {
  paper: 0xffffff,
  mapleBase: '#d4ad7b',
  courtLine: '#fcfaf5',
  slabSide: '#b8946a',
  stanchion: 0x262626,
  rimOrange: 0xd95626,
  net: 0x8d887f,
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
  basePos: Vector3;
  driftOffset: Vector3;
}

export const OFFENSIVE_SPOTS: readonly OffensiveSpot[] = [
  { id: 0, basePos: new Vector3(-3.55, 0, 3.05), driftOffset: new Vector3(-0.2, 0, -0.32) },
  { id: 1, basePos: new Vector3(-1.62, 0, 5.65), driftOffset: new Vector3(-0.16, 0, 0.12) },
  { id: 2, basePos: new Vector3(1.62, 0, 5.65), driftOffset: new Vector3(0.16, 0, 0.12) },
  { id: 3, basePos: new Vector3(3.55, 0, 3.05), driftOffset: new Vector3(0.2, 0, -0.32) },
];

export const HOOP_CENTER = new Vector3(0, RIM_Y, 0);
export const HOOP_GROUND = new Vector3(0, 0, 0);
