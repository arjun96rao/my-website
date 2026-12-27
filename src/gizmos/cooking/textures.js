import { CanvasTexture, RepeatWrapping, SRGBColorSpace, LinearFilter } from 'three';
import { fbm, hash2, lerp, clamp } from './noise.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTexture(c, repeat = 1) {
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

function put(img, i, r, g, b, a = 255) {
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

export function bakeRotiMaps(size = 512) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const bumpC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);
  const bump = bumpC.getContext('2d').createImageData(size, size);

  const blisters = [];
  for (let i = 0; i < 28; i++) {
    blisters.push({
      x: 0.18 + hash2(i, 2.1) * 0.64,
      y: 0.18 + hash2(i, 7.7) * 0.64,
      r: 0.018 + hash2(i, 4.4) * 0.038,
      char: 0.45 + hash2(i, 9.2) * 0.5,
    });
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 7.2, v * 7.2, 5);
      const grain = fbm(u * 28, v * 28, 3);
      const flour = fbm(u * 14 + 3, v * 14, 3);
      let r = 196 + n * 28 + grain * 10;
      let g = 154 + n * 22 + grain * 8;
      let b = 96 + n * 14;
      if (flour > 0.62) {
        const f = (flour - 0.62) * 1.6;
        r = lerp(r, 232, f * 0.35);
        g = lerp(g, 214, f * 0.35);
        b = lerp(b, 176, f * 0.35);
      }
      const edge = Math.hypot(u - 0.5, v - 0.5) * 2;
      if (edge > 0.78) {
        const e = clamp((edge - 0.78) / 0.22, 0, 1);
        r = lerp(r, 92, e * 0.55);
        g = lerp(g, 58, e * 0.55);
        b = lerp(b, 28, e * 0.55);
      }
      let blisterH = 0;
      let blisterC = 0;
      for (let i = 0; i < blisters.length; i++) {
        const dx = u - blisters[i].x;
        const dy = v - blisters[i].y;
        const d = Math.hypot(dx, dy) / blisters[i].r;
        if (d < 1.35) {
          const k = clamp(1 - d / 1.35, 0, 1);
          blisterH = Math.max(blisterH, k * k);
          blisterC = Math.max(blisterC, k * blisters[i].char);
        }
      }
      if (blisterC > 0) {
        r = lerp(r, 62 + (1 - blisterC) * 70, blisterC * 0.85);
        g = lerp(g, 34 + (1 - blisterC) * 40, blisterC * 0.85);
        b = lerp(b, 16 + (1 - blisterC) * 18, blisterC * 0.85);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      const rv = clamp(168 + grain * 40 - blisterH * 50, 90, 230);
      put(rough, i, rv, rv, rv);
      const bv = clamp(118 + n * 50 + blisterH * 90 + grain * 18, 0, 255);
      put(bump, i, bv, bv, bv);
    }
  }

  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  bumpC.getContext('2d').putImageData(bump, 0, 0);
  return {
    map: toTexture(colorC),
    roughnessMap: toTexture(roughC),
    bumpMap: toTexture(bumpC),
  };
}

export function bakeMasalaMaps(size = 512) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const swirl = fbm(u * 3.4 + fbm(u * 2, v * 2, 3), v * 3.4, 4);
      const cream = fbm(u * 5.5 + 8, v * 5.5, 4);
      const oil = fbm(u * 18, v * 18, 3);
      let r = 168 + swirl * 28;
      let g = 48 + swirl * 16;
      let b = 18 + swirl * 8;
      if (cream > 0.58) {
        const c = (cream - 0.58) * 1.8;
        r = lerp(r, 226, c * 0.42);
        g = lerp(g, 142, c * 0.32);
        b = lerp(b, 78, c * 0.28);
      }
      if (swirl > 0.7) {
        r = lerp(r, 154, 0.16);
        g = lerp(g, 58, 0.1);
        b = lerp(b, 52, 0.14);
      }
      let rv = 78 + swirl * 30;
      if (oil > 0.68) {
        const o = (oil - 0.68) * 2.4;
        r = lerp(r, 214, o * 0.35);
        g = lerp(g, 92, o * 0.2);
        b = lerp(b, 28, o * 0.15);
        rv = lerp(rv, 28, o);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  }
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: toTexture(colorC), roughnessMap: toTexture(roughC) };
}

export function bakeTomatoMaps(size = 512) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 4.2, v * 4.2, 5);
      const pulp = fbm(u * 11, v * 11, 3);
      const oil = fbm(u * 16 + 2, v * 16, 3);
      let r = 156 + n * 32;
      let g = 42 + n * 14;
      let b = 24 + n * 8;
      if (pulp > 0.6) {
        r = lerp(r, 186, 0.25);
        g = lerp(g, 78, 0.2);
        b = lerp(b, 36, 0.15);
      }
      let rv = 70 + n * 28;
      if (oil > 0.7) {
        const o = (oil - 0.7) * 2.6;
        r = lerp(r, 196, o * 0.4);
        g = lerp(g, 54, o * 0.2);
        rv = lerp(rv, 22, o);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  }
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: toTexture(colorC), roughnessMap: toTexture(roughC) };
}

export function bakePaneerMaps(size = 256, broiled = false) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 9, v * 9, 4);
      const crumb = fbm(u * 22, v * 22, 3);
      let r;
      let g;
      let b;
      let rv;
      if (!broiled) {
        r = 236 + n * 12;
        g = 226 + n * 10;
        b = 198 + n * 10;
        rv = 150 + crumb * 40;
      } else {
        const toast = fbm(u * 6.5, v * 6.5, 4);
        r = 206 + n * 16;
        g = 148 + n * 14;
        b = 72 + n * 10;
        if (toast > 0.56) {
          const t = (toast - 0.56) * 1.7;
          r = lerp(r, 118, t);
          g = lerp(g, 68, t);
          b = lerp(b, 28, t);
        }
        if (crumb > 0.72) {
          r = lerp(r, 232, 0.22);
          g = lerp(g, 188, 0.16);
          b = lerp(b, 108, 0.12);
        }
        rv = 88 + crumb * 36;
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  }
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: toTexture(colorC), roughnessMap: toTexture(roughC) };
}

export function bakeIronMaps(size = 256) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 4);
      const pit = fbm(u * 30, v * 30, 2);
      const r = 22 + n * 14;
      const g = 21 + n * 12;
      const b = 20 + n * 11;
      const rv = 92 + pit * 50 + n * 20;
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  }
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: toTexture(colorC, 2), roughnessMap: toTexture(roughC, 2) };
}

export function bakePlateMaps(size = 256) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3);
      const i = (y * size + x) * 4;
      put(img, i, 244 + n * 6, 240 + n * 6, 232 + n * 5);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(colorC) };
}

export function bakeShadowTexture(size = 256) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(17,17,17,0.28)');
  g.addColorStop(0.45, 'rgba(17,17,17,0.12)');
  g.addColorStop(1, 'rgba(17,17,17,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function bakeSteamTexture(size = 128) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function bakeBeanMaps(size = 128) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3);
      const seam = Math.abs(v - 0.5);
      let r = 138 + n * 24;
      let g = 38 + n * 10;
      let b = 28 + n * 8;
      if (seam < 0.06) {
        r *= 0.72;
        g *= 0.7;
        b *= 0.7;
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(colorC) };
}

export function bakeYolkMaps(size = 128) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5;
      const v = y / size - 0.5;
      const d = Math.hypot(u, v) * 2;
      const n = fbm(x / size * 6, y / size * 6, 3);
      let r = 242 - d * 28 + n * 8;
      let g = 156 - d * 30 + n * 6;
      let b = 28 + n * 6;
      if (d < 0.28) {
        r = lerp(r, 255, 0.35);
        g = lerp(g, 196, 0.25);
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(colorC) };
}

export function bakeWhiteMaps(size = 256) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 4);
      const lace = fbm(u * 24, v * 24, 3);
      let r = 246 + n * 6;
      let g = 242 + n * 6;
      let b = 230 + n * 6;
      if (lace > 0.66) {
        r = lerp(r, 255, 0.4);
        g = lerp(g, 250, 0.3);
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(colorC) };
}

export function disposeMaps(bundle) {
  if (!bundle) return;
  Object.values(bundle).forEach((v) => {
    if (v && typeof v.dispose === 'function') v.dispose();
  });
}
