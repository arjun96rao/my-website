const RINGS = {
  recoil: {
    id: 'recoil',
    label: 'Recoil',
    radius: 0.134,
    drag: 0.021,
    attack: 1.46,
    restitution: 0.64,
    note: 'Wide notched attacker. High recoil and drag, built to hunt and knock out.',
  },
  balance: {
    id: 'balance',
    label: 'Balance',
    radius: 0.116,
    drag: 0.013,
    attack: 1.0,
    restitution: 0.48,
    note: 'Four shallow lobes. A middle path between bite and endurance.',
  },
  endurance: {
    id: 'endurance',
    label: 'Endurance',
    radius: 0.104,
    drag: 0.0072,
    attack: 0.66,
    restitution: 0.32,
    note: 'Smooth rounded ring. Low drag, weak hits, made to keep spinning.',
  },
};

const DISKS = {
  rim: {
    id: 'rim',
    label: 'Rim heavy',
    mass: 1.4,
    inertia: 0.98,
    note: 'Mass sits on the outer rim. Higher moment of inertia, slower to wind up, longer to die.',
  },
  core: {
    id: 'core',
    label: 'Core light',
    mass: 0.9,
    inertia: 0.58,
    note: 'Lighter and center weighted. Sharper launch torque, faster spin decay.',
  },
};

const TIPS = {
  flat: {
    id: 'flat',
    label: 'Flat grip',
    friction: 0.096,
    hunt: 1.22,
    note: 'Grippy flat tip. Hunts the dish, spends spin on motion.',
  },
  needle: {
    id: 'needle',
    label: 'Needle',
    friction: 0.022,
    hunt: 0.26,
    note: 'Sharp low-friction point. Holds center and outlasts if nothing knocks it out.',
  },
};

const ARENAS = {
  stadium: {
    id: 'stadium',
    radius: 1,
    slope: 3.15,
    surface: 1,
    pockets: 4,
    pocketHalf: 0.34,
    wall: 0.42,
    note: 'Sloped plastic dish with knockout pockets. Torque and grip can end a match before spin runs out.',
  },
  kadai: {
    id: 'kadai',
    radius: 1.03,
    slope: 4.2,
    surface: 0.28,
    pockets: 0,
    pocketHalf: 0,
    wall: 0.3,
    note: 'Deep stainless wok, slick surface, no pockets. The last top still spinning wins.',
  },
};

const OPPONENT_PARTS = { ring: 'endurance', disk: 'rim', tip: 'needle' };
const MAX_OMEGA = 118;
const DT = 1 / 120;

const PART_NOTES = {
  ring: {
    recoil: RINGS.recoil.note,
    balance: RINGS.balance.note,
    endurance: RINGS.endurance.note,
  },
  disk: { rim: DISKS.rim.note, core: DISKS.core.note },
  tip: { flat: TIPS.flat.note, needle: TIPS.needle.note },
};

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function rpmOf(omega) {
  return Math.max(0, omega * 92);
}

function makeTop(parts, x, y, owner) {
  return {
    owner,
    parts: { ...parts },
    ring: RINGS[parts.ring],
    disk: DISKS[parts.disk],
    tip: TIPS[parts.tip],
    x,
    y,
    vx: 0,
    vy: 0,
    omega: 0,
    angle: owner === 'you' ? 0.4 : 2.2,
    travel: owner === 'you' ? 0.7 : 3.4,
    tilt: 0,
    precess: 0,
    alive: true,
    out: null,
  };
}

function applyParts(top, parts) {
  top.parts = { ...parts };
  top.ring = RINGS[parts.ring];
  top.disk = DISKS[parts.disk];
  top.tip = TIPS[parts.tip];
}

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function ringRadiusAt(theta, ring) {
  if (ring.id === 'recoil') {
    const sector = ((theta / (Math.PI * 2)) * 8 + 8) % 1;
    return ring.radius * (sector < 0.38 ? 1 : 0.78);
  }
  if (ring.id === 'balance') {
    return ring.radius * (1 + 0.09 * Math.cos(4 * theta));
  }
  return ring.radius;
}

function drawRingPath(ctx, cx, cy, scale, ring, angle, squash) {
  ctx.beginPath();
  const steps = 72;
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

function drawPolygon(ctx, cx, cy, rx, ry, sides, angle) {
  ctx.beginPath();
  for (let i = 0; i <= sides; i += 1) {
    const theta = angle + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(theta) * rx;
    const y = cy + Math.sin(theta) * ry;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function metalFill(ctx, x0, y0, x1, y1, cool) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (cool) {
    g.addColorStop(0, '#f3f4f5');
    g.addColorStop(0.45, '#b7bcc2');
    g.addColorStop(1, '#7d848c');
  } else {
    g.addColorStop(0, '#f4efe6');
    g.addColorStop(0.4, '#c4b49a');
    g.addColorStop(1, '#8a7a62');
  }
  return g;
}

function drawTopStudio(ctx, cx, cy, parts, angle, explode, scale) {
  const ring = RINGS[parts.ring];
  const disk = DISKS[parts.disk];
  const tip = TIPS[parts.tip];
  const squash = 0.42;
  const gap = explode * 34 * scale;

  ctx.save();
  ctx.fillStyle = 'rgba(17,17,17,0.08)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 58 * scale, 78 * scale, 16 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const axisTop = cy - 78 * scale - gap;
  const axisBot = cy + 62 * scale + gap * 0.4;
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 3.2 * scale;
  ctx.beginPath();
  ctx.moveTo(cx, axisTop);
  ctx.lineTo(cx, axisBot);
  ctx.stroke();
  ctx.fillStyle = '#2b2b2b';
  for (let i = 0; i < 7; i += 1) {
    const gy = lerp(axisTop + 10 * scale, axisBot - 8 * scale, i / 6);
    ctx.fillRect(cx - 5.5 * scale, gy, 11 * scale, 2.1 * scale);
  }

  const ringY = cy - 18 * scale - gap;
  drawRingPath(ctx, cx, ringY, 92 * scale, ring, angle, squash);
  ctx.fillStyle = ring.id === 'endurance' ? '#ddd6cc' : ring.id === 'recoil' ? '#cfd5db' : '#d5d2cc';
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, ringY, 28 * scale, 12 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f7f7f7';
  ctx.fill();
  ctx.stroke();

  const diskY = cy + 6 * scale;
  const diskR = disk.id === 'rim' ? 70 * scale : 54 * scale;
  drawPolygon(ctx, cx, diskY, diskR, diskR * squash, disk.id === 'rim' ? 8 : 6, angle * 0.2);
  ctx.fillStyle = metalFill(ctx, cx - diskR, diskY - 20, cx + diskR, diskY + 20, disk.id === 'core');
  ctx.fill();
  ctx.strokeStyle = '#2a2a2a';
  ctx.stroke();
  if (disk.id === 'rim') {
    ctx.beginPath();
    ctx.ellipse(cx, diskY, 34 * scale, 14 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ece7de';
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, diskY, 16 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#9aa1a8';
    ctx.fill();
  }

  const tipY = cy + 38 * scale + gap * 0.7;
  ctx.fillStyle = tip.id === 'flat' ? '#4a4a4a' : '#6a6a6a';
  ctx.beginPath();
  if (tip.id === 'flat') {
    ctx.ellipse(cx, tipY, 16 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 16 * scale, tipY, 32 * scale, 10 * scale);
    ctx.beginPath();
    ctx.ellipse(cx, tipY + 10 * scale, 16 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(cx - 7 * scale, tipY);
    ctx.lineTo(cx + 7 * scale, tipY);
    ctx.lineTo(cx, tipY + 22 * scale);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawBattleTop(ctx, top, proj, scale) {
  if (!top.alive && top.out === 'ringout') return;
  const p = proj(top.x, top.y);
  const squash = 0.55;
  const spin = top.angle;
  const tiltX = Math.cos(top.precess) * top.tilt * 10;
  const tiltY = Math.sin(top.precess) * top.tilt * 6;
  const cx = p.x + tiltX;
  const cy = p.y + tiltY - 8;
  const fade = top.alive ? 1 : 0.35;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(17,17,17,0.16)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 6, 16 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  drawRingPath(ctx, cx, cy - 5, 22 * scale, top.ring, spin, squash);
  ctx.fillStyle = top.owner === 'you'
    ? (top.ring.id === 'endurance' ? '#d9d1c4' : '#c9d0d6')
    : '#b7b1a8';
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  ctx.stroke();

  const diskR = (top.disk.id === 'rim' ? 16 : 12.5) * scale;
  drawPolygon(ctx, cx, cy + 1, diskR, diskR * squash, top.disk.id === 'rim' ? 8 : 6, spin * 0.15);
  ctx.fillStyle = metalFill(ctx, cx - diskR, cy - 8, cx + diskR, cy + 8, top.owner !== 'you');
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#333';
  ctx.beginPath();
  if (top.tip.id === 'flat') {
    ctx.ellipse(cx, cy + 8, 5.5 * scale, 2.4 * scale, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx - 2.4 * scale, cy + 6);
    ctx.lineTo(cx + 2.4 * scale, cy + 6);
    ctx.lineTo(cx, cy + 13);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

function mount() {
  const root = document.getElementById('systems-root');
  if (!root) return;

  const studioCanvas = document.getElementById('studio-canvas');
  const battleCanvas = document.getElementById('battle-canvas');
  const graphCanvas = document.getElementById('graph-canvas');
  const partNote = document.getElementById('part-note');
  const arenaNote = document.getElementById('arena-note');
  const outcomeEl = document.getElementById('outcome');
  const launchReadout = document.getElementById('launch-readout');
  const ripcord = document.getElementById('ripcord');
  const track = document.getElementById('ripcord-track');
  const handle = document.getElementById('ripcord-handle');
  const gear = document.getElementById('launcher-gear');

  const state = {
    parts: { ring: 'balance', disk: 'core', tip: 'flat' },
    arena: ARENAS.stadium,
    explode: 0,
    explodeDir: 0,
    studioAngle: 0.3,
    you: makeTop({ ring: 'balance', disk: 'core', tip: 'flat' }, -0.28, 0.08, 'you'),
    opp: makeTop(OPPONENT_PARTS, 0.3, -0.06, 'opp'),
    sparks: [],
    history: [],
    time: 0,
    battling: false,
    settled: false,
    acc: 0,
    last: performance.now(),
    pull: {
      active: false,
      samples: [],
      x: 0,
      slips: 0,
      lastSpeed: 0,
    },
    handleT: 0,
    gearAngle: 0,
    autoPull: null,
  };

  function setPressed() {
    root.querySelectorAll('[data-part]').forEach((btn) => {
      const on = state.parts[btn.dataset.part] === btn.dataset.value;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-arena]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.dataset.arena === state.arena.id ? 'true' : 'false');
    });
  }

  function describeBuild() {
    const ring = RINGS[state.parts.ring];
    const disk = DISKS[state.parts.disk];
    const tip = TIPS[state.parts.tip];
    partNote.textContent = `${ring.label} ring, ${disk.label.toLowerCase()} disk, ${tip.label.toLowerCase()} tip. ${ring.note} ${disk.note} ${tip.note}`;
  }

  function resetTops() {
    state.you = makeTop(state.parts, -0.3, 0.1, 'you');
    state.opp = makeTop(OPPONENT_PARTS, 0.32, -0.08, 'opp');
    state.sparks = [];
    state.history = [];
    state.time = 0;
    state.battling = false;
    state.settled = false;
    outcomeEl.textContent = 'Pull the ripcord to launch both tops.';
  }

  function triggerExplode() {
    state.explodeDir = 1;
  }

  function swapPart(layer, value) {
    if (state.parts[layer] === value) return;
    state.parts[layer] = value;
    applyParts(state.you, state.parts);
    setPressed();
    describeBuild();
    triggerExplode();
    if (!state.battling) resetTops();
  }

  function setArena(id) {
    state.arena = ARENAS[id];
    arenaNote.textContent = state.arena.note;
    setPressed();
    resetTops();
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
    const max = Math.max(8, track.clientWidth - handle.offsetWidth - 10);
    return max;
  }

  function setHandle(t) {
    state.handleT = clamp(t, 0, 1);
    handle.style.left = `${0.35 + state.handleT * handleTravel()}px`;
    state.gearAngle = state.handleT * 420;
    gear.style.transform = `rotate(${state.gearAngle}deg)`;
    ripcord.setAttribute('aria-valuenow', String(Math.round(state.handleT * 100)));
    ripcord.setAttribute('aria-valuetext', state.handleT < 0.02 ? 'Cord seated' : `Pulled ${Math.round(state.handleT * 100)} percent`);
  }

  function pullQuality(samples, slips) {
    if (samples.length < 3) return { quality: 0.18, speed: 0, smooth: 0.2, slips };
    const speeds = [];
    let backtracks = 0;
    let pauses = 0;
    for (let i = 1; i < samples.length; i += 1) {
      const dt = Math.max(0.001, (samples[i].t - samples[i - 1].t) / 1000);
      const dx = samples[i].x - samples[i - 1].x;
      const speed = dx / dt;
      speeds.push(speed);
      if (dx < -0.004) backtracks += 1;
      if (speed < 0.12) pauses += 1;
    }
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    const variance = speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length;
    const cv = mean > 0.05 ? Math.sqrt(variance) / mean : 1.4;
    const duration = (samples[samples.length - 1].t - samples[0].t) / 1000;
    const distance = samples[samples.length - 1].x - samples[0].x;
    const avgSpeed = duration > 0 ? distance / duration : 0;
    const speedFactor = clamp(avgSpeed / 1.55, 0.18, 1.08);
    const smooth = clamp(1 - cv * 0.72 - pauses * 0.035 - backtracks * 0.08 - slips * 0.07, 0.12, 1);
    const reach = clamp(distance / 0.86, 0.2, 1);
    const quality = clamp(speedFactor * smooth * reach, 0.12, 1);
    return { quality, speed: avgSpeed, smooth, slips };
  }

  function launch(quality, detail) {
    if (state.battling) return;
    resetTops();
    const q = clamp(quality, 0.12, 1);
    const torque = state.parts.disk === 'core' ? 1.05 : 0.99;
    state.you.omega = MAX_OMEGA * q * torque;
    state.opp.omega = MAX_OMEGA * (0.9 + Math.random() * 0.06);
    state.you.vx = 0.12;
    state.you.vy = 0.55 + q * 0.2;
    state.opp.vx = -0.1;
    state.opp.vy = -0.62;
    state.battling = true;
    state.settled = false;
    state.time = 0;
    state.history = [{ t: 0, you: rpmOf(state.you.omega), opp: rpmOf(state.opp.omega) }];
    outcomeEl.textContent = 'Battle live.';
    if (detail) {
      const slipText = detail.slips ? ` ${detail.slips} tooth slip${detail.slips === 1 ? '' : 's'}.` : ' Clean tooth engagement.';
      launchReadout.textContent = `Launch ${Math.round(rpmOf(state.you.omega))} RPM. Smoothness ${Math.round(detail.smooth * 100)}%.${slipText}`;
    } else {
      launchReadout.textContent = `Clean keyboard pull. Launch ${Math.round(rpmOf(state.you.omega))} RPM.`;
    }
    setHandle(0);
  }

  function finishBattle() {
    if (state.settled) return;
    state.settled = true;
    state.battling = false;
    const youOut = state.you.out;
    const oppOut = state.opp.out;
    let text = '';
    if (youOut === 'ringout' && oppOut === 'ringout') {
      text = 'Both tops left the dish. No clear finish.';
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
    } else {
      text = 'The dish went quiet.';
    }
    if (state.arena.id === 'kadai' && (youOut === 'ringout' || oppOut === 'ringout')) {
      text = 'The wok has no pockets. This finish should not have been a ring-out.';
    }
    outcomeEl.textContent = text;
  }

  function stepTop(top, arena, dt) {
    if (!top.alive) return;
    const r = Math.hypot(top.x, top.y);
    if (r > 0.0008) {
      const pull = arena.slope * r;
      top.vx -= (top.x / r) * pull * dt;
      top.vy -= (top.y / r) * pull * dt;
    }

    const grip = top.tip.friction * arena.surface;
    const spinGrip = top.tip.friction * (0.5 + 0.5 * arena.surface);
    const dir = top.owner === 'you' ? 1 : -1;
    top.travel += (1.4 + top.tip.hunt * 1.6) * dt * dir;
    if (r > 0.012) {
      const nx = top.x / r;
      const ny = top.y / r;
      const stamina = clamp(top.omega / MAX_OMEGA, 0, 1);
      const dish = arena.id === 'kadai' ? 0.7 : 1;
      const cruise = (top.tip.id === 'flat' ? 0.4 : 0.17) * dish;
      const sweep = top.tip.id === 'flat' ? 0.28 * Math.sin(top.travel * 0.95) : 0.05 * Math.sin(top.travel);
      const targetR = arena.radius * clamp((cruise + sweep) * (0.62 + 0.38 * stamina), 0.08, 0.7);
      const radial = (targetR - r) * (2.8 + grip * 10);
      top.vx += nx * radial * dt;
      top.vy += ny * radial * dt;
      const orbit = (top.tip.id === 'flat' ? 1.7 : 0.42) * (0.35 + stamina) * (0.45 + arena.surface * 0.7);
      top.vx += -ny * orbit * dt * dir;
      top.vy += nx * orbit * dt * dir;
    }

    const slide = Math.exp(-(0.55 + grip * 3.4) * dt);
    top.vx *= slide;
    top.vy *= slide;

    const decay = (spinGrip * 18.5 + top.ring.drag * 26 + Math.hypot(top.vx, top.vy) * 0.85) / top.disk.inertia;
    top.omega = Math.max(0, top.omega - decay * dt * (0.78 + top.omega * 0.016));
    top.angle += top.omega * dt * (top.owner === 'you' ? 1 : -1);

    top.x += top.vx * dt;
    top.y += top.vy * dt;

    if (top.omega < 30) {
      top.tilt = Math.min(0.9, (30 - top.omega) / 30);
      top.precess += (2.4 + top.tilt * 5) * dt;
    } else {
      top.tilt *= 0.92;
    }

    if (top.omega < 6.2) {
      top.alive = false;
      top.out = 'spinout';
      top.vx = 0;
      top.vy = 0;
    }
  }

  function contain(top, arena) {
    if (!top.alive) return;
    const r = Math.hypot(top.x, top.y);
    const limit = arena.radius - top.ring.radius * 0.28;
    const ang = Math.atan2(top.y, top.x);
    if (arena.pockets && state.time > 1.2 && r > arena.radius * 0.91) {
      for (let i = 0; i < arena.pockets; i += 1) {
        const pocket = -Math.PI / 2 + (i * Math.PI * 2) / arena.pockets;
        let d = Math.abs(ang - pocket);
        d = Math.min(d, Math.PI * 2 - d);
        if (d < arena.pocketHalf) {
          top.alive = false;
          top.out = 'ringout';
          top.x += Math.cos(ang) * 0.08;
          top.y += Math.sin(ang) * 0.08;
          return;
        }
      }
    }
    if (r <= limit) return;
    const nx = top.x / r;
    const ny = top.y / r;
    top.x = nx * limit;
    top.y = ny * limit;
    const vn = top.vx * nx + top.vy * ny;
    if (vn > 0) {
      top.vx -= (1 + arena.wall) * vn * nx;
      top.vy -= (1 + arena.wall) * vn * ny;
      top.omega *= 0.988;
    }
  }

  function huntOther(top, other, arena, dt) {
    if (!top.alive || !other.alive || top.tip.id !== 'flat') return;
    const dx = other.x - top.x;
    const dy = other.y - top.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const seek = top.tip.hunt * top.tip.friction * arena.surface * (8.5 + top.ring.attack * 3.2);
    top.vx += (dx / dist) * seek * dt;
    top.vy += (dy / dist) * seek * dt;
  }

  function collide(a, b) {
    if (!a.alive || !b.alive) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const min = a.ring.radius + b.ring.radius;
    if (dist >= min) return;
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = min - dist;
    const inv = 1 / a.disk.mass + 1 / b.disk.mass;
    a.x -= nx * overlap * (1 / a.disk.mass) / inv;
    a.y -= ny * overlap * (1 / a.disk.mass) / inv;
    b.x += nx * overlap * (1 / b.disk.mass) / inv;
    b.y += ny * overlap * (1 / b.disk.mass) / inv;
    const velN = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (velN > 0) return;
    const e = 0.26 + 0.2 * ((a.ring.restitution + b.ring.restitution) / 2);
    const j = (-(1 + e) * velN) / inv;
    a.vx -= (j / a.disk.mass) * nx;
    a.vy -= (j / a.disk.mass) * ny;
    b.vx += (j / b.disk.mass) * nx;
    b.vy += (j / b.disk.mass) * ny;
    const aKick = 0.22 + 0.5 * a.ring.attack;
    const bKick = 0.22 + 0.5 * b.ring.attack;
    a.vx -= nx * bKick;
    a.vy -= ny * bKick;
    b.vx += nx * aKick;
    b.vy += ny * aKick;
    a.omega = Math.max(0, a.omega - (Math.abs(j) * 1.7) / a.disk.inertia);
    b.omega = Math.max(0, b.omega - (Math.abs(j) * 1.7) / b.disk.inertia);
    if (Math.abs(j) > 0.18) {
      const px = (a.x + b.x) / 2;
      const py = (a.y + b.y) / 2;
      for (let i = 0; i < 7; i += 1) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.4 + Math.random() * 0.9;
        state.sparks.push({
          x: px,
          y: py,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 1,
        });
      }
    }
  }

  function physics(dt) {
    if (!state.battling) return;
    stepTop(state.you, state.arena, dt);
    stepTop(state.opp, state.arena, dt);
    huntOther(state.you, state.opp, state.arena, dt);
    huntOther(state.opp, state.you, state.arena, dt);
    collide(state.you, state.opp);
    contain(state.you, state.arena);
    contain(state.opp, state.arena);
    state.time += dt;
    if (state.history.length === 0 || state.time - state.history[state.history.length - 1].t > 0.05) {
      state.history.push({
        t: state.time,
        you: rpmOf(state.you.omega),
        opp: rpmOf(state.opp.omega),
      });
    }
    state.sparks = state.sparks.filter((spark) => {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.life -= dt * 3.4;
      return spark.life > 0;
    });
    if (state.time > 16 && state.you.alive && state.opp.alive) {
      if (state.you.omega >= state.opp.omega) {
        state.opp.alive = false;
        state.opp.out = 'spinout';
      } else {
        state.you.alive = false;
        state.you.out = 'spinout';
      }
    }
    if (!state.you.alive || !state.opp.alive) finishBattle();
  }

  function drawStudio() {
    const { ctx, w, h } = fitCanvas(studioCanvas);
    ctx.clearRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#ffffff');
    sky.addColorStop(1, '#f3f3f3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const lamp = ctx.createRadialGradient(w * 0.32, h * 0.18, 10, w * 0.4, h * 0.3, w * 0.55);
    lamp.addColorStop(0, 'rgba(255,255,255,0.9)');
    lamp.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, w, h);
    const scale = Math.min(w / 640, h / 280);
    drawTopStudio(ctx, w * 0.5, h * 0.5, state.parts, state.studioAngle, state.explode, scale * 1.05);
  }

  function battleProjector(w, h) {
    const cx = w * 0.5;
    const cy = h * 0.54;
    const rx = Math.min(w * 0.4, h * 0.62);
    const ry = rx * (state.arena.id === 'kadai' ? 0.62 : 0.5);
    return {
      cx,
      cy,
      rx,
      ry,
      proj(x, y) {
        const r = Math.hypot(x, y);
        const depth = state.arena.id === 'kadai' ? 28 : 16;
        const z = depth * (1 - Math.min(1, (r / state.arena.radius) ** 2));
        return {
          x: cx + x * rx,
          y: cy + y * ry - z,
        };
      },
    };
  }

  function drawArena(ctx, w, h, view) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (state.arena.id === 'stadium') {
      ctx.fillStyle = '#eceff2';
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy + 10, view.rx + 18, view.ry + 16, 0, 0, Math.PI * 2);
      ctx.fill();
      const dish = ctx.createRadialGradient(view.cx - 20, view.cy - 16, 10, view.cx, view.cy, view.rx);
      dish.addColorStop(0, '#f7f8f9');
      dish.addColorStop(0.7, '#d9dee3');
      dish.addColorStop(1, '#c3cad1');
      ctx.fillStyle = dish;
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy, view.rx, view.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8d959c';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 4; i += 1) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 2;
        const px = view.cx + Math.cos(ang) * (view.rx + 2);
        const py = view.cy + Math.sin(ang) * (view.ry + 2);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(px, py, 16, 11, ang, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9aa3aa';
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy + 14, view.rx + 22, view.ry + 18, 0, 0, Math.PI * 2);
      ctx.fill();
      const wok = ctx.createRadialGradient(view.cx - 24, view.cy - 20, 8, view.cx, view.cy + 8, view.rx);
      wok.addColorStop(0, '#f4f5f6');
      wok.addColorStop(0.45, '#c5c9ce');
      wok.addColorStop(1, '#8f959c');
      ctx.fillStyle = wok;
      ctx.beginPath();
      ctx.ellipse(view.cx, view.cy, view.rx, view.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6f767d';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 7; i += 1) {
        ctx.beginPath();
        ctx.ellipse(view.cx, view.cy, view.rx * (0.28 + i * 0.1), view.ry * (0.28 + i * 0.1), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawBattle() {
    const { ctx, w, h } = fitCanvas(battleCanvas);
    const view = battleProjector(w, h);
    drawArena(ctx, w, h, view);
    const scale = Math.min(w / 720, h / 420) * 1.15;
    const tops = [state.you, state.opp].sort((a, b) => a.y - b.y);
    tops.forEach((top) => drawBattleTop(ctx, top, view.proj, scale));
    state.sparks.forEach((spark) => {
      const p = view.proj(spark.x, spark.y);
      ctx.globalAlpha = spark.life;
      ctx.fillStyle = '#f4efe4';
      ctx.fillRect(p.x, p.y, 2, 2);
      ctx.fillStyle = '#111';
      ctx.fillRect(p.x + 1, p.y - 1, 1.2, 1.2);
      ctx.globalAlpha = 1;
    });
  }

  function drawGraph() {
    const { ctx, w, h } = fitCanvas(graphCanvas);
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
    const xOf = (t) => 28 + (t / maxT) * (w - 42);
    const yOf = (rpm) => (h - 18) - (rpm / maxRpm) * (h - 34);
    function strokeSeries(key, color) {
      if (state.history.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      state.history.forEach((pt, i) => {
        const x = xOf(pt.t);
        const y = yOf(pt[key]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    strokeSeries('opp', '#6a6a6a');
    strokeSeries('you', '#111111');
    ctx.fillStyle = '#6a6a6a';
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('RPM', 8, 14);
  }

  function tick(now) {
    const frame = Math.min(0.05, (now - state.last) / 1000);
    state.last = now;
    state.acc += frame;
    while (state.acc >= DT) {
      physics(DT);
      state.acc -= DT;
    }

    if (state.explodeDir !== 0) {
      state.explode += state.explodeDir * frame * 3.4;
      if (state.explode >= 1) {
        state.explode = 1;
        state.explodeDir = -1;
      } else if (state.explode <= 0 && state.explodeDir < 0) {
        state.explode = 0;
        state.explodeDir = 0;
      }
    }

    if (!state.battling) {
      state.studioAngle += frame * 0.7;
      state.you.angle += frame * 0.8;
      state.opp.angle -= frame * 0.6;
    } else {
      state.studioAngle += frame * (0.4 + state.you.omega * 0.02);
    }

    if (state.autoPull) {
      state.autoPull.t += frame;
      const t = clamp(state.autoPull.t / 0.42, 0, 1);
      setHandle(t);
      if (t >= 1) {
        state.autoPull = null;
        launch(0.93, null);
      }
    }

    drawStudio();
    drawBattle();
    drawGraph();
    requestAnimationFrame(tick);
  }

  function pointerPos(event) {
    const rect = track.getBoundingClientRect();
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  }

  function onPointerDown(event) {
    if (state.battling || state.autoPull) return;
    ripcord.setPointerCapture(event.pointerId);
    state.pull.active = true;
    state.pull.samples = [{ t: performance.now(), x: pointerPos(event) }];
    state.pull.slips = 0;
    state.pull.lastSpeed = 0;
    setHandle(pointerPos(event));
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!state.pull.active) return;
    const x = pointerPos(event);
    const now = performance.now();
    const prev = state.pull.samples[state.pull.samples.length - 1];
    const dt = Math.max(0.001, (now - prev.t) / 1000);
    const speed = (x - prev.x) / dt;
    if (state.pull.lastSpeed > 0.4 && speed < state.pull.lastSpeed * 0.38) {
      state.pull.slips += 1;
      ripcord.classList.add('is-slip');
      window.setTimeout(() => ripcord.classList.remove('is-slip'), 90);
    }
    state.pull.lastSpeed = speed;
    state.pull.samples.push({ t: now, x });
    setHandle(x);
    event.preventDefault();
  }

  function onPointerUp(event) {
    if (!state.pull.active) return;
    state.pull.active = false;
    const detail = pullQuality(state.pull.samples, state.pull.slips);
    if (state.handleT > 0.55) launch(detail.quality, detail);
    else {
      setHandle(0);
      launchReadout.textContent = 'Pull farther across the teeth to launch.';
    }
    event.preventDefault();
  }

  ripcord.addEventListener('pointerdown', onPointerDown);
  ripcord.addEventListener('pointermove', onPointerMove);
  ripcord.addEventListener('pointerup', onPointerUp);
  ripcord.addEventListener('pointercancel', onPointerUp);

  function keyboardLaunch() {
    if (state.battling || state.autoPull) return;
    state.autoPull = { t: 0 };
  }

  ripcord.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      keyboardLaunch();
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (document.activeElement === ripcord) return;
    event.preventDefault();
    keyboardLaunch();
  });

  window.addEventListener('resize', () => {
    setHandle(state.handleT);
  });

  setPressed();
  describeBuild();
  setHandle(0);
  resetTops();
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}
