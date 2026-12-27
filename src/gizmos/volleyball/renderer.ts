import {
  ANATOMY,
  blendPose,
  computeTargetPose,
  createInitialPose,
  createSkeleton,
  solveSkeleton,
  type PoseTargets,
  type SolvedSkeleton,
} from './poses';
import { WORLD, type PlayerState, type RenderSnapshot, type SimState, type Vec2 } from './types';

const PALETTE = {
  paper: '#ffffff', floorTint: '#f9f7f3', floorLine: '#cec8bf',
  netPost: '#242220', netMesh: '#bbb5ac', netBar: '#969088', netBottom: '#9c968e',
  netTapeFill: '#ffffff', netTapeInk: '#1b1a18',
  ink: '#1a1918', dust: '#6e665e', dotStroke: '#d4cec6',
  visitor: '#c84b31', mate: '#d6973c', oppA: '#555a61', oppB: '#737982',
  ballFill: '#fffdf8', ballAccent: '#df7b57',
} as const;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function drawLimb(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, r1: number, r2: number, color: string): void {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  ctx.fillStyle = color;
  ctx.beginPath();
  if (len < 0.001) {
    ctx.arc(x1, y1, r1, 0, Math.PI * 2);
  } else {
    const ang = Math.atan2(dy, dx);
    const sp = Math.acos(clamp((r1 - r2) / len, -0.95, 0.95));
    ctx.arc(x1, y1, r1, ang - sp, ang + sp, true);
    ctx.arc(x2, y2, r2, ang + sp, ang - sp, true);
    ctx.closePath();
  }
  ctx.fill();
}

function isPlayingBall(p: PlayerState, partner: PlayerState, state: SimState): boolean {
  const act = (a: PlayerState['action']) => a === 'dig' || a === 'dive' || a === 'set' || a === 'spike';
  if (act(p.action) !== act(partner.action)) return act(p.action);
  const active = (n: PlayerState['intent']) => n === 'receive' || n === 'set' || n === 'attack';
  if (active(p.intent) !== active(partner.intent)) return active(p.intent);
  return Math.abs(state.ball.x - p.x) < Math.abs(state.ball.x - partner.x);
}

export class VolleyballRenderer {
  private poses: [PoseTargets, PoseTargets, PoseTargets, PoseTargets] = [
    createInitialPose(), createInitialPose(), createInitialPose(), createInitialPose(),
  ];
  private targetPose: PoseTargets = createInitialPose();
  private skel: SolvedSkeleton = createSkeleton();
  private netPts: Vec2[] = Array.from({ length: WORLD.NET_SEGMENTS + 1 }, () => ({ x: 0, y: 0 }));
  private trailL: Vec2[] = Array.from({ length: 28 }, () => ({ x: 0, y: 0 }));
  private trailR: Vec2[] = Array.from({ length: 28 }, () => ({ x: 0, y: 0 }));
  private drawOrder: [number, number, number, number] = [3, 2, 1, 0];
  private homeDotsAlpha = 0;
  private width = 640;
  private height = 400;
  private dpr = 1;
  private scale = 58;
  private floorPxY = 372;

  public resize(cssW: number, cssH: number, dpr: number): void {
    this.width = Math.max(1, cssW);
    this.height = Math.max(1, cssH);
    this.dpr = clamp(dpr, 1, 2.5);
  }

  public getWorldXFromCanvasX(canvasX: number): number {
    return canvasX / (this.width / (WORLD.MAX_X - WORLD.MIN_X)) + WORLD.MIN_X;
  }

  private pxX(wx: number): number { return (wx - WORLD.MIN_X) * this.scale; }
  private pxY(wy: number): number { return this.floorPxY - wy * this.scale; }

  public render(
    ctx: CanvasRenderingContext2D, state: SimState, prev: RenderSnapshot, curr: RenderSnapshot,
    alpha: number, frameDt: number, reducedMotion: boolean,
  ): void {
    const W = this.width, H = this.height, dt = Math.min(frameDt, 0.05);
    this.scale = W / (WORLD.MAX_X - WORLD.MIN_X);
    this.floorPxY = H - WORLD.FLOOR_MARGIN * this.scale;

    for (let i = 0; i < 4; i++) {
      computeTargetPose(state.players[i], state, this.targetPose);
      blendPose(this.poses[i], this.targetPose, state.players[i].action, dt);
    }

    const showDots = state.phase === 'play' && state.activeSide === 'left' && state.sideTouches >= 1;
    this.homeDotsAlpha = clamp(this.homeDotsAlpha + dt * (showDots ? 8 : -4), 0, 1);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, W, H);
    if (!reducedMotion && state.shakeTimer > 0) ctx.translate(state.shakeX * this.scale, state.shakeY * this.scale);

    this.drawCourt(ctx, W, H, state);
    const ballX = lerp(prev.ballX, curr.ballX, alpha);
    const ballY = lerp(prev.ballY, curr.ballY, alpha);
    const ballAngle = lerp(prev.ballAngle, curr.ballAngle, alpha);

    this.drawShadows(ctx, state, prev, curr, alpha, ballX, ballY);
    if (!reducedMotion) this.drawDust(ctx, state);

    const oppAPlays = isPlayingBall(state.players[2], state.players[3], state);
    const visitorPlays = isPlayingBall(state.players[0], state.players[1], state);
    this.drawOrder[0] = oppAPlays ? 3 : 2;
    this.drawOrder[1] = oppAPlays ? 2 : 3;
    this.drawOrder[2] = visitorPlays ? 1 : 0;
    this.drawOrder[3] = visitorPlays ? 0 : 1;

    for (let k = 0; k < 4; k++) {
      const i = this.drawOrder[k];
      this.drawPlayer(ctx, state.players[i], this.poses[i], lerp(prev.players[i].x, curr.players[i].x, alpha), lerp(prev.players[i].y, curr.players[i].y, alpha));
    }

    this.drawNet(ctx, prev.netNodes, curr.netNodes, alpha, reducedMotion);
    if (!reducedMotion) {
      this.drawSpikeTrail(ctx, state);
      this.drawImpactBursts(ctx, state);
    }
    this.drawBall(ctx, state, ballX, ballY, ballAngle, reducedMotion);
    ctx.restore();
  }

  private drawCourt(ctx: CanvasRenderingContext2D, W: number, H: number, state: SimState): void {
    const floorY = this.floorPxY;
    ctx.fillStyle = PALETTE.floorTint;
    ctx.fillRect(0, floorY, W, H - floorY);
    ctx.strokeStyle = PALETTE.floorLine;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(W, floorY);
    ctx.stroke();

    if (this.homeDotsAlpha > 0.01) {
      const dotR = clamp(this.scale * 0.048, 2.2, 3.2);
      const dotY = Math.min(H - dotR - 4, floorY + Math.max(12, this.scale * 0.24));
      const cx = this.pxX(-2.45), count = state.activeSide === 'left' ? state.sideTouches : 0;
      ctx.globalAlpha = this.homeDotsAlpha;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(cx + (i - 1) * dotR * 3.4, dotY, dotR, 0, Math.PI * 2);
        if (i < count) { ctx.fillStyle = PALETTE.visitor; ctx.fill(); }
        else { ctx.strokeStyle = PALETTE.dotStroke; ctx.lineWidth = 1; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawShadows(
    ctx: CanvasRenderingContext2D, state: SimState, prev: RenderSnapshot, curr: RenderSnapshot,
    alpha: number, ballX: number, ballY: number,
  ): void {
    const s = this.scale, floorY = this.floorPxY;
    ctx.fillStyle = PALETTE.ink;
    for (let i = 0; i < 4; i++) {
      const p = state.players[i];
      const px = lerp(prev.players[i].x, curr.players[i].x, alpha);
      const hf = clamp(1 / (1 + lerp(prev.players[i].y, curr.players[i].y, alpha) * 0.65), 0.35, 1);
      ctx.globalAlpha = 0.12 * hf;
      ctx.beginPath();
      ctx.ellipse(this.pxX(px), floorY + 1.5, (p.action === 'dive' ? 0.56 : 0.34) * hf * s, 0.055 * hf * s, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.id === 'player') {
        ctx.globalAlpha = 1;
        const my = Math.min(this.height - 4, floorY + Math.max(5.5, s * 0.11));
        const mx = this.pxX(px);
        ctx.fillStyle = PALETTE.visitor;
        ctx.beginPath();
        ctx.moveTo(mx, my - 2.6); ctx.lineTo(mx + 3.4, my + 2.2); ctx.lineTo(mx - 3.4, my + 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = PALETTE.ink;
      }
    }

    const hs = clamp(1 / (1 + Math.max(0, ballY - WORLD.BALL_RADIUS) * 0.34), 0.24, 1);
    ctx.globalAlpha = clamp(0.28 * hs, 0.055, 0.28);
    ctx.beginPath();
    ctx.ellipse(this.pxX(ballX), floorY + 1.5, WORLD.BALL_RADIUS * 1.18 * hs * s, WORLD.BALL_RADIUS * 0.26 * hs * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, pose: PoseTargets, wx: number, wy: number): void {
    const sk = this.skel;
    solveSkeleton(wx, wy, p.facing, pose, sk);
    const s = this.scale;
    const hipX = this.pxX(sk.hip.x), hipY = this.pxY(sk.hip.y);
    const shX = this.pxX(sk.shoulder.x), shY = this.pxY(sk.shoulder.y);
    const headX = this.pxX(sk.head.x), headY = this.pxY(sk.head.y);
    const kFX = this.pxX(sk.kneeF.x), kFY = this.pxY(sk.kneeF.y), fFX = this.pxX(sk.footF.x), fFY = this.pxY(sk.footF.y);
    const kBX = this.pxX(sk.kneeB.x), kBY = this.pxY(sk.kneeB.y), fBX = this.pxX(sk.footB.x), fBY = this.pxY(sk.footB.y);
    const eFX = this.pxX(sk.elbowF.x), eFY = this.pxY(sk.elbowF.y), hFX = this.pxX(sk.handF.x), hFY = this.pxY(sk.handF.y);
    const eBX = this.pxX(sk.elbowB.x), eBY = this.pxY(sk.elbowB.y), hBX = this.pxX(sk.handB.x), hBY = this.pxY(sk.handB.y);

    const isVisitor = p.id === 'player', isMate = p.id === 'teammate';
    const jersey = isVisitor ? PALETTE.visitor : isMate ? PALETTE.mate : p.role === 'opponent_front' ? PALETTE.oppA : PALETTE.oppB;
    const frontInk = p.side === 'left' ? '#211f1d' : '#373c43';
    const backInk = p.side === 'left' ? '#57524e' : '#656b74';
    const shorts = p.side === 'left' ? '#23201e' : '#3a3f47';
    const thighR = s * 0.082, kneeR = s * 0.056, ankleR = s * 0.04, armR = s * 0.06, elbowR = s * 0.045, wristR = s * 0.036;

    drawLimb(ctx, hipX, hipY, kBX, kBY, thighR, kneeR, backInk);
    drawLimb(ctx, kBX, kBY, fBX, fBY, kneeR, ankleR, backInk);
    this.drawShoe(ctx, fBX, fBY, p.facing, backInk);
    drawLimb(ctx, shX, shY, eBX, eBY, armR, elbowR, backInk);
    drawLimb(ctx, eBX, eBY, hBX, hBY, elbowR, wristR, backInk);
    ctx.beginPath(); ctx.arc(hBX, hBY, wristR * 1.12, 0, Math.PI * 2); ctx.fill();

    this.drawTorso(ctx, hipX, hipY, shX, shY, p.facing, jersey, shorts, isVisitor);

    const headR = ANATOMY.HEAD_R * s;
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(-sk.headTilt * 0.55 * p.facing);
    ctx.fillStyle = frontInk;
    ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.fill();
    if (isVisitor) {
      ctx.strokeStyle = PALETTE.visitor; ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.8, s * 0.044);
      ctx.beginPath(); ctx.moveTo(-headR * 0.9, -headR * 0.24); ctx.lineTo(headR * 0.9, -headR * 0.24); ctx.stroke();
      ctx.lineWidth = Math.max(1.3, s * 0.03);
      ctx.beginPath(); ctx.moveTo(-headR * 0.88 * p.facing, -headR * 0.24); ctx.lineTo(-headR * 1.42 * p.facing, -headR * 0.04); ctx.stroke();
    } else if (isMate) {
      ctx.beginPath(); ctx.ellipse(-headR * 1.12 * p.facing, -headR * 0.08, headR * 0.42, headR * 0.24, -0.35 * p.facing, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.mate; ctx.lineWidth = Math.max(1.4, s * 0.032);
      ctx.beginPath(); ctx.moveTo(-headR * 0.85 * p.facing, -headR * 0.22); ctx.lineTo(-headR * 0.85 * p.facing, headR * 0.08); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(-headR * 0.35 * p.facing, -headR * 0.78, headR * 0.58, headR * 0.28, -0.25 * p.facing, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    drawLimb(ctx, hipX, hipY, kFX, kFY, thighR, kneeR, frontInk);
    drawLimb(ctx, kFX, kFY, fFX, fFY, kneeR, ankleR, frontInk);
    this.drawShoe(ctx, fFX, fFY, p.facing, isVisitor ? PALETTE.visitor : frontInk);

    const slX = lerp(shX, eFX, 0.44), slY = lerp(shY, eFY, 0.44);
    drawLimb(ctx, slX, slY, eFX, eFY, armR * 0.88, elbowR, frontInk);
    drawLimb(ctx, eFX, eFY, hFX, hFY, elbowR, wristR, frontInk);
    drawLimb(ctx, shX, shY, slX, slY, armR * 1.15, armR * 0.96, jersey);
    ctx.fillStyle = frontInk; ctx.beginPath(); ctx.arc(hFX, hFY, wristR * 1.18, 0, Math.PI * 2); ctx.fill();
  }

  private drawTorso(
    ctx: CanvasRenderingContext2D, hipX: number, hipY: number, shX: number, shY: number,
    facing: 1 | -1, jersey: string, shorts: string, isVisitor: boolean,
  ): void {
    const dx = shX - hipX, dy = shY - hipY, len = Math.hypot(dx, dy);
    if (len < 1) return;
    const s = this.scale, ux = dx / len, uy = dy / len, nx = -uy * facing, ny = ux * facing;
    const hipH = s * 0.092, waistH = s * 0.1, chestF = s * 0.145, chestB = s * 0.11;
    const wX = hipX + dx * 0.22, wY = hipY + dy * 0.22;

    ctx.fillStyle = shorts;
    ctx.beginPath();
    ctx.moveTo(hipX - nx * hipH, hipY - ny * hipH); ctx.lineTo(hipX + nx * hipH, hipY + ny * hipH);
    ctx.lineTo(wX + nx * waistH, wY + ny * waistH); ctx.lineTo(wX - nx * waistH, wY - ny * waistH);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(hipX, hipY, hipH * 0.96, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = jersey;
    ctx.beginPath();
    ctx.moveTo(wX - nx * waistH, wY - ny * waistH); ctx.lineTo(wX + nx * waistH * 1.04, wY + ny * waistH * 1.04);
    ctx.lineTo(shX + nx * chestF, shY + ny * chestF);
    ctx.quadraticCurveTo(shX + ux * s * 0.075, shY + uy * s * 0.075, shX - nx * chestB, shY - ny * chestB);
    ctx.closePath(); ctx.fill();

    if (isVisitor) {
      const bX = hipX + dx * 0.62, bY = hipY + dy * 0.62;
      ctx.globalAlpha = 0.45; ctx.strokeStyle = PALETTE.paper; ctx.lineWidth = Math.max(1.2, s * 0.026);
      ctx.beginPath(); ctx.moveTo(bX - nx * chestB * 0.92, bY - ny * chestB * 0.92); ctx.lineTo(bX + nx * chestF * 0.92, bY + ny * chestF * 0.92); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawShoe(ctx: CanvasRenderingContext2D, fx: number, fy: number, facing: 1 | -1, color: string): void {
    const len = this.scale * 0.16, h = this.scale * 0.055;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(fx + facing * len * 0.26, fy - h * 0.25, len * 0.56, h * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawNet(ctx: CanvasRenderingContext2D, prevNodes: number[], currNodes: number[], alpha: number, reducedMotion: boolean): void {
    const segs = WORLD.NET_SEGMENTS, s = this.scale, baseX = this.pxX(WORLD.NET_X);
    ctx.strokeStyle = PALETTE.netPost; ctx.lineWidth = Math.max(2, s * 0.055); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(baseX, this.pxY(0)); ctx.lineTo(baseX, this.pxY(WORLD.NET_TOP_Y) + 2); ctx.stroke();

    for (let i = 0; i <= segs; i++) {
      this.netPts[i].x = this.pxX(reducedMotion ? 0 : lerp(prevNodes[i] ?? 0, currNodes[i] ?? 0, alpha));
      this.netPts[i].y = this.pxY(lerp(WORLD.NET_BOTTOM_Y, WORLD.NET_TOP_Y, i / segs));
    }

    ctx.strokeStyle = PALETTE.netMesh; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.moveTo(this.netPts[0].x, this.netPts[0].y);
    for (let i = 1; i <= segs; i++) ctx.lineTo(this.netPts[i].x, this.netPts[i].y);
    ctx.stroke();

    const hw = Math.max(2.5, s * 0.052);
    ctx.globalAlpha = 0.55; ctx.strokeStyle = PALETTE.netBar; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) { ctx.moveTo(this.netPts[i].x - hw, this.netPts[i].y); ctx.lineTo(this.netPts[i].x + hw, this.netPts[i].y); }
    ctx.stroke(); ctx.globalAlpha = 1;

    ctx.strokeStyle = PALETTE.netBottom; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(this.netPts[0].x - hw, this.netPts[0].y); ctx.lineTo(this.netPts[0].x + hw, this.netPts[0].y); ctx.stroke();

    const top = this.netPts[segs], tw = Math.max(5.5, s * 0.11), th = Math.max(6.5, s * 0.13);
    ctx.fillStyle = PALETTE.netTapeFill; ctx.strokeStyle = PALETTE.netTapeInk; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(top.x - tw * 0.5, top.y - th * 0.45, tw, th, 2); ctx.fill(); ctx.stroke();
  }

  private drawSpikeTrail(ctx: CanvasRenderingContext2D, state: SimState): void {
    const trail = state.ball.trail, len = trail.length;
    if (len < 3) return;
    const maxHW = WORLD.BALL_RADIUS * this.scale * 0.62;
    for (let i = 0; i < len; i++) {
      const curr = trail[i], prev = trail[Math.max(0, i - 1)], next = trail[Math.min(len - 1, i + 1)];
      const px = this.pxX(curr.x), py = this.pxY(curr.y);
      const tx = this.pxX(next.x) - this.pxX(prev.x), ty = this.pxY(next.y) - this.pxY(prev.y);
      const tLen = Math.hypot(tx, ty) || 1;
      const hw = maxHW * Math.pow(i / (len - 1), 1.35) * clamp(1 - curr.age / curr.maxAge, 0, 1);
      this.trailL[i].x = px - (ty / tLen) * hw; this.trailL[i].y = py + (tx / tLen) * hw;
      this.trailR[i].x = px + (ty / tLen) * hw; this.trailR[i].y = py - (tx / tLen) * hw;
    }

    ctx.fillStyle = state.lastTouchSide === 'right' ? PALETTE.oppB : PALETTE.visitor;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(this.trailL[0].x, this.trailL[0].y);
    for (let i = 1; i < len; i++) ctx.lineTo(this.trailL[i].x, this.trailL[i].y);
    for (let i = len - 1; i >= 0; i--) ctx.lineTo(this.trailR[i].x, this.trailR[i].y);
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }

  private drawImpactBursts(ctx: CanvasRenderingContext2D, state: SimState): void {
    const s = this.scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < state.bursts.length; i++) {
      const b = state.bursts[i], u = b.age / b.maxAge, fade = 1 - u;
      const bx = this.pxX(b.x), by = this.pxY(b.y), r1 = (0.24 + u * 0.36) * s, r2 = (0.42 + u * 0.65) * s;
      ctx.strokeStyle = b.side === 'left' ? PALETTE.visitor : PALETTE.oppB;
      ctx.globalAlpha = 0.72 * fade; ctx.lineWidth = Math.max(1.2, 2.2 * fade);
      ctx.beginPath();
      for (let r = 0; r < 5; r++) {
        const ang = -b.angle + (r - 2) * 0.42 + Math.PI;
        ctx.moveTo(bx + Math.cos(ang) * r1, by + Math.sin(ang) * r1);
        ctx.lineTo(bx + Math.cos(ang) * r2, by + Math.sin(ang) * r2);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawDust(ctx: CanvasRenderingContext2D, state: SimState): void {
    ctx.fillStyle = PALETTE.dust;
    for (let i = 0; i < state.dust.length; i++) {
      const d = state.dust[i], fade = 1 - d.age / d.maxAge;
      ctx.globalAlpha = 0.34 * fade;
      ctx.beginPath(); ctx.arc(this.pxX(d.x), this.pxY(d.y), d.size * (0.65 + 0.35 * fade), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawBall(ctx: CanvasRenderingContext2D, state: SimState, bx: number, by: number, angle: number, reducedMotion: boolean): void {
    const r = WORLD.BALL_RADIUS * this.scale;
    ctx.save();
    ctx.translate(this.pxX(bx), this.pxY(by));
    const sq = reducedMotion ? 0 : clamp(state.ball.squash, -0.22, 0.34);
    if (Math.abs(sq) > 0.005) {
      const a = -state.ball.squashAngle;
      ctx.rotate(a); ctx.scale(1 - sq * 0.55, 1 + sq * 0.65); ctx.rotate(-a);
    }
    ctx.rotate(angle);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = PALETTE.ballFill; ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = PALETTE.ballAccent;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r * 1.05, -0.45, 1.55); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    for (let s = 0; s < 3; s++) {
      ctx.save();
      ctx.rotate((s * Math.PI * 2) / 3);
      ctx.lineWidth = Math.max(1.1, r * 0.11);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.58, -r * 0.25, r * 1.02, -r * 0.45); ctx.stroke();
      ctx.lineWidth = Math.max(0.85, r * 0.075);
      ctx.beginPath(); ctx.moveTo(r * 0.35, r * 0.18); ctx.quadraticCurveTo(r * 0.72, r * 0.12, r * 0.95, r * 0.48); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = Math.max(1.3, r * 0.13);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
