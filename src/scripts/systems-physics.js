export const RINGS = {
  recoil: {
    id: 'recoil',
    label: 'Recoil',
    radius: 0.136,
    drag: 0.026,
    attack: 1.78,
    restitution: 0.7,
  },
  balance: {
    id: 'balance',
    label: 'Balance',
    radius: 0.116,
    drag: 0.015,
    attack: 1.0,
    restitution: 0.46,
  },
  endurance: {
    id: 'endurance',
    label: 'Endurance',
    radius: 0.102,
    drag: 0.0074,
    attack: 0.56,
    restitution: 0.26,
  },
};

export const DISKS = {
  rim: {
    id: 'rim',
    label: 'Rim heavy',
    mass: 1.46,
    inertia: 1.08,
  },
  core: {
    id: 'core',
    label: 'Core light',
    mass: 0.86,
    inertia: 0.5,
  },
};

export const TIPS = {
  flat: {
    id: 'flat',
    label: 'Flat grip',
    friction: 0.118,
    walk: 1.42,
  },
  needle: {
    id: 'needle',
    label: 'Needle',
    friction: 0.016,
    walk: 0.18,
  },
};

export const ARENAS = {
  stadium: {
    id: 'stadium',
    radius: 1,
    slope: 3.25,
    surface: 1,
    pockets: 3,
    pocketHalf: 0.44,
    wall: 0.34,
  },
  kadai: {
    id: 'kadai',
    radius: 1.04,
    slope: 6.15,
    surface: 0.2,
    pockets: 0,
    pocketHalf: 0,
    wall: 0.16,
  },
};

export const OPPONENT_PARTS = { ring: 'balance', disk: 'core', tip: 'flat' };
export const MAX_OMEGA = 118;
export const DT = 1 / 120;
export const WOBBLE_OMEGA = 28;
export const TOPPLE_OMEGA = 6.4;
export const CORE_INERTIA = DISKS.core.inertia;

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function rpmOf(omega) {
  return Math.max(0, omega * 92);
}

export function launchOmega(disk, quality) {
  const q = clamp(quality, 0.12, 1);
  return MAX_OMEGA * q * Math.sqrt(CORE_INERTIA / disk.inertia);
}

export function makeTop(parts, x, y, owner) {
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
    tilt: 0,
    precess: 0,
    alive: true,
    out: null,
    fall: 0,
  };
}

export function applyParts(top, parts) {
  top.parts = { ...parts };
  top.ring = RINGS[parts.ring];
  top.disk = DISKS[parts.disk];
  top.tip = TIPS[parts.tip];
}

export function stepTop(top, arena, dt) {
  if (!top.alive) {
    if (top.out === 'ringout') top.fall = Math.min(1, top.fall + dt * 2.4);
    if (top.out === 'spinout') top.tilt = Math.min(1.15, top.tilt + dt * 1.8);
    return;
  }

  const r = Math.hypot(top.x, top.y);
  const nx = r > 1e-6 ? top.x / r : 0;
  const ny = r > 1e-6 ? top.y / r : 0;

  if (r > 1e-6) {
    const pull = arena.slope * r;
    top.vx -= nx * pull * dt;
    top.vy -= ny * pull * dt;
  }

  const mu = top.tip.friction * arena.surface;
  const spin = clamp(top.omega / MAX_OMEGA, 0, 1);
  const dir = top.owner === 'you' ? 1 : -1;

  const damp = Math.exp(-(1.05 + mu * 6.2) * dt);
  top.vx *= damp;
  top.vy *= damp;

  const walk = top.tip.walk * (0.02 + mu) * (0.42 + 0.58 * spin) * (0.28 + arena.surface * 0.72);
  top.vx += -ny * walk * dir * 16 * dt;
  top.vy += nx * walk * dir * 16 * dt;

  const outward = top.tip.walk * mu * spin * arena.surface * 0.38;
  top.vx += nx * outward * dt;
  top.vy += ny * outward * dt;

  const speed = Math.hypot(top.vx, top.vy);
  const motionCost = speed * (top.tip.id === 'flat' ? 1.55 : 0.55);
  const stamina = Math.sqrt(CORE_INERTIA / top.disk.inertia);
  const tipLoss = top.tip.id === 'needle' ? 4.7 : 5.35;
  const decay = (tipLoss + 1.2 + arena.surface * 1.35 + top.ring.drag * 70 + motionCost) * stamina;
  top.omega = Math.max(0, top.omega - decay * dt);

  top.angle += top.omega * dt * dir;
  top.x += top.vx * dt;
  top.y += top.vy * dt;

  if (top.omega < WOBBLE_OMEGA) {
    top.tilt = Math.min(0.95, (WOBBLE_OMEGA - top.omega) / WOBBLE_OMEGA);
    top.precess += (2.1 + top.tilt * 5.4) * dt;
  } else {
    top.tilt *= Math.exp(-7 * dt);
  }

  if (top.omega < TOPPLE_OMEGA) {
    top.alive = false;
    top.out = 'spinout';
    top.vx = 0;
    top.vy = 0;
  }
}

export function contain(top, arena, time) {
  if (!top.alive) return;
  const r = Math.hypot(top.x, top.y);
  const limit = arena.radius - top.ring.radius * 0.26;
  const ang = Math.atan2(top.y, top.x);

  const vr = r > 1e-6 ? top.vx * (top.x / r) + top.vy * (top.y / r) : 0;
  if (arena.pockets && time > 1.2 && r > arena.radius * 0.92 && vr > 0.08) {
    for (let i = 0; i < arena.pockets; i += 1) {
      const pocket = -Math.PI / 2 + (i * Math.PI * 2) / arena.pockets;
      let d = Math.abs(ang - pocket);
      d = Math.min(d, Math.PI * 2 - d);
      if (d < arena.pocketHalf) {
        top.alive = false;
        top.out = 'ringout';
        top.fall = 0;
        top.x += Math.cos(ang) * 0.06;
        top.y += Math.sin(ang) * 0.06;
        return;
      }
    }
  }

  if (r <= limit) return;
  const nx = r > 1e-6 ? top.x / r : 1;
  const ny = r > 1e-6 ? top.y / r : 0;
  top.x = nx * limit;
  top.y = ny * limit;
  const vn = top.vx * nx + top.vy * ny;
  if (vn > 0) {
    top.vx -= (1 + arena.wall) * vn * nx;
    top.vy -= (1 + arena.wall) * vn * ny;
    top.omega *= 0.986;
  }
}

export function collide(a, b, sparks) {
  if (!a.alive || !b.alive) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let dist = Math.hypot(dx, dy);
  const min = a.ring.radius + b.ring.radius;
  if (dist >= min) return 0;

  let nx;
  let ny;
  if (dist < 1e-5) {
    nx = 1;
    ny = 0;
    dist = 1e-5;
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }

  const overlap = min - dist;
  const inv = 1 / a.disk.mass + 1 / b.disk.mass;
  a.x -= nx * overlap * (1 / a.disk.mass) / inv;
  a.y -= ny * overlap * (1 / a.disk.mass) / inv;
  b.x += nx * overlap * (1 / b.disk.mass) / inv;
  b.y += ny * overlap * (1 / b.disk.mass) / inv;

  const velN = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (velN > 0) return 0;

  const e = 0.24 + 0.22 * ((a.ring.restitution + b.ring.restitution) / 2);
  const j = (-(1 + e) * velN) / inv;
  a.vx -= (j / a.disk.mass) * nx;
  a.vy -= (j / a.disk.mass) * ny;
  b.vx += (j / b.disk.mass) * nx;
  b.vy += (j / b.disk.mass) * ny;

  const aKick = (0.38 + 1.28 * a.ring.attack) * (0.5 + 0.5 * clamp(a.omega / MAX_OMEGA, 0, 1));
  const bKick = (0.38 + 1.28 * b.ring.attack) * (0.5 + 0.5 * clamp(b.omega / MAX_OMEGA, 0, 1));
  a.vx -= (nx * bKick) / a.disk.mass;
  a.vy -= (ny * bKick) / a.disk.mass;
  b.vx += (nx * aKick) / b.disk.mass;
  b.vy += (ny * aKick) / b.disk.mass;

  a.omega = Math.max(0, a.omega - (Math.abs(j) * 1.55) / a.disk.inertia);
  b.omega = Math.max(0, b.omega - (Math.abs(j) * 1.55) / b.disk.inertia);

  if (sparks && Math.abs(j) > 0.16) {
    const px = (a.x + b.x) / 2;
    const py = (a.y + b.y) / 2;
    const tx = -ny;
    const ty = nx;
    for (let i = 0; i < 6; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const spd = 0.55 + (i % 3) * 0.28;
      sparks.push({
        x: px,
        y: py,
        vx: nx * spd * 0.35 + tx * side * spd,
        vy: ny * spd * 0.35 + ty * side * spd,
        life: 1,
        nx,
        ny,
      });
    }
  }
  return Math.abs(j);
}

export function outcomeOf(you, opp) {
  const youOut = you.out;
  const oppOut = opp.out;
  if (youOut === 'ringout' && oppOut === 'ringout') return 'draw';
  if (oppOut === 'ringout' && youOut !== 'ringout') return 'you-ringout';
  if (youOut === 'ringout' && oppOut !== 'ringout') return 'opp-ringout';
  if (youOut === 'spinout' && oppOut !== 'spinout') return 'opp-outspin';
  if (oppOut === 'spinout' && youOut !== 'spinout') return 'you-outspin';
  if (!you.alive && !opp.alive) {
    return you.omega >= opp.omega ? 'you-outspin' : 'opp-outspin';
  }
  return 'open';
}

export function launchTops(you, opp, quality) {
  const q = clamp(quality, 0.12, 1);
  you.omega = launchOmega(you.disk, q);
  opp.omega = launchOmega(opp.disk, 0.88);
  you.vx = 0.08;
  you.vy = 0.26 + q * 0.12;
  opp.vx = -0.07;
  opp.vy = -0.3;
}

export function simulateBattle({
  parts,
  arenaId,
  quality = 0.94,
  seed = 1,
  maxTime = 18,
} = {}) {
  const arena = ARENAS[arenaId];
  const jitter = ((seed * 17) % 100) / 1000;
  const you = makeTop(parts, -0.22 + jitter, 0.08 - jitter * 0.4, 'you');
  const opp = makeTop(OPPONENT_PARTS, 0.24 - jitter, -0.06 + jitter * 0.3, 'opp');
  launchTops(you, opp, quality);

  let time = 0;
  while (time < maxTime && you.alive && opp.alive) {
    stepTop(you, arena, DT);
    stepTop(opp, arena, DT);
    collide(you, opp, null);
    contain(you, arena, time);
    contain(opp, arena, time);
    time += DT;
  }

  return {
    time,
    youOmega: you.omega,
    oppOmega: opp.omega,
    youOut: you.out,
    oppOut: opp.out,
    outcome: outcomeOf(you, opp),
    youWon: outcomeOf(you, opp).startsWith('you'),
  };
}

export function pullQualityFromBins(binTimes, slips, distance, duration) {
  if (binTimes.length < 4) return { quality: 0.18, slips, smooth: 0.2 };
  const spans = [];
  for (let i = 1; i < binTimes.length; i += 1) {
    spans.push(Math.max(0.008, (binTimes[i] - binTimes[i - 1]) / 1000));
  }
  const mean = spans.reduce((a, b) => a + b, 0) / spans.length;
  const variance = spans.reduce((a, b) => a + (b - mean) ** 2, 0) / spans.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 1.4;
  const avgSpeed = duration > 0 ? distance / duration : 0;
  const speedFactor = clamp(avgSpeed / 1.55, 0.18, 1.08);
  const smooth = clamp(1 - cv * 0.7 - slips * 0.09, 0.12, 1);
  const reach = clamp(distance / 0.86, 0.2, 1);
  const quality = clamp(speedFactor * smooth * reach, 0.12, 1);
  return { quality, speed: avgSpeed, smooth, slips };
}
