import {
  BALL_R,
  COLORS,
  COURT_L,
  COURT_R,
  FIGURE_SCALE,
  NET_H,
  NET_X,
  VIEW_L,
  VIEW_R,
  VIEW_TOP,
  VISITOR,
} from './constants';
import { jointsFor, reachWristTo, solveLimbs } from './poses';
import type { Player, Snapshot } from './sim';
import { clamp, lerp } from './math';

export type View = {
  cssW: number;
  cssH: number;
  dpr: number;
  reducedMotion: boolean;
};

const VIEW_W = VIEW_R - VIEW_L;

function pads(view: View): { padX: number; padTop: number; padBot: number } {
  return { padX: 8, padTop: 8, padBot: 14 };
}

export function worldToScreen(x: number, y: number, view: View): { x: number; y: number } {
  const { padX, padTop, padBot } = pads(view);
  const sx = (view.cssW - padX * 2) / VIEW_W;
  const sy = (view.cssH - padTop - padBot) / VIEW_TOP;
  const s = Math.min(sx, sy);
  const ox = (view.cssW - VIEW_W * s) / 2;
  const oy = view.cssH - padBot;
  return { x: ox + (x - VIEW_L) * s, y: oy - y * s };
}

export function screenToWorldX(view: View, clientX: number, canvasLeft: number): number {
  const { padX, padTop, padBot } = pads(view);
  const sx = (view.cssW - padX * 2) / VIEW_W;
  const sy = (view.cssH - padTop - padBot) / VIEW_TOP;
  const s = Math.min(sx, sy);
  const ox = (view.cssW - VIEW_W * s) / 2;
  return VIEW_L + (clientX - canvasLeft - ox) / s;
}

function scaleOf(view: View): number {
  const { padX, padTop, padBot } = pads(view);
  const sx = (view.cssW - padX * 2) / VIEW_W;
  const sy = (view.cssH - padTop - padBot) / VIEW_TOP;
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

function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, ball: Snapshot['ball'], view: View, s: number): void {
  const origin = worldToScreen(p.x, p.y, view);
  const j = jointsFor(p);
  let limbs = solveLimbs(j, p.facing);
  if (p.contactW > 0.05) {
    const localX = ((ball.x - p.x) / FIGURE_SCALE) * p.facing;
    const localY = (ball.y - p.y) / FIGURE_SCALE;
    limbs = reachWristTo(limbs, localX, localY, p.contactW);
  }
  const visitor = p.id === VISITOR;
  const fill = visitor ? COLORS.clay : p.side === 0 ? COLORS.mate : COLORS.opp;
  const ink = visitor ? COLORS.clayDeep : p.side === 0 ? COLORS.ink : COLORS.oppDeep;

  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const air = clamp(p.y / 90, 0, 1);
  ctx.fillStyle = 'rgba(17,17,17,0.10)';
  ctx.beginPath();
  ctx.ellipse(0, 2.2, lerp(18, 11, air) * s, lerp(3.6, 2.2, air) * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(s * FIGURE_SCALE, -s * FIGURE_SCALE);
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
  const shadowR = lerp(13, 6, height) * s;
  ctx.fillStyle = COLORS.shadow;
  ctx.globalAlpha = lerp(0.28, 0.1, height);
  ctx.beginPath();
  ctx.ellipse(floor.x, floor.y + 1, shadowR, shadowR * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (ball.y > VIEW_TOP - 4) {
    const mark = worldToScreen(ball.x, VIEW_TOP - 6, view);
    ctx.fillStyle = COLORS.clay;
    ctx.beginPath();
    ctx.moveTo(mark.x, mark.y - 5);
    ctx.lineTo(mark.x + 4, mark.y + 2);
    ctx.lineTo(mark.x - 4, mark.y + 2);
    ctx.closePath();
    ctx.fill();
  }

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

  const squash = clamp(ball.squash, 0, 1);
  const rx = BALL_R * s * lerp(1, 1.14, squash);
  const ry = BALL_R * s * lerp(1, 0.88, squash);
  const r = BALL_R * s;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ball.rot);
  ctx.scale(rx / r, ry / r);

  ctx.fillStyle = COLORS.ball;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = COLORS.clay;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(r * 0.15, -r * 0.55, r * 0.92, -r * 0.28);
  ctx.quadraticCurveTo(r * 0.55, r * 0.1, 0, 0);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = COLORS.ballInk;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.42, -r * 0.2, r * 0.18, r);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.86, -r * 0.5);
  ctx.quadraticCurveTo(-r * 0.1, -r * 0.05, r * 0.78, r * 0.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, r * 0.7);
  ctx.quadraticCurveTo(r * 0.05, r * 0.12, r * 0.62, -r * 0.78);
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

  const kick = view.reducedMotion ? 0 : snap.kick;
  if (kick > 0) {
    ctx.save();
    ctx.translate(0, 2 * kick);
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
  for (const p of order) drawPlayer(ctx, p, snap.ball, view, s);
  drawBall(ctx, snap, view, s);

  if (snap.floorFlash > 0) {
    ctx.fillStyle = COLORS.clay;
    ctx.globalAlpha = snap.floorFlash * 0.12;
    ctx.fillRect(0, left.y - 2, cssW, 6);
    ctx.globalAlpha = 1;
  }

  if (kick > 0) ctx.restore();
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
