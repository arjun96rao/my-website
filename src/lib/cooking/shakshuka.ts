import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { createCilantroLeafGeometry } from './lasagna';
import { createRng, fbm2D, TextureBundle } from './textures';
import { DishController, LayerInfo } from './types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Authentic cast-iron skillet body with flared walls, rolled rim, and dual pour spouts */
function createSkilletBodyGeometry(): BufferGeometry {
  // Lathe profile (inner bottom -> inner wall -> rounded lip -> outer wall -> outer bottom)
  const pts: Vector2[] = [
    new Vector2(0.0, 0.1),
    new Vector2(1.42, 0.1),
    new Vector2(1.56, 0.12),
    new Vector2(1.66, 0.2),
    new Vector2(1.86, 0.52),
    new Vector2(1.94, 0.6),
    new Vector2(2.02, 0.6),
    new Vector2(2.05, 0.54),
    new Vector2(1.81, 0.12),
    new Vector2(1.68, 0.03),
    new Vector2(1.48, 0.0),
    new Vector2(0.0, 0.0),
  ];

  const geo = new LatheGeometry(pts, 64);
  const pos = geo.attributes.position;

  // Pinch two subtle pour spouts at angle = +PI/2 and -PI/2 near the top rim
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.34) {
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const rimMask = smoothstep(0.36, 0.58, y);
      // Spouts on front-ish & back-ish sides perpendicular to handle along +X
      const spout1 = Math.exp(-Math.pow(a - Math.PI / 2, 2) / 0.045);
      const spout2 = Math.exp(-Math.pow(a + Math.PI / 2, 2) / 0.045);
      const spout = (spout1 + spout2) * rimMask;
      if (spout > 0.001) {
        const nr = r + spout * 0.14;
        pos.setX(i, (x / r) * nr);
        pos.setZ(i, (z / r) * nr);
        pos.setY(i, y + spout * 0.025);
      }
    }
  }

  geo.computeVertexNormals();
  return geo;
}

/** Tapered cast-iron handle with teardrop hanging hole */
function createSkilletHandleGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.22);
  shape.lineTo(1.32, -0.17);
  shape.quadraticCurveTo(1.56, -0.15, 1.56, 0);
  shape.quadraticCurveTo(1.56, 0.15, 1.32, 0.17);
  shape.lineTo(0, 0.22);
  shape.closePath();

  // Teardrop hanging hole near tip
  const hole = new Path();
  hole.moveTo(1.06, 0);
  hole.quadraticCurveTo(1.22, -0.075, 1.36, -0.06);
  hole.quadraticCurveTo(1.44, 0, 1.36, 0.06);
  hole.quadraticCurveTo(1.22, 0.075, 1.06, 0);
  shape.holes.push(hole);

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.024,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Small cast-iron helper loop handle opposite the main handle */
function createHelperTabGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.32);
  shape.quadraticCurveTo(-0.34, -0.3, -0.36, 0);
  shape.quadraticCurveTo(-0.34, 0.3, 0, 0.32);
  shape.closePath();

  const hole = new Path();
  hole.moveTo(-0.08, -0.17);
  hole.quadraticCurveTo(-0.23, -0.15, -0.24, 0);
  hole.quadraticCurveTo(-0.23, 0.15, -0.08, 0.17);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Custom true kidney-shaped bean geometry (reniform curve + concave hilum indentation).
 * Unmistakably real rajma kidney beans, never spheres or plain pills.
 */
function createKidneyBeanGeometry(): BufferGeometry {
  const radialSegs = 14;
  const lengthSegs = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const beanLen = 0.23;
  const beanRadX = 0.072;
  const beanRadY = 0.056;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs; // [0, 1] along spine
    const s = (t - 0.5) * 2; // [-1, 1]

    // Rounded profile at poles with slight plump bulge at ends
    const capProfile = Math.sqrt(Math.max(0, 1 - s * s));
    const endPlump = 1 + 0.14 * s * s;

    // Reniform (kidney) spine curve: bends smoothly along -Z in the middle
    const spineX = s * beanLen * 0.5;
    const spineZ = -0.028 * (1 - s * s);

    // Tangent angle for perpendicular cross-section
    const dxdt = beanLen;
    const dzdt = 0.028 * 4 * s;
    const ang = Math.atan2(dzdt, dxdt);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const phi = u * Math.PI * 2;

      // Inner curve concave hilum dimple (where phi points toward +Z inner curve)
      const innerSide = Math.max(0, Math.sin(phi));
      const centerMask = Math.exp(-s * s * 4.5);
      const hilumIndent = 1 - 0.36 * innerSide * centerMask;

      const rx = Math.cos(phi) * beanRadY * capProfile * endPlump; // thickness (Y)
      const rz = Math.sin(phi) * beanRadX * capProfile * endPlump * hilumIndent; // width (Z)

      const vx = spineX - sinA * rz;
      const vy = rx;
      const vz = spineZ + cosA * rz;

      positions.push(vx, vy, vz);
      uvs.push(t, u);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Curved whole dried red chili pod for the tadka */
function createDriedChiliGeometry(): BufferGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(-0.24, 0.01, -0.04),
    new Vector3(-0.08, 0.03, 0.03),
    new Vector3(0.09, 0.025, 0.045),
    new Vector3(0.24, 0.01, -0.03),
  ]);
  const geo = new TubeGeometry(curve, 14, 0.038, 8, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (x + 0.24) / 0.48));
    // Taper sharply to a pointed tip on one end, rounded stem cap on the other
    const taper = Math.sin(t * Math.PI) * (1.15 - 0.55 * t) + 0.08;
    const cPt = curve.getPoint(t);
    pos.setXYZ(
      i,
      cPt.x + (x - cPt.x) * taper,
      cPt.y + (y - cPt.y) * taper,
      cPt.z + (z - cPt.z) * taper,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/** Curved crispy tempered curry leaf */
function createCurryLeafGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-0.11, 0);
  shape.quadraticCurveTo(-0.02, 0.052, 0.11, 0);
  shape.quadraticCurveTo(-0.02, -0.052, -0.11, 0);
  const geo = new ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setY(i, y + 0.022 * Math.abs(z) * 16 - 0.015 * x * x * 40);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Organic sinuous chili-ghee oil puddle (no flat circle discs) */
function createOilPuddleGeometry(seed: number): BufferGeometry {
  const shape = new Shape();
  const pts = 24;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r =
      0.16 *
      (1 +
        0.28 * Math.sin(a * 2 + seed) +
        0.18 * Math.cos(a * 3 - seed * 1.4) +
        0.11 * Math.sin(a * 5 + seed * 0.6));
    const x = Math.cos(a) * r * 1.35;
    const y = Math.sin(a) * r * 0.78;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Sculpted irregular lacy egg white with pillowy inner albumen ring & toasted lacy perimeter */
function createLacyEggWhiteGeometry(seed: number): BufferGeometry {
  const rings = 14;
  const segs = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const baseRadius = 0.56;

  // Center vertex (creamy warm albumen white)
  positions.push(0, 0.06, 0);
  uvs.push(0.5, 0.5);
  colors.push(0.98, 0.96, 0.91);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      // Irregular multi-lobed organic poached-egg perimeter
      const lobe =
        1 +
        0.16 * Math.sin(a * 2 + seed) +
        0.11 * Math.cos(a * 3 - seed * 1.4) +
        0.075 * Math.sin(a * 5 + seed * 0.7) +
        0.045 * Math.cos(a * 8 - seed * 2.1);
      const rad = baseRadius * frac * (0.64 + 0.36 * lobe * smoothstep(0.15, 0.9, frac));

      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;

      // Thick glossy inner albumen pillow tapering to a delicate ruffled lacy rim
      const pillow = Math.exp(-frac * frac * 2.6) * 0.064;
      const lacyRim = smoothstep(0.75, 0.94, frac) * (1 - smoothstep(0.94, 1.0, frac)) * 0.018 * (0.7 + 0.5 * Math.sin(a * 11 + seed));
      const y = 0.009 + pillow + lacyRim;

      positions.push(x, y, z);
      uvs.push(0.5 + (x / (baseRadius * 2.4)), 0.5 + (z / (baseRadius * 2.4)));

      // Subtle butter-toasted golden-cream lacy edge so whites read crisply against both sauce & #ffffff
      const edgeBrown = smoothstep(0.76, 1.0, frac) * (0.65 + 0.35 * Math.sin(a * 7 + seed));
      const cr = 0.98 - edgeBrown * 0.16;
      const cg = 0.96 - edgeBrown * 0.28;
      const cb = 0.91 - edgeBrown * 0.42;
      colors.push(cr, cg, cb);
    }
  }

  // Center fan
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }
  // Rings
  for (let r = 1; r < rings; r++) {
    const rowStart = 1 + (r - 1) * segs;
    const nextRow = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs;
      indices.push(rowStart + s, rowStart + ns, nextRow + s);
      indices.push(rowStart + ns, nextRow + ns, nextRow + s);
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

/** One half of a cracked speckled eggshell with subtle jagged crack rim */
function createEggshellHalfGeometry(side: -1 | 1): BufferGeometry {
  const geo = new SphereGeometry(
    0.26,
    20,
    12,
    0,
    Math.PI * 2,
    side === -1 ? 0 : Math.PI * 0.48,
    Math.PI * 0.52,
  );
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Elongate into true egg ovoid silhouette (slightly narrower top pole)
    const taper = y > 0 ? 1 - y * 0.45 : 1 + Math.abs(y) * 0.08;
    x *= taper;
    z *= taper;
    y *= 1.28;

    // Subtle crisp jagged crack teeth along the equatorial seam
    if (Math.abs(y) < 0.06) {
      const a = Math.atan2(z, x);
      const jag = Math.sin(a * 7) * 0.022 + Math.cos(a * 11) * 0.012;
      y += jag;
    }
    pos.setXYZ(i, x, y, z);
  }
  // Rotate so the two halves open horizontally around a hinge above the well
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** High-resolution circular shakshuka sauce bed supporting dynamic simmering & impact ripples */
interface SauceBed {
  mesh: Mesh;
  geo: BufferGeometry;
  baseY: Float32Array;
  vertX: Float32Array;
  vertZ: Float32Array;
  topIndices: number[];
}

function createSauceBed(
  mat: MeshPhysicalMaterial,
  wellCenters: Array<[number, number]>,
): SauceBed {
  const rings = 20;
  const segs = 48;
  const radius = 1.79;
  const thickness = 0.22;

  // Build top circular surface + cylindrical outer skirt so it looks thick & sculptural when exploded
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const topIndices: number[] = [];

  // Center vertex (index 0)
  positions.push(0, thickness * 0.5, 0);
  uvs.push(0.5, 0.5);
  topIndices.push(0);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    const rad = frac * radius;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;

      const u = x / (radius * 2) + 0.5;
      const v = z / (radius * 2) + 0.5;
      const organic = (fbm2D(u, v, 5, 3, 641) - 0.5) * 0.05;

      // Subtle spoon-pressed simmering wells where the eggs nestle
      let wellDip = 0;
      for (const [wx, wz] of wellCenters) {
        const d2 = (x - wx) * (x - wx) + (z - wz) * (z - wz);
        wellDip += Math.exp(-d2 / 0.22) * 0.06;
      }

      // Slight meniscus clinging up at the skillet wall
      const meniscus = smoothstep(0.84, 1.0, frac) * 0.032;
      const y = thickness * 0.5 + organic - wellDip + meniscus;

      topIndices.push(positions.length / 3);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  // Top triangles
  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs;
    indices.push(0, 1 + ns, 1 + s);
  }
  for (let r = 1; r < rings; r++) {
    const row = 1 + (r - 1) * segs;
    const next = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs;
      indices.push(row + s, row + ns, next + s);
      indices.push(row + ns, next + ns, next + s);
    }
  }

  // Outer skirt & flat underside (visible when exploded!)
  const outerTopStart = 1 + (rings - 1) * segs;
  const bottomRingStart = positions.length / 3;
  for (let s = 0; s < segs; s++) {
    const a = (s / segs) * Math.PI * 2;
    const x = Math.cos(a) * (radius * 0.92);
    const z = Math.sin(a) * (radius * 0.92);
    positions.push(x, -thickness * 0.5, z);
    uvs.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
  }
  const bottomCenterIdx = positions.length / 3;
  positions.push(0, -thickness * 0.5, 0);
  uvs.push(0.5, 0.5);

  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs;
    indices.push(outerTopStart + s, outerTopStart + ns, bottomRingStart + s);
    indices.push(outerTopStart + ns, bottomRingStart + ns, bottomRingStart + s);
    indices.push(bottomCenterIdx, bottomRingStart + s, bottomRingStart + ns);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const posAttr = geo.attributes.position;
  const baseY = new Float32Array(posAttr.count);
  const vertX = new Float32Array(posAttr.count);
  const vertZ = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    vertX[i] = posAttr.getX(i);
    baseY[i] = posAttr.getY(i);
    vertZ[i] = posAttr.getZ(i);
  }

  const mesh = new Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, geo, baseY, vertX, vertZ, topIndices };
}

interface EggUnit {
  wellX: number;
  wellZ: number;
  startDelay: number;
  shellGroup: Group;
  shellLeft: Mesh;
  shellRight: Mesh;
  dropGroup: Group;
  dropYolk: Mesh;
  dropWhite: Mesh;
  poachedGroup: Group;
  whiteMesh: Mesh;
  whiteMat: MeshPhysicalMaterial;
  yolkMesh: Mesh;
  splashDrops: Array<{ mesh: Mesh; vx: number; vy: number; vz: number }>;
  impactTime: number; // elapsed since impact (-1 if not hit yet)
  phase: 'idle' | 'shell' | 'falling' | 'settling' | 'done';
  timer: number;
}

export function createShakshukaDish(textures: TextureBundle): DishController {
  const root = new Group();
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const pickMeshes: Object3D[] = [];
  const layerGroups = new Map<string, Group>();

  let eggsHaveAppeared = false;

  const layers: LayerInfo[] = [
    {
      id: 'skillet',
      name: 'Seasoned cast-iron skillet',
      tradition: 'Maghrebi & Levantine',
      baseY: 0.0,
      explodeY: 0.0,
    },
    {
      id: 'sauce',
      name: 'Simmering tomato-onion base',
      tradition: 'North African shakshuka',
      baseY: 0.29,
      explodeY: 0.78,
    },
    {
      id: 'rajma',
      name: 'Spiced rajma kidney beans',
      tradition: 'North Indian',
      baseY: 0.4,
      explodeY: 1.42,
      explodeTiltZ: 0.02,
    },
    {
      id: 'tadka',
      name: 'Chili-ghee tadka tempering',
      tradition: 'Indian',
      baseY: 0.425,
      explodeY: 2.02,
      explodeTiltX: -0.02,
    },
    {
      id: 'eggs',
      name: 'Poached skillet eggs',
      tradition: 'Shakshuka',
      baseY: 0.455,
      explodeY: 2.62,
      isActive: () => eggsHaveAppeared,
    },
    {
      id: 'garnish',
      name: 'Cilantro & crushed chili',
      tradition: 'Fusion finish',
      baseY: 0.5,
      explodeY: 3.16,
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
  const castIronMat = track(
    new MeshStandardMaterial({
      color: 0x353437,
      map: textures.castIronMap,
      bumpMap: textures.castIronBump,
      bumpScale: 0.026,
      roughness: 0.52,
      metalness: 0.48,
    }),
  );

  const sauceMat = track(
    new MeshPhysicalMaterial({
      map: textures.rajmaSauceMap,
      bumpMap: textures.rajmaSauceBump,
      bumpScale: 0.036,
      roughnessMap: textures.rajmaSauceRough,
      roughness: 0.54,
      metalness: 0.02,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
    }),
  );

  const beanMat = track(
    new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    }),
  );

  const gheePoolMat = track(
    new MeshPhysicalMaterial({
      color: 0xb52406,
      roughness: 0.1,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.78,
    }),
  );

  const chiliMat = track(
    new MeshPhysicalMaterial({
      color: 0x8f180c,
      roughness: 0.28,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    }),
  );

  const curryLeafMat = track(
    new MeshStandardMaterial({
      color: 0x25441d,
      roughness: 0.36,
      side: DoubleSide,
    }),
  );

  const seedMat = track(
    new MeshStandardMaterial({
      color: 0x3b2310,
      roughness: 0.52,
    }),
  );

  const bubbleMat = track(
    new MeshPhysicalMaterial({
      color: 0xc23814,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.88,
    }),
  );

  const eggshellOuterMat = track(
    new MeshStandardMaterial({
      map: textures.eggshellMap,
      bumpMap: textures.eggshellBump,
      bumpScale: 0.015,
      roughness: 0.58,
      side: DoubleSide,
    }),
  );

  const yolkMat = track(
    new MeshPhysicalMaterial({
      color: 0xf49408,
      emissive: 0x3a1400,
      emissiveIntensity: 0.12,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    }),
  );

  const cilantroMat = track(
    new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.44,
      side: DoubleSide,
    }),
  );

  const chiliFlakeMat = track(
    new MeshStandardMaterial({
      color: 0xb82210,
      roughness: 0.55,
      side: DoubleSide,
    }),
  );

  // Two egg well centers (nicely balanced in the skillet)
  const wellCenters: Array<[number, number]> = [
    [-0.56, 0.14],
    [0.54, -0.18],
  ];

  // --- Layer 0: Cast-Iron Skillet ---
  const skilletGroup = addLayerGroup('skillet');
  const skilletGeo = track(createSkilletBodyGeometry());
  const skilletMesh = new Mesh(skilletGeo, castIronMat);
  skilletMesh.castShadow = true;
  skilletMesh.receiveShadow = true;
  skilletGroup.add(skilletMesh);
  registerPick(skilletMesh, 'skillet');

  const handleGeo = track(createSkilletHandleGeometry());
  const handleMesh = new Mesh(handleGeo, castIronMat);
  handleMesh.position.set(1.88, 0.52, 0);
  handleMesh.rotation.z = 0.12;
  handleMesh.castShadow = true;
  handleMesh.receiveShadow = true;
  skilletGroup.add(handleMesh);
  registerPick(handleMesh, 'skillet');

  const helperGeo = track(createHelperTabGeometry());
  const helperMesh = new Mesh(helperGeo, castIronMat);
  helperMesh.position.set(-1.92, 0.5, 0);
  helperMesh.castShadow = true;
  helperMesh.receiveShadow = true;
  skilletGroup.add(helperMesh);
  registerPick(helperMesh, 'skillet');

  // --- Layer 1: Simmering Spiced Tomato-Onion Base ---
  const sauceGroup = addLayerGroup('sauce');
  const sauceBed = createSauceBed(sauceMat, wellCenters);
  track(sauceBed.geo);
  sauceGroup.add(sauceBed.mesh);
  registerPick(sauceBed.mesh, 'sauce');

  // 26 live simmering sauce bubbles
  const bubbleCount = 26;
  const bubbleGeo = track(new SphereGeometry(0.062, 10, 8));
  const bubbles = new InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  const bRng = createRng(419);
  const bubbleSpecs: Array<{
    x: number;
    z: number;
    phase: number;
    speed: number;
    maxScale: number;
  }> = [];
  for (let i = 0; i < bubbleCount; i++) {
    const a = bRng() * Math.PI * 2;
    const rad = Math.sqrt(bRng()) * 1.48;
    bubbleSpecs.push({
      x: Math.cos(a) * rad,
      z: Math.sin(a) * rad,
      phase: bRng(),
      speed: 0.45 + bRng() * 0.55,
      maxScale: 0.65 + bRng() * 0.85,
    });
  }
  sauceGroup.add(bubbles);

  // --- Layer 2: 112 Sculpted Plump Rajma (Kidney Beans) ---
  const rajmaGroup = addLayerGroup('rajma');
  const beanGeo = track(createKidneyBeanGeometry());
  const beanCount = 112;
  const beans = new InstancedMesh(beanGeo, beanMat, beanCount);
  beans.castShadow = true;
  beans.receiveShadow = true;

  const tmpMat = new Matrix4();
  const tmpPos = new Vector3();
  const tmpQuat = new Quaternion();
  const tmpEuler = new Euler();
  const tmpScale = new Vector3();
  const tmpColor = new Color();

  const beanRng = createRng(521);
  let placed = 0;
  let attempts = 0;
  while (placed < beanCount && attempts < 900) {
    attempts++;
    const a = beanRng() * Math.PI * 2;
    const rad = Math.sqrt(beanRng()) * 1.52;
    const bx = Math.cos(a) * rad;
    const bz = Math.sin(a) * rad;

    // Keep the centers of the two egg wells slightly clearer so eggs sit snugly
    let inWell = false;
    for (const [wx, wz] of wellCenters) {
      if (Math.hypot(bx - wx, bz - wz) < 0.34 && beanRng() < 0.82) {
        inWell = true;
        break;
      }
    }
    if (inWell) continue;

    const by = 0.005 + (beanRng() - 0.35) * 0.045;
    tmpPos.set(bx, by, bz);
    tmpEuler.set(
      (beanRng() - 0.5) * 0.75,
      beanRng() * Math.PI * 2,
      (beanRng() - 0.5) * 0.75,
    );
    tmpQuat.setFromEuler(tmpEuler);
    const sc = 0.92 + beanRng() * 0.44;
    tmpScale.set(sc, sc * (0.92 + beanRng() * 0.16), sc);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    beans.setMatrixAt(placed, tmpMat);

    // Authentic rajma deep glossy mahogany-burgundy palette (sRGB!)
    const shade = beanRng();
    tmpColor.setRGB(
      0.32 + shade * 0.18,
      0.07 + shade * 0.06,
      0.05 + shade * 0.04,
      SRGBColorSpace,
    );
    beans.setColorAt(placed, tmpColor);
    placed++;
  }
  beans.count = placed;
  beans.instanceMatrix.needsUpdate = true;
  if (beans.instanceColor) beans.instanceColor.needsUpdate = true;
  rajmaGroup.add(beans);
  registerPick(beans, 'rajma');

  // --- Layer 3: Chili-Ghee Tadka Tempering ---
  const tadkaGroup = addLayerGroup('tadka');
  const tadkaRng = createRng(631);

  // Glistening organic hand-drizzled chili-ghee puddles swirling around the sauce
  const gheeGeo = track(createOilPuddleGeometry(637));
  const gheeCount = 12;
  const gheePools = new InstancedMesh(gheeGeo, gheePoolMat, gheeCount);
  for (let i = 0; i < gheeCount; i++) {
    const a = (i / gheeCount) * Math.PI * 2 + (tadkaRng() - 0.5) * 0.45;
    const rad = 0.42 + tadkaRng() * 1.05;
    tmpPos.set(Math.cos(a) * rad, 0.008, Math.sin(a) * rad);
    tmpEuler.set(0, tadkaRng() * Math.PI * 2, 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(0.75 + tadkaRng() * 1.05, 1, 0.65 + tadkaRng() * 0.95);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    gheePools.setMatrixAt(i, tmpMat);
  }
  gheePools.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(gheePools);
  registerPick(gheePools, 'tadka');

  // 5 whole blistered dried red chilies
  const chiliGeo = track(createDriedChiliGeometry());
  const chiliCount = 5;
  const chilies = new InstancedMesh(chiliGeo, chiliMat, chiliCount);
  chilies.castShadow = true;
  const chiliCoords: Array<[number, number, number]> = [
    [-0.12, -0.78, 0.6],
    [0.98, 0.56, 2.2],
    [-1.08, -0.58, -0.8],
    [0.14, 0.86, 1.3],
    [-0.92, 0.72, 2.7],
  ];
  for (let i = 0; i < chiliCount; i++) {
    const [cx, cz, ry] = chiliCoords[i];
    tmpPos.set(cx, 0.032, cz);
    tmpEuler.set(0.12, ry, -0.08);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.92 + tadkaRng() * 0.25;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    chilies.setMatrixAt(i, tmpMat);
  }
  chilies.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(chilies);
  registerPick(chilies, 'tadka');

  // 16 crispy tempered curry leaves
  const curryGeo = track(createCurryLeafGeometry());
  const curryCount = 16;
  const curryLeaves = new InstancedMesh(curryGeo, curryLeafMat, curryCount);
  curryLeaves.castShadow = true;
  for (let i = 0; i < curryCount; i++) {
    const a = tadkaRng() * Math.PI * 2;
    const rad = 0.28 + tadkaRng() * 1.18;
    tmpPos.set(Math.cos(a) * rad, 0.022 + tadkaRng() * 0.015, Math.sin(a) * rad);
    tmpEuler.set((tadkaRng() - 0.5) * 0.35, tadkaRng() * Math.PI * 2, (tadkaRng() - 0.5) * 0.35);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.95 + tadkaRng() * 0.55;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    curryLeaves.setMatrixAt(i, tmpMat);
  }
  curryLeaves.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(curryLeaves);
  registerPick(curryLeaves, 'tadka');

  // 55 cracked cumin & mustard seeds in the tadka
  const seedGeo = track(new SphereGeometry(0.018, 6, 5));
  seedGeo.scale(1.8, 0.7, 0.85);
  const seedCount = 55;
  const seeds = new InstancedMesh(seedGeo, seedMat, seedCount);
  for (let i = 0; i < seedCount; i++) {
    const a = tadkaRng() * Math.PI * 2;
    const rad = Math.sqrt(tadkaRng()) * 1.42;
    tmpPos.set(Math.cos(a) * rad, 0.016, Math.sin(a) * rad);
    tmpEuler.set(0, tadkaRng() * Math.PI * 2, 0);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.8 + tadkaRng() * 0.6;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    seeds.setMatrixAt(i, tmpMat);
  }
  seeds.instanceMatrix.needsUpdate = true;
  tadkaGroup.add(seeds);

  // --- Layer 4: Poached Skillet Eggs (Signature Live Moment!) ---
  const eggsGroup = addLayerGroup('eggs');
  const shellLeftGeo = track(createEggshellHalfGeometry(-1));
  const shellRightGeo = track(createEggshellHalfGeometry(1));
  const yolkGeo = track(new SphereGeometry(0.205, 22, 16));
  yolkGeo.scale(1.04, 0.68, 1.0);
  const dropWhiteGeo = track(new SphereGeometry(0.18, 14, 12));
  dropWhiteGeo.scale(0.85, 1.45, 0.85);
  const splashGeo = track(new SphereGeometry(0.032, 8, 6));

  const eggUnits: EggUnit[] = [];
  const rawDropWhiteMat = track(
    new MeshPhysicalMaterial({
      color: 0xf4eee0,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.56,
    }),
  );

  for (let idx = 0; idx < wellCenters.length; idx++) {
    const [wx, wz] = wellCenters[idx];

    // Shell halves hovering above the well during crack
    const shellGroup = new Group();
    shellGroup.position.set(wx, 1.52, wz);
    shellGroup.visible = false;
    const shellLeft = new Mesh(shellLeftGeo, eggshellOuterMat);
    const shellRight = new Mesh(shellRightGeo, eggshellOuterMat);
    shellLeft.castShadow = true;
    shellRight.castShadow = true;
    shellGroup.add(shellLeft, shellRight);
    eggsGroup.add(shellGroup);

    // Falling liquid egg (gravity drop)
    const dropGroup = new Group();
    dropGroup.position.set(wx, 1.4, wz);
    dropGroup.visible = false;
    const dropWhite = new Mesh(dropWhiteGeo, rawDropWhiteMat);
    const dropYolk = new Mesh(yolkGeo, yolkMat);
    dropYolk.scale.set(0.85, 1.05, 0.85);
    dropYolk.position.y = -0.05;
    dropGroup.add(dropWhite, dropYolk);
    eggsGroup.add(dropGroup);

    // Poached egg in the sauce (spreading & setting lacy white + domed glossy yolk)
    const poachedGroup = new Group();
    poachedGroup.position.set(wx, 0.0, wz);
    poachedGroup.visible = false;

    const whiteGeo = track(createLacyEggWhiteGeometry(701 + idx * 43));
    const whiteMat = track(
      new MeshPhysicalMaterial({
        color: 0xf4eee0,
        vertexColors: true,
        roughness: 0.16,
        clearcoat: 0.88,
        clearcoatRoughness: 0.09,
        transparent: true,
        opacity: 0.42,
      }),
    );
    const whiteMesh = new Mesh(whiteGeo, whiteMat);
    whiteMesh.castShadow = true;
    whiteMesh.receiveShadow = true;
    registerPick(whiteMesh, 'eggs');

    const yolkMesh = new Mesh(yolkGeo, yolkMat);
    yolkMesh.position.set(idx === 0 ? 0.04 : -0.03, 0.105, idx === 0 ? -0.02 : 0.03);
    yolkMesh.castShadow = true;
    registerPick(yolkMesh, 'eggs');

    poachedGroup.add(whiteMesh, yolkMesh);
    eggsGroup.add(poachedGroup);

    // Impact splash droplets
    const splashDrops: EggUnit['splashDrops'] = [];
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2 + idx * 0.4;
      const sm = new Mesh(splashGeo, bubbleMat);
      sm.visible = false;
      eggsGroup.add(sm);
      splashDrops.push({
        mesh: sm,
        vx: Math.cos(sa) * (0.55 + (s % 3) * 0.16),
        vy: 0.95 + (s % 2) * 0.32,
        vz: Math.sin(sa) * (0.55 + ((s + 1) % 3) * 0.16),
      });
    }

    eggUnits.push({
      wellX: wx,
      wellZ: wz,
      startDelay: idx * 0.52,
      shellGroup,
      shellLeft,
      shellRight,
      dropGroup,
      dropYolk,
      dropWhite,
      poachedGroup,
      whiteMesh,
      whiteMat,
      yolkMesh,
      splashDrops,
      impactTime: -1,
      phase: 'idle',
      timer: 0,
    });
  }

  // --- Layer 5: Fresh Cilantro & Crushed Red Chili Garnish ---
  const garnishGroup = addLayerGroup('garnish');
  const gRng = createRng(863);
  const cilGeo = track(createCilantroLeafGeometry());
  const cilCount = 24;
  const cilantro = new InstancedMesh(cilGeo, cilantroMat, cilCount);
  cilantro.castShadow = true;
  for (let i = 0; i < cilCount; i++) {
    const a = (i / cilCount) * Math.PI * 2 + (gRng() - 0.5) * 0.35;
    const rad = 0.42 + gRng() * 1.02;
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    tmpPos.set(px, 0.02 + gRng() * 0.03, pz);
    tmpEuler.set((gRng() - 0.5) * 0.45, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.45);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 1.0 + gRng() * 0.65;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    cilantro.setMatrixAt(i, tmpMat);

    tmpColor.setRGB(
      0.11 + gRng() * 0.09,
      0.39 + gRng() * 0.16,
      0.11 + gRng() * 0.07,
      SRGBColorSpace,
    );
    cilantro.setColorAt(i, tmpColor);
  }
  cilantro.instanceMatrix.needsUpdate = true;
  if (cilantro.instanceColor) cilantro.instanceColor.needsUpdate = true;
  garnishGroup.add(cilantro);
  registerPick(cilantro, 'garnish');

  const flakeGeo = track(new PlaneGeometry(0.036, 0.026));
  flakeGeo.rotateX(-Math.PI / 2);
  const flakeCount = 28;
  const flakes = new InstancedMesh(flakeGeo, chiliFlakeMat, flakeCount);
  for (let i = 0; i < flakeCount; i++) {
    const a = gRng() * Math.PI * 2;
    const rad = Math.sqrt(gRng()) * 1.35;
    tmpPos.set(Math.cos(a) * rad, 0.025, Math.sin(a) * rad);
    tmpEuler.set((gRng() - 0.5) * 0.3, gRng() * Math.PI * 2, (gRng() - 0.5) * 0.3);
    tmpQuat.setFromEuler(tmpEuler);
    const s = 0.8 + gRng() * 0.7;
    tmpScale.set(s, s, s);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    flakes.setMatrixAt(i, tmpMat);
  }
  flakes.instanceMatrix.needsUpdate = true;
  garnishGroup.add(flakes);

  // --- Gentle Rising Skillet Steam ---
  const steamCount = 14;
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
        color: 0xd6cdc4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sp = new Sprite(mat);
    steamGroup.add(sp);
    const a = gRng() * Math.PI * 2;
    const r = Math.sqrt(gRng()) * 1.15;
    steamSprites.push({
      sprite: sp,
      mat,
      baseX: Math.cos(a) * r,
      baseZ: Math.sin(a) * r,
      phase: gRng(),
      speed: 0.15 + gRng() * 0.11,
    });
  }

  // --- Egg-Crack State ---
  let crackSequenceActive = false;
  let crackSequenceTime = 0;
  const colRawWhite = new Color(0xede6d3);
  const colSetWhite = new Color(0xfbf8f2);

  const resetEggs = () => {
    crackSequenceActive = false;
    crackSequenceTime = 0;
    eggsHaveAppeared = false;
    for (const unit of eggUnits) {
      unit.phase = 'idle';
      unit.timer = 0;
      unit.impactTime = -1;
      unit.shellGroup.visible = false;
      unit.dropGroup.visible = false;
      unit.poachedGroup.visible = false;
      for (const sd of unit.splashDrops) sd.mesh.visible = false;
    }
  };

  const snapEggsSet = () => {
    crackSequenceActive = false;
    eggsHaveAppeared = true;
    for (const unit of eggUnits) {
      unit.phase = 'done';
      unit.impactTime = 5;
      unit.shellGroup.visible = false;
      unit.dropGroup.visible = false;
      unit.poachedGroup.visible = true;
      unit.whiteMesh.scale.set(1, 1, 1);
      unit.whiteMat.color.copy(colSetWhite);
      unit.whiteMat.opacity = 0.96;
      unit.yolkMesh.scale.set(1, 1, 1);
      unit.yolkMesh.position.y = 0.105;
      for (const sd of unit.splashDrops) sd.mesh.visible = false;
    }
  };

  return {
    id: 'shakshuka',
    root,
    layers,
    pickMeshes,
    triggerAction(reducedMotion: boolean) {
      if (reducedMotion) {
        if (eggsHaveAppeared) {
          resetEggs();
        } else {
          snapEggsSet();
        }
        return;
      }
      // Repeatable: clear any previous eggs and drop two fresh eggs!
      resetEggs();
      crackSequenceActive = true;
      crackSequenceTime = 0;
    },
    isActionComplete() {
      return eggsHaveAppeared && !crackSequenceActive;
    },
    isActionActive() {
      return crackSequenceActive;
    },
    resetAction() {
      resetEggs();
    },
    update(dt, elapsed, explode, hoveredLayerId, reducedMotion) {
      // 1. Advance egg-crack choreography
      if (crackSequenceActive) {
        crackSequenceTime += dt;
        let allDone = true;

        for (let i = 0; i < eggUnits.length; i++) {
          const u = eggUnits[i];
          const localT = crackSequenceTime - u.startDelay;
          if (localT < 0) {
            allDone = false;
            continue;
          }

          if (u.phase === 'idle') {
            u.phase = 'shell';
            u.timer = 0;
          }

          u.timer += dt;

          // Phase A: Eggshell swoops in and cracks cleanly apart (0 -> 0.52s)
          const shellDur = 0.52;
          // Phase B: Gravity fall from y = 1.48 down to y = 0.08 (g = 11.5 -> ~0.49s)
          const dropStartY = 1.46;
          const dropEndY = 0.06;
          const gravity = 12.2;
          const fallDur = Math.sqrt((2 * (dropStartY - dropEndY)) / gravity);

          if (localT < shellDur + 0.55) {
            u.shellGroup.visible = true;
            // Enter smoothly, crack open at t=0.22..0.52, then retract cleanly upward
            const enterT = smoothstep(0, 0.2, localT);
            const openT = smoothstep(0.22, 0.52, localT);
            const exitT = smoothstep(0.62, 1.05, localT);

            u.shellGroup.position.set(
              u.wellX,
              1.68 - enterT * 0.16 + exitT * 0.72,
              u.wellZ,
            );
            const sc = enterT * (1 - exitT);
            u.shellGroup.scale.setScalar(Math.max(0.001, sc));

            // Shell halves hinge apart cleanly
            u.shellLeft.position.set(-openT * 0.18, openT * 0.05, 0);
            u.shellLeft.rotation.z = openT * 0.78;
            u.shellRight.position.set(openT * 0.18, openT * 0.05, 0);
            u.shellRight.rotation.z = -openT * 0.78;
          } else {
            u.shellGroup.visible = false;
          }

          const fallStart = 0.34;
          const fallElapsed = localT - fallStart;
          if (fallElapsed >= 0 && fallElapsed < fallDur) {
            u.phase = 'falling';
            u.dropGroup.visible = true;
            const y = dropStartY - 0.5 * gravity * fallElapsed * fallElapsed;
            u.dropGroup.position.set(u.wellX, Math.max(dropEndY, y), u.wellZ);
            // Subtle gravity stretch as it accelerates
            const stretch = 1 + (fallElapsed / fallDur) * 0.38;
            u.dropWhite.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
            allDone = false;
          } else if (fallElapsed >= fallDur) {
            u.dropGroup.visible = false;
            eggsHaveAppeared = true;
            const sinceImpact = fallElapsed - fallDur;
            u.impactTime = sinceImpact;
            u.poachedGroup.visible = true;

            // Impact splash droplets hop outward with gravity
            const splashDur = 0.45;
            for (const sd of u.splashDrops) {
              if (sinceImpact < splashDur) {
                sd.mesh.visible = true;
                const st = sinceImpact;
                sd.mesh.position.set(
                  u.wellX + sd.vx * st,
                  0.06 + sd.vy * st - 0.5 * 5.2 * st * st,
                  u.wellZ + sd.vz * st,
                );
                const ssc = 1 - st / splashDur;
                sd.mesh.scale.setScalar(Math.max(0.01, ssc));
              } else {
                sd.mesh.visible = false;
              }
            }

            // Egg white spreads organically outward and cooks from translucent -> opaque creamy white
            const spreadT = smoothstep(0, 1.45, sinceImpact);
            const setT = smoothstep(0.15, 1.9, sinceImpact);
            const xzScale = 0.34 + 0.66 * (1 - Math.pow(1 - spreadT, 2.4));
            const yScale = 1.45 - 0.45 * spreadT;
            u.whiteMesh.scale.set(xzScale, yScale, xzScale);
            u.whiteMat.color.copy(colRawWhite).lerp(colSetWhite, setT);
            u.whiteMat.opacity = 0.44 + 0.52 * setT;

            // Yolk jiggles softly with damped harmonic oscillation on impact
            const jiggle = Math.exp(-sinceImpact * 5.2) * Math.sin(sinceImpact * 22);
            u.yolkMesh.scale.set(1 + jiggle * 0.16, 1 - jiggle * 0.22, 1 + jiggle * 0.16);
            u.yolkMesh.position.y = 0.105 + Math.abs(jiggle) * 0.025;

            if (sinceImpact < 2.0) {
              u.phase = 'settling';
              allDone = false;
            } else {
              u.phase = 'done';
              u.whiteMesh.scale.set(1, 1, 1);
              u.whiteMat.opacity = 0.96;
              u.yolkMesh.scale.set(1, 1, 1);
              u.yolkMesh.position.y = 0.105;
            }
          } else {
            allDone = false;
          }
        }

        if (allDone) {
          crackSequenceActive = false;
        }
      } else {
        // Keep advancing impactTime smoothly for fading ripple rings even after sequence settles
        for (const u of eggUnits) {
          if (u.impactTime >= 0 && u.impactTime < 6) {
            u.impactTime += dt;
          }
        }
      }

      // 2. Dynamic simmering sauce surface + concentric egg-drop impact ripples (zero allocations!)
      if (!reducedMotion) {
        const posAttr = sauceBed.geo.attributes.position as BufferAttribute;
        const { baseY, vertX, vertZ, topIndices } = sauceBed;
        for (let k = 0; k < topIndices.length; k++) {
          const i = topIndices[k];
          const x = vertX[i];
          const z = vertZ[i];
          // Slow organic simmering undulations
          let dy =
            Math.sin(x * 3.1 + elapsed * 2.2) *
            Math.cos(z * 2.9 - elapsed * 1.8) *
            0.008;

          // Expanding radial impact ripple rings from each cracked egg
          for (let e = 0; e < eggUnits.length; e++) {
            const u = eggUnits[e];
            if (u.impactTime >= 0 && u.impactTime < 2.4) {
              const dist = Math.hypot(x - u.wellX, z - u.wellZ);
              const waveFront = u.impactTime * 1.55;
              const env =
                Math.exp(-Math.pow((dist - waveFront) * 3.8, 2)) *
                Math.exp(-u.impactTime * 1.65);
              dy += Math.sin((dist - waveFront) * 18) * env * 0.048;
            }
          }
          posAttr.setY(i, baseY[i] + dy);
        }
        posAttr.needsUpdate = true;
      }

      // 3. Simmering bubbles swelling & popping across the sauce
      for (let i = 0; i < bubbleCount; i++) {
        const bs = bubbleSpecs[i];
        if (reducedMotion) {
          tmpScale.setScalar(0.001);
          tmpPos.set(bs.x, 0.11, bs.z);
        } else {
          const cycle = (bs.phase + elapsed * bs.speed) % 1;
          // Swell slowly (0..0.78), pop quickly (0.78..0.88), rest (0.88..1.0)
          let r = 0;
          if (cycle < 0.78) {
            r = smoothstep(0, 0.78, cycle);
          } else if (cycle < 0.88) {
            r = 1 - smoothstep(0.78, 0.88, cycle);
          }
          const sc = Math.max(0.001, r * bs.maxScale);
          tmpPos.set(bs.x, 0.1 + r * 0.014, bs.z);
          tmpScale.set(sc, sc * 0.65, sc);
        }
        tmpQuat.identity();
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        bubbles.setMatrixAt(i, tmpMat);
      }
      bubbles.instanceMatrix.needsUpdate = true;

      // 4. Position layers plated <-> exploded with subtle hover lift
      for (let i = 0; i < layers.length; i++) {
        const info = layers[i];
        const g = layerGroups.get(info.id);
        if (!g) continue;

        const isHovered = hoveredLayerId === info.id;
        const targetY = info.baseY + (info.explodeY - info.baseY) * explode;
        const hoverLift = isHovered ? (0.045 + explode * 0.04) : 0;
        const idleFloat =
          !reducedMotion && explode > 0.02
            ? Math.sin(elapsed * 1.45 + i * 0.9) * 0.015 * explode
            : 0;

        g.position.y = targetY + hoverLift + idleFloat;
        g.rotation.x = (info.explodeTiltX ?? 0) * explode;
        g.rotation.z = (info.explodeTiltZ ?? 0) * explode;
      }

      // 5. Gentle atmospheric steam rising from the hot cast-iron skillet
      const steamBaseY = 0.56 + explode * 1.65;
      steamGroup.position.y = steamBaseY;
      const steamStrength = reducedMotion ? 0 : 0.17 * (1 - explode * 0.5);
      for (let i = 0; i < steamSprites.length; i++) {
        const sp = steamSprites[i];
        if (steamStrength < 0.005) {
          sp.sprite.visible = false;
          continue;
        }
        sp.sprite.visible = true;
        const life = (sp.phase + elapsed * sp.speed) % 1;
        sp.sprite.position.set(
          sp.baseX + Math.sin(elapsed * 0.95 + i * 1.2) * 0.14 * life,
          life * 1.35,
          sp.baseZ + Math.cos(elapsed * 0.8 + i) * 0.1 * life,
        );
        const sc = 0.48 + life * 0.9;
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
