import { clamp, lerp, type LabContext, type LabInstance } from '../types';

type TileType = 0 | 1 | 2 | 3; // 0 = path, 1 = tall grass, 2 = water, 3 = border tree

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface EncounterState {
  active: boolean;
  timer: number;
  duration: number;
  wildLevel: number;
  won: boolean;
  x: number;
  y: number;
}

const COLS = 12;
const ROWS = 7;

const DEFAULT_MAP: TileType[][] = [
  [3, 3, 3, 3, 3, 0, 0, 3, 3, 3, 3, 3],
  [3, 1, 1, 1, 0, 0, 1, 1, 1, 2, 2, 3],
  [3, 1, 1, 0, 0, 1, 1, 1, 2, 2, 2, 3],
  [3, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 3],
  [3, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 3],
  [3, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 3],
  [3, 3, 3, 3, 3, 0, 0, 3, 3, 3, 3, 3],
];

export function createRomLab(): LabInstance {
  let ctxInfo: LabContext = {
    width: 600,
    height: 360,
    dpr: 1,
    reducedMotion: false,
    onStatusChange: () => {},
  };

  let grid: TileType[][] = [];
  let wildLevel = 5;
  let brush: 'grass' | 'path' | 'water' = 'grass';

  let trainerCol = 5;
  let trainerRow = 5;
  let fromCol = 5;
  let fromRow = 5;
  let targetCol = 5;
  let targetRow = 5;
  let moveT = 1;
  let facing: 'down' | 'up' | 'left' | 'right' = 'up';
  let stepToggle = 0;
  let idleTimer = 0.25;
  let trainerLevel = 5;
  let wins = 0;
  let wipes = 0;
  let stepsSinceEncounter = 0;

  let curveHistory: number[] = [5, 5, 5];
  let shakeTimer = 0;
  let levelUpFlash = 0;
  let painting = false;
  let paintTarget: TileType = 1;
  let lastPaintedKey = '';

  const particles: Particle[] = [];
  const encounter: EncounterState = {
    active: false,
    timer: 0,
    duration: 1.55,
    wildLevel: 5,
    won: true,
    x: 0,
    y: 0,
  };

  // Layout metrics
  let tileSize = 32;
  let mapX = 0;
  let mapY = 0;
  let mapW = 0;
  let mapH = 0;

  function cloneDefaultMap() {
    grid = DEFAULT_MAP.map((row) => [...row]);
  }

  function countGrass(): number {
    let n = 0;
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (grid[r][c] === 1) n++;
      }
    }
    return n;
  }

  function emitStatus() {
    const grassCount = countGrass();
    if (grassCount === 0) {
      ctxInfo.onStatusChange('Empty route: no wild grass, zero progression', '#6a6a6a');
    } else if (wildLevel >= trainerLevel + 10) {
      ctxInfo.onStatusChange(`Broken curve: Lv. ${wildLevel} wipes Lv. ${trainerLevel} starter`, '#b83232');
    } else if (wildLevel >= trainerLevel + 5) {
      ctxInfo.onStatusChange(`Steep spike: Lv. ${wildLevel} vs Lv. ${trainerLevel} starter`, '#c97a16');
    } else {
      ctxInfo.onStatusChange(`Balanced Route 1: Lv. ${trainerLevel} trainer · ${wins} wins`, '#3e8e46');
    }
  }

  function computeLayout() {
    const footerH = 62;
    const padX = 18;
    const padTop = 16;
    const availW = Math.max(200, ctxInfo.width - padX * 2);
    const availH = Math.max(140, ctxInfo.height - padTop - footerH);
    tileSize = Math.floor(Math.min(availW / COLS, availH / ROWS));
    tileSize = Math.max(20, Math.min(42, tileSize));
    mapW = tileSize * COLS;
    mapH = tileSize * ROWS;
    mapX = Math.floor((ctxInfo.width - mapW) * 0.5);
    mapY = Math.floor(padTop + (availH - mapH) * 0.5);
  }

  function spawnBurst(cx: number, cy: number, color: string, count = 6) {
    if (ctxInfo.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const spd = 28 + Math.random() * 44;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 16,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        color,
        size: 2.5 + Math.random() * 2,
      });
    }
  }

  function isWalkable(c: number, r: number): boolean {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const t = grid[r][c];
    return t === 0 || t === 1;
  }

  function startMove(nc: number, nr: number) {
    if (!isWalkable(nc, nr)) return false;
    fromCol = trainerCol;
    fromRow = trainerRow;
    targetCol = nc;
    targetRow = nr;
    moveT = 0;
    stepToggle = 1 - stepToggle;
    if (nc > trainerCol) facing = 'right';
    else if (nc < trainerCol) facing = 'left';
    else if (nr > trainerRow) facing = 'down';
    else if (nr < trainerRow) facing = 'up';
    return true;
  }

  function pickNextAutoStep() {
    const dirs: Array<[number, number, 'up' | 'down' | 'left' | 'right']> = [
      [0, -1, 'up'],
      [1, 0, 'right'],
      [0, 1, 'down'],
      [-1, 0, 'left'],
    ];

    const candidates = dirs
      .map(([dc, dr, dir]) => ({ c: trainerCol + dc, r: trainerRow + dr, dir }))
      .filter(({ c, r }) => isWalkable(c, r) && r > 0 && r < ROWS - 1);

    if (candidates.length === 0) {
      // Allow stepping onto entry/exit path tiles if boxed in
      const fallback = dirs
        .map(([dc, dr]) => ({ c: trainerCol + dc, r: trainerRow + dr }))
        .filter(({ c, r }) => isWalkable(c, r));
      if (fallback.length > 0) {
        const pick = fallback[Math.floor(Math.random() * fallback.length)];
        startMove(pick.c, pick.r);
      }
      return;
    }

    // Slightly favor continuing straight or stepping into tall grass
    const weighted: Array<{ c: number; r: number; w: number }> = candidates.map((cand) => {
      let w = 1;
      if (cand.dir === facing) w += 1.4;
      if (grid[cand.r][cand.c] === 1) w += 1.3;
      return { c: cand.c, r: cand.r, w };
    });

    const total = weighted.reduce((acc, item) => acc + item.w, 0);
    let roll = Math.random() * total;
    for (const item of weighted) {
      roll -= item.w;
      if (roll <= 0) {
        startMove(item.c, item.r);
        return;
      }
    }
    startMove(weighted[0].c, weighted[0].r);
  }

  function triggerEncounter() {
    const won = wildLevel <= trainerLevel + 4;
    encounter.active = true;
    encounter.timer = 0;
    encounter.duration = won ? 1.35 : 1.65;
    encounter.wildLevel = wildLevel;
    encounter.won = won;
    encounter.x = mapX + (trainerCol + 0.5) * tileSize;
    encounter.y = mapY + (trainerRow + 0.5) * tileSize;
    stepsSinceEncounter = 0;

    if (!won) {
      shakeTimer = 0.42;
      wipes++;
      spawnBurst(encounter.x, encounter.y, '#d63d34', 10);
    } else {
      spawnBurst(encounter.x, encounter.y, '#4ea854', 7);
    }
  }

  function finishEncounter() {
    encounter.active = false;
    if (encounter.won) {
      wins++;
      trainerLevel = Math.min(20, trainerLevel + 1);
      levelUpFlash = 0.7;
      curveHistory.push(trainerLevel);
    } else {
      trainerLevel = 5;
      trainerCol = 5;
      trainerRow = 5;
      fromCol = 5;
      fromRow = 5;
      targetCol = 5;
      targetRow = 5;
      moveT = 1;
      facing = 'up';
      curveHistory.push(1.5);
    }
    if (curveHistory.length > 18) curveHistory.shift();
    emitStatus();
  }

  function tileAtPoint(x: number, y: number): { c: number; r: number } | null {
    const c = Math.floor((x - mapX) / tileSize);
    const r = Math.floor((y - mapY) / tileSize);
    if (c <= 0 || c >= COLS - 1 || r <= 0 || r >= ROWS - 1) return null;
    return { c, r };
  }

  function paintTile(c: number, r: number, type: TileType) {
    const key = `${c},${r}`;
    if (key === lastPaintedKey) return;
    lastPaintedKey = key;

    // Don't trap trainer inside water
    if (type === 2 && ((c === trainerCol && r === trainerRow) || (c === targetCol && r === targetRow))) {
      return;
    }

    grid[r][c] = type;
    const cx = mapX + (c + 0.5) * tileSize;
    const cy = mapY + (r + 0.5) * tileSize;
    const color = type === 1 ? '#4ea854' : type === 2 ? '#5ba2d8' : '#cbb78a';
    spawnBurst(cx, cy, color, 5);
    emitStatus();
  }

  function resetAll() {
    cloneDefaultMap();
    wildLevel = 5;
    trainerLevel = 5;
    wins = 0;
    wipes = 0;
    trainerCol = 5;
    trainerRow = 5;
    fromCol = 5;
    fromRow = 5;
    targetCol = 5;
    targetRow = 5;
    moveT = 1;
    facing = 'up';
    encounter.active = false;
    curveHistory = [5, 5, 5];
    emitStatus();
  }

  function drawPixelTree(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    g.fillStyle = '#a8d58b';
    g.fillRect(x, y, s, s);
    const p = s / 8;
    // Trunk
    g.fillStyle = '#7c5a3c';
    g.fillRect(x + p * 3, y + p * 5.6, p * 2, p * 2.1);
    // Layered 8-bit canopy
    g.fillStyle = '#245832';
    g.fillRect(x + p * 1, y + p * 2.5, p * 6, p * 3.8);
    g.fillStyle = '#337542';
    g.fillRect(x + p * 1.5, y + p * 1.1, p * 5, p * 3.4);
    g.fillStyle = '#4e9658';
    g.fillRect(x + p * 2.3, y + p * 1.6, p * 2.4, p * 1.5);
  }

  function drawTile(g: CanvasRenderingContext2D, c: number, r: number, t: TileType, time: number) {
    const x = mapX + c * tileSize;
    const y = mapY + r * tileSize;
    const s = tileSize;
    const p = s / 8;

    if (t === 3) {
      drawPixelTree(g, x, y, s);
      return;
    }

    if (t === 0) {
      // Warm Route 1 dirt path
      g.fillStyle = '#ece0be';
      g.fillRect(x, y, s, s);
      // Subtle pixel pebbles
      g.fillStyle = '#d7c69c';
      if ((c + r) % 2 === 0) {
        g.fillRect(x + p * 1.5, y + p * 2, p, p);
        g.fillRect(x + p * 5.5, y + p * 5.5, p, p);
      } else {
        g.fillRect(x + p * 5, y + p * 2.2, p, p);
      }
      return;
    }

    if (t === 1) {
      // Natural 8-bit tall grass
      g.fillStyle = '#89c973';
      g.fillRect(x, y, s, s);
      const sway = ctxInfo.reducedMotion ? 0 : Math.sin(time * 2.2 + c * 0.8 + r * 0.5) * 0.35 * p;
      g.fillStyle = '#3f8742';
      // 3 crisp pixel tufts
      for (let i = 0; i < 3; i++) {
        const bx = x + p * (1.2 + i * 2.3) + sway;
        const by = y + p * (2.6 + (i % 2) * 1.8);
        g.fillRect(bx, by, p * 0.9, p * 2.8);
        g.fillRect(bx - p * 0.5, by + p * 0.7, p * 0.6, p * 1.6);
        g.fillRect(bx + p * 0.8, by + p * 0.9, p * 0.6, p * 1.5);
      }
      g.fillStyle = '#2c6631';
      g.fillRect(x + p * 1, y + p * 6.2, p * 6, p * 0.7);
      return;
    }

    // t === 2: Water pond
    g.fillStyle = '#589fd6';
    g.fillRect(x, y, s, s);
    const wave = ctxInfo.reducedMotion ? 0 : Math.floor((time * 2 + c + r) % 2);
    g.fillStyle = '#a2d3f5';
    g.fillRect(x + p * (1.5 + wave * 0.8), y + p * 2.2, p * 2.4, p * 0.75);
    g.fillRect(x + p * (3.8 - wave * 0.8), y + p * 5.2, p * 2.5, p * 0.75);
  }

  function drawTrainer(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
    const p = s / 10;
    const ox = cx - s * 0.5;
    const oy = cy - s * 0.54;
    const bob = moveT < 1 && !ctxInfo.reducedMotion ? Math.sin(moveT * Math.PI) * -p * 0.85 : 0;

    // Ground shadow
    g.fillStyle = 'rgba(17, 17, 17, 0.22)';
    g.fillRect(ox + p * 2.5, oy + p * 8.4, p * 5, p * 1.1);

    const y = oy + bob;
    // Legs (2-frame stride)
    g.fillStyle = '#25354a';
    const legL = moveT < 1 && stepToggle === 0 ? p * 0.45 : 0;
    const legR = moveT < 1 && stepToggle === 1 ? p * 0.45 : 0;
    g.fillRect(ox + p * 3.1, y + p * 6.7 - legL, p * 1.5, p * 2);
    g.fillRect(ox + p * 5.4, y + p * 6.7 - legR, p * 1.5, p * 2);

    // Jacket / torso
    g.fillStyle = '#2f65a6';
    g.fillRect(ox + p * 2.7, y + p * 4.4, p * 4.6, p * 2.6);
    g.fillStyle = '#ffffff';
    g.fillRect(ox + p * 4.5, y + p * 4.6, p * 1, p * 2.2);

    // Head / face
    g.fillStyle = '#f2caa3';
    g.fillRect(ox + p * 3, y + p * 2.2, p * 4, p * 2.4);

    // Eyes depending on direction
    g.fillStyle = '#111111';
    if (facing === 'down') {
      g.fillRect(ox + p * 3.7, y + p * 3.1, p * 0.7, p * 0.9);
      g.fillRect(ox + p * 5.6, y + p * 3.1, p * 0.7, p * 0.9);
    } else if (facing === 'left') {
      g.fillRect(ox + p * 3.4, y + p * 3.1, p * 0.7, p * 0.9);
    } else if (facing === 'right') {
      g.fillRect(ox + p * 5.9, y + p * 3.1, p * 0.7, p * 0.9);
    }

    // Iconic red cap
    g.fillStyle = '#d63d34';
    g.fillRect(ox + p * 2.4, y + p * 1.1, p * 5.2, p * 1.5);
    g.fillStyle = '#ffffff';
    g.fillRect(ox + p * 4.1, y + p * 1.4, p * 1.8, p * 0.7);
    // Cap brim
    g.fillStyle = '#b42c24';
    if (facing === 'left') g.fillRect(ox + p * 1.8, y + p * 2.1, p * 2.8, p * 0.55);
    else if (facing === 'right') g.fillRect(ox + p * 5.4, y + p * 2.1, p * 2.8, p * 0.55);
    else g.fillRect(ox + p * 2.5, y + p * 2.1, p * 5, p * 0.55);
  }

  function drawWildSprite(g: CanvasRenderingContext2D, cx: number, cy: number, lv: number, time: number) {
    const p = 3.2;
    g.save();
    g.translate(cx, cy);
    if (lv >= 50) {
      // Boss Lv. 100 Dragon silhouette with subtle glitch jitter
      const jitter = !ctxInfo.reducedMotion && lv >= 80 ? (Math.sin(time * 42) > 0.6 ? 1.5 : 0) : 0;
      g.translate(jitter, 0);
      g.fillStyle = lv >= 80 ? '#111111' : '#8b2635';
      // Wings
      g.fillRect(-p * 5, -p * 3, p * 3, p * 3);
      g.fillRect(p * 2, -p * 3, p * 3, p * 3);
      // Body + horns
      g.fillRect(-p * 2.2, -p * 2.5, p * 4.4, p * 5);
      g.fillRect(-p * 3, -p * 4, p * 1.2, p * 1.8);
      g.fillRect(p * 1.8, -p * 4, p * 1.2, p * 1.8);
      // Glowing crimson eyes
      g.fillStyle = '#ff4d4d';
      g.fillRect(-p * 1.2, -p * 1.4, p * 0.8, p * 0.8);
      g.fillRect(p * 0.4, -p * 1.4, p * 0.8, p * 0.8);
    } else if (lv >= 18) {
      // Mid-tier horned wolf/beast
      g.fillStyle = '#c46c22';
      g.fillRect(-p * 3, -p * 1.5, p * 6, p * 3.5);
      g.fillRect(-p * 2.5, -p * 3, p * 1.2, p * 1.5);
      g.fillRect(p * 1.3, -p * 3, p * 1.2, p * 1.5);
      g.fillStyle = '#111111';
      g.fillRect(-p * 1.4, -p * 0.4, p * 0.8, p * 0.8);
      g.fillRect(p * 0.6, -p * 0.4, p * 0.8, p * 0.8);
    } else {
      // Cute Route 1 pixel bird / sprout
      g.fillStyle = '#7d6247';
      g.fillRect(-p * 2.2, -p * 1.6, p * 4.4, p * 3.4);
      g.fillStyle = '#e7d5ad';
      g.fillRect(-p * 1.4, 0, p * 2.8, p * 1.6);
      g.fillStyle = '#e09a2b';
      g.fillRect(p * 2, -p * 0.6, p * 1.2, p * 0.9);
      g.fillStyle = '#111111';
      g.fillRect(p * 0.4, -p * 0.9, p * 0.8, p * 0.8);
    }
    g.restore();
  }

  function drawSparkline(g: CanvasRenderingContext2D) {
    const stripY = mapY + mapH + 14;
    const stripH = Math.max(36, ctxInfo.height - stripY - 10);
    const leftX = mapX;
    const rightX = mapX + mapW;

    // Hairline separator
    g.strokeStyle = '#e5e5e5';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(leftX, stripY - 4);
    g.lineTo(rightX, stripY - 4);
    g.stroke();

    // Left stats block
    g.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillStyle = '#111111';
    g.fillText(`STARTER LV.${trainerLevel}`, leftX, stripY + 3);

    g.font = '500 10.5px ui-sans-serif, system-ui, sans-serif';
    g.fillStyle = '#6a6a6a';
    g.fillText(`Wild Lv.${wildLevel}  ·  ${wins} wins  ·  ${wipes} wipes`, leftX, stripY + 19);

    // Right sparkline: Balance Curve
    const chartW = Math.min(168, mapW * 0.42);
    const chartX = rightX - chartW;
    const chartY = stripY + 4;
    const chartH = Math.min(28, stripH - 8);

    // Ideal gentle curve dashed baseline
    g.save();
    g.setLineDash([2, 3]);
    g.strokeStyle = '#d4d4d4';
    g.beginPath();
    g.moveTo(chartX, chartY + chartH - 3);
    g.lineTo(chartX + chartW, chartY + 4);
    g.stroke();
    g.restore();

    if (curveHistory.length > 1) {
      const broken = wildLevel >= trainerLevel + 10;
      g.beginPath();
      for (let i = 0; i < curveHistory.length; i++) {
        const px = chartX + (chartW * i) / (curveHistory.length - 1);
        const norm = clamp((curveHistory[i] - 1) / 19, 0, 1);
        const py = chartY + chartH - norm * (chartH - 4) - 2;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokeStyle = broken ? '#b83232' : '#3e8e46';
      g.lineWidth = 1.8;
      g.lineJoin = 'round';
      g.stroke();
    }

    g.font = '500 9.5px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillStyle = '#888888';
    g.fillText('progression curve', rightX, chartY + chartH + 2);
  }

  return {
    id: 'rom',
    init(ctx) {
      ctxInfo = ctx;
      cloneDefaultMap();
      computeLayout();
      emitStatus();
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      computeLayout();
    },
    update(dt) {
      shakeTimer = Math.max(0, shakeTimer - dt);
      levelUpFlash = Math.max(0, levelUpFlash - dt);

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 120 * dt;
        if (pt.life >= pt.maxLife) particles.splice(i, 1);
      }

      if (encounter.active) {
        encounter.timer += dt;
        if (encounter.timer >= encounter.duration) {
          finishEncounter();
        }
        return;
      }

      if (moveT < 1) {
        const speed = ctxInfo.reducedMotion ? 8 : 3.4;
        moveT = Math.min(1, moveT + dt * speed);
        if (moveT >= 1) {
          trainerCol = targetCol;
          trainerRow = targetRow;
          idleTimer = ctxInfo.reducedMotion ? 0.55 : 0.14;
          stepsSinceEncounter++;

          if (grid[trainerRow][trainerCol] === 1 && stepsSinceEncounter >= 2) {
            const chance = wildLevel >= 50 ? 0.48 : 0.34;
            if (Math.random() < chance) {
              triggerEncounter();
            }
          }
        }
      } else {
        idleTimer -= dt;
        if (idleTimer <= 0) {
          pickNextAutoStep();
        }
      }
    },
    draw(g, time) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      // Subtle screen shake on instant KO
      if (shakeTimer > 0 && !ctxInfo.reducedMotion) {
        const mag = shakeTimer * 10;
        g.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Draw crisp outer frame around Route 1 map
      g.fillStyle = '#f8f8f6';
      g.fillRect(mapX - 2, mapY - 2, mapW + 4, mapH + 4);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          drawTile(g, c, r, grid[r][c], time);
        }
      }

      // Subtle tile grid hairlines on interior playable area
      g.strokeStyle = 'rgba(17, 17, 17, 0.06)';
      g.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        g.beginPath();
        g.moveTo(mapX + c * tileSize + 0.5, mapY + tileSize);
        g.lineTo(mapX + c * tileSize + 0.5, mapY + mapH - tileSize);
        g.stroke();
      }
      for (let r = 1; r < ROWS; r++) {
        g.beginPath();
        g.moveTo(mapX + tileSize, mapY + r * tileSize + 0.5);
        g.lineTo(mapX + mapW - tileSize, mapY + r * tileSize + 0.5);
        g.stroke();
      }

      // Outer 1px drafting border
      g.strokeStyle = '#111111';
      g.lineWidth = 1.25;
      g.strokeRect(mapX - 0.5, mapY - 0.5, mapW + 1, mapH + 1);

      // Trainer position
      const tx = mapX + (lerp(fromCol, targetCol, moveT) + 0.5) * tileSize;
      const ty = mapY + (lerp(fromRow, targetRow, moveT) + 0.5) * tileSize;
      drawTrainer(g, tx, ty, tileSize);

      // Level-up tiny floating +1 badge
      if (levelUpFlash > 0) {
        g.save();
        g.globalAlpha = clamp(levelUpFlash * 1.6, 0, 1);
        g.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.textAlign = 'center';
        g.fillStyle = '#2d7a36';
        g.fillText(`+1 LV`, tx, ty - tileSize * 0.65 - (0.7 - levelUpFlash) * 16);
        g.restore();
      }

      // Particles
      for (const pt of particles) {
        const alpha = 1 - pt.life / pt.maxLife;
        g.fillStyle = pt.color;
        g.globalAlpha = alpha;
        g.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
      g.globalAlpha = 1;

      // Encounter pop-up card
      if (encounter.active) {
        const progress = encounter.timer / encounter.duration;
        const popScale = progress < 0.14 ? progress / 0.14 : 1;

        // Crisp "!" bubble above trainer on initial frame
        if (progress < 0.35) {
          g.fillStyle = '#ffffff';
          g.strokeStyle = '#111111';
          g.lineWidth = 1.2;
          g.fillRect(tx - 8, ty - tileSize * 0.95, 16, 15);
          g.strokeRect(tx - 8, ty - tileSize * 0.95, 16, 15);
          g.font = '700 11px ui-monospace, monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = encounter.won ? '#111111' : '#b83232';
          g.fillText('!', tx, ty - tileSize * 0.95 + 8);
        } else {
          // Miniature crisp battle card floating neatly inside map bounds
          const cardW = 132;
          const cardH = 54;
          const cardX = clamp(tx - cardW * 0.5, mapX + 8, mapX + mapW - cardW - 8);
          const cardY = clamp(ty - tileSize * 0.7 - cardH, mapY + 8, mapY + mapH - cardH - 8);

          g.save();
          g.translate(cardX + cardW * 0.5, cardY + cardH * 0.5);
          g.scale(popScale, popScale);
          g.translate(-cardW * 0.5, -cardH * 0.5);

          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, cardW, cardH);
          g.strokeStyle = encounter.won ? '#111111' : '#b83232';
          g.lineWidth = 1.5;
          g.strokeRect(0, 0, cardW, cardH);

          drawWildSprite(g, 28, 28, encounter.wildLevel, time);

          g.textAlign = 'left';
          g.textBaseline = 'top';
          g.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          g.fillStyle = '#111111';
          g.fillText(`WILD LV.${encounter.wildLevel}`, 54, 10);

          g.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
          if (progress > 0.6) {
            g.fillStyle = encounter.won ? '#2e7d36' : '#b83232';
            g.fillText(encounter.won ? 'Victory (+1 Lv)' : 'Instant KO!', 54, 29);
          } else {
            g.fillStyle = '#6a6a6a';
            g.fillText(`vs Lv.${trainerLevel}`, 54, 29);
          }
          g.restore();
        }
      }

      drawSparkline(g);
      g.restore();
    },
    onPointerDown(x, y) {
      const hit = tileAtPoint(x, y);
      if (!hit) return false;
      painting = true;
      lastPaintedKey = '';
      const desired: TileType = brush === 'grass' ? 1 : brush === 'water' ? 2 : 0;
      // Clicking a tile that already matches the active brush toggles it back to path
      paintTarget = grid[hit.r][hit.c] === desired ? 0 : desired;
      paintTile(hit.c, hit.r, paintTarget);
      return true;
    },
    onPointerMove(x, y) {
      if (!painting) return;
      const hit = tileAtPoint(x, y);
      if (hit) paintTile(hit.c, hit.r, paintTarget);
    },
    onPointerUp() {
      painting = false;
      lastPaintedKey = '';
    },
    onKeyDown(key) {
      if (encounter.active || moveT < 0.7) return false;
      if (key === 'ArrowUp' || key === 'w' || key === 'W') return startMove(trainerCol, trainerRow - 1);
      if (key === 'ArrowDown' || key === 's' || key === 'S') return startMove(trainerCol, trainerRow + 1);
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') return startMove(trainerCol - 1, trainerRow);
      if (key === 'ArrowRight' || key === 'd' || key === 'D') return startMove(trainerCol + 1, trainerRow);
      return false;
    },
    setParam(name, value) {
      if (name === 'wildLevel') {
        wildLevel = clamp(Number(value), 3, 100);
        emitStatus();
      } else if (name === 'brush' && (value === 'grass' || value === 'path' || value === 'water')) {
        brush = value;
      }
    },
    triggerAction(action) {
      if (action === 'reset') resetAll();
      if (action === 'lv100') {
        wildLevel = 100;
        emitStatus();
      }
    },
    getState() {
      return { wildLevel, brush, trainerLevel };
    },
    destroy() {
      particles.length = 0;
    },
  };
}
