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
import { mulberry32, clamp } from './noise.js';
import {
  skilletGeometry,
  skilletHandleGeometry,
  sauceGeometry,
  kidneyGeometry,
  eggWhiteGeometry,
  yolkGeometry,
  shellHalfGeometry,
  chiliGeometry,
  onionGeometry,
  bubbleGeometry,
  rippleGeometry,
  oilDropGeometry,
} from './geometry.js';

const dummy = new Object3D();

export function buildShakshuka(maps) {
  const root = new Group();
  root.name = 'shakshuka';
  root.rotation.y = -0.42;
  const rand = mulberry32(91);
  const layers = [];

  const ironMat = new MeshStandardMaterial({
    map: maps.iron.map,
    roughnessMap: maps.iron.roughnessMap,
    color: 0x2c2c2c,
    roughness: 0.42,
    metalness: 0.78,
  });
  const skillet = new Group();
  skillet.add(new Mesh(skilletGeometry(), ironMat), new Mesh(skilletHandleGeometry(), ironMat));
  skillet.userData.layer = { id: 'skillet', name: 'Cast iron skillet', tradition: 'Shared' };
  root.add(skillet);
  layers.push(skillet);

  const sauceMat = new MeshPhysicalMaterial({
    map: maps.tomato.map,
    roughnessMap: maps.tomato.roughnessMap,
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.12,
    side: DoubleSide,
  });
  const sauce = new Group();
  sauce.add(new Mesh(sauceGeometry(33, 1.16, 0.13, 56), sauceMat));

  const onionMat = new MeshStandardMaterial({
    color: 0xe6c992,
    roughness: 0.48,
    transparent: true,
    opacity: 0.9,
  });
  const onions = new InstancedMesh(onionGeometry(), onionMat, 18);
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.92;
    dummy.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
    dummy.rotation.set(rand(), rand() * 6, rand());
    dummy.scale.setScalar(0.85 + rand() * 0.6);
    dummy.updateMatrix();
    onions.setMatrixAt(i, dummy.matrix);
  }
  onions.instanceMatrix.needsUpdate = true;
  sauce.add(onions);
  sauce.position.y = 0.05;
  sauce.userData.layer = { id: 'sauce', name: 'Tomato and onion sauce', tradition: 'North African' };
  root.add(sauce);
  layers.push(sauce);

  const beanMat = new MeshPhysicalMaterial({
    map: maps.bean.map,
    color: 0xb4332c,
    roughness: 0.22,
    metalness: 0.03,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
  });
  const beansG = new Group();
  const beanCount = 26;
  const beans = new InstancedMesh(kidneyGeometry(), beanMat, beanCount);
  for (let i = 0; i < beanCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.14 + rand() * 0.86;
    dummy.position.set(Math.cos(a) * r, 0.09 + rand() * 0.02, Math.sin(a) * r);
    dummy.rotation.set((rand() - 0.5) * 0.55, rand() * 6, (rand() - 0.5) * 0.45);
    dummy.scale.setScalar(0.095 + rand() * 0.03);
    dummy.updateMatrix();
    beans.setMatrixAt(i, dummy.matrix);
  }
  beans.instanceMatrix.needsUpdate = true;
  beansG.add(beans);
  beansG.position.y = 0.06;
  beansG.userData.layer = { id: 'rajma', name: 'Spiced rajma', tradition: 'Indian' };
  root.add(beansG);
  layers.push(beansG);

  const tadka = new Group();
  const gheeMat = new MeshPhysicalMaterial({
    color: 0xc43314,
    roughness: 0.12,
    clearcoat: 1,
    transparent: true,
    opacity: 0.8,
  });
  const chiliMat = new MeshStandardMaterial({ color: 0x8e1c14, roughness: 0.42 });
  const oils = new InstancedMesh(oilDropGeometry(), gheeMat, 16);
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.88;
    dummy.position.set(Math.cos(a) * r, 0.11, Math.sin(a) * r);
    dummy.scale.setScalar(0.032 + rand() * 0.028);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.updateMatrix();
    oils.setMatrixAt(i, dummy.matrix);
  }
  oils.instanceMatrix.needsUpdate = true;
  tadka.add(oils);
  const chilies = new InstancedMesh(chiliGeometry(), chiliMat, 7);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.22 + rand() * 0.66;
    dummy.position.set(Math.cos(a) * r, 0.12, Math.sin(a) * r);
    dummy.rotation.set(Math.PI / 2, rand() * 6, rand());
    dummy.scale.setScalar(0.9 + rand() * 0.35);
    dummy.updateMatrix();
    chilies.setMatrixAt(i, dummy.matrix);
  }
  chilies.instanceMatrix.needsUpdate = true;
  tadka.add(chilies);
  tadka.position.y = 0.07;
  tadka.userData.layer = { id: 'tadka', name: 'Chili-ghee tadka', tradition: 'Indian' };
  root.add(tadka);
  layers.push(tadka);

  const eggs = new Group();
  const whiteMat = new MeshPhysicalMaterial({
    map: maps.white.map,
    color: 0xfff7ec,
    roughness: 0.3,
    metalness: 0,
    transparent: true,
    opacity: 0.92,
    side: DoubleSide,
  });
  const yolkMat = new MeshPhysicalMaterial({
    map: maps.yolk.map,
    color: 0xffffff,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
  const shellMat = new MeshStandardMaterial({
    color: 0xefe0c4,
    roughness: 0.52,
    side: DoubleSide,
  });

  const eggSlots = [
    { x: -0.34, z: 0.16, seed: 2.2 },
    { x: 0.36, z: -0.2, seed: 5.8 },
  ];
  const eggViews = eggSlots.map((slot) => {
    const g = new Group();
    const white = new Mesh(eggWhiteGeometry(slot.seed, 0.46), whiteMat);
    const yolk = new Mesh(yolkGeometry(), yolkMat);
    yolk.position.y = 0.06;
    const shellL = new Mesh(shellHalfGeometry(), shellMat);
    const shellR = new Mesh(shellHalfGeometry(), shellMat);
    g.add(white, yolk, shellL, shellR);
    g.position.set(slot.x, 0.16, slot.z);
    eggs.add(g);
    return { g, white, yolk, shellL, shellR, slot };
  });

  eggs.userData.layer = { id: 'eggs', name: 'Eggs in tomato sauce', tradition: 'Middle Eastern' };
  root.add(eggs);
  layers.push(eggs);

  const bubbleMat = new MeshPhysicalMaterial({
    color: 0xc44828,
    roughness: 0.1,
    clearcoat: 1,
    transparent: true,
    opacity: 0.5,
  });
  const bubbleCount = 14;
  const bubbles = new InstancedMesh(bubbleGeometry(), bubbleMat, bubbleCount);
  const bubbleMeta = [];
  for (let i = 0; i < bubbleCount; i++) {
    bubbleMeta.push({
      x: (rand() - 0.5) * 1.7,
      z: (rand() - 0.5) * 1.7,
      phase: rand() * Math.PI * 2,
      speed: 0.7 + rand() * 0.8,
      s: 0.02 + rand() * 0.018,
    });
  }
  sauce.add(bubbles);

  const ripples = eggSlots.map((slot) => {
    const mat = new MeshPhysicalMaterial({
      color: 0xd06038,
      roughness: 0.2,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
    });
    const m = new Mesh(rippleGeometry(), mat);
    m.position.set(slot.x, 0.16, slot.z);
    m.visible = false;
    root.add(m);
    return m;
  });

  const steamMat = new SpriteMaterial({
    map: maps.steam,
    transparent: true,
    depthWrite: false,
    opacity: 0.32,
  });
  const steam = [];
  for (let i = 0; i < 7; i++) {
    const sp = new Sprite(steamMat.clone());
    sp.scale.set(0.28, 0.42, 1);
    sp.position.set((rand() - 0.5) * 0.9, 0.42, (rand() - 0.5) * 0.9);
    sp.userData.phase = rand();
    root.add(sp);
    steam.push(sp);
  }

  const platedY = layers.map((l) => l.position.y);
  const explodeGap = [0, 0.24, 0.5, 0.76, 1.08];

  function setExplode(t) {
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.y = platedY[i] + explodeGap[i] * t;
    }
    ripples.forEach((r) => {
      r.position.y = 0.16 + explodeGap[1] * t;
    });
  }

  function setEggsIdle() {
    eggViews.forEach((e) => {
      e.g.visible = false;
      e.white.scale.setScalar(0.01);
      e.yolk.scale.setScalar(0.01);
      e.shellL.visible = false;
      e.shellR.visible = false;
    });
    ripples.forEach((r) => {
      r.visible = false;
      r.material.opacity = 0;
    });
  }

  function setEggsPlated() {
    eggViews.forEach((e) => {
      e.g.visible = true;
      e.g.position.set(e.slot.x, 0.16, e.slot.z);
      e.white.scale.set(1, 1, 1);
      e.white.position.set(0, 0, 0);
      e.yolk.scale.set(1, 1, 1);
      e.yolk.position.set(0, 0.06, 0);
      e.shellL.visible = false;
      e.shellR.visible = false;
    });
    whiteMat.roughness = 0.38;
  }

  function applyCrack(time, reduced) {
    if (reduced) {
      if (time <= 0) setEggsIdle();
      else setEggsPlated();
      return time >= 0.01;
    }
    const dropStart = 0.32;
    const hit = 0.7;
    const spreadEnd = 1.2;
    const setEnd = 1.75;

    eggViews.forEach((e, idx) => {
      e.g.visible = true;
      const t = time - idx * 0.14;
      if (t < 0) {
        e.g.visible = false;
        return;
      }
      const hoverY = 0.72;
      if (t < dropStart) {
        const k = t / dropStart;
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.03 - k * 0.1, hoverY, 0);
        e.shellR.position.set(0.03 + k * 0.1, hoverY, 0);
        e.shellL.rotation.z = 0.2 + k * 0.85;
        e.shellR.rotation.z = -0.2 - k * 0.85;
        e.white.scale.setScalar(0.38);
        e.yolk.scale.setScalar(0.55);
        e.white.position.y = hoverY - 0.05;
        e.yolk.position.y = hoverY - 0.02;
      } else if (t < hit) {
        const u = (t - dropStart) / (hit - dropStart);
        const y = hoverY * (1 - u * u);
        e.shellL.visible = true;
        e.shellR.visible = true;
        e.shellL.position.set(-0.16, hoverY + 0.04, 0.05);
        e.shellR.position.set(0.16, hoverY + 0.02, -0.04);
        e.shellL.rotation.z = 1.05;
        e.shellR.rotation.z = -1.0;
        e.white.position.y = y;
        e.yolk.position.y = y + 0.04;
        e.white.scale.setScalar(0.4 + u * 0.08);
        e.yolk.scale.setScalar(0.78);
      } else {
        const u = clamp((t - hit) / (spreadEnd - hit), 0, 1);
        const set = clamp((t - spreadEnd) / (setEnd - spreadEnd), 0, 1);
        const bounce = t < hit + 0.14 ? Math.sin(((t - hit) / 0.14) * Math.PI) * 0.025 : 0;
        e.white.position.y = bounce;
        e.yolk.position.y = 0.06 + bounce * 0.5;
        const ws = 0.3 + u * 0.7;
        e.white.scale.set(ws, 0.72 + u * 0.28, ws);
        e.yolk.scale.setScalar(0.62 + u * 0.38);
        whiteMat.roughness = 0.2 + set * 0.2;
        const fade = clamp((t - hit) / 0.5, 0, 1);
        e.shellL.position.set(-0.22 - fade * 0.18, 0.42 + fade * 0.08, 0.1);
        e.shellR.position.set(0.22 + fade * 0.18, 0.4 + fade * 0.08, -0.08);
        e.shellL.visible = fade < 0.92;
        e.shellR.visible = fade < 0.92;
        const rip = ripples[idx];
        rip.visible = u < 1;
        const rs = 0.22 + u * 0.75;
        rip.scale.set(rs, 1, rs);
        rip.material.opacity = (1 - u) * 0.42;
      }
    });
    return time >= setEnd + 0.14;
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
      dummy.position.set(m.x, 0.1 + pulse * 0.012, m.z);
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
      sp.material.opacity = 0.26 * (1 - p);
      sp.scale.set(0.22 + p * 0.2, 0.34 + p * 0.22, 1);
    });
  }

  setEggsPlated();

  const pickables = [];
  layers.forEach((layer) => {
    layer.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.layerGroup = layer;
        pickables.push(obj);
      }
    });
  });

  return {
    root,
    layers,
    pickables,
    setExplode,
    setEggsIdle,
    setEggsPlated,
    applyCrack,
    tickAmbient,
    materials: [
      ironMat,
      sauceMat,
      onionMat,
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
