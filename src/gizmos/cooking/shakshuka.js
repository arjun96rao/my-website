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
  FrontSide,
} from 'three';
import { mulberry32, clamp, yieldMain } from './noise.js';
import {
  skilletGeometry,
  skilletHandleGeometry,
  skilletSauceGeometry,
  kidneyGeometry,
  eggWhiteGeometry,
  yolkGeometry,
  eggBlobGeometry,
  eggWholeGeometry,
  shellHalfGeometry,
  chiliGeometry,
  tomatoChunkGeometry,
  onionDiceGeometry,
  bubbleGeometry,
  rippleGeometry,
  oilDropGeometry,
  splashGeometry,
  SKILLET_SAUCE_LEVEL,
} from './geometry.js';

const dummy = new Object3D();

const SAUCE = SKILLET_SAUCE_LEVEL;
const CHUNK_Y = SAUCE + 0.002;
const ONION_Y = SAUCE + 0.014;
const BEAN_Y = SAUCE - 0.062;
const GHEE_Y = SAUCE + 0.006;
const CHILI_Y = SAUCE + 0.008;
const EGG_Y = SAUCE + 0.018;
const RIPPLE_Y = SAUCE + 0.016;
const BUBBLE_Y = SAUCE + 0.004;
const STEAM_Y = SAUCE + 0.18;
const EGG_WELLS = [
  [-0.58, -0.12],
  [0.55, -0.42],
  [0.05, 0.62],
];
const WELL_R2 = 0.46 * 0.46;

const HOVER = 0.72;
const OPEN = 0.22;
const FALL = 0.55;
const SPREAD = 0.9;
const SETTLE = 1.5;
const STAGGER = 0.55;
const SHELL_LEAVE = 0.28;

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
    color: 0x5c5046,
    roughness: 0.46,
    metalness: 0.38,
  });
  const skillet = new Group();
  const panGeo = skilletGeometry();
  const handleGeo = skilletHandleGeometry();
  geometries.push(panGeo, handleGeo);
  const pan = new Mesh(panGeo, ironMat);
  const handle = new Mesh(handleGeo, ironMat);
  pan.castShadow = false;
  pan.receiveShadow = true;
  handle.castShadow = false;
  skillet.add(pan, handle);
  skillet.userData.layer = { id: 'skillet', name: 'Cast iron skillet', tradition: 'Shared' };
  root.add(skillet);
  layers.push(skillet);

  const sauceMat = new MeshStandardMaterial({
    map: maps.tomato.map,
    roughnessMap: maps.tomato.roughnessMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    side: FrontSide,
  });
  const sauce = new Group();
  const sauceGeo = skilletSauceGeometry(33, 1.55, 96);
  geometries.push(sauceGeo);
  const sauceMesh = new Mesh(sauceGeo, sauceMat);
  sauceMesh.receiveShadow = false;
  sauce.add(sauceMesh);

  const chunkMat = new MeshStandardMaterial({
    color: 0xc44828,
    roughness: 0.42,
  });
  const chunkGeo = tomatoChunkGeometry();
  geometries.push(chunkGeo);
  const chunks = new InstancedMesh(chunkGeo, chunkMat, 36);
  for (let i = 0; i < 36; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.12 + rand() * 1.18;
    dummy.position.set(Math.cos(a) * r, CHUNK_Y, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.5, rand() * 6, rand() * 0.4);
    dummy.scale.set(0.78 + rand() * 0.28, 0.42 + rand() * 0.12, 0.74 + rand() * 0.24);
    dummy.updateMatrix();
    chunks.setMatrixAt(i, dummy.matrix);
  }
  chunks.instanceMatrix.needsUpdate = true;
  sauce.add(chunks);

  const onionMat = new MeshStandardMaterial({
    color: 0xf4ead4,
    roughness: 0.28,
    metalness: 0,
    transparent: true,
    opacity: 0.7,
  });
  const onionGeo = onionDiceGeometry();
  geometries.push(onionGeo);
  const onions = new InstancedMesh(onionGeo, onionMat, 36);
  for (let i = 0; i < 36; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.16 + rand() * 1.12;
    dummy.position.set(Math.cos(a) * r, ONION_Y, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.4, rand() * 6, rand() * 0.3);
    dummy.scale.set(0.062 + rand() * 0.018, 0.034 + rand() * 0.01, 0.058 + rand() * 0.016);
    dummy.updateMatrix();
    onions.setMatrixAt(i, dummy.matrix);
  }
  onions.instanceMatrix.needsUpdate = true;
  sauce.add(onions);
  sauce.position.y = 0.0;
  sauce.userData.layer = { id: 'sauce', name: 'Tomato and onion sauce', tradition: 'North African' };
  root.add(sauce);
  layers.push(sauce);
  await yieldMain();

  const beanMat = new MeshPhysicalMaterial({
    map: maps.bean.map,
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
  });
  const beansG = new Group();
  const beanCount = 90;
  const beanGeo = kidneyGeometry();
  geometries.push(beanGeo);
  const beans = new InstancedMesh(beanGeo, beanMat, beanCount);
  beans.castShadow = false;
  const placed = [];
  let guard = 0;
  while (placed.length < beanCount && guard < 8000) {
    guard += 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 1.28;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    let inWell = false;
    for (let w = 0; w < EGG_WELLS.length; w++) {
      const dxw = x - EGG_WELLS[w][0];
      const dzw = z - EGG_WELLS[w][1];
      if (dxw * dxw + dzw * dzw < WELL_R2) {
        inWell = true;
        break;
      }
    }
    if (inWell) continue;
    let ok = true;
    for (let p = 0; p < placed.length; p++) {
      const dx = x - placed[p][0];
      const dz = z - placed[p][1];
      if (dx * dx + dz * dz < 0.028) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    placed.push([x, z]);
    dummy.position.set(x, BEAN_Y + rand() * 0.005, z);
    dummy.rotation.set((rand() - 0.5) * 0.42, rand() * 6, (rand() - 0.5) * 0.34);
    dummy.scale.setScalar(0.158 + rand() * 0.016);
    dummy.updateMatrix();
    beans.setMatrixAt(placed.length - 1, dummy.matrix);
  }
  while (placed.length < beanCount) {
    const a = rand() * Math.PI * 2;
    const r = 0.92 + rand() * 0.28;
    dummy.position.set(Math.cos(a) * r, BEAN_Y, Math.sin(a) * r);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.scale.setScalar(0.16);
    dummy.updateMatrix();
    beans.setMatrixAt(placed.length, dummy.matrix);
    placed.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  beans.instanceMatrix.needsUpdate = true;
  beansG.add(beans);
  beansG.position.y = 0.0;
  beansG.userData.layer = { id: 'rajma', name: 'Spiced rajma', tradition: 'Indian' };
  root.add(beansG);
  layers.push(beansG);
  await yieldMain();

  const tadka = new Group();
  const gheeMat = new MeshPhysicalMaterial({
    color: 0xa83216,
    roughness: 0.16,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.72,
  });
  const chiliMat = new MeshStandardMaterial({ color: 0x7a1812, roughness: 0.42 });
  const oilGeo = oilDropGeometry();
  const chiliGeo = chiliGeometry();
  geometries.push(oilGeo, chiliGeo);
  const oils = new InstancedMesh(oilGeo, gheeMat, 18);
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 1.12;
    dummy.position.set(Math.cos(a) * r, GHEE_Y, Math.sin(a) * r);
    dummy.scale.setScalar(0.02 + rand() * 0.016);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.updateMatrix();
    oils.setMatrixAt(i, dummy.matrix);
  }
  oils.instanceMatrix.needsUpdate = true;
  tadka.add(oils);
  const chilies = new InstancedMesh(chiliGeo, chiliMat, 7);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.22 + rand() * 0.82;
    dummy.position.set(Math.cos(a) * r, CHILI_Y, Math.sin(a) * r);
    dummy.rotation.set(Math.PI / 2, rand() * 6, rand());
    dummy.scale.setScalar(0.85 + rand() * 0.3);
    dummy.updateMatrix();
    chilies.setMatrixAt(i, dummy.matrix);
  }
  chilies.instanceMatrix.needsUpdate = true;
  tadka.add(chilies);
  tadka.position.y = 0.0;
  tadka.userData.layer = { id: 'tadka', name: 'Chili-ghee tadka', tradition: 'Indian' };
  root.add(tadka);
  layers.push(tadka);

  const eggs = new Group();
  const whiteMat = new MeshPhysicalMaterial({
    map: maps.white.map,
    color: 0xfff6ea,
    roughness: 0.38,
    metalness: 0,
    transparent: false,
    opacity: 1,
    clearcoat: 0.08,
    clearcoatRoughness: 0.62,
    side: FrontSide,
    depthWrite: true,
  });
  const yolkMat = new MeshPhysicalMaterial({
    map: maps.yolk.map,
    color: 0xffffff,
    roughness: 0.15,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
  });
  const shellMat = new MeshStandardMaterial({
    map: maps.shell.map,
    color: 0xffffff,
    roughness: 0.58,
    side: DoubleSide,
  });
  const blobMat = new MeshPhysicalMaterial({
    color: 0xfff8f0,
    roughness: 0.18,
    transparent: true,
    opacity: 0.34,
    clearcoat: 0.28,
    depthWrite: false,
  });

  const eggSlots = [
    { x: -0.58, z: -0.12, seed: 2.2, preset: true },
    { x: 0.55, z: -0.42, seed: 5.8, preset: false },
    { x: 0.05, z: 0.62, seed: 8.4, preset: false },
  ];
  const whiteGeos = eggSlots.map((slot) => {
    const geo = eggWhiteGeometry(slot.seed, 0.39);
    geometries.push(geo);
    return geo;
  });
  const yolkGeo = yolkGeometry();
  const blobGeo = eggBlobGeometry();
  const wholeGeo = eggWholeGeometry();
  const shellLGeo = shellHalfGeometry(1, 2.4);
  const shellRGeo = shellHalfGeometry(-1, 2.4);
  geometries.push(yolkGeo, blobGeo, wholeGeo, shellLGeo, shellRGeo);

  const eggViews = eggSlots.map((slot, i) => {
    const g = new Group();
    const white = new Mesh(whiteGeos[i], whiteMat.clone());
    const yolk = new Mesh(yolkGeo, yolkMat);
    yolk.position.y = 0.07;
    yolk.scale.set(1, 1, 1);
    const blob = new Mesh(blobGeo, blobMat);
    blob.visible = false;
    const whole = new Mesh(wholeGeo, shellMat);
    whole.visible = false;
    const shellL = new Mesh(shellLGeo, shellMat);
    const shellR = new Mesh(shellRGeo, shellMat);
    g.add(white, yolk, blob, whole, shellL, shellR);
    g.position.set(slot.x, EGG_Y, slot.z);
    eggs.add(g);
    return { g, white, yolk, blob, whole, shellL, shellR, slot };
  });

  eggs.userData.layer = { id: 'eggs', name: 'Eggs in tomato sauce', tradition: 'Middle Eastern' };
  root.add(eggs);
  layers.push(eggs);

  const bubbleMat = new MeshPhysicalMaterial({
    color: 0x9a341c,
    roughness: 0.14,
    clearcoat: 0.75,
    transparent: true,
    opacity: 0.4,
  });
  const bubbleCount = 12;
  const bubbleGeo = bubbleGeometry();
  geometries.push(bubbleGeo);
  const bubbles = new InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  const bubbleMeta = [];
  for (let i = 0; i < bubbleCount; i++) {
    bubbleMeta.push({
      x: (rand() - 0.5) * 1.9,
      z: (rand() - 0.5) * 1.9,
      phase: rand() * Math.PI * 2,
      speed: 0.7 + rand() * 0.8,
      s: 0.016 + rand() * 0.014,
    });
  }
  sauce.add(bubbles);

  const splashMat = new MeshPhysicalMaterial({
    color: 0x9a3820,
    roughness: 0.22,
    transparent: true,
    opacity: 0,
  });
  const splashGeo = splashGeometry();
  geometries.push(splashGeo);
  const ripples = eggSlots.map((slot) => {
    const mat = new MeshPhysicalMaterial({
      color: 0xb04428,
      roughness: 0.22,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
    });
    const rippleGeo = rippleGeometry();
    geometries.push(rippleGeo);
    const m = new Mesh(rippleGeo, mat);
    m.position.set(slot.x, RIPPLE_Y, slot.z);
    m.visible = false;
    root.add(m);
    const splash = new InstancedMesh(splashGeo, splashMat.clone(), 6);
    splash.visible = false;
    splash.position.set(slot.x, RIPPLE_Y, slot.z);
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
    sp.position.set((rand() - 0.5) * 1.1, STEAM_Y, (rand() - 0.5) * 1.1);
    sp.userData.phase = rand();
    root.add(sp);
    steam.push(sp);
  }

  const platedY = layers.map((l) => l.position.y);
  const explodeGap = [0, 0.2, 0.42, 0.64, 0.92];

  function setExplode(t) {
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.y = platedY[i] + explodeGap[i] * t;
    }
    ripples.forEach((r) => {
      r.ripple.position.y = RIPPLE_Y + explodeGap[1] * t;
      r.splash.position.y = RIPPLE_Y + explodeGap[1] * t;
    });
  }

  function placeEgg(e, plated) {
    e.g.visible = plated;
    e.g.position.set(e.slot.x, EGG_Y, e.slot.z);
    e.white.visible = true;
    e.white.scale.set(1, 1, 1);
    e.white.position.set(0, 0, 0);
    e.white.material.opacity = 1;
    e.white.material.transparent = false;
    e.white.material.roughness = 0.36;
    e.yolk.visible = true;
    e.yolk.scale.set(1, 1, 1);
    e.yolk.position.set(0, 0.07, 0);
    e.blob.visible = false;
    e.whole.visible = false;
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

  function applyCrack(time) {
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
      e.g.position.set(e.slot.x, EGG_Y, e.slot.z);
      const hoverY = 1.28;
      const tap = t < HOVER ? Math.sin((t / HOVER) * Math.PI * 2) * 0.03 : 0;

      if (t < HOVER) {
        e.whole.visible = true;
        e.whole.position.set(0, hoverY + tap, 0);
        e.whole.rotation.set(0.08, 0.35, 0.04);
        e.shellL.visible = false;
        e.shellR.visible = false;
        e.white.visible = false;
        e.white.position.y = 0;
        e.yolk.visible = false;
        e.blob.visible = false;
      } else if (t < HOVER + OPEN) {
        const k = (t - HOVER) / OPEN;
        e.whole.visible = false;
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.02 - k * 0.1, hoverY + 0.02 + k * 0.05, 0.01);
        e.shellR.position.set(0.02 + k * 0.1, hoverY - 0.01 - k * 0.04, -0.01);
        e.shellL.rotation.set(0.08 + k * 0.28, 0.22, 0.12 + k * 0.38);
        e.shellR.rotation.set(-0.06 - k * 0.24, -0.18, -0.1 - k * 0.34);
        e.white.visible = false;
        e.white.position.y = 0;
        e.white.scale.set(0.08, 0.08, 0.08);
        e.yolk.visible = false;
        e.blob.visible = true;
        e.blob.position.set(0, hoverY - 0.18, 0);
        e.blob.scale.set(1.05, 1.08 + k * 0.04, 1.02);
        e.yolk.visible = true;
        e.yolk.position.set(0, hoverY - 0.18, 0);
        e.yolk.scale.set(0.58, 0.58, 0.58);
      } else if (t < HOVER + OPEN + FALL) {
        const u = (t - HOVER - OPEN) / FALL;
        const y = (hoverY - 0.12) * (1 - u * u) + 0.06;
        e.whole.visible = false;
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.16, hoverY + 0.06, 0.04);
        e.shellR.position.set(0.16, hoverY + 0.02, -0.03);
        e.shellL.rotation.set(0.18, 0.4, 0.32);
        e.shellR.rotation.set(-0.14, -0.32, -0.28);
        e.white.visible = false;
        e.white.position.y = 0;
        e.white.scale.set(0.08, 0.08, 0.08);
        e.blob.visible = true;
        e.blob.position.set(0, y, 0);
        e.blob.scale.set(1.08 - u * 0.03, 1.1 + u * 0.04, 1.05 - u * 0.03);
        e.yolk.visible = true;
        e.yolk.position.set(0, y, 0);
        e.yolk.scale.set(0.58, 0.58, 0.58);
      } else {
        const land = t - HOVER - OPEN - FALL;
        const spread = clamp(land / SPREAD, 0, 1);
        const set = clamp(land / SETTLE, 0, 1);
        const squash = Math.exp(-6 * land) * Math.cos(20 * land);
        e.whole.visible = false;
        e.blob.visible = spread < 0.18;
        e.blob.position.set(0, 0.02, 0);
        e.blob.scale.set(0.7 * (1 - spread), 0.42 * (1 - spread), 0.7 * (1 - spread));
        e.white.visible = true;
        e.white.position.y = 0;
        e.yolk.visible = spread > 0.38;
        e.yolk.position.y = 0.07 + squash * 0.003;
        e.yolk.scale.set(1 + squash * 0.03, 1 - squash * 0.04, 1 + squash * 0.03);
        const ws = 0.42 + spread * 0.58;
        e.white.scale.set(ws, 0.7 + spread * 0.3, ws);
        e.white.material.transparent = false;
        e.white.material.opacity = 1;
        e.white.material.roughness = 0.34 + set * 0.08;
        const leave = clamp(land / SHELL_LEAVE, 0, 1);
        e.shellL.position.set(-0.2 - leave * 0.1, 0.42 + leave * 0.7, 0.08);
        e.shellR.position.set(0.2 + leave * 0.1, 0.4 + leave * 0.72, -0.06);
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
      dummy.position.set(m.x, BUBBLE_Y + pulse * 0.01, m.z);
      dummy.scale.setScalar(m.s * pulse);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
    steam.forEach((sp) => {
      sp.visible = true;
      const p = (t * 0.12 + sp.userData.phase) % 1;
      sp.position.y = STEAM_Y + 0.16 + p * 0.5;
      sp.material.opacity = 0.2 * (1 - p);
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
    chunks.dispose();
    onions.dispose();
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
      chunkMat,
      onionMat,
      beanMat,
      gheeMat,
      chiliMat,
      whiteMat,
      yolkMat,
      shellMat,
      blobMat,
      bubbleMat,
      steamMat,
    ],
  };
}
