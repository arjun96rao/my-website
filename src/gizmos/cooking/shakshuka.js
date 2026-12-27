import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  InstancedMesh,
  Object3D,
  Sprite,
  SpriteMaterial,
  DoubleSide,
} from 'three';
import { mulberry32, clamp, yieldMain } from './noise.js';
import {
  skilletGeometry,
  skilletHandleGeometry,
  skilletSauceGeometry,
  kidneyGeometry,
  eggWhiteGeometry,
  yolkGeometry,
  shellHalfGeometry,
  chiliGeometry,
  onionGeometry,
  tomatoChunkGeometry,
  bubbleGeometry,
  rippleGeometry,
  oilDropGeometry,
  splashGeometry,
} from './geometry.js';

const dummy = new Object3D();

const HOVER = 0.35;
const OPEN = 0.18;
const FALL = 0.43;
const SPREAD = 0.9;
const SETTLE = 1.5;
const STAGGER = 0.55;
const SHELL_LEAVE = 0.4;

export async function buildShakshuka(maps) {
  const root = new Group();
  root.name = 'shakshuka';
  root.rotation.y = -0.38;
  const rand = mulberry32(91);
  const layers = [];
  const geometries = [];

  const ironMat = new MeshStandardMaterial({
    map: maps.iron.map,
    roughnessMap: maps.iron.roughnessMap,
    color: 0x3a3835,
    roughness: 0.68,
    metalness: 0.15,
  });
  const skillet = new Group();
  const panGeo = skilletGeometry();
  const handleGeo = skilletHandleGeometry();
  geometries.push(panGeo, handleGeo);
  const pan = new Mesh(panGeo, ironMat);
  const handle = new Mesh(handleGeo, ironMat);
  pan.castShadow = true;
  pan.receiveShadow = false;
  handle.castShadow = true;
  handle.receiveShadow = false;
  skillet.add(pan, handle);
  skillet.userData.layer = { id: 'skillet', name: 'Cast iron skillet', tradition: 'Shared' };
  root.add(skillet);
  layers.push(skillet);

  const sauceMat = new MeshPhysicalMaterial({
    map: maps.tomato.map,
    roughnessMap: maps.tomato.roughnessMap,
    color: 0xffffff,
    roughness: 0.26,
    metalness: 0.0,
    clearcoat: 0.62,
    clearcoatRoughness: 0.18,
    vertexColors: true,
    side: DoubleSide,
  });
  const sauce = new Group();
  const sauceGeo = skilletSauceGeometry(33, 1.53, 112);
  geometries.push(sauceGeo);
  const sauceMesh = new Mesh(sauceGeo, sauceMat);
  sauceMesh.receiveShadow = true;
  sauce.add(sauceMesh);

  const onionMat = new MeshStandardMaterial({
    color: 0xe4c48a,
    roughness: 0.5,
    transparent: true,
    opacity: 0.92,
  });
  const onionGeo = onionGeometry();
  geometries.push(onionGeo);
  const onions = new InstancedMesh(onionGeo, onionMat, 36);
  for (let i = 0; i < 36; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 1.28;
    dummy.position.set(Math.cos(a) * r, 0.078, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.4, rand() * 6, rand() * 0.4);
    dummy.scale.setScalar(0.95 + rand() * 0.7);
    dummy.updateMatrix();
    onions.setMatrixAt(i, dummy.matrix);
  }
  onions.instanceMatrix.needsUpdate = true;
  sauce.add(onions);

  const chunkMat = new MeshStandardMaterial({
    color: 0xc44532,
    roughness: 0.42,
  });
  const chunkGeo = tomatoChunkGeometry();
  geometries.push(chunkGeo);
  const chunks = new InstancedMesh(chunkGeo, chunkMat, 32);
  for (let i = 0; i < 32; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.1 + rand() * 1.26;
    dummy.position.set(Math.cos(a) * r, 0.072, Math.sin(a) * r);
    dummy.rotation.set(rand(), rand() * 6, rand());
    dummy.scale.setScalar(0.85 + rand() * 0.7);
    dummy.updateMatrix();
    chunks.setMatrixAt(i, dummy.matrix);
  }
  chunks.instanceMatrix.needsUpdate = true;
  sauce.add(chunks);
  sauce.position.y = 0.02;
  sauce.userData.layer = { id: 'sauce', name: 'Tomato and onion sauce', tradition: 'North African' };
  root.add(sauce);
  layers.push(sauce);
  await yieldMain();

  const beanMat = new MeshPhysicalMaterial({
    map: maps.bean.map,
    color: 0xd46a52,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  const beansG = new Group();
  const beanCount = 90;
  const beanGeo = kidneyGeometry();
  geometries.push(beanGeo);
  const beans = new InstancedMesh(beanGeo, beanMat, beanCount);
  beans.castShadow = true;
  for (let i = 0; i < beanCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.12 + rand() * 1.18;
    dummy.position.set(Math.cos(a) * r, 0.034 + rand() * 0.014, Math.sin(a) * r);
    dummy.rotation.set((rand() - 0.5) * 0.55, rand() * 6, (rand() - 0.5) * 0.45);
    dummy.scale.setScalar(0.078 + rand() * 0.02);
    dummy.updateMatrix();
    beans.setMatrixAt(i, dummy.matrix);
  }
  beans.instanceMatrix.needsUpdate = true;
  beansG.add(beans);
  beansG.position.y = 0.03;
  beansG.userData.layer = { id: 'rajma', name: 'Spiced rajma', tradition: 'Indian' };
  root.add(beansG);
  layers.push(beansG);
  await yieldMain();

  const tadka = new Group();
  const gheeMat = new MeshPhysicalMaterial({
    color: 0xc43314,
    roughness: 0.14,
    clearcoat: 0.85,
    transparent: true,
    opacity: 0.78,
  });
  const chiliMat = new MeshStandardMaterial({ color: 0x8e1c14, roughness: 0.42 });
  const oilGeo = oilDropGeometry();
  const chiliGeo = chiliGeometry();
  geometries.push(oilGeo, chiliGeo);
  const oils = new InstancedMesh(oilGeo, gheeMat, 22);
  for (let i = 0; i < 22; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 1.2;
    dummy.position.set(Math.cos(a) * r, 0.062, Math.sin(a) * r);
    dummy.scale.setScalar(0.022 + rand() * 0.02);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.updateMatrix();
    oils.setMatrixAt(i, dummy.matrix);
  }
  oils.instanceMatrix.needsUpdate = true;
  tadka.add(oils);
  const chilies = new InstancedMesh(chiliGeo, chiliMat, 7);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.22 + rand() * 0.9;
    dummy.position.set(Math.cos(a) * r, 0.07, Math.sin(a) * r);
    dummy.rotation.set(Math.PI / 2, rand() * 6, rand());
    dummy.scale.setScalar(0.85 + rand() * 0.3);
    dummy.updateMatrix();
    chilies.setMatrixAt(i, dummy.matrix);
  }
  chilies.instanceMatrix.needsUpdate = true;
  tadka.add(chilies);
  tadka.position.y = 0.04;
  tadka.userData.layer = { id: 'tadka', name: 'Chili-ghee tadka', tradition: 'Indian' };
  root.add(tadka);
  layers.push(tadka);

  const eggs = new Group();
  const whiteMat = new MeshPhysicalMaterial({
    map: maps.white.map,
    color: 0xfffdf8,
    roughness: 0.26,
    metalness: 0,
    transparent: true,
    opacity: 0.94,
    clearcoat: 0.34,
    clearcoatRoughness: 0.32,
    side: DoubleSide,
  });
  const yolkMat = new MeshPhysicalMaterial({
    map: maps.yolk.map,
    color: 0xffffff,
    roughness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const shellMat = new MeshStandardMaterial({
    color: 0xefe0c4,
    roughness: 0.52,
    side: DoubleSide,
  });

  const eggSlots = [
    { x: -0.5, z: 0.18, seed: 2.2, preset: true },
    { x: 0.5, z: -0.3, seed: 5.8, preset: false },
    { x: 0.02, z: 0.52, seed: 8.4, preset: false },
  ];
  const whiteGeos = eggSlots.map((slot) => {
    const geo = eggWhiteGeometry(slot.seed, 0.44);
    geometries.push(geo);
    return geo;
  });
  const yolkGeo = yolkGeometry();
  const shellGeo = shellHalfGeometry();
  geometries.push(yolkGeo, shellGeo);

  const eggViews = eggSlots.map((slot, i) => {
    const g = new Group();
    const white = new Mesh(whiteGeos[i], whiteMat.clone());
    const yolk = new Mesh(yolkGeo, yolkMat);
    yolk.position.y = 0.062;
    const shellL = new Mesh(shellGeo, shellMat);
    const shellR = new Mesh(shellGeo, shellMat);
    g.add(white, yolk, shellL, shellR);
    g.position.set(slot.x, 0.128, slot.z);
    eggs.add(g);
    return { g, white, yolk, shellL, shellR, slot };
  });

  eggs.userData.layer = { id: 'eggs', name: 'Eggs in tomato sauce', tradition: 'Middle Eastern' };
  root.add(eggs);
  layers.push(eggs);

  const bubbleMat = new MeshPhysicalMaterial({
    color: 0xc44828,
    roughness: 0.12,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.42,
  });
  const bubbleCount = 12;
  const bubbleGeo = bubbleGeometry();
  geometries.push(bubbleGeo);
  const bubbles = new InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  const bubbleMeta = [];
  for (let i = 0; i < bubbleCount; i++) {
    bubbleMeta.push({
      x: (rand() - 0.5) * 2.1,
      z: (rand() - 0.5) * 2.1,
      phase: rand() * Math.PI * 2,
      speed: 0.7 + rand() * 0.8,
      s: 0.016 + rand() * 0.014,
    });
  }
  sauce.add(bubbles);

  const splashMat = new MeshPhysicalMaterial({
    color: 0xc45030,
    roughness: 0.2,
    transparent: true,
    opacity: 0,
  });
  const splashGeo = splashGeometry();
  geometries.push(splashGeo);
  const ripples = eggSlots.map((slot) => {
    const mat = new MeshPhysicalMaterial({
      color: 0xd06038,
      roughness: 0.2,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
    });
    const rippleGeo = rippleGeometry();
    geometries.push(rippleGeo);
    const m = new Mesh(rippleGeo, mat);
    m.position.set(slot.x, 0.15, slot.z);
    m.visible = false;
    root.add(m);
    const splash = new InstancedMesh(splashGeo, splashMat.clone(), 6);
    splash.visible = false;
    splash.position.set(slot.x, 0.15, slot.z);
    root.add(splash);
    return { ripple: m, splash };
  });

  const steamMat = new SpriteMaterial({
    map: maps.steam,
    transparent: true,
    depthWrite: false,
    opacity: 0.28,
  });
  const steam = [];
  for (let i = 0; i < 6; i++) {
    const sp = new Sprite(steamMat.clone());
    sp.scale.set(0.26, 0.4, 1);
    sp.position.set((rand() - 0.5) * 1.1, 0.42, (rand() - 0.5) * 1.1);
    sp.userData.phase = rand();
    root.add(sp);
    steam.push(sp);
  }

  const platedY = layers.map((l) => l.position.y);
  const explodeGap = [0, 0.22, 0.46, 0.7, 1.02];

  function setExplode(t) {
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.y = platedY[i] + explodeGap[i] * t;
    }
    ripples.forEach((r) => {
      r.ripple.position.y = 0.15 + explodeGap[1] * t;
      r.splash.position.y = 0.15 + explodeGap[1] * t;
    });
  }

  function placeEgg(e, plated) {
    e.g.visible = plated;
    e.g.position.set(e.slot.x, 0.128, e.slot.z);
    e.white.scale.set(1, 1, 1);
    e.white.position.set(0, 0, 0);
    e.white.material.opacity = 0.97;
    e.white.material.roughness = 0.3;
    e.yolk.scale.set(1, 1, 1);
    e.yolk.position.set(0, 0.062, 0);
    e.shellL.visible = false;
    e.shellR.visible = false;
    e.shellL.scale.setScalar(1);
    e.shellR.scale.setScalar(1);
  }

  function setEggsIdle() {
    eggViews.forEach((e) => placeEgg(e, e.slot.preset));
    ripples.forEach((r) => {
      r.ripple.visible = false;
      r.ripple.material.opacity = 0;
      r.splash.visible = false;
    });
  }

  function setEggsPlated() {
    eggViews.forEach((e) => placeEgg(e, true));
    ripples.forEach((r) => {
      r.ripple.visible = false;
      r.splash.visible = false;
    });
  }

  function applyCrack(time, reduced) {
    if (reduced) {
      if (time <= 0) setEggsIdle();
      else setEggsPlated();
      return time >= 0.01;
    }

    const fresh = eggViews.filter((e) => !e.slot.preset);
    eggViews.forEach((e) => {
      if (e.slot.preset) placeEgg(e, true);
    });

    fresh.forEach((e, idx) => {
      const t = time - idx * STAGGER;
      const rip = ripples[eggSlots.indexOf(e.slot)];
      if (t < 0) {
        e.g.visible = false;
        return;
      }
      e.g.visible = true;
      e.g.position.set(e.slot.x, 0.128, e.slot.z);
      const hoverY = 1.18;
      const tap = t < HOVER ? Math.sin((t / HOVER) * Math.PI * 2) * 0.035 : 0;

      if (t < HOVER) {
        const k = t / HOVER;
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.09, hoverY + tap, 0.01);
        e.shellR.position.set(0.09, hoverY + tap, -0.01);
        e.shellL.rotation.set(0.2, 0.8, 0.85);
        e.shellR.rotation.set(0.2, -0.8, -0.85);
        e.shellL.scale.setScalar(1.15);
        e.shellR.scale.setScalar(1.15);
        e.white.scale.setScalar(0.22);
        e.yolk.scale.setScalar(0.4);
        e.white.position.y = hoverY - 0.04 + tap;
        e.yolk.position.y = hoverY - 0.01 + tap;
        e.white.material.opacity = 0.35;
        void k;
      } else if (t < HOVER + OPEN) {
        const k = (t - HOVER) / OPEN;
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.03 - k * 0.12, hoverY, 0);
        e.shellR.position.set(0.03 + k * 0.12, hoverY, 0);
        e.shellL.rotation.z = 0.2 + k * 0.9;
        e.shellR.rotation.z = -0.2 - k * 0.9;
        e.white.scale.setScalar(0.28);
        e.yolk.scale.setScalar(0.62);
        e.white.position.y = hoverY - 0.08;
        e.yolk.position.y = hoverY - 0.04;
        e.white.material.opacity = 0.4;
      } else if (t < HOVER + OPEN + FALL) {
        const u = (t - HOVER - OPEN) / FALL;
        const y = hoverY * (1 - u * u);
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.16, hoverY + 0.04, 0.05);
        e.shellR.position.set(0.16, hoverY + 0.02, -0.04);
        e.shellL.rotation.z = 1.1;
        e.shellR.rotation.z = -1.05;
        e.white.position.y = y;
        e.yolk.position.y = y + 0.04;
        e.white.scale.set(0.55 + u * 0.12, 0.85, 0.55 + u * 0.12);
        e.yolk.scale.setScalar(0.86);
        e.white.material.opacity = 0.72;
      } else {
        const land = t - HOVER - OPEN - FALL;
        const spread = clamp(land / SPREAD, 0, 1);
        const set = clamp(land / SETTLE, 0, 1);
        const squash = Math.exp(-6 * land) * Math.cos(20 * land);
        e.white.position.y = 0;
        e.yolk.position.y = 0.062 + squash * 0.03;
        e.yolk.scale.set(1 + squash * 0.18, 1 - squash * 0.22, 1 + squash * 0.18);
        const ws = 0.28 + spread * 0.72;
        e.white.scale.set(ws, 0.7 + spread * 0.3, ws);
        e.white.material.opacity = 0.38 + set * 0.59;
        e.white.material.roughness = 0.22 + set * 0.14;
        const leave = clamp(land / SHELL_LEAVE, 0, 1);
        e.shellL.position.set(-0.18 - leave * 0.08, 0.2 + leave * 0.55, 0.08);
        e.shellR.position.set(0.18 + leave * 0.08, 0.18 + leave * 0.58, -0.06);
        e.shellL.visible = leave < 1;
        e.shellR.visible = leave < 1;
        if (rip) {
          rip.ripple.visible = spread < 1;
          const rs = 0.18 + spread * 0.7;
          rip.ripple.scale.set(rs, 1, rs);
          rip.ripple.material.opacity = (1 - spread) * 0.4;
          rip.splash.visible = land < 0.35;
          if (rip.splash.visible) {
            for (let s = 0; s < 6; s++) {
              const a = (s / 6) * Math.PI * 2;
              const dist = 0.08 + land * 0.55;
              dummy.position.set(Math.cos(a) * dist, 0.04 + Math.sin(land * 12) * 0.05, Math.sin(a) * dist);
              dummy.scale.setScalar(0.018 * (1 - land / 0.35));
              dummy.rotation.set(0, 0, 0);
              dummy.updateMatrix();
              rip.splash.setMatrixAt(s, dummy.matrix);
            }
            rip.splash.instanceMatrix.needsUpdate = true;
            rip.splash.material.opacity = (1 - land / 0.35) * 0.55;
          }
        }
      }
    });

    const lastStart = (fresh.length - 1) * STAGGER;
    return time >= lastStart + HOVER + OPEN + FALL + SETTLE;
  }

  function tickAmbient(t, reduced) {
    if (reduced) {
      bubbles.visible = false;
      steam.forEach((sp) => {
        sp.visible = false;
      });
      return;
    }
    bubbles.visible = true;
    for (let i = 0; i < bubbleCount; i++) {
      const m = bubbleMeta[i];
      const pulse = 0.55 + 0.45 * Math.sin(t * m.speed + m.phase);
      dummy.position.set(m.x, 0.055 + pulse * 0.01, m.z);
      dummy.scale.setScalar(m.s * pulse);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
    steam.forEach((sp) => {
      sp.visible = true;
      const p = (t * 0.12 + sp.userData.phase) % 1;
      sp.position.y = 0.34 + p * 0.5;
      sp.material.opacity = 0.22 * (1 - p);
      sp.scale.set(0.2 + p * 0.18, 0.32 + p * 0.2, 1);
    });
  }

  setEggsIdle();

  const pickables = [];
  layers.forEach((layer) => {
    layer.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.layerGroup = layer;
        pickables.push(obj);
      }
    });
  });

  function dispose() {
    geometries.forEach((g) => g.dispose());
    beans.dispose();
    onions.dispose();
    chunks.dispose();
    oils.dispose();
    chilies.dispose();
    bubbles.dispose();
    eggViews.forEach((e) => e.white.material.dispose());
    ripples.forEach((r) => {
      r.ripple.material.dispose();
      r.splash.material.dispose();
      r.splash.dispose();
    });
    steam.forEach((sp) => sp.material.dispose());
  }

  return {
    root,
    layers,
    pickables,
    setExplode,
    setEggsIdle,
    setEggsPlated,
    applyCrack,
    tickAmbient,
    dispose,
    materials: [
      ironMat,
      sauceMat,
      onionMat,
      chunkMat,
      beanMat,
      gheeMat,
      chiliMat,
      whiteMat,
      yolkMat,
      shellMat,
      bubbleMat,
      steamMat,
    ],
  };
}
