/**
 * Real LEGO system proportions (world units) and motion tuning for the Home hero sculpture.
 * One stud is one month, so every number here is shared by the WebGL renderer, the
 * Canvas 2D fallback and the physics core.
 */

// --- LEGO system -----------------------------------------------------------
export const STUD_PITCH = 0.8;
export const BRICK_HEIGHT = 0.96;
/** A build plate is one third of a brick. */
export const PLATE_HEIGHT = 0.32;
export const STUD_RADIUS = 0.24;
export const STUD_HEIGHT = 0.17;
/** Moulding gap between neighbouring pieces (each side gives up half of it). */
export const GAP = 0.018;
export const TOL = GAP / 2;

// Underside: a real cavity with coupling tubes (2×N and wider) or solid pins (1×N).
export const WALL = 0.12;
export const ROOF_BRICK = 0.12;
export const ROOF_PLATE = 0.1;
/** Tube outer radius touches the four studs around it (0.8·√2/2 − 0.24). */
export const TUBE_RO = 0.3255;
export const TUBE_RI = 0.24;
export const PIN_R = 0.16;
export const STUD_SEGMENTS = 16;
export const TUBE_SEGMENTS = 12;

// --- Lift-then-slide physics -------------------------------------------------
/** Vertical separation opened below and above the layer of an inspected brick. */
export const LIFT = 0.44;
/** Hard physical rule: nothing moves sideways with less clearance than this. */
export const STUD_CLEARANCE = STUD_HEIGHT + 0.08;
/** The slide actually starts a little later than the hard rule requires. */
export const SLIDE_GATE = 0.32;
export const LIFT_OPEN_TIME = 0.13;
export const LIFT_CLOSE_TIME = 0.16;
export const SLIDE_TIME = 0.17;
/** An inspected brick with no free axis rises this far inside its opened gaps instead. */
export const POP_LIFT = 0.12;

// --- Brick-laying landing ----------------------------------------------------
/** Start height above the seat: high enough to enter from above the stage. */
export const INTRO_DROP = 11.5;
/** Where the fast descent comes to rest: just above the studs it will engage. */
export const INTRO_HOVER = 0.3;
export const INTRO_FALL = 0.62;
export const INTRO_HOLD = 0.07;
export const INTRO_SEAT = 0.15;
/** The click: a tiny spring back off the studs right after the seat, then rest. */
export const INTRO_REBOUND = 0.015;
export const INTRO_REBOUND_TIME = 0.11;
/** Delay between levels, and the total spread of the bricks inside one level. */
export const INTRO_LEVEL_STAGGER = 0.13;
export const INTRO_BRICK_STAGGER = 0.035;
export const INTRO_LEVEL_SPREAD = 0.26;

// --- Camera -------------------------------------------------------------------
export const FOV_DEG = 28;
export const DEFAULT_YAW = (32 * Math.PI) / 180;
export const DEFAULT_PITCH = (17 * Math.PI) / 180;
/** Below the horizon far enough to read the undersides (−75.6°), above it up to a plan view. */
export const PITCH_MIN = -1.32;
export const PITCH_MAX = 1.36;
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 2.6;

// --- Interaction ---------------------------------------------------------------
export const TAP_SLOP_PX = 7;
/** Two taps this close in time and place open the timeline (a mouse double-click is slower). */
export const DOUBLE_TAP_MS_MOUSE = 400;
export const DOUBLE_TAP_MS_TOUCH = 320;
export const DOUBLE_TAP_PX = 24;
/** How far the other eras recede while a brick is hovered (1 is a full ghost). */
export const HOVER_GHOST = 0.4;
export const MAX_DPR = 2;
