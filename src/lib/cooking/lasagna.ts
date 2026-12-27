import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Euler, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D,
  Quaternion, Shape, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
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
  const w = 1.7;
  const h = 1.36;
  const r = 0.4;
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);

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
  geo.computeVertexNormals();
  return geo;
}

function createPaneerShredGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.16, 0.022, 0.05, 5, 1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = x / 0.08;
    const taper = 1 - 0.55 * t * t;
    pos.setXYZ(i, x, y * taper + 0.02 * (1 - t * t) + 0.009 * t * Math.sign(z), z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPaneerCubeGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.13, 0.09, 0.12, 2, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x / 0.065, y / 0.045, z / 0.06);
    const s = r > 1 ? 1 / Math.pow(r, 0.35) : 1;
    pos.setXYZ(i, x * s, y * s, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Three-lobed serrated cilantro leaf with slender stem */
export function createCilantroLeafGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.004, -0.092);
  s.lineTo(-0.005, -0.032);
  s.quadraticCurveTo(-0.024, -0.028, -0.054, -0.026);
  s.quadraticCurveTo(-0.072, -0.012, -0.056, 0.002);
  s.quadraticCurveTo(-0.074, 0.016, -0.052, 0.028);
  s.quadraticCurveTo(-0.044, 0.04, -0.026, 0.026);
  s.lineTo(-0.016, 0.012);
  s.quadraticCurveTo(-0.036, 0.042, -0.034, 0.066);
  s.quadraticCurveTo(-0.022, 0.082, -0.01, 0.072);
  s.quadraticCurveTo(0, 0.094, 0.01, 0.072);
  s.quadraticCurveTo(0.022, 0.082, 0.034, 0.066);
  s.quadraticCurveTo(0.036, 0.042, 0.016, 0.012);
  s.lineTo(0.026, 0.026);
  s.quadraticCurveTo(0.044, 0.04, 0.052, 0.028);
  s.quadraticCurveTo(0.074, 0.016, 0.056, 0.002);
  s.quadraticCurveTo(0.072, -0.012, 0.054, -0.026);
  s.quadraticCurveTo(0.024, -0.028, 0.005, -0.032);
  s.lineTo(0.004, -0.092);
  s.closePath();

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

function createPaneerBlanketGeometry(): BufferGeometry {
  const geo = new BoxGeometry(2.22, 0.07, 1.74, 24, 2, 18);
  const pos = geo.attributes.position;
  const biases = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const angle = Math.atan2(z / 0.87, x / 1.11);
    const se = Math.pow(Math.abs(x / 1.11), 3.6) + Math.pow(Math.abs(z / 0.87), 3.6);
    if (se > 1) {
      const s = 1 / Math.pow(se, 1 / 3.6);
      x *= s;
      z *= s;
    }
    const rad = Math.min(1, Math.hypot(x / 1.11, z / 0.87));
    const wobble = 1 + (0.03 * Math.sin(angle * 4 + 1.2) + 0.02 * Math.cos(angle * 7)) * smoothstep(0.5, 1, rad);
    x *= wobble;
    z *= wobble;
    const dome = (1 - rad * rad * 0.62) * 0.03;
    const curd = (fbm2D(x / 2.22 + 0.5, z / 1.74 + 0.5, 5, 2, 919) - 0.5) * 0.028;
    pos.setXYZ(i, x, y * (1 - smoothstep(0.75, 1, rad) * 0.55) + dome + curd - smoothstep(0.72, 1, rad) * 0.028, z);
    biases[i] = 1 - Math.max(0, Math.min(1, (curd + 0.015) * 20 + (1 - rad) * 0.35));
  }
  geo.setAttribute('aBroilDelay', new Float32BufferAttribute(biases, 1));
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
    { id: 'roti-1', name: 'Whole-wheat roti', tradition: 'Indian', baseY: 0.14, explodeY: 0.48, explodeTiltZ: 0.022 },
    { id: 'makhani-1', name: 'Paneer butter masala', tradition: 'North Indian', baseY: 0.21, explodeY: 0.9, explodeTiltX: -0.018 },
    { id: 'roti-2', name: 'Middle roti sheet', tradition: 'Indo-Italian', baseY: 0.29, explodeY: 1.32, explodeTiltZ: -0.022 },
    { id: 'makhani-2', name: 'Paneer butter masala', tradition: 'North Indian', baseY: 0.36, explodeY: 1.74, explodeTiltX: 0.018 },
    { id: 'roti-3', name: 'Top roti sheet', tradition: 'Indian', baseY: 0.44, explodeY: 2.16, explodeTiltZ: 0.016 },
    { id: 'paneer-top', name: 'Shredded paneer', tradition: 'Indian', baseY: 0.5, explodeY: 2.56 },
    { id: 'garnish', name: 'Cilantro, dried rose petals', tradition: 'Indian', baseY: 0.59, explodeY: 2.94 },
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

  // --- Materials (MeshStandardMaterial where clearcoat isn't needed for fast shader compile) ---
  const ceramicMat = track(new MeshStandardMaterial({ map: textures.ceramicMap, bumpMap: textures.ceramicBump, bumpScale: 0.01, roughness: 0.24, metalness: 0.02 }));
  const rotiMat = track(new MeshStandardMaterial({ map: textures.rotiMap, bumpMap: textures.rotiBump, bumpScale: 0.034, roughnessMap: textures.rotiRough, roughness: 0.92 }));
  const makhaniMat = track(new MeshPhysicalMaterial({ map: textures.makhaniMap, bumpMap: textures.makhaniBump, bumpScale: 0.022, roughnessMap: textures.makhaniRough, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.32 }));
  const paneerCubeMat = track(new MeshStandardMaterial({ color: 0xfbf3e2, bumpMap: textures.paneerBump, bumpScale: 0.015, roughness: 0.58 }));
  const garnishMat = track(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: DoubleSide }));

  const broilUniform = { value: 0 };
  const paneerBlanketMat = track(new MeshStandardMaterial({ map: textures.paneerFreshMap, bumpMap: textures.paneerBump, bumpScale: 0.024, roughness: 0.65 }));
  paneerBlanketMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBroil = broilUniform;
    shader.uniforms.uBroiledMap = { value: textures.paneerBroiledMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aBroilDelay;\nvarying float vBroilDelay;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBroilDelay = aBroilDelay;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uBroil;\nuniform sampler2D uBroiledMap;\nvarying float vBroilDelay;`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP\nfloat lb = smoothstep(0.0, 1.0, clamp(uBroil * 1.35 - vBroilDelay * 0.42, 0.0, 1.0));\ndiffuseColor *= mix(texture2D(map, vMapUv), texture2D(uBroiledMap, vMapUv), lb);\n#endif`);
  };
  paneerBlanketMat.customProgramCacheKey = () => 'paneer-blanket-v3';

  // GPU-driven broil for 900 shreds: cream + rich golden 0xc7862e + charred tips 0x7a3c12 on top 12%
  const shredMat = track(new MeshStandardMaterial({ color: 0xffffff, bumpMap: textures.paneerBump, bumpScale: 0.014, roughness: 0.58 }));
  shredMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBroil = broilUniform;
    shader.uniforms.uColFresh = { value: new Color(0xfaf3e3) };
    shader.uniforms.uColCream = { value: new Color(0xf3e2bf) };
    shader.uniforms.uColGold = { value: new Color(0xc7862e) };
    shader.uniforms.uColChar = { value: new Color(0x7a3c12) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aBrownRank;\nattribute float aFreshTint;\nvarying float vBrownRank;\nvarying float vFreshTint;\nvarying float vTip;\nuniform float uBroil;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBrownRank = aBrownRank;\nvFreshTint = aFreshTint;\nvTip = smoothstep(0.02, 0.08, abs(position.x));\ntransformed.y += smoothstep(0.25, 1.0, uBroil * (0.35 + aBrownRank * 0.85)) * (0.005 + vTip * 0.008);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uBroil;\nuniform vec3 uColFresh;\nuniform vec3 uColCream;\nuniform vec3 uColGold;\nuniform vec3 uColChar;\nvarying float vBrownRank;\nvarying float vFreshTint;\nvarying float vTip;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 fresh = mix(uColCream, uColFresh, 0.45 + vFreshTint * 0.55);\nfloat creamT = smoothstep(0.05, 0.42, vBrownRank) * uBroil;\nfloat goldT = smoothstep(0.32, 0.72, vBrownRank) * uBroil;\nfloat charT = smoothstep(0.88, 0.96, vBrownRank) * uBroil * (0.55 + 0.45 * vTip);\nvec3 col = mix(fresh, uColCream, creamT * 0.75);\ncol = mix(col, uColGold, goldT);\ncol = mix(col, uColChar, charT);\ndiffuseColor.rgb *= col;`);
  };
  shredMat.customProgramCacheKey = () => 'paneer-shred-v3';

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
  poolMesh.position.y = 0.088;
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
  const tmpMat = new Matrix4();
  const tmpPos = new Vector3();
  const tmpQuat = new Quaternion();
  const tmpEuler = new Euler();
  const tmpScale = new Vector3();
  const tmpColor = new Color();

  for (const spec of [
    { id: 'makhani-1', w: 2.34, d: 1.86, h: 0.085, seed: 401 },
    { id: 'makhani-2', w: 2.28, d: 1.8, h: 0.08, seed: 509 },
  ]) {
    const g = addGroup(spec.id);
    const sauceMesh = new Mesh(track(createMakhaniLayerGeometry(spec.w, spec.d, spec.h, spec.seed)), makhaniMat);
    sauceMesh.castShadow = sauceMesh.receiveShadow = true;
    g.add(sauceMesh);
    pick(sauceMesh, spec.id);

    const rng = createRng(spec.seed + 17);
    const cubes = track(new InstancedMesh(cubeGeo, paneerCubeMat, 36));
    cubes.receiveShadow = true;
    for (let i = 0; i < 36; i++) {
      const peri = i < 18;
      const a = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.24;
      const r = 0.8 + rng() * 0.14;
      const px = peri ? Math.cos(a) * spec.w * 0.5 * r : (rng() - 0.5) * spec.w * 0.74;
      const pz = peri ? Math.sin(a) * spec.d * 0.5 * r : (rng() - 0.5) * spec.d * 0.74;
      tmpPos.set(px, peri ? (rng() - 0.35) * 0.032 : 0.018 + rng() * 0.025, pz);
      tmpQuat.setFromEuler(tmpEuler.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6));
      const s = 0.74 + rng() * 0.45;
      cubes.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s * 0.8, s)));
      cubes.setColorAt(i, tmpColor.setRGB(0.96 - rng() * 0.07, 0.87 - rng() * 0.1, 0.71 - rng() * 0.12, SRGBColorSpace));
    }
    cubes.instanceMatrix.needsUpdate = true;
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    g.add(cubes);
    pick(cubes, spec.id);
  }

  // --- Layer 6: Shredded Paneer (Low Blanket + 900 Fine Shreds, Exact Quantile Broil Rank) ---
  const paneerTopGroup = addGroup('paneer-top');
  const blanketMesh = new Mesh(track(createPaneerBlanketGeometry()), paneerBlanketMat);
  blanketMesh.castShadow = blanketMesh.receiveShadow = true;
  paneerTopGroup.add(blanketMesh);
  pick(blanketMesh, 'paneer-top');

  const shredCount = 900;
  const shredGeo = track(createPaneerShredGeometry());
  const shreds = track(new InstancedMesh(shredGeo, shredMat, shredCount));
  shreds.receiveShadow = true;

  const shredRng = createRng(777);
  const scores: Array<{ idx: number; score: number }> = [];
  const freshTints = new Float32Array(shredCount);
  let placed = 0;
  while (placed < shredCount) {
    const nx = (shredRng() * 2 - 1) * 0.98;
    const nz = (shredRng() * 2 - 1) * 0.98;
    if (Math.pow(Math.abs(nx), 3.6) + Math.pow(Math.abs(nz), 3.6) > 1) continue;
    const rad = Math.min(1, Math.hypot(nx, nz));
    const fluff = shredRng() * 0.045;
    const py = 0.03 + (1 - rad * rad * 0.62) * 0.03 - smoothstep(0.72, 1, rad) * 0.025 + fluff;
    tmpPos.set(nx * 1.08, py, nz * 0.85);
    tmpQuat.setFromEuler(tmpEuler.set((shredRng() - 0.5) * 0.48, shredRng() * Math.PI * 2, (shredRng() - 0.5) * 0.48));
    shreds.setMatrixAt(placed, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(0.72 + shredRng() * 0.65, 0.78 + shredRng() * 0.55, 0.76 + shredRng() * 0.52)));
    // Exact quantile score so literally the top 12% of shreds get charred tips while cream & gold coexist
    scores.push({ idx: placed, score: (fluff / 0.045) * 0.72 + (1 - rad) * 0.12 + shredRng() * 0.18 });
    freshTints[placed] = shredRng();
    placed++;
  }
  scores.sort((a, b) => a.score - b.score);
  const brownRanks = new Float32Array(shredCount);
  for (let r = 0; r < shredCount; r++) brownRanks[scores[r].idx] = r / (shredCount - 1);

  shredGeo.setAttribute('aBrownRank', new InstancedBufferAttribute(brownRanks, 1));
  shredGeo.setAttribute('aFreshTint', new InstancedBufferAttribute(freshTints, 1));
  shreds.instanceMatrix.needsUpdate = true;
  paneerTopGroup.add(shreds);
  pick(shreds, 'paneer-top');

  // --- Layer 7: Sparse Real Cilantro (10 @ 1.6x) & Dusty Rose Petals (6) ---
  const garnishGroup = addGroup('garnish');
  const gRng = createRng(953);
  const clusters: Array<[number, number]> = [[-0.22, -0.05], [0.26, 0.08], [-0.04, 0.24], [0.36, -0.18]];

  const cilantro = track(new InstancedMesh(track(createCilantroLeafGeometry()), garnishMat, 10));
  cilantro.receiveShadow = true;
  for (let i = 0; i < 10; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const px = cx + (gRng() - 0.5) * 0.42;
    const pz = cz + (gRng() - 0.5) * 0.32;
    const rad = Math.min(1, Math.hypot(px / 1.08, pz / 0.85));
    tmpPos.set(px, 0.008 + (1 - rad * rad * 0.55) * 0.028 + gRng() * 0.016, pz);
    tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.34, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.34));
    const s = 1.45 + gRng() * 0.35;
    cilantro.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s, s)));
    cilantro.setColorAt(i, tmpColor.setRGB(0.2 + gRng() * 0.08, 0.36 + gRng() * 0.1, 0.12 + gRng() * 0.06, SRGBColorSpace));
  }
  cilantro.instanceMatrix.needsUpdate = true;
  if (cilantro.instanceColor) cilantro.instanceColor.needsUpdate = true;
  garnishGroup.add(cilantro);
  pick(cilantro, 'garnish');

  const roses = track(new InstancedMesh(track(createRosePetalGeometry()), garnishMat, 6));
  roses.receiveShadow = true;
  for (let i = 0; i < 6; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const px = cx + (gRng() - 0.5) * 0.52;
    const pz = cz + (gRng() - 0.5) * 0.38;
    const rad = Math.min(1, Math.hypot(px / 1.08, pz / 0.85));
    tmpPos.set(px, 0.014 + (1 - rad * rad * 0.55) * 0.028 + gRng() * 0.018, pz);
    tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.42, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.42));
    const s = 1.15 + gRng() * 0.35;
    roses.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s, s)));
    roses.setColorAt(i, tmpColor.setRGB(0.62 + gRng() * 0.1, 0.32 + gRng() * 0.08, 0.36 + gRng() * 0.08, SRGBColorSpace));
  }
  roses.instanceMatrix.needsUpdate = true;
  if (roses.instanceColor) roses.instanceColor.needsUpdate = true;
  garnishGroup.add(roses);
  pick(roses, 'garnish');

  // --- Soft Oven Steam ---
  const steamGroup = new Group();
  root.add(steamGroup);
  const steamSprites = Array.from({ length: 8 }, () => {
    const mat = track(new SpriteMaterial({ map: shared.steamMap, color: 0xe6dfd6, transparent: true, opacity: 0, depthWrite: false }));
    const sprite = new Sprite(mat);
    sprite.visible = false;
    steamGroup.add(sprite);
    return { sprite, mat, baseX: (gRng() - 0.5) * 1.25, baseZ: (gRng() - 0.5) * 0.9, phase: gRng(), speed: 0.18 + gRng() * 0.09 };
  });

  let broilProgress = 0;
  let broilAnimActive = false;
  let broilTimer = 0;
  let broilHeatPulse = 0;
  let steamCooldown = 0;

  const applyBroil = (b: number) => {
    broilUniform.value = b;
    paneerBlanketMat.roughness = 0.65 - b * 0.18;
    shredMat.roughness = 0.58 - b * 0.16;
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

      steamGroup.position.y = layers[6].baseY + (layers[6].explodeY - layers[6].baseY) * explode + 0.14;
      const strength = reducedMotion ? 0 : broilProgress * (broilAnimActive ? 1 : smoothstep(0, 2, steamCooldown)) * 0.14 * (1 - explode * 0.5);
      for (let i = 0; i < steamSprites.length; i++) {
        const sp = steamSprites[i];
        sp.sprite.visible = strength >= 0.004;
        if (!sp.sprite.visible) continue;
        const life = (sp.phase + elapsed * sp.speed) % 1;
        sp.sprite.position.set(sp.baseX + Math.sin(elapsed * 1.05 + i) * 0.09 * life, life * 0.78, sp.baseZ + Math.cos(elapsed * 0.85 + i * 1.3) * 0.06 * life);
        const sc = 0.38 + life * 0.56;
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
