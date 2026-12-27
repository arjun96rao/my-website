import {
  ANATOMY,
  blendPose,
  computeTargetPose,
  createInitialPose,
  solveSkeleton,
  type PoseTargets,
} from './poses';
import { WORLD, type PlayerState, type RenderSnapshot, type SimState } from './types';

interface Palette {
  paper: string;
  floorTint: string;
  floorLine: string;
  tickLine: string;
  netPost: string;
  netMesh: string;
  netTapeFill: string;
  netTapeInk: string;
  ink: string;
  quiet: string;
  visitorJersey: string;
  visitorAccent: string;
  mateJersey: string;
  oppAJersey: string;
  oppBJersey: string;
  ballFill: string;
  ballAccent: string;
  trailColor: string;
}

const PALETTE: Palette = {
  paper: '#ffffff',
  floorTint: '#f9f7f3',
  floorLine: '#cec8bf',
  tickLine: '#dfd9d0',
  netPost: '#242220',
  netMesh: '#bbb5ac',
  netTapeFill: '#ffffff',
  netTapeInk: '#1b1a18',
  ink: '#1a1918',
  quiet: '#6a6a6a',
  // Warm athletic accents for your team, restrained neutral slate for opponents
  visitorJersey: '#c84b31', // Burnt terracotta — unmistakable "You"
  visitorAccent: '#e87758',
  mateJersey: '#d6973c', // Warm ochre — harmonious partner
  oppAJersey: '#555a61', // Cool slate ink
  oppBJersey: '#737982', // Lighter cool slate
  ballFill: '#fffdf8',
  ballAccent: '#df7b57',
  trailColor: '#c84b31',
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// Draw a smooth tapered organic limb capsule from (x1, y1) radius r1 to (x2, y2) radius r2
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  color: string,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x1, y1, r1, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const angle = Math.atan2(dy, dx);
  const diff = clamp((r1 - r2) / len, -0.95, 0.95);
  const spread = Math.acos(diff);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x1, y1, r1, angle - spread, angle + spread, true);
  ctx.arc(x2, y2, r2, angle + spread, angle - spread, true);
  ctx.closePath();
  ctx.fill();
}

export class VolleyballRenderer {
  private poses: [PoseTargets, PoseTargets, PoseTargets, PoseTargets] = [
    createInitialPose(),
    createInitialPose(),
    createInitialPose(),
    createInitialPose(),
  ];

  private width = 640;
  private height = 400;
  private dpr = 1;

  public resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.width = Math.max(1, cssWidth);
    this.height = Math.max(1, cssHeight);
    this.dpr = clamp(dpr, 1, 2.5);
  }

  public getWorldXFromCanvasX(canvasX: number): number {
    const worldW = WORLD.MAX_X - WORLD.MIN_X;
    const scale = this.width / worldW;
    return canvasX / scale + WORLD.MIN_X;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    prev: RenderSnapshot,
    curr: RenderSnapshot,
    alpha: number,
    frameDt: number,
    reducedMotion: boolean,
  ): void {
    const W = this.width;
    const H = this.height;
    const worldW = WORLD.MAX_X - WORLD.MIN_X;
    const scale = W / worldW;
    const floorPxY = H - WORLD.FLOOR_MARGIN * scale;

    const toPxX = (wx: number): number => (wx - WORLD.MIN_X) * scale;
    const toPxY = (wy: number): number => floorPxY - wy * scale;

    // Update smooth pose blending for all 4 players
    for (let i = 0; i < 4; i++) {
      const target = computeTargetPose(state.players[i], state);
      blendPose(this.poses[i], target, state.players[i].action, Math.min(frameDt, 0.05));
    }

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Paper background
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, W, H);

    // Whisper-subtle micro-camera nudge on clean spike (off in reduced motion)
    if (!reducedMotion && state.shakeTimer > 0) {
      ctx.translate(state.shakeX * scale, state.shakeY * scale);
    }

    // 1. Court floor band & crisp court markings
    this.drawCourt(ctx, W, H, floorPxY, scale, toPxX, state);

    // 2. Ground shadows (players + vital ball height shadow!)
    const ballX = lerp(prev.ballX, curr.ballX, alpha);
    const ballY = lerp(prev.ballY, curr.ballY, alpha);
    const ballAngle = lerp(prev.ballAngle, curr.ballAngle, alpha);

    this.drawShadows(ctx, state, prev, curr, alpha, ballX, ballY, floorPxY, scale, toPxX);

    // 3. Dust specks (dives / landings / floor bounce — skipped in reduced motion)
    if (!reducedMotion) {
      this.drawDust(ctx, state, scale, toPxX, toPxY);
    }

    // 4. Articulated players (teammate & back opponent first, visitor slightly crisper on top)
    const drawOrder = [1, 3, 2, 0] as const;
    for (const i of drawOrder) {
      const px = lerp(prev.players[i].x, curr.players[i].x, alpha);
      const py = lerp(prev.players[i].y, curr.players[i].y, alpha);
      this.drawPlayer(ctx, state.players[i], this.poses[i], px, py, scale, toPxX, toPxY);
    }

    // 5. Elastic spring-wave net
    this.drawNet(ctx, prev.netNodes, curr.netNodes, alpha, scale, toPxX, toPxY, reducedMotion);

    // 6. Clean spike air trail & impact bursts (skipped in reduced motion)
    if (!reducedMotion) {
      this.drawSpikeTrail(ctx, state, scale, toPxX, toPxY);
      this.drawImpactBursts(ctx, state, scale, toPxX, toPxY);
    }

    // 7. Volleyball (with spin seams + squash & stretch!)
    this.drawBall(ctx, state, ballX, ballY, ballAngle, scale, toPxX, toPxY, reducedMotion);

    // 8. Whisper-quiet rally counter (only once a rally has active exchanges)
    this.drawQuietHud(ctx, W, state);

    ctx.restore();
  }

  private drawCourt(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    floorPxY: number,
    scale: number,
    toPxX: (wx: number) => number,
    state: SimState,
  ): void {
    // Subtle warm paper strip below baseline to ground the court
    ctx.fillStyle = PALETTE.floorTint;
    ctx.fillRect(0, floorPxY, W, H - floorPxY);

    // Hairline court baseline
    ctx.strokeStyle = PALETTE.floorLine;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, floorPxY);
    ctx.lineTo(W, floorPxY);
    ctx.stroke();

    // Endlines (±4.9m) and 3m attack lines (±1.85m) as quiet architectural ticks
    const tickY1 = floorPxY;
    const tickY2 = floorPxY + Math.max(6, scale * 0.14);
    const endTickY2 = floorPxY + Math.max(9, scale * 0.2);

    ctx.strokeStyle = PALETTE.floorLine;
    ctx.lineWidth = 1.5;
    for (const ex of [-WORLD.COURT_HALF_W, WORLD.COURT_HALF_W]) {
      const x = toPxX(ex);
      ctx.beginPath();
      ctx.moveTo(x, tickY1);
      ctx.lineTo(x, endTickY2);
      ctx.stroke();
    }

    ctx.strokeStyle = PALETTE.tickLine;
    ctx.lineWidth = 1;
    for (const ax of [-WORLD.ATTACK_LINE_X, WORLD.ATTACK_LINE_X]) {
      const x = toPxX(ax);
      ctx.beginPath();
      ctx.moveTo(x, tickY1);
      ctx.lineTo(x, tickY2);
      ctx.stroke();
    }

    // Whisper-quiet 3-touch cadence dots tucked below each court half
    const dotY = floorPxY + Math.max(13, scale * 0.25);
    const dotR = clamp(scale * 0.048, 2.2, 3.2);
    const dotGap = dotR * 3.4;

    const drawSideDots = (centerX: number, active: boolean, count: number, accent: string) => {
      for (let i = 0; i < 3; i++) {
        const cx = centerX + (i - 1) * dotGap;
        const filled = active && i < count;
        ctx.beginPath();
        ctx.arc(cx, dotY, dotR, 0, Math.PI * 2);
        if (filled) {
          ctx.fillStyle = accent;
          ctx.fill();
        } else {
          ctx.strokeStyle = '#d4cec6';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    };

    const inPlay = state.phase === 'play';
    drawSideDots(
      toPxX(-2.45),
      inPlay && state.activeSide === 'left',
      state.sideTouches,
      PALETTE.visitorJersey,
    );
    drawSideDots(
      toPxX(2.45),
      inPlay && state.activeSide === 'right',
      state.sideTouches,
      '#686d75',
    );
  }

  private drawShadows(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    prev: RenderSnapshot,
    curr: RenderSnapshot,
    alpha: number,
    ballX: number,
    ballY: number,
    floorPxY: number,
    scale: number,
    toPxX: (wx: number) => number,
  ): void {
    // Player floor shadows
    for (let i = 0; i < 4; i++) {
      const p = state.players[i];
      const px = lerp(prev.players[i].x, curr.players[i].x, alpha);
      const py = lerp(prev.players[i].y, curr.players[i].y, alpha);
      const heightFactor = clamp(1 / (1 + py * 0.65), 0.35, 1);
      const isDive = p.action === 'dive';
      const rx = (isDive ? 0.56 : 0.34) * heightFactor * scale;
      const ry = 0.055 * heightFactor * scale;

      ctx.fillStyle = `rgba(26, 25, 24, ${(0.12 * heightFactor).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(toPxX(px), floorPxY + 1.5, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle terracotta marker tick right beneath visitor's feet so "You" is always instant
      if (p.id === 'player') {
        const markerY = floorPxY + Math.max(5.5, scale * 0.11);
        const mx = toPxX(px);
        ctx.fillStyle = PALETTE.visitorJersey;
        ctx.beginPath();
        ctx.moveTo(mx, markerY - 2.6);
        ctx.lineTo(mx + 3.4, markerY + 2.2);
        ctx.lineTo(mx - 3.4, markerY + 2.2);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ball height-readable court shadow (vital for reading trajectory & landing!)
    const h = Math.max(0, ballY - WORLD.BALL_RADIUS);
    const heightScale = clamp(1 / (1 + h * 0.34), 0.24, 1);
    const shadowAlpha = clamp(0.28 * heightScale, 0.055, 0.28);
    const brx = WORLD.BALL_RADIUS * 1.18 * heightScale * scale;
    const bry = WORLD.BALL_RADIUS * 0.26 * heightScale * scale;

    ctx.fillStyle = `rgba(26, 25, 24, ${shadowAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(toPxX(ballX), floorPxY + 1.5, brx, bry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    pose: PoseTargets,
    wx: number,
    wy: number,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
  ): void {
    const sk = solveSkeleton(wx, wy, p.facing, pose);

    const pt = (v: { x: number; y: number }) => ({
      x: toPxX(v.x),
      y: toPxY(v.y),
    });

    const hip = pt(sk.hip);
    const sh = pt(sk.shoulder);
    const head = pt(sk.head);
    const kneeF = pt(sk.kneeF);
    const footF = pt(sk.footF);
    const kneeB = pt(sk.kneeB);
    const footB = pt(sk.footB);
    const elbowF = pt(sk.elbowF);
    const handF = pt(sk.handF);
    const elbowB = pt(sk.elbowB);
    const handB = pt(sk.handB);

    const isVisitor = p.id === 'player';
    const isMate = p.id === 'teammate';
    const jersey = isVisitor
      ? PALETTE.visitorJersey
      : isMate
        ? PALETTE.mateJersey
        : p.role === 'opponent_front'
          ? PALETTE.oppAJersey
          : PALETTE.oppBJersey;

    const frontInk = p.side === 'left' ? '#211f1d' : '#373c43';
    const backInk = p.side === 'left' ? '#57524e' : '#656b74';
    const shortsColor = p.side === 'left' ? '#23201e' : '#3a3f47';

    const thighR1 = scale * 0.082;
    const kneeR = scale * 0.056;
    const ankleR = scale * 0.04;
    const upperArmR = scale * 0.06;
    const elbowR = scale * 0.045;
    const wristR = scale * 0.036;

    // 1. Back leg & back arm (muted ink for crisp 2.5D depth)
    drawTaperedLimb(ctx, hip.x, hip.y, kneeB.x, kneeB.y, thighR1, kneeR, backInk);
    drawTaperedLimb(ctx, kneeB.x, kneeB.y, footB.x, footB.y, kneeR, ankleR, backInk);
    this.drawShoe(ctx, footB.x, footB.y, p.facing, scale, backInk);

    drawTaperedLimb(ctx, sh.x, sh.y, elbowB.x, elbowB.y, upperArmR, elbowR, backInk);
    drawTaperedLimb(ctx, elbowB.x, elbowB.y, handB.x, handB.y, elbowR, wristR, backInk);
    this.drawHand(ctx, handB.x, handB.y, wristR * 1.12, backInk);

    // 2. Sculpted Athletic Torso (Jersey + Shorts hip cap)
    this.drawTorso(ctx, hip, sh, p.facing, scale, jersey, shortsColor, isVisitor);

    // 3. Head with subtle directional silhouette cue so gaze/glance reads clearly
    const headR = ANATOMY.HEAD_R * scale;
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(-sk.headTilt * 0.55 * p.facing);

    ctx.fillStyle = frontInk;
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle directional profile / athletic hair cue
    if (isVisitor) {
      // Crisp terracotta athletic headband + short trailing tie
      ctx.strokeStyle = PALETTE.visitorJersey;
      ctx.lineWidth = Math.max(1.8, scale * 0.044);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-headR * 0.9, -headR * 0.24);
      ctx.lineTo(headR * 0.9, -headR * 0.24);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.3, scale * 0.03);
      ctx.beginPath();
      ctx.moveTo(-headR * 0.88 * p.facing, -headR * 0.24);
      ctx.lineTo(-headR * 1.42 * p.facing, -headR * 0.04);
      ctx.stroke();
    } else if (isMate) {
      // Compact athletic ponytail tuft on back of head (clearly distinguishes partner!)
      ctx.fillStyle = frontInk;
      ctx.beginPath();
      ctx.ellipse(-headR * 1.12 * p.facing, -headR * 0.08, headR * 0.42, headR * 0.24, -0.35 * p.facing, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.mateJersey;
      ctx.lineWidth = Math.max(1.4, scale * 0.032);
      ctx.beginPath();
      ctx.moveTo(-headR * 0.85 * p.facing, -headR * 0.22);
      ctx.lineTo(-headR * 0.85 * p.facing, headR * 0.08);
      ctx.stroke();
    } else {
      // Subtle swept hair silhouette on opponents
      ctx.fillStyle = frontInk;
      ctx.beginPath();
      ctx.ellipse(-headR * 0.35 * p.facing, -headR * 0.78, headR * 0.58, headR * 0.28, -0.25 * p.facing, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 4. Front leg
    drawTaperedLimb(ctx, hip.x, hip.y, kneeF.x, kneeF.y, thighR1, kneeR, frontInk);
    drawTaperedLimb(ctx, kneeF.x, kneeF.y, footF.x, footF.y, kneeR, ankleR, frontInk);
    this.drawShoe(ctx, footF.x, footF.y, p.facing, scale, isVisitor ? PALETTE.visitorJersey : frontInk);

    // 5. Front arm with jersey short-sleeve cap so jersey color pops cleanly
    const sleeveEnd = {
      x: lerp(sh.x, elbowF.x, 0.44),
      y: lerp(sh.y, elbowF.y, 0.44),
    };
    drawTaperedLimb(ctx, sleeveEnd.x, sleeveEnd.y, elbowF.x, elbowF.y, upperArmR * 0.88, elbowR, frontInk);
    drawTaperedLimb(ctx, elbowF.x, elbowF.y, handF.x, handF.y, elbowR, wristR, frontInk);
    drawTaperedLimb(ctx, sh.x, sh.y, sleeveEnd.x, sleeveEnd.y, upperArmR * 1.15, upperArmR * 0.96, jersey);
    this.drawHand(ctx, handF.x, handF.y, wristR * 1.18, frontInk);
  }

  private drawTorso(
    ctx: CanvasRenderingContext2D,
    hip: { x: number; y: number },
    sh: { x: number; y: number },
    facing: 1 | -1,
    scale: number,
    jerseyColor: string,
    shortsColor: string,
    isVisitor: boolean,
  ): void {
    const dx = sh.x - hip.x;
    const dy = sh.y - hip.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;

    const ux = dx / len;
    const uy = dy / len;
    // Perpendicular pointing "front" of chest
    const nx = -uy * facing;
    const ny = ux * facing;

    const hipHalf = scale * 0.092;
    const waistHalf = scale * 0.1;
    const chestFront = scale * 0.145;
    const chestBack = scale * 0.11;

    // Sleek sculpted shorts joining hips seamlessly to jersey waist
    const waistX = hip.x + dx * 0.22;
    const waistY = hip.y + dy * 0.22;

    ctx.fillStyle = shortsColor;
    ctx.beginPath();
    ctx.moveTo(hip.x - nx * hipHalf, hip.y - ny * hipHalf);
    ctx.lineTo(hip.x + nx * hipHalf, hip.y + ny * hipHalf);
    ctx.lineTo(waistX + nx * waistHalf, waistY + ny * waistHalf);
    ctx.lineTo(waistX - nx * waistHalf, waistY - ny * waistHalf);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hip.x, hip.y, hipHalf * 0.96, 0, Math.PI * 2);
    ctx.fill();

    // Jersey torso polygon with athletic V-taper
    ctx.fillStyle = jerseyColor;
    ctx.beginPath();
    ctx.moveTo(waistX - nx * waistHalf, waistY - ny * waistHalf);
    ctx.lineTo(waistX + nx * waistHalf * 1.04, waistY + ny * waistHalf * 1.04);
    ctx.lineTo(sh.x + nx * chestFront, sh.y + ny * chestFront);
    ctx.quadraticCurveTo(
      sh.x + ux * scale * 0.075,
      sh.y + uy * scale * 0.075,
      sh.x - nx * chestBack,
      sh.y - ny * chestBack,
    );
    ctx.closePath();
    ctx.fill();

    // Subtle crisp collar/stripe detail on visitor jersey
    if (isVisitor) {
      const bandX = hip.x + dx * 0.62;
      const bandY = hip.y + dy * 0.62;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = Math.max(1.2, scale * 0.026);
      ctx.beginPath();
      ctx.moveTo(bandX - nx * chestBack * 0.92, bandY - ny * chestBack * 0.92);
      ctx.lineTo(bandX + nx * chestFront * 0.92, bandY + ny * chestFront * 0.92);
      ctx.stroke();
    }
  }

  private drawShoe(
    ctx: CanvasRenderingContext2D,
    fx: number,
    fy: number,
    facing: 1 | -1,
    scale: number,
    color: string,
  ): void {
    const shoeLen = scale * 0.16;
    const shoeH = scale * 0.055;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(fx + facing * shoeLen * 0.26, fy - shoeH * 0.25, shoeLen * 0.56, shoeH * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHand(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    r: number,
    color: string,
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawNet(
    ctx: CanvasRenderingContext2D,
    prevNodes: number[],
    currNodes: number[],
    alpha: number,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
    reducedMotion: boolean,
  ): void {
    const segs = WORLD.NET_SEGMENTS;
    const baseX = toPxX(WORLD.NET_X);
    const floorY = toPxY(0);
    const topY = toPxY(WORLD.NET_TOP_Y);
    const botY = toPxY(WORLD.NET_BOTTOM_Y);

    // Steel net post (clean minimal upright)
    ctx.strokeStyle = PALETTE.netPost;
    ctx.lineWidth = Math.max(2, scale * 0.055);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, floorY);
    ctx.lineTo(baseX, topY + 2);
    ctx.stroke();

    // Compute animated horizontal wave nodes
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const wy = lerp(WORLD.NET_BOTTOM_Y, WORLD.NET_TOP_Y, frac);
      const disp = reducedMotion ? 0 : lerp(prevNodes[i] ?? 0, currNodes[i] ?? 0, alpha);
      pts.push({ x: toPxX(disp), y: toPxY(wy) });
    }

    // Net mesh ribbon & cross-ticks
    ctx.strokeStyle = PALETTE.netMesh;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();

    // Fine horizontal mesh bars
    const halfMeshW = Math.max(2.5, scale * 0.052);
    ctx.strokeStyle = 'rgba(150, 144, 136, 0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= segs; i++) {
      ctx.beginPath();
      ctx.moveTo(pts[i].x - halfMeshW, pts[i].y);
      ctx.lineTo(pts[i].x + halfMeshW, pts[i].y);
      ctx.stroke();
    }

    // Bottom tape line
    ctx.strokeStyle = '#9c968e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x - halfMeshW, botY);
    ctx.lineTo(pts[0].x + halfMeshW, botY);
    ctx.stroke();

    // Crisp white volleyball top tape with dark ink outline
    const topPt = pts[segs];
    const tapeW = Math.max(5.5, scale * 0.11);
    const tapeH = Math.max(6.5, scale * 0.13);
    ctx.fillStyle = PALETTE.netTapeFill;
    ctx.strokeStyle = PALETTE.netTapeInk;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(topPt.x - tapeW * 0.5, topPt.y - tapeH * 0.45, tapeW, tapeH, 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawSpikeTrail(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
  ): void {
    const trail = state.ball.trail;
    if (trail.length < 3) return;

    // Smooth continuous tapered calligraphic ribbon (no segmented dots!)
    const leftPts: Array<{ x: number; y: number }> = [];
    const rightPts: Array<{ x: number; y: number }> = [];
    const maxHalfW = WORLD.BALL_RADIUS * scale * 0.62;

    for (let i = 0; i < trail.length; i++) {
      const curr = trail[i];
      const prev = trail[Math.max(0, i - 1)];
      const next = trail[Math.min(trail.length - 1, i + 1)];
      const px = toPxX(curr.x);
      const py = toPxY(curr.y);
      const tx = toPxX(next.x) - toPxX(prev.x);
      const ty = toPxY(next.y) - toPxY(prev.y);
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;

      const frac = i / (trail.length - 1);
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const halfW = maxHalfW * Math.pow(frac, 1.35) * life;

      leftPts.push({ x: px + nx * halfW, y: py + ny * halfW });
      rightPts.push({ x: px - nx * halfW, y: py - ny * halfW });
    }

    const head = trail[trail.length - 1];
    const tail = trail[0];
    const grad = ctx.createLinearGradient(
      toPxX(tail.x),
      toPxY(tail.y),
      toPxX(head.x),
      toPxY(head.y),
    );
    grad.addColorStop(0, 'rgba(200, 75, 49, 0)');
    grad.addColorStop(0.55, 'rgba(200, 75, 49, 0.14)');
    grad.addColorStop(1, 'rgba(200, 75, 49, 0.34)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawImpactBursts(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
  ): void {
    for (const b of state.bursts) {
      const u = b.age / b.maxAge;
      const fade = 1 - u;
      const bx = toPxX(b.x);
      const by = toPxY(b.y);
      const inner = (0.24 + u * 0.36) * scale;
      const outer = (0.42 + u * 0.65) * scale;

      ctx.strokeStyle = `rgba(200, 75, 49, ${(0.72 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, 2.2 * fade);
      ctx.lineCap = 'round';

      const rays = 5;
      for (let r = 0; r < rays; r++) {
        const ang = -b.angle + (r - (rays - 1) * 0.5) * 0.42 + Math.PI;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(ang) * inner, by + Math.sin(ang) * inner);
        ctx.lineTo(bx + Math.cos(ang) * outer, by + Math.sin(ang) * outer);
        ctx.stroke();
      }
    }
  }

  private drawDust(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
  ): void {
    for (const d of state.dust) {
      const fade = 1 - d.age / d.maxAge;
      ctx.fillStyle = `rgba(110, 102, 94, ${(0.34 * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(toPxX(d.x), toPxY(d.y), d.size * (0.65 + 0.35 * fade), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawBall(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    bx: number,
    by: number,
    angle: number,
    scale: number,
    toPxX: (x: number) => number,
    toPxY: (y: number) => number,
    reducedMotion: boolean,
  ): void {
    const px = toPxX(bx);
    const py = toPxY(by);
    const r = WORLD.BALL_RADIUS * scale;

    ctx.save();
    ctx.translate(px, py);

    // Squash & stretch along contact axis
    const sq = reducedMotion ? 0 : clamp(state.ball.squash, -0.22, 0.34);
    if (Math.abs(sq) > 0.005) {
      const canvasAng = -state.ball.squashAngle;
      ctx.rotate(canvasAng);
      ctx.scale(1 - sq * 0.55, 1 + sq * 0.65);
      ctx.rotate(-canvasAng);
    }

    // Rotate by real spin angle
    ctx.rotate(angle);

    // Clip to volleyball sphere
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.ballFill;
    ctx.fill();

    ctx.save();
    ctx.clip();

    // Warm accent panel (makes spin immediately readable even at 390px!)
    ctx.fillStyle = PALETTE.ballAccent;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 1.05, -0.45, 1.55);
    ctx.closePath();
    ctx.fill();

    // Classic 3-seam curved volleyball panels
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = Math.max(1.1, r * 0.11);
    for (let s = 0; s < 3; s++) {
      ctx.save();
      ctx.rotate((s * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.58, -r * 0.25, r * 1.02, -r * 0.45);
      ctx.stroke();

      // Secondary inner seam curve
      ctx.lineWidth = Math.max(0.85, r * 0.075);
      ctx.beginPath();
      ctx.moveTo(r * 0.35, r * 0.18);
      ctx.quadraticCurveTo(r * 0.72, r * 0.12, r * 0.95, r * 0.48);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Crisp outer contour
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = Math.max(1.3, r * 0.13);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawQuietHud(
    ctx: CanvasRenderingContext2D,
    W: number,
    state: SimState,
  ): void {
    // Whisper-quiet rally crossing count only during active rallies (no scoreboard, no banners!)
    if (state.rallyCrossings > 0 && state.phase === 'play') {
      ctx.save();
      ctx.font = '500 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = PALETTE.quiet;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(`${state.rallyCrossings}`, W - 12, 10);
      ctx.restore();
    }
  }
}
