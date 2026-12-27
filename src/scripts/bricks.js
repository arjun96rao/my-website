import {
  AmbientLight, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Raycaster, Scene, SRGBColorSpace, Vector2, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BRICK_H = 9.6 / 8;
const STUD_R = 4.8 / 16;
const STUD_H = 1.7 / 8;
const GAP = 0.018;
const LIFT = 0.55;
const OPEN = 1.1;
const INTRO_LIFT = 1.6;
const STEP = 1 / 240;
const TRAIL_MS = 80;

const LAYOUT = [
  { id: 'origins', sx: 4, sz: 4, x: 0, z: 0, layer: 0, color: '#d8c3a0' },
  { id: 'manipal', sx: 2, sz: 4, x: 1, z: 0, layer: 1, color: '#8fa3ad' },
  { id: 'cerner', sx: 4, sz: 2, x: 0, z: 1, layer: 2, color: '#3f5566' },
  { id: 'design', sx: 2, sz: 2, x: 1, z: 1, layer: 3, color: '#d19a3c' },
  { id: 'rady', sx: 2, sz: 3, x: 1, z: 0, layer: 4, color: '#5f8f7f' },
  { id: 'print', sx: 4, sz: 2, x: 0, z: 1, layer: 5, color: '#ece7dc' },
  { id: 'platform', sx: 2, sz: 2, x: 0, z: 1, layer: 6, color: '#26282b' },
  { id: 'ambykit', sx: 2, sz: 2, x: 2, z: 1, layer: 6, color: '#b5553c' },
];

const studGeo = new CylinderGeometry(STUD_R, STUD_R, STUD_H, 24, 1);
const tubeGeo = new CylinderGeometry(0.24, 0.24, BRICK_H * 0.7, 12, 1, true);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const makeSpring = (value = 0) => ({ value, vel: 0, target: value });

function stepSpring(spring, dt, stiffness, damping, instant) {
  if (instant) {
    spring.value = spring.target;
    spring.vel = 0;
    return;
  }
  spring.vel += (-stiffness * (spring.value - spring.target) - damping * spring.vel) * dt;
  spring.value += spring.vel * dt;
  if (Math.abs(spring.value - spring.target) < 0.00035 && Math.abs(spring.vel) < 0.00035) {
    spring.value = spring.target;
    spring.vel = 0;
  }
}

function makeBrick(spec, y) {
  const material = new MeshStandardMaterial({ color: new Color(spec.color), roughness: 0.74, metalness: 0 });
  const group = new Group();
  const body = new Mesh(new RoundedBoxGeometry(spec.sx - GAP, BRICK_H, spec.sz - GAP, 4, 0.048), material);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  const top = BRICK_H / 2 + STUD_H / 2;
  for (let ix = 0; ix < spec.sx; ix += 1) {
    for (let iz = 0; iz < spec.sz; iz += 1) {
      const stud = new Mesh(studGeo, material);
      stud.position.set((ix - (spec.sx - 1) / 2), top, iz - (spec.sz - 1) / 2);
      stud.castShadow = stud.receiveShadow = true;
      group.add(stud);
    }
  }
  for (let ix = 0; ix < spec.sx - 1; ix += 1) {
    for (let iz = 0; iz < spec.sz - 1; iz += 1) {
      const tube = new Mesh(tubeGeo, material);
      tube.position.set(ix - (spec.sx - 2) / 2, -BRICK_H * 0.08, iz - (spec.sz - 2) / 2);
      group.add(tube);
    }
  }
  group.position.set(spec.x + spec.sx / 2, y + BRICK_H / 2, spec.z + spec.sz / 2);
  group.userData = {
    id: spec.id, layer: spec.layer, baseY: y + BRICK_H / 2, material, bodyGeo: body.geometry,
    lift: makeSpring(0), hover: makeSpring(0), appear: makeSpring(1),
  };
  return group;
}

function makeShadowBlob() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(17,17,17,0.26)');
  g.addColorStop(0.32, 'rgba(17,17,17,0.1)');
  g.addColorStop(0.62, 'rgba(17,17,17,0.03)');
  g.addColorStop(1, 'rgba(17,17,17,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(14, 14), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  mesh.renderOrder = -1;
  return { mesh, tex, mat };
}

export function mountBricks(root) {
  const canvas = root.querySelector('.canvas');
  const notes = root.querySelector('[data-notes]');
  const buttons = [...root.querySelectorAll('[data-chapter]')];
  if (!canvas || !notes || !buttons.length) return;
  const copies = buttons.map((btn) => btn.parentElement.querySelector('[data-chapter-copy]'));
  const ids = buttons.map((btn) => btn.dataset.chapter);

  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true }) || canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) return;
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
  } catch { return; }

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  let reduced = motionQuery.matches;

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 90);
  const sculpture = new Group();
  scene.add(sculpture);

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  scene.add(new AmbientLight(0xffffff, 0.85));
  const key = new DirectionalLight(0xffffff, 0.72);
  key.position.set(5.4, 11.2, 6.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 32;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 12;
  key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 6;
  scene.add(key, key.target);
  key.target.position.set(0, 3.6, 0);
  const fill = new DirectionalLight(0xffffff, 0.9);
  fill.position.set(-5, 3.5, 6);
  scene.add(fill);
  const blob = makeShadowBlob();
  scene.add(blob.mesh);

  const bricks = LAYOUT.map((spec) => {
    const brick = makeBrick(spec, spec.layer * BRICK_H);
    brick.userData.appear.value = brick.userData.appear.target = reduced ? 1 : 0;
    if (!reduced) brick.position.y = brick.userData.baseY + INTRO_LIFT;
    sculpture.add(brick);
    return brick;
  });
  sculpture.position.set(-2, 0, -2);

  const stackH = 7 * BRICK_H;
  const lookY = stackH * 0.52;
  const boundR = Math.hypot(2, 2) + 0.35;

  let yaw = 0.7, pitch = 0.58, yawVel = 0, pitchVel = 0;
  let dragging = false, dragged = false, downX = 0, downY = 0;
  let pointerId = null, hoverId = null, selectedId = null;
  let running = false, raf = 0, lastT = 0, visible = true;
  let disposed = false, contextLost = false, intro = !reduced, introT = 0;
  let radius = 22, shadowsDirty = true;
  const trail = [];
  const raycaster = new Raycaster();
  const pointer = new Vector2();

  copies.forEach((copy) => { copy.setAttribute('aria-live', 'polite'); notes.appendChild(copy); });
  root.setAttribute('data-ready', '');

  function setNote(id) {
    buttons.forEach((btn, i) => {
      const on = btn.dataset.chapter === id;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      copies[i].classList.toggle('is-open', on);
    });
  }

  function select(id) {
    selectedId = id;
    const selLayer = bricks.find((b) => b.userData.id === id)?.userData.layer ?? -1;
    bricks.forEach((brick) => {
      brick.userData.lift.target = !id ? 0 : brick.userData.id === id ? LIFT : brick.userData.layer > selLayer ? OPEN : 0;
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
    const cy = Math.cos(pitch);
    camera.position.set(Math.sin(yaw) * cy * radius, Math.sin(pitch) * radius + 0.15, Math.cos(yaw) * cy * radius);
    camera.lookAt(0, lookY, 0);
  }

  function fitRadius() {
    const vFov = (camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const top = stackH + STUD_H + Math.max(OPEN, INTRO_LIFT) + 0.4;
    const halfH = Math.max(lookY + 0.55, top - lookY + 0.35);
    radius = Math.max(halfH / Math.tan(vFov / 2), (boundR + 0.7) / Math.tan(hFov / 2)) * 1.22;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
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
    return bricks.some(({ userData: u }) =>
      [u.lift, u.hover, u.appear].some((s) => Math.abs(s.value - s.target) > 0.00035 || Math.abs(s.vel) > 0.00035));
  }

  function applyPose() {
    let moved = false;
    bricks.forEach((brick) => {
      const y = brick.userData.baseY + brick.userData.lift.value + brick.userData.hover.value + (1 - brick.userData.appear.value) * INTRO_LIFT;
      if (Math.abs(brick.position.y - y) > 1e-5) moved = true;
      brick.position.y = y;
    });
    if (moved) shadowsDirty = true;
  }

  function integrate(dt) {
    const instant = reduced;
    let left = instant ? STEP : dt;
    while (left > 1e-8) {
      const h = Math.min(STEP, left);
      left -= h;
      if (!dragging) {
        if (reduced) yawVel = pitchVel = 0;
        else {
          yawVel *= Math.exp(-3.2 * h);
          pitchVel *= Math.exp(-3.6 * h);
          yaw += yawVel * h;
          pitch = clamp(pitch + pitchVel * h, 0.34, 1.08);
          if (pitch === 0.34 || pitch === 1.08) pitchVel = 0;
        }
      }
      bricks.forEach((brick) => {
        stepSpring(brick.userData.appear, h, 120, 14, instant);
        stepSpring(brick.userData.lift, h, 160, 18, instant);
        stepSpring(brick.userData.hover, h, 170, 20, instant);
      });
      if (instant) break;
    }
  }

  function frame(now) {
    if (disposed || contextLost) return;
    raf = 0;
    if (!visible || document.hidden) { running = false; return; }
    const dt = clamp((now - lastT) / 1000 || 0.016, 0.001, 0.05);
    lastT = now;
    if (intro) {
      introT += dt;
      bricks.forEach((brick, i) => { if (introT > i * 0.11) brick.userData.appear.target = 1; });
      if (introT > bricks.length * 0.11 + 0.9) intro = false;
    }
    integrate(dt);
    applyPose();
    placeCamera();
    if (shadowsDirty) { renderer.shadowMap.needsUpdate = true; shadowsDirty = false; }
    renderer.render(scene, camera);
    if (stillMoving() || dragging || intro) raf = requestAnimationFrame(frame);
    else running = false;
  }

  function kick() {
    if (disposed || contextLost || running || !visible || document.hidden) return;
    running = true;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stopLoop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function releaseCap(id) {
    try { canvas.releasePointerCapture(id); } catch { /* already released */ }
  }

  function endDrag() {
    dragging = false;
    pointerId = null;
    trail.length = 0;
  }

  function onPointerDown(e) {
    if ((e.button !== undefined && e.button !== 0) || pointerId !== null) return;
    canvas.setPointerCapture(e.pointerId);
    pointerId = e.pointerId;
    dragging = true;
    dragged = false;
    downX = e.clientX;
    downY = e.clientY;
    yawVel = pitchVel = 0;
    trail.length = 0;
    trail.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    kick();
  }

  function onPointerMove(e) {
    if (dragging && e.pointerId === pointerId) {
      const now = performance.now();
      const prev = trail[trail.length - 1];
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      trail.push({ t: now, x: e.clientX, y: e.clientY });
      while (trail.length > 2 && now - trail[0].t > TRAIL_MS) trail.shift();
      if (!dragged && Math.hypot(e.clientX - downX, e.clientY - downY) > 7) dragged = true;
      if (dragged) {
        yaw -= dx * 0.0075;
        pitch = clamp(pitch + dy * 0.0055, 0.34, 1.08);
        kick();
      }
      return;
    }
    if (pointerId !== null || !hoverQuery.matches) return;
    const id = pick(e.clientX, e.clientY);
    if (id === hoverId) return;
    hoverId = id;
    bricks.forEach((brick) => {
      brick.userData.hover.target = brick.userData.id === id && brick.userData.id !== selectedId ? 0.08 : 0;
    });
    canvas.style.cursor = id ? 'pointer' : 'grab';
    kick();
  }

  function releaseInertia() {
    if (reduced || trail.length < 2) { yawVel = pitchVel = 0; return; }
    const a = trail[0], b = trail[trail.length - 1];
    const span = (b.t - a.t) / 1000;
    if (span < 0.008) { yawVel = pitchVel = 0; return; }
    yawVel = (-(b.x - a.x) / span) * 0.0075;
    pitchVel = ((b.y - a.y) / span) * 0.0055;
  }

  function onPointerUp(e) {
    if (e.pointerId !== pointerId) return;
    const wasDrag = dragged;
    dragging = false;
    releaseCap(e.pointerId);
    if (wasDrag) releaseInertia();
    else {
      yawVel = pitchVel = 0;
      const id = pick(e.clientX, e.clientY);
      if (!id || id === selectedId) select(null);
      else select(id);
    }
    endDrag();
    kick();
  }

  function onPointerCancel(e) {
    if (e.pointerId !== pointerId) return;
    releaseCap(e.pointerId);
    yawVel = pitchVel = 0;
    endDrag();
    kick();
  }

  function onPointerLeave() {
    if (dragging) return;
    hoverId = null;
    bricks.forEach((brick) => { brick.userData.hover.target = 0; });
    canvas.style.cursor = 'grab';
    kick();
  }

  function onKey(e) {
    const i = selectedId ? ids.indexOf(selectedId) : -1;
    if (e.key === 'Escape') {
      if (selectedId) { e.preventDefault(); select(null); }
      return;
    }
    if (!document.activeElement?.matches?.('[data-chapter]')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(ids[(i + 1 + ids.length) % ids.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      select(ids[(i - 1 + ids.length) % ids.length]);
    }
  }

  function onChapterClick(e) {
    const id = e.currentTarget.dataset.chapter;
    select(id === selectedId ? null : id);
  }

  function onVisibility() { if (document.hidden) stopLoop(); else kick(); }

  function onMotionChange() {
    reduced = motionQuery.matches;
    if (reduced) {
      intro = false;
      yawVel = pitchVel = 0;
      bricks.forEach((brick) => { brick.userData.appear.target = 1; });
    }
    kick();
  }

  function onContextLost(e) {
    e.preventDefault();
    contextLost = true;
    stopLoop();
  }

  function onContextRestored() {
    contextLost = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    shadowsDirty = true;
    resize();
    kick();
  }

  function onPageHide(e) { if (!e.persisted) dispose(); }
  function onPageShow() { if (!disposed) kick(); }

  const binds = [
    [canvas, 'pointerdown', onPointerDown], [canvas, 'pointermove', onPointerMove],
    [canvas, 'pointerup', onPointerUp], [canvas, 'pointercancel', onPointerCancel],
    [canvas, 'pointerleave', onPointerLeave], [canvas, 'webglcontextlost', onContextLost],
    [canvas, 'webglcontextrestored', onContextRestored], [window, 'keydown', onKey],
    [window, 'resize', resize], [window, 'pagehide', onPageHide], [window, 'pageshow', onPageShow],
    [document, 'visibilitychange', onVisibility], [motionQuery, 'change', onMotionChange],
  ];

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopLoop();
    io.disconnect();
    binds.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
    buttons.forEach((btn) => btn.removeEventListener('click', onChapterClick));
    bricks.forEach((brick) => { brick.userData.bodyGeo.dispose(); brick.userData.material.dispose(); });
    studGeo.dispose();
    tubeGeo.dispose();
    blob.mesh.geometry.dispose();
    blob.mat.dispose();
    blob.tex.dispose();
    renderer.dispose();
  }

  binds.forEach(([t, ev, fn]) => t.addEventListener(ev, fn));
  buttons.forEach((btn) => btn.addEventListener('click', onChapterClick));

  const io = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible) kick();
    else stopLoop();
  }, { threshold: 0.05 });
  io.observe(canvas);

  setNote(null);
  resize();
  kick();
}
