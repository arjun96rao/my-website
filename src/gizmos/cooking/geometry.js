import {
  BufferGeometry,
  Float32BufferAttribute,
  SphereGeometry,
  LatheGeometry,
  Vector2,
  CylinderGeometry,
  PlaneGeometry,
  Shape,
  ExtrudeGeometry,
} from 'three';
import { hash2, smoothstep } from './noise.js';

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function finish(positions, uvs, indices, colors) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function rotiWobble(ang, seed) {
  return (
    1 +
    0.048 * Math.sin(ang * 2 + seed * 0.7) +
    0.028 * Math.sin(ang * 3.1 + seed * 1.3) +
    0.014 * Math.sin(ang * 5.0 + seed * 0.4)
  );
}

export function rotiGeometry(seed, radius = 1.2, thickness = 0.022, segs = 128) {
  const rings = 24;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const blisters = [];
  const chars = [];
  for (let i = 0; i < 17; i++) {
    const a = hash2(seed + i, 4.8) * Math.PI * 2;
    const r = 0.12 + hash2(seed + i, 8.2) * 0.68;
    chars.push({
      x: Math.cos(a) * r * radius,
      z: Math.sin(a) * r * radius,
      rad: 0.1 + hash2(seed + i, 1.6) * 0.08,
    });
  }
  for (let i = 0; i < 22; i++) {
    const a = hash2(seed + i, 2.4) * Math.PI * 2;
    const r = 0.1 + hash2(seed + i, 6.1) * 0.74;
    blisters.push({
      x: Math.cos(a) * r * radius,
      z: Math.sin(a) * r * radius,
      rad: 0.055 + hash2(seed + i, 9.2) * 0.07,
      h: 0.012 + hash2(seed + i, 3.3) * 0.014,
    });
  }

  function sample(rt, ang, top) {
    const rad = radius * rt * rotiWobble(ang, seed);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const sag = (1 - rt * rt) * 0.016;
    const curl = smoothstep(0.68, 1, rt);
    const curlAmt = curl * (0.022 + 0.012 * Math.sin(ang * 2.2 + seed));
    let y = top ? thickness - sag + curlAmt : 0.001 - sag * 0.35 + curlAmt * 0.35;
    if (top) {
      for (let i = 0; i < blisters.length; i++) {
        const dx = x - blisters[i].x;
        const dz = z - blisters[i].z;
        const d = Math.hypot(dx, dz) / blisters[i].rad;
        if (d < 1) y += (1 - d * d) * blisters[i].h;
      }
    }
    return [x, y, z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.15), 0.5 + p[2] / (radius * 2.15));
      let cr = 1;
      let cg = 1;
      let cb = 1;
      for (let i = 0; i < chars.length; i++) {
        const d = Math.hypot(p[0] - chars[i].x, p[2] - chars[i].z) / chars[i].rad;
        if (d < 1.45) {
          const k = Math.max(0, 1 - d / 1.45);
          const t = k * k;
          cr = cr * (1 - t * 0.82) + 0.28 * t;
          cg = cg * (1 - t * 0.82) + 0.16 * t;
          cb = cb * (1 - t * 0.82) + 0.08 * t;
        }
      }
      colors.push(srgbToLinear(cr), srgbToLinear(cg), srgbToLinear(cb));
    }
  }
  const topCount = (rings + 1) * (segs + 1);
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, false);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.15), 0.5 + p[2] / (radius * 2.15));
      colors.push(srgbToLinear(0.92), srgbToLinear(0.88), srgbToLinear(0.82));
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
  return finish(positions, uvs, indices, colors);
}

function sauceLobe(ang, seed) {
  return (
    1 +
    0.092 * Math.sin(ang * 3 + seed) +
    0.054 * Math.sin(ang * 5.2 + seed * 1.7) +
    0.034 * Math.cos(ang * 2.0 + seed * 0.5) +
    0.018 * Math.sin(ang * 7.4 - seed)
  );
}

export function sauceGeometry(seed, radius = 1.22, thickness = 0.12, segs = 112) {
  const rings = 24;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  function swirl(x, z) {
    const ang = Math.atan2(z, x);
    const rad = Math.hypot(x, z);
    return (
      0.5 +
      0.38 * Math.sin(ang * 3.0 + rad * 7.4 + seed) * Math.cos(ang * 1.6 - rad * 4.2) +
      0.18 * Math.sin(x * 4.8 + z * 3.6 + seed)
    );
  }

  function sample(rt, ang, top) {
    const rad = radius * Math.pow(rt, 0.9) * sauceLobe(ang, seed);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const dome = Math.pow(1 - rt * rt, 0.72) * thickness;
    const lump =
      0.018 * Math.sin(ang * 6 + seed) * Math.cos(rt * 9 + seed) +
      0.012 * Math.sin(ang * 11 - rt * 7);
    const ripple =
      0.014 * Math.sin(x * 6.4 + seed) * Math.cos(z * 5.8 - seed) +
      0.008 * Math.sin((x + z) * 9.4) +
      lump;
    const rimDrop = rt > 0.78 ? (rt - 0.78) * 0.16 : 0;
    const y = top ? 0.014 + dome + ripple - rimDrop : 0.0;
    return [x, Math.max(0, y), z];
  }

  function pushColor(x, z, top) {
    const s = swirl(x, z);
    const cream = Math.min(1, Math.max(0, s - 0.28) * 2.4);
    const r = 0.808 * (1 - cream) + 0.945 * cream;
    const g = 0.408 * (1 - cream) + 0.72 * cream;
    const b = 0.172 * (1 - cream) + 0.46 * cream;
    const shade = top ? 1 : 0.82;
    colors.push(srgbToLinear(r * shade), srgbToLinear(g * shade), srgbToLinear(b * shade));
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.25), 0.5 + p[2] / (radius * 2.25));
      pushColor(p[0], p[2], true);
    }
  }
  const topCount = (rings + 1) * (segs + 1);
  for (let s = 0; s <= segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    const p = sample(1, ang, true);
    positions.push(p[0] * 0.985, 0.0, p[2] * 0.985);
    uvs.push(0.5 + p[0] / (radius * 2.25), 0.5 + p[2] / (radius * 2.25));
    pushColor(p[0], p[2], false);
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
  return finish(positions, uvs, indices, colors);
}

export function skilletSauceGeometry(seed, radius = 1.53, segs = 112) {
  const rings = 26;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  function sample(rt, ang) {
    const rad = radius * rt * (0.992 + 0.008 * Math.sin(ang * 4 + seed));
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const chunks =
      0.02 * Math.sin(ang * 7 + seed) * Math.cos(rt * 11 + seed * 0.4) +
      0.014 * Math.sin(ang * 13 - rt * 8) +
      0.01 * Math.cos(ang * 5 + rt * 16);
    const wallClimb = smoothstep(0.78, 1, rt) * 0.07;
    const y = 0.055 + (1 - rt * rt) * 0.028 + chunks + wallClimb;
    return [x, y, z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0] / (radius * 2.08), 0.5 + p[2] / (radius * 2.08));
      const oil = 0.5 + 0.5 * Math.sin(ang * 9 + rt * 14);
      colors.push(0.92 + oil * 0.08, 0.78 + oil * 0.08, 0.7 + oil * 0.06);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return finish(positions, uvs, indices, colors);
}

export function kidneyGeometry() {
  const geo = new SphereGeometry(1, 22, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    x *= 1.72;
    y *= 0.62;
    z *= 0.88;
    const along = Math.exp(-x * x * 0.42);
    const hilum = Math.max(0, -z) * along;
    z += hilum * 0.95;
    y *= 1 - hilum * 0.28;
    if (Math.abs(x) > 1.2) {
      const t = (Math.abs(x) - 1.2) / 0.52;
      y *= 1 - t * 0.16;
      z *= 1 - t * 0.1;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function shredGeometry() {
  const segs = 12;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const halfW = 0.0135;
  const halfT = 0.0034;

  function point(u, side, top) {
    const x = u - 0.5;
    const curl =
      Math.sin(u * Math.PI * 1.25) * 0.16 +
      Math.sin(u * Math.PI * 2.4 + 0.4) * 0.05;
    const twist = (u - 0.5) * 1.35;
    const lift = Math.sin(u * Math.PI) * 0.045;
    const y = Math.sin(twist) * halfW * side + Math.cos(twist) * halfT * top + lift;
    const z = Math.cos(twist) * halfW * side - Math.sin(twist) * halfT * top + curl;
    return [x, y, z];
  }

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const tip = Math.abs(u - 0.5) * 2;
    const shade = 1 - tip * 0.04;
    const corners = [
      point(u, -1, 1),
      point(u, 1, 1),
      point(u, 1, -1),
      point(u, -1, -1),
    ];
    for (let c = 0; c < 4; c++) {
      positions.push(corners[c][0], corners[c][1], corners[c][2]);
      uvs.push(u, c / 3);
      colors.push(shade, shade * 0.99, shade * 0.96);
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
  return finish(positions, uvs, indices, colors);
}

export function crumbGeometry() {
  const geo = new SphereGeometry(1, 7, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.72 + hash2(x * 9, z * 7) * 0.46;
    pos.setXYZ(i, x * n * 1.15, y * n * 0.62, z * n * 0.95);
  }
  geo.computeVertexNormals();
  return geo;
}

export function plateGeometry() {
  const pts = [
    new Vector2(0, 0.012),
    new Vector2(0.98, 0.012),
    new Vector2(1.22, 0.02),
    new Vector2(1.42, 0.052),
    new Vector2(1.52, 0.068),
    new Vector2(1.54, 0.048),
    new Vector2(1.46, 0.018),
    new Vector2(1.24, 0.0),
    new Vector2(0, 0.0),
  ];
  return new LatheGeometry(pts, 64);
}

export function skilletGeometry() {
  const pts = [
    new Vector2(0.0, 0.03),
    new Vector2(1.34, 0.03),
    new Vector2(1.46, 0.05),
    new Vector2(1.54, 0.18),
    new Vector2(1.58, 0.34),
    new Vector2(1.62, 0.42),
    new Vector2(1.67, 0.45),
    new Vector2(1.7, 0.42),
    new Vector2(1.65, 0.3),
    new Vector2(1.55, 0.12),
    new Vector2(1.4, 0.0),
    new Vector2(0.0, 0.0),
  ];
  return new LatheGeometry(pts, 72);
}

export function skilletHandleGeometry() {
  const shape = new Shape();
  shape.moveTo(0, -0.07);
  shape.lineTo(0.62, -0.062);
  shape.quadraticCurveTo(0.78, -0.05, 0.8, 0);
  shape.quadraticCurveTo(0.78, 0.05, 0.62, 0.062);
  shape.lineTo(0, 0.07);
  shape.quadraticCurveTo(-0.04, 0, 0, -0.07);
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
    steps: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(1.56, 0.392, 0.017);
  return geo;
}

export function eggWhiteGeometry(seed, radius = 0.56) {
  const segs = 72;
  const rings = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  function lace(ang) {
    return (
      1 +
      0.16 * Math.sin(ang * 2.2 + seed) +
      0.11 * Math.sin(ang * 3.6 + seed * 1.4) +
      0.07 * Math.cos(ang * 5.1 - seed) +
      0.035 * Math.sin(ang * 7.4 + seed * 0.5)
    );
  }

  function sample(rt, ang, top) {
    const rad = radius * rt * lace(ang);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad * (0.92 + 0.08 * Math.sin(seed));
    const dome = (1 - rt * rt) * 0.052;
    const n = 0.007 * Math.sin(x * 9 + seed) * Math.cos(z * 8);
    const rim = rt > 0.7 ? (rt - 0.7) * 0.01 : 0;
    const y = top ? 0.028 + dome + n - rim * 0.35 : 0.004;
    return [x, y, z];
  }

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0], 0.5 + p[2]);
    }
  }
  const topCount = (rings + 1) * (segs + 1);
  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const p = sample(rt, ang, false);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.5 + p[0], 0.5 + p[2]);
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

export function yolkGeometry() {
  const geo = new SphereGeometry(0.156, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.62);
  geo.scale(1.04, 1.08, 1.02);
  return geo;
}

export function shellHalfGeometry() {
  const geo = new SphereGeometry(0.13, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rim = y < -0.01 ? 1 + (hash2(x * 14, z * 14) - 0.5) * 0.22 : 1;
    pos.setXYZ(i, x * 0.86 * rim, y * 1.22, z * 0.86 * rim);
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
  const geo = new SphereGeometry(0.062, 8, 6);
  geo.scale(1.55, 0.22, 0.72);
  return geo;
}

export function tomatoChunkGeometry() {
  const geo = new SphereGeometry(0.07, 8, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.78 + hash2(x * 8, z * 6) * 0.4;
    pos.setXYZ(i, x * n * 1.28, y * n * 0.62, z * n);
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
