/* The thread is a trajectory. Newton's cannonball, with a moon. */
import { INK, PAPER, QUIET, RULE, Spring, asleep, clamp, handle, head, stroke, type Env, type Pt, type Scene } from './core';

/* Launch speed as a share of the speed that would hold a perfect circle. */
const SLOW = 0.35, FAST = 1.5;
const LAP = 2.7, STEP = 1 / 120;
/* With nobody around, the moon finishes its trip and waits at the start. */
const PATIENCE = 30;
const PULSE = 1.1;
const LAND = [[0, -0.35, 0.55, 0.3], [0.12, 0.05, 0.32, 0.42], [0.42, 0.42, 0.5, 0.2], [0.58, -0.2, 0.42, 0.36], [0.8, 0.25, 0.3, 0.3]];

export function orbit(): Scene {
  let power = 0.58, touched = false, clock = 0, pause = 0;
  let c: Pt = [0, 0], u = 1, R = 46, r0 = 92;
  /* path has every tick, for the moon. trail is the same trip with fewer points, for the thread. */
  let path: Pt[] = [], trail: Pt[] = [], fate: 'crash' | 'orbit' | 'escape' = 'crash', solved = '';
  /* hold: the beat of stillness on impact. pulse: the stars answer the first closed orbit, once. */
  let hold = 0, shake = 0, pulse = -1, resting = false;
  let dust: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  const squash = new Spring(0, 420, 11);

  /* Fly the whole trip ahead of time, so the thread can show where it ends. */
  function solve(e: Env) {
    const key = `${power.toFixed(3)} ${e.W} ${e.B}`;
    if (key === solved) return;
    solved = key;
    const w = (2 * Math.PI) / LAP, gm = w * w * r0 ** 3, h = STEP / 2;
    let x = 0, y = r0, vx = power * w * r0, vy = 0, turned = 0, was = Math.PI / 2;
    path = [[c[0], c[1] + r0]];
    fate = 'escape';
    for (let i = 0; i < 16 / STEP; i++) {
      for (let s = 0; s < 2; s++) {
        const d = Math.hypot(x, y) ** 3;
        vx -= ((gm * x) / d) * h; vy -= ((gm * y) / d) * h;
        x += vx * h; y += vy * h;
      }
      const a = Math.atan2(y, x), d = Math.hypot(x, y);
      turned += Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was)));
      was = a;
      path.push([c[0] + x, c[1] + y]);
      if (d < R + 4 * u) { fate = 'crash'; break; }
      if (turned >= 2 * Math.PI) { fate = 'orbit'; path[path.length - 1] = path[0]; break; }
      if (d > (e.W + e.B) * 1.1) break;
    }
    trail = path.filter((_, i) => i % 3 === 0 || i === path.length - 1);
  }
  const relaunch = () => { clock = pause = hold = 0; resting = false; };
  function land() {
    const [px, py] = path[path.length - 1], a = Math.atan2(py - c[1], px - c[0]);
    pause = 0.8; shake = 1; squash.v = 7;
    for (let i = 0; i < 14; i++) {
      const b = a + (Math.random() - 0.5) * 2.2, s = 40 + Math.random() * 120;
      dust.push({ x: px, y: py, vx: Math.cos(b) * s, vy: Math.sin(b) * s, life: 0.4 + Math.random() * 0.4 });
    }
  }

  const scene: Scene = {
    question: 'Why doesn’t the moon fall?',
    hint: 'Drag the arrow. Throw it harder.',
    answer: 'It does. It just keeps missing.',
    tint: INK, found: false, strum: true, line: [],
    control: {
      label: 'Launch speed', min: SLOW * 100, max: FAST * 100,
      get: () => power * 100,
      set: (v) => { power = v / 100; touched = true; relaunch(); },
      text: () => `${Math.round(power * 100)} percent of orbital speed`,
    },
    enter(e) { power = 0.58; touched = false; dust = []; squash.jump(0); shake = 0; relaunch(); scene.layout(e); },
    layout(e) {
      u = Math.min(e.W * 0.21, e.B * 0.19) / 92;
      R = 46 * u; r0 = 92 * u;
      c = [e.W / 2, e.B - r0 - 26];
      solved = '';
      solve(e);
    },
    zone: () => ({ x: c[0] - 14, y: c[1] + r0 - 34, w: (26 + FAST * 62) * u + 50, h: 68 }),
    press(e, x, y) { touched = true; scene.drag!(e, x, y); },
    drag(_e, x) { power = clamp(((x - c[0]) / u - 26) / 62, SLOW, FAST); relaunch(); },
    anchor: () => [c[0], c[1] + r0],
    step(e, dt) {
      solve(e);
      if (e.still) { if (fate === 'orbit') scene.found = true; return; }
      if (hold > 0) { if ((hold -= dt) <= 0) land(); return; }
      squash.step(dt);
      shake = Math.max(0, shake - dt * 4);
      if (pulse >= 0 && pulse < PULSE) pulse += dt;
      dust = dust.filter((p) => (p.life -= dt) > 0);
      for (const p of dust) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; }
      if (resting) { if (e.lull >= PATIENCE) return; resting = false; }
      if (pause > 0) {
        if ((pause -= dt) <= 0) { relaunch(); resting = e.lull > PATIENCE; }
        return;
      }
      if (e.held) { clock = 0; return; }
      clock += dt;
      const trip = (path.length - 1) * STEP;
      if (fate === 'orbit' && clock > trip * 0.6) scene.found = true;
      if (clock < trip) return;
      if (fate === 'orbit') {
        if (pulse < 0) pulse = 0;
        clock -= trip;
        if (e.lull > PATIENCE) { clock = 0; resting = true; }
      } else if (fate === 'crash') hold = 0.06;
      else pause = 0.8;
    },
    settled: (e) => resting && e.lull >= PATIENCE && asleep(e) && !dust.length && squash.calm && shake === 0
      && (pulse < 0 || pulse >= PULSE),
    draw(e, r) {
      const { ctx } = e, pop = clamp(r * 1.6);
      const dot = (x: number, y: number, radius: number, fill: string) => {
        ctx.beginPath(); ctx.arc(x, y, radius, 0, 7); ctx.fillStyle = fill; ctx.fill();
      };
      ctx.save();
      if (shake > 0) ctx.translate(Math.sin(e.t * 95) * 2 * shake, Math.cos(e.t * 80) * 2 * shake);
      for (let i = 0; i < 16; i++) {
        const sx = ((i * 0.618 + 0.13) % 1) * e.W, sy = ((i * 0.377 + 0.08) % 1) * (e.B - 30);
        const away = Math.hypot(sx - c[0], sy - c[1]);
        if (away < r0 * 1.35) continue;
        /* The pulse rolls outward from the planet. */
        const lift = pulse >= 0 ? Math.sin(clamp((pulse - away / 1600) / 0.55) * Math.PI) : 0;
        const k = (1.5 + (i % 3)) * pop * (e.still ? 1 : 0.8 + 0.2 * Math.sin(e.t * 2 + i)) * (1 + lift * 0.9);
        ctx.globalAlpha = 0.4 + lift * 0.6;
        stroke(ctx, [[sx - k, sy], [sx + k, sy]], QUIET, 1);
        stroke(ctx, [[sx, sy - k], [sx, sy + k]], QUIET, 1);
      }
      ctx.globalAlpha = 1;

      scene.line = e.wobble.bend(trail);
      stroke(ctx, head(scene.line, r), INK, 2);

      ctx.save();
      ctx.translate(c[0], c[1]);
      ctx.scale(pop * (1 + squash.x * 0.35), pop * (1 - squash.x * 0.35));
      dot(0, 0, R, PAPER);
      ctx.save();
      ctx.clip();
      const spin = e.still ? 0.4 : e.t * 0.16;
      ctx.beginPath();
      for (const [lon, lat, w, h] of LAND) {
        const a = ((lon + spin) % 1) * 2 * Math.PI, depth = Math.cos(a);
        if (depth <= 0) continue;
        const lx = Math.sin(a) * R * Math.sqrt(1 - lat * lat), rx = w * R * depth, ry = h * R;
        ctx.moveTo(lx + rx * Math.cos(0.2), lat * R + rx * Math.sin(0.2));
        ctx.ellipse(lx, lat * R, rx, ry, 0.2, 0, 2 * Math.PI);
      }
      /* Outline, then knock out the middle, so overlapping shapes read as one coast. */
      ctx.strokeStyle = QUIET; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = PAPER; ctx.fill();
      ctx.clip();
      ctx.beginPath();
      for (let k = -2 * R; k < 2 * R; k += Math.max(3, 4.2 * u)) { ctx.moveTo(k - R, R); ctx.lineTo(k + R, -R); }
      ctx.strokeStyle = RULE; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.arc(0, 0, R, 0, 7);
      ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      ctx.restore();

      for (const p of dust) { ctx.globalAlpha = clamp(p.life * 3); dot(p.x, p.y, 2.4 * u, QUIET); }

      ctx.globalAlpha = clamp(r * 3 - 2);
      const oy = c[1] + r0, tip = c[0] + (26 + power * 62) * u;
      stroke(ctx, [[c[0], oy], [tip, oy]], INK, 2);
      stroke(ctx, [[tip + 13, oy - 5], [tip + 19, oy], [tip + 13, oy + 5]], INK, 2);
      handle(e, tip, oy, !touched);
      ctx.globalAlpha = 1;

      if (pause <= 0 && r > 0.2) {
        const f = e.still ? path.length * (fate === 'orbit' ? 0.3 : 1) : clock / STEP;
        const [mx, my] = path[clamp(Math.floor(f), 0, path.length - 1)], w = 9 * u;
        dot(mx, my, w, PAPER);
        ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
        dot(mx - w * 0.3, my - w * 0.2, w * 0.26, RULE);
        dot(mx + w * 0.32, my + w * 0.3, w * 0.18, RULE);
      }
      ctx.restore();
    },
  };
  return scene;
}
