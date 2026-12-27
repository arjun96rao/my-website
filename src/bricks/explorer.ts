// Interaction and motion for /explore/bricks/. Everything that moves is a spring or a decaying
// spin, stepped by elapsed time, and the loop stops as soon as it all comes to rest.
import { chapters } from '../copy/chapters';
import { boxOf, createRenderer, type Renderer } from './renderer';

const OPEN = 9; // how far the chosen brick rises, in mm
const CLEAR = 15; // extra air above it
const NUDGE = 2; // hover and focus
const REST_AZIMUTH = 0.62;
const REST_TILT = 0.4;
const FOV = 0.3;
const BROAD = 108; // widest the sculpture gets as it turns, in mm

type V3 = [number, number, number];
interface Spring {
  x: number;
  v: number;
  to: number;
}

const spring = (x: number): Spring => ({ x, v: 0, to: x });
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function step(s: Spring, k: number, damping: number, dt: number) {
  s.v += ((s.to - s.x) * k - s.v * 2 * damping * Math.sqrt(k)) * dt;
  s.x += s.v * dt;
}

export function start(root: HTMLElement, fail: (error: unknown) => void) {
  const canvas = root.querySelector('canvas')!;
  const leader = root.querySelector<HTMLElement>('.leader')!;
  const items = [...root.querySelectorAll<HTMLElement>('.chapter')];
  const buttons = items.map((item) => item.querySelector('button')!);
  const notes = items.map((item) => item.querySelector<HTMLElement>('.note')!);

  const bricks = chapters.map((c) => c.brick);
  const boxes = bricks.map(boxOf);
  const count = bricks.length;

  let renderer: Renderer | null = createRenderer(canvas, bricks);
  if (!renderer) return fail('WebGL2 is unavailable');

  // rests[i]: bricks directly under i. rides[i]: everything that must rise when i does.
  const overlaps = (a: number, b: number) =>
    bricks[a].x < bricks[b].x + bricks[b].w &&
    bricks[b].x < bricks[a].x + bricks[a].w &&
    bricks[a].z < bricks[b].z + bricks[b].d &&
    bricks[b].z < bricks[a].z + bricks[a].d;
  const order = bricks.map((_, i) => i).sort((a, b) => bricks[a].y - bricks[b].y);
  const below = bricks.map((b, i) => order.filter((j) => bricks[j].y < b.y && overlaps(i, j)));
  const rides = bricks.map((_, i) => {
    const up = new Set<number>();
    for (const j of order) if (below[j].some((k) => k === i || up.has(k))) up.add(j);
    return up;
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wide = matchMedia('(min-width: 56rem)');

  let selected = -1;
  let hovered = -1;
  let focused = -1;

  const lift = bricks.map(() => spring(0));
  const wait = bricks.map(() => 0);
  const alpha = new Float32Array(count).fill(1);
  const slide = spring(0); // sculpture steps aside for the note
  const rise = spring(0); // camera follows the taller stack
  let azimuth = REST_AZIMUTH;
  let spin = 0;
  const tilt = spring(REST_TILT);
  let dragging = false;

  let width = 0;
  let height = 0;
  let scale = 1;
  let room = 0;
  let slow = 0;
  let coarse = 1; // resolution while moving, lowered only if the device cannot keep up

  let frame = 0;
  let last = 0;
  let visible = true;
  let viewProj = new Float32Array(16);
  let eye: V3 = [0, 0, 0];

  // ---- state ----

  function retarget() {
    const nudged = hovered >= 0 ? hovered : focused;
    for (let i = 0; i < count; i++) {
      let to = 0;
      if (selected === i) to += OPEN;
      else if (selected >= 0 && rides[selected].has(i)) to += OPEN + CLEAR;
      if (nudged >= 0 && nudged !== selected && (nudged === i || rides[nudged].has(i))) to += NUDGE;
      lift[i].to = to;
    }
    slide.to = selected >= 0 && wide.matches ? 1 : 0;
    rise.to = selected >= 0 ? 1 : 0;
    if (calm.matches) settle();
    wake();
  }

  function settle() {
    for (const s of [...lift, slide, rise, tilt]) {
      s.x = s.to;
      s.v = 0;
    }
    alpha.fill(1);
    wait.fill(0);
    spin = 0;
  }

  function select(i: number) {
    selected = i;
    if (i >= 0) wait.fill(0);
    items.forEach((item, j) => {
      item.classList.toggle('open', i === j);
      buttons[j].setAttribute('aria-expanded', String(i === j));
    });
    root.classList.toggle('chosen', i >= 0);
    retarget();
  }

  // ---- motion ----

  function advance(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let n = 0; n < steps; n++) {
      for (const i of order) {
        const s = lift[i];
        if (wait[i] > 0) {
          wait[i] -= h;
          continue;
        }
        alpha[i] = Math.min(1, alpha[i] + h / 0.16);
        // Upper bricks are on softer springs, so the stack opens and closes as a wave.
        step(s, 190 - bricks[i].y * 4.5, 0.62, h);
        // Bricks are solid: they push what sits on them and click when they land.
        for (const j of [-1, ...below[i]]) {
          const floor = j < 0 ? 0 : lift[j].x;
          const floorV = j < 0 ? 0 : lift[j].v;
          if (s.x < floor) {
            s.x = floor;
            if (s.v < floorV) s.v = floorV + (floorV - s.v) * 0.22;
          }
        }
      }
      step(slide, 90, 0.86, h);
      step(rise, 90, 0.9, h);
      if (!dragging) {
        step(tilt, 120, 1, h);
        azimuth += spin * h;
        spin *= Math.exp(-3.2 * h);
      }
    }
  }

  function resting() {
    if (dragging || Math.abs(spin) > 0.004 || wait.some((w) => w > 0) || alpha.some((a) => a < 1)) return false;
    const still = (s: Spring, eps: number) => Math.abs(s.to - s.x) < eps && Math.abs(s.v) < eps * 12;
    return lift.every((s) => still(s, 0.01)) && [slide, rise, tilt].every((s) => still(s, 0.001));
  }

  // ---- camera ----

  function project(x: number, y: number, z: number) {
    const m = viewProj;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * width,
      (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * height,
    ];
  }

  function aim() {
    const aspect = width / height;
    // With a note open, the sculpture keeps to the space left of it.
    const beside = selected >= 0 && wide.matches ? notes[selected].offsetLeft - 24 : room;
    room = beside || width;
    const free = width + (room - width) * slide.x;
    const tall = 103 + rise.x * 25;
    const f = 1 / Math.tan(FOV / 2);
    const distance = (f / 2) * Math.max(tall, (BROAD * height) / free);
    const [sa, ca, st, ct] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(tilt.x), Math.cos(tilt.x)];
    const mid = 31.5 + rise.x * 13;
    const back: V3 = [sa * ct, st, ca * ct];
    const right: V3 = [ca, 0, -sa];
    const up: V3 = [-sa * st, ct, -ca * st];
    eye = [back[0] * distance, mid + back[1] * distance, back[2] * distance];
    const [near, far] = [distance - 170, distance + 330];
    const a = -(far + near) / (far - near);
    const b = (-2 * far * near) / (far - near);
    const shift = free / width - 1;
    const view = [right, up, back].map((r) => [...r, -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2])]);
    for (let c = 0; c < 4; c++) {
      viewProj[c * 4] = (f / aspect) * view[0][c] - shift * view[2][c];
      viewProj[c * 4 + 1] = f * view[1][c];
      viewProj[c * 4 + 2] = a * view[2][c] + (c === 3 ? b : 0);
      viewProj[c * 4 + 3] = -view[2][c];
    }
  }

  // Screen bounds of a brick, plus the point on its right edge where the note attaches.
  function outline(i: number) {
    const { min, max } = boxes[i];
    const r = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, x: -Infinity, y: 0 };
    for (const x of [min[0], max[0]]) {
      for (const z of [min[2], max[2]]) {
        for (const y of [min[1], max[1] + 1.7]) {
          const [px, py] = project(x, y + lift[i].x, z);
          r.left = Math.min(r.left, px);
          r.top = Math.min(r.top, py);
          r.bottom = Math.max(r.bottom, py);
          r.right = Math.max(r.right, px);
        }
        const [ex, ey] = project(x, (min[1] + max[1]) / 2 + lift[i].x, z);
        if (ex > r.x) [r.x, r.y] = [ex, ey];
      }
    }
    return r;
  }

  function pick(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    // Solve the ray from the matrix rows: P(eye + t d) lands on (nx, ny).
    const m = viewProj;
    const row = (r: number, k: number): V3 => [
      m[r] - k * m[3],
      m[4 + r] - k * m[7],
      m[8 + r] - k * m[11],
    ];
    const [p, q] = [row(0, nx), row(1, ny)];
    let d: V3 = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    if (m[3] * d[0] + m[7] * d[1] + m[11] * d[2] < 0) d = [-d[0], -d[1], -d[2]];
    let best = Infinity;
    let hit = -1;
    boxes.forEach(({ min, max }, i) => {
      let [near, far] = [0, Infinity];
      for (let k = 0; k < 3; k++) {
        const o = eye[k] - (k === 1 ? lift[i].x : 0);
        const [a, b] = [(min[k] - o) / d[k], (max[k] + (k === 1 ? 1.2 : 0) - o) / d[k]];
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near <= far && near < best) [best, hit] = [near, i];
    });
    return hit;
  }

  // ---- drawing ----

  function resolution(target: number) {
    if (Math.abs(target - scale) < 0.01 && canvas.width === Math.round(width * scale)) return;
    scale = target;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }

  function render(moving: boolean) {
    if (!renderer?.ready() || !width) return;
    // Oversample standard displays a little; never go past 2x.
    resolution(Math.min(2, (devicePixelRatio || 1) * 1.5) * (moving ? coarse : 1));
    aim();
    renderer.draw({
      moving,
      width: canvas.width,
      height: canvas.height,
      viewProj,
      eye,
      azimuth,
      lift: Float32Array.from(lift, (s) => s.x),
      alpha,
    });
    annotate(moving);
  }

  function annotate(moving: boolean) {
    buttons.forEach((button, i) => {
      if (moving && i !== focused) return;
      const r = outline(i);
      button.style.transform = `translate(${r.left.toFixed(1)}px, ${r.top.toFixed(1)}px)`;
      button.style.width = `${(r.right - r.left).toFixed(1)}px`;
      button.style.height = `${(r.bottom - r.top).toFixed(1)}px`;
    });
    if (selected < 0 || !wide.matches) return;
    const r = outline(selected);
    const note = notes[selected];
    const y = clamp(r.y, 24, height - note.offsetHeight + 10);
    note.style.transform = `translateY(${y.toFixed(1)}px)`;
    // A hairline from the brick to its note, like a callout on a drawing.
    const from = r.x + 8;
    const [dx, dy] = [Math.max(0, note.offsetLeft - 14 - from), y - r.y];
    leader.style.transform = `translate(${from.toFixed(1)}px, ${r.y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
    leader.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
  }

  function tick(now: number) {
    frame = 0;
    try {
      if (!renderer?.ready()) return wake();
    } catch (error) {
      sleep();
      renderer = null;
      return fail(error);
    }
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    advance(Math.min(raw, 1 / 20));
    const done = resting();
    if (done) settle();
    // A few slow frames in a row: trade pixels for smoothness until things are still again.
    slow = raw > 0.03 && raw < 0.5 ? slow + 1 : 0;
    if (slow > 6 && coarse > 0.5) [coarse, slow] = [coarse - 0.2, 0];
    render(!done);
    if (done) last = 0;
    else wake();
  }

  function wake() {
    if (!frame && visible && !document.hidden && renderer) frame = requestAnimationFrame(tick);
  }

  function sleep() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  // ---- input ----

  let pointer = -1;
  let downX = 0;
  let downY = 0;
  let trail: { x: number; t: number }[] = [];

  canvas.addEventListener('pointerdown', (e) => {
    if (pointer !== -1 || e.button !== 0) return;
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    [downX, downY] = [e.clientX, e.clientY];
    trail = [{ x: e.clientX, t: e.timeStamp }];
    spin = 0;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) {
      if (e.pointerType === 'mouse') hover(pick(e.clientX, e.clientY));
      return;
    }
    const slop = e.pointerType === 'mouse' ? 4 : 9;
    if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) < slop) return;
    if (!dragging) {
      dragging = true;
      [downX, downY] = [e.clientX, e.clientY];
      hover(-1);
      canvas.classList.add('dragging');
    }
    const turn = 5.2 / Math.min(width, 620);
    azimuth -= (e.clientX - downX) * turn;
    // The tilt stretches a little past its limits and springs back on release.
    const want = tilt.x + (e.clientY - downY) * turn * 0.6;
    const held = clamp(want, 0.12, 1.05);
    tilt.x = held + (want - held) * 0.35;
    tilt.to = held;
    tilt.v = 0;
    [downX, downY] = [e.clientX, e.clientY];
    trail.push({ x: e.clientX, t: e.timeStamp });
    trail = trail.filter((p) => e.timeStamp - p.t < 90);
    wake();
  });

  function lifted(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    if (dragging) {
      dragging = false;
      canvas.classList.remove('dragging');
      const recent = trail.filter((p) => e.timeStamp - p.t < 90);
      const span = recent.length > 1 ? e.timeStamp - recent[0].t : 0;
      if (span > 0 && !calm.matches) {
        const speed = ((e.clientX - recent[0].x) / Math.max(span, 16)) * 1000;
        spin = clamp((-speed * 5.2) / Math.min(width, 620), -9, 9);
      }
      if (calm.matches) tilt.x = tilt.to;
      wake();
    } else if (e.type === 'pointerup') {
      const hit = pick(e.clientX, e.clientY);
      select(hit === selected ? -1 : hit);
    }
  }
  canvas.addEventListener('pointerup', lifted);
  canvas.addEventListener('pointercancel', lifted);
  canvas.addEventListener('pointerleave', () => hover(-1));

  function hover(i: number) {
    if (i === hovered) return;
    hovered = i;
    canvas.classList.toggle('over', i >= 0);
    retarget();
  }

  buttons.forEach((button, i) => {
    button.addEventListener('click', () => select(selected === i ? -1 : i));
    button.addEventListener('focus', () => {
      focused = button.matches(':focus-visible') ? i : -1;
      retarget();
    });
    button.addEventListener('blur', () => {
      focused = -1;
      retarget();
    });
    button.addEventListener('keydown', (e) => {
      const climb = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      const turn = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
      if (!climb && !turn) return;
      e.preventDefault();
      if (climb) buttons[clamp(i + climb, 0, count - 1)].focus();
      else if (calm.matches) azimuth += turn! * 0.4;
      else spin = clamp(spin + turn! * 1.6, -6, 6);
      wake();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || selected < 0) return;
    if (notes[selected].contains(document.activeElement)) buttons[selected].focus();
    select(-1);
  });

  // ---- lifecycle ----

  new ResizeObserver(() => {
    if (canvas.clientWidth === width && canvas.clientHeight === height) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    slide.to = selected >= 0 && wide.matches ? 1 : 0;
    // Draw in the same frame as the resize so the page never shows a stretched picture.
    if (width) render(false);
    wake();
  }).observe(canvas);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
    else sleep();
  }).observe(canvas);

  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()));
  calm.addEventListener('change', retarget);
  wide.addEventListener('change', () => {
    for (const el of [...notes, leader]) el.removeAttribute('style');
    retarget();
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    sleep();
    renderer = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(canvas, bricks);
    wake();
  });
  addEventListener('pagehide', (e) => {
    sleep();
    if (!e.persisted) renderer?.release();
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) wake();
  });

  // The chapters stack up in the order they happened, while the sculpture turns to face you.
  if (!calm.matches) {
    lift.forEach((s, i) => (s.x = Math.min(30, 88 - boxes[i].max[1]))); // start inside the frame
    wait.forEach((_, i) => (wait[i] = 0.1 + i * 0.11));
    alpha.fill(0);
    spin = 2.1;
    azimuth = REST_AZIMUTH - spin / 3.2;
  }
  root.classList.add('ready');
  wake();
}
