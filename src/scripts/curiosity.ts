type Tile = 'path' | 'grass' | 'water' | 'tree' | 'house' | 'exit';
type Mode = 'idle' | 'walk' | 'fight' | 'done';

const COLS = 14;
const ROWS = 9;
const TILE = 16;
const W = COLS * TILE;
const H = ROWS * TILE;
const RATES = ['Sparse', 'Common', 'Thick'] as const;
const RATE_P = [0.18, 0.42, 0.78];

const DEFAULT_MAP: Tile[][] = [
  ['tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree'],
  ['tree', 'grass', 'grass', 'path', 'path', 'grass', 'grass', 'grass', 'path', 'path', 'grass', 'grass', 'grass', 'tree'],
  ['tree', 'grass', 'grass', 'path', 'grass', 'grass', 'grass', 'grass', 'grass', 'path', 'grass', 'grass', 'grass', 'tree'],
  ['tree', 'path', 'path', 'path', 'grass', 'grass', 'tree', 'grass', 'grass', 'path', 'path', 'path', 'path', 'tree'],
  ['tree', 'path', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'path', 'grass', 'tree'],
  ['tree', 'house', 'path', 'grass', 'grass', 'grass', 'grass', 'tree', 'grass', 'grass', 'path', 'path', 'exit', 'tree'],
  ['tree', 'path', 'path', 'grass', 'grass', 'path', 'path', 'path', 'grass', 'grass', 'grass', 'path', 'path', 'tree'],
  ['tree', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'tree'],
  ['tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree'],
];

function cloneMap(src: Tile[][]): Tile[][] {
  return src.map((row) => row.slice());
}

function walkable(tile: Tile): boolean {
  return tile === 'path' || tile === 'grass' || tile === 'house' || tile === 'exit';
}

function findTile(map: Tile[][], kind: Tile): { c: number; r: number } | null {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (map[r][c] === kind) return { c, r };
    }
  }
  return null;
}

function bfs(map: Tile[][], start: { c: number; r: number }, goal: { c: number; r: number }) {
  const key = (c: number, r: number) => r * COLS + c;
  const prev = new Map<number, number>();
  const q = [start];
  const seen = new Set<number>([key(start.c, start.r)]);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (q.length) {
    const cur = q.shift()!;
    if (cur.c === goal.c && cur.r === goal.r) {
      const path = [{ c: cur.c, r: cur.r }];
      let k = key(cur.c, cur.r);
      while (prev.has(k)) {
        k = prev.get(k)!;
        path.push({ c: k % COLS, r: Math.floor(k / COLS) });
      }
      return path.reverse();
    }
    for (const [dc, dr] of dirs) {
      const c = cur.c + dc;
      const r = cur.r + dr;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      if (!walkable(map[r][c])) continue;
      const k = key(c, r);
      if (seen.has(k)) continue;
      seen.add(k);
      prev.set(k, key(cur.c, cur.r));
      q.push({ c, r });
    }
  }
  return null;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hintFor(level: number, rate: number, grass: number): string {
  if (grass === 0) return 'No grass left. A route with nothing to ask goes quiet.';
  if (level >= 40) return `Lv. ${level} on Route 1. The rest of the curve has nowhere to climb.`;
  if (level >= 16) return `Lv. ${level} this early. A starter party has no fair question left.`;
  if (level <= 2 && rate === 1) return 'Tiny wilds, rare grass. Curiosity needs a few real encounters.';
  if (rate === 3 && level <= 8) return 'Thick grass. The route keeps answering, which is how a curve teaches.';
  if (level <= 6) return `Lv. ${level} in the grass. A first route should still be askable.`;
  return `Lv. ${level} wilds. Walk it and watch whether the curve still holds.`;
}

export function mountCuriosity() {
  const canvas = document.getElementById('route') as HTMLCanvasElement | null;
  const note = document.getElementById('note');
  const levelInput = document.getElementById('level') as HTMLInputElement | null;
  const rateInput = document.getElementById('rate') as HTMLInputElement | null;
  const levelVal = document.getElementById('level-val');
  const rateVal = document.getElementById('rate-val');
  const walkBtn = document.getElementById('walk');
  const resetBtn = document.getElementById('reset');
  const tools = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool'));
  if (!canvas || !note || !levelInput || !rateInput || !levelVal || !rateVal || !walkBtn || !resetBtn) {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let map = cloneMap(DEFAULT_MAP);
  let brush: Tile = 'grass';
  let painting = false;
  let hover: { c: number; r: number } | null = null;
  let mode: Mode = 'idle';
  let raf = 0;
  let last = 0;
  let time = 0;
  let seed = 1;
  let rng = mulberry32(seed);

  const trainer = {
    c: 1,
    r: 5,
    x: 1 * TILE,
    y: 5 * TILE,
    frame: 0,
    facing: 1,
    hp: 18,
    faint: 0,
  };
  let path: { c: number; r: number }[] = [];
  let step = 0;
  let stepT = 0;
  let fightT = 0;
  let wildHp = 0;
  let wildMax = 0;
  let encounters = 0;
  let rustle = 0;
  let alive = true;

  const grassCount = () => map.flat().filter((t) => t === 'grass').length;
  const level = () => Number(levelInput.value);
  const rate = () => Number(rateInput.value);

  function setNote(text: string) {
    note.textContent = text;
  }

  function refreshHint() {
    if (mode === 'idle' || mode === 'done') setNote(hintFor(level(), rate(), grassCount()));
    levelVal.textContent = String(level());
    rateVal.textContent = RATES[rate() - 1];
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function cellFromEvent(ev: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const y = ((ev.clientY - rect.top) / rect.height) * H;
    const c = Math.max(0, Math.min(COLS - 1, Math.floor(x / TILE)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor(y / TILE)));
    return { c, r };
  }

  function paintAt(c: number, r: number) {
    const tile = map[r][c];
    if (tile === 'house' || tile === 'exit') return;
    map[r][c] = brush;
    if (mode !== 'walk' && mode !== 'fight') {
      mode = 'idle';
      refreshHint();
    }
  }

  function resetTrainer() {
    const start = findTile(map, 'house') ?? { c: 1, r: 5 };
    trainer.c = start.c;
    trainer.r = start.r;
    trainer.x = start.c * TILE;
    trainer.y = start.r * TILE;
    trainer.frame = 0;
    trainer.facing = 1;
    trainer.hp = 18;
    trainer.faint = 0;
    path = [];
    step = 0;
    stepT = 0;
    fightT = 0;
    encounters = 0;
    rustle = 0;
  }

  function startWalk() {
    const start = findTile(map, 'house');
    const goal = findTile(map, 'exit');
    resetTrainer();
    if (!start || !goal) {
      mode = 'done';
      setNote('The route lost its start or its end.');
      return;
    }
    const found = bfs(map, start, goal);
    if (!found) {
      mode = 'done';
      setNote('No way through. Water and trees closed the question.');
      return;
    }
    path = found;
    seed = (seed + 17 + level() * 3 + rate() * 11) >>> 0;
    rng = mulberry32(seed);
    mode = 'walk';
    setNote('Walking the rules you just set.');
    if (reduceMotion) finishInstant();
  }

  function finishInstant() {
    let fainted = false;
    encounters = 0;
    trainer.hp = 18;
    for (let i = 1; i < path.length; i++) {
      const cell = path[i];
      if (map[cell.r][cell.c] !== 'grass') continue;
      if (rng() > RATE_P[rate() - 1]) continue;
      encounters += 1;
      const result = resolveFight(level(), trainer.hp);
      trainer.hp = result.hp;
      if (result.faint) {
        fainted = true;
        trainer.c = cell.c;
        trainer.r = cell.r;
        trainer.x = cell.c * TILE;
        trainer.y = cell.r * TILE;
        trainer.faint = 1;
        break;
      }
    }
    if (!fainted) {
      const end = path[path.length - 1];
      trainer.c = end.c;
      trainer.r = end.r;
      trainer.x = end.c * TILE;
      trainer.y = end.r * TILE;
    }
    conclude(fainted);
  }

  function resolveFight(wildLevel: number, hp: number) {
    const trainerPower = 6;
    const wildPower = Math.max(1, Math.round(wildLevel / 7));
    let tHp = hp;
    let wHp = 5 + Math.round(wildLevel * 0.7);
    for (let i = 0; i < 12; i++) {
      wHp -= trainerPower;
      if (wHp <= 0) return { hp: tHp, faint: false };
      tHp -= wildPower;
      if (tHp <= 0) return { hp: 0, faint: true };
    }
    return { hp: Math.max(0, tHp), faint: tHp <= 0 };
  }

  function conclude(fainted: boolean) {
    mode = 'done';
    const lv = level();
    if (fainted) {
      setNote(`The trainer fainted to a Lv. ${lv}. Route 1 just spent the whole game's difficulty.`);
      return;
    }
    if (encounters === 0) {
      setNote('A quiet walk. With no encounter, the route never asked a question.');
      return;
    }
    if (lv >= 16) {
      setNote(`Cleared, barely. Lv. ${lv} wins still teach the wrong lesson about the curve.`);
      return;
    }
    setNote(
      encounters === 1
        ? `One Lv. ${lv} encounter. The curve held, and the next route still has room.`
        : `${encounters} small encounters. Balance is a curve, not a single fight.`,
    );
  }

  function maybeEncounter(c: number, r: number) {
    if (map[r][c] !== 'grass') return false;
    if (rng() > RATE_P[rate() - 1]) return false;
    encounters += 1;
    wildMax = 5 + Math.round(level() * 0.7);
    wildHp = wildMax;
    fightT = 0;
    mode = 'fight';
    rustle = 1;
    return true;
  }

  function drawTile(c: number, r: number, t: number) {
    const x = c * TILE;
    const y = r * TILE;
    const tile = map[r][c];
    if (tile === 'grass' || tile === 'house' || tile === 'exit' || tile === 'path') {
      ctx.fillStyle = tile === 'path' || tile === 'house' || tile === 'exit' ? '#d8c39a' : '#7cb342';
      ctx.fillRect(x, y, TILE, TILE);
    }
    if (tile === 'grass') {
      ctx.fillStyle = '#689f38';
      ctx.fillRect(x + 2, y + 3, 2, 3);
      ctx.fillRect(x + 9, y + 8, 2, 3);
      ctx.fillRect(x + 5, y + 12, 2, 2);
      ctx.fillStyle = '#9ccc65';
      ctx.fillRect(x + 12, y + 2, 2, 2);
      if (rustle > 0 && trainer.c === c && trainer.r === r) {
        ctx.fillStyle = '#558b2f';
        ctx.fillRect(x + 4, y + 6 + Math.round(Math.sin(t * 20) * 1), 3, 2);
      }
    }
    if (tile === 'path' || tile === 'house' || tile === 'exit') {
      ctx.fillStyle = '#c4ae82';
      ctx.fillRect(x, y + 14, TILE, 2);
      ctx.fillStyle = '#ead9b4';
      ctx.fillRect(x + 3, y + 4, 2, 2);
    }
    if (tile === 'water') {
      const wave = Math.floor(t * 3 + c + r) % 2;
      ctx.fillStyle = wave ? '#29b6f6' : '#039be5';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#81d4fa';
      ctx.fillRect(x + (wave ? 2 : 8), y + 5, 5, 1);
      ctx.fillRect(x + (wave ? 9 : 3), y + 11, 4, 1);
    }
    if (tile === 'tree') {
      ctx.fillStyle = '#8bc34a';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#6d4c41';
      ctx.fillRect(x + 7, y + 10, 3, 5);
      ctx.fillStyle = '#2e7d32';
      ctx.fillRect(x + 3, y + 3, 10, 8);
      ctx.fillStyle = '#1b5e20';
      ctx.fillRect(x + 5, y + 2, 6, 3);
      ctx.fillStyle = '#66bb6a';
      ctx.fillRect(x + 4, y + 5, 3, 2);
    }
    if (tile === 'house') {
      ctx.fillStyle = '#efe6d2';
      ctx.fillRect(x + 3, y + 6, 10, 8);
      ctx.fillStyle = '#c62828';
      ctx.fillRect(x + 2, y + 3, 12, 4);
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(x + 7, y + 10, 3, 4);
    }
    if (tile === 'exit') {
      ctx.fillStyle = '#6d4c41';
      ctx.fillRect(x + 12, y + 3, 2, 11);
      ctx.fillStyle = '#f4f0e6';
      ctx.fillRect(x + 4, y + 4, 8, 5);
    }
  }

  function drawTrainer() {
    const x = Math.round(trainer.x);
    const y = Math.round(trainer.y + (trainer.faint ? 3 : 0));
    const bob =
      !reduceMotion && (mode === 'walk' || mode === 'idle' || mode === 'done')
        ? Math.floor(time * 3) % 2
        : trainer.frame;
    ctx.fillStyle = '#c62828';
    ctx.fillRect(x + 4, y + 1, 8, 3);
    ctx.fillStyle = '#f3d2b3';
    ctx.fillRect(x + 5, y + 4, 6, 4);
    ctx.fillStyle = '#111111';
    ctx.fillRect(x + (trainer.facing > 0 ? 9 : 6), y + 5, 1, 1);
    ctx.fillStyle = '#1565c0';
    ctx.fillRect(x + 4, y + 8, 8, 4);
    ctx.fillStyle = '#0d47a1';
    ctx.fillRect(x + 4, y + 12, 3, 3 - bob);
    ctx.fillRect(x + 9, y + 12, 3, 2 + bob);
    if (trainer.faint) {
      ctx.fillStyle = '#111111';
      ctx.fillRect(x + 5, y + 5, 2, 1);
      ctx.fillRect(x + 9, y + 5, 2, 1);
    }
  }

  function drawWild() {
    if (mode !== 'fight') return;
    const bounce = reduceMotion ? 0 : Math.round(Math.sin(fightT * 10) * 2);
    const x = Math.min(W - 20, Math.round(trainer.x) + 18);
    const y = Math.round(trainer.y) - 2 + bounce;
    ctx.fillStyle = '#f4f0e6';
    ctx.fillRect(x - 2, y - 10, 36, 8);
    ctx.fillStyle = '#111111';
    ctx.fillRect(x - 1, y - 9, Math.max(0, Math.round(34 * (wildHp / wildMax))), 2);
    ctx.fillStyle = '#ffcc80';
    ctx.fillRect(x + 4, y + 4, 10, 8);
    ctx.fillStyle = '#ef6c00';
    ctx.fillRect(x + 3, y + 2, 3, 3);
    ctx.fillRect(x + 12, y + 2, 3, 3);
    ctx.fillStyle = '#111111';
    ctx.fillRect(x + 6, y + 7, 1, 1);
    ctx.fillRect(x + 11, y + 7, 1, 1);
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(x + 7, y + 9, 4, 2);
    const pips = Math.max(0, Math.ceil(trainer.hp / 6));
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < pips ? '#c62828' : '#dddddd';
      ctx.fillRect(Math.round(trainer.x) + 3 + i * 4, Math.round(trainer.y) - 3, 3, 2);
    }
  }

  function drawHover() {
    if (!hover || mode === 'walk' || mode === 'fight') return;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1;
    ctx.strokeRect(hover.c * TILE + 0.5, hover.r * TILE + 0.5, TILE - 1, TILE - 1);
  }

  function draw(t: number) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) drawTile(c, r, t);
    }
    drawTrainer();
    drawWild();
    drawHover();
  }

  function tick(now: number) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    time += dt;
    rustle = Math.max(0, rustle - dt);

    if (mode === 'walk' && path.length) {
      const next = path[Math.min(step + 1, path.length - 1)];
      const dur = 0.16;
      stepT += dt;
      const t = Math.min(1, stepT / dur);
      const from = path[step];
      trainer.x = (from.c + (next.c - from.c) * t) * TILE;
      trainer.y = (from.r + (next.r - from.r) * t) * TILE;
      trainer.facing = next.c === from.c ? trainer.facing : next.c > from.c ? 1 : -1;
      trainer.frame = Math.floor(stepT * 12) % 2;
      if (map[from.r][from.c] === 'grass') rustle = 0.2;
      if (t >= 1) {
        step += 1;
        stepT = 0;
        trainer.c = next.c;
        trainer.r = next.r;
        trainer.x = next.c * TILE;
        trainer.y = next.r * TILE;
        if (step >= path.length - 1) conclude(false);
        else maybeEncounter(next.c, next.r);
      }
    }

    if (mode === 'fight') {
      fightT += dt;
      if (fightT > 0.28) {
        fightT = 0;
        wildHp -= 6;
        if (wildHp <= 0) {
          mode = 'walk';
        } else {
          trainer.hp -= Math.max(1, Math.round(level() / 7));
          if (trainer.hp <= 0) {
            trainer.hp = 0;
            trainer.faint = 1;
            conclude(true);
          }
        }
      }
    }

    draw(time);
    raf = requestAnimationFrame(tick);
  }

  function onPointerDown(ev: PointerEvent) {
    if (mode === 'walk' || mode === 'fight') return;
    painting = true;
    canvas.setPointerCapture(ev.pointerId);
    const cell = cellFromEvent(ev);
    hover = cell;
    paintAt(cell.c, cell.r);
    draw(time);
  }
  function onPointerMove(ev: PointerEvent) {
    const cell = cellFromEvent(ev);
    hover = cell;
    if (painting && mode !== 'walk' && mode !== 'fight') paintAt(cell.c, cell.r);
  }
  function onPointerUp() {
    painting = false;
  }
  function onPointerLeave() {
    hover = null;
    painting = false;
  }

  tools.forEach((btn) => {
    btn.addEventListener('click', () => {
      brush = (btn.dataset.tile as Tile) || 'grass';
      tools.forEach((other) => {
        const on = other === btn;
        other.classList.toggle('is-on', on);
        other.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  });

  levelInput.addEventListener('input', refreshHint);
  rateInput.addEventListener('input', refreshHint);
  walkBtn.addEventListener('click', () => startWalk());
  resetBtn.addEventListener('click', () => {
    map = cloneMap(DEFAULT_MAP);
    mode = 'idle';
    resetTrainer();
    refreshHint();
  });

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('keydown', (ev) => {
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      startWalk();
    }
  });

  const onResize = () => {
    resize();
    draw(time);
  };
  window.addEventListener('resize', onResize);

  const destroy = () => {
    alive = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
  };
  window.addEventListener('pagehide', destroy, { once: true });

  resize();
  resetTrainer();
  refreshHint();
  raf = requestAnimationFrame(tick);
}
