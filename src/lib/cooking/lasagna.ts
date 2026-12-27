import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Shape,
  ExtrudeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  BoxGeometry,
} from 'three';
import { createRng, fbm2D, TextureBundle } from './textures';
import { DishController, LayerInfo } from './types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Creates an organic hand-rolled blistered whole-wheat roti sheet */
function createRotiSheetGeometry(
  width: number,
  depth: number,
  thickness: number,
  seed: number,
): BufferGeometry {
  const geo = new BoxGeometry(width, thickness, depth, 34, 1, 28);
  const pos = geo.attributes.position;
  const hw = width * 0.5;
  const hd = depth * 0.5;

  // Blister centers in normalized [-0.85, 0.85] space
  const rng = createRng(seed);
  const blisters: Array<{ x: number; z: number; r: number; h: number }> = [];
  for (let i = 0; i < 14; i++) {
    blisters.push({
      x: (rng() - 0.5) * width * 0.82,
      z: (rng() - 0.5) * depth * 0.82,
      r: 0.14 + rng() * 0.2,
      h: 0.032 + rng() * 0.042,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw; // [-1, 1]
    const nz = z / hd; // [-1, 1]
    const angle = Math.atan2(nz, nx);

    // Round off square corners organically into a handmade folded/rolled roti shape
    const superEllip = Math.pow(Math.abs(nx), 4.2) + Math.pow(Math.abs(nz), 4.2);
    if (superEllip > 1) {
      const shrink = 1 / Math.pow(superEllip, 1 / 4.2);
      x *= shrink;
      z *= shrink;
    }

    // Subtle hand-rolled wavy perimeter
    const edgeWobble =
      1 +
      0.045 * Math.sin(angle * 3 + seed * 1.1) +
      0.028 * Math.cos(angle * 5 - seed * 0.7) +
      0.018 * Math.sin(angle * 8 + seed * 2.3);
    const rad = Math.min(1, Math.hypot(x / hw, z / hd));
    const wobbleScale = 1 + (edgeWobble - 1) * smoothstep(0.35, 1.0, rad);
    x *= wobbleScale;
    z *= wobbleScale;

    // Gentle sheet drape undulation
    const u = (x / width) + 0.5;
    const v = (z / depth) + 0.5;
    const wave = (fbm2D(u, v, 3, 3, seed) - 0.5) * 0.09;

    // Curled, baked roti edges lifting organically at corners
    const edgeFactor = smoothstep(0.56, 1.0, rad);
    const curlDir = Math.sin(angle * 2.0 + seed * 1.7) * 0.45 + 0.65;
    const curl = edgeFactor * edgeFactor * 0.14 * curlDir;

    // Raised char blisters on the upper surface
    let blisterH = 0;
    if (y > 0) {
      for (let b = 0; b < blisters.length; b++) {
        const bl = blisters[b];
        const dx = x - bl.x;
        const dz = z - bl.z;
        const d2 = dx * dx + dz * dz;
        const r2 = bl.r * bl.r;
        if (d2 < r2) {
          const t = 1 - d2 / r2;
          blisterH += bl.h * t * t;
        }
      }
    }

    // Slightly thinner feathered edges
    const edgeThin = 1 - edgeFactor * 0.28;
    y = y * edgeThin + wave + curl + blisterH;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Creates a thick viscous sculptural makhani sauce layer with natural overhanging drips */
function createMakhaniLayerGeometry(
  width: number,
  depth: number,
  height: number,
  seed: number,
): BufferGeometry {
  const geo = new BoxGeometry(width, height, depth, 32, 4, 26);
  const pos = geo.attributes.position;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const hh = height * 0.5;
  const rng = createRng(seed);

  // Organic drips overhanging the edges
  const drips: Array<{ angle: number; width: number; drop: number; bulge: number }> = [];
  for (let i = 0; i < 12; i++) {
    drips.push({
      angle: (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.35,
      width: 0.14 + rng() * 0.16,
      drop: 0.07 + rng() * 0.11,
      bulge: 0.04 + rng() * 0.06,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw;
    const nz = z / hd;
    const ny = y / hh; // [-1, 1]
    const angle = Math.atan2(nz, nx);

    // Softly rounded cushion rectangle
    const superE = Math.pow(Math.abs(nx), 4.0) + Math.pow(Math.abs(nz), 4.0);
    if (superE > 1) {
      const s = 1 / Math.pow(superE, 1 / 4.0);
      x *= s;
      z *= s;
    }

    // Pillow-like viscous bulging sides
    const bulgeProfile = Math.cos(ny * Math.PI * 0.42);
    const rad = Math.min(1, Math.hypot(x / hw, z / hd));
    const edgeMask = smoothstep(0.68, 1.0, rad);

    let dripDrop = 0;
    let dripOut = 0;
    if (edgeMask > 0.01) {
      for (let d = 0; d < drips.length; d++) {
        const dr = drips[d];
        let da = angle - dr.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const w = Math.exp(-(da * da) / (2 * dr.width * dr.width));
        dripDrop += dr.drop * w;
        dripOut += dr.bulge * w;
      }
    }

    const u = x / width + 0.5;
    const v = z / depth + 0.5;
    const swirl = (fbm2D(u, v, 4, 3, seed) - 0.5) * 0.065;

    const sideScale = 1 + edgeMask * (0.045 * bulgeProfile + dripOut);
    x *= sideScale;
    z *= sideScale;

    // Top surface swirls; lower edges droop into viscous drips
    const lowerMask = smoothstep(0.2, -1.0, ny);
    y += swirl * (0.4 + 0.6 * (1 - edgeMask)) - edgeMask * lowerMask * dripDrop;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Handmade low-rimmed ceramic stoneware baking platter */
function createStonewarePlatterGeometry(): BufferGeometry {
  const shape = new Shape();
  const w = 1.92;
  const h = 1.52;
  const r = 0.46;
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.09,
    bevelSegments: 5,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);

  // Carve a gentle recessed interior well & subtle artisan rim lift
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / 1.96;
    const nz = z / 1.56;
    const d = Math.pow(Math.pow(Math.abs(nx), 3.6) + Math.pow(Math.abs(nz), 3.6), 1 / 3.6);
    let ny = y;
    if (y > 0.06) {
      // Slightly raised flared stoneware rim around the outer edge
      const rim = smoothstep(0.76, 1.0, d);
      const well = 1 - smoothstep(0.68, 0.9, d);
      ny += rim * 0.13 - well * 0.045;
      // Tiny handmade organic rim irregularity
      ny += rim * 0.012 * Math.sin(Math.atan2(z, x) * 3 + 0.6);
    }
    pos.setY(i, ny);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Sculpted curved individual paneer shred ribbon */
function createPaneerShredGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.22, 0.036, 0.056, 6, 1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = x / 0.11; // [-1, 1]
    // Taper ends & arch subtly like real grated paneer ribbons
    const taper = 1 - 0.5 * t * t;
    const arch = 0.034 * (1 - t * t);
    const twist = 0.015 * t * Math.sign(z);
    pos.setXYZ(i, x, y * taper + arch + twist, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted soft crumbled paneer cube/nugget */
function createPaneerCubeGeometry(): BufferGeometry {
  const geo = new BoxGeometry(0.16, 0.13, 0.15, 3, 3, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Soften sharp corners into pillowy hand-cut paneer chunks
    const r = Math.hypot(x / 0.08, y / 0.065, z / 0.075);
    const soften = r > 1 ? 1 / Math.pow(r, 0.35) : 1;
    const n = 1 + 0.08 * Math.sin(x * 35 + y * 27) * Math.cos(z * 31);
    pos.setXYZ(i, x * soften * n, y * soften * n, z * soften * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Multi-lobed curved emerald cilantro leaf */
export function createCilantroLeafGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.075);
  shape.quadraticCurveTo(-0.045, -0.03, -0.07, 0.01);
  shape.quadraticCurveTo(-0.085, 0.045, -0.045, 0.06);
  shape.quadraticCurveTo(-0.025, 0.09, 0, 0.085);
  shape.quadraticCurveTo(0.025, 0.09, 0.045, 0.06);
  shape.quadraticCurveTo(0.085, 0.045, 0.07, 0.01);
  shape.quadraticCurveTo(0.045, -0.03, 0, -0.075);

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Natural cupped leaf curl along midrib
    const cup = 0.018 * (x * x * 160) - 0.012 * (z * z * 80);
    pos.setY(i, y + cup);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Delicate cupped ruffled dried rose petal */
function createRosePetalGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.06);
  shape.bezierCurveTo(-0.055, -0.04, -0.075, 0.025, -0.032, 0.065);
  shape.quadraticCurveTo(0, 0.055, 0.032, 0.065);
  shape.bezierCurveTo(0.075, 0.025, 0.055, -0.04, 0, -0.06);

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.007,
    bevelEnabled: false,
    curveSegments: 7,
  });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const curl = 0.026 * (x * x * 180) + 0.014 * Math.sin(x * 38) * Math.max(0, -z * 12);
    pos.setY(i, y + curl);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted paneer gratin blanket (the melted pillow beneath the shredded ribbons) */
function createPaneerBlanketGeometry(): BufferGeometry {
  const geo = new BoxGeometry(2.38, 0.16, 1.88, 30, 3, 24);
  const pos = geo.attributes.position;
  const hw = 1.19;
  const hd = 0.94;
  const rng = createRng(907);

  // Store per-vertex broil exposure bias (higher peaks brown first!)
  const biases = new Float32Array(pos.count);

  const peaks: Array<{ x: number; z: number; r: number; h: number }> = [];
  for (let i = 0; i < 16; i++) {
    peaks.push({
      x: (rng() - 0.5) * 2.0,
      z: (rng() - 0.5) * 1.55,
      r: 0.18 + rng() * 0.22,
      h: 0.045 + rng() * 0.055,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw;
    const nz = z / hd;
    const se = Math.pow(Math.abs(nx), 3.8) + Math.pow(Math.abs(nz), 3.8);
    if (se > 1) {
      const s = 1 / Math.pow(se, 1 / 3.8);
      x *= s;
      z *= s;
    }

    const rad = Math.min(1, Math.hypot(x / hw, z / hd));
    const dome = (1 - rad * rad * 0.58) * 0.095;
    const u = x / 2.38 + 0.5;
    const v = z / 1.88 + 0.5;
    const curd = (fbm2D(u, v, 5, 3, 919) - 0.5) * 0.06;

    let peakH = 0;
    if (y > 0) {
      for (let p = 0; p < peaks.length; p++) {
        const pk = peaks[p];
        const dx = x - pk.x;
        const dz = z - pk.z;
        const d2 = dx * dx + dz * dz;
        const r2 = pk.r * pk.r;
        if (d2 < r2) {
          const t = 1 - d2 / r2;
          peakH += pk.h * t * t;
        }
      }
    }

    const edgeDrop = smoothstep(0.75, 1.0, rad) * 0.07;
    const finalY = y * (1 - smoothstep(0.8, 1.0, rad) * 0.45) + dome + curd + peakH - edgeDrop;
    pos.setXYZ(i, x, finalY, z);

    // Higher peaks and exposed ridges brown earliest under the broiler
    const exposure = Math.max(0, Math.min(1, (peakH * 8.5 + dome * 3.5 + (1 - rad) * 0.25)));
    biases[i] = 1 - exposure;
  }

  geo.setAttribute('aBroilDelay', new Float32BufferAttribute(biases, 1));
  geo.computeVertexNormals();
  return geo;
}

export function createLasagnaDish(
  textures: TextureBundle,
  broilLight: DirectionalLight,
): DishController {
  const root = new Group();
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const pickMeshes: Object3D[] = [];
  const layerGroups = new Map<string, Group>();

  const layers: LayerInfo[] = [
    {
      id: 'platter',
      name: 'Stoneware platter & makhani pool',
      tradition: 'Italian bakeware',
      baseY: 0.0,
      explodeY: 0.0,
    },
    {
      id: 'roti-1',
      name: 'Blistered whole-wheat roti',
      tradition: 'Indian',
      baseY: 0.22,
      explodeY: 0.56,
      explodeTiltZ: 0.025,
    },
    {
      id: 'makhani-1',
      name: 'Velvety paneer butter masala',
      tradition: 'North Indian',
      baseY: 0.34,
      explodeY: 1.04,
      explodeTiltX: -0.02,
    },
    {
      id: 'roti-2',
      name: 'Layered roti pasta sheet',
      tradition: 'Indo-Italian',
      baseY: 0.49,
      explodeY: 1.52,
      explodeTiltZ: -0.025,
    },
    {
      id: 'makhani-2',
      name: 'Rose-kissed makhani & paneer',
      tradition: 'North Indian',
      baseY: 0.61,
      explodeY: 1.98,
      explodeTiltX: 0.02,
    },
    {
      id: 'roti-3',
      name: 'Top whole-wheat roti sheet',
      tradition: 'Indian',
      baseY: 0.76,
      explodeY: 2.46,
      explodeTiltZ: 0.018,
    },
    {
      id: 'paneer-top',
      name: 'Broiled shredded paneer gratin',
      tradition: 'Indo-Italian',
      baseY: 0.89,
      explodeY: 2.92,
    },
    {
      id: 'garnish',
      name: 'Cilantro & dried rose petals',
      tradition: 'Indian',
      baseY: 1.04,
      explodeY: 3.34,
    },
  ];

  const addLayerGroup = (id: string): Group => {
    const g = new Group();
    g.userData.layerId = id;
    layerGroups.set(id, g);
    root.add(g);
    return g;
  };

  const registerPick = (obj: Object3D, layerId: string) => {
    obj.userData.layerId = layerId;
    pickMeshes.push(obj);
  };

  // --- Shared Materials ---
  const ceramicMat = track(
    new MeshPhysicalMaterial({
      map: textures.ceramicMap,
      bumpMap: textures.ceramicBump,
      bumpScale: 0.012,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );

  const rotiMat = track(
    new MeshStandardMaterial({
      map: textures.rotiMap,
      bumpMap: textures.rotiBump,
      bumpScale: 0.036,
      roughnessMap: textures.rotiRough,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const makhaniMat = track(
    new MeshPhysicalMaterial({
      map: textures.makhaniMap,
      bumpMap: textures.makhaniBump,
      bumpScale: 0.028,
      roughnessMap: textures.makhaniRough,
      roughness: 0.55,
      metalness: 0.02,
      clearcoat: 0.82,
      clearcoatRoughness: 0.14,
    }),
  );

  const paneerCubeMat = track(
    new MeshPhysicalMaterial({
      color: 0xfbf2de,
      bumpMap: textures.paneerBump,
      bumpScale: 0.02,
      roughness: 0.62,
      clearcoat: 0.28,
      clearcoatRoughness: 0.35,
    }),
  );

  // Broilable paneer blanket material (blends fresh -> broiled texture cleanly)
  const broilUniform = { value: 0 };
  const paneerBlanketMat = track(
    new MeshPhysicalMaterial({
      map: textures.paneerFreshMap,
      bumpMap: textures.paneerBump,
      bumpScale: 0.035,
      roughness: 0.68,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
    }),
  );
  paneerBlanketMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBroil = broilUniform;
    shader.uniforms.uBroiledMap = { value: textures.paneerBroiledMap };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aBroilDelay;
        varying float vBroilDelay;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBroilDelay = aBroilDelay;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uBroil;
        uniform sampler2D uBroiledMap;
        varying float vBroilDelay;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 freshTex = texture2D( map, vMapUv );
          vec4 broilTex = texture2D( uBroiledMap, vMapUv );
          float localB = smoothstep(0.0, 1.0, clamp((uBroil * 1.45) - vBroilDelay * 0.45, 0.0, 1.0));
          diffuseColor *= mix(freshTex, broilTex, localB);
        #endif`,
      );
  };
  paneerBlanketMat.customProgramCacheKey = () => 'paneer-broil-v1';

  const shredMat = track(
    new MeshPhysicalMaterial({
      color: 0xffffff,
      bumpMap: textures.paneerBump,
      bumpScale: 0.018,
      roughness: 0.62,
      clearcoat: 0.25,
      clearcoatRoughness: 0.32,
    }),
  );

  const blisterMat = track(
    new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    }),
  );

  const cilantroMat = track(
    new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.46,
      side: DoubleSide,
    }),
  );

  const roseMat = track(
    new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.64,
      side: DoubleSide,
    }),
  );

  // --- Layer 0: Stoneware Platter & Base Sauce Pool ---
  const platterGroup = addLayerGroup('platter');
  const platterGeo = track(createStonewarePlatterGeometry());
  const platterMesh = new Mesh(platterGeo, ceramicMat);
  platterMesh.castShadow = true;
  platterMesh.receiveShadow = true;
  platterGroup.add(platterMesh);
  registerPick(platterMesh, 'platter');

  // Glossy makhani sauce pool resting on the stoneware platter around the lasagna base
  const poolGeo = track(new CylinderGeometry(1.56, 1.6, 0.032, 36));
  poolGeo.scale(1.06, 1, 0.82);
  const poolPos = poolGeo.attributes.position;
  for (let i = 0; i < poolPos.count; i++) {
    const x = poolPos.getX(i);
    const z = poolPos.getZ(i);
    const a = Math.atan2(z, x);
    const w = 1 + 0.045 * Math.sin(a * 3 + 0.4) + 0.025 * Math.cos(a * 5 - 1.1);
    poolPos.setX(i, x * w);
    poolPos.setZ(i, z * w);
  }
  poolGeo.computeVertexNormals();
  const poolMesh = new Mesh(poolGeo, makhaniMat);
  poolMesh.position.y = 0.145;
  poolMesh.receiveShadow = true;
  platterGroup.add(poolMesh);
  registerPick(poolMesh, 'platter');

  // --- Layers 1, 3, 5: Three Unique Blistered Whole-Wheat Roti Sheets ---
  // Wider than the sauce cushions so all 3 charred curled roti layers read clearly even when plated!
  const rotiSpecs = [
    { id: 'roti-1', w: 2.86, d: 2.28, seed: 101, rotY: 0.05 },
    { id: 'roti-2', w: 2.82, d: 2.24, seed: 207, rotY: -0.06 },
    { id: 'roti-3', w: 2.74, d: 2.18, seed: 313, rotY: 0.04 },
  ];
  for (const spec of rotiSpecs) {
    const g = addLayerGroup(spec.id);
    const geo = track(createRotiSheetGeometry(spec.w, spec.d, 0.064, spec.seed));
    const mesh = new Mesh(geo, rotiMat);
    mesh.rotation.y = spec.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    registerPick(mesh, spec.id);
  }

  // --- Layers 2 & 4: Velvety Makhani Sauce + Soft Paneer Crumbles ---
  const cubeGeo = track(createPaneerCubeGeometry());
  const tmpMat = new Matrix4();
  const tmpPos = new Vector3();
  const tmpQuat = new Quaternion();
  const tmpEuler = new Euler();
  const tmpScale = new Vector3();
  const tmpColor = new Color();

  const makhaniSpecs = [
    { id: 'makhani-1', w: 2.46, d: 1.96, h: 0.175, seed: 401 },
    { id: 'makhani-2', w: 2.4, d: 1.9, h: 0.165, seed: 509 },
  ];
  for (const spec of makhaniSpecs) {
    const g = addLayerGroup(spec.id);
    const sauceGeo = track(createMakhaniLayerGeometry(spec.w, spec.d, spec.h, spec.seed));
    const sauceMesh = new Mesh(sauceGeo, makhaniMat);
    sauceMesh.castShadow = true;
    sauceMesh.receiveShadow = true;
    g.add(sauceMesh);
    registerPick(sauceMesh, spec.id);

    // 48 soft paneer chunks nestled along edges and top of each sauce layer
    const rng = createRng(spec.seed + 17);
    const cubeCount = 48;
    const cubes = new InstancedMesh(cubeGeo, paneerCubeMat, cubeCount);
    cubes.castShadow = true;
    cubes.receiveShadow = true;
    for (let i = 0; i < cubeCount; i++) {
      // Place ~half near the visible perimeter so you see creamy paneer cubes in cross-section!
      const isPerimeter = i < 24;
      let px: number;
      let pz: number;
      if (isPerimeter) {
        const a = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.22;
        const r = 0.84 + rng() * 0.14;
        px = Math.cos(a) * spec.w * 0.5 * r;
        pz = Math.sin(a) * spec.d * 0.5 * r;
      } else {
        px = (rng() - 0.5) * spec.w * 0.78;
        pz = (rng() - 0.5) * spec.d * 0.78;
      }
      const py = isPerimeter ? (rng() - 0.3) * 0.08 : 0.04 + rng() * 0.055;
      tmpPos.set(px, py, pz);
      tmpEuler.set(rng() * 0.8, rng() * Math.PI * 2, rng() * 0.8);
      tmpQuat.setFromEuler(tmpEuler);
      const s = 0.72 + rng() * 0.58;
      tmpScale.set(s * (0.85 + rng() * 0.3), s * (0.7 + rng() * 0.35), s * (0.85 + rng() * 0.3));
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      cubes.setMatrixAt(i, tmpMat);

      // Subtle warm sauce-kissed tint variation on paneer cubes (sRGB!)
      tmpColor.setRGB(
        0.95 - rng() * 0.09,
        0.84 - rng() * 0.14,
        0.66 - rng() * 0.16,
        SRGBColorSpace,
      );
      cubes.setColorAt(i, tmpColor);
    }
    cubes.instanceMatrix.needsUpdate = true;
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    g.add(cubes);
    registerPick(cubes, spec.id);
  }

  // --- Layer 6: Airy Shredded Paneer Gratin Top (Broilable!) ---
  const paneerTopGroup = addLayerGroup('paneer-top');
  const blanketGeo = track(createPaneerBlanketGeometry());
  const blanketMesh = new Mesh(blanketGeo, paneerBlanketMat);
  blanketMesh.castShadow = true;
  blanketMesh.receiveShadow = true;
  paneerTopGroup.add(blanketMesh);
  registerPick(blanketMesh, 'paneer-top');

  // 520 individual sculpted curved shredded paneer ribbons
  const shredCount = 520;
  const shredGeo = track(createPaneerShredGeometry());
  const shreds = new InstancedMesh(shredGeo, shredMat, shredCount);
  shreds.castShadow = true;
  shreds.receiveShadow = true;

  const shredRng = createRng(777);
  const shredData: Array<{
    px: number;
    py: number;
    pz: number;
    rx: number;
    ry: number;
    rz: number;
    sx: number;
    sy: number;
    sz: number;
    brownBias: number; // higher = browns earlier and deeper
    freshTint: number;
  }> = [];

  for (let i = 0; i < shredCount; i++) {
    // Organic elliptical mound distribution
    const a = shredRng() * Math.PI * 2;
    const rad = Math.sqrt(shredRng()) * 0.94;
    const px = Math.cos(a) * 1.14 * rad;
    const pz = Math.sin(a) * 0.89 * rad;
    const domeY = (1 - rad * rad * 0.56) * 0.095;
    const fluff = shredRng() * 0.08;
    const py = 0.075 + domeY + fluff;
    const rx = (shredRng() - 0.5) * 0.55;
    const ry = shredRng() * Math.PI * 2;
    const rz = (shredRng() - 0.5) * 0.55;
    const sx = 0.72 + shredRng() * 0.82;
    const sy = 0.75 + shredRng() * 0.65;
    const sz = 0.7 + shredRng() * 0.65;

    // Topmost, fluffiest shreds catch the broiler heat first
    const brownBias = Math.min(1, Math.max(0, fluff / 0.08 * 0.65 + (1 - rad) * 0.25 + shredRng() * 0.25));
    const freshTint = shredRng();

    shredData.push({ px, py, pz, rx, ry, rz, sx, sy, sz, brownBias, freshTint });

    tmpPos.set(px, py, pz);
    tmpEuler.set(rx, ry, rz);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(sx, sy, sz);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    shreds.setMatrixAt(i, tmpMat);
  }
  shreds.instanceMatrix.needsUpdate = true;
  paneerTopGroup.add(shreds);
  registerPick(shreds, 'paneer-top');

  // 24 golden-brown broil blister bubbles that swell and char when broiled
  const blisterCount = 24;
  const blisterGeo = track(new SphereGeometry(0.12, 14, 10));
  const blisters = new InstancedMesh(blisterGeo, blisterMat, blisterCount);
  const blisterRng = createRng(821);
  const blisterData: Array<{
    px: number;
    py: number;
    pz: number;
    baseScale: number;
    delay: number;
    charred: number;
  }> = [];

  for (let i = 0; i < blisterCount; i++) {
    const a = blisterRng() * Math.PI * 2;
    const rad = Math.sqrt(blisterRng()) * 0.78;
    const px = Math.cos(a) * 1.02 * rad;
    const pz = Math.sin(a) * 0.78 * rad;
    const py = 0.1 + (1 - rad * rad * 0.55) * 0.095;
    const baseScale = 0.65 + blisterRng() * 0.78;
    const delay = blisterRng() * 0.42;
    const charred = 0.55 + blisterRng() * 0.45;
    blisterData.push({ px, py, pz, baseScale, delay, charred });
  }
  paneerTopGroup.add(blisters);

  // --- Layer 7: Cilantro Leaves & Dried Rose Petals (chef-plated natural clusters) ---
  const garnishGroup = addLayerGroup('garnish');
  const cilantroGeo = track(createCilantroLeafGeometry());
  const cilantroCount = 26;
  const cilantro = new InstancedMesh(cilantroGeo, cilantroMat, cilantroCount);
  cilantro.castShadow = true;
  const gRng = createRng(953);

  const herbClusters: Array<[number, number]> = [
    [-0.25, -0.08],
    [0.32, 0.12],
    [-0.08, 0.34],
    [0.48, -0.26],
    [-0.56, 0.18],
  ];

  for (let i = 0; i < cilantroCount; i++) {
    const [cx, cz] = herbClusters[i % herbClusters.length];
    const px = cx + (gRng() - 0.5) * 0.44;
    const pz = cz + (gRng() - 0.5) * 0.36;
    const rad = Math.min(1, Math.hypot(px / 1.15, pz / 0.9));
    const py = 0.055 + (1 - rad * rad * 0.52) * 0.095 + gRng() * 0.025;
    tmpPos.set(px, py, pz);
    tmpEuler.set((gRng() - 0.5) * 0.45, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.45);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.95 + gRng() * 0.55;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    cilantro.setMatrixAt(i, tmpMat);

    // Deep, lush fresh emerald cilantro greens in sRGB!
    tmpColor.setRGB(
      0.11 + gRng() * 0.1,
      0.38 + gRng() * 0.16,
      0.11 + gRng() * 0.08,
      SRGBColorSpace,
    );
    cilantro.setColorAt(i, tmpColor);
  }
  cilantro.instanceMatrix.needsUpdate = true;
  if (cilantro.instanceColor) cilantro.instanceColor.needsUpdate = true;
  garnishGroup.add(cilantro);
  registerPick(cilantro, 'garnish');

  const roseGeo = track(createRosePetalGeometry());
  const roseCount = 18;
  const roses = new InstancedMesh(roseGeo, roseMat, roseCount);
  roses.castShadow = true;
  for (let i = 0; i < roseCount; i++) {
    const [cx, cz] = herbClusters[i % herbClusters.length];
    const px = cx + (gRng() - 0.5) * 0.55;
    const pz = cz + (gRng() - 0.5) * 0.44;
    const rad = Math.min(1, Math.hypot(px / 1.15, pz / 0.9));
    const py = 0.068 + (1 - rad * rad * 0.52) * 0.095 + gRng() * 0.03;
    tmpPos.set(px, py, pz);
    tmpEuler.set((gRng() - 0.5) * 0.55, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.55);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.72 + gRng() * 0.46;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    roses.setMatrixAt(i, tmpMat);

    // Rich velvety dried rose crimson-burgundy in sRGB!
    tmpColor.setRGB(
      0.56 + gRng() * 0.16,
      0.1 + gRng() * 0.07,
      0.22 + gRng() * 0.1,
      SRGBColorSpace,
    );
    roses.setColorAt(i, tmpColor);
  }
  roses.instanceMatrix.needsUpdate = true;
  if (roses.instanceColor) roses.instanceColor.needsUpdate = true;
  garnishGroup.add(roses);
  registerPick(roses, 'garnish');

  // --- Subtle Warm Oven Steam Wisps (shown lightly after broiling) ---
  const steamCount = 10;
  const steamSprites: Array<{
    sprite: Sprite;
    mat: SpriteMaterial;
    baseX: number;
    baseZ: number;
    phase: number;
    speed: number;
  }> = [];
  const steamGroup = new Group();
  root.add(steamGroup);
  for (let i = 0; i < steamCount; i++) {
    const mat = track(
      new SpriteMaterial({
        map: textures.steamMap,
        color: 0xd9cfc4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sp = new Sprite(mat);
    steamGroup.add(sp);
    steamSprites.push({
      sprite: sp,
      mat,
      baseX: (gRng() - 0.5) * 1.5,
      baseZ: (gRng() - 0.5) * 1.1,
      phase: gRng(),
      speed: 0.16 + gRng() * 0.1,
    });
  }

  // --- Broil State & Preallocated Colors (Zero per-frame allocations) ---
  let broilProgress = 0; // 0 = fresh creamy paneer, 1 = golden blistered crust
  let broilAnimActive = false;
  let broilTimer = 0;
  let broilHeatPulse = 0;
  let lastRenderedBroil = -1;

  const colFresh = new Color();
  const colWarmGold = new Color(0xf0c26b);
  const colDeepGold = new Color(0xd68422);
  const colAmber = new Color(0x9e4812);
  const colChar = new Color(0x52200a);
  const colWork = new Color();

  const applyBroilVisuals = (b: number) => {
    broilUniform.value = b;
    paneerBlanketMat.roughness = 0.68 - b * 0.24;
    paneerBlanketMat.clearcoat = 0.22 + b * 0.48;
    shredMat.roughness = 0.62 - b * 0.22;
    shredMat.clearcoat = 0.25 + b * 0.44;

    // Update each paneer shred smoothly: creamy ivory -> luscious melted gold -> caramelized amber -> dark blister tips on top ~15%
    for (let i = 0; i < shredCount; i++) {
      const sd = shredData[i];
      const local = smoothstep(0, 1, Math.min(1, Math.max(0, b * (0.26 + sd.brownBias * 0.72))));

      colFresh.setRGB(
        0.95 + sd.freshTint * 0.04,
        0.90 + sd.freshTint * 0.05,
        0.79 + sd.freshTint * 0.07,
        SRGBColorSpace,
      );

      if (local < 0.45) {
        colWork.copy(colFresh).lerp(colWarmGold, local / 0.45);
      } else if (local < 0.78) {
        colWork.copy(colWarmGold).lerp(colDeepGold, (local - 0.45) / 0.33);
      } else if (local < 0.91) {
        colWork.copy(colDeepGold).lerp(colAmber, (local - 0.78) / 0.13);
      } else {
        colWork.copy(colAmber).lerp(colChar, (local - 0.91) / 0.09);
      }
      shreds.setColorAt(i, colWork);

      // Gently curl shreds upward slightly as they crisp under the broiler
      if (Math.abs(b - lastRenderedBroil) > 0.001) {
        tmpPos.set(sd.px, sd.py + local * 0.012, sd.pz);
        tmpEuler.set(sd.rx + local * 0.16, sd.ry, sd.rz - local * 0.12);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(sd.sx * (1 - local * 0.06), sd.sy * (1 + local * 0.12), sd.sz);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        shreds.setMatrixAt(i, tmpMat);
      }
    }
    shreds.instanceMatrix.needsUpdate = true;
    if (shreds.instanceColor) shreds.instanceColor.needsUpdate = true;

    // Swell & caramelize golden blister puffs
    for (let i = 0; i < blisterCount; i++) {
      const bd = blisterData[i];
      const local = smoothstep(bd.delay, Math.min(1, bd.delay + 0.52), b);
      const s = local * bd.baseScale;
      tmpPos.set(bd.px, bd.py + local * 0.022, bd.pz);
      tmpQuat.identity();
      tmpScale.set(s * 1.25, s * 0.42, s * 1.15);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      blisters.setMatrixAt(i, tmpMat);

      colWork.copy(colDeepGold).lerp(colChar, local * bd.charred * 0.82);
      blisters.setColorAt(i, colWork);
    }
    blisters.instanceMatrix.needsUpdate = true;
    if (blisters.instanceColor) blisters.instanceColor.needsUpdate = true;

    lastRenderedBroil = b;
  };

  // Initialize unbroiled visuals once
  applyBroilVisuals(0);

  return {
    id: 'lasagna',
    root,
    layers,
    pickMeshes,
    triggerAction(reducedMotion: boolean) {
      if (reducedMotion) {
        broilProgress = broilProgress > 0.5 ? 0 : 1;
        broilAnimActive = false;
        broilHeatPulse = 0;
        applyBroilVisuals(broilProgress);
        return;
      }
      // Always repeatable: reset smoothly to fresh and run a crisp 2.2s broil!
      broilProgress = 0;
      broilTimer = 0;
      broilAnimActive = true;
      applyBroilVisuals(0);
    },
    isActionComplete() {
      return broilProgress >= 0.98;
    },
    isActionActive() {
      return broilAnimActive;
    },
    resetAction() {
      broilProgress = 0;
      broilAnimActive = false;
      broilTimer = 0;
      broilHeatPulse = 0;
      broilLight.intensity = 0;
      applyBroilVisuals(0);
    },
    update(dt, elapsed, explode, hoveredLayerId, reducedMotion) {
      if (broilAnimActive) {
        broilTimer += dt;
        const duration = 2.25;
        const t = Math.min(1, broilTimer / duration);
        broilProgress = smoothstep(0, 1, t);
        // Overhead broiler element warm glow swells then settles
        broilHeatPulse = Math.sin(t * Math.PI) * 1.45;
        applyBroilVisuals(broilProgress);
        if (t >= 1) {
          broilAnimActive = false;
          broilHeatPulse = 0;
        }
      } else {
        broilHeatPulse = Math.max(0, broilHeatPulse - dt * 3);
      }

      broilLight.intensity = root.visible ? broilHeatPulse : 0;

      // Smoothly position each layer from plated -> exploded + subtle hover lift
      for (let i = 0; i < layers.length; i++) {
        const info = layers[i];
        const g = layerGroups.get(info.id);
        if (!g) continue;

        const isHovered = hoveredLayerId === info.id;
        const targetY = info.baseY + (info.explodeY - info.baseY) * explode;
        const hoverLift = isHovered ? (0.045 + explode * 0.04) : 0;
        const idleFloat =
          !reducedMotion && explode > 0.02
            ? Math.sin(elapsed * 1.55 + i * 0.85) * 0.016 * explode
            : 0;

        g.position.y = targetY + hoverLift + idleFloat;
        g.rotation.x = (info.explodeTiltX ?? 0) * explode;
        g.rotation.z = (info.explodeTiltZ ?? 0) * explode;
      }

      // Gentle oven-warm steam rising lightly from freshly broiled lasagna
      const topLayerY =
        layers[6].baseY + (layers[6].explodeY - layers[6].baseY) * explode + 0.22;
      steamGroup.position.y = topLayerY;
      const steamStrength = reducedMotion ? 0 : broilProgress * 0.16 * (1 - explode * 0.45);
      for (let i = 0; i < steamSprites.length; i++) {
        const sp = steamSprites[i];
        if (steamStrength < 0.005) {
          sp.sprite.visible = false;
          continue;
        }
        sp.sprite.visible = true;
        const life = (sp.phase + elapsed * sp.speed) % 1;
        sp.sprite.position.set(
          sp.baseX + Math.sin(elapsed * 1.1 + i) * 0.12 * life,
          life * 1.15,
          sp.baseZ + Math.cos(elapsed * 0.9 + i * 1.3) * 0.08 * life,
        );
        const sc = 0.45 + life * 0.85;
        sp.sprite.scale.set(sc, sc, 1);
        sp.mat.opacity = Math.sin(life * Math.PI) * steamStrength;
      }
    },
    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
