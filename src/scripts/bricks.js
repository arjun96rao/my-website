import {
  AmbientLight,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PITCH = 1;
const BRICK_H = 9.6 / 8;
const STUD_R = 4.8 / 16;
const STUD_H = 1.7 / 8;
const GAP = 0.018;
const LIFT = 0.78;
const INTRO_LIFT = 0.42;

const LAYOUT = [
  { id: 'origins', sx: 2, sz: 4, x: 0, z: 0, color: '#d2be9c' },
  { id: 'manipal', sx: 4, sz: 2, x: -1, z: 1, color: '#c3c6c9' },
  { id: 'cerner', sx: 2, sz: 4, x: 0, z: 0, color: '#4d6070' },
  { id: 'design', sx: 2, sz: 2, x: 0, z: 1, color: '#c4a36c' },
  { id: 'rady', sx: 2, sz: 3, x: 0, z: 0, color: '#6d8a82' },
  { id: 'print', sx: 4, sz: 2, x: -1, z: 1, color: '#ddd8ce' },
  { id: 'platform', sx: 2, sz: 2, x: -1, z: 1, color: '#2a2a2a' },
  { id: 'ambykit', sx: 2, sz: 2, x: 1, z: 1, color: '#8d5648' },
];

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function makeSpring(value = 0) {
  return { value, vel: 0, target: value };
}

function stepSpring(spring, dt, stiffness, damping, instant) {
  if (instant) {
    const delta = Math.abs(spring.target - spring.value);
    spring.value = spring.target;
    spring.vel = 0;
    return delta;
  }
  const acc = -stiffness * (spring.value - spring.target) - damping * spring.vel;
  spring.vel += acc * dt;
  spring.value += spring.vel * dt;
  if (Math.abs(spring.value - spring.target) < 0.00035 && Math.abs(spring.vel) < 0.00035) {
    spring.value = spring.target;
    spring.vel = 0;
  }
  return Math.abs(spring.value - spring.target) + Math.abs(spring.vel);
}

function brickSize(sx, sz) {
  return { w: sx * PITCH - GAP, d: sz * PITCH - GAP, h: BRICK_H };
}

function addStuds(group, sx, sz, material) {
  const geo = new CylinderGeometry(STUD_R, STUD_R, STUD_H, 28, 1);
  const cap = new CylinderGeometry(STUD_R * 0.9, STUD_R * 0.98, 0.02, 28, 1);
  const top = BRICK_H / 2 + STUD_H / 2;
  for (let ix = 0; ix < sx; ix += 1) {
    for (let iz = 0; iz < sz; iz += 1) {
      const x = (ix - (sx - 1) / 2) * PITCH;
      const z = (iz - (sz - 1) / 2) * PITCH;
      const stud = new Mesh(geo, material);
      stud.position.set(x, top, z);
      stud.castShadow = true;
      stud.receiveShadow = true;
      group.add(stud);
      const lip = new Mesh(cap, material);
      lip.position.set(x, top + STUD_H / 2 - 0.004, z);
      lip.castShadow = true;
      group.add(lip);
    }
  }
  return [geo, cap];
}

function addUnderside(group, sx, sz, material) {
  if (sx < 2 || sz < 2) return [];
  const tubeGeo = new CylinderGeometry(0.24, 0.24, BRICK_H * 0.7, 16, 1, true);
  for (let ix = 0; ix < sx - 1; ix += 1) {
    for (let iz = 0; iz < sz - 1; iz += 1) {
      const tube = new Mesh(tubeGeo, material);
      tube.position.set((ix - (sx - 2) / 2) * PITCH, -BRICK_H * 0.08, (iz - (sz - 2) / 2) * PITCH);
      group.add(tube);
    }
  }
  return [tubeGeo];
}

function makeBrick(spec, y) {
  const { w, d, h } = brickSize(spec.sx, spec.sz);
  const material = new MeshPhysicalMaterial({
    color: new Color(spec.color),
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.62,
  });
  const group = new Group();
  const body = new Mesh(new RoundedBoxGeometry(w, h, d, 5, 0.048), material);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const geos = [body.geometry, ...addStuds(group, spec.sx, spec.sz, material), ...addUnderside(group, spec.sx, spec.sz, material)];
  const cx = spec.x + spec.sx / 2;
  const cz = spec.z + spec.sz / 2;
  group.position.set(cx, y + h / 2, cz);
  group.userData = {
    id: spec.id,
    baseY: y + h / 2,
    material,
    geos,
  };
  return group;
}

function makeShadowBlob() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(17,17,17,0.28)');
  g.addColorStop(0.28, 'rgba(17,17,17,0.12)');
  g.addColorStop(0.58, 'rgba(17,17,17,0.04)');
  g.addColorStop(1, 'rgba(17,17,17,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(8.4, 7.2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.002, 0);
  mesh.renderOrder = -1;
  return { mesh, tex, mat };
}

export function mountBricks(root) {
  const canvas = root.querySelector('.canvas');
  const note = root.querySelector('[data-note]');
  const noteYears = root.querySelector('[data-note-years]');
  const noteName = root.querySelector('[data-note-name]');
  const noteBody = root.querySelector('[data-note-body]');
  const noteLink = root.querySelector('[data-note-link]');
  const buttons = [...root.querySelectorAll('[data-chapter]')];
  const raw = root.querySelector('[data-chapters]');
  if (!canvas || !raw) return;

  let chapters;
  try {
    chapters = JSON.parse(raw.textContent);
  } catch {
    return;
  }
  const byId = Object.fromEntries(chapters.map((c) => [c.id, c]));

  let renderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    return;
  }
  if (!renderer.getContext()) return;

  const reduced = prefersReducedMotion();
  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 90);
  const sculpture = new Group();
  scene.add(sculpture);

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  scene.add(new AmbientLight(0xffffff, 0.62));
  scene.add(new HemisphereLight(0xffffff, 0xefeae2, 0.48));

  const key = new DirectionalLight(0xfff4e6, 1.55);
  key.position.set(5.4, 11.2, 6.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 28;
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -4;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3.5;
  scene.add(key);
  scene.add(key.target);
  key.target.position.set(0, 3.4, 0);

  const fill = new DirectionalLight(0xeef3f8, 0.72);
  fill.position.set(-6.8, 5.4, -2.2);
  scene.add(fill);

  const rim = new DirectionalLight(0xffffff, 0.28);
  rim.position.set(1.2, 3.5, -7.4);
  scene.add(rim);

  const blob = makeShadowBlob();
  scene.add(blob.mesh);

  const bricks = [];
  let stackH = 0;
  for (const spec of LAYOUT) {
    const brick = makeBrick(spec, stackH);
    brick.userData.lift = makeSpring(0);
    brick.userData.hover = makeSpring(0);
    brick.userData.appear = makeSpring(reduced ? 1 : 0);
    if (!reduced) brick.position.y = brick.userData.baseY + INTRO_LIFT;
    sculpture.add(brick);
    bricks.push(brick);
    stackH += BRICK_H;
  }

  sculpture.position.set(-1, 0, -2);
  const lookY = stackH * 0.46;

  const yaw = makeSpring(0.7);
  const pitch = makeSpring(0.58);
  yaw.target = 0.7;
  pitch.target = 0.58;
  let yawVel = 0;
  let pitchVel = 0;
  let dragging = false;
  let dragged = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let pointerId = null;
  let hoverId = null;
  let selectedId = null;
  let running = false;
  let raf = 0;
  let lastT = 0;
  let visible = true;
  let disposed = false;
  let intro = !reduced;
  let introT = 0;
  let radius = 22;
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  root.setAttribute('data-ready', '');
  note.hidden = false;
  root.querySelectorAll('[data-chapter-copy]').forEach((el) => {
    el.setAttribute('aria-hidden', 'true');
  });

  function chapterIndex(id) {
    return chapters.findIndex((c) => c.id === id);
  }

  function setNote(id) {
    const chapter = id ? byId[id] : null;
    buttons.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.chapter === id ? 'true' : 'false');
    });
    if (!chapter) {
      noteYears.textContent = '';
      noteName.textContent = '';
      noteBody.textContent = '';
      noteLink.hidden = true;
      noteLink.removeAttribute('href');
      note.classList.remove('is-open');
      return;
    }
    noteYears.textContent = chapter.years;
    noteName.textContent = chapter.name;
    noteBody.textContent = chapter.note;
    note.classList.add('is-open');
    if (chapter.href) {
      noteLink.hidden = false;
      noteLink.href = chapter.href;
      noteLink.setAttribute('aria-label', `Read more: ${chapter.name}`);
    } else {
      noteLink.hidden = true;
      noteLink.removeAttribute('href');
    }
  }

  function select(id) {
    selectedId = id;
    bricks.forEach((brick) => {
      brick.userData.lift.target = brick.userData.id === id ? LIFT : 0;
    });
    setNote(id);
    kick();
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(sculpture.children, true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.id) obj = obj.parent;
    return obj?.userData.id ?? null;
  }

  function placeCamera() {
    const cy = Math.cos(pitch.value);
    camera.position.set(
      Math.sin(yaw.value) * cy * radius,
      Math.sin(pitch.value) * radius + 0.15,
      Math.cos(yaw.value) * cy * radius,
    );
    camera.lookAt(0, lookY, 0);
  }

  function fitRadius() {
    const vFov = (camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const halfH = (stackH + STUD_H + LIFT + 0.55) * 0.52;
    const halfW = 2.85;
    const distV = halfH / Math.tan(vFov / 2);
    const distH = halfW / Math.tan(hFov / 2);
    radius = Math.max(distV, distH) * 1.02;
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitRadius();
    placeCamera();
    kick();
  }

  function stillMoving() {
    if (Math.abs(yawVel) > 0.0007 || Math.abs(pitchVel) > 0.0007) return true;
    return bricks.some((brick) => {
      const lift = brick.userData.lift;
      const hover = brick.userData.hover;
      const appear = brick.userData.appear;
      return (
        Math.abs(lift.value - lift.target) > 0.00035 ||
        Math.abs(lift.vel) > 0.00035 ||
        Math.abs(hover.value - hover.target) > 0.00035 ||
        Math.abs(hover.vel) > 0.00035 ||
        Math.abs(appear.value - appear.target) > 0.00035
      );
    });
  }

  function frame(now) {
    if (disposed) return;
    raf = 0;
    if (!visible || document.hidden) {
      running = false;
      return;
    }
    const dt = clamp((now - lastT) / 1000 || 0.016, 0.001, 0.05);
    lastT = now;
    const instant = reduced;

    if (intro) {
      introT += dt;
      bricks.forEach((brick, i) => {
        if (introT > i * 0.07) brick.userData.appear.target = 1;
      });
      if (introT > bricks.length * 0.07 + 0.75) intro = false;
    }

    if (!dragging) {
      yawVel *= Math.exp(-3.2 * dt);
      pitchVel *= Math.exp(-3.6 * dt);
      yaw.value += yawVel * dt;
      pitch.value = clamp(pitch.value + pitchVel * dt, 0.34, 1.08);
      yaw.target = yaw.value;
      pitch.target = pitch.value;
      if (pitch.value === 0.34 || pitch.value === 1.08) pitchVel = 0;
    }

    bricks.forEach((brick) => {
      stepSpring(brick.userData.appear, dt, 88, 16, instant);
      stepSpring(brick.userData.lift, dt, 150, 18, instant);
      stepSpring(brick.userData.hover, dt, 170, 20, instant);
      const appear = brick.userData.appear.value;
      brick.position.y =
        brick.userData.baseY + brick.userData.lift.value + brick.userData.hover.value + (1 - appear) * INTRO_LIFT;
      brick.scale.setScalar(0.96 + 0.04 * appear);
    });

    placeCamera();
    renderer.render(scene, camera);

    if (stillMoving() || dragging || intro) raf = requestAnimationFrame(frame);
    else running = false;
  }

  function kick() {
    if (disposed || running || !visible || document.hidden) return;
    running = true;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointerId = e.pointerId;
    dragging = true;
    dragged = false;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    yawVel = 0;
    pitchVel = 0;
    kick();
  }

  function onPointerMove(e) {
    if (dragging && e.pointerId === pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (!dragged && Math.hypot(e.clientX - downX, e.clientY - downY) > 7) dragged = true;
      if (dragged) {
        yaw.value -= dx * 0.0075;
        pitch.value = clamp(pitch.value + dy * 0.0055, 0.34, 1.08);
        yawVel = -dx * 0.12;
        pitchVel = dy * 0.09;
        lastX = e.clientX;
        lastY = e.clientY;
        kick();
      }
      return;
    }
    if (!hoverQuery.matches) return;
    const id = pick(e.clientX, e.clientY);
    if (id !== hoverId) {
      hoverId = id;
      bricks.forEach((brick) => {
        brick.userData.hover.target =
          brick.userData.id === id && brick.userData.id !== selectedId ? 0.08 : 0;
      });
      canvas.style.cursor = id ? 'pointer' : 'grab';
      kick();
    }
  }

  function onPointerUp(e) {
    if (e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (!dragged) {
      const id = pick(e.clientX, e.clientY);
      if (!id) select(null);
      else if (id === selectedId) select(null);
      else select(id);
    }
    kick();
  }

  function onPointerLeave() {
    if (dragging) return;
    hoverId = null;
    bricks.forEach((brick) => {
      brick.userData.hover.target = 0;
    });
    canvas.style.cursor = 'grab';
    kick();
  }

  function onKey(e) {
    const i = selectedId ? chapterIndex(selectedId) : -1;
    if (e.key === 'Escape') {
      if (selectedId) {
        e.preventDefault();
        select(null);
      }
      return;
    }
    const active = document.activeElement;
    const onCanvas = active === canvas;
    const onChapter = active?.matches?.('[data-chapter]');
    if (!onCanvas && !onChapter) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(chapters[(i + 1 + chapters.length) % chapters.length].id);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      select(chapters[(i - 1 + chapters.length) % chapters.length].id);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (selectedId) select(null);
      else select(chapters[0].id);
    }
  }

  function onChapterClick(e) {
    const id = e.currentTarget.dataset.chapter;
    if (id === selectedId) select(null);
    else select(id);
  }

  function onVisibility() {
    if (document.hidden) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else kick();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    running = false;
    if (raf) cancelAnimationFrame(raf);
    io.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    bricks.forEach((brick) => {
      brick.userData.geos.forEach((g) => g.dispose());
      brick.userData.material.dispose();
    });
    blob.mesh.geometry.dispose();
    blob.mat.dispose();
    blob.tex.dispose();
    renderer.dispose();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('keydown', onKey);
  buttons.forEach((btn) => btn.addEventListener('click', onChapterClick));
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', dispose);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });

  const io = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) kick();
      else {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  setNote(null);
  resize();
  kick();
}
