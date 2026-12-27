import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Euler,
  ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Path, Quaternion, Shape,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three';
import { createCilantroLeafGeometry } from './lasagna';
import { createRng, fbm2D, ShakshukaTextures, SharedTextures, smoothstep } from './textures';
import { DishController, LayerInfo } from './types';

function createSkilletBodyGeometry(): BufferGeometry {
  const pts = [
    [0, 0.1], [1.4, 0.1], [1.56, 0.13], [1.66, 0.22], [1.82, 0.48], [1.89, 0.61],
    [1.92, 0.64], [1.98, 0.645], [2.03, 0.635], [2.06, 0.58], [1.84, 0.14], [1.7, 0.04], [1.48, 0], [0, 0],
  ].map(([x, y]) => new Vector2(x, y));

  const geo = new LatheGeometry(pts, 56);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.36) {
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const spout = (Math.exp(-((a - Math.PI / 2) ** 2) / 0.045) + Math.exp(-((a + Math.PI / 2) ** 2) / 0.045)) * smoothstep(0.38, 0.62, y);
      if (spout > 0.001) {
        const nr = r + spout * 0.14;
        pos.setXYZ(i, (x / r) * nr, y + spout * 0.024, (z / r) * nr);
      }
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function scaleUvs(geo: BufferGeometry, sx: number, sy: number): BufferGeometry {
  const uv = geo.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  return geo;
}

function createSkilletHandleGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, -0.22); s.lineTo(1.32, -0.17); s.quadraticCurveTo(1.56, -0.15, 1.56, 0);
  s.quadraticCurveTo(1.56, 0.15, 1.32, 0.17); s.lineTo(0, 0.22); s.closePath();
  const h = new Path();
  h.moveTo(1.06, 0); h.quadraticCurveTo(1.22, -0.075, 1.36, -0.06);
  h.quadraticCurveTo(1.44, 0, 1.36, 0.06); h.quadraticCurveTo(1.22, 0.075, 1.06, 0);
  s.holes.push(h);
  const geo = new ExtrudeGeometry(s, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.024, bevelSegments: 3, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  return scaleUvs(geo, 0.22, 0.22);
}

function createHelperTabGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, -0.32); s.quadraticCurveTo(-0.34, -0.3, -0.36, 0); s.quadraticCurveTo(-0.34, 0.3, 0, 0.32); s.closePath();
  const h = new Path();
  h.moveTo(-0.08, -0.17); h.quadraticCurveTo(-0.23, -0.15, -0.24, 0); h.quadraticCurveTo(-0.23, 0.15, -0.08, 0.17); h.closePath();
  s.holes.push(h);
  const geo = new ExtrudeGeometry(s, { depth: 0.065, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 3, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  return scaleUvs(geo, 0.22, 0.22);
}

function createKidneyBeanGeometry(): BufferGeometry {
  const radS = 12;
  const lenS = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= lenS; i++) {
    const t = i / lenS;
    const s = (t - 0.5) * 2;
    const cap = Math.sqrt(Math.max(0, 1 - s * s));
    const plump = 1 + 0.15 * s * s;
    const spineX = s * 0.13;
    const spineZ = -0.034 * (1 - s * s);
    const ang = Math.atan2(0.136 * s, 0.26);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let j = 0; j <= radS; j++) {
      const u = j / radS;
      const phi = u * Math.PI * 2;
      const hilum = 1 - 0.36 * Math.max(0, Math.sin(phi)) * Math.exp(-s * s * 4.5);
      const rx = Math.cos(phi) * 0.068 * cap * plump;
      const rz = Math.sin(phi) * 0.084 * cap * plump * hilum;
      positions.push(spineX - sinA * rz, rx, spineZ + cosA * rz);
      uvs.push(t, u);
    }
  }
  const stride = radS + 1;
  for (let i = 0; i < lenS; i++) {
    for (let j = 0; j < radS; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createDriedChiliGeometry(): BufferGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(-0.22, 0.01, -0.04),
    new Vector3(-0.07, 0.028, 0.03),
    new Vector3(0.08, 0.022, 0.04),
    new Vector3(0.22, 0.01, -0.03),
  ]);
  const geo = new TubeGeometry(curve, 12, 0.034, 7, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (x + 0.22) / 0.44));
    const taper = Math.sin(t * Math.PI) * (1.15 - 0.55 * t) + 0.08;
    const c = curve.getPoint(t);
    pos.setXYZ(i, c.x + (x - c.x) * taper, c.y + (y - c.y) * taper, c.z + (z - c.z) * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCurryLeafGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.1, 0);
  s.quadraticCurveTo(-0.02, 0.046, 0.1, 0);
  s.quadraticCurveTo(-0.02, -0.046, -0.1, 0);
  const geo = new ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 5 });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) + 0.018 * Math.abs(pos.getZ(i)) * 16 - 0.012 * pos.getX(i) ** 2 * 40);
  }
  geo.computeVertexNormals();
  return geo;
}

function createOilSheenGeometry(seed: number): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 0.082 * (1 + 0.34 * Math.sin(a * 2 + seed) + 0.24 * Math.cos(a * 3 - seed * 1.4) + 0.16 * Math.sin(a * 5 + seed * 0.6));
    const x = Math.cos(a) * r * 1.45;
    const y = Math.sin(a) * r * 0.68;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  const geo = new ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createChiliFlakeGeometry(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.024, -0.012);
  s.lineTo(-0.004, -0.02);
  s.lineTo(0.022, -0.006);
  s.lineTo(0.014, 0.018);
  s.lineTo(-0.016, 0.014);
  s.closePath();
  const geo = new ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + pos.getX(i) ** 2 * 8);
  geo.computeVertexNormals();
  return geo;
}

function createLacyEggWhiteGeometry(seed: number): BufferGeometry {
  const rings = 14;
  const segs = 44;
  const positions = [0, 0.056, 0];
  const uvs = [0.5, 0.5];
  const colors = [0.98, 0.96, 0.92];
  const indices: number[] = [];
  const baseRadius = 0.56;

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const lobe =
        1 +
        0.22 * Math.sin(a * 2 + seed) +
        0.16 * Math.cos(a * 3 - seed * 1.4) +
        0.11 * Math.sin(a * 5 + seed * 0.7) +
        0.075 * Math.cos(a * 7 - seed * 2.1) +
        0.048 * Math.sin(a * 11 + seed * 1.3);
      const rad = baseRadius * frac * (0.52 + 0.48 * lobe * smoothstep(0.12, 0.88, frac));
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const pillow = Math.exp(-frac * frac * 2.5) * 0.058;
      const lacy = smoothstep(0.7, 0.92, frac) * (1 - smoothstep(0.92, 1, frac)) * 0.02 * (0.65 + 0.55 * Math.sin(a * 13 + seed));
      positions.push(x, 0.008 + pillow + lacy, z);
      uvs.push(0.5 + x / (baseRadius * 2.4), 0.5 + z / (baseRadius * 2.4));
      const edgeTint = smoothstep(0.74, 1, frac) * (0.6 + 0.4 * Math.sin(a * 9 + seed));
      colors.push(0.98 - edgeTint * 0.14, 0.96 - edgeTint * 0.24, 0.91 - edgeTint * 0.36);
    }
  }
  for (let s = 0; s < segs; s++) indices.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let r = 1; r < rings; r++) {
    const row = 1 + (r - 1) * segs;
    const next = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs;
      indices.push(row + s, row + ns, next + s, row + ns, next + ns, next + s);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createEggshellHalfGeometry(side: -1 | 1): BufferGeometry {
  const geo = new SphereGeometry(0.26, 18, 10, 0, Math.PI * 2, side === -1 ? 0 : Math.PI * 0.48, Math.PI * 0.52);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const taper = y > 0 ? 1 - y * 0.45 : 1 + Math.abs(y) * 0.08;
    y *= 1.28;
    if (Math.abs(y) < 0.06) {
      const a = Math.atan2(z, x);
      y += Math.sin(a * 7) * 0.022 + Math.cos(a * 11) * 0.012;
    }
    pos.setXYZ(i, x * taper, y, z * taper);
  }
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSauceBedGeometry(wellCenters: Array<[number, number]>): BufferGeometry {
  const rings = 18;
  const segs = 48;
  const radius = 1.815;
  const thickness = 0.24;
  const positions = [0, thickness * 0.5, 0];
  const uvs = [0.5, 0.5];
  const topMask = [1.0];
  const indices: number[] = [];

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    const rad = frac * radius;
    const rimDamp = 1 - smoothstep(0.84, 1, frac);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const u = x / (radius * 2) + 0.5;
      const v = z / (radius * 2) + 0.5;
      const organic = (fbm2D(u, v, 5, 2, 641) - 0.5) * 0.036 * (0.2 + 0.8 * rimDamp);
      let wellDip = 0;
      for (const [wx, wz] of wellCenters) wellDip += Math.exp(-((x - wx) ** 2 + (z - wz) ** 2) / 0.22) * 0.05;
      positions.push(x, thickness * 0.5 + organic - wellDip - smoothstep(0.9, 1, frac) * 0.012, z);
      uvs.push(u, v);
      topMask.push(rimDamp);
    }
  }
  for (let s = 0; s < segs; s++) indices.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let r = 1; r < rings; r++) {
    const row = 1 + (r - 1) * segs;
    const next = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs;
      indices.push(row + s, row + ns, next + s, row + ns, next + ns, next + s);
    }
  }

  const outerTopStart = 1 + (rings - 1) * segs;
  const bottomStart = positions.length / 3;
  for (let s = 0; s < segs; s++) {
    const a = (s / segs) * Math.PI * 2;
    const x = Math.cos(a) * 1.54;
    const z = Math.sin(a) * 1.54;
    positions.push(x, -thickness * 0.5, z);
    uvs.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
    topMask.push(0);
  }
  const bottomCenter = positions.length / 3;
  positions.push(0, -thickness * 0.5, 0);
  uvs.push(0.5, 0.5);
  topMask.push(0);
  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs;
    indices.push(outerTopStart + s, outerTopStart + ns, bottomStart + s, outerTopStart + ns, bottomStart + ns, bottomStart + s, bottomCenter, bottomStart + s, bottomStart + ns);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setAttribute('aTopMask', new BufferAttribute(new Float32Array(topMask), 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface EggUnit {
  wellX: number;
  wellZ: number;
  startDelay: number;
  shellGroup: Group;
  shellMat: MeshStandardMaterial;
  shellLeft: Mesh;
  shellRight: Mesh;
  dropGroup: Group;
  dropWhite: Mesh;
  poachedGroup: Group;
  whiteMesh: Mesh;
  whiteMat: MeshPhysicalMaterial;
  yolkMesh: Mesh;
  splashDrops: Array<{ mesh: Mesh; vx: number; vy: number; vz: number }>;
  impactTime: number;
  phase: 'idle' | 'shell' | 'falling' | 'settling' | 'done';
}

export function createShakshukaDish(textures: ShakshukaTextures, shared: SharedTextures): DishController {
  const root = new Group();
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => (disposables.push(item), item);
  const pickMeshes: Object3D[] = [];
  const layerGroups = new Map<string, Group>();

  const layers: LayerInfo[] = [
    { id: 'skillet', name: 'Cast-iron skillet', tradition: 'Maghrebi', baseY: 0.0, explodeY: 0.0 },
    { id: 'sauce', name: 'Tomato-onion sauce', tradition: 'North African', baseY: 0.3, explodeY: 0.78 },
    { id: 'rajma', name: 'Rajma kidney beans', tradition: 'North Indian', baseY: 0.448, explodeY: 1.42, explodeTiltZ: 0.02 },
    { id: 'tadka', name: 'Chili-ghee tadka', tradition: 'Indian', baseY: 0.436, explodeY: 2.02, explodeTiltX: -0.02 },
    { id: 'eggs', name: 'Poached eggs', tradition: 'Shakshuka', baseY: 0.468, explodeY: 2.62 },
    { id: 'garnish', name: 'Cilantro, crushed chili', tradition: 'Fusion', baseY: 0.506, explodeY: 3.14 },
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

  const castIronMat = track(new MeshStandardMaterial({ color: 0x524e4a, map: textures.castIronMap, bumpMap: textures.castIronBump, bumpScale: 0.024, roughness: 0.63, metalness: 0.14 }));
  const sauceUniforms = {
    uTime: { value: 0 },
    uSimmer: { value: 1 },
    uImpact0: { value: new Vector3(-0.54, 0.14, -1) },
    uImpact1: { value: new Vector3(0.54, -0.18, -1) },
  };
  const sauceMat = track(new MeshStandardMaterial({ map: textures.rajmaSauceMap, bumpMap: textures.rajmaSauceBump, bumpScale: 0.042, roughnessMap: textures.rajmaSauceRough, roughness: 0.56 }));
  sauceMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sauceUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aTopMask;\nuniform float uTime;\nuniform float uSimmer;\nuniform vec3 uImpact0;\nuniform vec3 uImpact1;\nfloat impactWave(vec2 p, vec3 imp){if(imp.z<0.0||imp.z>2.4)return 0.0;float d=length(p-imp.xy);float wf=imp.z*1.55;return sin((d-wf)*18.0)*exp(-pow((d-wf)*3.8,2.0))*exp(-imp.z*1.65)*0.045;}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nif(aTopMask>0.001&&uSimmer>0.5){float dy=sin(position.x*3.1+uTime*2.1)*cos(position.z*2.9-uTime*1.7)*0.007+impactWave(position.xz,uImpact0)+impactWave(position.xz,uImpact1);transformed.y+=dy*aTopMask;}`);
  };
  sauceMat.customProgramCacheKey = () => 'shakshuka-sauce-v3';

  const beanMat = track(new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.1 }));
  const chunkMat = track(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }));
  const gheePoolMat = track(new MeshPhysicalMaterial({ color: 0xd9661a, roughness: 0.1, clearcoat: 0.9, clearcoatRoughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  const chiliMat = track(new MeshStandardMaterial({ color: 0x8a1f10, roughness: 0.34 }));
  const curryLeafMat = track(new MeshStandardMaterial({ color: 0x285422, roughness: 0.42, side: DoubleSide }));
  const seedMat = track(new MeshStandardMaterial({ color: 0x3b2412, roughness: 0.54 }));
  const bubbleMat = track(new MeshStandardMaterial({ color: 0x982e14, roughness: 0.24, transparent: true, opacity: 0.55 }));
  const eggshellOuterMat = track(new MeshStandardMaterial({ map: textures.eggshellMap, bumpMap: textures.eggshellBump, bumpScale: 0.015, roughness: 0.58, side: DoubleSide, transparent: true, opacity: 1 }));
  const yolkMat = track(new MeshPhysicalMaterial({ color: 0xf49408, emissive: 0x3a1400, emissiveIntensity: 0.12, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }));
  const garnishMat = track(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, side: DoubleSide }));

  const wellCenters: Array<[number, number]> = [[-0.54, 0.14], [0.54, -0.18]];

  const skilletGroup = addGroup('skillet');
  const skilletMesh = new Mesh(track(createSkilletBodyGeometry()), castIronMat);
  const handleMesh = new Mesh(track(createSkilletHandleGeometry()), castIronMat);
  handleMesh.position.set(1.88, 0.56, 0);
  handleMesh.rotation.z = 0.12;
  const helperMesh = new Mesh(track(createHelperTabGeometry()), castIronMat);
  helperMesh.position.set(-1.92, 0.54, 0);
  for (const m of [skilletMesh, handleMesh, helperMesh]) {
    m.castShadow = m.receiveShadow = true;
    skilletGroup.add(m);
    pick(m, 'skillet');
  }

  const sauceGroup = addGroup('sauce');
  const sauceMesh = new Mesh(track(createSauceBedGeometry(wellCenters)), sauceMat);
  sauceMesh.castShadow = sauceMesh.receiveShadow = true;
  sauceGroup.add(sauceMesh);
  pick(sauceMesh, 'sauce');

  const tmpMat = new Matrix4(), tmpPos = new Vector3(), tmpQuat = new Quaternion(), tmpEuler = new Euler(), tmpScale = new Vector3(), tmpColor = new Color();

  const chunkGeo = track(new BoxGeometry(0.085, 0.038, 0.072, 1, 1, 1));
  const chunks = track(new InstancedMesh(chunkGeo, chunkMat, 42));
  const cRng = createRng(401);
  let chPlaced = 0;
  for (let attempt = 0; chPlaced < 42 && attempt < 400; attempt++) {
    const a = cRng() * Math.PI * 2;
    const rad = Math.sqrt(cRng()) * 1.56;
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;
    if (wellCenters.some(([wx, wz]) => Math.hypot(cx - wx, cz - wz) < 0.48)) continue;
    tmpPos.set(cx, 0.118 + cRng() * 0.008, cz);
    tmpQuat.setFromEuler(tmpEuler.set((cRng() - 0.5) * 0.35, cRng() * Math.PI * 2, (cRng() - 0.5) * 0.35));
    const s = 0.72 + cRng() * 0.65;
    chunks.setMatrixAt(chPlaced, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(s, s * 0.7, s * (0.75 + cRng() * 0.5))));
    const isOnion = chPlaced % 3 === 0;
    chunks.setColorAt(
      chPlaced,
      isOnion
        ? tmpColor.setRGB(0.88 + cRng() * 0.07, 0.7 + cRng() * 0.1, 0.45 + cRng() * 0.1, SRGBColorSpace)
        : tmpColor.setRGB(0.78 + cRng() * 0.12, 0.22 + cRng() * 0.08, 0.09 + cRng() * 0.04, SRGBColorSpace),
    );
    chPlaced++;
  }
  chunks.count = chPlaced;
  chunks.instanceMatrix.needsUpdate = true;
  if (chunks.instanceColor) chunks.instanceColor.needsUpdate = true;
  sauceGroup.add(chunks);
  pick(chunks, 'sauce');

  const bubbleCount = 10;
  const bubbles = track(new InstancedMesh(track(new SphereGeometry(0.042, 10, 8)), bubbleMat, bubbleCount));
  const bRng = createRng(419);
  const bubbleSpecs = Array.from({ length: bubbleCount }, () => {
    const a = bRng() * Math.PI * 2;
    const rad = 0.45 + Math.sqrt(bRng()) * 1.02;
    return { x: Math.cos(a) * rad, z: Math.sin(a) * rad, phase: bRng(), speed: 0.42 + bRng() * 0.42, maxScale: 0.84 + bRng() * 0.36 };
  });
  sauceGroup.add(bubbles);

  const rajmaGroup = addGroup('rajma');
  const beanCount = 68;
  const beans = track(new InstancedMesh(track(createKidneyBeanGeometry()), beanMat, beanCount));
  beans.receiveShadow = true;

  const beanRng = createRng(521);
  const beanPts: Array<[number, number]> = [];
  let attempts = 0;
  while (beanPts.length < beanCount && attempts < 2400) {
    attempts++;
    const a = beanRng() * Math.PI * 2;
    const rad = Math.sqrt(beanRng()) * 1.55;
    const bx = Math.cos(a) * rad;
    const bz = Math.sin(a) * rad;
    if (wellCenters.some(([wx, wz]) => Math.hypot(bx - wx, bz - wz) < 0.62)) continue;
    if (beanPts.some(([px, pz]) => Math.hypot(bx - px, bz - pz) < 0.245)) continue;
    beanPts.push([bx, bz]);
    tmpPos.set(bx, 0.016 + beanRng() * 0.016, bz);
    tmpQuat.setFromEuler(tmpEuler.set((beanRng() - 0.5) * 0.22, beanRng() * Math.PI * 2, (beanRng() - 0.5) * 0.22));
    const sc = 1.02 + beanRng() * 0.28;
    beans.setMatrixAt(beanPts.length - 1, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(sc, sc * (0.94 + beanRng() * 0.14), sc)));
    const sh = beanRng();
    beans.setColorAt(beanPts.length - 1, tmpColor.setRGB(0.56 + sh * 0.16, 0.17 + sh * 0.08, 0.12 + sh * 0.06, SRGBColorSpace));
  }
  beans.count = beanPts.length;
  beans.instanceMatrix.needsUpdate = true;
  if (beans.instanceColor) beans.instanceColor.needsUpdate = true;
  rajmaGroup.add(beans);
  pick(beans, 'rajma');

  const tadkaGroup = addGroup('tadka');
  const tRng = createRng(631);

  const gheePools = track(new InstancedMesh(track(createOilSheenGeometry(637)), gheePoolMat, 7));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + (tRng() - 0.5) * 0.4;
    const rad = 0.72 + tRng() * 0.58;
    tmpPos.set(Math.cos(a) * rad, 0.002, Math.sin(a) * rad);
    tmpQuat.setFromEuler(tmpEuler.set(0, tRng() * Math.PI * 2, 0));
    gheePools.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat, tmpScale.set(0.7 + tRng() * 0.42, 1, 0.6 + tRng() * 0.4)));
  }
  gheePools.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(gheePools);
  pick(gheePools, 'tadka');

  const chiliCoords: Array<[number, number, number]> = [[-0.1, -0.9, 0.6], [1.06, 0.58, 2.2], [-1.14, -0.6, -0.8], [0.16, 0.94, 1.3]];
  const chilies = track(new InstancedMesh(track(createDriedChiliGeometry()), chiliMat, chiliCoords.length));
  chiliCoords.forEach(([cx, cz, ry], i) => {
    const s = 0.95 + tRng() * 0.22;
    chilies.setMatrixAt(i, tmpMat.compose(tmpPos.set(cx, 0.024, cz), tmpQuat.setFromEuler(tmpEuler.set(0.1, ry, -0.06)), tmpScale.set(s, s, s)));
  });
  chilies.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(chilies);
  pick(chilies, 'tadka');

  const curryLeaves = track(new InstancedMesh(track(createCurryLeafGeometry()), curryLeafMat, 12));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (tRng() - 0.5) * 0.3;
    const rad = 0.76 + tRng() * 0.64;
    const s = 1.08 + tRng() * 0.45;
    curryLeaves.setMatrixAt(i, tmpMat.compose(tmpPos.set(Math.cos(a) * rad, 0.018 + tRng() * 0.01, Math.sin(a) * rad), tmpQuat.setFromEuler(tmpEuler.set((tRng() - 0.5) * 0.3, tRng() * Math.PI * 2, (tRng() - 0.5) * 0.3)), tmpScale.set(s, s, s)));
  }
  curryLeaves.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(curryLeaves);
  pick(curryLeaves, 'tadka');

  const seedGeo = track(new SphereGeometry(0.017, 6, 5));
  seedGeo.scale(1.8, 0.7, 0.85);
  const seeds = track(new InstancedMesh(seedGeo, seedMat, 36));
  for (let i = 0; i < 36; i++) {
    const a = tRng() * Math.PI * 2;
    const rad = 0.56 + Math.sqrt(tRng()) * 0.9;
    const s = 0.85 + tRng() * 0.5;
    seeds.setMatrixAt(i, tmpMat.compose(tmpPos.set(Math.cos(a) * rad, 0.014, Math.sin(a) * rad), tmpQuat.setFromEuler(tmpEuler.set(0, tRng() * Math.PI * 2, 0)), tmpScale.set(s, s, s)));
  }
  seeds.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(seeds);
  pick(seeds, 'tadka');

  // --- Layer 4: Poached Eggs (Unit 0 pre-set, First click cracks Unit 1, Later clicks crack both) ---
  const eggsGroup = addGroup('eggs');
  const shellLeftGeo = track(createEggshellHalfGeometry(-1));
  const shellRightGeo = track(createEggshellHalfGeometry(1));
  const yolkGeo = track(new SphereGeometry(0.205, 22, 16));
  yolkGeo.scale(1.04, 0.68, 1);
  const dropWhiteGeo = track(new SphereGeometry(0.18, 14, 12));
  dropWhiteGeo.scale(0.85, 1.45, 0.85);
  const splashGeo = track(new SphereGeometry(0.028, 8, 6));
  const rawDropWhiteMat = track(new MeshPhysicalMaterial({ color: 0xf4eee0, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.56 }));

  const eggUnits: EggUnit[] = wellCenters.map(([wx, wz], idx) => {
    const shellGroup = new Group();
    shellGroup.position.set(wx, 1.5, wz);
    shellGroup.visible = false;
    const shellMat = idx === 0 ? eggshellOuterMat : track(eggshellOuterMat.clone());
    const shellLeft = new Mesh(shellLeftGeo, shellMat);
    const shellRight = new Mesh(shellRightGeo, shellMat);
    shellLeft.castShadow = shellRight.castShadow = true;
    shellGroup.add(shellLeft, shellRight);
    eggsGroup.add(shellGroup);

    const dropGroup = new Group();
    dropGroup.position.set(wx, 1.4, wz);
    dropGroup.visible = false;
    const dropWhite = new Mesh(dropWhiteGeo, rawDropWhiteMat);
    const dropYolk = new Mesh(yolkGeo, yolkMat);
    dropYolk.scale.set(0.85, 1.05, 0.85);
    dropYolk.position.y = -0.05;
    dropGroup.add(dropWhite, dropYolk);
    eggsGroup.add(dropGroup);

    const poachedGroup = new Group();
    poachedGroup.position.set(wx, 0, wz);
    poachedGroup.visible = false;
    const whiteMat = track(new MeshPhysicalMaterial({ color: 0xf4eee0, vertexColors: true, roughness: 0.18, clearcoat: 0.78, clearcoatRoughness: 0.12, transparent: true, opacity: 0.42 }));
    const whiteMesh = new Mesh(track(createLacyEggWhiteGeometry(701 + idx * 43)), whiteMat);
    whiteMesh.castShadow = whiteMesh.receiveShadow = true;
    pick(whiteMesh, 'eggs');

    const yolkMesh = new Mesh(yolkGeo, yolkMat);
    yolkMesh.position.set(idx === 0 ? 0.04 : -0.03, 0.102, idx === 0 ? -0.02 : 0.03);
    yolkMesh.castShadow = true;
    pick(yolkMesh, 'eggs');
    poachedGroup.add(whiteMesh, yolkMesh);
    eggsGroup.add(poachedGroup);

    const splashDrops = Array.from({ length: 7 }, (_, s) => {
      const sa = (s / 7) * Math.PI * 2 + idx * 0.4;
      const mesh = new Mesh(splashGeo, bubbleMat);
      mesh.visible = false;
      eggsGroup.add(mesh);
      return { mesh, vx: Math.cos(sa) * (0.52 + (s % 3) * 0.15), vy: 0.9 + (s % 2) * 0.28, vz: Math.sin(sa) * (0.52 + ((s + 1) % 3) * 0.15) };
    });

    return { wellX: wx, wellZ: wz, startDelay: 0, shellGroup, shellMat, shellLeft, shellRight, dropGroup, dropWhite, poachedGroup, whiteMesh, whiteMat, yolkMesh, splashDrops, impactTime: -1, phase: 'idle' };
  });

  const garnishGroup = addGroup('garnish');
  const gRng = createRng(863);
  const cilantro = track(new InstancedMesh(track(createCilantroLeafGeometry()), garnishMat, 11));
  cilantro.receiveShadow = true;
  let cPlaced = 0;
  for (let attempt = 0; cPlaced < 11 && attempt < 140; attempt++) {
    const a = (cPlaced / 11) * Math.PI * 2 + (gRng() - 0.5) * 0.45;
    const rad = 0.8 + gRng() * 0.62;
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    if (wellCenters.some(([wx, wz]) => Math.hypot(px - wx, pz - wz) < 0.52)) continue;
    const s = 1.85 + gRng() * 0.4;
    cilantro.setMatrixAt(cPlaced, tmpMat.compose(tmpPos.set(px, 0.01 + gRng() * 0.016, pz), tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.28, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.28)), tmpScale.set(s, s, s)));
    cilantro.setColorAt(cPlaced, tmpColor.setRGB(0.18 + gRng() * 0.08, 0.44 + gRng() * 0.12, 0.14 + gRng() * 0.06, SRGBColorSpace));
    cPlaced++;
  }
  cilantro.count = cPlaced;
  cilantro.instanceMatrix.needsUpdate = true;
  if (cilantro.instanceColor) cilantro.instanceColor.needsUpdate = true;
  garnishGroup.add(cilantro);
  pick(cilantro, 'garnish');

  const flakes = track(new InstancedMesh(track(createChiliFlakeGeometry()), garnishMat, 18));
  for (let i = 0; i < 18; i++) {
    const a = gRng() * Math.PI * 2;
    const rad = 0.34 + Math.sqrt(gRng()) * 1.1;
    const s = 1.15 + gRng() * 0.6;
    flakes.setMatrixAt(i, tmpMat.compose(tmpPos.set(Math.cos(a) * rad, 0.022, Math.sin(a) * rad), tmpQuat.setFromEuler(tmpEuler.set((gRng() - 0.5) * 0.3, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.3)), tmpScale.set(s, s, s)));
    flakes.setColorAt(i, tmpColor.setRGB(0.68 + gRng() * 0.16, 0.15 + gRng() * 0.08, 0.08 + gRng() * 0.05, SRGBColorSpace));
  }
  flakes.instanceMatrix.needsUpdate = true;
  if (flakes.instanceColor) flakes.instanceColor.needsUpdate = true;
  garnishGroup.add(flakes);
  pick(flakes, 'garnish');

  const steamGroup = new Group();
  root.add(steamGroup);
  const steamSprites = Array.from({ length: 12 }, () => {
    const mat = track(new SpriteMaterial({ map: shared.steamMap, color: 0xf6f2ec, transparent: true, opacity: 0, depthWrite: false }));
    const sprite = new Sprite(mat);
    steamGroup.add(sprite);
    const a = gRng() * Math.PI * 2;
    const r = Math.sqrt(gRng()) * 1.15;
    return { sprite, mat, baseX: Math.cos(a) * r, baseZ: Math.sin(a) * r, phase: gRng(), speed: 0.16 + gRng() * 0.09 };
  });

  // --- Egg State (Unit 0 pre-set) ---
  const colRawWhite = new Color(0xede6d3);
  const colSetWhite = new Color(0xfbf8f2);
  let crackSequenceActive = false;
  let crackSequenceTime = 0;
  let bothCrackedOnce = false;
  let activeUnits: EggUnit[] = [];

  const setUnitDone = (u: EggUnit) => {
    u.phase = 'done';
    u.impactTime = 5;
    u.shellGroup.visible = u.dropGroup.visible = false;
    u.poachedGroup.visible = true;
    u.whiteMesh.scale.set(1, 1, 1);
    u.whiteMat.color.copy(colSetWhite);
    u.whiteMat.opacity = 0.96;
    u.yolkMesh.scale.set(1, 1, 1);
    u.yolkMesh.position.y = 0.102;
    for (const sd of u.splashDrops) sd.mesh.visible = false;
  };

  const resetUnit = (u: EggUnit, delay: number) => {
    u.phase = 'idle';
    u.startDelay = delay;
    u.impactTime = -1;
    u.shellGroup.visible = u.dropGroup.visible = u.poachedGroup.visible = false;
    u.shellGroup.scale.setScalar(1);
    for (const sd of u.splashDrops) sd.mesh.visible = false;
  };

  setUnitDone(eggUnits[0]);
  resetUnit(eggUnits[1], 0);

  return {
    id: 'shakshuka',
    root,
    layers,
    pickMeshes,
    triggerAction(reducedMotion: boolean) {
      if (crackSequenceActive) return false;
      if (reducedMotion) {
        if (!bothCrackedOnce) {
          setUnitDone(eggUnits[1]);
          bothCrackedOnce = true;
        } else {
          setUnitDone(eggUnits[0]);
          resetUnit(eggUnits[1], 0);
          bothCrackedOnce = false;
        }
        return true;
      }
      crackSequenceActive = true;
      crackSequenceTime = 0;
      if (!bothCrackedOnce) {
        resetUnit(eggUnits[1], 0);
        activeUnits = [eggUnits[1]];
      } else {
        resetUnit(eggUnits[0], 0);
        resetUnit(eggUnits[1], 0.52);
        activeUnits = [eggUnits[0], eggUnits[1]];
      }
      return true;
    },
    isActionComplete: () => bothCrackedOnce && !crackSequenceActive,
    isActionActive: () => crackSequenceActive,
    prepareForCompile() {
      const saved: Array<[Object3D, boolean]> = [];
      const reveal = (o: Object3D) => {
        saved.push([o, o.visible]);
        o.visible = true;
      };
      for (const u of eggUnits) {
        reveal(u.shellGroup);
        reveal(u.dropGroup);
        reveal(u.poachedGroup);
        for (const sd of u.splashDrops) reveal(sd.mesh);
      }
      for (const s of steamSprites) reveal(s.sprite);
      return () => {
        for (const [o, v] of saved) o.visible = v;
      };
    },
    update(dt, elapsed, explode, hoveredLayerId, reducedMotion) {
      if (crackSequenceActive) {
        crackSequenceTime += dt;
        let allDone = true;
        for (const u of activeUnits) {
          const localT = crackSequenceTime - u.startDelay;
          if (localT < 0) {
            allDone = false;
            continue;
          }
          if (u.phase === 'idle') u.phase = 'shell';
          const dropStartY = 1.44;
          const dropEndY = 0.06;
          const gravity = 12.2;
          const fallDur = Math.sqrt((2 * (dropStartY - dropEndY)) / gravity);

          if (localT < 0.98) {
            u.shellGroup.visible = true;
            u.shellGroup.scale.setScalar(1);
            const enterT = smoothstep(0, 0.3, localT);
            const openT = smoothstep(0.3, 0.58, localT);
            const exitT = smoothstep(0.66, 0.98, localT);
            // Keep shell inside top canvas margin while sliding cleanly in from above over 300ms
            u.shellGroup.position.set(u.wellX, 2.02 - enterT * 0.56 + exitT * 0.62, u.wellZ);
            u.shellMat.opacity = smoothstep(0, 0.12, localT) * (1 - smoothstep(0.7, 0.96, localT));
            u.shellLeft.position.set(-openT * 0.19, openT * 0.05, 0);
            u.shellLeft.rotation.z = openT * 0.8;
            u.shellRight.position.set(openT * 0.19, openT * 0.05, 0);
            u.shellRight.rotation.z = -openT * 0.8;
          } else {
            u.shellGroup.visible = false;
          }

          const fallElapsed = localT - 0.42;
          if (fallElapsed >= 0 && fallElapsed < fallDur) {
            u.phase = 'falling';
            u.dropGroup.visible = true;
            u.dropGroup.position.set(u.wellX, Math.max(dropEndY, dropStartY - 0.5 * gravity * fallElapsed * fallElapsed), u.wellZ);
            const stretch = 1 + (fallElapsed / fallDur) * 0.38;
            u.dropWhite.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
            allDone = false;
          } else if (fallElapsed >= fallDur) {
            u.dropGroup.visible = false;
            const since = fallElapsed - fallDur;
            u.impactTime = since;
            u.poachedGroup.visible = true;
            for (const sd of u.splashDrops) {
              sd.mesh.visible = since < 0.42;
              if (sd.mesh.visible) {
                sd.mesh.position.set(u.wellX + sd.vx * since, 0.06 + sd.vy * since - 2.6 * since * since, u.wellZ + sd.vz * since);
                sd.mesh.scale.setScalar(Math.max(0.01, 1 - since / 0.42));
              }
            }
            const spreadT = smoothstep(0, 1.4, since);
            const setT = smoothstep(0.14, 1.85, since);
            const xz = 0.34 + 0.66 * (1 - Math.pow(1 - spreadT, 2.4));
            u.whiteMesh.scale.set(xz, 1.42 - 0.42 * spreadT, xz);
            u.whiteMat.color.copy(colRawWhite).lerp(colSetWhite, setT);
            u.whiteMat.opacity = 0.42 + 0.54 * setT;
            const jiggle = Math.exp(-since * 5.2) * Math.sin(since * 22);
            u.yolkMesh.scale.set(1 + jiggle * 0.16, 1 - jiggle * 0.22, 1 + jiggle * 0.16);
            u.yolkMesh.position.y = 0.102 + Math.abs(jiggle) * 0.024;
            if (since < 1.95) {
              u.phase = 'settling';
              allDone = false;
            } else {
              setUnitDone(u);
            }
          } else {
            allDone = false;
          }
        }
        if (allDone) {
          crackSequenceActive = false;
          bothCrackedOnce = true;
        }
      } else {
        for (const u of eggUnits) {
          if (u.impactTime >= 0 && u.impactTime < 6) u.impactTime += dt;
        }
      }

      sauceUniforms.uTime.value = elapsed;
      sauceUniforms.uSimmer.value = reducedMotion ? 0 : 1;
      sauceUniforms.uImpact0.value.set(eggUnits[0].wellX, eggUnits[0].wellZ, eggUnits[0].impactTime);
      sauceUniforms.uImpact1.value.set(eggUnits[1].wellX, eggUnits[1].wellZ, eggUnits[1].impactTime);

      for (let i = 0; i < bubbleCount; i++) {
        const bs = bubbleSpecs[i];
        if (reducedMotion) {
          tmpScale.setScalar(0.001);
          tmpPos.set(bs.x, 0.11, bs.z);
        } else {
          const cyc = (bs.phase + elapsed * bs.speed) % 1;
          const r = cyc < 0.78 ? smoothstep(0, 0.78, cyc) : cyc < 0.88 ? 1 - smoothstep(0.78, 0.88, cyc) : 0;
          const sc = Math.max(0.001, r * bs.maxScale);
          tmpPos.set(bs.x, 0.105 + r * 0.01, bs.z);
          tmpScale.set(sc, sc * 0.45, sc);
        }
        bubbles.setMatrixAt(i, tmpMat.compose(tmpPos, tmpQuat.identity(), tmpScale));
      }
      bubbles.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < layers.length; i++) {
        const info = layers[i];
        const g = layerGroups.get(info.id)!;
        const hover = hoveredLayerId === info.id ? 0.042 + explode * 0.036 : 0;
        const float = !reducedMotion && explode > 0.02 ? Math.sin(elapsed * 1.45 + i * 0.9) * 0.014 * explode : 0;
        g.position.y = info.baseY + (info.explodeY - info.baseY) * explode + hover + float;
        g.rotation.x = (info.explodeTiltX ?? 0) * explode;
        g.rotation.z = (info.explodeTiltZ ?? 0) * explode;
      }

      steamGroup.position.y = 0.52 + explode * 1.55;
      const strength = reducedMotion ? 0 : 0.52 * (1 - explode * 0.5);
      for (let i = 0; i < steamSprites.length; i++) {
        const sp = steamSprites[i];
        sp.sprite.visible = strength >= 0.004;
        if (!sp.sprite.visible) continue;
        const life = (sp.phase + elapsed * sp.speed) % 1;
        sp.sprite.position.set(sp.baseX + Math.sin(elapsed * 0.95 + i * 1.2) * 0.1 * life, life * 0.82, sp.baseZ + Math.cos(elapsed * 0.8 + i) * 0.07 * life);
        const sc = 0.52 + life * 0.72;
        sp.sprite.scale.set(sc, sc, 1);
        sp.mat.opacity = Math.sin(life * Math.PI) * strength;
      }

      return !reducedMotion;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
