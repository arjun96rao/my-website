import {
  BufferGeometry,
  Float32BufferAttribute,
  SphereGeometry,
  LatheGeometry,
  Vector2,
  CylinderGeometry,
  Shape,
  ExtrudeGeometry,
} from 'three';
import { hash2, smoothstep, clamp, fbm } from './noise.js';

function clamp01(v) {
  return clamp(v, 0, 1);
}

function averageCoincidentNormals(geo, eps = 1e-5) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  if (!pos || !nrm) return;
  const buckets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) / eps)},${Math.round(pos.getY(i) / eps)},${Math.round(pos.getZ(i) / eps)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }
  for (const ids of buckets.values()) {
    if (ids.length < 2) continue;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let k = 0; k < ids.length; k++) {
      nx += nrm.getX(ids[k]);
      ny += nrm.getY(ids[k]);
      nz += nrm.getZ(ids[k]);
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (let k = 0; k < ids.length; k++) nrm.setXYZ(ids[k], nx, ny, nz);
  }
}

function finish(positions, uvs, indices) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  averageCoincidentNormals(geo);
  return geo;
}

function rotiWobble(ang, seed) {
  return (
    1 +
    0.072 * Math.sin(ang * 2 + seed * 0.7) +
    0.048 * Math.sin(ang * 3.4 + seed * 1.3) +
    0.032 * Math.sin(ang * 5.6 + seed * 0.4) +
    0.02 * Math.sin(ang * 8.2 - seed)
  );
}

export function rotiBlisters(seed, radius) {
  const blisters = [];
  for (let i = 0; i < 72; i++) {
    const a = hash2(seed + i, 2.4) * Math.PI * 2;
    const r = 0.05 + hash2(seed + i, 6.1) * 0.86;
    const size = hash2(seed + i, 9.2);
    const mixed = size < 0.32 ? size * 0.5 : size;
    blisters.push({
      x: Math.cos(a) * r * radius,
      z: Math.sin(a) * r * radius,
      rad: (0.018 + mixed * 0.07) * radius,
      h: 0.02 + mixed * 0.028,
      char: hash2(seed + i, 1.7),
    });
  }
  return blisters;
}

export function rotiGeometry(seed, radius = 1.18, thickness = 0.0042, segs = 96) {
  const rings = 36;
  const positions = [];
  const uvs = [];
  const indices = [];
  const blisters = rotiBlisters(seed, radius);

  function sample(rt, ang, top) {
    const rad = radius * rt * rotiWobble(ang, seed) * (rt > 0.92 ? 1 + 0.018 * Math.sin(ang * 7.3 + seed) : 1);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const sag = (1 - rt * rt) * 0.004;
    const curl = smoothstep(0.74, 1, rt);
    const curlAmt = curl * (0.028 + 0.018 * Math.sin(ang * 2.6 + seed) + 0.012 * Math.sin(ang * 5.1 - seed));
    let y = top ? thickness - sag + curlAmt : 0.0008 - sag * 0.25 + curlAmt * 0.28;
    if (top) {
      let bump = 0;
      for (let i = 0; i < blisters.length; i++) {
        const dx = x - blisters[i].x;
        const dz = z - blisters[i].z;
        const d = Math.hypot(dx, dz) / blisters[i].rad;
        if (d < 1) bump = Math.max(bump, Math.pow(1 - d * d, 1.55) * blisters[i].h);
      }
      y += bump;
      y += 0.003 * Math.sin(x * 6.2 + seed) * Math.cos(z * 5.4 - seed);
      y += (fbm(x * 9.4 + seed, z * 9.4 - seed, 2) - 0.5) * 0.003;
      y += (hash2(x * 28 + seed, z * 28) - 0.5) * 0.0014;
    }
    return [x, y, z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.2), 0.5 + p[2] / (radius * 2.2));
    }
  }
  const topCount = (rings + 1) * segs;
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, false);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.2), 0.5 + p[2] / (radius * 2.2));
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * segs + s;
      const b = a + segs;
      const n = (s + 1) % segs;
      const a1 = r * segs + n;
      const b1 = b - s + n;
      indices.push(a, a1, b, b, a1, b1);
      const a2 = a + topCount;
      const b2 = b + topCount;
      const a12 = a1 + topCount;
      const b12 = b1 + topCount;
      indices.push(a2, b2, a12, b2, b12, a12);
    }
  }

  const rimStart = positions.length / 3;
  for (let s = 0; s < segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const top = sample(1, ang, true);
    const bot = sample(1, ang, false);
    positions.push(top[0], top[1], top[2], bot[0], bot[1], bot[2]);
    uvs.push(0.5 + top[0] / (radius * 2.2), 0.5 + top[2] / (radius * 2.2));
    uvs.push(0.5 + bot[0] / (radius * 2.2), 0.5 + bot[2] / (radius * 2.2));
  }
  for (let s = 0; s < segs; s++) {
    const a = rimStart + s * 2;
    const n = rimStart + ((s + 1) % segs) * 2;
    indices.push(a, a + 1, n, n, a + 1, n + 1);
  }
  return finish(positions, uvs, indices);
}

function sauceLobe(ang, seed) {
  return (
    1 +
    0.062 * Math.sin(ang * 2.4 + seed) +
    0.038 * Math.sin(ang * 3.7 + seed * 1.6) +
    0.024 * Math.cos(ang * 5.4 - seed * 0.4) +
    0.016 * Math.sin(ang * 8.1 + seed)
  );
}

function dripMask(ang, seed) {
  let m = 0;
  for (let i = 0; i < 5; i++) {
    const center = hash2(seed + i, 3.3) * Math.PI * 2;
    let d = Math.abs(ang - center);
    d = Math.min(d, Math.PI * 2 - d);
    const w = 0.22 + hash2(seed + i, 7.1) * 0.12;
    if (d < w) m = Math.max(m, Math.pow(1 - d / w, 1.35));
  }
  return m;
}

export function sauceGeometry(seed, radius = 1.22, thickness = 0.009, segs = 96) {
  const rings = 22;
  const cols = segs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  function sample(rt, ang, top) {
    const lobe = sauceLobe(ang, seed);
    const drip = dripMask(ang, seed);
    const edge = smoothstep(0.7, 1, rt);
    const rad = radius * Math.pow(rt, 0.98) * lobe * (1 + drip * 0.09 * edge);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const dome = Math.pow(1 - rt * rt, 0.88) * thickness * 0.82;
    const lump =
      0.0024 * Math.sin(ang * 5 + seed) * Math.cos(rt * 8 + seed) +
      0.0014 * Math.sin(ang * 9 - rt * 6);
    const lipRound = edge * edge * (0.003 + drip * 0.006);
    const hang = drip * Math.pow(smoothstep(0.52, 1, rt), 1.05) * 0.058;
    const y = top ? 0.0018 + dome + lump - lipRound - hang : 0.0006;
    return [x, Math.max(top ? -0.018 : 0.0006, y), z];
  }

  function topUv(p) {
    return [clamp(0.5 + p[0] / (radius * 2.7), 0.02, 0.98), clamp(0.5 + p[2] / (radius * 2.7), 0.02, 0.98)];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      const uv = topUv(p);
      uvs.push(uv[0], uv[1]);
    }
  }
  const topCount = (rings + 1) * cols;
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, false);
      positions.push(p[0] * 0.992, p[1], p[2] * 0.992);
      const uv = topUv(p);
      uvs.push(uv[0], uv[1]);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + cols;
      const a1 = a + 1;
      const b1 = b + 1;
      indices.push(a, a1, b, b, a1, b1);
      const a2 = a + topCount;
      const b2 = b + topCount;
      const a12 = a1 + topCount;
      const b12 = b1 + topCount;
      indices.push(a2, b2, a12, b2, b12, a12);
    }
  }

  const rimStart = positions.length / 3;
  for (let s = 0; s <= segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const top = sample(1, ang, true);
    const bot = sample(1, ang, false);
    const midR = 1.018;
    const lipY = (top[1] + bot[1]) * 0.5 - 0.0016;
    positions.push(top[0], top[1], top[2]);
    positions.push(top[0] * midR, lipY, top[2] * midR);
    positions.push(bot[0] * 0.996, bot[1], bot[2] * 0.996);
    const u = s / segs;
    uvs.push(u, 0.92, u, 0.5, u, 0.08);
  }
  for (let s = 0; s < segs; s++) {
    const a = rimStart + s * 3;
    const n = a + 3;
    indices.push(a, a + 1, n, n, a + 1, n + 1);
    indices.push(a + 1, a + 2, n + 1, n + 1, a + 2, n + 2);
  }
  const geo = finish(positions, uvs, indices);
  const nrm = geo.attributes.normal;
  const pos = geo.attributes.position;
  for (let i = 0; i < topCount; i++) {
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    nrm.setXYZ(i, nx * 0.18, Math.max(0.72, ny), nz * 0.18);
    const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) || 1;
    nrm.setXYZ(i, nrm.getX(i) / len, nrm.getY(i) / len, nrm.getZ(i) / len);
  }
  for (let s = 0; s <= segs; s++) {
    const i0 = s;
    const i1 = rings * cols + s;
    const ib = topCount + rings * cols + s;
    const n0 = [nrm.getX(i0), nrm.getY(i0), nrm.getZ(i0)];
    nrm.setXYZ(i1, n0[0], n0[1], n0[2]);
    const rim = rimStart + s * 3;
    nrm.setXYZ(rim, n0[0], n0[1], n0[2]);
    const ox = pos.getX(rim + 1);
    const oz = pos.getZ(rim + 1);
    const olen = Math.hypot(ox, oz) || 1;
    nrm.setXYZ(rim + 1, ox / olen, 0.12, oz / olen);
    nrm.setXYZ(rim + 2, ox / olen, -0.08, oz / olen);
    nrm.setXYZ(ib, ox / olen, -0.55, oz / olen);
  }
  nrm.needsUpdate = true;
  return geo;
}

export function skilletSauceGeometry(seed, radius = 1.586, segs = 96) {
  const rings = 22;
  const positions = [];
  const uvs = [];
  const indices = [];
  const level = 0.428;
  const wallR = skilletInnerRadius(level) - 0.018;
  const fitR = Math.min(radius, wallR);

  function sample(rt, ang) {
    const inner = fitR * (0.9994 + 0.0004 * Math.sin(ang * 3 + seed));
    const rad = inner * rt;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const chunks =
      0.006 * Math.sin(ang * 6 + seed) * Math.cos(rt * 10 + seed * 0.4) +
      0.0035 * Math.sin(ang * 11 - rt * 7);
    const wall = smoothstep(0.96, 1, rt);
    const y = level + chunks * (1 - wall) * 0.55;
    return [x, y, z];
  }

  const center = sample(0, 0);
  positions.push(0, center[1], 0);
  uvs.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.12), 0.5 + p[2] / (radius * 2.12));
    }
  }
  for (let s = 0; s < segs; s++) {
    const a = 1 + s;
    const n = 1 + ((s + 1) % segs);
    indices.push(0, n, a);
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = 1 + r * segs + s;
      const b = 1 + (r + 1) * segs + s;
      const n = (s + 1) % segs;
      const a1 = 1 + r * segs + n;
      const b1 = 1 + (r + 1) * segs + n;
      indices.push(a, a1, b, b, a1, b1);
    }
  }
  const rimStart = positions.length / 3;
  const topRim = 1 + (rings - 1) * segs;
  for (let s = 0; s < segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const p = sample(1, ang);
    const skirtY = p[1] - 0.01;
    const skirtR = Math.min(Math.hypot(p[0], p[2]) * 0.992, skilletInnerRadius(skirtY) - 0.02);
    const scale = skirtR / Math.max(1e-5, Math.hypot(p[0], p[2]));
    positions.push(p[0], p[1], p[2], p[0] * scale, skirtY, p[2] * scale);
    uvs.push(0.5 + p[0] / (radius * 2.12), 0.5 + p[2] / (radius * 2.12));
    uvs.push(0.5 + p[0] / (radius * 2.12), 0.5 + p[2] / (radius * 2.12));
  }
  for (let s = 0; s < segs; s++) {
    const a = rimStart + s * 2;
    const n = rimStart + ((s + 1) % segs) * 2;
    indices.push(a, a + 1, n, n, a + 1, n + 1);
    indices.push(topRim + s, a, topRim + ((s + 1) % segs), topRim + ((s + 1) % segs), a, n);
  }
  const geo = finish(positions, uvs, indices);
  const nrm = geo.attributes.normal;
  for (let i = 0; i < 1 + rings * segs; i++) {
    nrm.setXYZ(i, 0, 1, 0);
  }
  nrm.needsUpdate = true;
  return geo;
}

export function skilletInnerRadius(y) {
  if (y <= 0.028) return 1.28;
  if (y <= 0.036) return lerp(1.28, 1.42, (y - 0.028) / 0.008);
  if (y <= 0.1) return lerp(1.42, 1.438, (y - 0.036) / 0.064);
  if (y <= 0.22) return lerp(1.438, 1.458, (y - 0.1) / 0.12);
  if (y <= 0.305) return lerp(1.458, 1.472, (y - 0.22) / 0.085);
  if (y <= 0.36) return lerp(1.472, 1.498, (y - 0.305) / 0.055);
  if (y <= 0.4) return lerp(1.498, 1.532, (y - 0.36) / 0.04);
  if (y <= 0.43) return lerp(1.532, 1.575, (y - 0.4) / 0.03);
  return 1.575;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function kidneyGeometry() {
  const geo = new SphereGeometry(1, 20, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x *= 1.06;
    y *= 0.92;
    z *= 0.9;
    const t = clamp((x + 1.06) / 2.12, 0, 1);
    const bend = Math.sin(t * Math.PI);
    z -= bend * 0.22;
    const along = Math.exp(-x * x * 1.15);
    const inner = Math.max(0, 0.28 - z);
    const hilum = inner * along;
    z += hilum * 0.46;
    y *= 1 - hilum * 0.28;
    const plump = 1 + 0.12 * Math.sin(t * Math.PI);
    pos.setXYZ(i, x * plump, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function shredGeometry() {
  const segs = 6;
  const positions = [];
  const uvs = [];
  const indices = [];
  const halfW = 0.016;
  const halfT = 0.0024;
  const length = 0.07;

  function point(u, side, top) {
    const x = (u - 0.5) * length;
    const taper = 0.72 + 0.28 * Math.sin(u * Math.PI);
    const curl = Math.sin(u * Math.PI) * 0.005;
    const y = halfT * top + curl;
    const z = halfW * side * taper;
    return [x, y, z];
  }

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const corners = [point(u, -1, 1), point(u, 1, 1), point(u, 1, -1), point(u, -1, -1)];
    for (let c = 0; c < 4; c++) {
      positions.push(corners[c][0], corners[c][1], corners[c][2]);
      uvs.push(u, c / 3);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = a + 4;
    for (let c = 0; c < 4; c++) {
      const n = (c + 1) % 4;
      indices.push(a + c, b + c, a + n, a + n, b + c, b + n);
    }
  }
  return finish(positions, uvs, indices);
}

export function crumbGeometry() {
  const geo = new SphereGeometry(1, 6, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.74 + hash2(x * 9, z * 7) * 0.4;
    pos.setXYZ(i, x * n * 1.18, y * n * 0.38, z * n * 1.05);
  }
  geo.computeVertexNormals();
  return geo;
}

export function paneerCubeGeometry() {
  const geo = new SphereGeometry(1, 8, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x = Math.sign(x) * Math.pow(Math.abs(x), 0.42);
    y = Math.sign(y) * Math.pow(Math.abs(y), 0.42);
    z = Math.sign(z) * Math.pow(Math.abs(z), 0.42);
    pos.setXYZ(i, x * 1.02, y * 0.78, z * 0.96);
  }
  geo.computeVertexNormals();
  return geo;
}

export function plateGeometry() {
  const pts = [
    new Vector2(0, 0.01),
    new Vector2(1.02, 0.01),
    new Vector2(1.26, 0.018),
    new Vector2(1.44, 0.046),
    new Vector2(1.54, 0.06),
    new Vector2(1.56, 0.042),
    new Vector2(1.48, 0.016),
    new Vector2(1.26, 0.0),
    new Vector2(0, 0.0),
  ];
  return new LatheGeometry(pts, 72);
}

export function skilletGeometry() {
  const pts = [
    new Vector2(0.0, 0.028),
    new Vector2(1.28, 0.028),
    new Vector2(1.42, 0.036),
    new Vector2(1.438, 0.1),
    new Vector2(1.458, 0.22),
    new Vector2(1.472, 0.305),
    new Vector2(1.498, 0.36),
    new Vector2(1.532, 0.4),
    new Vector2(1.575, 0.43),
    new Vector2(1.655, 0.434),
    new Vector2(1.712, 0.392),
    new Vector2(1.668, 0.24),
    new Vector2(1.59, 0.1),
    new Vector2(1.51, 0.0),
    new Vector2(0.0, 0.0),
  ];
  return new LatheGeometry(pts, 80);
}

export function skilletHandleGeometry() {
  const shape = new Shape();
  shape.moveTo(0, -0.068);
  shape.lineTo(0.64, -0.058);
  shape.quadraticCurveTo(0.8, -0.046, 0.82, 0);
  shape.quadraticCurveTo(0.8, 0.046, 0.64, 0.058);
  shape.lineTo(0, 0.068);
  shape.quadraticCurveTo(-0.04, 0, 0, -0.068);
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
    steps: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(1.54, 0.368, 0.016);
  return geo;
}

export function eggWhiteGeometry(seed, radius = 0.46) {
  const segs = 72;
  const rings = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  function outline(ang) {
    return (
      1 +
      0.16 * Math.sin(ang * 2 + seed) +
      0.1 * Math.sin(ang * 3.4 + seed * 1.1) +
      0.07 * Math.cos(ang * 5.2 - seed) +
      0.045 * Math.sin(ang * 8.1 + seed * 0.5)
    );
  }

  function sample(rt, ang) {
    const lace =
      outline(ang) +
      0.12 * Math.sin(ang * 6.8 + seed * 1.6) * Math.pow(rt, 1.25) +
      0.07 * Math.cos(ang * 10.4 - seed) * Math.pow(rt, 1.7) +
      0.04 * Math.sin(ang * 13.2 + seed) * Math.pow(rt, 2.1);
    const rad = radius * Math.pow(rt, 0.88) * lace;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad * (0.9 + 0.06 * Math.sin(seed * 0.7));
    const well = Math.exp(-rt * rt * 5.4) * 0.036;
    const dome = Math.pow(Math.max(0, 1 - rt * rt), 0.58) * 0.118;
    const thin = smoothstep(0.28, 1, rt);
    const y = 0.022 + dome * (1 - thin * 0.94) - well;
    return [x, Math.max(0.003, y), z];
  }

  function bottom(rt, ang) {
    const p = sample(rt, ang);
    const edge = smoothstep(0.72, 1, rt);
    const thick = (0.022 + (1 - smoothstep(0.34, 1, rt)) * 0.05) * (1 - edge);
    return [p[0], p[1] - thick, p[2]];
  }

  const top0 = sample(0, 0);
  positions.push(top0[0], top0[1], top0[2]);
  uvs.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.3), 0.5 + p[2] / (radius * 2.3));
    }
  }
  const topCount = 1 + rings * segs;
  const bot0 = bottom(0, 0);
  positions.push(bot0[0], bot0[1], bot0[2]);
  uvs.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = bottom(rt, ang);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.3), 0.5 + p[2] / (radius * 2.3));
    }
  }
  for (let s = 0; s < segs; s++) {
    const n = (s + 1) % segs;
    indices.push(0, 1 + s, 1 + n);
    indices.push(topCount, topCount + 1 + n, topCount + 1 + s);
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = 1 + r * segs + s;
      const b = 1 + (r + 1) * segs + s;
      const n = (s + 1) % segs;
      const a1 = 1 + r * segs + n;
      const b1 = 1 + (r + 1) * segs + n;
      indices.push(a, a1, b, b, a1, b1);
      indices.push(topCount + a, topCount + b, topCount + a1, topCount + a1, topCount + b, topCount + b1);
    }
  }
  const geo = finish(positions, uvs, indices);
  const nrm = geo.attributes.normal;
  for (let i = 0; i < topCount; i++) {
    nrm.setXYZ(i, nrm.getX(i) * 0.22, Math.max(0.78, nrm.getY(i)), nrm.getZ(i) * 0.22);
    const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) || 1;
    nrm.setXYZ(i, nrm.getX(i) / len, nrm.getY(i) / len, nrm.getZ(i) / len);
  }
  nrm.needsUpdate = true;
  return geo;
}

export function yolkGeometry() {
  const geo = new SphereGeometry(0.168, 28, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x *= 1.52;
    z *= 1.46;
    y = y < 0 ? y * 0.08 : y * 0.52;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function eggBlobGeometry() {
  const geo = new SphereGeometry(0.086, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = clamp01((y + 0.072) / 0.144);
    const pinch = 0.58 + 0.42 * Math.pow(1 - t, 0.55);
    x *= pinch * 1.15;
    z *= pinch * 1.08;
    y = y * 2.15 - 0.01;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function eggWholeGeometry() {
  const geo = new SphereGeometry(0.168, 28, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + 0.168) / 0.336;
    const taper = 1 - 0.28 * (t * 2 - 1);
    x *= taper;
    z *= taper;
    y *= 1.92;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function crackJag(ang, seed) {
  return (
    0.034 * Math.sin(ang * 5 + seed) +
    0.022 * Math.sin(ang * 9 - seed * 1.4) +
    0.016 * Math.cos(ang * 14 + seed) +
    0.01 * Math.sin(ang * 21 - seed)
  );
}

function eggRadiusAt(t) {
  const y = t * 2 - 1;
  return Math.sqrt(Math.max(0, 1 - y * y)) * (1 - 0.28 * y);
}

export function shellHalfGeometry(top = 1, seed = 1) {
  const segs = 40;
  const rings = 16;
  const positions = [];
  const uvs = [];
  const indices = [];
  const t0 = top > 0 ? 0.5 : 0.0;
  const t1 = top > 0 ? 1.0 : 0.5;
  const rad = 0.168;
  const height = 0.34;

  function point(rt, ang, inset) {
    const t = t0 + (t1 - t0) * rt;
    const jag = (top > 0 ? rt < 0.42 : rt > 0.58) ? crackJag(ang, seed + (top > 0 ? 0.4 : 1.1)) * 2.15 : 0;
    const cut = top > 0 ? rt < 0.28 : rt > 0.72;
    const y = (t - 0.5) * height + (cut ? jag * (top > 0 ? -1 : 1) : 0);
    const r = eggRadiusAt(t) * rad * (inset ? 0.88 : 1);
    return [Math.cos(ang) * r, y, Math.sin(ang) * r];
  }

  for (let inner = 0; inner < 2; inner++) {
    for (let r = 0; r <= rings; r++) {
      const rt = r / rings;
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const p = point(rt, ang, inner === 1);
        positions.push(p[0], p[1], p[2]);
        uvs.push(s / segs, rt);
      }
    }
  }

  const stride = (rings + 1) * segs;
  for (let inner = 0; inner < 2; inner++) {
    const base = inner * stride;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = base + r * segs + s;
        const b = a + segs;
        const n = (s + 1) % segs;
        const a1 = base + r * segs + n;
        const b1 = b - s + n;
        if (inner === 0) indices.push(a, a1, b, b, a1, b1);
        else indices.push(a, b, a1, b, b1, a1);
      }
    }
  }

  const cutRing = top > 0 ? 0 : rings;
  const outerCut = cutRing * segs;
  const innerCut = stride + cutRing * segs;
  for (let s = 0; s < segs; s++) {
    const n = (s + 1) % segs;
    indices.push(outerCut + s, innerCut + s, outerCut + n, outerCut + n, innerCut + s, innerCut + n);
  }
  return finish(positions, uvs, indices);
}

export function cilantroGeometry() {
  const geo = new BufferGeometry();
  const positions = [
    0, 0, 0,
    0.07, 0.006, 0.024,
    0.03, 0.01, 0.11,
    -0.034, 0.008, 0.1,
    -0.072, 0.005, 0.022,
    0, 0.012, 0.046,
  ];
  const uvs = [0.5, 0, 1, 0.3, 0.7, 1, 0.3, 1, 0, 0.3, 0.5, 0.45];
  const indices = [0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 0, 5];
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function petalGeometry() {
  const geo = new SphereGeometry(0.05, 8, 6);
  geo.scale(1.5, 0.14, 0.86);
  return geo;
}

export function chiliGeometry() {
  return new CylinderGeometry(0.009, 0.016, 0.11, 6);
}

export function onionDiceGeometry() {
  const geo = new SphereGeometry(1, 6, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x = Math.sign(x) * Math.pow(Math.abs(x), 0.55);
    y = Math.sign(y) * Math.pow(Math.abs(y), 0.7);
    z = Math.sign(z) * Math.pow(Math.abs(z), 0.55);
    pos.setXYZ(i, x * 1.05, y * 0.62, z * 0.96);
  }
  geo.computeVertexNormals();
  return geo;
}

export function paneerMeltGeometry(seed, radius = 1.04, segs = 72) {
  const rings = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  function sample(rt, ang) {
    const wobble =
      1 +
      0.04 * Math.sin(ang * 3.1 + seed) +
      0.028 * Math.sin(ang * 5.4 - seed * 0.7) +
      0.018 * Math.cos(ang * 8.2 + seed);
    const rad = radius * Math.pow(rt, 0.96) * wobble;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const y = 0.01 + (1 - rt * rt) * 0.006 + 0.002 * Math.sin(ang * 6 + seed);
    return [x, y, z];
  }

  positions.push(0, 0.016, 0);
  uvs.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.2), 0.5 + p[2] / (radius * 2.2));
    }
  }
  for (let s = 0; s < segs; s++) {
    indices.push(0, 1 + ((s + 1) % segs), 1 + s);
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = 1 + r * segs + s;
      const b = 1 + (r + 1) * segs + s;
      const n = (s + 1) % segs;
      indices.push(a, 1 + r * segs + n, b, b, 1 + r * segs + n, 1 + (r + 1) * segs + n);
    }
  }
  return finish(positions, uvs, indices);
}

export function tomatoChunkGeometry() {
  const geo = new SphereGeometry(0.09, 8, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.7 + hash2(x * 8, z * 6) * 0.5;
    pos.setXYZ(i, x * n * 1.22, y * n * 0.58, z * n * 1.12);
  }
  geo.computeVertexNormals();
  return geo;
}

export function bubbleGeometry() {
  return new SphereGeometry(1, 8, 6);
}

export function rippleGeometry() {
  const geo = new BufferGeometry();
  const positions = [];
  const indices = [];
  const segs = 36;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9);
    positions.push(Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function oilDropGeometry() {
  const geo = new SphereGeometry(1, 8, 6);
  geo.scale(1, 0.22, 1);
  return geo;
}

export function splashGeometry() {
  const geo = new SphereGeometry(1, 6, 4);
  geo.scale(1, 0.45, 1);
  return geo;
}
