export type Side = 'left' | 'right';

export type PlayerId = 'player' | 'teammate' | 'oppA' | 'oppB';

export type PlayerAction =
  | 'ready'
  | 'stride'
  | 'dig'
  | 'dive'
  | 'set'
  | 'jump'
  | 'spike'
  | 'land';

export type PartnerIntent = 'cover' | 'receive' | 'set' | 'attack' | 'serve';

export type RallyPhase = 'serve_prep' | 'serve_toss' | 'play' | 'point_end';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerState {
  id: PlayerId;
  side: Side;
  role: 'visitor' | 'teammate' | 'opponent_front' | 'opponent_back';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;

  // Action & animation state driven by simulation
  action: PlayerAction;
  actionTimer: number;
  actionDuration: number;
  landTimer: number;
  diveDir: 1 | -1;
  swingBuffer: number; // buffered jump/spike press
  swingActive: number; // active midair spike swing window
  touchCooldown: number;
  stridePhase: number;
  intent: PartnerIntent;

  // AI internal timing
  aiReactionTimer: number;
  aiTargetX: number;
  aiCommitJump: boolean;
  aiJumpDelay: number;
  aiLookTarget: Vec2;
  aiGlanceTimer: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

export interface ImpactBurst {
  x: number;
  y: number;
  angle: number;
  age: number;
  maxAge: number;
  strength: number;
}

export interface DustSpeck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  squash: number;
  squashVel: number;
  squashAngle: number;
  isCleanSpike: boolean;
  trail: TrailPoint[];
}

export interface InputState {
  // Pointer target in world X (null when keyboard or idle)
  pointerX: number | null;
  moveDir: -1 | 0 | 1;
  jumpPressed: boolean; // edge-triggered per step/frame
  jumpHeld: boolean;
}

export interface RallyResult {
  winner: Side;
  reason: 'floor_left' | 'floor_right' | 'out_left' | 'out_right' | 'four_touch';
  rallyTouches: number;
  crossings: number;
  winningSideTouches: number;
  wasCleanSpikeKill: boolean;
  visitorTouched: boolean;
  duration: number;
}

export interface SimState {
  time: number;
  phase: RallyPhase;
  phaseTimer: number;
  servingSide: Side;
  serverId: PlayerId;

  ball: BallState;
  players: [PlayerState, PlayerState, PlayerState, PlayerState];

  activeSide: Side;
  sideTouches: number;
  lastTouchPlayerId: PlayerId | null;
  lastTouchSide: Side | null;
  lastTouchKind: 'serve' | 'dig' | 'set' | 'spike' | 'free' | null;
  lastTouchSideTouches: number;
  lastTouchWasCleanSpike: boolean;

  // Rally stats (whisper-quiet UI + headless verification)
  rallyTouches: number;
  rallyCrossings: number;
  rallyDuration: number;
  visitorTouchedInRally: boolean;
  lastWinner: Side | null;
  completedRallies: number;
  lastRallyResult: RallyResult | null;

  // Kinetic juice (purely visual, bypassed when reduced motion is on)
  hitStopTimer: number;
  shakeTimer: number;
  shakeX: number;
  shakeY: number;
  netNodes: number[];
  netNodeVels: number[];
  bursts: ImpactBurst[];
  dust: DustSpeck[];

  // Internal ball trajectory version for AI reaction delay
  ballEventId: number;
  lastBallEventSeen: [number, number, number, number];
}

// Snapshot for smooth fixed-timestep interpolation
export interface RenderSnapshot {
  ballX: number;
  ballY: number;
  ballAngle: number;
  players: Array<{ x: number; y: number; stridePhase: number }>;
  netNodes: number[];
}

// World & physics constants (meters, seconds)
export const WORLD = {
  MIN_X: -5.45,
  MAX_X: 5.45,
  COURT_HALF_W: 4.9,
  ATTACK_LINE_X: 1.85,
  FLOOR_MARGIN: 0.48,
  CEILING_Y: 6.32,
  NET_X: 0,
  NET_TOP_Y: 2.04,
  NET_BOTTOM_Y: 0.82,
  NET_HALF_THICK: 0.045,
  NET_SEGMENTS: 9,
  BALL_RADIUS: 0.23,
  BALL_GRAVITY: 10.6,
  BALL_DRAG: 0.045,
  PLAYER_GRAVITY: 16.5,
  PLAYER_JUMP_VY: 6.85,
  PLAYER_HEIGHT: 1.82,
  PLAYER_MIN_X_LEFT: -4.78,
  PLAYER_MAX_X_LEFT: -0.34,
  PLAYER_MIN_X_RIGHT: 0.34,
  PLAYER_MAX_X_RIGHT: 4.78,
  FIXED_DT: 1 / 120,
} as const;
