import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  CircleGeometry,
} from 'three';
import {
  BALL_RADIUS,
  BOARD_BOTTOM,
  BOARD_HALF_T,
  BOARD_HALF_W,
  BOARD_TOP,
  BOARD_Z,
  COURT_HALF_W,
  COURT_LEN,
  GRAVITY,
  HOOP_X,
  HOOP_Y,
  HOOP_Z,
  OPEN_FAR,
  OPEN_NEAR,
  RELEASE_HEIGHT,
  RIM_RADIUS,
  RIM_TUBE,
  SPOTS,
} from './constants';
import { createCourt, rippleNet } from './court';
import {
  createPlayer,
  createPlayerResources,
  disposePlayerResources,
  playAnim,
  setPlayerPose,
  type PlayerKit,
} from './player';
import { makeBallShadowTexture, makeBallTexture } from './textures';

type Mode = 'hold' | 'gather' | 'pass' | 'shot' | 'loose';

type BallState = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
};

type PointerSample = { x: number; y: number; t: number };

type PendingShot = {
  vx: number;
  vy: number;
  vz: number;
  dirX: number;
  dirZ: number;
};

const POINTER = new Vector2();
const SPIN_AXIS = new Vector3();
const SCREEN = new Vector3();
const PHYSICS_STEP = 1 / 240;
const TAP_SLOP = 20;
const GATHER_TIME = 0.15;
const CATCH_SETTLE = 0.2;

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function damp(current: number, target: number, lambda: number, dt: number) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function dist2(ax: number, az: number, bx: number, bz: number) {
  return Math.hypot(ax - bx, az - bz);
}

function opennessFromGap(gap: number) {
  return clamp((gap - OPEN_NEAR) / (OPEN_FAR - OPEN_NEAR), 0, 1);
}

export function mountBasketball(canvas: HTMLCanvasElement, whisper: HTMLElement | null) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0xffffff, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  scene.background = new Color(0xffffff);

  const camera = new PerspectiveCamera(42, 1, 0.1, 80);
  const hemi = new HemisphereLight(0xf2f6ff, 0xe8dcc8, 0.9);
  const sun = new DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(6.5, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0008;
  scene.add(hemi, sun);

  const court = createCourt(anisotropy);
  scene.add(court.group);

  const ballMap = makeBallTexture(anisotropy);
  const ballShadowMap = makeBallShadowTexture();
  const ballGeo = new SphereGeometry(BALL_RADIUS, 24, 18);
  const ballMat = new MeshStandardMaterial({ map: ballMap, roughness: 0.48, metalness: 0.04 });
  const ballMesh = new Mesh(ballGeo, ballMat);
  ballMesh.castShadow = false;
  scene.add(ballMesh);

  const ballShadowGeo = new CircleGeometry(0.2, 20);
  const ballShadowMat = new MeshBasicMaterial({
    map: ballShadowMap,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const ballShadow = new Mesh(ballShadowGeo, ballShadowMat);
  ballShadow.rotation.x = -Math.PI / 2;
  scene.add(ballShadow);

  const playerRes = createPlayerResources();
  const offense: PlayerKit[] = SPOTS.map((spot) => createPlayer('offense', spot.x, spot.z, playerRes));
  const defense: PlayerKit[] = SPOTS.map((spot) => {
    const hx = spot.x * 0.82;
    const hz = Math.max(1.7, spot.z - 1.15);
    return createPlayer('defense', hx, hz, playerRes);
  });
  const ringMats = [...offense, ...defense].map((p) => p.ring.material as MeshBasicMaterial);
  for (const p of [...offense, ...defense]) scene.add(p.group);

  const raycaster = new Raycaster();
  const startSpot = SPOTS[0];
  const ball: BallState = { x: startSpot.x + 0.18, y: 0.95, z: startSpot.z - 0.2, vx: 0, vy: 0, vz: 0 };

  let handler = 0;
  let mode: Mode = 'hold';
  let passTarget = -1;
  let queuedPass = -1;
  let passT = 0;
  let passDur = 0.38;
  let passFrom = new Vector3();
  let passTo = new Vector3();
  let passBounce = false;
  let catchSettle = 0;
  let makes = 0;
  let hintUsed = false;
  let hintTimer = 0;
  let netRipple = 0;
  let scoredThisShot = false;
  let shotAge = 0;
  let gatherT = 0;
  let pendingShot: PendingShot | null = null;
  let looseTimer = 0;
  let floorBounced = false;
  let rimStall = 0;
  let wasAboveRim = false;
  let prevY = ball.y;
  let shotDirX = 0;
  let shotDirZ = -1;
  let disposed = false;
  let raf = 0;
  let last = performance.now();
  let time = 0;
  let camX = 0;
  let camY = 6.4;
  let camZ = 16.8;
  let lookX = 0;
  let lookY = 1.35;
  let lookZ = 5.1;

  const pointer = {
    down: false,
    id: -1,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    startT: 0,
    dragged: false,
    samples: [] as PointerSample[],
  };

  const defenderState = defense.map(() => ({
    delay: 0,
    targetX: 0,
    targetZ: 0,
  }));

  function setWhisper(text: string, fade = false) {
    if (!whisper) return;
    whisper.textContent = text;
    whisper.classList.toggle('is-faded', fade);
  }

  function markUsed() {
    if (hintUsed) return;
    hintUsed = true;
    hintTimer = 1.6;
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.85 ? 62 : 42;
    camera.updateProjectionMatrix();
  }

  function nearestDefender(x: number, z: number) {
    let best = 99;
    for (const d of defense) best = Math.min(best, dist2(x, z, d.x, d.z));
    return best;
  }

  function updateOpenness() {
    for (let i = 0; i < offense.length; i += 1) {
      const p = offense[i];
      p.openness = opennessFromGap(nearestDefender(p.x, p.z));
    }
  }

  function faceHoop(p: PlayerKit) {
    p.yaw = Math.atan2(HOOP_X - p.x, HOOP_Z - p.z);
  }

  function holdBallOnHandler(dt: number) {
    const p = offense[handler];
    faceHoop(p);
    const bounce = Math.abs(Math.sin(time * 9.2));
    const side = 0.22;
    ball.x = damp(ball.x, p.x + Math.sin(p.yaw) * 0.28 + Math.cos(p.yaw) * side, 18, dt);
    ball.z = damp(ball.z, p.z + Math.cos(p.yaw) * 0.28 - Math.sin(p.yaw) * side, 18, dt);
    ball.y = BALL_RADIUS + bounce * 0.82;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    shotDirX = Math.sin(p.yaw);
    shotDirZ = Math.cos(p.yaw);
    if (catchSettle > 0) {
      catchSettle = Math.max(0, catchSettle - dt);
      ball.y = 1.22;
      return;
    }
    if (p.anim !== 'catch' && p.anim !== 'shoot' && p.anim !== 'pass') p.anim = 'dribble';
  }

  function startPass(index: number) {
    if (index === handler || index < 0) return;
    if (mode === 'pass') {
      queuedPass = index;
      return;
    }
    if (mode !== 'hold') return;
    catchSettle = 0;
    const from = offense[handler];
    const to = offense[index];
    playAnim(from, 'pass');
    passTarget = index;
    queuedPass = -1;
    passT = 0;
    const dist = dist2(from.x, from.z, to.x, to.z);
    passDur = clamp(0.26 + dist * 0.024, 0.3, 0.48);
    passBounce = dist > 6.4;
    passFrom.set(ball.x, Math.max(ball.y, 1.22), ball.z);
    passTo.set(to.x, 1.28, to.z);
    mode = 'pass';
    markUsed();
  }

  function finishPass() {
    handler = passTarget;
    const receiver = offense[handler];
    playAnim(receiver, 'catch');
    receiver.x = lerp(receiver.x, receiver.homeX, 0.15);
    receiver.z = lerp(receiver.z, receiver.homeZ, 0.15);
    mode = 'hold';
    passTarget = -1;
    ball.x = receiver.x;
    ball.y = 1.22;
    ball.z = receiver.z;
    const next = queuedPass;
    queuedPass = -1;
    if (next >= 0 && next !== handler) startPass(next);
    else catchSettle = CATCH_SETTLE;
  }

  function flickSpeed() {
    const samples = pointer.samples;
    if (samples.length < 2) return 0;
    const latest = samples[samples.length - 1];
    let earliest = samples[0];
    for (let i = samples.length - 1; i >= 0; i -= 1) {
      if (latest.t - samples[i].t <= 80) earliest = samples[i];
      else break;
    }
    const dt = Math.max(0.016, (latest.t - earliest.t) / 1000);
    return -(latest.y - earliest.y) / dt;
  }

  function computeShotVelocity(swipeX: number, swipeY: number) {
    const shooter = offense[handler];
    const dist = dist2(shooter.x, shooter.z, HOOP_X, HOOP_Z);
    const gap = nearestDefender(shooter.x, shooter.z);
    const contest = 1 - opennessFromGap(gap);
    const canvasH = Math.max(canvas.clientHeight, 1);
    const distPower = -swipeY / (canvasH * 0.32);
    const flickPower = flickSpeed() / 950;
    const power = clamp(distPower * 0.58 + flickPower * 0.42, 0.55, 1.38);
    const aim = clamp(swipeX / 180, -0.42, 0.42);
    const idealT = 0.78 + dist * 0.035;
    const sx = shooter.x;
    const sy = RELEASE_HEIGHT;
    const sz = shooter.z;
    let vx = (HOOP_X - sx) / idealT;
    let vz = (HOOP_Z - sz) / idealT;
    let vy = (HOOP_Y - sy + 0.5 * GRAVITY * idealT * idealT) / idealT;

    const speed = Math.hypot(vx, vz) || 1;
    const dirX = vx / speed;
    const dirZ = vz / speed;
    const rightX = -dirZ;
    const rightZ = dirX;
    const powerErr = (power - 1) * (0.55 + contest * 0.7);
    const aimErr = aim * (1.15 + contest * 0.9) + (Math.random() - 0.5) * contest * 0.55;
    vx = vx * (1 + powerErr) + rightX * aimErr * 3.4;
    vz = vz * (1 + powerErr) + rightZ * aimErr * 3.4;
    vy = vy * (0.92 + power * 0.1) + (power - 1) * 1.1;

    if (contest > 0.62 && Math.random() < contest * 0.35) {
      vx += (Math.random() - 0.5) * 1.8;
      vz += (Math.random() - 0.4) * 1.2;
      vy *= 0.92;
    }

    return { vx, vy, vz, dirX, dirZ, contest, sx, sy, sz };
  }

  function launchShot(swipeX: number, swipeY: number) {
    if (mode !== 'hold' || catchSettle > 0) return;
    const shooter = offense[handler];
    playAnim(shooter, 'shoot');
    const shot = computeShotVelocity(swipeX, swipeY);
    if (shot.contest > 0.28) {
      const closer = defense.reduce((best, d) =>
        dist2(d.x, d.z, shooter.x, shooter.z) < dist2(best.x, best.z, shooter.x, shooter.z) ? d : best,
      );
      playAnim(closer, 'contest');
    }
    pendingShot = { vx: shot.vx, vy: shot.vy, vz: shot.vz, dirX: shot.dirX, dirZ: shot.dirZ };
    gatherT = 0;
    mode = 'gather';
    looseTimer = 0;
    scoredThisShot = false;
    shotAge = 0;
    floorBounced = false;
    rimStall = 0;
    wasAboveRim = false;
    markUsed();
  }

  function releaseShot() {
    if (!pendingShot) return;
    const shooter = offense[handler];
    ball.x = shooter.x + pendingShot.dirX * 0.2;
    ball.y = RELEASE_HEIGHT;
    ball.z = shooter.z + pendingShot.dirZ * 0.2;
    ball.vx = pendingShot.vx;
    ball.vy = pendingShot.vy;
    ball.vz = pendingShot.vz;
    shotDirX = pendingShot.dirX;
    shotDirZ = pendingShot.dirZ;
    prevY = ball.y;
    pendingShot = null;
    mode = 'shot';
  }

  function collideWorld(dt: number) {
    prevY = ball.y;
    ball.vy -= GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    if (ball.y > HOOP_Y + 0.06) wasAboveRim = true;

    if (ball.y < BALL_RADIUS) {
      ball.y = BALL_RADIUS;
      if (ball.vy < 0) ball.vy *= -0.68;
      ball.vx *= 0.82;
      ball.vz *= 0.82;
      if (Math.abs(ball.vy) < 0.55) ball.vy = 0;
      floorBounced = true;
    }

    if (Math.abs(ball.x) > COURT_HALF_W + 0.6) {
      ball.x = Math.sign(ball.x) * (COURT_HALF_W + 0.6);
      ball.vx *= -0.45;
    }
    if (ball.z > COURT_LEN + 0.5) {
      ball.z = COURT_LEN + 0.5;
      ball.vz *= -0.45;
    }
    if (ball.z < 0.15) {
      ball.z = 0.15;
      ball.vz *= -0.4;
    }

    const boardMinX = -BOARD_HALF_W - BALL_RADIUS;
    const boardMaxX = BOARD_HALF_W + BALL_RADIUS;
    const boardMinY = BOARD_BOTTOM - BALL_RADIUS;
    const boardMaxY = BOARD_TOP + BALL_RADIUS;
    const boardFront = BOARD_Z + BOARD_HALF_T + BALL_RADIUS;
    const boardBack = BOARD_Z - BOARD_HALF_T - BALL_RADIUS;
    if (
      ball.x > boardMinX &&
      ball.x < boardMaxX &&
      ball.y > boardMinY &&
      ball.y < boardMaxY &&
      ball.z > boardBack &&
      ball.z < boardFront
    ) {
      if (ball.z >= BOARD_Z) {
        ball.z = boardFront;
        ball.vz = Math.abs(ball.vz) * 0.62;
      } else {
        ball.z = boardBack;
        ball.vz = -Math.abs(ball.vz) * 0.62;
      }
      ball.vx *= 0.86;
      ball.vy *= 0.9;
    }

    const dx = ball.x - HOOP_X;
    const dz = ball.z - HOOP_Z;
    const horiz = Math.hypot(dx, dz) || 0.0001;
    const cx = HOOP_X + (dx / horiz) * RIM_RADIUS;
    const cz = HOOP_Z + (dz / horiz) * RIM_RADIUS;
    const rx = ball.x - cx;
    const ry = ball.y - HOOP_Y;
    const rz = ball.z - cz;
    const rimDist = Math.hypot(rx, ry, rz);
    if (rimDist < BALL_RADIUS + RIM_TUBE) {
      const nx = rx / (rimDist || 1);
      const ny = ry / (rimDist || 1);
      const nz = rz / (rimDist || 1);
      const push = BALL_RADIUS + RIM_TUBE - rimDist;
      ball.x += nx * push;
      ball.y += ny * push;
      ball.z += nz * push;
      const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
      if (vn < 0) {
        ball.vx -= 1.55 * vn * nx;
        ball.vy -= 1.55 * vn * ny;
        ball.vz -= 1.55 * vn * nz;
      }
    }

    if (
      !scoredThisShot &&
      wasAboveRim &&
      ball.vy < 0 &&
      prevY > HOOP_Y &&
      ball.y <= HOOP_Y &&
      horiz < RIM_RADIUS - BALL_RADIUS * 0.35
    ) {
      scoredThisShot = true;
      makes += 1;
      netRipple = 1;
      setWhisper(`${makes} makes`, false);
    }
  }

  function stepPhysics(dt: number) {
    let remaining = dt;
    while (remaining > 1e-6) {
      const step = Math.min(PHYSICS_STEP, remaining);
      collideWorld(step);
      remaining -= step;
    }
  }

  function collectLoose() {
    let best = 0;
    let bestD = 99;
    for (let i = 0; i < offense.length; i += 1) {
      const d = dist2(offense[i].x, offense[i].z, ball.x, ball.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    handler = best;
    playAnim(offense[handler], 'catch');
    mode = 'hold';
    looseTimer = 0;
    catchSettle = CATCH_SETTLE;
  }

  function updateDefense(dt: number) {
    const focusIndex = mode === 'pass' && passTarget >= 0 ? passTarget : handler;
    const focus = offense[focusIndex];
    for (let i = 0; i < defense.length; i += 1) {
      const d = defense[i];
      const mark = offense[i];
      const state = defenderState[i];
      const onBall = i === focusIndex && (mode === 'hold' || mode === 'pass' || mode === 'gather');
      const hoopPullX = HOOP_X - mark.x;
      const hoopPullZ = HOOP_Z - mark.z;
      const pullLen = Math.hypot(hoopPullX, hoopPullZ) || 1;
      let tx: number;
      let tz: number;
      if (onBall) {
        tx = mark.x + (hoopPullX / pullLen) * 0.92;
        tz = mark.z + (hoopPullZ / pullLen) * 0.92;
        if (d.anim !== 'contest') d.anim = 'closeout';
      } else {
        const help = mode === 'hold' || mode === 'gather' ? 0.28 : 0.18;
        const helpX = lerp(mark.x, focus.x, help);
        const helpZ = lerp(mark.z, focus.z, help);
        tx = helpX + ((HOOP_X - helpX) / (Math.hypot(HOOP_X - helpX, HOOP_Z - helpZ) || 1)) * 1.05;
        tz = helpZ + ((HOOP_Z - helpZ) / (Math.hypot(HOOP_X - helpX, HOOP_Z - helpZ) || 1)) * 1.05;
        if (d.anim !== 'contest') d.anim = 'idle';
      }

      const moved = dist2(tx, tz, state.targetX, state.targetZ);
      if (moved > 0.35) state.delay = onBall ? 0.16 : 0.28;
      state.targetX = tx;
      state.targetZ = tz;
      state.delay = Math.max(0, state.delay - dt);

      if (state.delay <= 0) {
        const speed = onBall ? 3.15 : 2.45;
        const ddx = state.targetX - d.x;
        const ddz = state.targetZ - d.z;
        const len = Math.hypot(ddx, ddz);
        if (len > 0.04) {
          const step = Math.min(len, speed * dt);
          d.x += (ddx / len) * step;
          d.z += (ddz / len) * step;
        }
      }
      d.x = clamp(d.x, -COURT_HALF_W + 0.4, COURT_HALF_W - 0.4);
      d.z = clamp(d.z, 1.35, COURT_LEN - 0.5);
      d.yaw = Math.atan2(focus.x - d.x, focus.z - d.z);
    }
  }

  function updateCamera(dt: number) {
    const p = offense[mode === 'pass' && passTarget >= 0 ? passTarget : handler];
    const portrait = camera.aspect < 0.85;
    const az = Math.atan2(p.x - HOOP_X, p.z - HOOP_Z);
    const camAz = az * 0.5;
    const back = portrait ? 13.8 : 11.2;
    const height = portrait ? 6.85 : 5.9;
    const tx = HOOP_X + Math.sin(camAz) * back * 0.38;
    const tz = HOOP_Z + Math.cos(camAz) * back;
    camX = damp(camX, tx, 3.1, dt);
    camY = damp(camY, height, 3.1, dt);
    camZ = damp(camZ, tz, 3.1, dt);
    lookX = damp(lookX, lerp(p.x * 0.35, HOOP_X, portrait ? 0.42 : 0.55), 3.5, dt);
    lookY = damp(lookY, portrait ? 1.2 : 1.28, 3.5, dt);
    lookZ = damp(lookZ, lerp(p.z, HOOP_Z, portrait ? 0.38 : 0.52), 3.5, dt);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);
  }

  function worldToClient(x: number, y: number, z: number) {
    SCREEN.set(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (SCREEN.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-SCREEN.y * 0.5 + 0.5) * rect.height,
    };
  }

  function pickTeammate(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    POINTER.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    POINTER.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(POINTER, camera);
    const targets = offense.flatMap((p, i) => (i === handler ? [] : [p.hit]));
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length) {
      const hit = hits[0].object;
      const idx = offense.findIndex((p) => p.hit === hit);
      if (idx >= 0) return idx;
    }

    let best = -1;
    let bestD = 44;
    for (let i = 0; i < offense.length; i += 1) {
      if (i === handler) continue;
      const p = offense[i];
      const screen = worldToClient(p.x, 1.15, p.z);
      const d = Math.hypot(screen.x - clientX, screen.y - clientY);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function pushSample(x: number, y: number) {
    const t = performance.now();
    pointer.samples.push({ x, y, t });
    while (pointer.samples.length > 2 && t - pointer.samples[0].t > 120) pointer.samples.shift();
  }

  function clearPointer() {
    pointer.down = false;
    pointer.id = -1;
    pointer.dragged = false;
    pointer.samples.length = 0;
  }

  function onPointerDown(ev: PointerEvent) {
    if (mode !== 'hold' && mode !== 'pass') return;
    canvas.setPointerCapture(ev.pointerId);
    pointer.down = true;
    pointer.id = ev.pointerId;
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    pointer.startX = ev.clientX;
    pointer.startY = ev.clientY;
    pointer.startT = performance.now();
    pointer.dragged = false;
    pointer.samples = [{ x: ev.clientX, y: ev.clientY, t: pointer.startT }];
  }

  function onPointerMove(ev: PointerEvent) {
    if (!pointer.down || ev.pointerId !== pointer.id) return;
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    pushSample(ev.clientX, ev.clientY);
    const dx = pointer.x - pointer.startX;
    const dy = pointer.y - pointer.startY;
    if (Math.hypot(dx, dy) > TAP_SLOP) pointer.dragged = true;
  }

  function onPointerUp(ev: PointerEvent) {
    if (!pointer.down || ev.pointerId !== pointer.id) return;
    const dx = ev.clientX - pointer.startX;
    const dy = ev.clientY - pointer.startY;
    pushSample(ev.clientX, ev.clientY);
    const dragged = pointer.dragged;
    clearPointer();
    if (!dragged) {
      const idx = pickTeammate(ev.clientX, ev.clientY);
      if (idx >= 0) startPass(idx);
      return;
    }
    if (mode === 'hold' && dy < -36 && Math.abs(dy) > Math.abs(dx) * 0.55) {
      launchShot(dx, dy);
    }
  }

  function onPointerCancel(ev: PointerEvent) {
    if (!pointer.down || ev.pointerId !== pointer.id) return;
    clearPointer();
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function startLoop() {
    if (disposed || raf || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function onVisibility() {
    if (document.hidden) stopLoop();
    else startLoop();
  }

  function frame(now: number) {
    if (disposed) return;
    if (document.hidden) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.033, (now - last) / 1000));
    last = now;
    time += dt;

    if (hintTimer > 0) {
      hintTimer -= dt;
      if (hintTimer <= 0 && whisper && makes === 0) whisper.classList.add('is-faded');
    }

    updateDefense(dt);
    updateOpenness();

    if (mode === 'hold') {
      holdBallOnHandler(dt);
    } else if (mode === 'gather') {
      const shooter = offense[handler];
      faceHoop(shooter);
      gatherT += dt;
      const g = clamp(gatherT / GATHER_TIME, 0, 1);
      ball.x = damp(ball.x, shooter.x, 16, dt);
      ball.z = damp(ball.z, shooter.z, 16, dt);
      ball.y = lerp(ball.y, lerp(1.15, RELEASE_HEIGHT, g), 18, dt);
      if (gatherT >= GATHER_TIME) releaseShot();
    } else if (mode === 'pass') {
      passT += dt;
      const t = clamp(passT / passDur, 0, 1);
      ball.x = lerp(passFrom.x, passTo.x, t);
      ball.z = lerp(passFrom.z, passTo.z, t);
      if (passBounce) {
        ball.y = BALL_RADIUS + (lerp(passFrom.y, passTo.y, t) - BALL_RADIUS) * Math.abs(Math.cos(t * Math.PI));
      } else {
        ball.y = lerp(passFrom.y, passTo.y, t) + Math.sin(t * Math.PI) * 0.12;
      }
      if (t >= 1) finishPass();
    } else if (mode === 'shot' || mode === 'loose') {
      stepPhysics(dt);
      if (mode === 'shot') {
        shotAge += dt;
        const nearRim =
          Math.abs(ball.y - HOOP_Y) < 0.16 &&
          dist2(ball.x, ball.z, HOOP_X, HOOP_Z) < RIM_RADIUS + 0.08 &&
          Math.hypot(ball.vx, ball.vy, ball.vz) < 1.1;
        rimStall = nearRim ? rimStall + dt : 0;
        if (rimStall > 1.5) {
          ball.vy -= 1.4;
          ball.vx += (Math.random() - 0.5) * 0.4;
          rimStall = 0;
        }
        if (floorBounced || scoredThisShot) {
          mode = 'loose';
          looseTimer = 0;
        }
      }
      if (mode === 'loose') {
        looseTimer += dt;
        if (looseTimer > 0.45) {
          let best = 0;
          let bestD = 99;
          for (let i = 0; i < offense.length; i += 1) {
            const d = dist2(offense[i].x, offense[i].z, ball.x, ball.z);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
          const gather = offense[best];
          ball.x = damp(ball.x, gather.x, 3.4, dt);
          ball.z = damp(ball.z, gather.z, 3.4, dt);
          ball.vx *= 0.9;
          ball.vz *= 0.9;
        }
        const settled = ball.y <= BALL_RADIUS + 0.04 && Math.hypot(ball.vx, ball.vy, ball.vz) < 1.4;
        if ((settled && looseTimer > 0.7) || looseTimer > 1.45) collectLoose();
      }
    }

    for (const p of offense) {
      p.x = damp(p.x, p.homeX, 2.2, dt);
      p.z = damp(p.z, p.homeZ, 2.2, dt);
      if (p !== offense[handler] || mode !== 'hold') faceHoop(p);
      setPlayerPose(p, dt, time, p === offense[handler] && (mode === 'hold' || mode === 'gather'));
    }
    for (const d of defense) setPlayerPose(d, dt, time, false);

    ballMesh.position.set(ball.x, ball.y, ball.z);
    SPIN_AXIS.set(-shotDirZ, 0, shotDirX);
    if (SPIN_AXIS.lengthSq() > 1e-6) {
      SPIN_AXIS.normalize();
      ballMesh.rotateOnWorldAxis(SPIN_AXIS, 15 * dt);
    }
    ballShadow.position.set(ball.x, 0.014, ball.z);
    const shadowScale = clamp(1.15 - ball.y * 0.12, 0.45, 1.15);
    ballShadow.scale.setScalar(shadowScale);
    ballShadowMat.opacity = clamp(1.05 - ball.y * 0.12, 0.28, 1);

    netRipple *= Math.exp(-dt * 3.2);
    court.netSettled = rippleNet(court.net, court.netBase, netRipple, time, court.netSettled);
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  resize();
  updateCamera(1);
  canvas.tabIndex = 0;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  document.addEventListener('visibilitychange', onVisibility);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  startLoop();

  return function dispose() {
    if (disposed) return;
    disposed = true;
    stopLoop();
    hintTimer = 0;
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    document.removeEventListener('visibilitychange', onVisibility);

    for (const g of [...court.geometries, ballGeo, ballShadowGeo]) g.dispose();
    for (const m of [...court.materials, ballMat, ballShadowMat]) m.dispose();
    for (const t of [...court.textures, ballMap, ballShadowMap]) t.dispose();
    disposePlayerResources(playerRes, ringMats);
    sun.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
