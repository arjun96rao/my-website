import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  InstancedMesh,
  Object3D,
  DoubleSide,
  FrontSide,
  Color,
  Sprite,
  SpriteMaterial,
} from 'three';
import { mulberry32, yieldMain, fbm } from './noise.js';
import { bakeRotiMaps } from './textures.js';
import {
  rotiGeometry,
  sauceGeometry,
  plateGeometry,
  shredGeometry,
  crumbGeometry,
  paneerCubeGeometry,
  cilantroGeometry,
  petalGeometry,
  oilDropGeometry,
} from './geometry.js';

const dummy = new Object3D();

const cream = new Color(0xf6ead0);
const gold = new Color(0xd48918);
const toasted = new Color(0x4a2208);
const tint = new Color();

function toastColor(heat) {
  const h = Math.max(0, Math.min(1, heat));
  if (h < 0.4) tint.copy(cream).lerp(gold, 0.04 + h * 0.12);
  else if (h < 0.85) tint.copy(cream).lerp(gold, 0.92 + (h - 0.4) * 0.16);
  else tint.copy(gold).lerp(toasted, 0.78 + (h - 0.85) * 1.4);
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
    color: 0xc9d3dc,
    roughness: 0.62,
    metalness: 0.02,
  });
  const plateGeo = plateGeometry();
  geometries.push(plateGeo);
  const plate = new Mesh(plateGeo, plateMat);
  plate.receiveShadow = true;
  root.add(plate);

  const masalaMat = new MeshStandardMaterial({
    map: maps.masala.map,
    roughnessMap: maps.masala.roughnessMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    side: FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const paneerMat = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0,
    side: DoubleSide,
  });

  const crumbMat = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0,
  });

  const cubeMat = new MeshStandardMaterial({
    color: 0xf6e6c4,
    roughness: 0.62,
    metalness: 0,
  });

  const oilMat = new MeshPhysicalMaterial({
    color: 0xc46a2c,
    roughness: 0.16,
    metalness: 0,
    clearcoat: 0.7,
    transparent: true,
    opacity: 0.62,
  });

  const rotiMats = [];

  async function addRoti(i, y, scale) {
    const g = new Group();
    const seed = 10 + i * 3.7;
    const radius = 1.18 * scale;
    const rotiMaps = await bakeRotiMaps(256, seed, radius);
    const mat = new MeshStandardMaterial({
      map: rotiMaps.map,
      roughnessMap: rotiMaps.roughnessMap,
      bumpMap: rotiMaps.bumpMap,
      bumpScale: 34,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.0,
      side: DoubleSide,
    });
    rotiMats.push(mat);
    const geo = rotiGeometry(seed, radius, 0.0042, 96);
    geometries.push(geo);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.rotation.y = i * 0.85;
    g.add(mesh);
    g.position.y = y;
    g.userData.layer = { id: `roti-${i}`, name: 'Whole-wheat roti', tradition: 'Indian' };
    g.userData.rotiMaps = rotiMaps;
    root.add(g);
    layers.push(g);
    return g;
  }

  function addSauce(i, y, radius) {
    const g = new Group();
    const geo = sauceGeometry(20 + i * 4.2, radius, 0.007, 96);
    geometries.push(geo);
    const mesh = new Mesh(geo, masalaMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    g.add(mesh);
    const oilCount = 10;
    const oilGeo = oilDropGeometry();
    geometries.push(oilGeo);
    const oils = new InstancedMesh(oilGeo, oilMat, oilCount);
    for (let k = 0; k < oilCount; k++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * 0.72;
      dummy.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r);
      dummy.scale.setScalar(0.008 + rand() * 0.008);
      dummy.rotation.set(0, rand() * 6, 0);
      dummy.updateMatrix();
      oils.setMatrixAt(k, dummy.matrix);
    }
    oils.instanceMatrix.needsUpdate = true;
    g.add(oils);

    const cubeCount = 9;
    const cubeGeo = paneerCubeGeometry();
    geometries.push(cubeGeo);
    const cubes = new InstancedMesh(cubeGeo, cubeMat, cubeCount);
    cubes.castShadow = false;
    for (let k = 0; k < cubeCount; k++) {
      const a = rand() * Math.PI * 2;
      const r = 0.28 + rand() * 0.72;
      dummy.position.set(Math.cos(a) * r, 0.008, Math.sin(a) * r);
      dummy.rotation.set(rand() * 0.28, rand() * 6, rand() * 0.22);
      dummy.scale.set(0.078 + rand() * 0.018, 0.052 + rand() * 0.012, 0.07 + rand() * 0.016);
      dummy.updateMatrix();
      cubes.setMatrixAt(k, dummy.matrix);
    }
    cubes.instanceMatrix.needsUpdate = true;
    g.add(cubes);

    g.position.y = y;
    g.userData.layer = { id: `masala-${i}`, name: 'Paneer butter masala', tradition: 'Indian' };
    root.add(g);
    layers.push(g);
    return g;
  }

  await addRoti(0, 0.018, 1.04);
  await yieldMain();
  addSauce(0, 0.042, 1.18);
  await addRoti(1, 0.068, 1.0);
  await yieldMain();
  addSauce(1, 0.094, 1.14);
  await addRoti(2, 0.12, 0.98);
  await yieldMain();
  addSauce(2, 0.146, 1.1);

  const paneer = new Group();
  const coatGeo = sauceGeometry(41, 1.18 * 0.98 * 0.9, 0.008, 80);
  geometries.push(coatGeo);
  const coatMat = new MeshStandardMaterial({
    map: maps.masala.map,
    color: 0xc45a22,
    roughness: 0.62,
    metalness: 0,
  });
  const coat = new Mesh(coatGeo, coatMat);
  coat.position.y = 0.002;
  paneer.add(coat);

  const shredCount = 820;
  const shredGeo = shredGeometry();
  geometries.push(shredGeo);
  const shredHeatArr = new Float32Array(shredCount);
  const shreds = new InstancedMesh(shredGeo, paneerMat, shredCount);
  shreds.castShadow = false;
  const shredMeta = [];
  const coverR = 1.18 * 0.98 * 0.9;
  for (let i = 0; i < shredCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * coverR;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    const patch = fbm(px * 3.1 + 2.2, pz * 3.1 - 1.4, 2) * 0.55 + rand() * 0.45;
    shredHeatArr[i] = patch < 0.4 ? 0.08 + rand() * 0.12 : patch < 0.85 ? 0.74 + rand() * 0.1 : 0.99 + rand() * 0.01;
    shredMeta.push({
      x: px,
      y: 0.02 + rand() * 0.006,
      z: pz,
      rx: (rand() - 0.5) * 0.08,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.1,
      sx: 1.16 + rand() * 0.28,
      sy: 1.08 + rand() * 0.12,
      sz: 1.1 + rand() * 0.22,
    });
  }
  paneer.add(shreds);

  const crumbCount = 240;
  const crumbGeo = crumbGeometry();
  geometries.push(crumbGeo);
  const crumbHeat = new Float32Array(crumbCount);
  const crumbs = new InstancedMesh(crumbGeo, crumbMat, crumbCount);
  const crumbMeta = [];
  for (let i = 0; i < crumbCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * coverR * 0.98;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    const patch = fbm(px * 3.1 + 2.2, pz * 3.1 - 1.4, 2) * 0.55 + rand() * 0.45;
    crumbHeat[i] = patch < 0.4 ? 0.1 + rand() * 0.1 : patch < 0.85 ? 0.76 + rand() * 0.08 : 0.99 + rand() * 0.01;
    crumbMeta.push({
      x: px,
      y: 0.02 + rand() * 0.006,
      z: pz,
      s: 0.02 + rand() * 0.016,
      ry: rand() * 6,
    });
  }
  paneer.add(crumbs);

  const garnish = new Group();
  const leafMat = new MeshStandardMaterial({ color: 0x2a6a30, roughness: 0.5, side: DoubleSide });
  const petalMat = new MeshStandardMaterial({ color: 0xc45468, roughness: 0.44, side: DoubleSide });
  const leafGeo = cilantroGeometry();
  const petalGeo = petalGeometry();
  geometries.push(leafGeo, petalGeo);
  const leaves = new InstancedMesh(leafGeo, leafMat, 12);
  for (let i = 0; i < 12; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.1 + rand() * 0.7;
    dummy.position.set(Math.cos(a) * r, 0.046, Math.sin(a) * r);
    dummy.rotation.set((rand() - 0.5) * 0.35, rand() * 6, (rand() - 0.5) * 0.25);
    dummy.scale.setScalar(1.35 + rand() * 0.4);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  leaves.instanceMatrix.needsUpdate = true;
  garnish.add(leaves);
  const petals = new InstancedMesh(petalGeo, petalMat, 8);
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.62;
    dummy.position.set(Math.cos(a) * r, 0.048, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.35, rand() * 6, rand() * 0.35);
    dummy.scale.setScalar(1.22 + rand() * 0.35);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate = true;
  garnish.add(petals);
  paneer.add(garnish);
  paneer.position.y = 0.168;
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
  const explodeGap = [0.02, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2];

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
      shreds.setColorAt(i, toastColor(Math.min(1, shredHeatArr[i] * (0.78 + t * 0.28))));
    }
    shreds.instanceColor.needsUpdate = true;
    for (let i = 0; i < crumbCount; i++) {
      crumbs.setColorAt(i, toastColor(Math.min(1, crumbHeat[i] * (0.78 + t * 0.28))));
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
  function setBroil(t, elapsed, steamLive) {
    if (t !== lastBroil) {
      writeBroilColors(t);
      paneerMat.roughness = 0.52 - t * 0.08;
      crumbMat.roughness = 0.58 - t * 0.06;
      coatMat.color.setRGB(0.83 - t * 0.1, 0.42 - t * 0.08, 0.16 - t * 0.04);
      coatMat.roughness = 0.56 - t * 0.08;
      lastBroil = t;
    }
    const steamOn = !!steamLive && t > 0.72;
    steam.forEach((sp) => {
      sp.visible = steamOn;
      if (!steamOn) {
        sp.material.opacity = 0;
        return;
      }
      const p = ((elapsed || 0) * 0.18 + sp.userData.phase) % 1;
      sp.position.y = 0.12 + p * 0.38;
      sp.material.opacity = 0.2 * (1 - p) * t;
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
    layers.forEach((layer) => {
      const bundle = layer.userData.rotiMaps;
      if (!bundle) return;
      bundle.map.dispose();
      bundle.roughnessMap.dispose();
      bundle.bumpMap.dispose();
    });
  }

  return {
    root,
    layers,
    pickables,
    setExplode,
    setBroil,
    dispose,
    materials: [plateMat, ...rotiMats, masalaMat, paneerMat, crumbMat, cubeMat, oilMat, leafMat, petalMat, steamMat, coatMat],
  };
}
