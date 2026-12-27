/* The thread is a running total. Same luck, different price: the whole past tilts. */
import {
  INK, QUIET, RULE, Spring, clamp, dice, handle, head, label, lerp, stroke,
  type Env, type Pt, type Scene,
} from './core';

const HANDS = 600, POT = 100;
/* Four hearts on the turn: 9 of the 46 unseen cards finish the flush. */
const CHANCE = 9 / 46;
const RED = '#d8433b', GREEN = '#25935a';
const table = ['Ah', '7h', 'Kh', '4h', '9c', '2s'];
const hearts = ['2h', '3h', '5h', '6h', '8h', '9h', 'Th', 'Jh', 'Qh'];
const blanks = ['Kc', '5s', 'Jd', '8c', '3d', 'Qs', '6c', 'Ts', 'Jc', '4c'];
/* The first visit opens on a cold streak, which about one run in four does. */
const FIRST_SEED = 64;

/** What the call is worth on average, at price c. */
const edge = (c: number) => CHANCE * POT - (1 - CHANCE) * c;
const verdict = (c: number) => (edge(c) > 0.5 ? 'good call' : edge(c) < -0.5 ? 'bad call' : 'break even');
const tone = (c: number) => ({ 'good call': GREEN, 'bad call': RED, 'break even': QUIET })[verdict(c)];

function suit(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.beginPath();
  if (s === 'h') {
    ctx.moveTo(0, 0.95);
    ctx.bezierCurveTo(-1.6, -0.15, -0.8, -1.35, 0, -0.45);
    ctx.bezierCurveTo(0.8, -1.35, 1.6, -0.15, 0, 0.95);
  } else if (s === 'd') {
    ctx.moveTo(0, -1); ctx.lineTo(0.75, 0); ctx.lineTo(0, 1); ctx.lineTo(-0.75, 0);
  } else if (s === 's') {
    ctx.moveTo(0, -1);
    ctx.bezierCurveTo(1.5, 0.1, 0.85, 0.95, 0.12, 0.45);
    ctx.lineTo(0.35, 1); ctx.lineTo(-0.35, 1); ctx.lineTo(-0.12, 0.45);
    ctx.bezierCurveTo(-0.85, 0.95, -1.5, 0.1, 0, -1);
  } else {
    for (const [cx, cy] of [[0, -0.5], [-0.5, 0.2], [0.5, 0.2]]) {
      ctx.moveTo(cx + 0.45, cy);
      ctx.arc(cx, cy, 0.45, 0, 7);
    }
    ctx.moveTo(0, 0); ctx.lineTo(0.35, 1); ctx.lineTo(-0.35, 1);
  }
  ctx.fill();
  ctx.restore();
}

export function cards(): Scene {
  let price = 10, touched = false, seed = FIRST_SEED, clock = 0, played = 0;
  let cw = 40, ch = 56, gap = 6, left = 0, top = 0, chipX = 0, chipW = 40;
  let grab: { x: number; y: number; price: number } | null = null;
  let wins: number[] = [], rivers: string[] = [];
  const eased = new Spring(10, 340, 24);
  const flip = new Spring(1, 300, 20);

  function shuffle() {
    const roll = dice(seed);
    wins = [0];
    rivers = [''];
    for (let i = 1; i <= HANDS; i++) {
      const hit = roll() < CHANCE, deck = hit ? hearts : blanks;
      wins.push(wins[i - 1] + (hit ? 1 : 0));
      rivers.push(deck[Math.floor(roll() * deck.length)]);
    }
  }
  const total = (k: number, c: number) => wins[k] * POT - (k - wins[k]) * c;
  const onChips = (x: number) => x > chipX - 36;

  function frame(e: Env) {
    const y0 = top + ch + 40, y1 = e.B - 4, n = Math.max(1, played), inset = Math.max(4, (e.W - 760) / 2);
    return {
      x0: inset, x1: e.W - inset, zero: (y0 + y1) / 2,
      /* Pixels per unit won. The camera pulls back as hands pile up. */
      scale: (y1 - y0) / 2 / (17.5 * n + 46 * Math.sqrt(n) + 30),
    };
  }
  /* Newest hand first, because the tail hangs off the newest hand. */
  function plot(e: Env): Pt[] {
    const { x0, x1, zero, scale } = frame(e), c = eased.x, now = Math.floor(played), out: Pt[] = [];
    const at = (k: number, v: number): Pt => [lerp(x0, x1, k / Math.max(played, 0.001)), zero - v * scale];
    if (now < HANDS) out.push(at(played, lerp(total(now, c), total(now + 1, c), played - now)));
    const skip = Math.max(1, Math.floor(now / 320));
    for (let k = now; k > 0; k -= skip) out.push(at(k, total(k, c)));
    out.push([x0, zero]);
    return out;
  }

  /** One card. turn runs from -1 (face down) to 1 (face up). */
  function face(e: Env, card: string, x: number, turn = 1, bold = false) {
    const { ctx } = e, w = cw * Math.max(0.04, Math.abs(turn)), up = turn > 0 && card;
    ctx.beginPath();
    ctx.roundRect(x + (cw - w) / 2, top, w, ch, 5 * Math.min(1, e.u));
    ctx.fillStyle = up ? '#ffffff' : '#f1f1f1';
    ctx.fill();
    ctx.lineWidth = bold ? 2 : 1.25;
    ctx.strokeStyle = bold ? INK : '#bdbdbd';
    ctx.stroke();
    if (!up || turn < 0.3) return;
    ctx.fillStyle = card[1] === 'h' || card[1] === 'd' ? RED : INK;
    ctx.font = `600 ${Math.round(cw * 0.44)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(card[0] === 'T' ? '10' : card[0], x + cw / 2, top + ch * 0.42);
    suit(ctx, card[1], x + cw / 2, top + ch * 0.7, cw * 0.17);
  }

  const scene: Scene = {
    question: 'Why did the right call lose?',
    hint: 'Drag the chips to change the price. Tap the cards for new luck.',
    answer: 'One hand is luck. Six hundred hands is the decision.',
    tint: INK, found: false, strum: true, line: [],
    control: {
      label: 'Price to call', min: 4, max: 45,
      get: () => price,
      set: (v) => { price = v; touched = true; },
      text: () => `Call ${Math.round(price)} to win ${POT}, ${verdict(price)}`,
    },
    enter(e) {
      price = 10; eased.jump(10); flip.jump(1);
      touched = false; seed = FIRST_SEED; clock = -0.7; played = 0;
      shuffle();
      scene.layout(e);
    },
    layout(e) {
      gap = Math.max(4, 7 * e.u);
      cw = Math.min(52 * Math.max(e.u, 0.8), (e.W - 11 * gap) / 8.4);
      ch = cw * 1.42;
      chipW = cw * 1.05;
      const all = cw * 7 + gap * 13 + chipW;
      left = (e.W - all) / 2;
      chipX = left + all - chipW;
      top = Math.max(18, 26 * e.u);
    },
    zone: (e) => ({ x: 0, y: 0, w: e.W, h: top + ch + 30 }),
    press(_e, x, y) { grab = { x, y, price }; },
    drag(_e, _x, y) {
      if (!grab || !onChips(grab.x)) return;
      if (Math.abs(y - grab.y) > 2) touched = true;
      price = clamp(grab.price + (grab.y - y) * 0.42, 4, 45);
    },
    release() {
      if (grab && !onChips(grab.x)) { seed = Math.floor(Math.random() * 1e9); clock = 0; played = 0; shuffle(); }
      grab = null;
    },
    anchor: (e) => plot(e)[0],
    step(e, dt) {
      eased.to = price;
      if (e.still) { eased.jump(price); played = HANDS; scene.found = true; return; }
      eased.step(dt);
      flip.step(dt);
      clock += dt;
      /* Five slow hands, then the camera pulls back and they pour in. */
      const before = Math.floor(played);
      played = clock < 3.1
        ? clamp(clock / 0.62, 0, 5)
        : 5 + (HANDS - 5) * clamp((clock - 3.1) / 4.6) ** 2.4;
      const now = Math.floor(played);
      if (now !== before && now <= 6) { flip.jump(-1); flip.to = 1; }
      if (now >= HANDS) scene.found = true;
    },
    draw(e, r) {
      const { ctx } = e, show = (i: number) => clamp(r * 9 - i);
      const now = Math.floor(played), c = eased.x, color = tone(price);
      const { x0, x1, zero, scale } = frame(e), across = lerp(x0, x1, r);

      stroke(ctx, [[x0, zero], [across, zero]], RULE, 1);
      ctx.setLineDash([2, 6]);
      stroke(ctx, [[x0, zero], [across, zero - edge(c) * played * scale * r]], color, 1.5);
      ctx.setLineDash([]);

      scene.line = e.wobble.bend(plot(e));
      stroke(ctx, head(scene.line, r), INK, 2);
      if (now > 0 && r > 0.95) {
        const above = scene.line[0][1] < zero;
        label(ctx, now < HANDS ? `hand ${now}` : `${HANDS} hands`, x0, above ? zero + 18 : zero - 10, QUIET, 'left', 11);
        /* While hands are few, each one gets a knot. */
        ctx.globalAlpha = clamp((30 - played) / 20);
        for (const p of now < 30 ? scene.line.slice(1) : []) {
          ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, 7); ctx.fillStyle = INK; ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      table.forEach((card, i) => {
        ctx.globalAlpha = show(i);
        face(e, card, left + i * (cw + gap) + (i > 1 ? gap * 3 : 0));
      });
      ctx.globalAlpha = show(6);
      const river = rivers[now] ?? '';
      face(e, river, left + 6 * (cw + gap) + gap * 3, now > 6 ? 1 : flip.x, river[1] === 'h');

      const n = Math.round(c / 3), bh = Math.min(5.2 * e.u, (ch + 6) / 15), foot = top + ch;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.roundRect(chipX + Math.sin(i * 2.3) * 1.2, foot - (i + 1) * bh, chipW, bh - 1, 2);
        ctx.fillStyle = i % 5 === 4 ? INK : color;
        ctx.fill();
      }
      handle(e, chipX + chipW / 2, foot - n * bh - 5, !touched);
      ctx.globalAlpha = clamp(r * 2 - 1);
      label(ctx, `call ${Math.round(c)} to win ${POT}`, left, foot + 24, QUIET, 'left');
      label(ctx, verdict(price), chipX + chipW, foot + 24, color, 'right');
      ctx.globalAlpha = 1;
    },
  };
  return scene;
}
