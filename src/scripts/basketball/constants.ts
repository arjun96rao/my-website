export const COURT_HALF_W = 7.62;
export const COURT_LEN = 14.33;
export const HOOP_X = 0;
export const HOOP_Y = 3.05;
export const HOOP_Z = 1.575;
export const RIM_RADIUS = 0.2286;
export const RIM_TUBE = 0.018;
export const BOARD_Z = 1.22;
export const BOARD_HALF_W = 0.9;
export const BOARD_BOTTOM = 2.9;
export const BOARD_TOP = 3.95;
export const BOARD_HALF_T = 0.03;
export const BALL_RADIUS = 0.12;
export const GRAVITY = 9.81;
export const RELEASE_HEIGHT = 2.02;
export const OPEN_NEAR = 0.72;
export const OPEN_FAR = 2.35;

export const SPOTS = [
  { id: 'top', x: 0, z: 7.85 },
  { id: 'left', x: -4.55, z: 5.85 },
  { id: 'right', x: 4.55, z: 5.85 },
  { id: 'corner', x: -5.35, z: 2.35 },
] as const;

export type SpotId = (typeof SPOTS)[number]['id'];
