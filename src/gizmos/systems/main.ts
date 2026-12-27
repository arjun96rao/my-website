/** Wires the parts bin, the ripcord, the battle and the graph to one stage. */
import { bins, build, LOCK, rival, type Build, type Slot } from './parts.ts';
import { arenas, Battle, toRpm, type ArenaId, type Top } from './physics.ts';
import { Ripcord, type PullResult } from './ripcord.ts';
import { floorAt, MAX_SPARKS, Scene, type Frame, type Spark, type TopPose } from './scene.ts';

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
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Without WebGL2 the top becomes a still drawing. Everything else still runs.
  const scene = Scene.create(canvas, () => wake());
  const still = $<SVGSVGElement>('[data-still]');
  const drawStill = () => {
    for (const slot of SLOTS) still.querySelector(`[data-layer="${slot}"]`)?.setAttribute('href', `#part-${chosen[slot]}`);
  };
  if (!scene) {
    canvas.hidden = true;
    for (const element of root.querySelectorAll('[data-flat]')) element.removeAttribute('hidden');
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
  const sparks = Array.from({ length: MAX_SPARKS }, (): Spark => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, fade: 1 }));
  let nextSpark = 0;
  const douse = () => { for (const s of sparks) s.life = 0; };

  // One pose per top and one frame, rewritten in place.
  const pose = (mine: boolean): TopPose => ({
    build: rival, mine, position: [0, 0, 0], scale: 1, tilt: 0, phase: 0, angle: mine ? 0 : 1,
    blur: 0, apart: 0, slide: { ring: 0, disk: 0, tip: 0 }, twist: 0,
  });
  const yours = pose(true);
  const theirs = pose(false);
  const picture: Frame = { arena, presence: 0, view: 0, tops: [yours, theirs], count: 1, sparks };

  /* The layered top: one number for how far apart it is, one swap at a time. */
  let apart = calm ? 0 : 1;
  let closing: { at: number; from: number } | null = null;
  let swap: { at: number; from: number; slot: Slot; old: Build } | null = null;

  /** Falling shut accelerates, hits, and rattles once. */
  const clip = (t: number, from: number) => {
    if (t < 0.17) return from * (1 - (t / 0.17) ** 2.2);
    const s = t - 0.17;
    return 0.07 * Math.exp(-s * 16) * Math.abs(Math.sin(s * 24));
  };
  /** The lock turns until the lugs hit their stops, then kicks back a hair. */
  const lock = (t: number) => {
    if (t < 0) return -LOCK;
    if (t < 0.11) return -LOCK * (1 - (t / 0.11) ** 1.8);
    const s = t - 0.11;
    return -0.07 * Math.exp(-s * 20) * Math.abs(Math.sin(s * 28));
  };

  /** Pose the top on the workbench. Laid open, the ring's slots line up with the lugs. */
  function assemble() {
    const { slide } = yours;
    yours.build = current();
    slide.ring = slide.disk = slide.tip = 0;
    yours.twist = -LOCK * apart;
    if (swap) {
      const t = clock - swap.at;
      // Far enough to carry the widest ring clean off the stage.
      const away = scene ? scene.span / BENCH + 3 : 0;
      apart = t < 0.48 ? mix(swap.from, 1, smooth(span(0.05, 0.24, t))) : clip(t - 0.48, 1);
      if (t < 0.32) {
        yours.build = swap.old;
        slide[swap.slot] = -away * span(0.14, 0.32, t) ** 2;
      } else slide[swap.slot] = away * (1 - span(0.32, 0.48, t)) ** 2;
      yours.twist = t < 0.48 ? -LOCK * Math.max(swap.from, smooth(t / 0.09)) : lock(t - 0.68);
      if (t > 1) { swap = null; apart = yours.twist = 0; }
    } else if (closing) {
      const t = clock - closing.at;
      apart = clip(t, closing.from);
      yours.twist = lock(t - 0.2);
      if (t > 0.52) { closing = null; apart = yours.twist = 0; }
    }
  }

  /* Stage changes */
  const toBench = () => {
    mode = 'bench';
    battle = null;
    douse();
    wake();
  };

  function choose(slot: Slot, id: string) {
    if (chosen[slot] === id) return;
    const old = current();
    chosen[slot] = id;
    if (mode !== 'bench') toBench();
    if (calm) apart = 0;
    else swap = { at: clock, from: apart, slot, old };
    closing = null;
    const part = bins[slot].find((p) => p.id === id)!;
    verdict.textContent = `${part.name}. ${part.note}.`;
    drawStill();
    wake();
  }

  function launch(result: PullResult) {
    battle = new Battle(arenas[arena], current(), rival, result.quality, result.slips * 0.25, Math.random());
    mode = 'drop';
    droppedAt = clock;
    douse();
    graph.begin(battle);
    const speed = `${rpm(battle.you.launch)} rpm`;
    pullNote.textContent = result.slips
      ? `${speed}, ${result.slips === 1 ? 'one slip' : `${result.slips} slips`}`
      : `${speed}, clean pull`;
    verdict.textContent = '';
  }

  /** Say what happened, and which part did it. */
  function explain(b: Battle) {
    const { winner, by, time } = b.outcome!;
    const { ring, disk, tip } = b.you.build;
    const at = `${time.toFixed(1)} s`;
    if (winner === 'you' && by === 'knockout')
      return `Ring-out at ${at}: ${tip.id === 'flat' ? 'the flat tip dug in and shoved the rival into a pocket.' : 'one good hit found an open pocket.'}`;
    if (winner === 'you')
      return `Outspun the rival at ${at}: ${
        disk.id === 'rim' ? 'weight at the rim holds on to its spin.'
        : tip.id === 'sharp' ? 'the sharp tip wastes almost nothing.'
        : `you had ${rpm(b.you.spin)} rpm to spare.`
      }`;
    if (by === 'knockout')
      return `Knocked out at ${at}: ${
        tip.id === 'flat' ? 'a tip that hunts can also find the pockets.' : 'endurance means little beside an open pocket.'
      }`;
    if (b.you.launch < b.rival.launch * 0.82) return `Outspun at ${at}: that pull left you short of spin from the start.`;
    return `Outspun at ${at}: ${
      tip.id === 'flat'
        ? b.arena.id === 'kadai' ? 'with no pockets to aim for, the flat tip only burned its own spin.' : 'the flat tip spent its spin before it landed the hit it needed.'
        : ring.id === 'notched' ? 'every bite the ring took cost you spin too.'
        : disk.id === 'core' ? 'the light core started fast but had little to keep it going.'
        : 'the rival had more spin in hand.'
    }`;
  }

  /* Spin over time */
  const graph = (() => {
    const svg = $<SVGSVGElement>('[data-graph]');
    const line = (name: string) => svg.querySelector<SVGPathElement>(`[data-line="${name}"]`)!;
    const label = (name: string) => $(`[data-label="${name}"]`);
    // A line stops, rather than falls, when its top is knocked out.
    let points: [number, number | null, number | null][] = [];
    const reading = (top: Top) => (top.state === 'out' ? null : top.spin);
    let top = 1;
    let critical = 0;
    let next = 0;
    let done = true;

    function draw() {
      const { clientWidth: w, clientHeight: h } = svg;
      const end = points.length ? points[points.length - 1][0] : 0;
      const range = Math.max(6, end) * 1.02;
      const x = (t: number) => ((t / range) * (w - 44)).toFixed(1);
      const y = (v: number) => (h - 2 - (v / top) * (h - 10)).toFixed(1);
      const path = (list: (number | null)[][], i: number) =>
        list.filter((p) => p[i] !== null).map((p, k) => `${k ? 'L' : 'M'}${x(p[0]!)} ${y(p[i]!)}`).join('');
      line('you').setAttribute('d', path(points, 1));
      line('rival').setAttribute('d', path(points, 2));
      if (!points.length) return;
      const wobble = Math.round(Number(y(critical))) + 0.5;
      line('wobble').setAttribute('d', `M0 ${wobble}H${w - 44}`);
      label('wobble').style.transform = `translate(0, ${wobble - 16}px)`;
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
        points = [[0, b.you.spin, b.rival.spin]];
        top = Math.max(b.you.launch, b.rival.launch) * 1.02;
        critical = b.you.critical;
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
          : 'Grippy plastic, a shallow dish, and three open pockets.';
      wake();
    }),
  );

  // Tap a layer to swap it. Drag sideways to turn the top; vertical swipes still scroll.
  let press: { id: number; x: number; y: number; last: number; tap: boolean; turning: boolean } | null = null;
  const layerAt = (event: PointerEvent) => {
    if (!scene || mode !== 'bench' || swap || closing) return null;
    const box = canvas.getBoundingClientRect();
    return scene.pick(yours, event.clientX - box.left, event.clientY - box.top);
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (press || event.button !== 0) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, last: event.clientX, tap: true, turning: false };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!press) {
      if (event.pointerType === 'mouse') canvas.style.cursor = layerAt(event) ? 'pointer' : '';
      return;
    }
    if (event.pointerId !== press.id) return;
    const dx = Math.abs(event.clientX - press.x);
    const dy = Math.abs(event.clientY - press.y);
    if (dx > 6 || dy > 6) press.tap = false;
    if (!press.turning && dx > 6 && dx > dy) {
      press.turning = true;
      press.last = event.clientX;
      canvas.setPointerCapture(event.pointerId);
    }
    if (!press.turning) return;
    if (!battle) dragTurn += (press.last - event.clientX) * 0.012;
    press.last = event.clientX;
    wake();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== press?.id) return;
    const { tap } = press;
    press = null;
    if (!tap) return;
    if (battle?.outcome) return toBench();
    const slot = layerAt(event);
    if (!slot) return;
    const list = bins[slot];
    const next = list[(list.findIndex((p) => p.id === chosen[slot]) + 1) % list.length];
    $<HTMLInputElement>(`input[name="${slot}"][value="${next.id}"]`).checked = true;
    choose(slot, next.id);
  });
  const letGo = (event: PointerEvent) => { if (event.pointerId === press?.id) press = null; };
  canvas.addEventListener('pointercancel', letGo);
  canvas.addEventListener('pointerleave', letGo);

  const ripcord = new Ripcord($('[data-rip]'), {
    onGrab() {
      if (mode !== 'bench') toBench();
      if (swap || (apart && !closing)) closing = { at: clock, from: apart };
      swap = null;
      pullNote.textContent = 'Keep it steady';
      wake();
    },
    onPull(speed) { turnSpeed = Math.min(speed * 9, 60); },
    onSlip(count) { pullNote.textContent = count === 1 ? 'Slip. The gear skipped a tooth.' : `Slip. ${count} so far.`; },
    onLaunch: launch,
    onCancel() { pullNote.textContent = 'Pull right to the end'; },
  });

  /* Drawing */
  function poseBench() {
    assemble();
    yours.apart = apart;
    yours.scale = BENCH;
    yours.position[0] = yours.position[2] = 0;
    yours.position[1] = mix(9.5, 5, clamp(apart));
    yours.tilt = yours.phase = 0;
    yours.angle = turn;
    yours.blur = smooth(span(20, 60, turnSpeed));
  }

  function poseBattle(pose: TopPose, top: Top, drop: number, dt: number) {
    const landed = pose.mine ? smooth(drop) : 1;
    pose.build = top.build;
    pose.apart = pose.twist = pose.slide.ring = pose.slide.disk = pose.slide.tip = 0;
    pose.scale = mix(BENCH, 1, landed);
    pose.position[0] = top.x * landed;
    pose.position[1] = floorAt(battle!.arena.id, top.x, top.y) - top.fall + (pose.mine ? 9.5 : 16) * (1 - drop * drop);
    pose.position[2] = top.y * landed;
    pose.tilt = top.tilt;
    pose.phase = top.phase;
    pose.angle += Math.min(top.spin, 27) * dt;
    pose.blur = smooth(span(18, 62, top.spin));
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
        const s = sparks[nextSpark];
        nextSpark = (nextSpark + 1) % MAX_SPARKS;
        s.x = hit.x; s.y = y; s.z = hit.y;
        s.vx = -hit.ny * side * out + hit.nx * spread;
        s.vy = 6 + Math.random() * 22;
        s.vz = hit.nx * side * out + hit.ny * spread;
        s.life = 1;
        s.fade = 2 + Math.random() * 2.4;
      }
    }
  }

  /** Draw one frame. Returns whether anything will still be moving in the next. */
  function frame(dt: number) {
    clock += dt;
    // Swap arenas behind a quick fade to paper.
    const settled = arena === shownArena;
    presence += ((settled ? 1 : 0) - presence) * Math.min(1, dt * (settled ? 7 : 22));
    if (!settled && presence < 0.06) shownArena = arena;
    if (settled && presence > 0.995) presence = 1;
    const goal = mode === 'bench' ? 0 : 1;
    view = calm ? goal : view + (goal - view) * (1 - Math.exp(-dt * (goal ? 5.5 : 7)));
    if (Math.abs(goal - view) < 0.001) view = goal;
    let moving = presence < 1 || view !== goal;

    if (!battle) {
      if (!ripcord.pulling) turnSpeed = turnSpeed < 0.02 ? 0 : turnSpeed * Math.exp(-dt * 3);
      turn += (Math.min(turnSpeed, 27) + (calm ? 0 : 0.22)) * dt + dragTurn;
      dragTurn = 0;
      poseBench();
      moving ||= !calm || turnSpeed > 0 || !!swap || !!closing;
    } else {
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
        }
      }
      poseBattle(yours, battle.you, drop, dt);
      poseBattle(theirs, battle.rival, drop, dt);
      moving ||= !battle.settled;
    }

    for (const s of sparks) {
      if (s.life <= 0) continue;
      s.life -= s.fade * dt;
      s.vy -= 70 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      moving = true;
    }
    picture.arena = shownArena;
    picture.presence = presence * mix(0.62, 1, view);
    picture.view = view;
    picture.count = battle ? 2 : 1;
    scene?.render(picture);
    return moving;
  }

  /* Run only while something moves, on screen, in a tab someone is looking at. */
  let visible = false;
  let running = false;
  let before = 0;
  const loop = (now: number) => {
    running = visible && !document.hidden;
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
    before = now;
    ripcord.tick(now, dt);
    running = frame(dt) || !ripcord.idle;
    if (running) requestAnimationFrame(loop);
  };
  function wake() {
    if (running || !visible || document.hidden) return;
    running = true;
    before = performance.now();
    requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', wake);
  new IntersectionObserver((list) => {
    visible = list[list.length - 1].isIntersecting;
    wake();
  }).observe(root);
  if (!scene) drawStill();
}
