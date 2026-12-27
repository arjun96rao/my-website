/* The thread is filament. Flare the cup too far and the layers land on air. */
import {
  INK, PAPER, QUIET, RULE, Spring, asleep, clamp, cubic, handle, head, label, smooth, stroke,
  type Pt, type Scene,
} from './core';

const STEM = 9, FLARE = 13, LAYERS = STEM + FLARE;
const MAX = 62, SAFE = 45;
const ORANGE = '#e8632b', GLOSS = '#f58d5c', HOT = '#ffd3ad';

export function print(): Scene {
  let angle = 24, laid = 0, spool = 0, touched = false;
  const tilt = new Spring(24, 300, 20);
  const park = new Spring(0, 200, 15);
  let cx = 0, base = 0, lh = 8, w0 = 34;
  let reel: Pt = [0, 0];

  const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
  const half = (i: number) => w0 + Math.max(0, i - STEM + 1) * lh * tan(tilt.x);
  const rimY = () => base - (LAYERS - 1) * lh;

  /* One continuous zigzag, bottom to top, up to the layer count q. It only changes
     when q or the flare does, so the last one is kept. */
  let plastic: Pt[] = [], rows: number[] = [], madeQ = -1, madeTilt = -1;
  function bead(q: number): Pt[] {
    if (q === madeQ && tilt.x === madeTilt) return plastic;
    madeQ = q; madeTilt = tilt.x; rows = [];
    const out: Pt[] = plastic = [], bad = clamp((tilt.x - SAFE) / (MAX - SAFE), 0, 1.1);
    for (let i = 0; i < Math.min(LAYERS, Math.ceil(q)); i++) {
      const w = half(i), y = base - i * lh, dir = i % 2 ? -1 : 1;
      const n = Math.max(6, Math.round(w / 2.5)), part = Math.min(1, q - i);
      const flared = Math.max(0, i - STEM + 1) / FLARE;
      rows.push(out.length);
      const age = 1 - Math.exp(-(q - i) * 0.55);
      for (let j = 0; j <= n * part; j++) {
        const s = (j / n) * 2 - 1, out01 = clamp((Math.abs(s) * w - w0) / (w - w0 + 0.01));
        const sag = bad * flared * age * out01, loop = i * 2.1 + (Math.abs(s) * w) / (lh * 1.25);
        out.push([
          cx + dir * s * w + Math.cos(loop) * sag * lh * 1.9,
          Math.min(base + lh * 0.2, y + sag * out01 * lh * 11 + Math.sin(loop) * sag * lh * 1.7),
        ]);
      }
    }
    return out;
  }
  function tip(q: number): Pt {
    const i = clamp(Math.ceil(q) - 1, 0, LAYERS - 1), dir = i % 2 ? -1 : 1;
    return [cx + dir * (clamp(q - i) * 2 - 1) * half(i), base - i * lh];
  }

  const scene: Scene = {
    question: 'Why does the print droop?',
    hint: 'Drag the rim out past 45 degrees.',
    answer: 'Past 45 degrees, every layer lands on air.',
    tint: ORANGE, found: false, strum: false, line: [],
    control: {
      label: 'Overhang angle in degrees', min: 0, max: MAX,
      get: () => angle,
      set: (v) => { angle = v; touched = true; laid = STEM - 1; },
      text: () => `${Math.round(angle)} degrees, ${angle > SAFE ? 'drooping' : 'holding'}`,
    },
    enter(e) {
      angle = 24; tilt.jump(24); park.jump(0);
      laid = 0; touched = false;
      scene.layout(e);
    },
    layout(e) {
      cx = e.W / 2;
      lh = 9.2 * e.u;
      w0 = Math.min(36 * e.u, e.W * 0.08);
      base = e.B - 14;
      madeQ = -1;
      reel = [e.W - 8 - 26 * e.u, 24 + 24 * e.u];
    },
    zone: () => {
      const span = lh * FLARE * tan(MAX);
      return { x: cx + w0 - 24, y: rimY() - 44, w: Math.min(span + 60, cx - w0 + 24), h: FLARE * lh + 60 };
    },
    press(e, x, y) { touched = true; scene.drag!(e, x, y); },
    drag(_e, x) {
      angle = clamp((Math.atan((x - cx - w0) / (FLARE * lh)) * 180) / Math.PI, 0, MAX);
    },
    release() { laid = Math.min(laid, STEM - 1); },
    anchor: () => [reel[0], reel[1]],
    step(e, dt) {
      tilt.to = angle;
      if (e.still) { tilt.jump(angle); park.jump(1); laid = LAYERS; }
      if (angle > SAFE + 3 && laid > STEM + 7) scene.found = true;
      if (e.still) return;
      tilt.step(dt);
      park.to = laid < LAYERS ? 0 : 1;
      park.step(dt);
      if (laid < LAYERS) {
        laid = Math.min(LAYERS, laid + dt * 6.4);
        spool += dt * 3.4;
      }
    },
    settled: (e) => laid >= LAYERS && tilt.calm && park.calm && (touched || asleep(e)),
    draw(e, r) {
      const { ctx, u } = e;
      /* Pulling the thread sucks the print back up, layer by layer. */
      const feed = clamp(r / 0.16), q = laid * smooth((r - 0.14) / 0.86), seen = clamp((r - 0.4) / 0.6);
      const rim = cx + half(LAYERS - 1), top = rimY(), neck = base - (STEM - 1) * lh, safe = FLARE * lh;

      ctx.globalAlpha = seen;
      stroke(ctx, [[cx - w0 * 2.4, base + lh * 0.6], [cx + w0 * 2.4, base + lh * 0.6]], INK, 2);
      ctx.setLineDash([3, 5]);
      stroke(ctx, [[cx + w0, neck], [cx + w0 + safe, neck - safe]], RULE, 1.5);
      stroke(ctx, [[cx - w0, neck], [cx - w0 - safe, neck - safe]], RULE, 1.5);
      stroke(ctx, [[cx - w0, neck], [2 * cx - rim, top], [rim, top], [cx + w0, neck]], QUIET, 1.2);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      const pts = bead(q);
      stroke(ctx, pts, ORANGE, lh * 0.82);
      /* A lighter core makes each bead read as round plastic. */
      ctx.save();
      ctx.translate(0, -lh * 0.16);
      stroke(ctx, pts, GLOSS, lh * 0.2);
      ctx.restore();
      /* The newest layer and a half is still hot. It cools once the nozzle lifts away. */
      const heat = clamp(1 - park.x);
      if (heat > 0.01 && pts.length) for (const depth of [1.5, 1, 0.5]) {
        const from = clamp(q - depth, 0, rows.length - 0.01), row = Math.floor(from);
        const end = rows[row + 1] ?? pts.length;
        ctx.globalAlpha = heat * 0.3;
        stroke(ctx, pts.slice(Math.floor(rows[row] + (end - rows[row]) * (from - row))), HOT, lh * 0.6);
      }
      ctx.globalAlpha = 1;

      /* Filament from the spool to the nozzle, then the nozzle itself. */
      const [tx, ty] = tip(q), ny = ty - lh * 0.5 - park.x * 26 * u * clamp(r), k = 0.9 * u;
      const hot = ny - 34 * k, R = 22 * u;
      const from: Pt = [reel[0], reel[1] - R];
      const cable = [from, ...cubic(
        from, [reel[0] - 40 * u, reel[1] - R * 1.6], [tx, Math.max(-20, hot - 70 * u)], [tx, hot], 24,
      )];
      stroke(ctx, head(cable, feed), ORANGE, 2);
      if (feed >= 1) {
        if (park.x > 0.1 && q >= LAYERS) stroke(ctx, [[tx, ny], [tx, ty]], ORANGE, 1.5);
        ctx.beginPath();
        for (const [ox, oy] of [[-3, 0], [3, 0], [9, -10], [9, -16], [14, -16], [14, -34], [-14, -34], [-14, -16], [-9, -16], [-9, -10]]) {
          ctx.lineTo(tx + ox * k, ny + oy * k);
        }
        ctx.closePath();
        ctx.fillStyle = PAPER; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
        stroke(ctx, [[tx - 8 * k, ny - 25 * k], [tx + 8 * k, ny - 25 * k]], INK, 1.5);
      }

      ctx.save();
      ctx.globalAlpha = feed;
      ctx.translate(reel[0], reel[1]);
      ctx.scale(0.6 + 0.4 * feed, 0.6 + 0.4 * feed);
      ctx.rotate(spool + (1 - r) * 9);
      const disc = (radius: number, fill: string) => {
        ctx.beginPath(); ctx.arc(0, 0, radius, 0, 7); ctx.fillStyle = fill; ctx.fill();
      };
      disc(R, ORANGE);
      disc(R * 0.55, PAPER);
      for (let i = 0; i < 3; i++) { ctx.rotate(2.094); stroke(ctx, [[0, 0], [R * 0.55, 0]], INK, 2); }
      ctx.beginPath(); ctx.arc(0, 0, R + 3, 0, 7); ctx.stroke();
      ctx.restore();

      ctx.globalAlpha = seen;
      if (tilt.x < SAFE - 8) label(ctx, `${SAFE}°`, cx + w0 + safe + 6, neck - safe + 4, QUIET, 'left');
      label(ctx, `${Math.round(tilt.x)}°`, rim + 4, top - 17, tilt.x > SAFE ? ORANGE : INK, 'center', 13);
      handle(e, rim, top, !touched);
      ctx.globalAlpha = 1;
    },
  };
  return scene;
}
