import {
  ARENAS,
  DISKS,
  DT,
  OPPONENT_PARTS,
  RINGS,
  TIPS,
  WOBBLE_OMEGA,
  applyParts,
  clamp,
  collide,
  contain,
  launchTops,
  makeTop,
  rpmOf,
  stepTop,
} from './systems-physics.js';

const YOU_ACCENT = '#9a4e32';
const OPP_ACCENT = '#4d6270';
const BIN_COUNT = 16;
const PINION_RADIUS = 14;
const SETTLE_TAIL = 1.35;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function metalFill(ctx, x0, y0, x1, y1, cool) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (cool) {
    g.addColorStop(0, '#f4f6f7');
    g.addColorStop(0.42, '#c0c6cc');
    g.addColorStop(1, '#7b838b');
  } else {
    g.addColorStop(0, '#f6f0e6');
    g.addColorStop(0.4, '#c8b496');
    g.addColorStop(1, '#8a7458');
  }
  return g;
}

function ringRadiusAt(theta, ring) {
  if (ring.id === 'recoil') {
    const blades = 4;
    const sector = ((theta / (Math.PI * 2)) * blades + blades) % 1;
    const sweep = sector < 0.42 ? 1 : 0.72 + 0.18 * Math.sin(sector * Math.PI);
    return ring.radius * sweep;
  }
  if (ring.id === 'balance') {
    return ring.radius * (1 + 0.08 * Math.cos(3 * theta));
  }
  return ring.radius * (0.98 + 0.02 * Math.cos(6 * theta));
}

function drawRingPath(ctx, cx, cy, scale, ring, angle, squash) {
  ctx.beginPath();
  const steps = 80;
  for (let i = 0; i <= steps; i += 1) {
    const theta = angle + (i / steps) * Math.PI * 2;
    const r = ringRadiusAt(theta, ring) * scale;
    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r * squash;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawExtrudedEllipse(ctx, cx, cy, rx, ry, depth, fill, side) {
  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.ellipse(cx, cy + depth, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - rx, cy, rx * 2, depth);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawTopStudio(ctx, cx, cy, parts, angle, explode, scale, accent, swapSlide) {
  const ring = RINGS[parts.ring];
  const disk = DISKS[parts.disk];
  const tip = TIPS[parts.tip];
  const squash = 0.42;
  const gap = explode * 36 * scale;
  const slide = swapSlide * 46 * scale;

  ctx.save();
  ctx.fillStyle = 'rgba(17,17,17,0.08)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 62 * scale, 80 * scale, 15 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const tipY = cy + 40 * scale + gap * 0.85;
  ctx.fillStyle = tip.id === 'flat' ? '#3f3f3f' : '#5c5c5c';
  if (tip.id === 'flat') {
    drawExtrudedEllipse(ctx, cx, tipY, 16 * scale, 6.5 * scale, 8 * scale, '#4a4a4a', '#2c2c2c');
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - 7 * scale, tipY);
    ctx.lineTo(cx + 7 * scale, tipY);
    ctx.lineTo(cx, tipY + 22 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2f2f2f';
    ctx.fillRect(cx - 1.2 * scale, tipY + 18 * scale, 2.4 * scale, 6 * scale);
  }

  const dishY = cy + 22 * scale + gap * 0.35;
  drawExtrudedEllipse(ctx, cx, dishY, 34 * scale, 13 * scale, 6 * scale, '#d8d3cb', '#9a948b');
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (explode > 0.18) {
    const collarY = cy + 10 * scale;
    ctx.fillStyle = '#3a3a3a';
    for (let i = 0; i < 10; i += 1) {
      const a = angle + (i / 10) * Math.PI * 2;
      ctx.fillRect(
        cx + Math.cos(a) * 11 * scale - 1.4 * scale,
        collarY + Math.sin(a) * 5 * scale,
        2.8 * scale,
        3.4 * scale,
      );
    }
    ctx.beginPath();
    ctx.ellipse(cx, collarY, 12 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#2a2a2a';
    ctx.stroke();
  }

  const diskY = cy + 4 * scale;
  const diskR = disk.id === 'rim' ? 72 * scale : 50 * scale;
  const diskDepth = disk.id === 'rim' ? 9 * scale : 7 * scale;
  ctx.fillStyle = disk.id === 'rim' ? '#6f675c' : '#6d757c';
  ctx.beginPath();
  ctx.ellipse(cx + slide * 0.15, diskY + diskDepth, diskR, diskR * squash, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + slide * 0.15, diskY, diskR, diskR * squash, 0, 0, Math.PI * 2);
  ctx.fillStyle = metalFill(ctx, cx - diskR, diskY - 18, cx + diskR, diskY + 18, disk.id === 'core');
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx + slide * 0.15, diskY - 1.2 * scale, diskR * 0.92, diskR * squash * 0.78, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (disk.id === 'rim') {
    ctx.beginPath();
    ctx.ellipse(cx, diskY, 30 * scale, 12 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ece7de';
    ctx.fill();
    ctx.strokeStyle = '#2a2a2a';
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, diskY, 18 * scale, 7.5 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8d959c';
    ctx.fill();
  }

  const ringY = cy - 20 * scale - gap;
  ctx.save();
  ctx.translate(slide, 0);
  drawRingPath(ctx, cx, ringY + 7 * scale, 94 * scale, ring, angle, squash);
  ctx.fillStyle = '#8d8880';
  ctx.fill();
  drawRingPath(ctx, cx, ringY, 94 * scale, ring, angle, squash);
  ctx.fillStyle = ring.id === 'endurance' ? '#ddd6cc' : ring.id === 'recoil' ? '#cfd5db' : '#d5d2cc';
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(cx, ringY - 2 * scale, 16 * scale, 7 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.stroke();
  ctx.restore();
}

function drawBattleTop(ctx, top, proj, scale, visualAngle) {
  if (!top.alive && top.out === 'ringout' && top.fall >= 1) return;
  const p = proj(top.x, top.y);
  const squash = 0.55 - top.tilt * 0.12;
  const lean = top.tilt * 11;
  const cx = p.x + Math.cos(top.precess) * lean;
  const cy = p.y + Math.sin(top.precess) * lean * 0.55 - 8 + (top.out === 'ringout' ? top.fall * 18 : 0);
  const fade = top.alive ? 1 : top.out === 'ringout' ? 1 - top.fall * 0.35 : 0.4;
  const spin = visualAngle;
  const accent = top.owner === 'you' ? YOU_ACCENT : OPP_ACCENT;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(17,17,17,0.16)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 6, 16 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#333';
  ctx.beginPath();
  if (top.tip.id === 'flat') {
    ctx.ellipse(cx, cy + 9, 5.6 * scale, 2.3 * scale, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx - 2.3 * scale, cy + 6);
    ctx.lineTo(cx + 2.3 * scale, cy + 6);
    ctx.lineTo(cx, cy + 13);
    ctx.closePath();
  }
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(cx, cy + 5.2, 8.5 * scale, 3.6 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#cfc8be';
  ctx.fill();

  const diskR = (top.disk.id === 'rim' ? 16.5 : 12.2) * scale;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2.4, diskR, diskR * squash, 0, 0, Math.PI * 2);
  ctx.fillStyle = top.disk.id === 'rim' ? '#6f675c' : '#6d757c';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy, diskR, diskR * squash, 0, 0, Math.PI * 2);
  ctx.fillStyle = metalFill(ctx, cx - diskR, cy - 8, cx + diskR, cy + 8, top.owner !== 'you');
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (top.alive && top.omega > 8) {
    ctx.beginPath();
    ctx.ellipse(cx, cy - 4, 22 * scale, 12 * scale, 0, spin - 0.7, spin);
    ctx.strokeStyle = 'rgba(17,17,17,0.18)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  drawRingPath(ctx, cx, cy - 4, 22 * scale, top.ring, spin, squash);
  ctx.fillStyle = top.owner === 'you'
    ? (top.ring.id === 'endurance' ? '#d9d1c4' : '#c9d0d6')
    : '#b7b1a8';
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, cy - 6.2, 5.2 * scale, 2.4 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
}

function mount() {
  const root = document.getElementById('systems-root');
  if (!root) return;

  const studioCanvas = document.getElementById('studio-canvas');
  const battleCanvas = document.getElementById('battle-canvas');
  const graphCanvas = document.getElementById('graph-canvas');
  const outcomeEl = document.getElementById('outcome');
  const ripcord = document.getElementById('ripcord');
  const track = document.getElementById('ripcord-track');
  const handle = document.getElementById('ripcord-handle');
  const teeth = document.getElementById('ripcord-teeth');
  const gear = document.getElementById('launcher-gear');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const views = {
    studio: { canvas: studioCanvas, ctx: studioCanvas.getContext('2d'), w: 1, h: 1 },
    battle: { canvas: battleCanvas, ctx: battleCanvas.getContext('2d'), w: 1, h: 1 },
    graph: { canvas: graphCanvas, ctx: graphCanvas.getContext('2d'), w: 1, h: 1 },
  };

  const state = {
    parts: { ring: 'balance', disk: 'core', tip: 'flat' },
    shownParts: { ring: 'balance', disk: 'core', tip: 'flat' },
    arena: ARENAS.stadium,
    explode: 0,
    explodePhase: 'idle',
    explodeT: 0,
    swapSlide: 0,
    pendingParts: null,
    studioAngle: 0.3,
    you: makeTop({ ring: 'balance', disk: 'core', tip: 'flat' }, -0.22, 0.08, 'you'),
    opp: makeTop(OPPONENT_PARTS, 0.24, -0.06, 'opp'),
    youVis: 0.4,
    oppVis: 2.2,
    sparks: [],
    history: [],
    time: 0,
    battling: false,
    finished: false,
    settleT: 0,
    acc: 0,
    last: performance.now(),
    pull: {
      active: false,
      pointerId: null,
      startX: 0,
      startT: 0,
      maxT: 0,
      slips: 0,
      bins: [],
      lastBin: 0,
      window: [],
      lastSlipAt: 0,
    },
    handleT: 0,
    gearAngle: 0,
    autoPull: null,
    spring: null,
    visible: true,
    onscreen: true,
    looping: false,
  };

  function fitView(view) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = view.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const nextW = Math.round(w * dpr);
    const nextH = Math.round(h * dpr);
    if (view.canvas.width !== nextW || view.canvas.height !== nextH) {
      view.canvas.width = nextW;
      view.canvas.height = nextH;
    }
    view.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view.w = w;
    view.h = h;
  }

  function fitAll() {
    fitView(views.studio);
    fitView(views.battle);
    fitView(views.graph);
  }

  function setPressed() {
    root.querySelectorAll('[data-part]').forEach((btn) => {
      const on = state.parts[btn.dataset.part] === btn.dataset.value;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-arena]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.dataset.arena === state.arena.id ? 'true' : 'false');
    });
  }

  function resetTops() {
    state.you = makeTop(state.parts, -0.22, 0.08, 'you');
    state.opp = makeTop(OPPONENT_PARTS, 0.24, -0.06, 'opp');
    state.youVis = 0.4;
    state.oppVis = 2.2;
    state.sparks = [];
    state.history = [];
    state.time = 0;
    state.battling = false;
    state.finished = false;
    state.settleT = 0;
    outcomeEl.textContent = 'Pull the ripcord to launch both tops.';
  }

  function beginExplode(nextParts) {
    state.pendingParts = nextParts;
    state.explodePhase = reduceMotion ? 'swap' : 'open';
    state.explodeT = 0;
    if (reduceMotion) {
      state.shownParts = { ...nextParts };
      state.explode = 0;
      state.explodePhase = 'idle';
      state.pendingParts = null;
    }
  }

  function swapPart(layer, value) {
    if (state.parts[layer] === value) return;
    const next = { ...state.parts, [layer]: value };
    state.parts = next;
    applyParts(state.you, state.parts);
    setPressed();
    beginExplode(next);
    if (!state.battling || state.finished) resetTops();
    requestDraw();
  }

  function setArena(id) {
    state.arena = ARENAS[id];
    setPressed();
    resetTops();
    requestDraw();
  }

  root.querySelectorAll('[data-part]').forEach((btn) => {
    btn.addEventListener('click', () => swapPart(btn.dataset.part, btn.dataset.value));
  });
  root.querySelectorAll('[data-arena]').forEach((btn) => {
    btn.addEventListener('click', () => setArena(btn.dataset.arena));
  });

  studioCanvas.addEventListener('click', (event) => {
    const rect = studioCanvas.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    if (y < 0.42) {
      const order = ['recoil', 'balance', 'endurance'];
      swapPart('ring', order[(order.indexOf(state.parts.ring) + 1) % order.length]);
    } else if (y < 0.68) {
      swapPart('disk', state.parts.disk === 'rim' ? 'core' : 'rim');
    } else {
      swapPart('tip', state.parts.tip === 'flat' ? 'needle' : 'flat');
    }
  });

  function handleTravel() {
    return Math.max(8, track.clientWidth - handle.offsetWidth);
  }

  function setHandle(t) {
    state.handleT = clamp(t, 0, 1);
    const travelPx = state.handleT * handleTravel();
    handle.style.left = `${travelPx}px`;
    teeth.style.transform = `translateX(${-travelPx}px)`;
    state.gearAngle = travelPx / PINION_RADIUS;
    gear.style.transform = `rotate(${state.gearAngle}rad)`;
    ripcord.setAttribute('aria-valuenow', String(Math.round(state.handleT * 100)));
    ripcord.setAttribute('aria-valuetext', state.handleT < 0.02 ? 'Cord seated' : `Pulled ${Math.round(state.handleT * 100)} percent`);
  }

  function pullQuality() {
    const bins = state.pull.bins;
    const slips = state.pull.slips;
    const distance = state.pull.maxT;
    if (bins.length < 4) return { quality: 0.18, slips, smooth: 0.2 };
    const spans = [];
    for (let i = 1; i < bins.length; i += 1) {
      spans.push(Math.max(0.008, (bins[i] - bins[i - 1]) / 1000));
    }
    const mean = spans.reduce((a, b) => a + b, 0) / spans.length;
    const variance = spans.reduce((a, b) => a + (b - mean) ** 2, 0) / spans.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 1.4;
    const duration = (bins[bins.length - 1] - bins[0]) / 1000;
    const avgSpeed = duration > 0 ? distance / duration : 0;
    const speedFactor = clamp(avgSpeed / 1.55, 0.18, 1.08);
    const smooth = clamp(1 - cv * 0.7 - slips * 0.09, 0.12, 1);
    const reach = clamp(distance / 0.86, 0.2, 1);
    const quality = clamp(speedFactor * smooth * reach * (0.86 ** slips), 0.12, 1);
    return { quality, speed: avgSpeed, smooth, slips };
  }

  function launch(quality) {
    if (state.battling) return;
    resetTops();
    launchTops(state.you, state.opp, quality);
    state.battling = true;
    state.finished = false;
    state.settleT = 0;
    state.time = 0;
    state.history = [{ t: 0, you: rpmOf(state.you.omega), opp: rpmOf(state.opp.omega) }];
    outcomeEl.textContent = 'Battle live.';
    startSpring();
    wake();
  }

  function stillDropping(top) {
    return !top.alive && (top.fall < 1 || top.tilt < 1.1);
  }

  function settling() {
    return state.finished && (
      state.settleT < SETTLE_TAIL
      || stillDropping(state.you)
      || stillDropping(state.opp)
    );
  }

  function simulating() {
    return state.battling || settling();
  }

  function finishBattle() {
    if (state.finished) return;
    state.finished = true;
    state.battling = false;
    state.settleT = 0;
    const youOut = state.you.out;
    const oppOut = state.opp.out;
    let text = 'The dish went quiet.';
    if (youOut === 'ringout' && oppOut === 'ringout') {
      text = 'Both tops left the dish.';
    } else if (oppOut === 'ringout' && youOut !== 'ringout') {
      text = 'Ring-out knockout. Your top sent the opponent into a pocket.';
    } else if (youOut === 'ringout' && oppOut !== 'ringout') {
      text = 'Ring-out knockout. The opponent hunted your top into a pocket.';
    } else if (youOut === 'spinout' && oppOut !== 'spinout') {
      text = 'Outspin finish. The opponent kept spinning after yours toppled.';
    } else if (oppOut === 'spinout' && youOut !== 'spinout') {
      text = 'Survivor finish. Your top outspun the opponent.';
    } else if (!state.you.alive && !state.opp.alive) {
      text = state.you.omega >= state.opp.omega
        ? 'Survivor finish. Your top lasted a fraction longer.'
        : 'Outspin finish. The opponent lasted a fraction longer.';
    }
    outcomeEl.textContent = text;
  }

  function physics(dt) {
    if (!simulating()) return;
    stepTop(state.you, state.arena, dt);
    stepTop(state.opp, state.arena, dt);
    if (state.battling) {
      collide(state.you, state.opp, state.sparks);
      contain(state.you, state.arena, state.time);
      contain(state.opp, state.arena, state.time);
      state.time += dt;
      if (state.history.length === 0 || state.time - state.history[state.history.length - 1].t > 0.05) {
        state.history.push({
          t: state.time,
          you: rpmOf(state.you.omega),
          opp: rpmOf(state.opp.omega),
        });
      }
    } else {
      contain(state.you, state.arena, state.time);
      contain(state.opp, state.arena, state.time);
    }
    state.sparks = state.sparks.filter((spark) => {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.life -= dt * 3.6;
      return spark.life > 0;
    });
    if (state.battling && (!state.you.alive || !state.opp.alive)) finishBattle();
    if (state.finished && !state.battling) {
      state.settleT += dt;
    }
  }

  function drawStudio() {
    const { ctx, w, h } = views.studio;
    ctx.clearRect(0, 0, w, h);
    const scale = Math.min(w / 640, h / 280);
    drawTopStudio(
      ctx,
      w * 0.5,
      h * 0.5,
      state.shownParts,
      state.studioAngle,
      state.explode,
      scale * 1.05,
      YOU_ACCENT,
      state.swapSlide,
    );
  }

  function battleProjector(w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rx = Math.min(w * 0.4, h * 0.62);
    const ry = rx * (state.arena.id === 'kadai' ? 0.62 : 0.5);
    return {
      cx,
      cy,
      rx,
      ry,
      proj(x, y) {
        const r = Math.hypot(x, y);
        const depth = state.arena.id === 'kadai' ? 30 : 18;
        const z = depth * (1 - Math.min(1, (r / state.arena.radius) ** 2));
        return {
          x: cx + x * rx,
          y: cy + y * ry + z,
        };
      },
    };
  }

  function drawPocketBay(ctx, view, ang) {
    const half = state.arena.pocketHalf;
    ctx.beginPath();
    ctx.ellipse(view.cx, view.cy, view.rx + 2, view.ry + 2, 0, ang - half, ang + half);
    ctx.ellipse(view.cx, view.cy, view.rx + 22, view.ry + 16, 0, ang + half, ang - half, true);
    ctx.closePath();
    ctx.fillStyle = '#d7c4ae';
    ctx.fill();
    ctx.strokeStyle = '#b08968';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function drawArena(ctx, w, h, view) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (state.arena.id === 'stadium') {
      ctx.fillStyle = '#e7d3be';
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy + 12, view.rx + 20, view.ry + 16, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 3; i += 1) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / 3;
        drawPocketBay(ctx, view, ang);
      }
      const dish = ctx.createRadialGradient(view.cx - 18, view.cy + 10, 12, view.cx, view.cy + 8, view.rx);
      dish.addColorStop(0, '#f3e6d6');
      dish.addColorStop(0.62, '#e2cbb3');
      dish.addColorStop(1, '#c9a888');
      ctx.fillStyle = dish;
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy, view.rx, view.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a78464';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#d9dde1';
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy + 16, view.rx + 24, view.ry + 18, 0, 0, Math.PI * 2);
      ctx.fill();
      const wok = ctx.createRadialGradient(view.cx - 20, view.cy + 14, 10, view.cx, view.cy + 10, view.rx);
      wok.addColorStop(0, '#f7f8f9');
      wok.addColorStop(0.4, '#c9ced3');
      wok.addColorStop(1, '#8b9299');
      ctx.fillStyle = wok;
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy, view.rx, view.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6d747b';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 8; i += 1) {
        ctx.beginPath();
        ctx.ellipse(view.cx, view.cy + 2, view.rx * (0.24 + i * 0.09), view.ry * (0.24 + i * 0.09), 0, 0.2, Math.PI * 1.1);
        ctx.stroke();
      }
      [-1, 1].forEach((side) => {
        const hx = view.cx + side * (view.rx + 16);
        const hy = view.cy + 4;
        ctx.beginPath();
        ctx.ellipse(hx, hy, 11, 16, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#6a7178';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hx - side * 2, hy - 10, 2.1, 0, Math.PI * 2);
        ctx.fillStyle = '#4e555b';
        ctx.fill();
      });
    }
  }

  function drawBattle() {
    const { ctx, w, h } = views.battle;
    const view = battleProjector(w, h);
    drawArena(ctx, w, h, view);
    const scale = Math.min(w / 720, h / 420) * 1.15;
    const tops = [state.you, state.opp].sort((a, b) => a.y - b.y);
    tops.forEach((top) => {
      drawBattleTop(ctx, top, view.proj, scale, top.owner === 'you' ? state.youVis : state.oppVis);
    });
    state.sparks.forEach((spark) => {
      const p = view.proj(spark.x, spark.y);
      const p2 = view.proj(spark.x - spark.vx * 0.05, spark.y - spark.vy * 0.05);
      ctx.globalAlpha = spark.life;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.6 * spark.life;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.strokeStyle = '#f4efe4';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawGraph() {
    const { ctx, w, h } = views.graph;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dddddd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(28, 12);
    ctx.lineTo(28, h - 18);
    ctx.lineTo(w - 10, h - 18);
    ctx.stroke();
    const maxRpm = 12000;
    const maxT = Math.max(8, state.history.length ? state.history[state.history.length - 1].t : 8);
    const xOf = (t) => 28 + (t / maxT) * (w - 52);
    const yOf = (rpm) => (h - 18) - (rpm / maxRpm) * (h - 34);
    const wobbleY = yOf(rpmOf(WOBBLE_OMEGA));
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = '#c8c8c8';
    ctx.beginPath();
    ctx.moveTo(28, wobbleY);
    ctx.lineTo(w - 10, wobbleY);
    ctx.stroke();
    ctx.setLineDash([]);

    function strokeSeries(key, color, dash) {
      if (state.history.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dash);
      ctx.beginPath();
      state.history.forEach((pt, i) => {
        const x = xOf(pt.t);
        const y = yOf(pt[key]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      const last = state.history[state.history.length - 1];
      ctx.fillStyle = color;
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(key === 'you' ? 'You' : 'Opp', xOf(last.t) + 4, yOf(last[key]) + 3);
    }
    strokeSeries('opp', OPP_ACCENT, [5, 4]);
    strokeSeries('you', YOU_ACCENT, []);
    ctx.fillStyle = '#6a6a6a';
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('RPM', 8, 14);
  }

  function drawAll() {
    drawStudio();
    drawBattle();
    drawGraph();
  }

  function animating() {
    return (
      simulating()
      || state.explodePhase !== 'idle'
      || state.pull.active
      || state.autoPull
      || state.spring
      || (!state.you.alive && (state.you.fall < 1 || state.you.tilt < 1.1))
      || (!state.opp.alive && (state.opp.fall < 1 || state.opp.tilt < 1.1))
      || state.sparks.length > 0
    );
  }

  function canRun() {
    return state.visible && state.onscreen && !document.hidden;
  }

  function stepExplode(frame) {
    if (state.explodePhase === 'idle') return;
    state.explodeT += frame;
    if (state.explodePhase === 'open') {
      const t = clamp(state.explodeT / 0.22, 0, 1);
      state.explode = easeOutCubic(t);
      state.swapSlide = 0;
      if (t >= 1) {
        state.explodePhase = 'swap';
        state.explodeT = 0;
      }
    } else if (state.explodePhase === 'swap') {
      const t = clamp(state.explodeT / 0.2, 0, 1);
      state.explode = 1;
      state.swapSlide = t < 0.5 ? -easeInOut(t * 2) : easeInOut((t - 0.5) * 2);
      if (t >= 0.5 && state.pendingParts) {
        state.shownParts = { ...state.pendingParts };
      }
      if (t >= 1) {
        state.explodePhase = 'close';
        state.explodeT = 0;
        state.swapSlide = 0;
        state.pendingParts = null;
      }
    } else if (state.explodePhase === 'close') {
      const t = clamp(state.explodeT / 0.24, 0, 1);
      const bounce = t < 0.78 ? easeOutCubic(t / 0.78) : 1 + Math.sin((t - 0.78) / 0.22 * Math.PI) * 0.08;
      state.explode = 1 - bounce;
      if (t >= 1) {
        state.explode = 0;
        state.explodePhase = 'idle';
      }
    }
  }

  function startSpring() {
    state.spring = { t: 0, from: state.handleT };
  }

  function stepSpring(frame) {
    if (!state.spring) return;
    state.spring.t += frame;
    const u = clamp(state.spring.t / (reduceMotion ? 0.08 : 0.28), 0, 1);
    const eased = 1 - (1 - u) ** 3;
    setHandle(lerp(state.spring.from, 0, eased));
    if (u >= 1) {
      state.spring = null;
      setHandle(0);
    }
  }

  function tick(now) {
    if (!canRun()) {
      state.looping = false;
      return;
    }
    const frame = Math.min(0.05, Math.max(0, (now - state.last) / 1000));
    state.last = now;
    state.acc += frame;
    while (state.acc >= DT) {
      physics(DT);
      state.acc -= DT;
    }

    stepExplode(frame);
    stepSpring(frame);

    if (state.autoPull) {
      state.autoPull.t += frame;
      const t = clamp(state.autoPull.t / 0.42, 0, 1);
      setHandle(t);
      if (t >= 1) {
        state.autoPull = null;
        launch(0.93);
      }
    }

    const youSpin = Math.min(Math.abs(state.you.omega), 22);
    const oppSpin = Math.min(Math.abs(state.opp.omega), 22);
    const liveSpin = simulating();
    if (!reduceMotion) {
      state.studioAngle += frame * (liveSpin ? 0.35 + youSpin * 0.03 : 0);
      if (state.you.alive) state.youVis += frame * (liveSpin ? youSpin : 0);
      if (state.opp.alive) state.oppVis -= frame * (liveSpin ? oppSpin : 0);
    }

    drawAll();
    if (animating()) {
      requestAnimationFrame(tick);
    } else {
      state.looping = false;
    }
  }

  function wake() {
    if (state.looping || !canRun()) return;
    state.looping = true;
    state.last = performance.now();
    requestAnimationFrame(tick);
  }

  function requestDraw() {
    drawAll();
    if (animating()) wake();
  }

  function pointerNearHandle(event) {
    const rect = handle.getBoundingClientRect();
    return event.clientX >= rect.left - 10 && event.clientX <= rect.right + 10
      && event.clientY >= rect.top - 10 && event.clientY <= rect.bottom + 10;
  }

  function markSlip(now) {
    if (now - state.pull.lastSlipAt < 40) return;
    state.pull.slips += 1;
    state.pull.lastSlipAt = now;
    const kick = 0.5 / BIN_COUNT;
    state.pull.maxT = Math.max(0, state.pull.maxT - kick);
    setHandle(state.pull.maxT);
    ripcord.classList.add('is-slip');
    window.setTimeout(() => ripcord.classList.remove('is-slip'), 90);
  }

  function onPointerDown(event) {
    if (state.battling || state.autoPull || state.spring) return;
    if (event.button !== 0) return;
    if (state.pull.pointerId != null) return;
    if (!pointerNearHandle(event)) return;
    state.pull.pointerId = event.pointerId;
    ripcord.setPointerCapture(event.pointerId);
    state.pull.active = true;
    state.pull.startX = event.clientX;
    state.pull.startT = state.handleT;
    state.pull.maxT = state.handleT;
    state.pull.slips = 0;
    state.pull.bins = [performance.now()];
    state.pull.lastBin = 0;
    state.pull.window = [{ t: performance.now(), x: state.handleT }];
    state.pull.lastSlipAt = 0;
    wake();
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!state.pull.active || event.pointerId !== state.pull.pointerId) return;
    const now = performance.now();
    const travel = handleTravel();
    const next = clamp(state.pull.startT + (event.clientX - state.pull.startX) / travel, 0, 1);
    if (next + 0.012 < state.pull.maxT) markSlip(now);
    if (next > state.pull.maxT) state.pull.maxT = next;
    setHandle(state.pull.maxT);

    const bin = Math.min(BIN_COUNT, Math.floor(state.pull.maxT * BIN_COUNT));
    if (bin > state.pull.lastBin) {
      for (let b = state.pull.lastBin + 1; b <= bin; b += 1) state.pull.bins.push(now);
      if (bin - state.pull.lastBin > 2) markSlip(now);
      state.pull.lastBin = bin;
    }

    state.pull.window.push({ t: now, x: next });
    while (state.pull.window.length && now - state.pull.window[0].t > 25) {
      if (state.pull.window.length === 1) break;
      state.pull.window.shift();
    }
    const first = state.pull.window[0];
    const dt = (now - first.t) / 1000;
    if (dt >= 0.025) {
      const speed = (next - first.x) / dt;
      if (speed < 0.08 && state.pull.maxT > 0.08 && state.pull.maxT < 0.98) markSlip(now);
    }
    event.preventDefault();
  }

  function onPointerUp(event) {
    if (!state.pull.active || (event.pointerId != null && event.pointerId !== state.pull.pointerId)) return;
    state.pull.active = false;
    state.pull.pointerId = null;
    const detail = pullQuality();
    if (state.pull.maxT >= 0.55) launch(detail.quality);
    else startSpring();
    wake();
    event.preventDefault();
  }

  ripcord.addEventListener('pointerdown', onPointerDown);
  ripcord.addEventListener('pointermove', onPointerMove);
  ripcord.addEventListener('pointerup', onPointerUp);
  ripcord.addEventListener('pointercancel', onPointerUp);

  function keyboardLaunch() {
    if (state.battling || state.autoPull || state.spring) return;
    state.autoPull = { t: 0 };
    wake();
  }

  ripcord.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      keyboardLaunch();
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    fitAll();
    setHandle(state.handleT);
    requestDraw();
  });
  resizeObserver.observe(studioCanvas);
  resizeObserver.observe(battleCanvas);
  resizeObserver.observe(graphCanvas);

  const intersection = new IntersectionObserver((entries) => {
    state.onscreen = entries.some((entry) => entry.isIntersecting);
    if (state.onscreen) {
      requestDraw();
      wake();
    }
  }, { threshold: 0.08 });
  intersection.observe(root);

  document.addEventListener('visibilitychange', () => {
    state.visible = !document.hidden;
    if (state.visible) {
      requestDraw();
      wake();
    }
  });

  setPressed();
  setHandle(0);
  resetTops();
  fitAll();
  drawAll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
