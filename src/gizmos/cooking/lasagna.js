import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  InstancedMesh,
  Object3D,
  DoubleSide,
  Color,
  Sprite,
  SpriteMaterial,
} from 'three';
import { mulberry32, yieldMain } from './noise.js';
import {
  rotiGeometry,
  sauceGeometry,
  plateGeometry,
  shredGeometry,
  crumbGeometry,
  cilantroGeometry,
  petalGeometry,
  oilDropGeometry,
} from './geometry.js';

const dummy = new Object3D();

const cream = new Color(0xf4ead4);
const gold = new Color(0xe9b560);
const brown = new Color(0xb86a22);
const tint = new Color();

function toastColor(heat, tipBias) {
  const h = Math.max(0, Math.min(1, heat));
  tint.copy(cream).lerp(gold, Math.min(1, h / 0.72));
  if (h > 0.55) tint.lerp(brown, ((h - 0.55) / 0.45) * tipBias);
  return tint;
}

export async function buildLasagna(maps) {
  const root = new Group();
  root.name = 'lasagna';
  const layers = [];
  const rand = mulberry32(42);
  const geometries = [];

  const plateMat = new MeshStandardMaterial({
    map: maps.plate.map,
    color: 0xf7f2e8,
    roughness: 0.34,
    metalness: 0.03,
  });
  const plateGeo = plateGeometry();
  geometries.push(plateGeo);
  const plate = new Mesh(plateGeo, plateMat);
  plate.receiveShadow = true;
  root.add(plate);

  const rotiMat = new MeshStandardMaterial({
    map: maps.roti.map,
    roughnessMap: maps.roti.roughnessMap,
    bumpMap: maps.roti.bumpMap,
    bumpScale: 0.028,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    vertexColors: true,
    side: DoubleSide,
  });

  const masalaMat = new MeshPhysicalMaterial({
    map: maps.masala.map,
    roughnessMap: maps.masala.roughnessMap,
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.28,
    sheen: 0.12,
    sheenColor: new Color(0xce682c),
    side: DoubleSide,
  });

  const paneerMat = new MeshStandardMaterial({
    color: 0xfff8ee,
    roughness: 0.44,
    metalness: 0,
    side: DoubleSide,
  });

  const crumbMat = new MeshStandardMaterial({
    color: 0xfff3e4,
    roughness: 0.54,
    metalness: 0,
  });

  const oilMat = new MeshPhysicalMaterial({
    color: 0xd47838,
    roughness: 0.12,
    metalness: 0,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.7,
  });

  function addRoti(i, y, scale) {
    const g = new Group();
    const geo = rotiGeometry(10 + i * 3.7, 1.22 * scale, 0.022, 128);
    geometries.push(geo);
    const mesh = new Mesh(geo, rotiMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.rotation.y = i * 0.85;
    g.add(mesh);
    g.position.y = y;
    g.userData.layer = { id: `roti-${i}`, name: 'Whole-wheat roti', tradition: 'Indian' };
    root.add(g);
    layers.push(g);
    return g;
  }

  function addSauce(i, y, radius) {
    const g = new Group();
    const geo = sauceGeometry(20 + i * 4.2, radius, 0.128, 112);
    geometries.push(geo);
    const mesh = new Mesh(geo, masalaMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    const oilCount = 14;
    const oilGeo = oilDropGeometry();
    geometries.push(oilGeo);
    const oils = new InstancedMesh(oilGeo, oilMat, oilCount);
    for (let k = 0; k < oilCount; k++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * 0.78;
      dummy.position.set(Math.cos(a) * r, 0.082, Math.sin(a) * r);
      dummy.scale.setScalar(0.016 + rand() * 0.02);
      dummy.rotation.set(0, rand() * 6, 0);
      dummy.updateMatrix();
      oils.setMatrixAt(k, dummy.matrix);
    }
    oils.instanceMatrix.needsUpdate = true;
    g.add(oils);
    g.position.y = y;
    g.userData.layer = { id: `masala-${i}`, name: 'Paneer butter masala', tradition: 'Indian' };
    root.add(g);
    layers.push(g);
    return g;
  }

  addRoti(0, 0.04, 1.06);
  await yieldMain();
  addSauce(0, 0.086, 1.32);
  addRoti(1, 0.214, 1.02);
  await yieldMain();
  addSauce(1, 0.26, 1.28);
  addRoti(2, 0.388, 1.0);
  await yieldMain();

  const paneer = new Group();
  const shredCount = 720;
  const shredGeo = shredGeometry();
  geometries.push(shredGeo);
  const shredHeat = new Float32Array(shredCount);
  const shreds = new InstancedMesh(shredGeo, paneerMat, shredCount);
  shreds.castShadow = true;
  const shredMeta = [];
  for (let i = 0; i < shredCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.7) * 0.78;
    const pile = Math.pow(1 - r / 0.78, 0.55);
    shredHeat[i] = rand() < 0.22 ? 0.08 + rand() * 0.14 : 0.5 + rand() * 0.5;
    shredMeta.push({
      x: Math.cos(a) * r,
      y: 0.012 + pile * 0.12 + rand() * 0.05,
      z: Math.sin(a) * r,
      rx: (rand() - 0.5) * 0.7,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.85,
      sx: 0.13 + rand() * 0.09,
      sy: 0.9 + rand() * 0.35,
      sz: 0.9 + rand() * 0.35,
    });
  }
  paneer.add(shreds);

  const crumbCount = 160;
  const crumbGeo = crumbGeometry();
  geometries.push(crumbGeo);
  const crumbHeat = new Float32Array(crumbCount);
  const crumbs = new InstancedMesh(crumbGeo, crumbMat, crumbCount);
  const crumbMeta = [];
  for (let i = 0; i < crumbCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.88;
    crumbHeat[i] = rand() < 0.22 ? 0.1 + rand() * 0.2 : 0.5 + rand() * 0.5;
    crumbMeta.push({
      x: Math.cos(a) * r,
      y: 0.02 + rand() * 0.055,
      z: Math.sin(a) * r,
      s: 0.01 + rand() * 0.014,
      ry: rand() * 6,
    });
  }
  paneer.add(crumbs);

  const garnish = new Group();
  const leafMat = new MeshStandardMaterial({ color: 0x2f6d34, roughness: 0.52, side: DoubleSide });
  const petalMat = new MeshStandardMaterial({ color: 0xc45c6c, roughness: 0.46, side: DoubleSide });
  const leafGeo = cilantroGeometry();
  const petalGeo = petalGeometry();
  geometries.push(leafGeo, petalGeo);
  const leaves = new InstancedMesh(leafGeo, leafMat, 10);
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.12 + rand() * 0.62;
    dummy.position.set(Math.cos(a) * r, 0.07, Math.sin(a) * r);
    dummy.rotation.set((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.85 + rand() * 0.4);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  leaves.instanceMatrix.needsUpdate = true;
  garnish.add(leaves);
  const petals = new InstancedMesh(petalGeo, petalMat, 7);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.55;
    dummy.position.set(Math.cos(a) * r, 0.072, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.4, rand() * 6, rand() * 0.4);
    dummy.scale.setScalar(0.8 + rand() * 0.4);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate = true;
  garnish.add(petals);
  paneer.add(garnish);
  paneer.position.y = 0.42;
  paneer.userData.layer = { id: 'paneer', name: 'Shredded paneer', tradition: 'Indian' };
  root.add(paneer);
  layers.push(paneer);

  const steamMat = new SpriteMaterial({
    map: maps.steam,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  const steam = [];
  for (let i = 0; i < 5; i++) {
    const sp = new Sprite(steamMat.clone());
    sp.scale.set(0.22, 0.34, 1);
    sp.position.set((rand() - 0.5) * 0.7, 0.18, (rand() - 0.5) * 0.7);
    sp.userData.phase = rand();
    sp.visible = false;
    paneer.add(sp);
    steam.push(sp);
  }

  const platedY = layers.map((l) => l.position.y);
  const explodeGap = [0.02, 0.26, 0.5, 0.76, 1.02, 1.3];

  function writeShreds() {
    for (let i = 0; i < shredCount; i++) {
      const m = shredMeta[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(m.rx, m.ry, m.rz);
      dummy.scale.set(m.sx, m.sy, m.sz);
      dummy.updateMatrix();
      shreds.setMatrixAt(i, dummy.matrix);
    }
    shreds.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < crumbCount; i++) {
      const m = crumbMeta[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.ry, 0);
      dummy.scale.setScalar(m.s);
      dummy.updateMatrix();
      crumbs.setMatrixAt(i, dummy.matrix);
    }
    crumbs.instanceMatrix.needsUpdate = true;
  }
  writeShreds();
  await yieldMain();

  function writeBroilColors(t) {
    for (let i = 0; i < shredCount; i++) {
      shreds.setColorAt(i, toastColor(shredHeat[i] * t, 0.95));
    }
    shreds.instanceColor.needsUpdate = true;
    for (let i = 0; i < crumbCount; i++) {
      crumbs.setColorAt(i, toastColor(crumbHeat[i] * t, 0.7));
    }
    crumbs.instanceColor.needsUpdate = true;
  }
  writeBroilColors(0);

  function setExplode(t) {
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.y = platedY[i] + explodeGap[i] * t;
    }
  }

  let lastBroil = -1;
  function setBroil(t, elapsed) {
    if (t !== lastBroil) {
      writeBroilColors(t);
      paneerMat.roughness = 0.5 - t * 0.1;
      crumbMat.roughness = 0.56 - t * 0.08;
      lastBroil = t;
    }
    const steamOn = t > 0.72;
    steam.forEach((sp) => {
      sp.visible = steamOn;
      if (!steamOn) return;
      const p = ((elapsed || 0) * 0.18 + sp.userData.phase) % 1;
      sp.position.y = 0.12 + p * 0.38;
      sp.material.opacity = 0.22 * (1 - p) * t;
      sp.scale.set(0.16 + p * 0.16, 0.26 + p * 0.18, 1);
    });
  }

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
    shreds.dispose();
    crumbs.dispose();
    leaves.dispose();
    petals.dispose();
    steam.forEach((sp) => sp.material.dispose());
  }

  return {
    root,
    layers,
    pickables,
    setExplode,
    setBroil,
    dispose,
    materials: [plateMat, rotiMat, masalaMat, paneerMat, crumbMat, oilMat, leafMat, petalMat, steamMat],
  };
}
