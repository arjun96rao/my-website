/* The thread is a cord, then a ray. Real refraction, with the color spread turned up. */
import { INK, clamp, handle, head, stroke, type Env, type Pt, type Scene } from './core';

const COLORS = ['#e5484d', '#f2802e', '#f3c530', '#45b060', '#2f93e0', '#4b58d8', '#8c46c8'];
const LOW = -14, HIGH = 56;

export function light(): Scene {
  let swing = 34, eased = 34, speed = 0, travelled = 0, touched = false;
  let aim: Pt = [0, 0], arm = 0, side = 0, glass: Pt[] = [];

  /** The point d pixels back along the beam from where it meets the glass. */
  const back = (d: number): Pt => {
    const a = (eased * Math.PI) / 180;
    return [aim[0] - Math.cos(a) * d, aim[1] + Math.sin(a) * d];
  };

  /** Outward normal of one face of the prism. */
  const face = (i: number): Pt => {
    const a = glass[i], b = glass[(i + 1) % 3], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };

  /** Follow one color from the lamp, through the glass, to a wide oval around it. */
  function ray(e: Env, n: number): Pt[] {
    const start = back(arm), out: Pt[] = [start, aim];
    let dx = (aim[0] - start[0]) / arm, dy = (aim[1] - start[1]) / arm;
    /* Snell's law in vector form. False means total internal reflection. */
    const refract = ([nx, ny]: Pt, eta: number) => {
      const c = -(nx * dx + ny * dy), k = 1 - eta * eta * (1 - c * c);
      if (k < 0) return false;
      const f = eta * c - Math.sqrt(k);
      dx = eta * dx + f * nx;
      dy = eta * dy + f * ny;
      return true;
    };
    refract(face(0), 1 / n);
    let p = aim, on = 0;
    for (let bounce = 0; bounce < 4; bounce++) {
      let best = Infinity, hit = -1;
      for (let i = 0; i < 3; i++) {
        const [fx, fy] = face(i), d = fx * dx + fy * dy;
        if (i === on || d <= 1e-6) continue;
        const t = ((glass[i][0] - p[0]) * fx + (glass[i][1] - p[1]) * fy) / d;
        if (t < best) { best = t; hit = i; }
      }
      if (hit < 0) break;
      p = [p[0] + dx * best, p[1] + dy * best];
      out.push(p);
      on = hit;
      const [nx, ny] = face(hit);
      if (refract([-nx, -ny], n)) {
        const a = e.W / 2 - 2, b = e.B * 0.52, x = (p[0] - e.W / 2) / a, y = (p[1] - e.B / 2) / b, u = dx / a, v = dy / b;
        const A = u * u + v * v, B = x * u + y * v, C = x * x + y * y - 1;
        const t = Math.max(0, (Math.sqrt(Math.max(0, B * B - A * C)) - B) / A);
        out.push([p[0] + dx * t, p[1] + dy * t]);
        break;
      }
      const d = nx * dx + ny * dy;
      dx -= 2 * d * nx;
      dy -= 2 * d * ny;
    }
    return out;
  }

  const scene: Scene = {
    question: 'Why does glass make a rainbow?',
    hint: 'Swing the light around.',
    answer: 'Every color bends by its own amount. Optics is one more rabbit hole I fell into.',
    tint: INK, found: false, strum: false, line: [],
    control: {
      label: 'Angle of the light', min: LOW, max: HIGH,
      get: () => swing,
      set: (v) => { travelled += Math.abs(v - swing); swing = v; touched = true; },
      text: () => `${Math.round(swing)} degrees`,
    },
    enter(e) {
      swing = 34; eased = e.still ? 34 : 52;
      speed = travelled = 0; touched = false;
      scene.layout(e);
    },
    layout(e) {
      side = Math.min(205 * e.u, e.W * 0.36);
      const h = side * 0.866, cx = e.W * 0.5, y = e.B * 0.5 - h * 0.55;
      glass = [[cx - side / 2, y + h], [cx, y], [cx + side / 2, y + h]];
      aim = [cx - side / 4, y + h / 2];
      arm = Math.min(aim[0] - 34, 270 * e.u, (e.B - aim[1]) / Math.sin((HIGH * Math.PI) / 180) - 12);
    },
    zone: (e) => ({ x: 0, y: 0, w: aim[0], h: e.B + 10 }),
    press(e, x, y) { touched = true; scene.drag!(e, x, y); },
    drag(_e, x, y) {
      const next = clamp((Math.atan2(y - aim[1], Math.max(8, aim[0] - x)) * 180) / Math.PI, LOW, HIGH);
      travelled += Math.abs(next - swing);
      swing = next;
    },
    anchor: () => back(arm + 27),
    step(e, dt) {
      if (e.still) eased = swing;
      else { speed += ((swing - eased) * 240 - speed * 17) * dt; eased += speed * dt; }
      if (travelled > 14) scene.found = true;
    },
    draw(e, r) {
      const { ctx } = e, shown = clamp(r * 3);
      /* Eight edges make seven bands of color. */
      const reveal = clamp((r - 0.12) / 0.88);
      const rays = Array.from({ length: 8 }, (_, i) => head(ray(e, 1.45 + i * 0.024), reveal));

      ctx.globalAlpha = shown;
      ctx.beginPath();
      for (const p of glass) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fillStyle = '#f5f6f7';
      ctx.fill();

      /* Where one edge escapes and the next is trapped, the band is just a line. */
      for (let i = 0; i < rays.length - 1; i++) {
        const a = rays[i], b = rays[i + 1];
        stroke(ctx, a.slice(1), COLORS[i], a.length === b.length ? 1 : 3);
        if (a.length !== b.length) continue;
        for (let s = 2; s < a.length; s++) {
          ctx.beginPath();
          for (const p of [a[s - 1], a[s], b[s], b[s - 1]]) ctx.lineTo(p[0], p[1]);
          ctx.globalAlpha = s > 2 ? 0.92 : 0.5;
          ctx.fillStyle = COLORS[i];
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      stroke(ctx, rays[0].slice(0, 2), INK, 2);

      ctx.globalAlpha = shown;
      stroke(ctx, [...glass, glass[0]], INK, 2);

      const p = back(arm);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate((-eased * Math.PI) / 180);
      ctx.beginPath(); ctx.roundRect(-27, -5.5, 21, 11, 3);
      ctx.fillStyle = INK; ctx.fill();
      ctx.beginPath();
      for (const [ox, oy] of [[-8, -5.5], [2, -11], [2, 11], [-8, 5.5]]) ctx.lineTo(ox, oy);
      ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      const [hx, hy] = back(arm + 16);
      if (!touched || e.focused) handle(e, hx, hy, !touched, false, 3);
      ctx.globalAlpha = 1;
    },
  };
  return scene;
}
