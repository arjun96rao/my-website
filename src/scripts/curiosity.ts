type Tile = 'path' | 'grass' | 'water' | 'tree' | 'house' | 'exit';
type Mode = 'idle' | 'walk' | 'bang' | 'fight' | 'faint' | 'done';
type Cell = { c: number; r: number };
type FightStep = { wildHp: number; trainerHp: number };
type FightResult = { hp: number; faint: boolean; log: FightStep[] };

const COLS = 14;
const ROWS = 9;
const TILE = 16;
const W = COLS * TILE;
const H = ROWS * TILE;
const ENCOUNTER_P = 0.4;
const TRAINER_HP = 18;
const TRAINER_POWER = 6;
const CAP = '#b42318';
const INK = '#111111';
const PAPER =
  (typeof document !== 'undefined' &&
    getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()) ||
  '#ffffff';
const GRASS = '#7d8f68';
const GRASS_DARK = '#66785a';
const WATER = '#d5e0e3';
const WATER_LINE = '#9aafb6';
const TREE_FILL = '#e7eee0';
const CURVE_BASE = [3, 9, 16, 24, 32, 42];

const DEFAULT_MAP: Tile[][] = [
  ['path', 'path', 'grass', 'grass', 'path', 'path', 'grass', 'grass', 'path', 'tree', 'path', 'grass', 'path', 'path'],
  ['path', 'grass', 'grass', 'path', 'path', 'grass', 'grass', 'grass', 'path', 'path', 'grass', 'grass', 'grass', 'path'],
  ['path', 'grass', 'path', 'path', 'grass', 'grass', 'tree', 'grass', 'grass', 'path', 'path', 'path', 'grass', 'path'],
  ['path', 'path', 'path', 'grass', 'grass', 'grass', 'grass', 'grass', 'path', 'path', 'path', 'path', 'path', 'path'],
  ['path', 'path', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'grass', 'path', 'grass', 'path'],
  ['path', 'house', 'path', 'grass', 'grass', 'grass', 'grass', 'tree', 'grass', 'grass', 'path', 'path', 'exit', 'path'],
  ['path', 'path', 'path', 'grass', 'grass', 'path', 'path', 'path', 'grass', 'grass', 'grass', 'path', 'path', 'path'],
  ['water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water', 'water'],
  ['path', 'path', 'path', 'path', 'tree', 'path', 'path', 'path', 'path', 'path', 'tree', 'path', 'path', 'path'],
];

function cloneMap(src: Tile[][]): Tile[][] {
  return src.map((row) => row.slice());
}

function walkable(tile: Tile): boolean {
  return tile === 'path' || tile === 'grass' || tile === 'house' || tile === 'exit';
}

function findTile(map: Tile[][], kind: Tile): Cell | null {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (map[r][c] === kind) return { c, r };
    }
  }
  return null;
}

function bfs(map: Tile[][], start: Cell, goal: Cell) {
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
  let best = start;
  let bestDist = Math.abs(start.c - goal.c) + Math.abs(start.r - goal.r);
  while (q.length) {
    const cur = q.shift()!;
    const dist = Math.abs(cur.c - goal.c) + Math.abs(cur.r - goal.r);
    if (dist < bestDist) {
      best = cur;
      bestDist = dist;
    }
    if (cur.c === goal.c && cur.r === goal.r) {
      return rebuild(prev, cur, key);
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
  return rebuild(prev, best, key);
}

function rebuild(
  prev: Map<number, number>,
  end: Cell,
  key: (c: number, r: number) => number,
) {
  const path = [{ c: end.c, r: end.r }];
  let k = key(end.c, end.r);
  while (prev.has(k)) {
    k = prev.get(k)!;
    path.push({ c: k % COLS, r: Math.floor(k / COLS) });
  }
  return path.reverse();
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

function wildPower(level: number) {
  return Math.max(1, Math.round(level / 7));
}

function wildMaxHp(level: number) {
  return 5 + Math.round(level * 0.7);
}

function resolveFight(wildLevel: number, hp: number): FightResult {
  const power = wildPower(wildLevel);
  let tHp = hp;
  let wHp = wildMaxHp(wildLevel);
  const log: FightStep[] = [];
  for (let i = 0; i < 12; i++) {
    wHp -= TRAINER_POWER;
    log.push({ wildHp: Math.max(0, wHp), trainerHp: tHp });
    if (wHp <= 0) return { hp: tHp, faint: false, log };
    tHp -= power;
    log.push({ wildHp: Math.max(0, wHp), trainerHp: Math.max(0, tHp) });
    if (tHp <= 0) return { hp: 0, faint: true, log };
  }
  return { hp: Math.max(0, tHp), faint: tHp <= 0, log };
}

function hintFor(level: number, grass: number): string {
  if (grass === 0) return 'No grass. The route never asks a question.';
  if (level >= 40) return `Lv. ${level} on Route 1. Later routes have nowhere to climb.`;
  if (level >= 16) return `Lv. ${level} this early. The curve has no fair climb left.`;
  if (level <= 2) return `Lv. ${level} wilds. Curiosity still needs a real encounter.`;
  if (level <= 6) return `Lv. ${level} wilds. A first route should still be askable.`;
  return `Lv. ${level} wilds. Walk it and watch whether the curve still holds.`;
}

function mixGray(hex: string, amount: number) {
  if (amount <= 0) return hex;
  const n = hex.replace('#', '');
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  const y = Math.round(0.3 * r + 0.59 * g + 0.11 * b);
  const mix = (c: number) => Math.round(c + (y - c) * amount);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

export function mountCuriosity() {
  let teardown: (() => void) | null = null;

  const boot = () => {
    teardown?.();
    teardown = startToy();
  };

  boot();
  window.addEventListener('pagehide', () => {
    teardown?.();
    teardown = null;
  });
  window.addEventListener('pageshow', () => {
    if (!teardown) boot();
  });
  document.addEventListener('astro:before-swap', () => {
    teardown?.();
    teardown = null;
  });
}

function startToy(): (() => void) | null {
  const canvas = document.getElementById('route') as HTMLCanvasElement | null;
  const note = document.getElementById('note');
  const levelInput = document.getElementById('level') as HTMLInputElement | null;
  const levelVal = document.getElementById('level-val');
  const walkBtn = document.getElementById('walk');
  const resetBtn = document.getElementById('reset');
  const curve = document.getElementById('curve') as SVGSVGElement | null;
  const curveLine = document.getElementById('curve-line') as SVGPolylineElement | null;
  const tools = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool'));
  if (!canvas || !note || !levelInput || !levelVal || !walkBtn || !resetBtn || !curve || !curveLine) {
    return null;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motionQuery.matches;
  const ac = new AbortController();
  const { signal } = ac;

  let map = cloneMap(DEFAULT_MAP);
  let brush: Tile = 'grass';
  let painting = false;
  let hover: Cell | null = null;
  let cursor: Cell = { c: 1, r: 5 };
  let canvasFocused = false;
  let mode: Mode = 'idle';
  let raf = 0;
  let last = 0;
  let time = 0;
  let seed = 1;
  let rng = mulberry32(seed);
  let cachedRect = canvas.getBoundingClientRect();
  let onScreen = true;
  let gray = 0;
  let preview: Cell[] = [];
  let pop: { c: number; r: number; t: number } | null = null;
  let bangT = 0;
  let hitStop = 0;
  let flash = 0;
  let knock = 0;
  let fightLog: FightStep[] = [];
  let fightI = 0;
  let fightFaint = false;
  let leaves: { x: number; y: number; t: number }[] = [];

  const trainer = {
    c: 1,
    r: 5,
    x: 1 * TILE,
    y: 5 * TILE,
    frame: 0,
    facing: 1,
    hp: TRAINER_HP,
    faint: 0,
  };
  let path: Cell[] = [];
  let step = 0;
  let stepT = 0;
  let wildHp = 0;
  let wildMax = 0;
  let encounters = 0;
  let rustle = 0;
  let alive = true;

  const grassCount = () => map.flat().filter((t) => t === 'grass').length;
  const level = () => Number(levelInput.value);

  function setNote(text: string) {
    if (note.textContent === text) return;
    note.textContent = text;
  }

  function refreshCurve() {
    const lv = level();
    const values = CURVE_BASE.slice();
    values[0] = lv;
    const padX = 10;
    const padY = 8;
    const innerW = 224 - padX * 2;
    const innerH = 52 - padY * 2;
    const pts = values.map((value, i) => {
      const x = padX + (innerW * i) / 5;
      const y = padY + innerH - (Math.max(1, Math.min(100, value)) / 100) * innerH;
      return { x, y };
    });
    curveLine.setAttribute('points', pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    curveLine.setAttribute('stroke', lv > 16 ? CAP : INK);
    const dots = curve.querySelectorAll<SVGCircleElement>('.curve-dot');
    dots.forEach((dot, i) => {
      const p = pts[i];
      if (!p) return;
      dot.setAttribute('cx', p.x.toFixed(1));
      dot.setAttribute('cy', p.y.toFixed(1));
      dot.classList.toggle('is-kink', i === 0 && lv > 16);
    });
  }

  function refreshPreview() {
    const start = findTile(map, 'house');
    const goal = findTile(map, 'exit');
    preview = start && goal ? bfs(map, start, goal) : [];
  }

  function refreshHint() {
    if (mode === 'idle' || mode === 'done') setNote(hintFor(level(), grassCount()));
    if (levelVal.textContent !== String(level())) levelVal.textContent = String(level());
    refreshCurve();
  }

  function cacheRect() {
    cachedRect = canvas.getBoundingClientRect();
  }

  function resize() {
    cacheRect();
    const dpr = window.devicePixelRatio || 1;
    const pxW = Math.max(1, Math.round(cachedRect.width * dpr) || Math.round(W * dpr));
    const pxH = Math.max(1, Math.round((cachedRect.height || (cachedRect.width * H) / W) * dpr) || Math.round(H * dpr));
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    ctx.setTransform(pxW / W, 0, 0, pxH / H, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function cellFromEvent(ev: PointerEvent) {
    const rect = cachedRect;
    if (!rect.width || !rect.height) return null;
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const y = ((ev.clientY - rect.top) / rect.height) * H;
    const c = Math.max(0, Math.min(COLS - 1, Math.floor(x / TILE)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor(y / TILE)));
    return { c, r };
  }

  function paintAt(c: number, r: number) {
    const tile = map[r][c];
    if (tile === 'house' || tile === 'exit' || tile === brush) return;
    map[r][c] = brush;
    pop = { c, r, t: 0.09 };
    gray = 0;
    trainer.faint = 0;
    if (mode !== 'walk' && mode !== 'fight' && mode !== 'bang') {
      mode = 'idle';
      refreshPreview();
      refreshHint();
    }
    kick();
  }

  function resetTrainer() {
    const start = findTile(map, 'house') ?? { c: 1, r: 5 };
    trainer.c = start.c;
    trainer.r = start.r;
    trainer.x = start.c * TILE;
    trainer.y = start.r * TILE;
    trainer.frame = 0;
    trainer.facing = 1;
    trainer.hp = TRAINER_HP;
    trainer.faint = 0;
    path = [];
    step = 0;
    stepT = 0;
    encounters = 0;
    rustle = 0;
    bangT = 0;
    hitStop = 0;
    flash = 0;
    knock = 0;
    fightLog = [];
    fightI = 0;
    fightFaint = false;
    gray = 0;
    leaves = [];
    cursor = { c: start.c, r: start.r };
  }

  function startWalk() {
    const start = findTile(map, 'house');
    const goal = findTile(map, 'exit');
    resetTrainer();
    if (!start || !goal) {
      mode = 'done';
      setNote('The route lost its start or its end.');
      draw(time);
      return;
    }
    const found = bfs(map, start, goal);
    const reached = found[found.length - 1];
    if (!reached || reached.c !== goal.c || reached.r !== goal.r) {
      mode = 'done';
      preview = found;
      setNote('No way through. Water and trees closed the route.');
      draw(time);
      return;
    }
    path = found;
    preview = found;
    seed = (seed + 17 + level() * 3) >>> 0;
    rng = mulberry32(seed);
    mode = 'walk';
    setNote('Walking the rules you just set.');
    if (reduceMotion) finishInstant();
    else kick();
  }

  function finishInstant() {
    let fainted = false;
    encounters = 0;
    trainer.hp = TRAINER_HP;
    for (let i = 1; i < path.length; i++) {
      const cell = path[i];
      if (map[cell.r][cell.c] !== 'grass') continue;
      if (rng() > ENCOUNTER_P) continue;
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
        gray = 1;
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
    draw(time);
  }

  function conclude(fainted: boolean) {
    mode = fainted ? 'faint' : 'done';
    const lv = level();
    if (fainted) {
      setNote(`Fainted to Lv. ${lv}. Route 1 spent the whole curve.`);
      if (reduceMotion) {
        trainer.faint = 1;
        gray = 1;
        mode = 'done';
      }
      return;
    }
    if (encounters === 0) {
      setNote('A quiet walk. With no encounter, the route never asked.');
      return;
    }
    if (lv >= 16) {
      setNote(`Cleared at Lv. ${lv}. The win still teaches the wrong curve.`);
      return;
    }
    setNote(
      encounters === 1
        ? `One Lv. ${lv} encounter. The curve held.`
        : `${encounters} small encounters. The curve held.`,
    );
  }

  function maybeEncounter(c: number, r: number) {
    if (map[r][c] !== 'grass') return;
    if (rng() > ENCOUNTER_P) return;
    encounters += 1;
    wildMax = wildMaxHp(level());
    wildHp = wildMax;
    const result = resolveFight(level(), trainer.hp);
    fightLog = result.log;
    fightI = 0;
    fightFaint = result.faint;
    bangT = 0.18;
    mode = 'bang';
    rustle = 0.18;
  }

  function spawnLeaves() {
    const x = trainer.c * TILE;
    const y = trainer.r * TILE;
    leaves = [
      { x: x + 3, y: y + 6, t: 0.18 },
      { x: x + 8, y: y + 4, t: 0.18 },
      { x: x + 12, y: y + 9, t: 0.18 },
    ];
  }

  function ink(color: string) {
    return mixGray(color, gray);
  }

  function drawTile(c: number, r: number) {
    const x = c * TILE;
    const y = r * TILE;
    const tile = map[r][c];
    const popping = pop && pop.c === c && pop.r === r ? pop.t / 0.09 : 0;
    const inset = popping > 0 ? -Math.round(popping) : 0;

    ctx.fillStyle = ink(PAPER);
    ctx.fillRect(x, y, TILE, TILE);

    if (tile === 'grass') {
      ctx.fillStyle = ink(GRASS);
      ctx.fillRect(x + 2, y + 4, 1, 3);
      ctx.fillRect(x + 6, y + 9, 1, 3);
      ctx.fillRect(x + 11, y + 3, 1, 2);
      ctx.fillRect(x + 13, y + 11, 1, 3);
      ctx.fillStyle = ink(GRASS_DARK);
      ctx.fillRect(x + 4, y + 12, 1, 2);
      ctx.fillRect(x + 9, y + 6, 1, 2);
      const parted = rustle > 0 && trainer.c === c && trainer.r === r;
      if (parted) {
        ctx.fillStyle = ink(GRASS);
        ctx.fillRect(x + 3, y + 7, 2, 1);
        ctx.fillRect(x + 11, y + 8, 2, 1);
      }
    }

    if (tile === 'water') {
      ctx.fillStyle = ink(WATER);
      ctx.fillRect(x, y, TILE, TILE);
      const wave = reduceMotion ? 0 : Math.floor(time * 3 + c + r) % 2;
      ctx.fillStyle = ink(WATER_LINE);
      ctx.fillRect(x + (wave ? 2 : 8), y + 5, 5, 1);
      ctx.fillRect(x + (wave ? 9 : 3), y + 11, 4, 1);
    }

    if (tile === 'tree') {
      ctx.fillStyle = ink(TREE_FILL);
      ctx.fillRect(x + 3 + inset, y + 3, 10, 8);
      ctx.strokeStyle = ink(INK);
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 3.5, y + 2.5, 9, 8);
      ctx.fillStyle = ink(INK);
      ctx.fillRect(x + 7, y + 10, 2, 4);
    }

    if (tile === 'house') {
      ctx.fillStyle = ink('#f3eee6');
      ctx.fillRect(x + 3, y + 6, 10, 8);
      ctx.strokeStyle = ink(INK);
      ctx.strokeRect(x + 3.5, y + 6.5, 9, 7);
      ctx.fillStyle = ink(CAP);
      ctx.fillRect(x + 2, y + 3, 12, 4);
      ctx.fillStyle = ink(INK);
      ctx.fillRect(x + 7, y + 10, 3, 4);
    }

    if (tile === 'exit') {
      ctx.fillStyle = ink(INK);
      ctx.fillRect(x + 12, y + 3, 1, 11);
      ctx.fillStyle = ink(PAPER);
      ctx.fillRect(x + 4, y + 4, 8, 5);
      ctx.strokeStyle = ink(INK);
      ctx.strokeRect(x + 4.5, y + 4.5, 7, 4);
    }
  }

  function drawPreview() {
    if (preview.length < 2 || mode === 'walk' || mode === 'fight' || mode === 'bang') return;
    ctx.fillStyle = ink(INK);
    for (let i = 0; i < preview.length; i++) {
      if (i % 2 === 1) continue;
      const cell = preview[i];
      ctx.fillRect(cell.c * TILE + 7, cell.r * TILE + 7, 1, 1);
    }
  }

  function drawTrainer() {
    const x = Math.round(trainer.x) + knock * trainer.facing;
    const y = Math.round(trainer.y);
    ctx.save();
    if (trainer.faint) {
      ctx.translate(x + 8, y + 10);
      ctx.rotate((Math.PI / 2) * Math.min(1, trainer.faint));
      ctx.translate(-(x + 8), -(y + 10));
    }
    const bob =
      !reduceMotion && (mode === 'walk' || mode === 'idle' || mode === 'done')
        ? Math.floor(time * 3) % 2
        : trainer.frame;
    ctx.fillStyle = ink(CAP);
    ctx.fillRect(x + 4, y + 1, 8, 3);
    ctx.fillStyle = ink('#e6c7ad');
    ctx.fillRect(x + 5, y + 4, 6, 4);
    ctx.fillStyle = ink(INK);
    ctx.fillRect(x + (trainer.facing > 0 ? 9 : 6), y + 5, 1, 1);
    ctx.fillStyle = ink('#3d4c63');
    ctx.fillRect(x + 4, y + 8, 8, 4);
    ctx.fillStyle = ink('#2a3546');
    ctx.fillRect(x + 4, y + 12, 3, 3 - bob);
    ctx.fillRect(x + 9, y + 12, 3, 2 + bob);
    if (trainer.faint) {
      ctx.fillStyle = ink(INK);
      ctx.fillRect(x + 5, y + 5, 2, 1);
      ctx.fillRect(x + 9, y + 5, 2, 1);
    }
    ctx.restore();
  }

  function drawBang() {
    if (mode !== 'bang') return;
    const x = Math.round(trainer.x) + 12;
    const y = Math.round(trainer.y) - 6;
    ctx.fillStyle = ink(CAP);
    ctx.fillRect(x, y, 1, 4);
    ctx.fillRect(x, y + 5, 1, 1);
  }

  function drawWild() {
    if (mode !== 'fight') return;
    const bounce = reduceMotion ? 0 : Math.round(Math.sin(time * 10) * 1);
    const rawX = Math.round(trainer.x) + 18;
    const x = Math.min(W - 20, Math.max(2, rawX));
    const y = Math.round(trainer.y) - 2 + bounce;
    const barX = Math.min(W - 36, Math.max(2, x - 2));
    ctx.fillStyle = ink(PAPER);
    ctx.fillRect(barX, y - 10, 36, 8);
    ctx.strokeStyle = ink(INK);
    ctx.strokeRect(barX + 0.5, y - 9.5, 35, 7);
    ctx.fillStyle = ink(INK);
    ctx.fillRect(barX + 1, y - 9, Math.max(0, Math.round(34 * (wildHp / wildMax))), 2);
    if (flash > 0) ctx.fillStyle = ink(PAPER);
    else ctx.fillStyle = ink('#e2b48a');
    ctx.fillRect(x + 4, y + 4, 10, 8);
    ctx.fillStyle = ink(CAP);
    ctx.fillRect(x + 3, y + 2, 3, 3);
    ctx.fillRect(x + 12, y + 2, 3, 3);
    ctx.fillStyle = ink(INK);
    ctx.fillRect(x + 6, y + 7, 1, 1);
    ctx.fillRect(x + 11, y + 7, 1, 1);
    const pips = Math.max(0, Math.ceil(trainer.hp / 6));
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < pips ? ink(CAP) : ink('#dddddd');
      ctx.fillRect(Math.round(trainer.x) + 3 + i * 4, Math.round(trainer.y) - 3, 3, 2);
    }
  }

  function drawLeaves() {
    ctx.fillStyle = ink(GRASS_DARK);
    for (const leaf of leaves) {
      if (leaf.t <= 0) continue;
      ctx.fillRect(Math.round(leaf.x), Math.round(leaf.y - (0.18 - leaf.t) * 8), 1, 1);
    }
  }

  function drawCursor() {
    const cell = hover ?? (canvasFocused ? cursor : null);
    if (!cell || mode === 'walk' || mode === 'fight' || mode === 'bang') return;
    ctx.strokeStyle = ink(INK);
    ctx.lineWidth = 1;
    ctx.strokeRect(cell.c * TILE + 0.5, cell.r * TILE + 0.5, TILE - 1, TILE - 1);
  }

  function draw(t: number) {
    ctx.fillStyle = ink(PAPER);
    ctx.fillRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) drawTile(c, r);
    }
    drawPreview();
    drawLeaves();
    drawTrainer();
    drawBang();
    drawWild();
    drawCursor();
    void t;
  }

  function needsLoop() {
    if (!alive || reduceMotion || document.hidden || !onScreen) return false;
    if (mode === 'walk' || mode === 'fight' || mode === 'bang' || mode === 'faint') return true;
    if (trainer.faint > 0 && trainer.faint < 1) return true;
    if (rustle > 0 || (pop && pop.t > 0) || leaves.some((leaf) => leaf.t > 0)) return true;
    if (hitStop > 0 || flash > 0) return true;
    return false;
  }

  function kick() {
    if (!alive) return;
    if (!needsLoop()) {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      last = 0;
      draw(time);
      return;
    }
    if (!raf) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  function applyFightStep() {
    const next = fightLog[fightI];
    if (!next) {
      if (fightFaint) {
        trainer.hp = 0;
        trainer.faint = 0.01;
        conclude(true);
      } else {
        mode = 'walk';
      }
      return;
    }
    wildHp = next.wildHp;
    trainer.hp = next.trainerHp;
    fightI += 1;
    hitStop = 0.07;
    flash = 1;
    knock = 2;
  }

  function tick(now: number) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    time += dt;
    rustle = Math.max(0, rustle - dt);
    if (pop) {
      pop.t -= dt;
      if (pop.t <= 0) pop = null;
    }
    for (const leaf of leaves) leaf.t = Math.max(0, leaf.t - dt);
    if (flash > 0) flash = 0;
    if (knock) knock = 0;
    if (hitStop > 0) hitStop = Math.max(0, hitStop - dt);

    if (mode === 'bang') {
      bangT -= dt;
      if (bangT <= 0) {
        mode = 'fight';
        applyFightStep();
      }
    }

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
      if (map[from.r][from.c] === 'grass') rustle = 0.18;
      if (t >= 1) {
        step += 1;
        stepT = 0;
        trainer.c = next.c;
        trainer.r = next.r;
        trainer.x = next.c * TILE;
        trainer.y = next.r * TILE;
        if (map[next.r][next.c] === 'grass') {
          rustle = 0.18;
          spawnLeaves();
        }
        if (step >= path.length - 1) conclude(false);
        else maybeEncounter(next.c, next.r);
      }
    }

    if (mode === 'fight' && hitStop <= 0) {
      applyFightStep();
    }

    if (mode === 'faint') {
      trainer.faint = Math.min(1, trainer.faint + dt / 0.5);
      gray = Math.min(1, gray + dt / 0.5);
      if (trainer.faint >= 1 && gray >= 1) mode = 'done';
    }

    draw(time);
    if (needsLoop()) raf = requestAnimationFrame(tick);
    else last = 0;
  }

  function releasePaint() {
    painting = false;
  }

  function onPointerDown(ev: PointerEvent) {
    if (ev.button !== 0) return;
    if (mode === 'walk' || mode === 'fight' || mode === 'bang' || mode === 'faint') return;
    cacheRect();
    painting = true;
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      /* capture can fail if the pointer is already gone */
    }
    const cell = cellFromEvent(ev);
    if (!cell) return;
    hover = cell;
    cursor = cell;
    paintAt(cell.c, cell.r);
    draw(time);
  }

  function onPointerMove(ev: PointerEvent) {
    const cell = cellFromEvent(ev);
    if (!cell) return;
    hover = cell;
    cursor = cell;
    if (painting && mode !== 'walk' && mode !== 'fight' && mode !== 'bang' && mode !== 'faint') {
      paintAt(cell.c, cell.r);
    }
    if (!raf) draw(time);
  }

  function onKeyDown(ev: KeyboardEvent) {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      if (ev.key === 'ArrowUp') cursor = { c: cursor.c, r: Math.max(0, cursor.r - 1) };
      if (ev.key === 'ArrowDown') cursor = { c: cursor.c, r: Math.min(ROWS - 1, cursor.r + 1) };
      if (ev.key === 'ArrowLeft') cursor = { c: Math.max(0, cursor.c - 1), r: cursor.r };
      if (ev.key === 'ArrowRight') cursor = { c: Math.min(COLS - 1, cursor.c + 1), r: cursor.r };
      hover = cursor;
      draw(time);
      return;
    }
    if (ev.key === ' ') {
      ev.preventDefault();
      if (mode === 'walk' || mode === 'fight' || mode === 'bang' || mode === 'faint') return;
      paintAt(cursor.c, cursor.r);
      draw(time);
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      startWalk();
    }
  }

  tools.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        brush = (btn.dataset.tile as Tile) || 'grass';
        tools.forEach((other) => {
          const on = other === btn;
          other.classList.toggle('is-on', on);
          other.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      },
      { signal },
    );
  });

  levelInput.addEventListener('input', refreshHint, { signal });
  walkBtn.addEventListener('click', () => startWalk(), { signal });
  resetBtn.addEventListener(
    'click',
    () => {
      map = cloneMap(DEFAULT_MAP);
      levelInput.value = '3';
      mode = 'idle';
      resetTrainer();
      refreshPreview();
      refreshHint();
      draw(time);
    },
    { signal },
  );

  canvas.addEventListener('pointerdown', onPointerDown, { signal });
  canvas.addEventListener('pointermove', onPointerMove, { signal });
  canvas.addEventListener('pointerup', releasePaint, { signal });
  canvas.addEventListener('pointerleave', () => {
    hover = canvasFocused ? cursor : null;
    painting = false;
    if (!raf) draw(time);
  }, { signal });
  canvas.addEventListener('pointercancel', releasePaint, { signal });
  canvas.addEventListener('lostpointercapture', releasePaint, { signal });
  canvas.addEventListener('keydown', onKeyDown, { signal });
  canvas.addEventListener('focus', () => {
    canvasFocused = true;
    hover = cursor;
    draw(time);
  }, { signal });
  canvas.addEventListener('blur', () => {
    canvasFocused = false;
    hover = null;
    draw(time);
  }, { signal });

  window.addEventListener('scroll', cacheRect, { signal, passive: true });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      } else {
        kick();
      }
    },
    { signal },
  );
  motionQuery.addEventListener(
    'change',
    () => {
      reduceMotion = motionQuery.matches;
      if (reduceMotion && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      }
      draw(time);
      kick();
    },
    { signal },
  );

  const resizeObs = new ResizeObserver(() => {
    resize();
    draw(time);
  });
  resizeObs.observe(canvas);

  const visObs = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    if (!onScreen) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else {
      kick();
    }
  });
  visObs.observe(canvas);

  resize();
  resetTrainer();
  refreshPreview();
  refreshHint();
  draw(time);

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ac.abort();
    resizeObs.disconnect();
    visObs.disconnect();
  };
}
