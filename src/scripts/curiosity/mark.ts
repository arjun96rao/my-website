/* The loose thread, lying on the page as a question mark. */
import { INK, asleep, cubic, head, stroke, type Env, type Pt, type Scene } from './core';

/* Drawn in a 100 by 150 box, from the curled end down to the tail. */
const shape: Pt[] = [
  [40, 46],
  ...cubic([40, 46], [30, 56], [14, 50], [14, 35]),
  ...cubic([14, 35], [14, 12], [34, 2], [52, 2]),
  ...cubic([52, 2], [76, 2], [90, 18], [90, 38]),
  ...cubic([90, 38], [90, 68], [52, 66], [52, 104]),
  ...cubic([52, 104], [52, 118], [66, 121], [66, 132], 14),
  ...cubic([66, 132], [66, 141], [59, 146], [52, 146], 12),
  ...cubic([52, 146], [44, 146], [38, 141], [38, 133], 12),
  ...cubic([38, 133], [38, 124], [52, 122], [52, 150], 16),
];

export function mark(question: string, hint: string): Scene {
  let sway = 0;
  const place = (e: Env): Pt[] => {
    const s = Math.min((e.B - 20) / 152, e.W / 130);
    const x0 = e.W / 2 - 52 * s, y0 = e.B - 152 * s;
    return shape.map(([x, y]) => {
      const lean = ((150 - y) / 150) ** 1.6 * sway;
      return [x0 + (x + lean) * s, y0 + (y + Math.abs(lean) * 0.12) * s];
    });
  };
  const scene: Scene = {
    question, hint, answer: hint, tint: INK, found: false, strum: true, line: [],
    enter() { sway = 0; },
    layout() {},
    zone: () => null,
    step(e) { sway = e.still ? 0 : (Math.sin(e.t * 1.1) * 2.4 + Math.sin(e.t * 0.63) * 1.2) * e.air; },
    settled: asleep,
    anchor(e) { const p = place(e); return p[p.length - 1]; },
    draw(e, r) {
      scene.line = e.wobble.bend(place(e).reverse());
      stroke(e.ctx, head(scene.line, r), INK, 2.5);
    },
  };
  return scene;
}
