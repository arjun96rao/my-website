import {
  BALL_R,
  COLORS,
  COURT_L,
  COURT_R,
  NET_H,
  NET_X,
  VISITOR,
  WORLD_H,
  WORLD_W,
} from './constants';
import { jointsFor, solveLimbs } from './poses';
import type { Player, Snapshot } from './sim';
import { clamp, lerp } from './math';

export type View = {
  cssW: number;
  cssH: number;
  dpr: number;
  reducedMotion: boolean;
};

function worldToScreen(x: number, y: number, view: View): { x: number; y: number } {
  const padX = 10;
  const padTop = 16;
  const padBot = 22;
  const sx = (view.cssW - padX * 2) / WORLD_W;
  const sy = (view.cssH - padTop - padBot) / WORLD_H;
  const s = Math.min(sx, sy);
  const ox = (view.cssW - WORLD_W * s) / 2;
  const oy = view.cssH - padBot;
  return { x: ox + x * s, y: oy - y * s };
}

function scaleOf(view: View): number {
  const padX = 10;
  const padTop = 16;
  const padBot = 22;
  const sx = (view.cssW - padX * 2) / WORLD_W;
  const sy = (view.cssH - padTop - padBot) / WORLD_H;
  return Math.min(sx, sy);
}

function strokeLimb(
  ctx: CanvasRenderingContext2D,
  a: { x: number; y: number },
  b: { x: number; y: number },
  w: number,
): void {
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, view: View, s: number): void {
  const origin = worldToScreen(p.x, p.y, view);
  const j = jointsFor(p);
  const limbs = solveLimbs(j, p.facing);
  const visitor = p.id === VISITOR;
  const fill = visitor ? COLORS.clay : p.side === 0 ? COLORS.mate : COLORS.opp;
  const ink = visitor ? COLORS.clayDeep : p.side === 0 ? COLORS.ink : COLORS.oppDeep;

  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.fillStyle = 'rgba(17,17,17,0.10)';
  ctx.beginPath();
  ctx.ellipse(0, 2.2, 18 * s, 3.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = view.cssW < 430 ? 1.82 : 1.38;
  ctx.scale(s * body, -s * body);
  ctx.strokeStyle = ink;
  ctx.fillStyle = fill;

  strokeLimb(ctx, limbs.hip, limbs.lKnee, 5.6);
  strokeLimb(ctx, limbs.lKnee, limbs.lFoot, 5.0);
  strokeLimb(ctx, limbs.hip, limbs.rKnee, 5.6);
  strokeLimb(ctx, limbs.rKnee, limbs.rFoot, 5.0);
  strokeLimb(ctx, limbs.neck, limbs.lElbow, 4.8);
  strokeLimb(ctx, limbs.lElbow, limbs.lHand, 4.1);

  ctx.beginPath();
  ctx.moveTo(limbs.hip.x, limbs.hip.y);
  ctx.lineTo(limbs.neck.x, limbs.neck.y);
  ctx.lineWidth = 10.2;
  ctx.strokeStyle = fill;
  ctx.stroke();
  ctx.lineWidth = 10.2;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.16;
  ctx.stroke();
  ctx.globalAlpha = 1;

  strokeLimb(ctx, limbs.neck, limbs.rElbow, 4.8);
  strokeLimb(ctx, limbs.rElbow, limbs.rHand, 4.1);

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(limbs.head.x, limbs.head.y, 7.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  if (visitor) {
    ctx.strokeStyle = COLORS.paper;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(limbs.head.x, limbs.head.y, 7.4, 0.4, 2.2);
    ctx.stroke();
    ctx.fillStyle = COLORS.clayDeep;
    ctx.fillRect(limbs.hip.x - 5.2, limbs.hip.y + 7.5, 10.4, 2.3);
  }

  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, snap: Snapshot, view: View, s: number): void {
  const ball = snap.ball;
  const p = worldToScreen(ball.x, ball.y, view);
  const floor = worldToScreen(ball.x, 0, view);
  const height = clamp(ball.y / 180, 0, 1);
  const shadowR = lerp(11, 5.5, height) * s;
  ctx.fillStyle = COLORS.shadow;
  ctx.globalAlpha = lerp(0.28, 0.1, height);
  ctx.beginPath();
  ctx.ellipse(floor.x, floor.y + 1, shadowR, shadowR * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (snap.trailOn && snap.trail.length > 1 && !view.reducedMotion) {
    ctx.strokeStyle = COLORS.clay;
    ctx.lineCap = 'round';
    for (let i = 1; i < snap.trail.length; i++) {
      const a = worldToScreen(snap.trail[i - 1].x, snap.trail[i - 1].y, view);
      const b = worldToScreen(snap.trail[i].x, snap.trail[i].y, view);
      ctx.globalAlpha = (i / snap.trail.length) * 0.35;
      ctx.lineWidth = lerp(1, 3.2, i / snap.trail.length) * s * 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const squash = ball.squash;
  const rx = BALL_R * s * (1 + squash * 0.28);
  const ry = BALL_R * s * (1 - squash * 0.22);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ball.rot);
  ctx.scale(rx / (BALL_R * s), ry / (BALL_R * s));
  ctx.fillStyle = COLORS.ball;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.clayDeep;
  ctx.lineWidth = Math.max(1, 1.1 * s);
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = Math.max(0.8, 0.9 * s);
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * s * 0.72, -0.8, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * s * 0.72, 2.2, 3.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-BALL_R * s * 0.15, -BALL_R * s);
  ctx.quadraticCurveTo(BALL_R * s * 0.2, 0, -BALL_R * s * 0.1, BALL_R * s);
  ctx.stroke();
  ctx.restore();
}

function drawNet(ctx: CanvasRenderingContext2D, snap: Snapshot, view: View, s: number): void {
  const top = worldToScreen(NET_X, NET_H, view);
  const bot = worldToScreen(NET_X, 0, view);
  const ripple = view.reducedMotion || snap.netRipple < 0.04 ? 0 : snap.netRipple;
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = Math.max(1.4, 1.8 * s);
  ctx.beginPath();
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = lerp(top.y, bot.y, t);
    const worldY = lerp(NET_H, 0, t);
    const wave =
      ripple * Math.sin((worldY - snap.netRippleX) * 0.18) * Math.exp(-Math.abs(worldY - snap.netRippleX) * 0.04) * 6 * s;
    const x = top.x + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(17,17,17,0.18)';
  ctx.lineWidth = Math.max(0.6, 0.7 * s);
  for (let i = 1; i < 8; i++) {
    const y = lerp(top.y, bot.y, i / 8);
    ctx.beginPath();
    ctx.moveTo(top.x - 6 * s, y);
    ctx.lineTo(top.x + 6 * s, y);
    ctx.stroke();
  }

  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(top.x - 3.2 * s, top.y - 2 * s, 6.4 * s, 4 * s);
}

export function drawCourt(ctx: CanvasRenderingContext2D, snap: Snapshot, view: View): void {
  const { cssW, cssH } = view;
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, cssW, cssH);

  const shake = view.reducedMotion ? 0 : snap.shake;
  if (shake > 0) {
    ctx.save();
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake * 0.6);
  }

  const s = scaleOf(view);
  const left = worldToScreen(COURT_L, 0, view);
  const right = worldToScreen(COURT_R, 0, view);
  const net = worldToScreen(NET_X, 0, view);

  ctx.fillStyle = COLORS.sand;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(left.x, left.y - 3, right.x - left.x, 8);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();

  ctx.strokeStyle = COLORS.rule;
  ctx.beginPath();
  ctx.moveTo(net.x, net.y);
  ctx.lineTo(net.x, net.y + 7);
  ctx.stroke();

  drawNet(ctx, snap, view, s);

  const order = [...snap.players].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const p of order) drawPlayer(ctx, p, view, s);
  drawBall(ctx, snap, view, s);

  if (snap.floorFlash > 0) {
    ctx.fillStyle = COLORS.clay;
    ctx.globalAlpha = snap.floorFlash * 0.12;
    ctx.fillRect(0, left.y - 2, cssW, 6);
    ctx.globalAlpha = 1;
  }

  if (shake > 0) ctx.restore();
}

export function resizeCanvas(canvas: HTMLCanvasElement, view: View): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  view.dpr = dpr;
  const rect = canvas.getBoundingClientRect();
  view.cssW = Math.max(1, rect.width);
  view.cssH = Math.max(1, rect.height);
  canvas.width = Math.round(view.cssW * dpr);
  canvas.height = Math.round(view.cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
