import { LABS, clamp, lerp, type LabContext, type LabInstance } from '../types';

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
  manual: boolean;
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
    height: 348,
    dpr: 1,
    reducedMotion: false,
    onCaptionChange: () => {},
    requestRender: () => {},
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
    duration: 1.4,
    wildLevel: 5,
    won: true,
    manual: false,
  };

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

  function emitUserCaption() {
    const grassCount = countGrass();
    if (grassCount === 0) {
      ctxInfo.onCaptionChange('No tall grass left on Route 1. Without encounters, progression stops flat.');
    } else if (wildLevel >= trainerLevel + 10) {
      ctxInfo.onCaptionChange(
        `Lv. ${wildLevel} wild spawns wipe a Lv. ${trainerLevel} starter on contact, resetting the whole curve.`,
      );
    } else if (wildLevel >= trainerLevel + 5) {
      ctxInfo.onCaptionChange(
        `A Lv. ${wildLevel} spike outpaces a Lv. ${trainerLevel} starter before the curve can climb.`,
      );
    } else {
      ctxInfo.onCaptionChange(LABS[0].caption);
    }
  }

  function computeLayout() {
    const footerH = 44;
    const padX = 12;
    const padTop = 8;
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
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 26 + Math.random() * 40;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 14,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.2,
        color,
        size: 2.5 + Math.random() * 1.5,
      });
    }
  }

  function isWalkable(c: number, r: number): boolean {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const t = grid[r][c];
    return t === 0 || t === 1;
  }

  function startMove(nc: number, nr: number, manual = false): boolean {
    if (!isWalkable(nc, nr)) return false;
    fromCol = trainerCol;
    fromRow = trainerRow;
    targetCol = nc;
    targetRow = nr;
    stepToggle = 1 - stepToggle;
    if (nc > trainerCol) facing = 'right';
    else if (nc < trainerCol) facing = 'left';
    else if (nr > trainerRow) facing = 'down';
    else if (nr < trainerRow) facing = 'up';

    if (ctxInfo.reducedMotion) {
      trainerCol = nc;
      trainerRow = nr;
      fromCol = nc;
      fromRow = nr;
      moveT = 1;
      stepsSinceEncounter++;
      if (grid[trainerRow][trainerCol] === 1 && stepsSinceEncounter >= 2) {
        const chance = wildLevel >= 50 ? 0.55 : 0.4;
        if (Math.random() < chance) {
          triggerEncounter(manual);
          finishEncounter();
        }
      }
      return true;
    }

    moveT = 0;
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
      const fallback = dirs
        .map(([dc, dr]) => ({ c: trainerCol + dc, r: trainerRow + dr }))
        .filter(({ c, r }) => isWalkable(c, r));
      if (fallback.length > 0) {
        const pick = fallback[Math.floor(Math.random() * fallback.length)];
        startMove(pick.c, pick.r, false);
      }
      return;
    }

    const weighted = candidates.map((cand) => {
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
        startMove(item.c, item.r, false);
        return;
      }
    }
    startMove(weighted[0].c, weighted[0].r, false);
  }

  function triggerEncounter(manual: boolean) {
    const won = wildLevel <= trainerLevel + 4;
    encounter.active = true;
    encounter.timer = 0;
    encounter.duration = won ? 1.25 : 1.5;
    encounter.wildLevel = wildLevel;
    encounter.won = won;
    encounter.manual = manual;
    stepsSinceEncounter = 0;

    const ex = mapX + (trainerCol + 0.5) * tileSize;
    const ey = mapY + (trainerRow + 0.5) * tileSize;
    if (!won) {
      shakeTimer = ctxInfo.reducedMotion ? 0 : 0.42;
      spawnBurst(ex, ey, '#111111', 8);
    } else {
      spawnBurst(ex, ey, '#3d7a47', 6);
    }
  }

  function finishEncounter() {
    encounter.active = false;
    if (encounter.won) {
      trainerLevel = Math.min(20, trainerLevel + 1);
      levelUpFlash = ctxInfo.reducedMotion ? 0 : 0.65;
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
    // Never spam aria-live from autonomous walker ticks; only update caption on manual step
    if (encounter.manual) {
      emitUserCaption();
    }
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

    if (
      type === 2 &&
      ((c === trainerCol && r === trainerRow) || (c === targetCol && r === targetRow))
    ) {
      return;
    }

    grid[r][c] = type;
    const cx = mapX + (c + 0.5) * tileSize;
    const cy = mapY + (r + 0.5) * tileSize;
    const color = type === 1 ? '#3d7a47' : type === 2 ? '#6e9ebb' : '#bfb396';
    spawnBurst(cx, cy, color, 4);
    emitUserCaption();
    ctxInfo.requestRender();
  }

  function resetAll() {
    cloneDefaultMap();
    wildLevel = 5;
    trainerLevel = 5;
    trainerCol = 5;
    trainerRow = 5;
    fromCol = 5;
    fromRow = 5;
    targetCol = 5;
    targetRow = 5;
    moveT = 1;
    facing = 'up';
    encounter.active = false;
    shakeTimer = 0;
    levelUpFlash = 0;
    particles.length = 0;
    curveHistory = [5, 5, 5];
    emitUserCaption();
    ctxInfo.requestRender();
  }

  function drawPixelTree(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    g.fillStyle = '#c2d8b4';
    g.fillRect(x, y, s, s);
    const p = s / 8;
    g.fillStyle = '#7a6650';
    g.fillRect(x + p * 3, y + p * 5.6, p * 2, p * 2.1);
    g.fillStyle = '#2d5c36';
    g.fillRect(x + p * 1, y + p * 2.5, p * 6, p * 3.8);
    g.fillStyle = '#3d7a47';
    g.fillRect(x + p * 1.5, y + p * 1.1, p * 5, p * 3.4);
    g.fillStyle = '#5c9665';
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
      g.fillStyle = '#eee7d5';
      g.fillRect(x, y, s, s);
      g.fillStyle = '#dcd2ba';
      if ((c + r) % 2 === 0) {
        g.fillRect(x + p * 1.5, y + p * 2, p, p);
        g.fillRect(x + p * 5.5, y + p * 5.5, p, p);
      } else {
        g.fillRect(x + p * 5, y + p * 2.2, p, p);
      }
      return;
    }

    if (t === 1) {
      g.fillStyle = '#a4cc96';
      g.fillRect(x, y, s, s);
      const sway = ctxInfo.reducedMotion ? 0 : Math.sin(time * 2.2 + c * 0.8 + r * 0.5) * 0.3 * p;
      g.fillStyle = '#3d7a47';
      for (let i = 0; i < 3; i++) {
        const bx = x + p * (1.2 + i * 2.3) + sway;
        const by = y + p * (2.6 + (i % 2) * 1.8);
        g.fillRect(bx, by, p * 0.9, p * 2.8);
        g.fillRect(bx - p * 0.5, by + p * 0.7, p * 0.6, p * 1.6);
        g.fillRect(bx + p * 0.8, by + p * 0.9, p * 0.6, p * 1.5);
      }
      g.fillStyle = '#2d5c36';
      g.fillRect(x + p * 1, y + p * 6.2, p * 6, p * 0.7);
      return;
    }

    g.fillStyle = '#8ab3cc';
    g.fillRect(x, y, s, s);
    const wave = ctxInfo.reducedMotion ? 0 : Math.floor((time * 2 + c + r) % 2);
    g.fillStyle = '#c5dfee';
    g.fillRect(x + p * (1.5 + wave * 0.8), y + p * 2.2, p * 2.4, p * 0.75);
    g.fillRect(x + p * (3.8 - wave * 0.8), y + p * 5.2, p * 2.5, p * 0.75);
  }

  function drawTrainer(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
    const p = s / 10;
    const ox = cx - s * 0.5;
    const oy = cy - s * 0.54;
    const bob = moveT < 1 && !ctxInfo.reducedMotion ? Math.sin(moveT * Math.PI) * -p * 0.85 : 0;

    g.fillStyle = 'rgba(17, 17, 17, 0.2)';
    g.fillRect(ox + p * 2.5, oy + p * 8.4, p * 5, p * 1.1);

    const y = oy + bob;
    g.fillStyle = '#26323e';
    const legL = moveT < 1 && stepToggle === 0 ? p * 0.45 : 0;
    const legR = moveT < 1 && stepToggle === 1 ? p * 0.45 : 0;
    g.fillRect(ox + p * 3.1, y + p * 6.7 - legL, p * 1.5, p * 2);
    g.fillRect(ox + p * 5.4, y + p * 6.7 - legR, p * 1.5, p * 2);

    g.fillStyle = '#3c5b78';
    g.fillRect(ox + p * 2.7, y + p * 4.4, p * 4.6, p * 2.6);
    g.fillStyle = '#ffffff';
    g.fillRect(ox + p * 4.5, y + p * 4.6, p * 1, p * 2.2);

    g.fillStyle = '#edd0b0';
    g.fillRect(ox + p * 3, y + p * 2.2, p * 4, p * 2.4);

    g.fillStyle = '#111111';
    if (facing === 'down') {
      g.fillRect(ox + p * 3.7, y + p * 3.1, p * 0.7, p * 0.9);
      g.fillRect(ox + p * 5.6, y + p * 3.1, p * 0.7, p * 0.9);
    } else if (facing === 'left') {
      g.fillRect(ox + p * 3.4, y + p * 3.1, p * 0.7, p * 0.9);
    } else if (facing === 'right') {
      g.fillRect(ox + p * 5.9, y + p * 3.1, p * 0.7, p * 0.9);
    }

    g.fillStyle = '#b5433b';
    g.fillRect(ox + p * 2.4, y + p * 1.1, p * 5.2, p * 1.5);
    g.fillStyle = '#ffffff';
    g.fillRect(ox + p * 4.1, y + p * 1.4, p * 1.8, p * 0.7);
    g.fillStyle = '#8f3029';
    if (facing === 'left') g.fillRect(ox + p * 1.8, y + p * 2.1, p * 2.8, p * 0.55);
    else if (facing === 'right') g.fillRect(ox + p * 5.4, y + p * 2.1, p * 2.8, p * 0.55);
    else g.fillRect(ox + p * 2.5, y + p * 2.1, p * 5, p * 0.55);
  }

  function drawWildSprite(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    lv: number,
    time: number,
  ) {
    const p = clamp(tileSize / 10, 2.2, 3.4);
    g.save();
    g.translate(cx, cy);
    if (lv >= 50) {
      const jitter = !ctxInfo.reducedMotion && lv >= 80 ? (Math.sin(time * 42) > 0.6 ? 1.4 : 0) : 0;
      g.translate(jitter, 0);
      g.fillStyle = '#111111';
      g.fillRect(-p * 4.8, -p * 2.8, p * 2.8, p * 2.8);
      g.fillRect(p * 2, -p * 2.8, p * 2.8, p * 2.8);
      g.fillRect(-p * 2.1, -p * 2.4, p * 4.2, p * 4.8);
      g.fillRect(-p * 2.8, -p * 3.8, p * 1.1, p * 1.6);
      g.fillRect(p * 1.7, -p * 3.8, p * 1.1, p * 1.6);
      g.fillStyle = '#ffffff';
      g.fillRect(-p * 1.2, -p * 1.3, p * 0.8, p * 0.8);
      g.fillRect(p * 0.4, -p * 1.3, p * 0.8, p * 0.8);
    } else if (lv >= 18) {
      g.fillStyle = '#4a4a4a';
      g.fillRect(-p * 2.8, -p * 1.4, p * 5.6, p * 3.2);
      g.fillRect(-p * 2.4, -p * 2.8, p * 1.1, p * 1.4);
      g.fillRect(p * 1.3, -p * 2.8, p * 1.1, p * 1.4);
      g.fillStyle = '#ffffff';
      g.fillRect(-p * 1.3, -p * 0.4, p * 0.75, p * 0.75);
      g.fillRect(p * 0.55, -p * 0.4, p * 0.75, p * 0.75);
    } else {
      g.fillStyle = '#6f5c47';
      g.fillRect(-p * 2.1, -p * 1.5, p * 4.2, p * 3.2);
      g.fillStyle = '#ebe0c5';
      g.fillRect(-p * 1.3, 0, p * 2.6, p * 1.5);
      g.fillStyle = '#111111';
      g.fillRect(p * 0.4, -p * 0.8, p * 0.75, p * 0.75);
    }
    g.restore();
  }

  function drawMinimalProgression(g: CanvasRenderingContext2D) {
    const stripY = mapY + mapH + 12;
    const leftX = mapX;
    const rightX = mapX + mapW;

    g.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#6a6a6a';
    g.fillText(`Lv. ${trainerLevel}`, leftX, stripY + 12, Math.max(60, mapW * 0.35));

    const chartW = Math.min(180, mapW * 0.48);
    const chartX = rightX - chartW;
    const chartY = stripY + 2;
    const chartH = 20;

    g.save();
    g.setLineDash([2, 3]);
    g.strokeStyle = '#dddddd';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(chartX, chartY + chartH - 2);
    g.lineTo(chartX + chartW, chartY + 2);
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
      g.strokeStyle = broken ? '#111111' : '#3d7a47';
      g.lineWidth = 1.6;
      g.lineJoin = 'round';
      g.stroke();
    }
  }

  return {
    id: 'rom',
    init(ctx) {
      ctxInfo = ctx;
      cloneDefaultMap();
      computeLayout();
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      computeLayout();
    },
    setReducedMotion(reduced) {
      ctxInfo.reducedMotion = reduced;
      if (reduced) {
        if (moveT < 1) {
          trainerCol = targetCol;
          trainerRow = targetRow;
          fromCol = targetCol;
          fromRow = targetRow;
          moveT = 1;
        }
        if (encounter.active) {
          finishEncounter();
        }
        shakeTimer = 0;
        levelUpFlash = 0;
        particles.length = 0;
      }
    },
    update(dt) {
      if (ctxInfo.reducedMotion) {
        return false;
      }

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
        return true;
      }

      if (moveT < 1) {
        moveT = Math.min(1, moveT + dt * 3.4);
        if (moveT >= 1) {
          trainerCol = targetCol;
          trainerRow = targetRow;
          idleTimer = 0.16;
          stepsSinceEncounter++;

          if (grid[trainerRow][trainerCol] === 1 && stepsSinceEncounter >= 2) {
            const chance = wildLevel >= 50 ? 0.48 : 0.34;
            if (Math.random() < chance) {
              triggerEncounter(false);
            }
          }
        }
      } else {
        idleTimer -= dt;
        if (idleTimer <= 0) {
          pickNextAutoStep();
        }
      }

      return true;
    },
    draw(g, time) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      // Decaying-sine shake on instant KO (not raw Math.random)
      if (shakeTimer > 0 && !ctxInfo.reducedMotion) {
        const norm = shakeTimer / 0.42;
        const sx = Math.sin(shakeTimer * 74) * 5 * norm * norm;
        const sy = Math.cos(shakeTimer * 51) * 2.5 * norm * norm;
        g.translate(sx, sy);
      }

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          drawTile(g, c, r, grid[r][c], time);
        }
      }

      // Batched interior tile grid hairlines (single beginPath/stroke)
      g.strokeStyle = 'rgba(17, 17, 17, 0.06)';
      g.lineWidth = 1;
      g.beginPath();
      for (let c = 1; c < COLS; c++) {
        const gx = mapX + c * tileSize + 0.5;
        g.moveTo(gx, mapY + tileSize);
        g.lineTo(gx, mapY + mapH - tileSize);
      }
      for (let r = 1; r < ROWS; r++) {
        const gy = mapY + r * tileSize + 0.5;
        g.moveTo(mapX + tileSize, gy);
        g.lineTo(mapX + mapW - tileSize, gy);
      }
      g.stroke();

      // Crisp 1px outer map frame
      g.strokeStyle = '#111111';
      g.lineWidth = 1.2;
      g.strokeRect(mapX - 0.5, mapY - 0.5, mapW + 1, mapH + 1);

      const tx = mapX + (lerp(fromCol, targetCol, moveT) + 0.5) * tileSize;
      const ty = mapY + (lerp(fromRow, targetRow, moveT) + 0.5) * tileSize;

      // Highlight tile directly on encounter
      if (encounter.active) {
        const tileX = mapX + trainerCol * tileSize;
        const tileY = mapY + trainerRow * tileSize;
        g.strokeStyle = encounter.won ? '#3d7a47' : '#111111';
        g.lineWidth = 2;
        g.strokeRect(tileX + 1, tileY + 1, tileSize - 2, tileSize - 2);
      }

      drawTrainer(g, tx, ty, tileSize);

      if (levelUpFlash > 0) {
        g.save();
        g.globalAlpha = clamp(levelUpFlash * 1.6, 0, 1);
        g.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        g.fillStyle = '#3d7a47';
        g.fillText('+1', tx, ty - tileSize * 0.55 - (0.65 - levelUpFlash) * 14);
        g.restore();
      }

      for (const pt of particles) {
        g.fillStyle = pt.color;
        g.globalAlpha = 1 - pt.life / pt.maxLife;
        g.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
      g.globalAlpha = 1;

      // On-tile encounter display (no popup card box)
      if (encounter.active) {
        const progress = encounter.timer / encounter.duration;
        if (progress < 0.28) {
          g.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
          g.textAlign = 'center';
          g.textBaseline = 'bottom';
          g.fillStyle = '#111111';
          g.fillText('!', tx, ty - tileSize * 0.52);
        } else {
          // Wild sprite emerges directly beside/above the trainer on the tile
          const side = trainerCol < COLS - 3 ? 1 : -1;
          const spriteX = clamp(tx + side * tileSize * 0.72, mapX + tileSize + 14, mapX + mapW - tileSize - 14);
          const spriteY = clamp(ty - tileSize * 0.12, mapY + tileSize + 14, mapY + mapH - tileSize - 10);
          const pop = clamp((progress - 0.28) / 0.14, 0, 1);

          g.save();
          g.globalAlpha = pop;
          drawWildSprite(g, spriteX, spriteY, encounter.wildLevel, time);

          const labelY = Math.max(mapY + tileSize + 2, spriteY - tileSize * 0.58);
          const badge =
            progress > 0.62
              ? encounter.won
                ? `Lv.${encounter.wildLevel} · +1`
                : `Lv.${encounter.wildLevel} · KO`
              : `Lv.${encounter.wildLevel}`;

          g.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
          const tw = g.measureText(badge).width + 10;
          const bx = clamp(spriteX - tw * 0.5, mapX + 6, mapX + mapW - tw - 6);
          const by = Math.max(mapY + 6, labelY - 14);

          g.fillStyle = 'rgba(255, 255, 255, 0.92)';
          g.fillRect(bx, by, tw, 18);
          g.fillStyle = encounter.won ? '#3d7a47' : '#111111';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(badge, bx + tw * 0.5, by + 9, tw - 4);
          g.restore();
        }
      }

      drawMinimalProgression(g);
      g.restore();
    },
    onPointerDown(x, y) {
      const hit = tileAtPoint(x, y);
      if (!hit) return false;
      painting = true;
      lastPaintedKey = '';
      const desired: TileType = brush === 'grass' ? 1 : brush === 'water' ? 2 : 0;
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
      if (key === 'ArrowUp' || key === 'w' || key === 'W') return startMove(trainerCol, trainerRow - 1, true);
      if (key === 'ArrowDown' || key === 's' || key === 'S') return startMove(trainerCol, trainerRow + 1, true);
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') return startMove(trainerCol - 1, trainerRow, true);
      if (key === 'ArrowRight' || key === 'd' || key === 'D') return startMove(trainerCol + 1, trainerRow, true);
      return false;
    },
    setParam(name, value) {
      if (name === 'wildLevel') {
        wildLevel = clamp(Number(value), 3, 100);
        emitUserCaption();
      } else if (name === 'brush' && (value === 'grass' || value === 'path' || value === 'water')) {
        brush = value;
      }
    },
    triggerAction(action) {
      if (action === 'reset') resetAll();
    },
    getState() {
      return { wildLevel, brush, trainerLevel };
    },
    destroy() {
      particles.length = 0;
    },
  };
}
