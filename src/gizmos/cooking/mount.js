import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  AmbientLight,
  PointLight,
  Mesh,
  PlaneGeometry,
  CircleGeometry,
  MeshBasicMaterial,
  ShadowMaterial,
  Raycaster,
  Vector2,
  Vector3,
  Box3,
  Matrix4,
  SRGBColorSpace,
  ACESFilmicToneMapping,
  PMREMGenerator,
  PCFShadowMap,
  EquirectangularReflectionMapping,
  CanvasTexture,
} from 'three';
import {
  bakeMasalaMaps,
  bakeTomatoMaps,
  bakeIronMaps,
  bakePlateMaps,
  bakeShadowTexture,
  bakeSteamTexture,
  bakeBeanMaps,
  bakeYolkMaps,
  bakeWhiteMaps,
  bakeShellMaps,
  disposeMaps,
} from './textures.js';
import { buildLasagna } from './lasagna.js';
import { buildShakshuka } from './shakshuka.js';
import { clamp, easeInOut, yieldMain } from './noise.js';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const FALLBACK = {
  lasagna:
    'This dish view needs WebGL. The lasagna stacks whole-wheat roti, paneer butter masala, and broiled shredded paneer.',
  shakshuka:
    'This dish view needs WebGL. The shakshuka simmers kidney beans, tomato, chili-ghee tadka, and eggs in a cast iron skillet.',
};

export async function mountCooking(root) {
  const canvas = root.querySelector('[data-stage]');
  const fallback = root.querySelector('[data-fallback]');
  const calloutName = root.querySelector('[data-callout-name]');
  const calloutTradition = root.querySelector('[data-callout-tradition]');
  const explodeRange = root.querySelector('[data-explode-range]');
  const signatureBtn = root.querySelector('[data-signature]');
  const dishButtons = [...root.querySelectorAll('[data-dish]')];
  const live = root.querySelector('[data-live]');
  const controls = root.querySelector('.controls');

  if (!canvas) return;

  const ac = new AbortController();
  const { signal } = ac;
  let dishId = 'lasagna';

  function setFallbackDish(id) {
    dishId = id;
    dishButtons.forEach((btn) => {
      const on = btn.dataset.dish === id;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (fallback) fallback.textContent = FALLBACK[id];
  }

  dishButtons.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (!canvas.hidden) return;
        setFallbackDish(btn.dataset.dish);
      },
      { signal },
    );
  });

  if (!webglAvailable()) {
    canvas.hidden = true;
    if (fallback) fallback.hidden = false;
    if (controls) controls.hidden = true;
    setFallbackDish('lasagna');
    root._cookingDispose = () => ac.abort();
    return;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.environmentIntensity = 0.11;
  const camera = new PerspectiveCamera(32, 1, 0.08, 40);
  let envMap = null;

  function applyEnvironment() {
    if (envMap) return;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 32);
    sky.addColorStop(0, '#fff6ea');
    sky.addColorStop(0.45, '#eadccb');
    sky.addColorStop(1, '#c4b5a4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 64, 32);
    const lamp = ctx.createRadialGradient(42, 8, 1, 42, 8, 14);
    lamp.addColorStop(0, 'rgba(255,226,184,0.82)');
    lamp.addColorStop(1, 'rgba(255,220,176,0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, 64, 32);
    const tex = new CanvasTexture(c);
    tex.mapping = EquirectangularReflectionMapping;
    tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    const pmrem = new PMREMGenerator(renderer);
    envMap = pmrem.fromEquirectangular(tex).texture;
    scene.environment = envMap;
    tex.dispose();
    pmrem.dispose();
  }

  scene.add(new AmbientLight(0xfff1e4, 0.042));
  scene.add(new HemisphereLight(0xffe8d0, 0x3f3832, 0.26));
  const key = new DirectionalLight(0xffd7a4, 1.48);
  key.position.set(-3.4, 2.5, 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -3.4;
  key.shadow.camera.right = 3.4;
  key.shadow.camera.top = 3.4;
  key.shadow.camera.bottom = -3.4;
  key.shadow.radius = 2.4;
  key.shadow.bias = -0.00055;
  key.shadow.normalBias = 0.08;
  scene.add(key);
  const fill = new DirectionalLight(0xe8dccb, 0.26);
  fill.position.set(2.8, 2.2, 2.0);
  scene.add(fill);
  const topFill = new DirectionalLight(0xfff4e6, 0.06);
  topFill.position.set(0.15, 5.4, 0.35);
  scene.add(topFill);
  const rim = new DirectionalLight(0xffead4, 0.22);
  rim.position.set(-1.4, 1.6, -2.4);
  scene.add(rim);
  const broiler = new PointLight(0xffb060, 0, 7, 1.6);
  broiler.position.set(0.1, 2.6, 0.15);
  scene.add(broiler);

  applyEnvironment();

  const steamTex = bakeSteamTexture(64);
  const shadowTex = bakeShadowTexture(256);
  const shadow = new Mesh(
    new PlaneGeometry(3.5, 3.5),
    new MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  scene.add(shadow);

  const ground = new Mesh(
    new CircleGeometry(2.3, 40),
    new ShadowMaterial({ opacity: 0.18 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.0;
  ground.receiveShadow = true;
  scene.add(ground);

  const maps = {
    steam: steamTex,
    shadow: shadowTex,
    plate: bakePlateMaps(160),
  };

  await yieldMain();
  maps.masala = await bakeMasalaMaps(384);

  await yieldMain();
  const lasagna = await buildLasagna(maps);
  scene.add(lasagna.root);

  let shakshuka = null;
  let shakshukaReady = null;

  const state = {
    dish: 'lasagna',
    explode: 0,
    explodeTarget: 0,
    broil: 0,
    broilTarget: 0,
    broilTime: 0,
    broilStart: 0,
    broiling: false,
    crackTime: -1,
    crackStart: 0,
    eggsDone: false,
    layerIndex: -1,
    running: true,
    visible: true,
    dragging: false,
    axis: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: 0,
    yaw: 0,
    width: 1,
    height: 1,
    dirty: true,
    elapsed: 0,
    steamUntil: 0,
    pendingCrack: false,
  };

  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const bounds = new Box3();
  const instMat = new Matrix4();
  const sampleMat = new Matrix4();
  let cameraKey = '';
  const center = new Vector3();
  const camDir = new Vector3(0.24, 0.46, 0.85).normalize();
  const corner = new Vector3();
  const look = new Vector3();
  const camRight = new Vector3();
  const camUp = new Vector3();
  const fitCorners = [];
  let raf = 0;
  let lastTs = 0;
  let disposed = false;

  function currentDish() {
    return state.dish === 'lasagna' ? lasagna : shakshuka;
  }

  function requestDraw() {
    if (disposed || raf) return;
    raf = requestAnimationFrame(frame);
  }

  function stopDraw() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function momentLocked() {
    return state.crackTime >= 0 || state.broiling;
  }

  function syncScrubLock() {
    if (!explodeRange) return;
    explodeRange.disabled = momentLocked();
    explodeRange.value = String(Math.round(state.explodeTarget * 100));
  }

  function busy() {
    if (reducedMotion) return false;
    if (Math.abs(state.explodeTarget - state.explode) > 0.001) return true;
    if (state.broiling) return true;
    if (state.crackTime >= 0) return true;
    if (state.dish === 'lasagna' && performance.now() < state.steamUntil) return true;
    if (state.dish === 'shakshuka' && shakshuka) return true;
    return false;
  }

  function syncSignatureLabel() {
    if (!signatureBtn) return;
    if (state.dish === 'lasagna') {
      signatureBtn.textContent = state.broilTarget > 0.5 || state.broil > 0.5 ? 'Broil again' : 'Broil the paneer';
    } else {
      signatureBtn.textContent = state.eggsDone ? 'Crack again' : 'Crack the eggs';
    }
  }

  async function ensureShakshuka() {
    if (shakshuka) return shakshuka;
    if (shakshukaReady) return shakshukaReady;
    shakshukaReady = (async () => {
      await yieldMain();
      maps.tomato = await bakeTomatoMaps(192);
      maps.iron = await bakeIronMaps(96);
      maps.bean = bakeBeanMaps(64);
      maps.yolk = bakeYolkMaps(64);
      maps.white = bakeWhiteMaps(96);
      maps.shell = bakeShellMaps(64);
      shakshuka = await buildShakshuka(maps);
      shakshuka.root.visible = state.dish === 'shakshuka';
      scene.add(shakshuka.root);
      return shakshuka;
    })();
    return shakshukaReady;
  }

  function setDish(id) {
    if (state.crackTime >= 0 && shakshuka) {
      state.crackTime = -1;
      shakshuka.setEggsIdle();
      state.eggsDone = false;
    }
    state.broiling = false;
    state.dish = id;
    state.pendingCrack = false;
    lasagna.root.visible = id === 'lasagna' || (id === 'shakshuka' && !shakshuka);
    if (shakshuka) shakshuka.root.visible = id === 'shakshuka';
    dishButtons.forEach((btn) => {
      const on = btn.dataset.dish === id;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    canvas.setAttribute(
      'aria-label',
      id === 'lasagna'
        ? 'Paneer butter masala lasagna. Drag up to lift the layers, drag sideways to turn. Use up and down arrows to inspect a layer.'
        : 'Rajma shakshuka in a cast iron skillet. Drag up to lift the layers, drag sideways to turn. Use up and down arrows to inspect a layer.',
    );
    hideCallout();
    shadow.scale.setScalar(id === 'lasagna' ? 1 : 1.22);
    ground.scale.setScalar(id === 'lasagna' ? 1 : 1.2);
    syncSignatureLabel();
    syncScrubLock();
    state.dirty = true;
    if (id === 'shakshuka') {
      ensureShakshuka().then(() => {
        if (disposed) return;
        shakshuka.root.visible = state.dish === 'shakshuka';
        lasagna.root.visible = state.dish === 'lasagna';
        shakshuka.setExplode(state.explode);
        shakshuka.root.rotation.y = -0.38 + state.yaw;
        if (state.pendingCrack && state.dish === 'shakshuka') {
          state.pendingCrack = false;
          signature();
        }
        state.dirty = true;
        requestDraw();
      });
    }
    requestDraw();
  }

  function setExplodeTarget(v) {
    if (momentLocked()) {
      syncScrubLock();
      return;
    }
    state.explodeTarget = clamp(v, 0, 1);
    if (explodeRange) explodeRange.value = String(Math.round(state.explodeTarget * 100));
    if (reducedMotion) state.explode = state.explodeTarget;
    state.dirty = true;
    requestDraw();
  }

  function hideCallout() {
    if (calloutName) calloutName.textContent = '';
    if (calloutTradition) calloutTradition.textContent = '';
    state.layerIndex = -1;
  }

  function showCallout(layer) {
    if (!layer || !layer.userData.layer) {
      hideCallout();
      return;
    }
    const info = layer.userData.layer;
    if (calloutName) calloutName.textContent = info.name;
    if (calloutTradition) calloutTradition.textContent = info.tradition;
    if (live) live.textContent = `${info.name}. ${info.tradition}.`;
  }

  function pickLayer(clientX, clientY) {
    const dish = currentDish();
    if (!dish) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(dish.pickables, false);
    if (!hits.length) return null;
    return hits[0].object.userData.layerGroup || null;
  }

  function visibleInTree(obj) {
    let node = obj;
    while (node) {
      if (!node.visible) return false;
      node = node.parent;
    }
    return true;
  }

  function pushWorldPoint(x, y, z) {
    fitCorners.push(x, y, z);
    bounds.expandByPoint(corner.set(x, y, z));
  }

  function sampleMesh(obj, matrix) {
    const pos = obj.geometry && obj.geometry.attributes.position;
    if (!pos) return;
    const step = obj.isInstancedMesh ? 6 : pos.count > 400 ? 4 : 1;
    for (let i = 0; i < pos.count; i += step) {
      corner.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      pushWorldPoint(corner.x, corner.y, corner.z);
    }
    corner.fromBufferAttribute(pos, pos.count - 1).applyMatrix4(matrix);
    pushWorldPoint(corner.x, corner.y, corner.z);
  }

  function collectFitCorners(dish) {
    fitCorners.length = 0;
    bounds.makeEmpty();
    dish.root.updateWorldMatrix(true, true);
    dish.root.traverse((obj) => {
      if (!obj.isMesh || !visibleInTree(obj)) return;
      if (obj.isInstancedMesh) {
        for (let i = 0; i < obj.count; i++) {
          obj.getMatrixAt(i, instMat);
          sampleMat.multiplyMatrices(obj.matrixWorld, instMat);
          sampleMesh(obj, sampleMat);
        }
      } else {
        sampleMesh(obj, obj.matrixWorld);
      }
    });
    if (state.dish === 'shakshuka' && state.crackTime >= 0) {
      bounds.max.y = Math.max(bounds.max.y, 1.78);
      fitCorners.push(0, 1.78, 0, 0.2, 1.78, 0.2, -0.2, 1.78, -0.2);
    }
  }

  function projectedExtent() {
    let minX = 1;
    let maxX = -1;
    let minY = 1;
    let maxY = -1;
    for (let i = 0; i < fitCorners.length; i += 3) {
      corner.set(fitCorners[i], fitCorners[i + 1], fitCorners[i + 2]).project(camera);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    return { minX, maxX, minY, maxY };
  }

  function placeCamera(dist) {
    camera.position.copy(look).addScaledVector(camDir, dist);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
  }

  function recenter(dist) {
    camera.matrixWorld.extractBasis(camRight, camUp, corner);
    const ext = projectedExtent();
    const cx = (ext.minX + ext.maxX) * 0.5;
    const cy = (ext.minY + ext.maxY) * 0.5;
    const worldH = 2 * dist * Math.tan((camera.fov * Math.PI) / 360);
    const worldW = worldH * camera.aspect;
    look.addScaledVector(camRight, cx * worldW * 0.5);
    look.addScaledVector(camUp, cy * worldH * 0.5);
    placeCamera(dist);
  }

  function frameCamera() {
    const dish = currentDish();
    if (!dish) return;
    collectFitCorners(dish);
    if (bounds.isEmpty()) return;
    if (![bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z].every(Number.isFinite)) {
      return;
    }
    bounds.getCenter(center);
    look.copy(center);

    const plated = state.explode < 0.06 && state.crackTime < 0;
    const limit = plated ? 0.78 : 0.66;
    let dist = 6;
    for (let pass = 0; pass < 4; pass++) {
      let lo = 1.1;
      let hi = 16;
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) * 0.5;
        placeCamera(mid);
        const ext = projectedExtent();
        const overflow =
          ext.minX < -limit || ext.maxX > limit || ext.minY < -limit || ext.maxY > limit;
        if (overflow) lo = mid;
        else hi = mid;
      }
      dist = hi * 1.03;
      placeCamera(dist);
      recenter(dist);
    }

    if (plated) {
      const ext = projectedExtent();
      const fillAmt = Math.max(ext.maxX - ext.minX, ext.maxY - ext.minY) / 2;
      if (fillAmt > 0.01 && (fillAmt < 0.75 || fillAmt > 0.83)) {
        dist *= fillAmt / 0.785;
        placeCamera(dist);
        recenter(dist);
      }
      const ext2 = projectedExtent();
      if (ext2.minX < -0.86 || ext2.maxX > 0.86 || ext2.minY < -0.86 || ext2.maxY > 0.86) {
        dist *= 1.08;
        placeCamera(dist);
        recenter(dist);
      }
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    state.width = w;
    state.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 500 ? 1.35 : 1.6);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cameraKey = '';
    frameCamera();
    state.dirty = true;
    requestDraw();
  }

  function signature() {
    if (state.crackTime >= 0 || state.broiling) return;
    if (state.dish === 'lasagna') {
      state.broil = 0;
      state.broilTime = 0;
      state.broilTarget = 1;
      lasagna.setBroil(0, state.elapsed, false);
      if (reducedMotion) {
        state.broil = 1;
        state.broilTarget = 1;
        lasagna.setBroil(1, 0, false);
        broiler.intensity = 0.28;
        state.steamUntil = 0;
      } else {
        state.broiling = true;
        state.broilStart = performance.now();
        state.steamUntil = 0;
      }
      syncSignatureLabel();
      syncScrubLock();
      if (live) live.textContent = 'Paneer broiled golden.';
    } else {
      if (!shakshuka) {
        state.pendingCrack = true;
        ensureShakshuka();
        return;
      }
      if (reducedMotion) {
        if (state.eggsDone) shakshuka.setEggsIdle();
        else shakshuka.setEggsPlated();
        state.eggsDone = !state.eggsDone;
        state.crackTime = -1;
        syncSignatureLabel();
        if (live) live.textContent = state.eggsDone ? 'Eggs settled in the sauce.' : 'Ready to crack the eggs.';
        state.dirty = true;
        requestDraw();
        return;
      }
      state.crackTime = 0;
      state.crackStart = performance.now();
      state.eggsDone = false;
      shakshuka.setEggsIdle();
      syncSignatureLabel();
      syncScrubLock();
      if (live) live.textContent = 'Eggs cracking into the sauce.';
    }
    state.dirty = true;
    requestDraw();
  }

  explodeRange?.addEventListener(
    'input',
    () => setExplodeTarget(Number(explodeRange.value) / 100),
    { signal },
  );
  signatureBtn?.addEventListener('click', signature, { signal });

  dishButtons.forEach((btn) => {
    btn.addEventListener('click', () => setDish(btn.dataset.dish), { signal });
  });

  canvas.addEventListener(
    'pointerdown',
    (e) => {
      canvas.setPointerCapture(e.pointerId);
      state.dragging = true;
      state.pointerId = e.pointerId;
      state.axis = null;
      state.startX = e.clientX;
      state.startY = e.clientY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.moved = 0;
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (state.dragging) {
        const dx = e.clientX - state.startX;
        const dy = e.clientY - state.startY;
        state.moved = Math.hypot(dx, dy);
        if (!state.axis && state.moved >= 8) {
          state.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        }
        if (state.axis === 'y') {
          const step = state.lastY - e.clientY;
          setExplodeTarget(state.explodeTarget + step / 180);
        } else if (state.axis === 'x') {
          const step = e.clientX - state.lastX;
          state.yaw += step * 0.008;
          lasagna.root.rotation.y = state.yaw;
          if (shakshuka) shakshuka.root.rotation.y = -0.38 + state.yaw;
          state.dirty = true;
          requestDraw();
        }
        state.lastX = e.clientX;
        state.lastY = e.clientY;
      } else if (e.pointerType !== 'touch') {
        const layer = pickLayer(e.clientX, e.clientY);
        if (layer) showCallout(layer);
        else hideCallout();
      }
    },
    { signal },
  );

  function endPointer(e, inspect) {
    if (state.pointerId != null && e.pointerId !== state.pointerId) return;
    const tap = inspect && state.moved < 8;
    state.dragging = false;
    state.axis = null;
    state.pointerId = null;
    if (tap) {
      const layer = pickLayer(e.clientX, e.clientY);
      if (layer) showCallout(layer);
      else hideCallout();
    }
  }

  canvas.addEventListener('pointerup', (e) => endPointer(e, true), { signal });
  canvas.addEventListener('pointercancel', (e) => endPointer(e, false), { signal });
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (!state.dragging) hideCallout();
    },
    { signal },
  );
  canvas.addEventListener(
    'keydown',
    (e) => {
      const dish = currentDish();
      if (!dish) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        if (state.layerIndex < 0) state.layerIndex = dir > 0 ? 0 : dish.layers.length - 1;
        else state.layerIndex = (state.layerIndex + dir + dish.layers.length) % dish.layers.length;
        showCallout(dish.layers[state.layerIndex]);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setExplodeTarget(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setExplodeTarget(1);
      }
    },
    { signal },
  );

  const io = new IntersectionObserver(
    (entries) => {
      state.visible = entries.some((en) => en.isIntersecting);
      if (state.visible) requestDraw();
      else stopDraw();
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  function onVis() {
    state.running = document.visibilityState !== 'hidden';
    if (state.running && state.visible) requestDraw();
    else stopDraw();
  }
  document.addEventListener('visibilitychange', onVis, { signal });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  function onLost(e) {
    e.preventDefault();
    stopDraw();
    canvas.hidden = true;
    if (fallback) {
      fallback.hidden = false;
      fallback.textContent = FALLBACK[state.dish];
    }
    if (controls) controls.hidden = true;
  }
  canvas.addEventListener('webglcontextlost', onLost, { signal });

  function frame(ts) {
    raf = 0;
    if (disposed || !state.running || !state.visible) {
      lastTs = ts;
      return;
    }
    const dt = lastTs ? Math.min(0.25, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    state.elapsed += dt;

    if (reducedMotion) {
      state.explode = state.explodeTarget;
    } else {
      state.explode += (state.explodeTarget - state.explode) * (1 - Math.exp(-dt * 8));
    }

    if (state.broiling) {
      state.broilTime = (performance.now() - state.broilStart) / 1000;
      const u = easeInOut(state.broilTime / 2.6);
      state.broil = u;
      if (state.broilTime >= 2.6) {
        state.broil = 1;
        state.broiling = false;
        state.broilTarget = 1;
        state.steamUntil = performance.now() + 2200;
        syncSignatureLabel();
        syncScrubLock();
      }
    }

    lasagna.setExplode(state.explode);
    if (shakshuka) shakshuka.setExplode(state.explode);

    const steamLive = state.broiling || performance.now() < state.steamUntil;
    lasagna.setBroil(state.broil, steamLive ? state.elapsed : 0, steamLive);

    if (state.broiling) {
      const pulse = 0.55 + 0.45 * Math.sin(state.elapsed * 7.5);
      broiler.intensity = 1.05 * pulse * Math.min(1, state.broil * 1.4);
    } else {
      broiler.intensity = state.broil > 0.5 ? 0.16 : 0;
    }

    if (state.crackTime >= 0 && shakshuka) {
      state.crackTime = (performance.now() - state.crackStart) / 1000;
      const done = shakshuka.applyCrack(state.crackTime);
      if (done) {
        state.crackTime = -1;
        state.eggsDone = true;
        shakshuka.setEggsPlated();
        syncSignatureLabel();
        syncScrubLock();
        if (live) live.textContent = 'Eggs settled in the sauce.';
      }
    }

    const nextCamKey = `${state.dish}|${state.explode.toFixed(3)}|${state.yaw.toFixed(3)}|${state.crackTime.toFixed(2)}|${state.width}|${state.height}`;
    if (nextCamKey !== cameraKey) {
      cameraKey = nextCamKey;
      frameCamera();
    }

    if (shakshuka && state.dish === 'shakshuka') {
      shakshuka.tickAmbient(state.elapsed, reducedMotion);
    }
    renderer.render(scene, camera);
    canvas.dataset.ready = '1';
    state.dirty = false;

    if (busy() || state.dirty) requestDraw();
  }

  function disposeAll() {
    if (disposed) return;
    disposed = true;
    stopDraw();
    ac.abort();
    io.disconnect();
    ro.disconnect();
    lasagna.dispose();
    lasagna.materials.forEach((m) => m.dispose());
    if (shakshuka) {
      shakshuka.dispose();
      shakshuka.materials.forEach((m) => m.dispose());
    }
    shadow.geometry.dispose();
    shadow.material.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    if (key.shadow.map) key.shadow.map.dispose();
    if (envMap) envMap.dispose();
    Object.values(maps).forEach((bundle) => {
      if (bundle && bundle.isTexture) bundle.dispose();
      else disposeMaps(bundle);
    });
    renderer.dispose();
  }

  window.addEventListener('pagehide', disposeAll, { signal });

  setDish('lasagna');
  setExplodeTarget(0);
  lasagna.setBroil(0, 0, false);
  signatureBtn && (signatureBtn.textContent = 'Broil the paneer');
  resize();
  requestDraw();
  ensureShakshuka();

  root._cookingDispose = disposeAll;
}
