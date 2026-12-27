import {
  BufferGeometry,
  Float32BufferAttribute,
  SphereGeometry,
  LatheGeometry,
  Vector2,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
  CylinderGeometry,
  BoxGeometry,
} from 'three';
import { fbm, hash2, smoothstep } from './noise.js';

function finish(positions, uvs, indices) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function rotiGeometry(seed, radius = 1.12, thickness = 0.038, segs = 64) {
  const rings = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  function sample(rt, ang, top) {
    const wobble = 1 + (fbm(Math.cos(ang) * 1.8 + seed, Math.sin(ang) * 1.8, 4) - 0.5) * 0.14;
    const rad = radius * rt * wobble;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const n = fbm(x * 2.1 + seed, z * 2.1, 4);
    let y = top ? thickness + (n - 0.5) * 0.03 : 0.002;
    const curl = smoothstep(0.7, 1, rt);
    y += curl * (0.05 + hash2(seed + ang, 2.2) * 0.08) * (0.35 + 0.65 * Math.abs(Math.sin(ang * 2.4 + seed)));
    const blister = fbm(x * 5.1 + seed * 1.7, z * 5.1, 3);
    if (top && blister > 0.6 && rt < 0.92) y += (blister - 0.6) * 0.11;
    if (!top) y -= curl * 0.01;
    return [x, y, z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.2), 0.5 + p[2] / (radius * 2.2));
    }
  }
  const topCount = (rings + 1) * (segs + 1);
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, false);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.2), 0.5 + p[2] / (radius * 2.2));
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
      const a2 = a + topCount;
      const b2 = b + topCount;
      indices.push(a2, a2 + 1, b2, b2, a2 + 1, b2 + 1);
    }
  }
  for (let s = 0; s < segs; s++) {
    const a = rings * stride + s;
    const b = a + topCount;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  return finish(positions, uvs, indices);
}

export function sauceGeometry(seed, radius = 1.0, thickness = 0.12, segs = 56) {
  const rings = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  function sample(rt, ang, top) {
    const wobble = 1 + (fbm(Math.cos(ang) * 2.3 + seed, Math.sin(ang) * 2.3, 4) - 0.5) * 0.16;
    const rad = radius * Math.pow(rt, 0.92) * wobble;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const dome = Math.pow(1 - rt, 1.15) * thickness;
    const n = fbm(x * 2.8 + seed, z * 2.8, 4);
    const drip = rt > 0.82 ? (fbm(ang * 3, seed, 3) - 0.4) * 0.03 : 0;
    const y = top ? 0.012 + dome + (n - 0.42) * 0.02 + drip : 0.0;
    return [x, Math.max(0, y), z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.3), 0.5 + p[2] / (radius * 2.3));
    }
  }
  const topCount = (rings + 1) * (segs + 1);
  for (let s = 0; s <= segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const p = sample(1, ang, true);
    positions.push(p[0] * 0.98, 0.0, p[2] * 0.98);
    uvs.push(0.5 + p[0] / (radius * 2.3), 0.5 + p[2] / (radius * 2.3));
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const rimStart = topCount;
  for (let s = 0; s < segs; s++) {
    const a = rings * stride + s;
    indices.push(a, a + 1, rimStart + s, rimStart + s, a + 1, rimStart + s + 1);
  }
  return finish(positions, uvs, indices);
}

export function kidneyGeometry() {
  const geo = new SphereGeometry(1, 24, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x *= 1.35;
    y *= 0.62;
    z *= 0.82;
    const belly = Math.exp(-z * z * 3.2);
    const indent = Math.max(0, x + 0.12) * belly * 0.78;
    x -= indent;
    z += Math.sin(x * 0.9) * 0.08;
    if (x > 0.15) y *= 0.92;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function shredGeometry() {
  const geo = new BoxGeometry(1, 0.07, 0.2, 4, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setXYZ(i, x, y + Math.sin((x + 0.5) * Math.PI) * 0.08, z * (0.85 + hash2(x, z) * 0.3));
  }
  geo.computeVertexNormals();
  return geo;
}

export function crumbGeometry() {
  const geo = new SphereGeometry(1, 7, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.72 + hash2(x * 9, z * 7) * 0.55;
    pos.setXYZ(i, x * n * 1.15, y * n * 0.5, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

export function plateGeometry() {
  const pts = [
    new Vector2(0, 0.014),
    new Vector2(0.95, 0.014),
    new Vector2(1.2, 0.022),
    new Vector2(1.4, 0.058),
    new Vector2(1.5, 0.074),
    new Vector2(1.52, 0.052),
    new Vector2(1.44, 0.02),
    new Vector2(1.22, 0.0),
    new Vector2(0, 0.0),
  ];
  return new LatheGeometry(pts, 72);
}

export function skilletGeometry() {
  const pts = [
    new Vector2(0.0, 0.034),
    new Vector2(1.22, 0.034),
    new Vector2(1.38, 0.05),
    new Vector2(1.5, 0.18),
    new Vector2(1.56, 0.36),
    new Vector2(1.6, 0.42),
    new Vector2(1.66, 0.44),
    new Vector2(1.68, 0.4),
    new Vector2(1.62, 0.3),
    new Vector2(1.52, 0.12),
    new Vector2(1.36, 0.0),
    new Vector2(0.0, 0.0),
  ];
  return new LatheGeometry(pts, 80);
}

export function skilletHandleGeometry() {
  const curve = new CatmullRomCurve3([
    new Vector3(1.58, 0.36, 0),
    new Vector3(1.86, 0.4, 0),
    new Vector3(2.18, 0.42, 0.01),
    new Vector3(2.46, 0.38, 0),
    new Vector3(2.58, 0.34, 0),
  ]);
  return new TubeGeometry(curve, 22, 0.052, 10, false);
}

export function eggWhiteGeometry(seed, radius = 0.5) {
  const segs = 42;
  const rings = 10;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const lace = 1 + (fbm(Math.cos(ang) * 3.4 + seed, Math.sin(ang) * 3.4, 4) - 0.5) * 0.46;
      const rad = radius * rt * lace;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad * (0.9 + hash2(seed, 1.4) * 0.16);
      const dome = (1 - rt * rt) * 0.034;
      const y = 0.01 + dome + (fbm(x * 7, z * 7, 3) - 0.5) * 0.01;
      positions.push(x, y, z);
      uvs.push(0.5 + x, 0.5 + z);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return finish(positions, uvs, indices);
}

export function yolkGeometry() {
  const geo = new SphereGeometry(0.145, 28, 18);
  geo.scale(1.02, 0.78, 1);
  return geo;
}

export function shellHalfGeometry() {
  const geo = new SphereGeometry(0.13, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rim = y < -0.02 ? 1 + (hash2(x * 12, z * 12) - 0.5) * 0.18 : 1;
    pos.setXYZ(i, x * 0.9 * rim, y * 1.18, z * 0.9 * rim);
  }
  geo.computeVertexNormals();
  return geo;
}

export function cilantroGeometry() {
  const geo = new BufferGeometry();
  const positions = [
    0, 0, 0,
    0.05, 0.005, 0.018,
    0.022, 0.007, 0.078,
    -0.024, 0.006, 0.072,
    -0.052, 0.004, 0.016,
    0, 0.01, 0.034,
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
  const geo = new SphereGeometry(0.038, 8, 6);
  geo.scale(1.45, 0.16, 0.82);
  return geo;
}

export function chiliGeometry() {
  return new CylinderGeometry(0.01, 0.018, 0.12, 6);
}

export function onionGeometry() {
  const geo = new SphereGeometry(0.045, 8, 6);
  geo.scale(1.35, 0.32, 0.72);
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
  geo.scale(1, 0.26, 1);
  return geo;
}
