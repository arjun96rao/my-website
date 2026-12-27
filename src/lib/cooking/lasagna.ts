import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Euler, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Object3D, Quaternion, Shape, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { createRng, fbm2D, LasagnaTextures, SharedTextures, smoothstep } from './textures';
import { DishController, LayerInfo } from './types';

function createRotiSheetGeometry(w: number, d: number, thickness: number, seed: number): BufferGeometry {
  const geo = new BoxGeometry(w, thickness, d, 30, 1, 24);
  const pos = geo.attributes.position;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const rng = createRng(seed);
  const blisters = Array.from({ length: 12 }, () => ({
    x: (rng() - 0.5) * w * 0.82,
    z: (rng() - 0.5) * d * 0.82,
    r: 0.13 + rng() * 0.18,
    h: 0.026 + rng() * 0.036,
  }));

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const angle = Math.atan2(z / hd, x / hw);
    const se = Math.pow(Math.abs(x / hw), 4.2) + Math.pow(Math.abs(z / hd), 4.2);
    if (se > 1) {
      const s = 1 / Math.pow(se, 1 / 4.2);
      x *= s;
      z *= s;
    }
    const rad = Math.min(1, Math.hypot(x / hw, z / hd));
    const wobble =
      1 +
      (0.042 * Math.sin(angle * 3 + seed * 1.1) +
        0.026 * Math.cos(angle * 5 - seed * 0.7) +
        0.016 * Math.sin(angle * 8 + seed * 2.3)) *
        smoothstep(0.35, 1, rad);
    x *= wobble;
    z *= wobble;

    const wave = (fbm2D(x / w + 0.5, z / d + 0.5, 3, 2, seed) - 0.5) * 0.075;
    const edgeFactor = smoothstep(0.56, 1, rad);
    const curl = edgeFactor * edgeFactor * 0.125 * (Math.sin(angle * 2 + seed * 1.7) * 0.45 + 0.65);

    let blisterH = 0;
    if (y > 0) {
      for (const bl of blisters) {
        const d2 = (x - bl.x) ** 2 + (z - bl.z) ** 2;
        if (d2 < bl.r * bl.r) {
          const t = 1 - d2 / (bl.r * bl.r);
          blisterH += bl.h * t * t;
        }
      }
    }
    pos.setXYZ(i, x, y * (1 - edgeFactor * 0.28) + wave + curl + blisterH, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createMakhaniLayerGeometry(w: number, d: number, h: number, seed: number): BufferGeometry {
  const geo = new BoxGeometry(w, h, d, 28, 3, 22);
  const pos = geo.attributes.position;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const hh = h * 0.5;
  const rng = createRng(seed);
  const drips = Array.from({ length: 14 }, (_, i) => ({
    angle: (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.35,
    width: 0.16 + rng() * 0.18,
    drop: 0.032 + rng() * 0.055,
    bulge: 0.045 + rng() * 0.065,
  }));

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / hh;
    const angle = Math.atan2(z / hd, x / hw);
    const se = Math.pow(Math.abs(x / hw), 3.6) + Math.pow(Math.abs(z / hd), 3.6);
    if (se > 1) {
      const s = 1 / Math.pow(se, 1 / 3.6);
      x *= s;
      z *= s;
    }

    const rad = Math.min(1, Math.hypot(x / hw, z / hd));
    const edgeMask = smoothstep(0.55, 1, rad);
    const organic = 0.035 * Math.sin(angle * 3 + seed) + 0.025 * Math.cos(angle * 5 - seed * 1.3) + 0.018 * Math.sin(angle * 7 + seed * 0.5);
    const pillow = Math.cos(ny * Math.PI * 0.44);

    let dripDrop = 0;
    let dripOut = 0;
    if (edgeMask > 0.01) {
      for (const dr of drips) {
        let da = angle - dr.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const wt = Math.exp(-(da * da) / (2 * dr.width * dr.width));
        dripDrop += dr.drop * wt;
        dripOut += dr.bulge * wt;
      }
    }

    const swirl = (fbm2D(x / w + 0.5, z / d + 0.5, 4, 2, seed) - 0.5) * 0.036;
    const sideScale = 1 + edgeMask * (organic + dripOut - (1 - pillow) * 0.065);
    x *= sideScale;
    z *= sideScale;
    const edgePinch = 1 - smoothstep(0.74, 1, rad) * 0.38;
    pos.setXYZ(i, x, y * edgePinch + swirl * (0.45 + 0.55 * (1 - edgeMask)) - edgeMask * smoothstep(0.15, -1, ny) * dripDrop, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createStonewarePlatterGeometry(): BufferGeometry {
  const shape = new Shape();
  const w = 1.7, h = 1.36, r = 0.4;
  shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r); shape.quadraticCurveTo(w, h, w - r, h); shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r); shape.lineTo(-w, -h + r); shape.quadraticCurveTo(-w, -h, -w + r, -h);

  const geo = new ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.06, bevelSegments: 4, curveSegments: 14 });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.03) {
      const d = Math.pow(Math.pow(Math.abs(x / 1.74), 3.6) + Math.pow(Math.abs(z / 1.4), 3.6), 1 / 3.6);
      const rim = smoothstep(0.76, 1, d);
      pos.setY(i, y + rim * 0.095 - (1 - smoothstep(0.68, 0.9, d)) * 0.028 + rim * 0.008 * Math.sin(Math.atan2(z, x) * 3 + 0.6));
    }
  }
  geo.translate(0, 0.035, 0);
  geo.computeVertexNormals();
  return geo;
}

function createPaneerShredGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.24, 0.015, 0.028, 6, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = x / 0.12;
    const taper = 1 - 0.42 * t * t;
    pos.setXYZ(i, x, y * taper + 0.016 * (1 - t * t), z * taper + 0.025 * (1 - t * t) + 0.011 * Math.sin(t * Math.PI));
  }
  geo.computeVertexNormals();
  return geo;
}

function createPaneerCrumbleGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.044, 0.028, 0.038, 1, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const j = 1 + 0.18 * Math.sin(x * 90 + z * 70) * Math.cos(y * 110);
    pos.setXYZ(i, x * j, y * (0.9 + 0.14 * Math.sign(x * z)), z * j);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPaneerCubeGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.145, 0.125, 0.135, 2, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x / 0.0725, y / 0.0625, z / 0.0675);
    const s = r > 1 ? 1 / Math.pow(r, 0.28) : 1;
    pos.setXYZ(i, x * s, y * s, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createCilantroLeafGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.004, -0.092); s.lineTo(-0.005, -0.032);
  s.quadraticCurveTo(-0.024, -0.028, -0.054, -0.026); s.quadraticCurveTo(-0.072, -0.012, -0.056, 0.002);
  s.quadraticCurveTo(-0.074, 0.016, -0.052, 0.028); s.quadraticCurveTo(-0.044, 0.04, -0.026, 0.026);
  s.lineTo(-0.016, 0.012); s.quadraticCurveTo(-0.036, 0.042, -0.034, 0.066);
  s.quadraticCurveTo(-0.022, 0.082, -0.01, 0.072); s.quadraticCurveTo(0, 0.094, 0.01, 0.072);
  s.quadraticCurveTo(0.022, 0.082, 0.034, 0.066); s.quadraticCurveTo(0.036, 0.042, 0.016, 0.012);
  s.lineTo(0.026, 0.026); s.quadraticCurveTo(0.044, 0.04, 0.052, 0.028);
  s.quadraticCurveTo(0.074, 0.016, 0.056, 0.002); s.quadraticCurveTo(0.072, -0.012, 0.054, -0.026);
  s.quadraticCurveTo(0.024, -0.028, 0.005, -0.032); s.lineTo(0.004, -0.092); s.closePath();

  const geo = new ExtrudeGeometry(s, { depth: 0.0035, bevelEnabled: false, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, pos.getY(i) + Math.abs(x) * 0.16 + 0.014 * Math.sin((z + 0.09) * 14) - Math.max(0, -z) * 0.08);
  }
  geo.computeVertexNormals();
  return geo;
}

function createRosePetalGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, -0.078);
  s.bezierCurveTo(-0.028, -0.055, -0.062, -0.005, -0.048, 0.044);
  s.quadraticCurveTo(-0.026, 0.078, -0.004, 0.068);
  s.quadraticCurveTo(0.014, 0.082, 0.044, 0.052);
  s.bezierCurveTo(0.064, 0.004, 0.032, -0.052, 0, -0.078);

  const geo = new ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, pos.getY(i) + x * x * 5.2 + z * z * 1.4 + 0.007 * Math.sin(x * 46) * smoothstep(-0.02, -0.07, z));
  }
  geo.computeVertexNormals();
  return geo;
}

function broilPatchScore(nx: number, nz: number, rad: number): number {
  const u = nx * 0.5 + 0.5;
  const v = nz * 0.5 + 0.5;
  return fbm2D(u, v, 3, 2, 811) * 0.56 + fbm2D(u, v, 5, 2, 829) * 0.28 + (1 - rad * rad) * 0.16;
}

function createPaneerBlanketGeometry(): BufferGeometry {
  const geo = new BoxGeometry(2.38, 0.075, 1.9, 24, 2, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const angle = Math.atan2(z / 0.95, x / 1.19);
    const se = Math.pow(Math.abs(x / 1.19), 3.6) + Math.pow(Math.abs(z / 0.95), 3.6);
    if (se > 1) {
      const s = 1 / Math.pow(se, 1 / 3.6);
      x *= s;
      z *= s;
    }
    const rad = Math.min(1, Math.hypot(x / 1.19, z / 0.95));
    const wobble = 1 + (0.032 * Math.sin(angle * 4 + 1.2) + 0.022 * Math.cos(angle * 7)) * smoothstep(0.5, 1, rad);
    x *= wobble;
    z *= wobble;
    const dome = (1 - rad * rad * 0.76) * 0.064;
    const curd = (fbm2D(x / 2.38 + 0.5, z / 1.9 + 0.5, 5, 2, 919) - 0.5) * 0.026;
    pos.setXYZ(i, x, y * (1 - smoothstep(0.75, 1, rad) * 0.58) + dome + curd - smoothstep(0.74, 1, rad) * 0.03, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createLasagnaDish(
  textures: LasagnaTextures,
  shared: SharedTextures,
  broilLight: DirectionalLight,
): DishController {
  const root = new Group();
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => (disposables.push(item), item);
  const pickMeshes: Object3D[] = [];
  const layerGroups = new Map<string, Group>();

  const layers: LayerInfo[] = [
    { id: 'platter', name: 'Stoneware platter', tradition: 'Bakeware', baseY: 0.0, explodeY: 0.0 },
    { id: 'roti-1', name: 'Whole-wheat roti', tradition: 'Indian', baseY: 0.16, explodeY: 0.48, explodeTiltZ: 0.022 },
    { id: 'makhani-1', name: 'Paneer butter masala', tradition: 'North Indian', baseY: 0.23, explodeY: 0.9, explodeTiltX: -0.018 },
    { id: 'roti-2', name: 'Middle roti sheet', tradition: 'Indo-Italian', baseY: 0.31, explodeY: 1.32, explodeTiltZ: -0.022 },
    { id: 'makhani-2', name: 'Paneer butter masala', tradition: 'North Indian', baseY: 0.38, explodeY: 1.74, explodeTiltX: 0.018 },
    { id: 'roti-3', name: 'Top roti sheet', tradition: 'Indian', baseY: 0.46, explodeY: 2.16, explodeTiltZ: 0.016 },
    { id: 'paneer-top', name: 'Shredded paneer', tradition: 'Indian', baseY: 0.52, explodeY: 2.56 },
    { id: 'garnish', name: 'Cilantro, dried rose petals', tradition: 'Indian', baseY: 0.64, explodeY: 2.94 },
  ];

  const addGroup = (id: string) => {
    const g = new Group();
    g.userData.layerId = id;
    layerGroups.set(id, g);
    root.add(g);
    return g;
  };
  const pick = (obj: Object3D, id: string) => {
    obj.userData.layerId = id;
    pickMeshes.push(obj);
  };

  // Two shared MeshStandardMaterial shader programs: textured (4 materials) and instanced colored (3 materials)
  const ceramicMat = track(new MeshStandardMaterial({ map: textures.ceramicMap, bumpMap: textures.ceramicBump, bumpScale: 0.01, roughnessMap: shared.whiteMap, roughness: 0.24, metalness: 0.02 }));
  const rotiMat = track(new MeshStandardMaterial({ map: textures.rotiMap, bumpMap: textures.rotiBump, bumpScale: 0.034, roughnessMap: textures.rotiRough, roughness: 0.92 }));
  const makhaniMat = track(new MeshStandardMaterial({ map: textures.makhaniMap, bumpMap: textures.makhaniBump, bumpScale: 0.02, roughnessMap: textures.makhaniRough, roughness: 0.72, metalness: 0.04, envMapIntensity: 1.55, emissive: 0x421502, emissiveIntensity: 0.16 }));
  const paneerBlanketMat = track(new MeshStandardMaterial({ map: textures.paneerFreshMap, bumpMap: textures.paneerBump, bumpScale: 0.024, roughnessMap: shared.whiteMap, roughness: 0.62 }));
  const paneerCubeMat = track(new MeshStandardMaterial({ color: 0xffffff, emissive: 0x24201a, emissiveIntensity: 0.12, roughness: 0.48, side: DoubleSide }));
  const shredMat = track(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, side: DoubleSide }));
  const garnishMat = track(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.54, side: DoubleSide }));

  // --- Layer 0: Stoneware Platter & Base Masala Pool ---
  const platterGroup = addGroup('platter');
  const platterMesh = new Mesh(track(createStonewarePlatterGeometry()), ceramicMat);
  platterMesh.castShadow = platterMesh.receiveShadow = true;
  platterGroup.add(platterMesh);
  pick(platterMesh, 'platter');

  const poolGeo = track(new CylinderGeometry(1.36, 1.4, 0.02, 30));
  poolGeo.scale(1.04, 1, 0.8);
  const pp = poolGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i);
    const z = pp.getZ(i);
    const a = Math.atan2(z, x);
    const w = 1 + 0.045 * Math.sin(a * 3 + 0.4) + 0.025 * Math.cos(a * 5 - 1.1);
    pp.setX(i, x * w);
    pp.setZ(i, z * w);
  }
  poolGeo.computeVertexNormals();
  const poolMesh = new Mesh(poolGeo, makhaniMat);
  poolMesh.position.y = 0.112;
  poolMesh.receiveShadow = true;
  platterGroup.add(poolMesh);
  pick(poolMesh, 'platter');

  // --- Layers 1, 3, 5: Three Blistered Whole-Wheat Roti Sheets ---
  for (const spec of [
    { id: 'roti-1', w: 2.66, d: 2.12, seed: 101, rotY: 0.05 },
    { id: 'roti-2', w: 2.62, d: 2.08, seed: 207, rotY: -0.055 },
    { id: 'roti-3', w: 2.54, d: 2.02, seed: 313, rotY: 0.038 },
  ]) {
    const g = addGroup(spec.id);
    const mesh = new Mesh(track(createRotiSheetGeometry(spec.w, spec.d, 0.054, spec.seed)), rotiMat);
    mesh.rotation.y = spec.rotY;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    pick(mesh, spec.id);
  }

  // --- Layers 2 & 4: Creamy Orange Masala + Soft Paneer Cubes ---
  const cubeGeo = track(createPaneerCubeGeometry());
  const tmpMat = new Matrix4(), tmpPos = new Vector3(), tmpQuat = new Quaternion(), tmpEuler = new Euler(), tmpScale = new Vector3(), tmpColor = new Color();

  for (const spec of [
    { id: 'makhani-1', w: 2.34, d: 1.86, h: 0.085, seed: 401 },
    { id: 'makhani-2', w: 2.28, d: 1.8, h: 0.08, seed: 509 },
  ]) {
    const g = addGroup(spec.id);
    const sauceMesh = new Mesh(track(createMakhaniLayerGeometry(spec.w, spec.d, spec.h, spec.seed)), makhaniMat);
    sauceMesh.castShadow = true;
    g.add(sauceMesh);
    pick(sauceMesh, spec.id);

    const rng = createRng(spec.seed + 17);
    const cubes = track(new InstancedMesh(cubeGeo, paneerCubeMat, 36));
    for (let i = 0; i < 36; i++) {
      const peri = i < 16;
      const a = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.24;
      const r = 0.78 + rng() * 0.14;
      const px = peri ? Math.cos(a) * spec.w * 0.5 * r : (rng() - 0.5) * spec.w * 0.72;
      const pz = peri ? Math.sin(a) * spec.d * 0.5 * r : (rng() - 0.5) * spec.d * 0.72;
      tmpPos.set(px, peri ? 0.008 + rng() * 0.024 : 0.026 + rng() * 0.02, pz);
      tmpQuat.setFromEuler(tmpEuler.set(rng() * 0.35, rng() * Math.PI * 2, rng() * 0.35));
      const s = 0.8 + rng() * 0.38;
      cubes.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s * 0.88, s)));
      cubes.setColorAt(i, tmpColor.setRGB(0.99 - rng() * 0.02, 0.97 - rng() * 0.025, 0.93 - rng() * 0.03, SRGBColorSpace));
    }
    cubes.instanceMatrix.needsUpdate = true;
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    g.add(cubes);
    pick(cubes, spec.id);
  }

  const paneerTopGroup = addGroup('paneer-top');
  const blanketMesh = new Mesh(track(createPaneerBlanketGeometry()), paneerBlanketMat);
  blanketMesh.castShadow = blanketMesh.receiveShadow = true;
  paneerTopGroup.add(blanketMesh);
  pick(blanketMesh, 'paneer-top');

  const shredCount = 1020;
  const shredGeo = track(createPaneerShredGeometry());
  const shreds = track(new InstancedMesh(shredGeo, shredMat, shredCount));
  shreds.receiveShadow = true;

  const shredRng = createRng(777);
  const scores: Array<{ idx: number; score: number }> = [];
  const freshTints = new Float32Array(shredCount);
  let placed = 0;
  while (placed < shredCount) {
    const nx = (shredRng() * 2 - 1) * 0.99;
    const nz = (shredRng() * 2 - 1) * 0.99;
    if (Math.pow(Math.abs(nx), 3.6) + Math.pow(Math.abs(nz), 3.6) > 1.02) continue;
    const rad = Math.min(1, Math.hypot(nx, nz));
    const fluff = shredRng() * 0.044;
    const py = 0.032 + (1 - rad * rad * 0.76) * 0.064 - smoothstep(0.76, 1, rad) * 0.026 + fluff;
    tmpPos.set(nx * 1.21, py, nz * 0.96);
    tmpQuat.setFromEuler(tmpEuler.set((shredRng() - 0.5) * 0.42, shredRng() * Math.PI * 2, (shredRng() - 0.5) * 0.42));
    shreds.setMatrixAt(placed, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(0.55 + shredRng() * 0.95, 0.75 + shredRng() * 0.55, 0.75 + shredRng() * 0.45)));
    scores.push({ idx: placed, score: broilPatchScore(nx, nz, rad) + (shredRng() - 0.5) * 0.06 + (fluff / 0.044) * 0.04 });
    freshTints[placed] = shredRng();
    placed++;
  }
  scores.sort((a, b) => a.score - b.score);
  const brownRanks = new Float32Array(shredCount);
  for (let r = 0; r < shredCount; r++) brownRanks[scores[r].idx] = r / (shredCount - 1);
  shreds.instanceMatrix.needsUpdate = true;
  paneerTopGroup.add(shreds);
  pick(shreds, 'paneer-top');

  const crumbleCount = 150;
  const crumbleGeo = track(createPaneerCrumbleGeometry());
  const crumbles = track(new InstancedMesh(crumbleGeo, shredMat, crumbleCount));
  crumbles.receiveShadow = true;
  const cScores: Array<{ idx: number; score: number }> = [];
  const cFresh = new Float32Array(crumbleCount);
  let cPlaced = 0;
  while (cPlaced < crumbleCount) {
    const nx = (shredRng() * 2 - 1) * 1.02;
    const nz = (shredRng() * 2 - 1) * 1.02;
    if (Math.pow(Math.abs(nx), 3.6) + Math.pow(Math.abs(nz), 3.6) > 1.08) continue;
    const rad = Math.min(1, Math.hypot(nx, nz));
    const py = 0.03 + (1 - rad * rad * 0.76) * 0.062 - smoothstep(0.76, 1, rad) * 0.026 + shredRng() * 0.032;
    tmpPos.set(nx * 1.22, py, nz * 0.97);
    tmpQuat.setFromEuler(tmpEuler.set(shredRng() * 2, shredRng() * Math.PI * 2, shredRng() * 2));
    const s = 0.7 + shredRng() * 0.85;
    crumbles.setMatrixAt(cPlaced, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s * 0.8, s)));
    cScores.push({ idx: cPlaced, score: broilPatchScore(nx, nz, rad) + (shredRng() - 0.5) * 0.06 });
    cFresh[cPlaced] = shredRng();
    cPlaced++;
  }
  cScores.sort((a, b) => a.score - b.score);
  const cRanks = new Float32Array(crumbleCount);
  for (let r = 0; r < crumbleCount; r++) cRanks[cScores[r].idx] = r / (crumbleCount - 1);
  crumbles.instanceMatrix.needsUpdate = true;
  paneerTopGroup.add(crumbles);
  pick(crumbles, 'paneer-top');

  const garnishGroup = addGroup('garnish');
  const gRng = createRng(953);
  const clusters: Array<[number, number]> = [[-0.28, -0.08], [0.3, 0.1], [-0.06, 0.28], [0.42, -0.22], [-0.46, 0.16]];

  const cilantro = track(new InstancedMesh(track(createCilantroLeafGeometry()), garnishMat, 12));
  cilantro.receiveShadow = true;
  for (let i = 0; i < 12; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const px = cx + (gRng() - 0.5) * 0.44;
    const pz = cz + (gRng() - 0.5) * 0.34;
    const rad = Math.min(1, Math.hypot(px / 1.19, pz / 0.95));
    tmpPos.set(px, 0.004 + (1 - rad * rad * 0.72) * 0.044 + gRng() * 0.016, pz);
    tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.3, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.3));
    const s = 1.85 + gRng() * 0.42;
    cilantro.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s, s)));
    cilantro.setColorAt(i, tmpColor.setRGB(0.18 + gRng() * 0.08, 0.44 + gRng() * 0.12, 0.14 + gRng() * 0.06, SRGBColorSpace));
  }
  cilantro.instanceMatrix.needsUpdate = true;
  if (cilantro.instanceColor) cilantro.instanceColor.needsUpdate = true;
  garnishGroup.add(cilantro);
  pick(cilantro, 'garnish');

  const roses = track(new InstancedMesh(track(createRosePetalGeometry()), garnishMat, 8));
  roses.receiveShadow = true;
  for (let i = 0; i < 8; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const px = cx + (gRng() - 0.5) * 0.56;
    const pz = cz + (gRng() - 0.5) * 0.4;
    const rad = Math.min(1, Math.hypot(px / 1.19, pz / 0.95));
    tmpPos.set(px, 0.01 + (1 - rad * rad * 0.72) * 0.044 + gRng() * 0.018, pz);
    tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.38, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.38));
    const s = 1.5 + gRng() * 0.4;
    roses.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s, s)));
    roses.setColorAt(i, tmpColor.setRGB(0.68 + gRng() * 0.1, 0.24 + gRng() * 0.09, 0.34 + gRng() * 0.08, SRGBColorSpace));
  }
  roses.instanceMatrix.needsUpdate = true;
  if (roses.instanceColor) roses.instanceColor.needsUpdate = true;
  garnishGroup.add(roses);
  pick(roses, 'garnish');

  const steamGroup = new Group();
  root.add(steamGroup);
  const steamSprites = Array.from({ length: 10 }, () => {
    const mat = track(new SpriteMaterial({ map: shared.steamMap, color: 0xded6cc, transparent: true, opacity: 0, depthWrite: false }));
    const sprite = new Sprite(mat);
    sprite.visible = false;
    steamGroup.add(sprite);
    return { sprite, mat, baseX: (gRng() - 0.5) * 1.4, baseZ: (gRng() - 0.5) * 0.95, phase: gRng(), speed: 0.18 + gRng() * 0.09 };
  });

  const colFresh = new Color(0xfbf4e4);
  const colCream = new Color(0xf2deb6);
  const colGold = new Color(0xd28e2e);
  const colToast = new Color(0x7a3a10);
  const colBlanketFresh = new Color(0xffffff);
  const colBlanketBroil = new Color(0xebd29e);

  const tintBroilMesh = (mesh: InstancedMesh, ranks: Float32Array, tints: Float32Array, b: number) => {
    for (let i = 0; i < ranks.length; i++) {
      const rank = ranks[i];
      tmpColor.copy(colCream).lerp(colFresh, 0.62 + tints[i] * 0.38);
      if (b > 0.001) {
        const creamT = smoothstep(0, 0.35, rank) * b;
        const goldT = smoothstep(0.36, 0.66, rank) * b;
        const toastT = smoothstep(0.83, 0.94, rank) * b;
        tmpColor.lerp(colCream, (0.55 + 0.45 * creamT) * b).lerp(colGold, goldT).lerp(colToast, toastT);
      }
      mesh.setColorAt(i, tmpColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  let broilProgress = 0;
  let broilAnimActive = false;
  let broilTimer = 0;
  let broilHeatPulse = 0;
  let steamCooldown = 0;

  const applyBroil = (b: number) => {
    tintBroilMesh(shreds, brownRanks, freshTints, b);
    tintBroilMesh(crumbles, cRanks, cFresh, b);
    paneerBlanketMat.color.copy(colBlanketFresh).lerp(colBlanketBroil, b);
    paneerBlanketMat.roughness = 0.62 - b * 0.18;
    shredMat.roughness = 0.56 - b * 0.16;
  };
  applyBroil(0);

  return {
    id: 'lasagna',
    root,
    layers,
    pickMeshes,
    triggerAction(reducedMotion: boolean) {
      if (broilAnimActive) return false;
      if (reducedMotion) {
        broilProgress = broilProgress > 0.5 ? 0 : 1;
        broilHeatPulse = steamCooldown = 0;
        applyBroil(broilProgress);
        return true;
      }
      broilProgress = broilTimer = 0;
      broilAnimActive = true;
      steamCooldown = 5.0;
      applyBroil(0);
      return true;
    },
    isActionComplete: () => broilProgress >= 0.98 && !broilAnimActive,
    isActionActive: () => broilAnimActive,
    prepareForCompile() {
      const prev = steamSprites.map((s) => s.sprite.visible);
      for (const s of steamSprites) s.sprite.visible = true;
      return () => steamSprites.forEach((s, i) => (s.sprite.visible = prev[i]));
    },
    update(dt, elapsed, explode, hoveredLayerId, reducedMotion) {
      if (broilAnimActive) {
        broilTimer += dt;
        const t = Math.min(1, broilTimer / 2.25);
        broilProgress = smoothstep(0, 1, t);
        broilHeatPulse = Math.sin(t * Math.PI) * 1.35;
        applyBroil(broilProgress);
        if (t >= 1) {
          broilAnimActive = false;
          broilHeatPulse = 0;
        }
      } else {
        broilHeatPulse = Math.max(0, broilHeatPulse - dt * 3);
        if (steamCooldown > 0) steamCooldown = Math.max(0, steamCooldown - dt);
      }

      broilLight.intensity = root.visible ? broilHeatPulse : 0;

      for (let i = 0; i < layers.length; i++) {
        const info = layers[i];
        const g = layerGroups.get(info.id)!;
        const hover = hoveredLayerId === info.id ? 0.04 + explode * 0.035 : 0;
        const float = !reducedMotion && explode > 0.02 ? Math.sin(elapsed * 1.55 + i * 0.85) * 0.014 * explode : 0;
        g.position.y = info.baseY + (info.explodeY - info.baseY) * explode + hover + float;
        g.rotation.x = (info.explodeTiltX ?? 0) * explode;
        g.rotation.z = (info.explodeTiltZ ?? 0) * explode;
      }

      steamGroup.position.y = layers[6].baseY + (layers[6].explodeY - layers[6].baseY) * explode + 0.12;
      const strength = reducedMotion ? 0 : broilProgress * (broilAnimActive ? 1 : smoothstep(0, 2, steamCooldown)) * 0.56 * (1 - explode * 0.5);
      for (let i = 0; i < steamSprites.length; i++) {
        const sp = steamSprites[i];
        sp.sprite.visible = strength >= 0.004;
        if (!sp.sprite.visible) continue;
        const life = (sp.phase + elapsed * sp.speed) % 1;
        sp.sprite.position.set(sp.baseX + Math.sin(elapsed * 1.05 + i) * 0.09 * life, life * 0.68, sp.baseZ + Math.cos(elapsed * 0.85 + i * 1.3) * 0.06 * life);
        const sc = 0.48 + life * 0.66;
        sp.sprite.scale.set(sc, sc, 1);
        sp.mat.opacity = Math.sin(life * Math.PI) * strength;
      }

      return !reducedMotion && (broilAnimActive || broilHeatPulse > 0.001 || steamCooldown > 0 || explode > 0.02);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
