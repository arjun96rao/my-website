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
export const BALL_RADIUS = 0.12;
export const GRAVITY = 9.81;
export const RELEASE_HEIGHT = 2.02;

export const SPOTS = [
  { id: 'top', x: 0, z: 8.35 },
  { id: 'left', x: -5.35, z: 6.05 },
  { id: 'right', x: 5.35, z: 6.05 },
  { id: 'corner', x: -6.55, z: 2.15 },
] as const;

export type SpotId = (typeof SPOTS)[number]['id'];
