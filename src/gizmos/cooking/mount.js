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
  SRGBColorSpace,
  NeutralToneMapping,
  PMREMGenerator,
  PCFShadowMap,
  EquirectangularReflectionMapping,
  CanvasTexture,
} from 'three';
import {
  bakeRotiMaps,
  bakeMasalaMaps,
  bakeTomatoMaps,
  bakeIronMaps,
  bakePlateMaps,
  bakeShadowTexture,
  bakeSteamTexture,
  bakeBeanMaps,
  bakeYolkMaps,
  bakeWhiteMaps,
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
  });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.environmentIntensity = 0.45;
  const camera = new PerspectiveCamera(32, 1, 0.1, 40);
  let envMap = null;

  function applyEnvironment() {
    if (envMap) return;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 32);
    sky.addColorStop(0, '#fff7ec');
    sky.addColorStop(0.42, '#f3e6d4');
    sky.addColorStop(1, '#cbbba8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 64, 32);
    const lamp = ctx.createRadialGradient(42, 8, 1, 42, 8, 16);
    lamp.addColorStop(0, 'rgba(255,226,184,0.95)');
    lamp.addColorStop(1, 'rgba(255,226,184,0)');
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

  scene.add(new AmbientLight(0xfff6ea, 0.12));
  scene.add(new HemisphereLight(0xfff1dc, 0xd8cfc4, 0.72));
  const key = new DirectionalLight(0xffe2b8, 1.55);
  key.position.set(-2.4, 4.2, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -3.2;
  key.shadow.camera.right = 3.2;
  key.shadow.camera.top = 3.2;
  key.shadow.camera.bottom = -3.2;
  key.shadow.radius = 3.5;
  key.shadow.bias = -0.0008;
  scene.add(key);
  const fill = new DirectionalLight(0xf0e6d8, 0.78);
  fill.position.set(2.8, 2.4, 2.2);
  scene.add(fill);
  const panFill = new DirectionalLight(0xffe8cc, 1.55);
  panFill.position.set(0.1, 2.2, 4.1);
  scene.add(panFill);
  const rim = new DirectionalLight(0xfff4e4, 0.62);
  rim.position.set(-1.6, 1.8, -2.2);
  scene.add(rim);
  const camFill = new DirectionalLight(0xfff6ea, 0.48);
  camFill.position.set(0.4, 1.6, 4.6);
  scene.add(camFill);
  const broiler = new PointLight(0xffb060, 0, 7, 1.6);
  broiler.position.set(0.1, 2.6, 0.15);
  scene.add(broiler);

  const steamTex = bakeSteamTexture(64);
  const shadowTex = bakeShadowTexture(256);
  const shadow = new Mesh(
    new PlaneGeometry(4.4, 4.4),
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
    new ShadowMaterial({ opacity: 0.14 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.0;
  ground.receiveShadow = true;
  scene.add(ground);

  const maps = {
    steam: steamTex,
    shadow: shadowTex,
    plate: bakePlateMaps(128),
  };

  await yieldMain();
  maps.roti = await bakeRotiMaps(80);
  maps.masala = await bakeMasalaMaps(96);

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
    rotating: false,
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
    booted: false,
    steamUntil: 0,
    pendingCrack: false,
  };

  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const bounds = new Box3();
  const center = new Vector3();
  const size = new Vector3();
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

  function busy() {
    if (reducedMotion) return false;
    if (Math.abs(state.explodeTarget - state.explode) > 0.001) return true;
    if (state.broiling) return true;
    if (state.crackTime >= 0) return true;
    if (state.dish === 'lasagna' && performance.now() < state.steamUntil) return true;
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
      maps.tomato = await bakeTomatoMaps(96);
      maps.iron = await bakeIronMaps(96);
      maps.bean = bakeBeanMaps(64);
      maps.yolk = bakeYolkMaps(64);
      maps.white = bakeWhiteMaps(96);
      shakshuka = await buildShakshuka(maps);
      shakshuka.root.visible = state.dish === 'shakshuka';
      scene.add(shakshuka.root);
      await yieldMain();
      await renderer.compileAsync(scene, camera);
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
    if (state.crackTime >= 0 || state.broiling) return;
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

  function frameCamera() {
    const dish = currentDish();
    if (!dish) return;
    dish.root.updateWorldMatrix(true, true);
    bounds.setFromObject(dish.root);
    if (state.dish === 'shakshuka') {
      if (state.crackTime >= 0) bounds.max.y = Math.max(bounds.max.y, 1.38);
      bounds.min.x = Math.min(bounds.min.x, -1.75);
      bounds.max.x = Math.max(bounds.max.x, 2.4);
    } else {
      bounds.min.x = Math.min(bounds.min.x, -1.58);
      bounds.max.x = Math.max(bounds.max.x, 1.58);
    }
    bounds.max.y = Math.max(bounds.max.y, 0.32 + state.explode * 1.4);
    bounds.getCenter(center);
    bounds.getSize(size);
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = Math.max(0.4, camera.aspect);
    const fitH = (size.y * 0.56 + 0.14) / Math.tan(fov / 2);
    const fitW = (Math.max(size.x, size.z) * 0.52) / (Math.tan(fov / 2) * aspect);
    const dist = Math.max(fitH, fitW, 2.05) * 1.02;
    camera.position.set(center.x + dist * 0.24, center.y + dist * 0.38, center.z + dist * 0.9);
    camera.lookAt(center.x, center.y * 0.5 + 0.06, center.z);
    camera.updateProjectionMatrix();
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
      lasagna.setBroil(0, state.elapsed);
      if (reducedMotion) {
        state.broil = 1;
        state.broilTarget = 1;
        lasagna.setBroil(1, 0);
        broiler.intensity = 0.35;
        state.steamUntil = 0;
      } else {
        state.broiling = true;
        state.broilStart = performance.now();
        state.steamUntil = 0;
      }
      syncSignatureLabel();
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
      }
    }

    lasagna.setExplode(state.explode);
    if (shakshuka) shakshuka.setExplode(state.explode);

    if (state.broiling || state.broil !== lasagna._lastBroil) {
      lasagna.setBroil(state.broil, state.elapsed);
      lasagna._lastBroil = state.broil;
    } else if (state.broil > 0.72 && performance.now() < state.steamUntil) {
      lasagna.setBroil(state.broil, state.elapsed);
    } else if (state.broil > 0.72) {
      lasagna.setBroil(state.broil, 0);
    }

    if (state.broiling) {
      const pulse = 0.55 + 0.45 * Math.sin(state.elapsed * 7.5);
      broiler.intensity = 1.4 * pulse * Math.min(1, state.broil * 1.4);
    } else {
      broiler.intensity = state.broil > 0.5 ? 0.22 : 0;
    }

    frameCamera();

    if (state.crackTime >= 0 && shakshuka) {
      state.crackTime = (performance.now() - state.crackStart) / 1000;
      const done = shakshuka.applyCrack(state.crackTime, reducedMotion);
      if (done) {
        state.crackTime = -1;
        state.eggsDone = true;
        shakshuka.setEggsPlated();
        syncSignatureLabel();
        if (live) live.textContent = 'Eggs settled in the sauce.';
      }
    }

    if (shakshuka && state.dish === 'shakshuka') {
      shakshuka.tickAmbient(state.elapsed, true);
    }
    renderer.render(scene, camera);
    canvas.dataset.ready = '1';
    canvas.dataset.calls = String(renderer.info.render.calls);
    canvas.dataset.triangles = String(renderer.info.render.triangles);
    state.dirty = false;

    if (!state.booted) {
      state.booted = true;
      const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 180));
      idle(async () => {
        if (disposed) return;
        applyEnvironment();
        renderer.shadowMap.enabled = true;
        key.castShadow = true;
        state.dirty = true;
        requestDraw();
        await yieldMain();
        if (disposed) return;
        await renderer.compileAsync(scene, camera);
        await yieldMain();
        if (!disposed) ensureShakshuka();
      });
    }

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
  lasagna.setBroil(0, 0);
  lasagna._lastBroil = 0;
  signatureBtn && (signatureBtn.textContent = 'Broil the paneer');
  resize();
  requestDraw();

  root._cookingDispose = disposeAll;
}
