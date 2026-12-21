/**
 * Real LEGO system proportions (world units) and motion tuning for the Home hero sculpture.
 * One stud is one month, so every number here is shared by the WebGL renderer, the
 * Canvas 2D fallback and the physics core.
 */

// --- LEGO system -----------------------------------------------------------
export const STUD_PITCH = 0.8;
export const BRICK_HEIGHT = 0.96;
/** A build plate: a little thicker than a third of a brick, so its face carries the era name. */
export const PLATE_HEIGHT = 0.4;
export const STUD_RADIUS = 0.24;
export const STUD_HEIGHT = 0.17;
/** Moulding gap between neighbouring pieces (each side gives up half of it). */
export const GAP = 0.018;
export const TOL = GAP / 2;
/** Reveal between two eras that share one level (each side gives up half of it). */
export const REVEAL_GAP = 0.05;

// Underside: a real cavity with coupling tubes (2×N and wider) or solid pins (1×N).
export const WALL = 0.12;
export const ROOF_BRICK = 0.12;
export const ROOF_PLATE = 0.1;
/** Tube outer radius touches the four studs around it (0.8·√2/2 − 0.24). */
export const TUBE_RO = 0.3255;
export const TUBE_RI = 0.24;
export const PIN_R = 0.16;
export const STUD_SEGMENTS = 12;
export const TUBE_SEGMENTS = 10;

// --- Lift-then-slide physics -------------------------------------------------
/** Vertical separation opened below and above the layer of an inspected brick. */
export const LIFT = 0.44;
/** Hard physical rule: nothing moves sideways with less clearance than this. */
export const STUD_CLEARANCE = STUD_HEIGHT + 0.08;
/** The slide (and the spread of an explode) actually starts a little later than the hard rule requires. */
export const SLIDE_GATE = 0.35;
export const LIFT_OPEN_TIME = 0.13;
export const SLIDE_TIME = 0.17;
/** An inspected brick with no free axis rises this far inside its opened gaps instead. */
export const POP_LIFT = 0.12;

// --- Re-seating: approach, line up, click in ----------------------------------
/** Above this gap a closing level approaches briskly. */
export const SEAT_APPROACH_GAP = 0.24;
/** The approach eases down to the line-up speed over this much travel above the line-up zone. */
export const SEAT_BRAKE = 0.1;
/** Speeds (units per second) of the three zones; the click accelerates up to `SEAT_CLICK_SPEED`. */
export const SEAT_APPROACH_SPEED = 3.3;
export const SEAT_ALIGN_SPEED = 0.62;
export const SEAT_CLICK_SPEED = 3.9;
/** Time for a closing level to pick its speed up from rest. */
export const SEAT_RAMP = 0.06;
/** The click: a tiny spring back off the studs right after the seat, then rest. */
export const SEAT_REBOUND = 0.015;
export const SEAT_REBOUND_TIME = 0.11;

// --- Explode ------------------------------------------------------------------
/** Every vertical gap of the exploded view. */
export const EXPLODE_GAP = 0.62;
/** How far each piece moves away from the centre of its level, as a share of its distance to it. */
export const EXPLODE_SPREAD = 0.52;
export const EXPLODE_SPREAD_TIME = 0.26;
/** Delay between the levels when an exploded view collapses, bottom → top. */
export const EXPLODE_CASCADE = 0.035;

// --- Brick-laying landing ----------------------------------------------------
/** Start height above the seat: high enough to enter from above the stage. */
export const INTRO_DROP = 11.5;
/** Where the fast descent comes to rest: just above the studs it will engage. */
export const INTRO_HOVER = 0.3;
export const INTRO_FALL = 0.62;
export const INTRO_HOLD = 0.07;
export const INTRO_SEAT = 0.15;
export const INTRO_REBOUND = SEAT_REBOUND;
export const INTRO_REBOUND_TIME = SEAT_REBOUND_TIME;
/** Delay between landing groups, and the total spread of the bricks inside one group. */
export const INTRO_LEVEL_STAGGER = 0.13;
export const INTRO_BRICK_STAGGER = 0.035;
export const INTRO_LEVEL_SPREAD = 0.26;
/** Rebuild: the sculpture unstacks straight up and out of the stage before it lands again. */
export const BURST_TIME = 0.34;
export const BURST_RISE = 9;

// --- Camera -------------------------------------------------------------------
export const FOV_DEG = 28;
export const DEFAULT_YAW = (32 * Math.PI) / 180;
export const DEFAULT_PITCH = (17 * Math.PI) / 180;
/** Below the horizon far enough to read the undersides (−75.6°), above it up to a plan view. */
export const PITCH_MIN = -1.32;
export const PITCH_MAX = 1.36;
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 2.6;
/** Idle spin: one revolution in about 45 seconds. */
export const AUTO_ROTATE_SPEED = (2 * Math.PI) / 45;
/** The spin resumes this long after the last drag, tap, zoom or key on the stage. */
export const AUTO_ROTATE_RESUME_MS = 4_000;
/** The spin picks its speed up (and lets it go) over about this long. */
export const AUTO_ROTATE_EASE = 1.1;
/** Frame interval of the pure idle spin (30 fps); everything else runs at the display rate. */
export const IDLE_FRAME_MS = 1000 / 30;

// --- Interaction ---------------------------------------------------------------
export const TAP_SLOP_PX = 7;
/** Two taps this close in time and place open the timeline (a mouse double-click is slower). */
export const DOUBLE_TAP_MS_MOUSE = 400;
export const DOUBLE_TAP_MS_TOUCH = 320;
export const DOUBLE_TAP_PX = 24;
/** Opacity of the era names on the plates of the eras that are not in focus. */
export const PLATE_NAME_DIM = 0.5;
/** Subtle dimming applied to non-focused layers while an era is active (shared by WebGL & Canvas 2D). */
export const UNFOCUSED_BODY_DIM = 0.16;
export const UNFOCUSED_ALPHA_DIM = 0.2;
export const UNFOCUSED_EDGE_DIM = 0.16;
export const UNFOCUSED_EDGE_ALPHA_DIM = 0.22;
/**
 * Quiet highlights that move nothing, as a share of the pinned brick's full glow: the
 * brick under the pointer, and the brick of the moment the thumb is being dragged past.
 */
export const HOVER_GLOW = 0.45;
export const MOMENT_GLOW = 0.6;
/** While the sculpture turns under a resting pointer, the hover is looked up again this often. */
export const HOVER_REPICK_MS = 200;
/** A theme change crossfades over this long. */
export const PALETTE_FADE_MS = 300;
export const MAX_DPR = 2;
