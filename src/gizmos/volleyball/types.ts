export type Side = 'left' | 'right';
export type PlayerId = 'player' | 'teammate' | 'oppA' | 'oppB';
export type PlayerAction = 'ready' | 'stride' | 'dig' | 'dive' | 'set' | 'jump' | 'spike' | 'land';
export type PartnerIntent = 'cover' | 'receive' | 'set' | 'attack' | 'serve';
export type RallyPhase = 'serve_prep' | 'serve_toss' | 'play' | 'point_end';
export type TouchKind = 'serve' | 'dig' | 'set' | 'spike' | 'free';

export interface Vec2 { x: number; y: number; }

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
  action: PlayerAction;
  actionTimer: number;
  actionDuration: number;
  landTimer: number;
  diveDir: 1 | -1;
  swingBuffer: number;
  swingActive: number;
  touchCooldown: number;
  stridePhase: number;
  intent: PartnerIntent;
  contactX: number;
  contactY: number;
  aiReactionTimer: number;
  aiTargetX: number;
  aiCommitJump: boolean;
  aiJumpDelay: number;
  aiLookTarget: Vec2;
  aiGlanceTimer: number;
}

export interface TrailPoint { x: number; y: number; age: number; maxAge: number; }
export interface ImpactBurst { x: number; y: number; angle: number; age: number; maxAge: number; side: Side; }
export interface DustSpeck { x: number; y: number; vx: number; vy: number; age: number; maxAge: number; size: number; }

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
  pointerX: number | null;
  moveDir: -1 | 0 | 1;
  jumpPressed: boolean;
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
  lastTouchKind: TouchKind | null;
  lastTouchSideTouches: number;
  lastTouchWasCleanSpike: boolean;
  rallyDuration: number;
  stuckTimer: number;
  lastWinner: Side | null;
  hitStopTimer: number;
  shakeTimer: number;
  shakeX: number;
  shakeY: number;
  netNodes: number[];
  netNodeVels: number[];
  bursts: ImpactBurst[];
  dust: DustSpeck[];
  ballEventId: number;
  lastBallEventSeen: [number, number, number, number];
}

export interface RenderSnapshot {
  ballX: number;
  ballY: number;
  ballAngle: number;
  players: [Vec2, Vec2, Vec2, Vec2];
  netNodes: number[];
}

export const WORLD = {
  MIN_X: -5.45,
  MAX_X: 5.45,
  COURT_HALF_W: 4.9,
  FLOOR_MARGIN: 0.48,
  CEILING_Y: 6.32,
  NET_X: 0,
  NET_TOP_Y: 2.04,
  NET_BOTTOM_Y: 0.82,
  NET_HALF_THICK: 0.045,
  NET_SEGMENTS: 9,
  BALL_RADIUS: 0.23,
  BALL_GRAVITY: 13.5,
  BALL_DRAG: 0.045,
  PLAYER_GRAVITY: 22,
  PLAYER_JUMP_VY: 7.9,
  PLAYER_MIN_X_LEFT: -4.78,
  PLAYER_MAX_X_LEFT: -0.34,
  PLAYER_MIN_X_RIGHT: 0.34,
  PLAYER_MAX_X_RIGHT: 4.78,
  FIXED_DT: 1 / 120,
} as const;
