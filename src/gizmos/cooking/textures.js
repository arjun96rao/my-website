import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  LinearFilter,
  NoColorSpace,
} from 'three';
import { fbm, hash2, lerp, clamp, yieldMain } from './noise.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function colorTexture(c, repeat = 1) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function dataTexture(c, repeat = 1) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = NoColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function put(img, i, r, g, b, a = 255) {
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

async function fillRows(size, paint) {
  for (let y = 0; y < size; y++) {
    paint(y);
    if (y > 0 && y % 4 === 0) await yieldMain();
  }
}

export async function bakeRotiMaps(size = 128) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const bumpC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);
  const bump = bumpC.getContext('2d').createImageData(size, size);

  const spots = [];
  for (let i = 0; i < 17; i++) {
    spots.push({
      x: 0.2 + hash2(i, 2.1) * 0.6,
      y: 0.2 + hash2(i, 7.7) * 0.6,
      r: 0.058 + hash2(i, 4.4) * 0.07,
      char: 0.72 + hash2(i, 9.2) * 0.28,
    });
  }
  const blisters = [];
  for (let i = 0; i < 16; i++) {
    blisters.push({
      x: 0.18 + hash2(i, 3.3) * 0.64,
      y: 0.18 + hash2(i, 5.5) * 0.64,
      r: 0.03 + hash2(i, 8.8) * 0.045,
    });
  }

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 5.4, v * 5.4, 3);
      const grain = fbm(u * 18, v * 18, 2);
      let r = 222 + (n - 0.5) * 18 + grain * 6;
      let g = 196 + (n - 0.5) * 14 + grain * 5;
      let b = 150 + (n - 0.5) * 10;
      const edge = Math.hypot(u - 0.5, v - 0.5) * 2;
      if (edge > 0.82) {
        const e = clamp((edge - 0.82) / 0.18, 0, 1);
        r = lerp(r, 168, e * 0.35);
        g = lerp(g, 128, e * 0.35);
        b = lerp(b, 78, e * 0.35);
      }
      let blisterH = 0;
      for (let i = 0; i < blisters.length; i++) {
        const d = Math.hypot(u - blisters[i].x, v - blisters[i].y) / blisters[i].r;
        if (d < 1.2) blisterH = Math.max(blisterH, clamp(1 - d / 1.2, 0, 1) ** 2);
      }
      if (blisterH > 0) {
        r = lerp(r, 236, blisterH * 0.35);
        g = lerp(g, 214, blisterH * 0.3);
        b = lerp(b, 168, blisterH * 0.25);
      }
      let charC = 0;
      for (let i = 0; i < spots.length; i++) {
        const d = Math.hypot(u - spots[i].x, v - spots[i].y) / spots[i].r;
        if (d < 1.45) {
          const k = clamp(1 - d / 1.45, 0, 1);
          charC = Math.max(charC, k * k * spots[i].char);
        }
      }
      if (charC > 0) {
        r = lerp(r, 62, charC * 0.94);
        g = lerp(g, 34, charC * 0.94);
        b = lerp(b, 16, charC * 0.94);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      const rv = clamp(176 + grain * 28 - blisterH * 36, 110, 230);
      put(rough, i, rv, rv, rv);
      const bv = clamp(124 + n * 36 + blisterH * 70 + grain * 12, 0, 255);
      put(bump, i, bv, bv, bv);
    }
  });

  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  bumpC.getContext('2d').putImageData(bump, 0, 0);
  return {
    map: colorTexture(colorC),
    roughnessMap: dataTexture(roughC),
    bumpMap: dataTexture(bumpC),
  };
}

export async function bakeMasalaMaps(size = 128) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm(u * 2.2, v * 2.2, 3);
      const swirl = fbm(u * 3.1 + warp, v * 3.1 - warp * 0.6, 3);
      const oil = fbm(u * 14, v * 14, 2);
      const dx = u - 0.5;
      const dy = v - 0.5;
      const ang = Math.atan2(dy, dx);
      const rad = Math.hypot(dx, dy);
      const ribbon =
        0.5 +
        0.5 * Math.sin(ang * 2.4 + rad * 14 + warp * 4.4) *
          Math.cos(ang * 1.2 - rad * 8 + warp * 1.6);
      const ribbon2 = 0.5 + 0.5 * Math.sin(ang * 4.2 - rad * 10 + warp * 3.1);
      let r = 206 + (swirl - 0.5) * 14;
      let g = 104 + (swirl - 0.5) * 12;
      let b = 44 + (swirl - 0.5) * 8;
      const creamAmt = Math.max(
        clamp((ribbon - 0.52) * 3.4, 0, 1),
        clamp((ribbon2 - 0.68) * 3.6, 0, 1) * 0.85,
      );
      if (creamAmt > 0.04) {
        const c = Math.min(1, creamAmt);
        r = lerp(r, 236, c);
        g = lerp(g, 170, c);
        b = lerp(b, 104, c);
      }
      let rv = 92 + swirl * 22;
      if (oil > 0.7) {
        const o = (oil - 0.7) * 2.2;
        r = lerp(r, 224, o * 0.22);
        g = lerp(g, 128, o * 0.16);
        rv = lerp(rv, 42, o);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  });
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: colorTexture(colorC), roughnessMap: dataTexture(roughC) };
}

export async function bakeTomatoMaps(size = 128) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  const chunks = [];
  for (let i = 0; i < 22; i++) {
    chunks.push({
      x: hash2(i, 1.2) ,
      y: hash2(i, 4.8),
      rx: 0.035 + hash2(i, 2.2) * 0.04,
      ry: 0.022 + hash2(i, 6.6) * 0.03,
      onion: hash2(i, 9.1) > 0.55,
    });
  }

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 4.6, v * 4.6, 3);
      const pulp = fbm(u * 12, v * 12, 2);
      const oil = fbm(u * 15 + 2, v * 15, 2);
      let r = 176 + n * 24;
      let g = 58 + n * 14;
      let b = 32 + n * 10;
      if (pulp > 0.58) {
        r = lerp(r, 196, 0.28);
        g = lerp(g, 78, 0.22);
        b = lerp(b, 38, 0.16);
      }
      for (let i = 0; i < chunks.length; i++) {
        const dx = (u - chunks[i].x) / chunks[i].rx;
        const dy = (v - chunks[i].y) / chunks[i].ry;
        const d = dx * dx + dy * dy;
        if (d < 1) {
          const k = (1 - d) * 0.7;
          if (chunks[i].onion) {
            r = lerp(r, 214, k);
            g = lerp(g, 176, k);
            b = lerp(b, 118, k);
          } else {
            r = lerp(r, 188, k);
            g = lerp(g, 46, k);
            b = lerp(b, 28, k);
          }
        }
      }
      let rv = 58 + n * 24;
      if (oil > 0.68) {
        const o = (oil - 0.68) * 2.4;
        r = lerp(r, 206, o * 0.28);
        g = lerp(g, 72, o * 0.16);
        rv = lerp(rv, 24, o);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  });
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: colorTexture(colorC), roughnessMap: dataTexture(roughC) };
}

export async function bakeIronMaps(size = 96) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);
  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 9, v * 9, 3);
      const pit = fbm(u * 26, v * 26, 2);
      const i = (y * size + x) * 4;
      put(color, i, 246 + n * 6, 244 + n * 6, 240 + n * 5);
      const rv = 128 + pit * 70 + n * 22;
      put(rough, i, rv, rv, rv);
    }
  });
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: colorTexture(colorC, 2), roughnessMap: dataTexture(roughC, 2) };
}

export function bakePlateMaps(size = 128) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 7, v * 7, 2);
      const i = (y * size + x) * 4;
      put(img, i, 246 + n * 5, 242 + n * 5, 234 + n * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: colorTexture(colorC) };
}

export function bakeShadowTexture(size = 256) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.36,
  );
  g.addColorStop(0, 'rgba(17,17,17,0.22)');
  g.addColorStop(0.42, 'rgba(17,17,17,0.08)');
  g.addColorStop(1, 'rgba(17,17,17,0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.colorSpace = NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function bakeSteamTexture(size = 64) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.4, 'rgba(255,248,240,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function bakeBeanMaps(size = 64) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 7, v * 7, 2);
      const seam = Math.abs(v - 0.5);
      let r = 176 + n * 16;
      let g = 72 + n * 10;
      let b = 52 + n * 8;
      if (seam < 0.07) {
        r *= 0.78;
        g *= 0.76;
        b *= 0.76;
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: colorTexture(colorC) };
}

export function bakeYolkMaps(size = 64) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5;
      const v = y / size - 0.5;
      const d = Math.hypot(u, v) * 2;
      const n = fbm((x / size) * 5, (y / size) * 5, 2);
      let r = 246 - d * 18 + n * 6;
      let g = 158 - d * 22 + n * 5;
      let b = 32 + n * 5;
      if (d < 0.3) {
        r = lerp(r, 255, 0.28);
        g = lerp(g, 198, 0.22);
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: colorTexture(colorC) };
}

export function bakeWhiteMaps(size = 128) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3);
      const lace = fbm(u * 20, v * 20, 2);
      let r = 252 + n * 3;
      let g = 248 + n * 3;
      let b = 238 + n * 4;
      if (lace > 0.64) {
        r = lerp(r, 255, 0.35);
        g = lerp(g, 250, 0.28);
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: colorTexture(colorC) };
}

export function disposeMaps(bundle) {
  if (!bundle) return;
  Object.values(bundle).forEach((v) => {
    if (v && typeof v.dispose === 'function') v.dispose();
  });
}
