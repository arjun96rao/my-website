import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  AmbientLight,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  Raycaster,
  Vector2,
  Vector3,
  SRGBColorSpace,
  NeutralToneMapping,
} from 'three';
import {
  bakeRotiMaps,
  bakeMasalaMaps,
  bakeTomatoMaps,
  bakePaneerMaps,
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
import { clamp } from './noise.js';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function mountCooking(root) {
  const canvas = root.querySelector('[data-stage]');
  const fallback = root.querySelector('[data-fallback]');
  const callout = root.querySelector('[data-callout]');
  const explodeBtn = root.querySelector('[data-explode]');
  const explodeRange = root.querySelector('[data-explode-range]');
  const signatureBtn = root.querySelector('[data-signature]');
  const dishButtons = [...root.querySelectorAll('[data-dish]')];
  const live = root.querySelector('[data-live]');

  if (!canvas) return;

  if (!webglAvailable()) {
    canvas.hidden = true;
    if (fallback) fallback.hidden = false;
    root.querySelectorAll('button, input').forEach((el) => {
      el.disabled = true;
    });
    return;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const maps = {
    roti: bakeRotiMaps(512),
    masala: bakeMasalaMaps(512),
    tomato: bakeTomatoMaps(512),
    paneerRaw: bakePaneerMaps(256, false),
    paneerBroil: bakePaneerMaps(256, true),
    iron: bakeIronMaps(256),
    plate: bakePlateMaps(256),
    bean: bakeBeanMaps(128),
    yolk: bakeYolkMaps(128),
    white: bakeWhiteMaps(256),
    shadow: bakeShadowTexture(256),
    steam: bakeSteamTexture(128),
  };

  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 40);

  scene.add(new AmbientLight(0xffffff, 0.28));
  scene.add(new HemisphereLight(0xfff4e6, 0xcfc6ba, 0.55));
  const key = new DirectionalLight(0xfff1dc, 1.55);
  key.position.set(-2.6, 3.6, 2.8);
  scene.add(key);
  const fill = new DirectionalLight(0xe7eef8, 0.38);
  fill.position.set(2.6, 1.6, 1.4);
  scene.add(fill);
  const rim = new DirectionalLight(0xffffff, 0.42);
  rim.position.set(0.2, 2.0, -3.1);
  scene.add(rim);

  const shadow = new Mesh(
    new PlaneGeometry(4.6, 4.6),
    new MeshBasicMaterial({
      map: maps.shadow,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  scene.add(shadow);

  const lasagna = buildLasagna(maps);
  const shakshuka = buildShakshuka(maps);
  scene.add(lasagna.root, shakshuka.root);

  const state = {
    dish: 'lasagna',
    explode: 0,
    explodeTarget: 0,
    broil: 0,
    broilTarget: 0,
    crackTime: -1,
    eggsDone: false,
    layerIndex: -1,
    running: true,
    visible: true,
    dragging: false,
    lastY: 0,
    width: 1,
    height: 1,
  };

  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const projected = new Vector3();
  let raf = 0;
  let lastTs = 0;
  let elapsed = 0;

  function currentDish() {
    return state.dish === 'lasagna' ? lasagna : shakshuka;
  }

  function setDish(id) {
    state.dish = id;
    lasagna.root.visible = id === 'lasagna';
    shakshuka.root.visible = id === 'shakshuka';
    dishButtons.forEach((btn) => {
      const on = btn.dataset.dish === id;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    signatureBtn.textContent = id === 'lasagna'
      ? (state.broilTarget > 0.5 ? 'Broil again' : 'Broil the paneer')
      : (state.eggsDone ? 'Crack again' : 'Crack the eggs');
    canvas.setAttribute(
      'aria-label',
      id === 'lasagna'
        ? 'Paneer butter masala lasagna. Drag or use arrow keys to lift the layers. Hover or focus a layer for its name.'
        : 'Rajma shakshuka in a cast iron skillet. Drag or use arrow keys to lift the layers. Hover or focus a layer for its name.',
    );
    hideCallout();
    shadow.scale.setScalar(id === 'lasagna' ? 1 : 1.18);
  }

  function setExplodeTarget(v) {
    state.explodeTarget = clamp(v, 0, 1);
    explodeRange.value = String(Math.round(state.explodeTarget * 100));
    const exploded = state.explodeTarget > 0.5;
    explodeBtn.setAttribute('aria-pressed', exploded ? 'true' : 'false');
    explodeBtn.textContent = exploded ? 'Plate the dish' : 'Lift the layers';
  }

  function hideCallout() {
    callout.hidden = true;
    state.layerIndex = -1;
  }

  function showCallout(layer, clientX, clientY) {
    if (!layer || !layer.userData.layer) {
      hideCallout();
      return;
    }
    const info = layer.userData.layer;
    callout.hidden = false;
    callout.textContent = `${info.name} · ${info.tradition}`;
    const rect = canvas.getBoundingClientRect();
    const x = clientX != null ? clientX - rect.left : rect.width * 0.5;
    const y = clientY != null ? clientY - rect.top : rect.height * 0.28;
    callout.style.left = `${clamp(x + 12, 8, rect.width - 8)}px`;
    callout.style.top = `${clamp(y - 18, 8, rect.height - 8)}px`;
  }

  function pickLayer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(currentDish().pickables, false);
    if (!hits.length) return null;
    return hits[0].object.userData.layerGroup || null;
  }

  function frameCamera() {
    const narrow = state.width < 560 || camera.aspect < 1.08;
    camera.position.set(
      narrow ? 0.35 : 1.35,
      (narrow ? 2.35 : 1.78) + state.explode * 0.28,
      (narrow ? 8.15 : 4.55) + state.explode * 0.95,
    );
    camera.lookAt(0.05, 0.3 + state.explode * 0.42, 0);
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
  }

  function signature() {
    if (state.dish === 'lasagna') {
      state.broilTarget = state.broilTarget > 0.5 ? 0 : 1;
      if (reducedMotion) state.broil = state.broilTarget;
      signatureBtn.textContent = state.broilTarget > 0.5 ? 'Broil again' : 'Broil the paneer';
      if (live) live.textContent = state.broilTarget > 0.5 ? 'Paneer broiled golden.' : 'Paneer returned to pale shreds.';
    } else {
      state.crackTime = 0;
      state.eggsDone = false;
      shakshuka.setEggsIdle();
      signatureBtn.textContent = 'Crack the eggs';
      if (live) live.textContent = 'Eggs cracking into the sauce.';
      if (reducedMotion) {
        shakshuka.setEggsPlated();
        state.crackTime = -1;
        state.eggsDone = true;
        signatureBtn.textContent = 'Crack again';
        if (live) live.textContent = 'Eggs settled in the sauce.';
      }
    }
  }

  explodeBtn.addEventListener('click', () => {
    setExplodeTarget(state.explodeTarget > 0.5 ? 0 : 1);
  });
  explodeRange.addEventListener('input', () => {
    setExplodeTarget(Number(explodeRange.value) / 100);
  });
  signatureBtn.addEventListener('click', signature);

  dishButtons.forEach((btn) => {
    btn.addEventListener('click', () => setDish(btn.dataset.dish));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = state.dish === 'lasagna' ? 'shakshuka' : 'lasagna';
        setDish(next);
        dishButtons.find((b) => b.dataset.dish === next)?.focus();
      }
    });
  });

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    state.dragging = true;
    state.lastY = e.clientY;
    canvas.focus();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state.dragging) {
      const dy = state.lastY - e.clientY;
      state.lastY = e.clientY;
      setExplodeTarget(state.explodeTarget + dy / 180);
      if (reducedMotion) state.explode = state.explodeTarget;
    } else if (e.pointerType !== 'touch') {
      const layer = pickLayer(e.clientX, e.clientY);
      if (layer) showCallout(layer, e.clientX, e.clientY);
      else hideCallout();
    }
  });
  canvas.addEventListener('pointerup', () => {
    state.dragging = false;
  });
  canvas.addEventListener('pointerleave', () => {
    if (!state.dragging) hideCallout();
  });
  canvas.addEventListener('keydown', (e) => {
    const dish = currentDish();
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      setExplodeTarget(state.explodeTarget + 0.08);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setExplodeTarget(state.explodeTarget - 0.08);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setExplodeTarget(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setExplodeTarget(1);
    } else if (e.key === ']' || e.key === 'PageDown') {
      e.preventDefault();
      state.layerIndex = (state.layerIndex + 1) % dish.layers.length;
      const layer = dish.layers[state.layerIndex];
      layer.updateWorldMatrix(true, false);
      projected.setFromMatrixPosition(layer.matrixWorld).project(camera);
      const rect = canvas.getBoundingClientRect();
      showCallout(
        layer,
        rect.left + (projected.x * 0.5 + 0.5) * rect.width,
        rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
      );
    } else if (e.key === '[' || e.key === 'PageUp') {
      e.preventDefault();
      state.layerIndex = (state.layerIndex - 1 + dish.layers.length) % dish.layers.length;
      const layer = dish.layers[state.layerIndex];
      layer.updateWorldMatrix(true, false);
      projected.setFromMatrixPosition(layer.matrixWorld).project(camera);
      const rect = canvas.getBoundingClientRect();
      showCallout(
        layer,
        rect.left + (projected.x * 0.5 + 0.5) * rect.width,
        rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
      );
    }
  });

  const io = new IntersectionObserver(
    (entries) => {
      state.visible = entries.some((en) => en.isIntersecting);
    },
    { threshold: 0.05 },
  );
  io.observe(canvas);

  function onVis() {
    state.running = document.visibilityState !== 'hidden';
  }
  document.addEventListener('visibilitychange', onVis);

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    if (!state.running || !state.visible) {
      lastTs = ts;
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;

    if (reducedMotion) {
      state.explode = state.explodeTarget;
      state.broil = state.broilTarget;
    } else {
      state.explode += (state.explodeTarget - state.explode) * (1 - Math.exp(-dt * 8));
      state.broil += (state.broilTarget - state.broil) * (1 - Math.exp(-dt * 3.2));
    }

    lasagna.setExplode(state.explode);
    shakshuka.setExplode(state.explode);
    lasagna.setBroil(state.broil);
    frameCamera();

    if (state.crackTime >= 0) {
      state.crackTime += dt;
      const done = shakshuka.applyCrack(state.crackTime, reducedMotion);
      if (done) {
        state.crackTime = -1;
        state.eggsDone = true;
        shakshuka.setEggsPlated();
        signatureBtn.textContent = 'Crack again';
        if (live) live.textContent = 'Eggs settled in the sauce.';
      }
    }

    shakshuka.tickAmbient(elapsed, reducedMotion);
    renderer.render(scene, camera);
  }

  setDish('lasagna');
  setExplodeTarget(0);
  lasagna.setBroil(0);
  shakshuka.setEggsPlated();
  state.eggsDone = true;
  signatureBtn.textContent = 'Broil the paneer';
  resize();
  raf = requestAnimationFrame(frame);

  root._cookingDispose = () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    lasagna.materials.forEach((m) => m.dispose());
    shakshuka.materials.forEach((m) => m.dispose());
    shadow.geometry.dispose();
    shadow.material.dispose();
    Object.values(maps).forEach((bundle) => {
      if (bundle && bundle.isTexture) bundle.dispose();
      else disposeMaps(bundle);
    });
    renderer.dispose();
  };
}
