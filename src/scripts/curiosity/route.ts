/* The thread is a difficulty curve, and a tiny trainer has to walk it. */
import {
  INK, PAPER, QUIET, Spring, clamp, handle, head, label, lerp, stroke,
  type Pt, type Scene,
} from './core';

/* Six tones and the paper. */
const RED = '#d8433b', TAN = '#e6bd8a', BLUE = '#3a64b8', GREEN = '#4aa351', PLUM = '#7a5bb5';
const palette: Record<string, string> = { K: INK, R: RED, S: TAN, B: BLUE, G: GREEN, P: PLUM, W: PAPER };

function sprite(rows: string[]) {
  const c = document.createElement('canvas');
  c.width = Math.max(...rows.map((r) => r.length));
  c.height = rows.length;
  const g = c.getContext('2d')!;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (palette[ch]) { g.fillStyle = palette[ch]; g.fillRect(x, y, 1, 1); }
  }));
  return c;
}

const trainer = [
  '...BBBBB....',
  '..BBBWWBB...',
  '..BBBWWBBBB.',
  '..KKSSSKS...',
  '..KSSSSSS...',
  '...SSSSS....',
  '.BBRRWRR....',
  '.BBRRWRRR...',
  '.BBRRWRRS...',
  '...KKKKK....',
];
const legs = [
  ['..KK...KK...', '..KK....KK..', '.KK.....KKK.'],
  ['...KKKK.....', '...KKKK.....', '...KKKKK....'],
];
const critterRows = [
  '..P......P..',
  '..PP....PP..',
  '..PPPPPPPP..',
  '.PPPPPPPPPP.',
  '.PKPPPPPPKP.',
  '.PKPPKKPPKP.',
  'PPPPPPPPPPPP',
  'PPSSSSSSSSPP',
  '.PSSSSSSSSP.',
  '..PP....PP..',
];
const tuftRows = ['G..G..G', 'GG.G.GG', '.GGGGG.', '.GGGGG.'];
/* Ordered dithering, so the soil dissolves into the paper. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DEEP = 15;

const FAIR = [4, 11, 19, 28, 38, 50];
const START_LEVEL = 5;
const TUFTS = [-9, -2, 5];
/* With nobody around, the trainer finishes the lap and waits at the start. */
const PATIENCE = 20;

type Mode = 'walk' | 'meet' | 'hit' | 'fly' | 'cheer';
interface Bit { x: number; y: number; vx: number; vy: number; life: number; c: string }

export function route(): Scene {
  let art: { walk: HTMLCanvasElement[]; critter: HTMLCanvasElement; tuft: HTMLCanvasElement } | null = null;
  let strip: HTMLCanvasElement | null = null;
  let px = 3, x0 = 0, x1 = 0, top = 0, base = 0;
  let nodes: number[] = [], knots: Pt[] = [], slopes: number[] = [];
  const levels = [...FAIR];
  const shown = FAIR.map((l) => new Spring(l, 420, 26));
  const pops = FAIR.map(() => new Spring(0, 380, 15));
  /* One spring per tuft: walking through the grass knocks it. */
  const kicks = FAIR.flatMap(() => TUFTS.map(() => new Spring(0, 300, 11)));
  let grabbed = -1, chosen = 0, touched = false, resting = false;

  let x = 0, party = START_LEVEL, next = 0, clock = 0, hop = 1;
  let mode: Mode = 'walk', mood = '';
  let from: Pt = [0, 0], bits: Bit[] = [];

  const yOf = (level: number) => lerp(base, top, level / 100);
  const size = (level: number) => Math.max(1, Math.round(px * lerp(0.9, 3.2, level / 100)));
  /** How far from a wild one the trainer stops. */
  const reach = (i: number) => size(levels[i]) * 6 + 7 * px;

  /* Monotone cubic through the levels, so hills never overshoot their number. */
  function curve(at: number[]) {
    knots = [[x0, yOf(2)]];
    nodes.forEach((nx, i) => knots.push([nx, yOf(at[i])]));
    knots.push([x1, yOf(clamp(at[5] + 3, 2, 100))]);
    const m = knots.slice(1).map((k, i) => (k[1] - knots[i][1]) / (k[0] - knots[i][0]));
    slopes = knots.map((_, i) => {
      const a = m[i - 1], b = m[i];
      return a === undefined || b === undefined || a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
  }
  function ground(at: number) {
    let i = 0;
    while (i < knots.length - 2 && at > knots[i + 1][0]) i++;
    const [ax, ay] = knots[i], [bx, by] = knots[i + 1], h = bx - ax;
    const t = clamp((at - ax) / h), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ay + (t3 - 2 * t2 + t) * h * slopes[i]
      + (-2 * t3 + 3 * t2) * by + (t3 - t2) * h * slopes[i + 1];
  }

  function restart() {
    x = x0 + 6 * px; party = START_LEVEL; next = 0; clock = 0; hop = 1; mode = 'walk'; mood = ''; resting = false;
  }
  function verdict(i: number) {
    const gap = levels[i] - party;
    return gap > 14 ? 'lose' : gap < -8 ? 'bored' : 'win';
  }
  function levelUp(i: number) { party = Math.max(party + 3, levels[i] + 1); }
  function burst(cx: number, cy: number, colors: string[], n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.3, s = 60 + Math.random() * 150;
      bits.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 90, life: 0.7, c: colors[i % colors.length] });
    }
  }
  /* Reduced motion: work out where the walk ends and stand there. */
  function settle() {
    restart();
    pops.forEach((p) => p.jump(0));
    for (let i = 0; i < 6; i++) {
      const v = verdict(i);
      if (v === 'lose') {
        x = nodes[i] - reach(i); next = i; mood = 'x'; pops[i].jump(1);
        scene.found = true;
        return;
      }
      if (v === 'win') levelUp(i);
    }
    x = x1 - 16 * px; next = 6;
  }

  /* A lap is over. Go again, unless nobody has been here for a while. */
  function again(lull: number) { restart(); resting = lull > PATIENCE; }

  const scene: Scene = {
    question: 'Why not put a Lv.\u00a0100 on Route\u00a01?',
    hint: 'Drag the first hill up and find out.',
    answer: 'One number breaks the whole curve.',
    tint: INK, found: false, strum: true, line: [],
    control: {
      get label() {
        return `${chosen ? `Hill ${chosen + 1}` : 'Route 1'} encounter level. Enter picks the next hill`;
      },
      min: 2, max: 100,
      get: () => levels[chosen],
      set: (v) => { levels[chosen] = v; touched = true; restart(); },
      text: () => `${chosen ? `Hill ${chosen + 1}` : 'Route 1'}, level ${Math.round(levels[chosen])}`,
    },
    act() { chosen = (chosen + 1) % FAIR.length; touched = true; },
    enter(e) {
      art ??= {
        walk: legs.map((l) => sprite([...trainer, ...l])),
        critter: sprite(critterRows), tuft: sprite(tuftRows),
      };
      FAIR.forEach((l, i) => { levels[i] = l; shown[i].jump(l); pops[i].jump(0); });
      kicks.forEach((k) => k.jump(0));
      bits = []; touched = false; grabbed = -1; chosen = 0;
      scene.layout(e);
      restart();
    },
    layout(e) {
      const was = x1 ? x / x1 : 0;
      px = e.W < 520 ? 2 : 3;
      x0 = 2; x1 = e.W - 2;
      base = e.B - DEEP * px * 0.7;
      /* On a tall phone, cap the climb so the hill stays a hill. */
      top = Math.max(10 * Math.round(px * 3.2) + 26, base - e.W * 0.78);
      nodes = FAIR.map((_, i) => x0 + (x1 - x0) * (0.23 + i * 0.138));
      x = was * x1;
      const cols = Math.ceil(e.W / px);
      strip ??= document.createElement('canvas');
      strip.width = cols; strip.height = DEEP;
      const g = strip.getContext('2d')!;
      for (let c = 0; c < cols; c++) for (let y = 0; y < DEEP; y++) {
        const noise = BAYER[(y % 4) * 4 + (c % 4)] / 16;
        let color = '';
        if (y < 3) color = GREEN;
        else if (y === 3) color = c % 4 < 2 ? GREEN : TAN;
        else if (noise > (y - 4) / (DEEP - 4)) color = TAN;
        if (color) { g.fillStyle = color; g.fillRect(c, y, 1, 1); }
      }
      curve(levels);
    },
    /* Only a band along the curve, so the rest of the picture still scrolls the page. */
    zone(e) {
      curve(levels);
      const line: Pt[] = Array.from({ length: 25 }, (_, i) => {
        const gx = (e.W * i) / 24;
        return [gx, ground(clamp(gx, x0, x1))];
      });
      curve(shown.map((l) => l.x));
      const y = Math.min(...line.map((q) => q[1])) - 34, h = base + 24 - y;
      const edge = [
        ...line.map(([gx, gy]) => `${gx.toFixed(1)}px ${(gy - 34 - y).toFixed(1)}px`),
        ...line.reverse().map(([gx, gy]) => `${gx.toFixed(1)}px ${(gy + 24 - y).toFixed(1)}px`),
      ];
      return { x: 0, y, w: e.W, h, clip: `polygon(${edge.join(',')})` };
    },
    press(e, mx, my) {
      grabbed = 0;
      nodes.forEach((nx, i) => { if (Math.abs(nx - mx) < Math.abs(nodes[grabbed] - mx)) grabbed = i; });
      touched = true; chosen = grabbed;
      scene.drag!(e, mx, my);
    },
    drag(_e, _mx, my) {
      if (grabbed < 0) return;
      levels[grabbed] = Math.round(clamp(((base - my) / (base - top)) * 100, 2, 100));
      if (next >= grabbed && mode !== 'fly') restart();
    },
    release() { grabbed = -1; },
    anchor: () => [x1, ground(x1)],
    step(e, dt) {
      shown.forEach((s, i) => { s.to = levels[i]; if (e.still) s.jump(levels[i]); else s.step(dt); });
      curve(shown.map((l) => l.x));
      if (e.still) { settle(); return; }
      if (resting && e.lull < PATIENCE) resting = false;

      pops.forEach((p, i) => {
        const near = i === next && (mode === 'meet' || mode === 'hit' || mode === 'fly' || nodes[i] - x < reach(i) + 14 * px);
        p.to = i === grabbed || near ? 1 : 0;
        p.step(dt);
      });
      bits = bits.filter((b) => (b.life -= dt) > 0);
      for (const b of bits) { b.vy += 520 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
      kicks.forEach((k) => k.step(dt));
      if (resting) return;
      hop = Math.min(1, hop + dt * 2.6);
      clock += dt;

      if (mode === 'walk') {
        const steep = (ground(x + 4) - ground(x)) / 4;
        const was = x;
        x += ((mood === 'z' ? 0.55 : 1) * 36 * px * dt) / Math.sqrt(1 + steep * steep * 0.7);
        /* About 3px of push at the peak. */
        nodes.forEach((nx, i) => TUFTS.forEach((off, j) => {
          const tx = nx + off * px;
          if (was < tx && x >= tx) kicks[i * TUFTS.length + j].v += 95;
        }));
        if (next < 6 && x > nodes[next] - reach(next)) { mode = 'meet'; clock = 0; mood = '!'; }
        else if (x > x1 - 14 * px) {
          mode = 'cheer'; clock = 0; mood = ''; hop = 0;
          burst(x, ground(x) - 14 * px, [RED, BLUE, TAN], 18);
        }
      } else if (mode === 'meet' && clock > 0.5) {
        const v = verdict(next), gx = nodes[next];
        if (v === 'lose') {
          mode = 'hit'; clock = 0; pops[next].jump(1.15);
        } else {
          if (v === 'win') {
            levelUp(next); hop = 0;
            burst(gx, ground(gx) - 5 * px, [PLUM, TAN], 9);
          }
          mood = v === 'bored' ? 'z' : ''; mode = 'walk'; next++;
        }
      } else if (mode === 'hit' && clock > 0.08) {
        /* Eighty milliseconds of nothing, then the launch. */
        mode = 'fly'; clock = 0; from = [x, ground(x)];
        burst(x, ground(x) - 8 * px, [RED, INK], 12);
      } else if (mode === 'fly' && clock > 1.5) {
        scene.found = true;
        again(e.lull);
      } else if (mode === 'cheer') {
        if (hop >= 1 && clock < 1.2) hop = 0;
        if (clock > 1.8) again(e.lull);
      }
    },
    settled: (e) => resting && e.lull >= PATIENCE && !bits.length
      && [...shown, ...pops, ...kicks].every((k) => k.calm),
    draw(e, r) {
      const { ctx } = e;
      if (!art || !strip) return;
      const { critter, tuft, walk } = art;
      ctx.save();
      ctx.imageSmoothingEnabled = false;

      const pts: Pt[] = [];
      for (let gx = x1; gx > x0; gx -= 5) pts.push([gx, ground(gx)]);
      pts.push([x0, ground(x0)]);
      scene.line = e.wobble.bend(pts);
      const lift = (gx: number) => ground(gx) - e.wobble.at((x1 - gx) / (x1 - x0));
      const shownLine = head(scene.line, r), cut = shownLine[shownLine.length - 1][0];

      for (let c = Math.ceil(cut / px); c < strip.width; c++) {
        const y = Math.round(lift(c * px) / px) * px;
        ctx.drawImage(strip, c, 0, 1, DEEP, c * px, y, px, DEEP * px);
      }

      nodes.forEach((nx, i) => {
        if (nx < cut) return;
        const gy = lift(nx), s = size(shown[i].x), pop = pops[i].x, w = 12 * s, h = 10 * s;
        const up = clamp(lerp(0.24, 1, pop), 0, 1.25) * h;
        if (i >= next || i === grabbed || pop > 0.05) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(nx - w, gy - h * 1.4, w * 2, h * 1.4);
          ctx.clip();
          ctx.drawImage(critter, Math.round(nx - w / 2), Math.round(gy - up), w, h);
          ctx.restore();
        }
        TUFTS.forEach((off, j) => {
          const tx = nx + off * px, kick = kicks[i * TUFTS.length + j].x;
          const sway = e.still ? 0 : Math.sin(e.t * 2 + tx) * 0.6 + kick;
          ctx.drawImage(tuft, Math.round(tx - 2 * px + sway), Math.round(lift(tx) - 3 * px - Math.abs(kick) / 2), 7 * px, 4 * px);
        });
        const picked = i === grabbed || (e.focused && i === chosen);
        if (i === 0 || picked || pop > 0.4) {
          label(ctx, `Lv. ${Math.round(shown[i].x)}`, nx, gy - Math.max(up, 4 * px) - 9, picked ? INK : QUIET);
        }
      });

      stroke(ctx, shownLine, INK, 2);
      nodes.forEach((nx, i) => {
        if (nx < cut) return;
        const focused = e.focused && i === chosen;
        if (i === 0 || i === grabbed || focused) {
          handle(e, nx, lift(nx), !touched, i === grabbed, 7, focused);
        } else {
          ctx.beginPath(); ctx.arc(nx, lift(nx), 3, 0, 7); ctx.fillStyle = INK; ctx.fill();
        }
      });

      if (x > cut) {
        let tx = x, ty = lift(x), spin = 0;
        if (mode === 'fly') {
          const k = clamp(clock / 1.05), home = x0 + 8 * px;
          tx = lerp(from[0], home, k);
          ty = lerp(from[1], lift(home), k) - Math.sin(k * Math.PI) * Math.min(from[1] - 20, 120 * e.u);
          spin = k < 1 ? -(Math.floor(k * 9) % 4) : -1;
        }
        const jump = Math.sin(hop * Math.PI) * 7 * px, w = 12 * px, h = 13 * px;
        const frame = mode === 'walk' && !e.still && !resting ? Math.floor(e.t * 7) % 2 : 1;
        ctx.save();
        ctx.translate(Math.round(tx), Math.round(ty - jump - h / 2));
        ctx.rotate((spin * Math.PI) / 2);
        ctx.drawImage(walk[frame], -w / 2, -h / 2, w, h);
        ctx.restore();
        if (mode !== 'fly') {
          const says = mood === 'z' ? 'z z' : mood === 'x' ? '!?' : mood;
          label(ctx, says || `Lv. ${party}`, tx, ty - jump - h - 7, says ? INK : QUIET, 'center', says ? 15 : 12);
        }
      }
      for (const b of bits) {
        ctx.globalAlpha = clamp(b.life * 3);
        ctx.fillStyle = b.c;
        ctx.fillRect(Math.round(b.x / px) * px, Math.round(b.y / px) * px, px, px);
      }
      ctx.restore();
    },
  };
  return scene;
}
