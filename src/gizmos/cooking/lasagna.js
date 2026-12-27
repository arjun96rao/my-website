import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  InstancedMesh,
  Object3D,
  DoubleSide,
  Color,
} from 'three';
import { mulberry32 } from './noise.js';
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

export function buildLasagna(maps) {
  const root = new Group();
  root.name = 'lasagna';
  const layers = [];
  const rand = mulberry32(42);

  const plateMat = new MeshStandardMaterial({
    map: maps.plate.map,
    color: 0xf7f2e8,
    roughness: 0.34,
    metalness: 0.03,
  });
  const plate = new Mesh(plateGeometry(), plateMat);
  plate.position.y = 0;
  root.add(plate);

  const rotiMat = new MeshStandardMaterial({
    map: maps.roti.map,
    roughnessMap: maps.roti.roughnessMap,
    bumpMap: maps.roti.bumpMap,
    bumpScale: 0.04,
    roughness: 0.74,
    metalness: 0.02,
    side: DoubleSide,
  });

  const masalaMat = new MeshPhysicalMaterial({
    map: maps.masala.map,
    roughnessMap: maps.masala.roughnessMap,
    color: 0xffffff,
    roughness: 0.26,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.14,
    sheen: 0.35,
    sheenColor: new Color(0xb84322),
    side: DoubleSide,
  });

  const paneerRaw = new MeshStandardMaterial({
    map: maps.paneerRaw.map,
    roughnessMap: maps.paneerRaw.roughnessMap,
    color: 0xfff4de,
    roughness: 0.58,
    metalness: 0,
  });
  const paneerBroil = new MeshStandardMaterial({
    map: maps.paneerBroil.map,
    roughnessMap: maps.paneerBroil.roughnessMap,
    color: 0xf0d090,
    roughness: 0.4,
    metalness: 0.02,
  });

  const oilMat = new MeshPhysicalMaterial({
    color: 0xc45a1c,
    roughness: 0.1,
    metalness: 0,
    clearcoat: 1,
    transparent: true,
    opacity: 0.78,
  });

  function addRoti(i, y, scale) {
    const g = new Group();
    const mesh = new Mesh(rotiGeometry(10 + i * 3.7, 1.1 * scale, 0.04), rotiMat);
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
    const mesh = new Mesh(sauceGeometry(20 + i * 4.2, radius, 0.1), masalaMat);
    g.add(mesh);
    const oilCount = 16;
    const oils = new InstancedMesh(oilDropGeometry(), oilMat, oilCount);
    for (let k = 0; k < oilCount; k++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * 0.72;
      dummy.position.set(Math.cos(a) * r, 0.09, Math.sin(a) * r);
      dummy.scale.setScalar(0.02 + rand() * 0.024);
      dummy.rotation.set(0, rand() * 6, 0);
      dummy.updateMatrix();
      oils.setMatrixAt(k, dummy.matrix);
    }
    oils.instanceMatrix.needsUpdate = true;
    g.add(oils);
    g.position.y = y;
    g.userData.layer = { id: `masala-${i}`, name: 'Paneer butter masala, rose', tradition: 'Indian' };
    root.add(g);
    layers.push(g);
    return g;
  }

  addRoti(0, 0.05, 1.06);
  addSauce(0, 0.145, 1.0);
  addRoti(1, 0.255, 1.0);
  addSauce(1, 0.35, 0.96);
  addRoti(2, 0.46, 0.97);

  const paneer = new Group();
  const shredCount = 160;
  const shreds = new InstancedMesh(shredGeometry(), paneerRaw, shredCount);
  const shredMeta = [];
  for (let i = 0; i < shredCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.62) * 0.9;
    shredMeta.push({
      x: Math.cos(a) * r,
      y: 0.03 + rand() * 0.035,
      z: Math.sin(a) * r,
      rx: (rand() - 0.5) * 0.5,
      ry: rand() * Math.PI,
      rz: (rand() - 0.5) * 0.55,
      sx: 0.18 + rand() * 0.16,
      sy: 0.55 + rand() * 0.3,
      sz: 0.55 + rand() * 0.35,
    });
  }
  paneer.add(shreds);

  const crumbCount = 54;
  const crumbs = new InstancedMesh(crumbGeometry(), paneerRaw, crumbCount);
  const crumbMeta = [];
  for (let i = 0; i < crumbCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.86;
    crumbMeta.push({
      x: Math.cos(a) * r,
      y: 0.034 + rand() * 0.02,
      z: Math.sin(a) * r,
      s: 0.016 + rand() * 0.02,
      ry: rand() * 6,
    });
  }
  paneer.add(crumbs);

  const garnish = new Group();
  const leafMat = new MeshStandardMaterial({ color: 0x2c6a32, roughness: 0.52, side: DoubleSide });
  const petalMat = new MeshStandardMaterial({ color: 0xc45c6c, roughness: 0.46, side: DoubleSide });
  const leaves = new InstancedMesh(cilantroGeometry(), leafMat, 12);
  for (let i = 0; i < 12; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.12 + rand() * 0.68;
    dummy.position.set(Math.cos(a) * r, 0.055, Math.sin(a) * r);
    dummy.rotation.set((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.9 + rand() * 0.45);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  leaves.instanceMatrix.needsUpdate = true;
  garnish.add(leaves);
  const petals = new InstancedMesh(petalGeometry(), petalMat, 8);
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.6;
    dummy.position.set(Math.cos(a) * r, 0.056, Math.sin(a) * r);
    dummy.rotation.set(rand() * 0.4, rand() * 6, rand() * 0.4);
    dummy.scale.setScalar(0.85 + rand() * 0.45);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate = true;
  garnish.add(petals);
  paneer.add(garnish);
  paneer.position.y = 0.52;
  paneer.userData.layer = { id: 'paneer', name: 'Shredded paneer', tradition: 'Indian' };
  root.add(paneer);
  layers.push(paneer);

  const platedY = layers.map((l) => l.position.y);
  const explodeGap = [0.02, 0.28, 0.54, 0.82, 1.1, 1.4];

  function writeShreds(broil) {
    for (let i = 0; i < shredCount; i++) {
      const m = shredMeta[i];
      dummy.position.set(m.x, m.y + broil * 0.008, m.z);
      dummy.rotation.set(m.rx + broil * 0.1, m.ry, m.rz);
      dummy.scale.set(m.sx * (1 + broil * 0.03), 0.42 + m.sy * 0.12, m.sz * 0.55);
      dummy.updateMatrix();
      shreds.setMatrixAt(i, dummy.matrix);
    }
    shreds.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < crumbCount; i++) {
      const m = crumbMeta[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.ry, 0);
      dummy.scale.setScalar(m.s * (1 + broil * 0.06));
      dummy.updateMatrix();
      crumbs.setMatrixAt(i, dummy.matrix);
    }
    crumbs.instanceMatrix.needsUpdate = true;
  }
  writeShreds(0);

  function setExplode(t) {
    for (let i = 0; i < layers.length; i++) {
      layers[i].position.y = platedY[i] + explodeGap[i] * t;
    }
  }

  function setBroil(t) {
    const mat = t > 0.42 ? paneerBroil : paneerRaw;
    shreds.material = mat;
    crumbs.material = mat;
    writeShreds(t);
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

  return {
    root,
    layers,
    pickables,
    setExplode,
    setBroil,
    materials: [plateMat, rotiMat, masalaMat, paneerRaw, paneerBroil, oilMat, leafMat, petalMat],
  };
}
