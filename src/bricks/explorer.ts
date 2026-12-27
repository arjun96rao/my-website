import { chapters } from '../copy/chapters';
import { boxOf, createRenderer, type Renderer } from './renderer';

const OPEN = 9; // how far the chosen brick rises, in mm
const CLEAR = 15; // extra air above it
const NUDGE = 2; // hover and focus
const REST_AZIMUTH = 0.62;
const REST_TILT = 0.4;
const FOV = 0.3;
const BROAD = 108; // widest the sculpture gets as it turns, in mm
const TURN = 5.2; // radians for a drag across the sculpture
const PASSES = 8; // frames blended into the resting picture

type V3 = [number, number, number];
type Spring = { x: number; v: number; to: number };

const spring = (x: number): Spring => ({ x, v: 0, to: x });
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// Bricks are solid: they push what sits on them and click when they land.
function land(s: Spring, floor: number, v: number) {
  if (s.x >= floor) return;
  s.x = floor;
  if (s.v < v) s.v = v + (v - s.v) * 0.22;
}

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

  // below[i]: bricks somewhere under i. rides[i]: everything that must rise when i does.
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
  const heights = new Float32Array(count);
  const slide = spring(0); // sculpture steps aside for the note
  const rise = spring(0); // camera follows the taller stack
  let azimuth = REST_AZIMUTH;
  let spin = 0;
  const tilt = spring(REST_TILT);
  let dragging = false;

  let width = 0;
  let height = 0;
  let room = 0; // width left of the open note
  let noteHeight = 0;

  let frame = 0;
  let last = 0;
  let slow = 0; // consecutive slow frames while moving
  let coarse = 1; // resolution while moving, lowered once if the device cannot keep up
  let pass = 0; // 0 while anything moves, then counts up to PASSES
  let visible = true;
  const viewProj = new Float32Array(16);
  let eye: V3 = [0, 0, 0];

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
    measure();
    retarget();
  }

  function measure() {
    if (selected < 0 || !wide.matches) return;
    room = notes[selected].offsetLeft - 24;
    noteHeight = notes[selected].offsetHeight;
  }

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
        alpha[i] = Math.min(1, alpha[i] + h / 0.08);
        // Upper bricks are on softer springs, so the stack opens and closes as a wave.
        step(s, 190 - bricks[i].y * 4.5, 0.62, h);
        land(s, 0, 0);
        for (const j of below[i]) land(s, lift[j].x, lift[j].v);
      }
      step(slide, 90, 0.86, h);
      if (wait[count - 1] <= 0) step(rise, 90, 0.9, h);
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
        const pad = k === 1 ? Math.max(0, 3.5 - (max[1] - min[1]) / 2) : 0;
        const [a, b] = [(min[k] - pad - o) / d[k], (max[k] + (k === 1 ? 1.2 : 0) + pad - o) / d[k]];
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near <= far && near < best) [best, hit] = [near, i];
    });
    return hit;
  }

  function render(moving: boolean) {
    if (!width) return;
    const scale = Math.min(2, devicePixelRatio) * (moving ? coarse : 1);
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    if (canvas.width !== w || canvas.height !== h) {
      [canvas.width, canvas.height] = [w, h];
      pass = 0;
    }
    if (!renderer?.ready()) return;
    aim();
    lift.forEach((s, i) => (heights[i] = s.x));
    renderer.draw({ pass, viewProj, eye, azimuth, lift: heights, alpha });
    canvas.classList.add('drawn');
    if (!pass) annotate(moving);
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
    const y = clamp(r.y, 24, height - noteHeight + 10);
    notes[selected].style.transform = `translateY(${y.toFixed(1)}px)`;
    // A hairline from the brick to its note, like a callout on a drawing.
    const from = r.x + 8;
    const [dx, dy] = [Math.max(0, room + 10 - from), y - r.y];
    leader.style.transform = `translate(${from.toFixed(1)}px, ${r.y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
    leader.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
  }

  function tick(now: number) {
    frame = 0;
    try {
      if (!renderer?.ready()) return request();
    } catch (error) {
      sleep();
      renderer = null;
      return fail(error);
    }
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    if (!pass) {
      advance(Math.min(dt, 1 / 20));
      slow = dt > 0.04 ? slow + 1 : 0;
      if (slow > 3) coarse = 0.7;
    }
    const done = resting();
    if (done && !pass) settle();
    render(!done);
    if (done && ++pass === PASSES) last = 0;
    else request();
  }

  function request() {
    if (!frame && visible && !document.hidden && renderer) frame = requestAnimationFrame(tick);
  }

  function wake() {
    pass = 0;
    request();
  }

  function sleep() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  const page = document.documentElement.classList;
  const life = new AbortController();
  const signal = life.signal;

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
  }, { signal });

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
    const turn = TURN / Math.min(width, 620);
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
  }, { signal });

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
        spin = clamp((-speed * TURN) / Math.min(width, 620), -9, 9);
      }
      if (calm.matches) tilt.x = tilt.to;
      wake();
    } else if (e.type === 'pointerup') {
      const hit = pick(e.clientX, e.clientY);
      select(hit === selected ? -1 : hit);
    }
  }
  canvas.addEventListener('pointerup', lifted, { signal });
  canvas.addEventListener('pointercancel', lifted, { signal });
  canvas.addEventListener('pointerleave', () => hover(-1), { signal });

  function hover(i: number) {
    if (i === hovered) return;
    hovered = i;
    canvas.classList.toggle('over', i >= 0);
    retarget();
  }

  buttons.forEach((button, i) => {
    button.addEventListener('click', () => select(selected === i ? -1 : i), { signal });
    button.addEventListener('focus', () => {
      focused = button.matches(':focus-visible') ? i : -1;
      retarget();
    }, { signal });
    button.addEventListener('blur', () => {
      focused = -1;
      retarget();
    }, { signal });
    button.addEventListener('keydown', (e) => {
      const climb = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      const turn = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
      if (!climb && !turn) return;
      e.preventDefault();
      if (climb) buttons[clamp(i + climb, 0, count - 1)].focus();
      else if (calm.matches) azimuth += turn! * 0.4;
      else spin = clamp(spin + turn! * 1.6, -6, 6);
      wake();
    }, { signal });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || selected < 0) return;
    if (notes[selected].contains(document.activeElement)) buttons[selected].focus();
    select(-1);
  }, { signal });

  const resized = new ResizeObserver(() => {
    if (canvas.clientWidth === width && canvas.clientHeight === height) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    measure();
    wake();
    // Draw in the same frame as the resize so the page never shows a stretched picture.
    render(false);
  });
  resized.observe(canvas);

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
    else sleep();
  });
  seen.observe(canvas);

  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()), { signal });
  calm.addEventListener('change', retarget, { signal });
  const unplace = () => [...notes, leader].forEach((el) => el.removeAttribute('style'));
  wide.addEventListener('change', () => {
    unplace();
    measure();
    retarget();
  }, { signal });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    sleep();
    renderer = null;
    canvas.classList.remove('drawn');
    // Show the plain list until the context comes back.
    unplace();
    page.remove('bricks-3d');
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = createRenderer(canvas, bricks);
    if (!renderer) return;
    page.add('bricks-3d');
    wake();
  }, { signal });
  addEventListener('pagehide', (e) => {
    sleep();
    if (e.persisted) return;
    life.abort();
    resized.disconnect();
    seen.disconnect();
    renderer?.release();
  }, { signal });
  addEventListener('pageshow', wake, { signal });

  // The chapters stack up in the order they happened, while the sculpture turns to face you.
  if (!calm.matches) {
    lift.forEach((s) => (s.x = OPEN + CLEAR));
    rise.x = 1; // framed for the tall stack until the last brick is in
    wait.forEach((_, i) => (wait[i] = i * 0.06));
    alpha.fill(0);
    spin = 2.1;
    azimuth = REST_AZIMUTH - spin / 3.2;
  }
  root.classList.add('ready');
  wake();
}
