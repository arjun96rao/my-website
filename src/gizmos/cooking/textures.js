import {
  CanvasTexture,
  RepeatWrapping,
  ClampToEdgeWrapping,
  SRGBColorSpace,
  LinearFilter,
  NoColorSpace,
} from 'three';
import { fbm, hash2, lerp, clamp, yieldMain } from './noise.js';
import { rotiBlisters } from './geometry.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function colorTexture(c, repeat = 1, wrap = ClampToEdgeWrapping) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeat, repeat);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function dataTexture(c, repeat = 1, wrap = ClampToEdgeWrapping) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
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
    if (y > 0 && y % 8 === 0) await yieldMain();
  }
}

export async function bakeRotiMaps(size = 256, seed = 10, radius = 1.18) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const bumpC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);
  const bump = bumpC.getContext('2d').createImageData(size, size);
  const blisters = rotiBlisters(seed, radius);
  const uvScale = radius * 2.2;

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const wx = (u - 0.5) * uvScale;
      const wz = (v - 0.5) * uvScale;
      const n = fbm(u * 6.2, v * 6.2, 3);
      const flour = fbm(u * 34, v * 34, 2);
      const speck = fbm(u * 64, v * 64, 2);
      const flourPatch = fbm(u * 11.5, v * 11.5, 3);
      let r = 196 + (n - 0.5) * 22 + (flour - 0.5) * 64 + (speck - 0.5) * 42 + (flourPatch - 0.5) * 48;
      let g = 158 + (n - 0.5) * 16 + (flour - 0.5) * 48 + (speck - 0.5) * 28 + (flourPatch - 0.5) * 34;
      let b = 104 + (n - 0.5) * 12 + (flour - 0.5) * 28 + (flourPatch - 0.5) * 22;
      const edge = Math.hypot(u - 0.5, v - 0.5) * 2;
      if (edge > 0.86) {
        const e = clamp((edge - 0.86) / 0.14, 0, 1);
        r = lerp(r, 198, e * 0.22);
        g = lerp(g, 162, e * 0.22);
        b = lerp(b, 112, e * 0.22);
      }
      let blisterH = 0;
      let charC = 0;
      for (let i = 0; i < blisters.length; i++) {
        const d = Math.hypot(wx - blisters[i].x, wz - blisters[i].z) / blisters[i].rad;
        if (d < 1.15) blisterH = Math.max(blisterH, clamp(1 - d / 1.15, 0, 1) ** 1.05);
        if (d < 0.78 && blisters[i].char > 0.12) {
          const k = 1 - d / 0.74;
          const size = 0.62 + blisters[i].char * 0.55;
          charC = Math.max(charC, Math.pow(Math.max(0, k), 1.45) * size);
        }
      }
      if (blisterH > 0) {
        r = lerp(r, 242, blisterH * 0.42);
        g = lerp(g, 214, blisterH * 0.34);
        b = lerp(b, 162, blisterH * 0.22);
        if (blisterH < 0.28) {
          r = lerp(r, 196, (0.28 - blisterH) * 0.28);
          g = lerp(g, 160, (0.28 - blisterH) * 0.24);
          b = lerp(b, 108, (0.28 - blisterH) * 0.2);
        }
      }
      if (charC > 0.16) {
        const t = clamp((charC - 0.16) / 0.18, 0, 1);
        r = lerp(r, 22, Math.min(1, t * 3.4));
        g = lerp(g, 10, Math.min(1, t * 3.4));
        b = lerp(b, 4, Math.min(1, t * 3.4));
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      const rv = clamp(198 + flour * 24 - blisterH * 18 + charC * 12, 160, 240);
      put(rough, i, rv, rv, rv);
      const bv = clamp(64 + n * 16 + blisterH * 190 + flour * 18, 0, 255);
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

export async function bakeMasalaMaps(size = 384) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm(u * 3.1, v * 3.1, 3);
      const swirl = fbm(u * 4.2 + warp, v * 4.2 - warp * 0.6, 3);
      const oil = fbm(u * 16, v * 16, 2);
      const ridge = Math.abs(fbm(u * 18.5 + warp * 1.8, v * 17.8 - warp, 4) - 0.5);
      const ridge2 = Math.abs(fbm(u * 26.4 - warp, v * 24.1 + warp * 0.8, 3) - 0.5);
      let r = 234 + (swirl - 0.5) * 12;
      let g = 136 + (swirl - 0.5) * 8;
      let b = 52 + (swirl - 0.5) * 5;
      const creamAmt = Math.max(
        ridge < 0.012 ? 1 - ridge / 0.012 : 0,
        ridge2 < 0.008 ? (1 - ridge2 / 0.008) * 0.42 : 0,
      );
      if (creamAmt > 0.5) {
        const c = Math.min(1, creamAmt);
        r = lerp(r, 242, c * 0.88);
        g = lerp(g, 214, c * 0.88);
        b = lerp(b, 172, c * 0.88);
      }
      let rv = 210 + swirl * 18;
      if (oil > 0.78) {
        const o = (oil - 0.78) * 2.2;
        r = lerp(r, 214, o * 0.1);
        g = lerp(g, 112, o * 0.06);
        rv = lerp(rv, 150, o);
      }
      const i = (y * size + x) * 4;
      put(color, i, r, g, b);
      put(rough, i, rv, rv, rv);
    }
  });
  const masalaCtx = colorC.getContext('2d');
  masalaCtx.putImageData(color, 0, 0);
  masalaCtx.lineCap = 'round';
  masalaCtx.lineJoin = 'round';
  for (let s = 0; s < 22; s++) {
    masalaCtx.beginPath();
    masalaCtx.strokeStyle = s % 3 === 0 ? 'rgba(242, 222, 186, 0.42)' : 'rgba(232, 206, 164, 0.26)';
    masalaCtx.lineWidth = 0.55 + (s % 3) * 0.12;
    let x = hash2(s, 1.4) * size;
    let y = hash2(s, 3.7) * size;
    masalaCtx.moveTo(x, y);
    for (let k = 0; k < 36; k++) {
      const ang = fbm((x / size) * 3.4 + s * 0.17, (y / size) * 3.4 - s * 0.11, 2) * Math.PI * 5.2;
      x += Math.cos(ang) * 5.4;
      y += Math.sin(ang) * 5.4;
      masalaCtx.lineTo(x, y);
    }
    masalaCtx.stroke();
  }
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return { map: colorTexture(colorC), roughnessMap: dataTexture(roughC) };
}

export async function bakeTomatoMaps(size = 192) {
  const colorC = canvas(size);
  const roughC = canvas(size);
  const color = colorC.getContext('2d').createImageData(size, size);
  const rough = roughC.getContext('2d').createImageData(size, size);

  const chunks = [];
  for (let i = 0; i < 28; i++) {
    chunks.push({
      x: hash2(i, 1.2),
      y: hash2(i, 4.8),
      rx: 0.034 + hash2(i, 2.2) * 0.046,
      ry: 0.024 + hash2(i, 6.6) * 0.034,
      onion: false,
    });
  }

  await fillRows(size, (y) => {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 5.2, v * 5.2, 3);
      const pulp = fbm(u * 14, v * 14, 2);
      const oil = fbm(u * 17 + 2, v * 17, 2);
      let r = 194 + n * 8;
      let g = 74 + n * 5;
      let b = 30 + n * 4;
      if (pulp > 0.58) {
        r = lerp(r, 118, 0.34);
        g = lerp(g, 28, 0.26);
        b = lerp(b, 10, 0.2);
      }
      for (let i = 0; i < chunks.length; i++) {
        const dx = (u - chunks[i].x) / chunks[i].rx;
        const dy = (v - chunks[i].y) / chunks[i].ry;
        const d = dx * dx + dy * dy;
        if (d < 1) {
          const k = (1 - d) * 0.78;
          if (chunks[i].onion) {
            r = lerp(r, 198, k * 0.18);
            g = lerp(g, 168, k * 0.16);
            b = lerp(b, 132, k * 0.14);
          } else {
            r = lerp(r, 176, k * 0.58);
            g = lerp(g, 62, k * 0.42);
            b = lerp(b, 24, k * 0.34);
          }
        }
      }
      let rv = 148 + n * 22;
      if (oil > 0.72) {
        const o = (oil - 0.72) * 2.2;
        r = lerp(r, 154, o * 0.1);
        g = lerp(g, 46, o * 0.08);
        rv = lerp(rv, 90, o);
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
      put(color, i, 156 + n * 18, 138 + n * 16, 118 + n * 14);
      const rv = 118 + pit * 70 + n * 22;
      put(rough, i, rv, rv, rv);
    }
  });
  colorC.getContext('2d').putImageData(color, 0, 0);
  roughC.getContext('2d').putImageData(rough, 0, 0);
  return {
    map: colorTexture(colorC, 2, RepeatWrapping),
    roughnessMap: dataTexture(roughC, 2, RepeatWrapping),
  };
}

export function bakePlateMaps(size = 160) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3);
      const speck = fbm(u * 36, v * 36, 2);
      const i = (y * size + x) * 4;
      const cool = speck > 0.58 ? 14 : 0;
      put(img, i, 206 + n * 8 - cool, 210 + n * 8 - cool * 0.3, 214 + n * 7);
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
  g.addColorStop(0, 'rgba(17,17,17,0.28)');
  g.addColorStop(0.42, 'rgba(17,17,17,0.1)');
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
  g.addColorStop(0, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.4, 'rgba(255,248,240,0.14)');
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
      let r = 154 + n * 14;
      let g = 68 + n * 8;
      let b = 36 + n * 6;
      if (seam < 0.07) {
        r *= 0.72;
        g *= 0.7;
        b *= 0.7;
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
      let r = 232 - d * 8 + n * 5;
      let g = 142 - d * 10 + n * 4;
      let b = 26 + n * 4;
      if (d < 0.22) {
        r = lerp(r, 244, 0.16);
        g = lerp(g, 176, 0.12);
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
  const alphaC = canvas(size);
  const ctx = colorC.getContext('2d');
  const actx = alphaC.getContext('2d');
  const img = ctx.createImageData(size, size);
  const alpha = actx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3);
      const lace = fbm(u * 14, v * 14, 3);
      const edge = Math.hypot(u - 0.5, v - 0.5) * 2;
      let r = 255;
      let g = 252 + n * 2;
      let b = 246 + n * 2;
      if (lace > 0.62) {
        r = lerp(r, 252, 0.22);
        g = lerp(g, 248, 0.18);
      }
      const i = (y * size + x) * 4;
      put(img, i, r, g, b);
      const wobble = (lace - 0.5) * 0.92;
      const a = edge < 0.28 ? 255 : Math.round(255 * (1 - clamp((edge + wobble - 0.28) / 0.46, 0, 1)));
      put(alpha, i, a, a, a);
    }
  }
  ctx.putImageData(img, 0, 0);
  actx.putImageData(alpha, 0, 0);
  return { map: colorTexture(colorC), alphaMap: dataTexture(alphaC) };
}

export function bakeShellMaps(size = 64) {
  const colorC = canvas(size);
  const ctx = colorC.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 3);
      const speck = hash2(x * 0.37, y * 0.41);
      let r = 196 + n * 16;
      let g = 154 + n * 12;
      let b = 108 + n * 10;
      if (speck > 0.82) {
        r -= 28;
        g -= 24;
        b -= 18;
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
