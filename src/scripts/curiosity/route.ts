/* The thread is a difficulty curve, and a tiny trainer has to walk it. */
import {
  INK, QUIET, Spring, clamp, handle, head, label, lerp, stroke,
  type Pt, type Scene,
} from './core';

const palette: Record<string, string> = {
  R: '#d8433b', K: '#1c1c1c', S: '#f3c69a', B: '#3a64b8', W: '#ffffff', Y: '#e9b93a',
  P: '#7a5bb5', L: '#d9c8f0', G: '#3f9b46', g: '#7cc65a', T: '#d9b77a', t: '#efdcb4', D: '#4a5060',
};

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
  '.YYRRWRR....',
  '.YYRRWRRR...',
  '.YYRRWRRS...',
  '...DDDDD....',
];
const legs = [
  ['..DD...DD...', '..DD....DD..', '.KK.....KKK.'],
  ['...DDDD.....', '...DDDD.....', '...KKKKK....'],
];
const critterRows = [
  '..P......P..',
  '..PP....PP..',
  '..PPPPPPPP..',
  '.PPPPPPPPPP.',
  '.PKPPPPPPKP.',
  '.PKPPKKPPKP.',
  'PPPPPPPPPPPP',
  'PPLLLLLLLLPP',
  '.PLLLLLLLLP.',
  '..PP....PP..',
];
const tuftRows = ['g..G..g', 'gG.G.Gg', '.GgGgG.', '.GGGGG.'];
/* Ordered dithering, so the soil dissolves into the paper. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DEEP = 15;

const FAIR = [4, 11, 19, 28, 38, 50];
const START_LEVEL = 5;

type Mode = 'walk' | 'meet' | 'fly' | 'cheer';
interface Bit { x: number; y: number; vx: number; vy: number; life: number; c: string }

export function route(): Scene {
  let art: { walk: HTMLCanvasElement[]; critter: HTMLCanvasElement; tuft: HTMLCanvasElement } | null = null;
  let strip: HTMLCanvasElement | null = null;
  let px = 3, x0 = 0, x1 = 0, top = 0, base = 0;
  let nodes: number[] = [], knots: Pt[] = [], slopes: number[] = [];
  const levels = [...FAIR];
  const shown = FAIR.map((l) => new Spring(l, 420, 26));
  const pops = FAIR.map(() => new Spring(0, 380, 15));
  let grabbed = -1, touched = false;

  let x = 0, party = START_LEVEL, next = 0, clock = 0, hop = 1;
  let mode: Mode = 'walk', mood = '';
  let from: Pt = [0, 0], bits: Bit[] = [];

  const yOf = (level: number) => lerp(base, top, level / 100);
  const size = (level: number) => Math.max(1, Math.round(px * lerp(0.9, 3.2, level / 100)));
  /** How far from a wild one the trainer stops. */
  const reach = (i: number) => size(levels[i]) * 6 + 7 * px;

  /* Monotone cubic through the levels, so hills never overshoot their number. */
  function curve() {
    knots = [[x0, yOf(2)]];
    nodes.forEach((nx, i) => knots.push([nx, yOf(shown[i].x)]));
    knots.push([x1, yOf(clamp(shown[5].x + 3, 2, 100))]);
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
    x = x0 + 6 * px; party = START_LEVEL; next = 0; clock = 0; hop = 1; mode = 'walk'; mood = '';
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

  const scene: Scene = {
    question: 'Why not put a Lv.\u00a0100 on Route\u00a01?',
    hint: 'Drag the first hill up and find out.',
    answer: 'One number breaks the whole curve. I learned that building about six Pokémon ROM hacks.',
    tint: INK, found: false, strum: true, line: [],
    control: {
      label: 'Route 1 encounter level', min: 2, max: 100,
      get: () => levels[0],
      set: (v) => { levels[0] = v; touched = true; restart(); },
      text: () => `Level ${Math.round(levels[0])}`,
    },
    enter(e) {
      art ??= {
        walk: legs.map((l) => sprite([...trainer, ...l])),
        critter: sprite(critterRows), tuft: sprite(tuftRows),
      };
      FAIR.forEach((l, i) => { levels[i] = l; shown[i].jump(l); pops[i].jump(0); });
      bits = []; touched = false; grabbed = -1;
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
      strip = document.createElement('canvas');
      strip.width = cols; strip.height = DEEP;
      const g = strip.getContext('2d')!;
      for (let c = 0; c < cols; c++) for (let y = 0; y < DEEP; y++) {
        const noise = BAYER[(y % 4) * 4 + (c % 4)] / 16;
        let color = '';
        if (y < 2) color = palette.g;
        else if (y === 2) color = palette.G;
        else if (y === 3) color = c % 4 < 2 ? palette.G : palette.T;
        else if (noise > (y - 4) / (DEEP - 4)) color = noise > 0.7 ? palette.t : palette.T;
        if (color) { g.fillStyle = color; g.fillRect(c, y, 1, 1); }
      }
      curve();
    },
    zone: (e) => ({ x: 0, y: 0, w: e.W, h: e.B }),
    press(e, mx, my) {
      grabbed = 0;
      nodes.forEach((nx, i) => { if (Math.abs(nx - mx) < Math.abs(nodes[grabbed] - mx)) grabbed = i; });
      touched = true;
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
      curve();
      if (e.still) { settle(); return; }

      pops.forEach((p, i) => {
        const near = i === next && (mode === 'meet' || mode === 'fly' || nodes[i] - x < reach(i) + 14 * px);
        p.to = i === grabbed || near ? 1 : 0;
        p.step(dt);
      });
      bits = bits.filter((b) => (b.life -= dt) > 0);
      for (const b of bits) { b.vy += 520 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
      hop = Math.min(1, hop + dt * 2.6);
      clock += dt;

      if (mode === 'walk') {
        const steep = (ground(x + 4) - ground(x)) / 4;
        x += ((mood === 'z' ? 0.55 : 1) * 36 * px * dt) / Math.sqrt(1 + steep * steep * 0.7);
        if (next < 6 && x > nodes[next] - reach(next)) { mode = 'meet'; clock = 0; mood = '!'; }
        else if (x > x1 - 14 * px) {
          mode = 'cheer'; clock = 0; mood = ''; hop = 0;
          burst(x, ground(x) - 14 * px, ['#e9b93a', '#d8433b', '#3a64b8'], 18);
        }
      } else if (mode === 'meet' && clock > 0.5) {
        const v = verdict(next), gx = nodes[next];
        if (v === 'lose') {
          mode = 'fly'; clock = 0; from = [x, ground(x)];
          burst(x, ground(x) - 8 * px, ['#e9b93a', '#1c1c1c'], 12);
        } else {
          if (v === 'win') {
            levelUp(next); hop = 0;
            burst(gx, ground(gx) - 5 * px, [palette.P, palette.L], 9);
          }
          mood = v === 'bored' ? 'z' : ''; mode = 'walk'; next++;
        }
      } else if (mode === 'fly' && clock > 1.5) {
        scene.found = true;
        restart();
      } else if (mode === 'cheer') {
        if (hop >= 1 && clock < 1.2) hop = 0;
        if (clock > 1.8) restart();
      }
    },
    draw(e, r) {
      const { ctx } = e;
      if (!art || !strip) return;
      const { critter, tuft, walk } = art;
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
        for (const off of [-9, -2, 5]) {
          const tx = nx + off * px, sway = e.still ? 0 : Math.round(Math.sin(e.t * 2 + tx) * 0.6);
          ctx.drawImage(tuft, Math.round(tx - 2 * px) + sway, Math.round(lift(tx) - 3 * px), 7 * px, 4 * px);
        }
        if (i === 0 || i === grabbed || pop > 0.4) {
          label(ctx, `Lv. ${Math.round(shown[i].x)}`, nx, gy - Math.max(up, 4 * px) - 9, i === grabbed ? INK : QUIET);
        }
      });

      stroke(ctx, shownLine, INK, 2);
      nodes.forEach((nx, i) => {
        if (nx < cut) return;
        if (i === 0 || i === grabbed) {
          handle(i === 0 ? e : { ...e, focused: false }, nx, lift(nx), !touched, i === grabbed);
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
        const frame = mode === 'walk' && !e.still ? Math.floor(e.t * 7) % 2 : 1;
        ctx.save();
        ctx.translate(Math.round(tx), Math.round(ty - jump - h / 2));
        ctx.rotate((spin * Math.PI) / 2);
        ctx.drawImage(walk[frame], -w / 2, -h / 2, w, h);
        ctx.restore();
        if (mode !== 'fly') {
          const says = mood === 'z' ? 'z z' : mood === 'x' ? '!?' : mood;
          label(ctx, says || `Lv. ${party}`, tx, ty - jump - h - 7, says ? INK : QUIET, 'center', says ? 15 : 11);
        }
      }
      for (const b of bits) {
        ctx.globalAlpha = clamp(b.life * 3);
        ctx.fillStyle = b.c;
        ctx.fillRect(Math.round(b.x / px) * px, Math.round(b.y / px) * px, px, px);
      }
      ctx.globalAlpha = 1;
    },
  };
  return scene;
}
