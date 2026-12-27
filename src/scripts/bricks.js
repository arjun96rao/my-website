import {
  CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Raycaster, Scene, ShadowMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BRICK_H = 9.6 / 8;
const STUD_R = 4.8 / 16;
const STUD_H = 1.7 / 8;
const GAP = 0.018;
const LIFT = 0.9;
const OPEN = 1.8;
const SLIDE = 0.5;
const INTRO_LIFT = 1.6;
const STEP = 1 / 240;
const TRAIL_MS = 80;

const LAYOUT = [
  { id: 'origins', sx: 8, sz: 6, x: 0, z: 0, layer: 0, color: '#d8c3a0' },
  { id: 'manipal', sx: 6, sz: 4, x: 1, z: 1, layer: 1, color: '#8fa3ad' },
  { id: 'cerner', sx: 4, sz: 3, x: 0, z: 2, layer: 2, color: '#3f5566' },
  { id: 'design', sx: 3, sz: 3, x: 4, z: 1, layer: 2, color: '#d19a3c' },
  { id: 'rady', sx: 3, sz: 2, x: 1, z: 3, layer: 3, color: '#5f8f7f' },
  { id: 'print', sx: 4, sz: 2, x: 4, z: 1, layer: 3, color: '#ece7dc' },
  { id: 'platform', sx: 2, sz: 2, x: 1, z: 3, layer: 4, color: '#26282b' },
  { id: 'ambykit', sx: 2, sz: 2, x: 5, z: 1, layer: 4, color: '#b5553c' },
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
  const material = new MeshStandardMaterial({ color: new Color(spec.color), roughness: 0.58, metalness: 0 });
  const group = new Group();
  const body = new Mesh(new RoundedBoxGeometry(spec.sx - GAP, BRICK_H, spec.sz - GAP, 4, 0.048), material);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  const top = BRICK_H / 2 + STUD_H / 2;
  for (let ix = 0; ix < spec.sx; ix += 1) {
    for (let iz = 0; iz < spec.sz; iz += 1) {
      const stud = new Mesh(studGeo, material);
      stud.position.set(ix - (spec.sx - 1) / 2, top, iz - (spec.sz - 1) / 2);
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
  const baseX = spec.x + spec.sx / 2;
  const baseZ = spec.z + spec.sz / 2;
  group.position.set(baseX, y + BRICK_H / 2, baseZ);
  group.userData = {
    id: spec.id, layer: spec.layer, sx: spec.sx, sz: spec.sz, baseX, baseZ, baseY: y + BRICK_H / 2,
    material, bodyGeo: body.geometry,
    lift: makeSpring(0), hover: makeSpring(0), appear: makeSpring(1),
    slideX: makeSpring(0), slideZ: makeSpring(0),
  };
  return group;
}

// The key light sits high, so the base hides its own shadow. This grounds it on the page.
function makeContactShadow(w, d) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [(w + 2) * 32, (d + 2) * 32];
  const ctx = canvas.getContext('2d');
  ctx.shadowColor = 'rgba(30,26,20,0.42)';
  ctx.shadowBlur = 30;
  // The shape itself stays off the canvas, so only its blur is drawn.
  ctx.shadowOffsetX = canvas.width;
  ctx.fillRect(38 - canvas.width, 38, w * 32 - 12, d * 32 - 12);
  const mesh = new Mesh(
    new PlaneGeometry(w + 2, d + 2),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01;
  return mesh;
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
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true, premultipliedAlpha: false });
  } catch { return; }

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  let reduced = motionQuery.matches;

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 90);
  const sculpture = new Group();
  sculpture.position.set(-4, 0, -3);
  scene.add(sculpture);

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  scene.add(new HemisphereLight(0xffffff, 0xe7e1d6, 1.46));
  const key = new DirectionalLight(0xfff6ea, 1.92);
  key.position.set(3.6, 15.6, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 36;
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 12;
  key.shadow.camera.bottom = -8;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.028;
  key.shadow.radius = 9;
  scene.add(key, key.target);
  key.target.position.set(0, 2.2, 0);
  const fill = new DirectionalLight(0xeaf1f6, 0.5);
  fill.position.set(-5.4, 5.2, 5.8);
  scene.add(fill);

  const ground = new Mesh(new PlaneGeometry(22, 22), new ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const contact = makeContactShadow(LAYOUT[0].sx, LAYOUT[0].sz);
  scene.add(ground, contact);

  const bricks = LAYOUT.map((spec) => {
    const brick = makeBrick(spec, spec.layer * BRICK_H);
    brick.userData.appear.value = brick.userData.appear.target = reduced ? 1 : 0;
    if (!reduced) brick.position.y = brick.userData.baseY + INTRO_LIFT;
    sculpture.add(brick);
    return brick;
  });

  const lookY = (5 * BRICK_H + STUD_H) * 0.5;
  let yaw = 0.58, pitch = 0.5, yawVel = 0, pitchVel = 0;
  let dragging = false, dragged = false, downX = 0, downY = 0;
  let pointerId = null, hoverId = null, selectedId = null;
  let running = false, raf = 0, lastT = 0, visible = true;
  let disposed = false, contextLost = false, intro = !reduced, introT = 0;
  let shadowsDirty = true;
  const radiusSpring = makeSpring(22);
  const trail = [];
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const projected = new Vector3();

  copies.forEach((copy) => copy.setAttribute('aria-live', 'polite'));

  // Without the sculpture, each note goes back under its name in the plain list.
  function showSculpture(on) {
    root.toggleAttribute('data-ready', on);
    copies.forEach((copy, i) => (on ? notes.append(copy) : buttons[i].after(copy)));
  }
  showSculpture(true);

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
      const u = brick.userData;
      const chosen = u.id === id;
      u.lift.target = !id ? 0 : chosen ? LIFT : u.layer > selLayer ? OPEN : 0;
      u.slideX.target = 0;
      u.slideZ.target = 0;
      if (chosen) {
        const mate = bricks.find((other) => other !== brick && other.userData.layer === u.layer);
        if (mate) {
          const dx = u.baseX - mate.userData.baseX;
          const dz = u.baseZ - mate.userData.baseZ;
          const len = Math.hypot(dx, dz) || 1;
          u.slideX.target = (dx / len) * SLIDE;
          u.slideZ.target = (dz / len) * SLIDE;
        }
      }
    });
    setNote(id);
    fitRadius();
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
    const r = radiusSpring.value;
    camera.position.set(Math.sin(yaw) * cy * r, Math.sin(pitch) * r + 0.12, Math.cos(yaw) * cy * r);
    camera.lookAt(0, lookY, 0);
  }

  function eachCorner(fn) {
    bricks.forEach((brick) => {
      const u = brick.userData;
      const poses = intro
        ? [[INTRO_LIFT, 0]]
        : selectedId
          ? [[0, 0], [u.layer ? OPEN : LIFT, 0], [LIFT, -SLIDE], [LIFT, SLIDE]]
          : [[0, 0]];
      poses.forEach(([lift, slide]) => {
        const x0 = sculpture.position.x + u.baseX - u.sx / 2 + slide;
        const x1 = sculpture.position.x + u.baseX + u.sx / 2 + slide;
        const z0 = sculpture.position.z + u.baseZ - u.sz / 2 + slide;
        const z1 = sculpture.position.z + u.baseZ + u.sz / 2 + slide;
        const y0 = u.baseY - BRICK_H / 2 + lift;
        const y1 = u.baseY + BRICK_H / 2 + STUD_H + lift;
        for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) fn(x, y, z);
      });
    });
    // Leave room for the shadow around the base.
    for (const x of [-4.8, 4.8]) for (const z of [-3.8, 3.8]) fn(x, 0, z);
  }

  function fitRadius() {
    const margin = canvas.clientWidth < 640 ? 0.95 : 0.93;
    let radius = 16;
    for (let n = 0; n < 4; n += 1) {
      let worst = 0;
      const cy = Math.cos(pitch);
      camera.position.set(Math.sin(yaw) * cy * radius, Math.sin(pitch) * radius + 0.12, Math.cos(yaw) * cy * radius);
      camera.lookAt(0, lookY, 0);
      camera.updateMatrixWorld();
      eachCorner((x, y, z) => {
        projected.set(x, y, z).project(camera);
        worst = Math.max(worst, Math.abs(projected.x), Math.abs(projected.y));
      });
      radius *= worst / margin;
    }
    radiusSpring.target = radius;
    if (reduced || dragging || !running) {
      radiusSpring.value = radius;
      radiusSpring.vel = 0;
    }
    placeCamera();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitRadius();
    kick();
  }

  function stillMoving() {
    if (Math.abs(yawVel) > 0.0007 || Math.abs(pitchVel) > 0.0007) return true;
    if (Math.abs(radiusSpring.value - radiusSpring.target) > 0.00035 || Math.abs(radiusSpring.vel) > 0.00035) return true;
    return bricks.some(({ userData: u }) =>
      [u.lift, u.hover, u.appear, u.slideX, u.slideZ].some((s) => Math.abs(s.value - s.target) > 0.00035 || Math.abs(s.vel) > 0.00035));
  }

  function applyPose() {
    let moved = false;
    bricks.forEach((brick) => {
      const u = brick.userData;
      const x = u.baseX + u.slideX.value;
      const z = u.baseZ + u.slideZ.value;
      const y = u.baseY + u.lift.value + u.hover.value + (1 - u.appear.value) * INTRO_LIFT;
      if (Math.abs(brick.position.x - x) > 1e-5 || Math.abs(brick.position.y - y) > 1e-5 || Math.abs(brick.position.z - z) > 1e-5) moved = true;
      brick.position.set(x, y, z);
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
        const u = brick.userData;
        stepSpring(u.appear, h, 120, 14, instant);
        stepSpring(u.lift, h, 160, 20, instant);
        stepSpring(u.hover, h, 170, 20, instant);
        stepSpring(u.slideX, h, 160, 20, instant);
        stepSpring(u.slideZ, h, 160, 20, instant);
      });
      stepSpring(radiusSpring, h, 90, 16, instant);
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
      bricks.forEach((brick, i) => { if (introT > i * 0.09) brick.userData.appear.target = 1; });
      if (introT > bricks.length * 0.09 + 0.9) { intro = false; fitRadius(); }
    }
    integrate(dt);
    applyPose();
    if (dragging || Math.abs(yawVel) > 0.0007 || Math.abs(pitchVel) > 0.0007) fitRadius();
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
    try { canvas.releasePointerCapture(id); } catch {}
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
    if (!document.activeElement?.matches('[data-chapter]')) return;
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
    showSculpture(false);
  }

  function onContextRestored() {
    contextLost = false;
    showSculpture(true);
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
    [ground, contact].forEach((mesh) => { mesh.geometry.dispose(); mesh.material.dispose(); });
    contact.material.map.dispose();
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
