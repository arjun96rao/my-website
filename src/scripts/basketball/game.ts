import {
  ACESFilmicToneMapping,
  AmbientLight,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  BALL_RADIUS,
  BOARD_BOTTOM,
  BOARD_HALF_W,
  BOARD_TOP,
  BOARD_Z,
  COURT_HALF_W,
  COURT_LEN,
  GRAVITY,
  HOOP_X,
  HOOP_Y,
  HOOP_Z,
  RELEASE_HEIGHT,
  RIM_RADIUS,
  RIM_TUBE,
  SPOTS,
} from './constants';
import { createCourt, rippleNet } from './court';
import { createPlayer, playAnim, playerResources, setPlayerPose, type PlayerKit } from './player';
import { makeBallTexture } from './textures';

type Mode = 'hold' | 'pass' | 'shot' | 'loose';

type BallState = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
};

const POINTER = new Vector2();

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

export function mountBasketball(canvas: HTMLCanvasElement, whisper: HTMLElement | null) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0xffffff, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  scene.background = new Color(0xffffff);

  const camera = new PerspectiveCamera(42, 1, 0.1, 80);
  const hemi = new HemisphereLight(0xfff6ea, 0xd9c7a4, 0.92);
  const sun = new DirectionalLight(0xfff1d6, 1.35);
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
  const fill = new AmbientLight(0xffffff, 0.22);
  scene.add(hemi, sun, fill);

  const court = createCourt();
  scene.add(court.group);

  const ballMap = makeBallTexture();
  const ballGeo = new SphereGeometry(BALL_RADIUS, 24, 18);
  const ballMat = new MeshStandardMaterial({ map: ballMap, roughness: 0.48, metalness: 0.04 });
  const ballMesh = new Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.scale.setScalar(1.18);
  scene.add(ballMesh);

  const ballShadowGeo = new CircleGeometry(0.16, 18);
  const ballShadowMat = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const ballShadow = new Mesh(ballShadowGeo, ballShadowMat);
  ballShadow.rotation.x = -Math.PI / 2;
  scene.add(ballShadow);

  const aimGeo = new BufferGeometry();
  const aimPositions = new Float32Array(16 * 3);
  aimGeo.setAttribute('position', new Float32BufferAttribute(aimPositions, 3));
  const aimMat = new LineBasicMaterial({ color: 0x6a6a6a, transparent: true, opacity: 0 });
  const aimLine = new Line(aimGeo, aimMat);
  scene.add(aimLine);

  const offense: PlayerKit[] = SPOTS.map((spot, i) => createPlayer('offense', spot.x, spot.z, i * 0.01));
  const defense: PlayerKit[] = SPOTS.map((spot, i) => {
    const hx = spot.x * 0.82;
    const hz = Math.max(1.7, spot.z - 1.15);
    return createPlayer('defense', hx, hz, i * 0.015);
  });
  for (const p of [...offense, ...defense]) scene.add(p.group);

  const raycaster = new Raycaster();
  const ball: BallState = { x: 0.18, y: 0.95, z: 8.15, vx: 0, vy: 0, vz: 0, spin: 0 };

  let handler = 0;
  let mode: Mode = 'hold';
  let passTarget = -1;
  let passT = 0;
  let passDur = 0.38;
  let passFrom = new Vector3();
  let passTo = new Vector3();
  let passBounce = false;
  let makes = 0;
  let hintUsed = false;
  let netRipple = 0;
  let scoredThisShot = false;
  let contest = 0;
  let shotAge = 0;
  let looseTimer = 0;
  let paused = false;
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
    window.setTimeout(() => {
      if (whisper && makes === 0) whisper.classList.add('is-faded');
    }, 1600);
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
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
      const gap = nearestDefender(p.x, p.z);
      p.openness = clamp((gap - 0.85) / 1.7, 0, 1);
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
    ball.y = 0.22 + bounce * 0.78;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.spin += dt * 10;
    if (p.anim !== 'catch' && p.anim !== 'shoot' && p.anim !== 'pass') p.anim = 'dribble';
  }

  function startPass(index: number) {
    if (mode !== 'hold' || index === handler) return;
    const from = offense[handler];
    const to = offense[index];
    playAnim(from, 'pass');
    passTarget = index;
    passT = 0;
    const dist = dist2(from.x, from.z, to.x, to.z);
    passDur = clamp(0.28 + dist * 0.028, 0.32, 0.52);
    passBounce = dist > 6.4;
    passFrom.set(ball.x, Math.max(ball.y, 1.25), ball.z);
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
    ball.y = 1.2;
    ball.z = receiver.z;
  }

  function launchShot(swipeX: number, swipeY: number, swipeMs: number) {
    if (mode !== 'hold') return;
    const shooter = offense[handler];
    playAnim(shooter, 'shoot');

    const dist = dist2(shooter.x, shooter.z, HOOP_X, HOOP_Z);
    const gap = nearestDefender(shooter.x, shooter.z);
    contest = clamp(1 - (gap - 0.55) / 1.15, 0, 1);
    if (contest > 0.28) {
      const closer = defense.reduce((best, d) =>
        dist2(d.x, d.z, shooter.x, shooter.z) < dist2(best.x, best.z, shooter.x, shooter.z) ? d : best,
      );
      playAnim(closer, 'contest');
    }

    const power = clamp((-swipeY / Math.max(swipeMs, 16)) * 0.085, 0.55, 1.38);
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
    const rightX = dirZ;
    const rightZ = -dirX;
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

    ball.x = sx + dirX * 0.2;
    ball.y = sy;
    ball.z = sz + dirZ * 0.2;
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    ball.spin = 14;
    mode = 'shot';
    scoredThisShot = false;
    shotAge = 0;
    aimMat.opacity = 0;
    markUsed();
  }

  function collideWorld(dt: number) {
    ball.vy -= GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    ball.spin += dt * 12;

    if (ball.y < BALL_RADIUS) {
      ball.y = BALL_RADIUS;
      if (ball.vy < 0) ball.vy *= -0.68;
      ball.vx *= 0.82;
      ball.vz *= 0.82;
      if (Math.abs(ball.vy) < 0.55) ball.vy = 0;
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

    if (
      ball.z - BALL_RADIUS < BOARD_Z + 0.03 &&
      ball.z + BALL_RADIUS > BOARD_Z - 0.03 &&
      Math.abs(ball.x) < BOARD_HALF_W &&
      ball.y > BOARD_BOTTOM &&
      ball.y < BOARD_TOP &&
      ball.vz < 0
    ) {
      ball.z = BOARD_Z + 0.03 + BALL_RADIUS;
      ball.vz = Math.abs(ball.vz) * 0.62;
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

    if (!scoredThisShot && ball.vy < 0 && ball.y <= HOOP_Y + 0.02 && ball.y >= HOOP_Y - 0.22) {
      if (horiz < RIM_RADIUS - BALL_RADIUS * 0.28) {
        scoredThisShot = true;
        makes += 1;
        netRipple = 1;
        setWhisper(makes === 1 ? 'Swish.' : `${makes} makes.`, false);
      }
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
  }

  function updateDefense(dt: number) {
    const focus = offense[handler];
    for (let i = 0; i < defense.length; i += 1) {
      const d = defense[i];
      const mark = offense[i];
      const state = defenderState[i];
      const onBall = i === handler && mode === 'hold';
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
        const help = mode === 'hold' ? 0.28 : 0.18;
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
        const dx = state.targetX - d.x;
        const dz = state.targetZ - d.z;
        const len = Math.hypot(dx, dz);
        if (len > 0.04) {
          const step = Math.min(len, speed * dt);
          d.x += (dx / len) * step;
          d.z += (dz / len) * step;
        }
      }
      d.x = clamp(d.x, -COURT_HALF_W + 0.4, COURT_HALF_W - 0.4);
      d.z = clamp(d.z, 1.35, COURT_LEN - 0.5);
      d.yaw = Math.atan2(focus.x - d.x, focus.z - d.z);
    }
  }

  function updateCamera(dt: number) {
    const p = offense[handler];
    const portrait = camera.aspect < 0.85;
    camera.fov = portrait ? 50 : 40;
    camera.updateProjectionMatrix();
    const toHoopX = HOOP_X - p.x;
    const toHoopZ = HOOP_Z - p.z;
    const len = Math.hypot(toHoopX, toHoopZ) || 1;
    const back = portrait ? 11.4 : 9.2;
    const height = portrait ? 6.35 : 5.7;
    const tx = p.x * 0.22 - (toHoopX / len) * back;
    const tz = Math.min(COURT_LEN + 2.8, p.z - (toHoopZ / len) * back + 1.55);
    camX = damp(camX, tx, 3.1, dt);
    camY = damp(camY, height, 3.1, dt);
    camZ = damp(camZ, tz, 3.1, dt);
    lookX = damp(lookX, lerp(p.x, HOOP_X, portrait ? 0.4 : 0.55), 3.5, dt);
    lookY = damp(lookY, portrait ? 1.15 : 1.25, 3.5, dt);
    lookZ = damp(lookZ, lerp(p.z, HOOP_Z, portrait ? 0.4 : 0.58), 3.5, dt);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);
  }

  function updateAimPreview() {
    if (!pointer.down || !pointer.dragged || mode !== 'hold') {
      aimMat.opacity = damp(aimMat.opacity, 0, 10, 0.016);
      return;
    }
    const shooter = offense[handler];
    const swipeX = pointer.x - pointer.startX;
    const swipeY = pointer.y - pointer.startY;
    const dist = dist2(shooter.x, shooter.z, HOOP_X, HOOP_Z);
    const power = clamp((-swipeY / 220) * 1.05, 0.55, 1.38);
    const aim = clamp(swipeX / 180, -0.42, 0.42);
    const idealT = 0.78 + dist * 0.035;
    let vx = ((HOOP_X - shooter.x) / idealT) * power;
    let vz = ((HOOP_Z - shooter.z) / idealT) * power;
    let vy = ((HOOP_Y - RELEASE_HEIGHT + 0.5 * GRAVITY * idealT * idealT) / idealT) * (0.92 + power * 0.1);
    const speed = Math.hypot(vx, vz) || 1;
    vx += (vz / speed) * aim * 3.4;
    vz += (-vx / speed) * aim * 3.4;
    let x = shooter.x;
    let y = RELEASE_HEIGHT;
    let z = shooter.z;
    const attr = aimGeo.getAttribute('position');
    for (let i = 0; i < 16; i += 1) {
      const t = i * 0.045;
      attr.setXYZ(i, x + vx * t, y + vy * t - 0.5 * GRAVITY * t * t, z + vz * t);
    }
    attr.needsUpdate = true;
    aimMat.opacity = 0.28;
  }

  function pickTeammate(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    POINTER.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    POINTER.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(POINTER, camera);
    const targets = offense.flatMap((p, i) => (i === handler ? [] : [p.hit, p.ring]));
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length) return -1;
    const hit = hits[0].object;
    return offense.findIndex((p) => p.hit === hit || p.ring === hit);
  }

  function onPointerDown(ev: PointerEvent) {
    if (mode !== 'hold') return;
    canvas.setPointerCapture(ev.pointerId);
    pointer.down = true;
    pointer.id = ev.pointerId;
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    pointer.startX = ev.clientX;
    pointer.startY = ev.clientY;
    pointer.startT = performance.now();
    pointer.dragged = false;
  }

  function onPointerMove(ev: PointerEvent) {
    if (!pointer.down || ev.pointerId !== pointer.id) return;
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    const dx = pointer.x - pointer.startX;
    const dy = pointer.y - pointer.startY;
    if (Math.hypot(dx, dy) > 10) pointer.dragged = true;
  }

  function onPointerUp(ev: PointerEvent) {
    if (!pointer.down || ev.pointerId !== pointer.id) return;
    pointer.down = false;
    const dx = ev.clientX - pointer.startX;
    const dy = ev.clientY - pointer.startY;
    const elapsed = performance.now() - pointer.startT;
    if (!pointer.dragged) {
      const idx = pickTeammate(ev.clientX, ev.clientY);
      if (idx >= 0) startPass(idx);
      return;
    }
    if (dy < -36 && Math.abs(dy) > Math.abs(dx) * 0.55) {
      launchShot(dx, dy, elapsed);
    }
  }

  function onVisibility() {
    paused = document.hidden;
    if (!paused) last = performance.now();
  }

  function frame(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (paused) return;
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    time += dt;

    updateDefense(dt);
    updateOpenness();

    if (mode === 'hold') {
      holdBallOnHandler(dt);
    } else if (mode === 'pass') {
      passT += dt;
      const t = clamp(passT / passDur, 0, 1);
      const ease = t * t * (3 - 2 * t);
      ball.x = lerp(passFrom.x, passTo.x, ease);
      ball.z = lerp(passFrom.z, passTo.z, ease);
      if (passBounce) {
        const bounce = Math.abs(Math.sin(t * Math.PI));
        ball.y = lerp(passFrom.y, passTo.y, ease) * (1 - bounce) + bounce * 0.22 + Math.sin(t * Math.PI) * 0.55;
      } else {
        ball.y = lerp(passFrom.y, passTo.y, ease) + Math.sin(t * Math.PI) * 0.42;
      }
      ball.spin += dt * 8;
      if (t >= 1) finishPass();
    } else if (mode === 'shot' || mode === 'loose') {
      collideWorld(dt);
      if (mode === 'shot') {
        shotAge += dt;
        if (shotAge > 0.18 && (ball.y < 1.4 || shotAge > 2.4)) mode = 'loose';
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
      if (p !== offense[handler]) faceHoop(p);
      setPlayerPose(p, dt, time, p === offense[handler] && mode === 'hold');
    }
    for (const d of defense) setPlayerPose(d, dt, time, false);

    ballMesh.position.set(ball.x, ball.y, ball.z);
    ballMesh.rotation.x += ball.spin * dt * 0.35;
    ballMesh.rotation.z += ball.spin * dt * 0.12;
    ballShadow.position.set(ball.x, 0.014, ball.z);
    const shadowScale = clamp(1.15 - ball.y * 0.12, 0.45, 1.15);
    ballShadow.scale.setScalar(shadowScale);
    ballShadowMat.opacity = clamp(0.22 - ball.y * 0.03, 0.06, 0.22);

    netRipple = Math.max(0, netRipple - dt * 1.35);
    rippleNet(court.net, court.netBase, netRipple, time);
    updateAimPreview();
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  resize();
  updateCamera(1);
  canvas.tabIndex = 0;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  raf = requestAnimationFrame(frame);

  return function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);

    const playerRes = playerResources();
    for (const g of [...court.geometries, ballGeo, ballShadowGeo, aimGeo, ...playerRes.geometries]) g.dispose();
    for (const m of [...court.materials, ballMat, ballShadowMat, aimMat, ...playerRes.materials]) m.dispose();
    for (const t of [...court.textures, ballMap]) t.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
