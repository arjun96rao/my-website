/** Wires the parts bin, the ripcord, the battle and the graph to one stage. */
import { bins, build, rival, type Build, type Slot } from './parts.ts';
import { arenas, Battle, toRpm, type ArenaId, type Top } from './physics.ts';
import { Ripcord, type PullResult } from './ripcord.ts';
import { floorAt, Scene, type Spark, type TopPose } from './scene.ts';

const WARM: [number, number, number] = [0.78, 0.36, 0.21];
const COOL: [number, number, number] = [0.25, 0.42, 0.55];
const DROP = 0.55;
/** How much larger the top is drawn on the workbench. */
const BENCH = 3.2;
const SLOTS = ['ring', 'disk', 'tip'] as const;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const span = (from: number, to: number, x: number) => clamp((x - from) / (to - from));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const rpm = (spin: number) => (Math.round(toRpm(spin) / 10) * 10).toLocaleString('en-US');

export function start(root: HTMLElement) {
  const $ = <T extends Element>(selector: string) => root.querySelector<T & HTMLElement>(selector)!;
  const canvas = $<HTMLCanvasElement>('canvas');
  const verdict = $('[data-verdict]');
  const pullNote = $('[data-pull-note]');
  const openButton = $<HTMLButtonElement>('[data-open]');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = Scene.create(canvas);
  if (!scene) {
    verdict.textContent = 'This toy needs WebGL, which this browser has turned off.';
    return;
  }

  const chosen = Object.fromEntries(
    SLOTS.map((slot) => [slot, $<HTMLInputElement>(`input[name="${slot}"]:checked`).value]),
  ) as Record<Slot, string>;
  const current = () => build(chosen.ring, chosen.disk, chosen.tip);

  let arena = $<HTMLInputElement>('input[name="arena"]:checked').value as ArenaId;
  let shownArena = arena;
  let presence = 0;

  let mode: 'bench' | 'drop' | 'battle' = 'bench';
  let battle: Battle | null = null;
  let clock = 0;
  let droppedAt = 0;
  let view = 0;
  let turn = 0.4;
  let turnSpeed = 0;
  let dragTurn = 0;
  let slowUntil = 0;
  let sparks: (Spark & { v: [number, number, number]; fade: number })[] = [];
  const drawn = [{ angle: 0 }, { angle: 1 }];

  /* The layered top: one number for how far apart it is, one swap at a time. */
  let apart = calm ? 0 : 1;
  let open = !calm;
  let motion: { at: number; from: number; to: number } | null = null;
  let swap: { at: number; from: number; slot: Slot; old: Build } | null = null;

  const setOpen = (next: boolean) => {
    if (open !== next || swap) motion = { at: clock, from: apart, to: next ? 1 : 0 };
    open = next;
    swap = null;
    openButton.textContent = next ? 'Clip together' : 'Take apart';
  };

  /** Falling shut accelerates, hits, and rattles once. */
  const clip = (t: number, from: number) => {
    if (t < 0.17) return from * (1 - (t / 0.17) ** 2.2);
    const s = t - 0.17;
    return 0.07 * Math.exp(-s * 16) * Math.abs(Math.sin(s * 24));
  };

  function assembly() {
    const slide: TopPose['slide'] = { ring: { x: 0, size: 1 }, disk: { x: 0, size: 1 }, tip: { x: 0, size: 1 } };
    let shown = current();
    let twist = 0;
    if (swap) {
      const t = clock - swap.at;
      apart = t < 0.44 ? mix(swap.from, 1, smooth(t / 0.22)) : clip(t - 0.44, 1);
      if (t < 0.31) {
        shown = swap.old;
        const k = span(0.14, 0.31, t) ** 2;
        slide[swap.slot] = { x: -7 * k, size: 1 - 0.85 * k };
      } else {
        const k = (1 - span(0.31, 0.45, t)) ** 2;
        slide[swap.slot] = { x: 7 * k, size: 1 - 0.85 * k };
      }
      twist = -0.6 * (1 - smooth(span(0.6, 0.74, t)));
      if (t > 0.95) { swap = null; apart = 0; }
    } else if (motion) {
      const t = clock - motion.at;
      apart = motion.to ? mix(motion.from, 1, 1 - (1 - clamp(t / 0.36)) ** 3) : clip(t, motion.from);
      twist = motion.to ? 0 : -0.6 * motion.from * (1 - smooth(span(0.15, 0.29, t)));
      if (t > 0.5) { apart = motion.to; motion = null; }
    }
    return { shown, slide, twist };
  }

  /* Stage changes */
  const toBench = () => {
    mode = 'bench';
    battle = null;
    sparks = [];
    root.dataset.mode = mode;
  };

  function choose(slot: Slot, id: string) {
    if (chosen[slot] === id) return;
    const old = current();
    chosen[slot] = id;
    if (mode !== 'bench') toBench();
    if (calm) apart = 0;
    else swap = { at: clock, from: apart, slot, old };
    motion = null;
    open = false;
    openButton.textContent = 'Take apart';
    const part = bins[slot].find((p) => p.id === id)!;
    $(`[data-name="${slot}"]`).textContent = part.name;
    $(`[data-note="${slot}"]`).textContent = part.note;
  }

  function launch(result: PullResult) {
    battle = new Battle(arenas[arena], current(), rival, result.quality, result.slips * 0.25, Math.random());
    mode = 'drop';
    root.dataset.mode = mode;
    droppedAt = clock;
    sparks = [];
    graph.begin(battle);
    const speed = `${rpm(battle.you.launch)} rpm`;
    pullNote.textContent = result.slips
      ? `${speed}, ${result.slips === 1 ? 'one slip' : `${result.slips} slips`}`
      : `${speed}, clean pull`;
    verdict.textContent = 'Same rival every time: notched ring, heavy disk, ball tip.';
  }

  /** Say what happened, and which part did it. */
  function explain(b: Battle) {
    const { winner, by, time } = b.outcome!;
    const { ring, disk, tip } = b.you.build;
    const at = `${time.toFixed(1)} s`;
    if (winner === 'you' && by === 'knockout')
      return `Ring-out at ${at}. ${tip.id === 'flat' ? 'The flat tip dug in, hunted, and shoved the rival into a pocket.' : 'One good hit found an open pocket.'} The kadai has none.`;
    if (winner === 'you')
      return `Outspun the rival at ${at} with ${rpm(b.you.spin)} rpm left. ${
        disk.id === 'rim' ? 'Weight at the rim held on to its spin.' : tip.id === 'sharp' ? 'The sharp tip wasted almost nothing.' : 'You simply lost less along the way.'
      }`;
    if (by === 'knockout')
      return `Knocked out at ${at} with ${rpm(b.you.spin)} rpm unused. ${
        tip.id === 'flat' ? 'Close quarters cut both ways.' : 'Endurance means little next to an open pocket and no grip.'
      }`;
    if (b.you.launch < b.rival.launch * 0.82) return `Outspun at ${at}. That pull left you short of spin from the start.`;
    return `Outspun at ${at}. ${
      tip.id === 'flat'
        ? b.arena.id === 'kadai' ? 'With no pockets to aim for, the flat tip only burned its own spin.' : 'The flat tip spent its spin before it landed the hit it needed.'
        : ring.id === 'notched' ? 'Every bite the ring took cost you spin too.'
        : disk.id === 'core' ? 'The light core started fast but had little to keep it going.'
        : 'The rival simply had more spin in hand.'
    }`;
  }

  /* Spin over time */
  const graph = (() => {
    const svg = $<SVGSVGElement>('[data-graph]');
    const line = (name: string) => svg.querySelector<SVGPathElement>(`[data-line="${name}"]`)!;
    const label = (name: string) => $(`[data-label="${name}"]`);
    const seconds = $('[data-seconds]');
    // A line stops, rather than falls, when its top is knocked out.
    let points: [number, number | null, number | null][] = [];
    const reading = (top: Top) => (top.state === 'out' ? null : top.spin);
    let last: [number, number][] = [];
    let top = 1;
    let next = 0;
    let done = false;

    function draw() {
      const { clientWidth: w, clientHeight: h } = svg;
      const end = points.length ? points[points.length - 1][0] : 0;
      const range = Math.max(6, end, last.length ? last[last.length - 1][0] : 0) * 1.02;
      const x = (t: number) => ((t / range) * (w - 44)).toFixed(1);
      const y = (v: number) => (h - 2 - (v / top) * (h - 10)).toFixed(1);
      const path = (list: (number | null)[][], i: number) =>
        list.filter((p) => p[i] !== null).map((p, k) => `${k ? 'L' : 'M'}${x(p[0]!)} ${y(p[i]!)}`).join('');
      line('you').setAttribute('d', path(points, 1));
      line('rival').setAttribute('d', path(points, 2));
      line('last').setAttribute('d', path(last, 1));
      seconds.textContent = `${Math.round(range)} s`;
      if (!points.length) return;
      const tail = (i: 1 | 2) => {
        let k = points.length - 1;
        while (k > 0 && points[k][i] === null) k--;
        return { t: Number(x(points[k][0])), v: Number(y(points[k][i]!)), cut: k < points.length - 1 };
      };
      const you = tail(1);
      const foe = tail(2);
      line('cut').setAttribute('d', [you, foe].filter((e) => e.cut).map((e) => `M${e.t - 4} ${e.v - 4}l8 8m0-8l-8 8`).join(''));
      const a = you.v;
      const b = foe.v;
      // Keep the two labels from sitting on top of each other.
      const push = Math.max(0, 15 - Math.abs(a - b)) / 2;
      const place = (name: string, end: typeof you, at: number, shift: number) => {
        label(name).style.transform = `translate(${end.t + (end.cut ? 9 : 6)}px, ${Math.min(h - 16, Math.max(-4, at + shift - 9))}px)`;
      };
      const up = a <= b ? -push : push;
      place('you', you, Math.min(a, h - (a > b ? 0 : 16)), up);
      place('rival', foe, Math.min(b, h - (b >= a ? 0 : 16)), -up);
    }

    return {
      begin(b: Battle) {
        last = points.filter((p) => p[1] !== null).map(([t, you]) => [t, you!]);
        points = [[0, b.you.spin, b.rival.spin]];
        top = Math.max(b.you.launch, b.rival.launch, ...last.map((p) => p[1])) * 1.02;
        next = 0;
        done = false;
        svg.parentElement!.dataset.live = '';
        draw();
      },
      push(b: Battle) {
        if (done || b.time < next) return;
        next = b.time + 1 / 24;
        points.push([b.time, reading(b.you), reading(b.rival)]);
        done = !!b.outcome && b.time > b.outcome.time + 1.4;
        draw();
      },
      draw,
    };
  })();
  new ResizeObserver(() => graph.draw()).observe($('[data-graph]'));

  /* Controls */
  for (const slot of SLOTS)
    root.querySelectorAll<HTMLInputElement>(`input[name="${slot}"]`).forEach((input) =>
      input.addEventListener('change', () => choose(slot, input.value)),
    );
  root.querySelectorAll<HTMLInputElement>('input[name="arena"]').forEach((input) =>
    input.addEventListener('change', () => {
      arena = input.value as ArenaId;
      if (mode !== 'bench') toBench();
      verdict.textContent =
        arena === 'kadai'
          ? 'Slick steel, steep sides, no pockets. Nobody gets knocked out of a wok.'
          : 'Grippy plastic, a shallow dish and three open pockets.';
    }),
  );
  openButton.addEventListener('click', () => {
    if (mode !== 'bench') toBench();
    setOpen(!open);
  });

  // Tap a layer to swap it. Drag sideways to turn the top; vertical swipes still scroll.
  let press: { x: number; y: number; moved: boolean; last: number } | null = null;
  const local = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top] as const;
  };
  canvas.addEventListener('pointerdown', (event) => {
    press = { x: event.clientX, y: event.clientY, moved: false, last: event.clientX };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (press) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press.moved = true;
      dragTurn += (press.last - event.clientX) * 0.012;
      press.last = event.clientX;
    } else if (mode === 'bench' && event.pointerType === 'mouse') {
      canvas.style.cursor = scene.pick(benchPose(), ...local(event)) ? 'pointer' : '';
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    const tapped = press && !press.moved;
    press = null;
    if (!tapped || mode !== 'bench') return;
    const slot = scene.pick(benchPose(), ...local(event));
    if (!slot) return;
    const list = bins[slot];
    const next = list[(list.findIndex((p) => p.id === chosen[slot]) + 1) % list.length];
    const input = $<HTMLInputElement>(`input[name="${slot}"][value="${next.id}"]`);
    input.checked = true;
    choose(slot, next.id);
  });
  for (const type of ['pointercancel', 'pointerleave'] as const) canvas.addEventListener(type, () => { press = null; });

  const ripcord = new Ripcord($('[data-rip]'), {
    onGrab() {
      if (mode !== 'bench') toBench();
      if (open || swap || motion) setOpen(false);
      pullNote.textContent = 'Keep it steady';
    },
    onPull(speed) { turnSpeed = Math.min(speed * 9, 60); },
    onSlip(count) { pullNote.textContent = count === 1 ? 'Slip! The gear skipped a tooth' : `Slip! ${count} so far`; },
    onLaunch: launch,
    onCancel() { pullNote.textContent = 'Pull right to the end'; },
  });
  $('[data-steady]').addEventListener('click', () => ripcord.steady());

  /* Drawing */
  function benchPose(parts = { shown: current(), slide: { ring: { x: 0, size: 1 }, disk: { x: 0, size: 1 }, tip: { x: 0, size: 1 } }, twist: 0 }): TopPose {
    return {
      build: parts.shown, slide: parts.slide, twist: parts.twist, apart,
      color: WARM, scale: BENCH, position: [0, mix(9.5, 5, clamp(apart)), 0],
      tilt: 0, phase: 0, angle: turn, blur: smooth(span(20, 60, turnSpeed)),
    };
  }

  function battlePose(top: Top, i: number, drop: number, dt: number): TopPose {
    drawn[i].angle += Math.min(top.spin, 27) * dt;
    const floor = floorAt(battle!.arena.id, top.x, top.y) - top.fall;
    const fall = 1 - drop * drop;
    const mine = i === 0;
    return {
      build: top.build, color: mine ? WARM : COOL, apart: 0, twist: 0,
      slide: { ring: { x: 0, size: 1 }, disk: { x: 0, size: 1 }, tip: { x: 0, size: 1 } },
      scale: mine ? mix(BENCH, 1, smooth(drop)) : 1,
      position: [
        mine ? top.x * smooth(drop) : top.x,
        floor + (mine ? 9.5 : 16) * fall,
        mine ? top.y * smooth(drop) : top.y,
      ],
      tilt: top.tilt, phase: top.phase, angle: drawn[i].angle, blur: smooth(span(18, 62, top.spin)),
    };
  }

  function strike(b: Battle) {
    for (const hit of b.hits) {
      if (hit.force < 9) continue;
      const count = Math.min(calm ? 3 : 16, Math.round(hit.force / 5));
      const y = floorAt(b.arena.id, hit.x, hit.y) + 2;
      for (let i = 0; i < count; i++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        const out = (0.4 + Math.random()) * (16 + hit.force * 0.35);
        const spread = (Math.random() - 0.5) * out * 0.7;
        sparks.push({
          a: [hit.x, y, hit.y], b: [hit.x, y, hit.y], life: 1, fade: 2 + Math.random() * 2.4,
          v: [-hit.ny * side * out + hit.nx * spread, 6 + Math.random() * 22, hit.nx * side * out + hit.ny * spread],
        });
      }
    }
    if (sparks.length > 140) sparks.splice(0, sparks.length - 140);
  }

  function frame(dt: number) {
    clock += dt;
    // Swap arenas behind a quick fade to paper.
    presence += ((arena === shownArena ? 1 : 0) - presence) * Math.min(1, dt * (arena === shownArena ? 7 : 22));
    if (arena !== shownArena && presence < 0.06) shownArena = arena;
    const goal = mode === 'bench' ? 0 : 1;
    view = calm ? goal : view + (goal - view) * (1 - Math.exp(-dt * (goal ? 5.5 : 7)));

    const tops: TopPose[] = [];
    if (mode === 'bench') {
      if (!root.querySelector('[data-pulling]')) turnSpeed *= Math.exp(-dt * 3);
      turn += (Math.min(turnSpeed, 27) + (calm ? 0 : 0.22)) * dt + dragTurn;
      dragTurn = 0;
      tops.push(benchPose(assembly()));
    } else if (battle) {
      const drop = calm ? 1 : clamp((clock - droppedAt) / DROP);
      if (drop >= 1) {
        mode = 'battle';
        const had = battle.outcome;
        battle.advance(clock < slowUntil ? dt * 0.3 : dt);
        strike(battle);
        graph.push(battle);
        if (battle.outcome && !had) {
          if (battle.outcome.by === 'knockout' && !calm) slowUntil = clock + 0.7;
          verdict.textContent = explain(battle);
          root.dataset.mode = 'done';
        }
      }
      tops.push(battlePose(battle.you, 0, drop, dt), battlePose(battle.rival, 1, drop, dt));
    }

    sparks = sparks.filter((s) => (s.life -= s.fade * dt) > 0);
    for (const s of sparks) {
      s.v[1] -= 70 * dt;
      s.a = [s.a[0] + s.v[0] * dt, s.a[1] + s.v[1] * dt, s.a[2] + s.v[2] * dt];
      s.b = [s.a[0] - s.v[0] * 0.05, s.a[1] - s.v[1] * 0.05, s.a[2] - s.v[2] * 0.05];
    }
    scene!.render({ arena: shownArena, presence: presence * mix(0.62, 1, view), view, tops, sparks });
  }

  /* Only run while the toy is on screen. */
  let visible = false;
  let before = 0;
  const loop = (now: number) => {
    if (!visible) return;
    const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
    before = now;
    ripcord.tick(now, dt);
    frame(dt);
    requestAnimationFrame(loop);
  };
  new IntersectionObserver((list) => {
    const { isIntersecting } = list[list.length - 1];
    if (isIntersecting && !visible) {
      visible = true;
      before = performance.now();
      requestAnimationFrame(loop);
    } else if (!isIntersecting) visible = false;
  }).observe(root);
  openButton.textContent = open ? 'Clip together' : 'Take apart';
  root.dataset.ready = '';
}
