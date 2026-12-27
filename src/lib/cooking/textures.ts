import { CanvasTexture, ClampToEdgeWrapping, RepeatWrapping, SRGBColorSpace } from 'three';

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const gx = ((x % period) + period) % period;
  const gy = ((y % period) + period) % period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const dx = gx - x0;
  const dy = gy - y0;
  const fx = dx * dx * (3 - 2 * dx);
  const fy = dy * dy * (3 - 2 * dy);
  const v00 = hash2(x0, y0, seed);
  const v10 = hash2(x1, y0, seed);
  const v01 = hash2(x0, y1, seed);
  const v11 = hash2(x1, y1, seed);
  const a = v00 + (v10 - v00) * fx;
  return a + (v01 + (v11 - v01) * fx - a) * fy;
}

export function fbm2D(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(u * freq, v * freq, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function worley2D(u: number, v: number, cells: number, seed: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let minD2 = 99;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ((ix + dx) % cells + cells) % cells;
      const cy = ((iy + dy) % cells + cells) % cells;
      const ddx = gx - (ix + dx + hash2(cx, cy, seed));
      const ddy = gy - (iy + dy + hash2(cx, cy, seed + 97));
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.sqrt(minD2);
}

const clampB = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function bakeCanvas(size: number, isColor: boolean, repeat: boolean, fill: (ctx: CanvasRenderingContext2D, d: Uint8ClampedArray) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  fill(ctx, img.data);
  if (img.data[3] !== 0 || img.data[size * size * 2 + 3] !== 0) ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(c);
  tex.wrapS = tex.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  if (isColor) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeTriplet(size: number, fn: (u: number, v: number, x: number, y: number, i: number, c: Uint8ClampedArray, b: Uint8ClampedArray, r: Uint8ClampedArray) => void, colorSecond = false): [CanvasTexture, CanvasTexture, CanvasTexture] {
  const canvases = [0, 1, 2].map(() => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return [c, c.getContext('2d')!] as const;
  });
  const imgs = canvases.map(([, ctx]) => ctx.createImageData(size, size));
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      fn(x / size, v, x, y, (y * size + x) * 4, imgs[0].data, imgs[1].data, imgs[2].data);
    }
  }
  return canvases.map(([c, ctx], idx) => {
    ctx.putImageData(imgs[idx], 0, 0);
    const tex = new CanvasTexture(c);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    if (idx === 0 || (idx === 1 && colorSecond)) tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }) as [CanvasTexture, CanvasTexture, CanvasTexture];
}

function makePair(size: number, fn: (u: number, v: number, x: number, y: number, i: number, c: Uint8ClampedArray, b: Uint8ClampedArray) => void): [CanvasTexture, CanvasTexture] {
  const canvases = [0, 1].map(() => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return [c, c.getContext('2d')!] as const;
  });
  const imgs = canvases.map(([, ctx]) => ctx.createImageData(size, size));
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      fn(x / size, v, x, y, (y * size + x) * 4, imgs[0].data, imgs[1].data);
    }
  }
  return canvases.map(([c, ctx], idx) => {
    ctx.putImageData(imgs[idx], 0, 0);
    const tex = new CanvasTexture(c);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    if (idx === 0) tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }) as [CanvasTexture, CanvasTexture];
}

export interface SharedTextures {
  shadowMap: CanvasTexture;
  steamMap: CanvasTexture;
  dispose(): void;
}

export interface LasagnaTextures {
  rotiMap: CanvasTexture;
  rotiBump: CanvasTexture;
  rotiRough: CanvasTexture;
  makhaniMap: CanvasTexture;
  makhaniBump: CanvasTexture;
  makhaniRough: CanvasTexture;
  paneerFreshMap: CanvasTexture;
  paneerBroiledMap: CanvasTexture;
  paneerBump: CanvasTexture;
  ceramicMap: CanvasTexture;
  ceramicBump: CanvasTexture;
  dispose(): void;
}

export interface ShakshukaTextures {
  rajmaSauceMap: CanvasTexture;
  rajmaSauceBump: CanvasTexture;
  rajmaSauceRough: CanvasTexture;
  castIronMap: CanvasTexture;
  castIronBump: CanvasTexture;
  eggshellMap: CanvasTexture;
  eggshellBump: CanvasTexture;
  dispose(): void;
}

export function createSharedTextures(): SharedTextures {
  const shC = document.createElement('canvas');
  shC.width = shC.height = 128;
  const shCtx = shC.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 54);
  grad.addColorStop(0, 'rgba(30, 22, 16, 0.22)');
  grad.addColorStop(0.45, 'rgba(30, 22, 16, 0.09)');
  grad.addColorStop(0.78, 'rgba(30, 22, 16, 0.02)');
  grad.addColorStop(1, 'rgba(30, 22, 16, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowMap = new CanvasTexture(shC);
  shadowMap.wrapS = shadowMap.wrapT = ClampToEdgeWrapping;
  shadowMap.needsUpdate = true;

  // Soft steam puff with guaranteed zero-alpha border (r >= 0.74 -> 0)
  const stSize = 96;
  const steamMap = bakeCanvas(stSize, true, false, (_ctx, d) => {
    for (let y = 0; y < stSize; y++) {
      const v = (y + 0.5) / stSize;
      const dy = (v - 0.5) * 2;
      for (let x = 0; x < stSize; x++) {
        const u = (x + 0.5) / stSize;
        const r = Math.hypot((u - 0.5) * 2, dy);
        const i = (y * stSize + x) * 4;
        d[i] = 248;
        d[i + 1] = 246;
        d[i + 2] = 242;
        if (r >= 0.74) {
          d[i + 3] = 0;
        } else {
          const f = smoothstep(0.74, 0, r);
          d[i + 3] = clampB(f * f * f * smoothstep(0.24, 0.86, fbm2D(u, v, 3, 2, 709)) * 0.5 * 255);
        }
      }
    }
  });

  return {
    shadowMap,
    steamMap,
    dispose() {
      shadowMap.dispose();
      steamMap.dispose();
    },
  };
}

export function createLasagnaTextures(): LasagnaTextures {
  const [rotiMap, rotiBump, rotiRough] = makeTriplet(144, (u, v, _x, _y, i, c, b, rOut) => {
    const baseN = fbm2D(u, v, 6, 3, 11);
    const bran = fbm2D(u, v, 24, 2, 23);
    const w1 = worley2D(u, v, 7, 37);
    const w2 = worley2D(u, v, 13, 53);
    const puff = smoothstep(0.36, 0.06, w1 + (baseN - 0.5) * 0.16);
    const charAmt = Math.min(1, smoothstep(0.24, 0.04, w1 + (baseN - 0.5) * 0.12) * 0.92 + smoothstep(0.18, 0.03, w2 + (baseN - 0.5) * 0.08) * 0.55);
    let r = mix(196, 232, baseN);
    let g = mix(150, 194, baseN);
    let bCol = mix(98, 134, baseN);
    const halo = Math.max(0, puff - charAmt * 0.8);
    r = mix(r, 238, halo * 0.45);
    g = mix(g, 206, halo * 0.45);
    bCol = mix(bCol, 148, halo * 0.35);
    if (bran > 0.72) {
      const s = (bran - 0.72) * 2.2 * 0.55;
      r = mix(r, 128, s);
      g = mix(g, 88, s);
      bCol = mix(bCol, 50, s);
    }
    const toast = smoothstep(0.05, 0.55, charAmt) * 0.85;
    const deep = smoothstep(0.55, 0.96, charAmt) * 0.9;
    r = mix(mix(r, 132, toast), 42, deep);
    g = mix(mix(g, 70, toast), 22, deep);
    bCol = mix(mix(bCol, 30, toast), 12, deep);
    const ghee = smoothstep(0.56, 0.82, fbm2D(u, v, 5, 2, 71));
    c[i] = clampB(mix(r, r * 0.94 + 12, ghee * 0.25));
    c[i + 1] = clampB(mix(g, g * 0.9 + 6, ghee * 0.25));
    c[i + 2] = clampB(bCol);
    c[i + 3] = 255;
    const bv = clampB((0.45 + puff * 0.42 + (baseN - 0.5) * 0.22 - deep * 0.08) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
    const rv = clampB(mix(0.84, 0.44, ghee * (1 - deep * 0.8)) * 255);
    rOut[i] = rOut[i + 1] = rOut[i + 2] = rv;
    rOut[i + 3] = 255;
  });

  // Creamy orange paneer butter masala (never candy red)
  const [makhaniMap, makhaniBump, makhaniRough] = makeTriplet(128, (u, v, _x, _y, i, c, b, rOut) => {
    const swirl = fbm2D(u + fbm2D(u, v, 4, 2, 101) * 0.14, v + fbm2D(u, v, 4, 2, 107) * 0.14, 5, 3, 113);
    const cream = smoothstep(0.62, 0.84, swirl);
    const butter = smoothstep(0.68, 0.88, fbm2D(u, v, 9, 2, 127));
    const methi = fbm2D(u, v, 28, 2, 139);
    let r = mix(196, 226, swirl);
    let g = mix(92, 128, swirl);
    let bCol = mix(38, 60, swirl);
    r = mix(mix(r, 244, cream * 0.45), 236, butter * 0.24);
    g = mix(mix(g, 176, cream * 0.45), 138, butter * 0.22);
    bCol = mix(mix(bCol, 104, cream * 0.42), 48, butter * 0.2);
    if (methi > 0.82) {
      const m = Math.min(0.65, (methi - 0.82) * 4);
      r = mix(r, 64, m);
      g = mix(g, 72, m);
      bCol = mix(bCol, 34, m);
    }
    c[i] = clampB(r);
    c[i + 1] = clampB(g);
    c[i + 2] = clampB(bCol);
    c[i + 3] = 255;
    const bv = clampB((0.42 + swirl * 0.36 + cream * 0.14) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
    const rv = clampB(mix(0.48, 0.26, butter) * 255);
    rOut[i] = rOut[i + 1] = rOut[i + 2] = rv;
    rOut[i + 3] = 255;
  });

  // Warm paneer blanket: fresh ivory -> melted cream-gold broil bed
  const [paneerFreshMap, paneerBroiledMap, paneerBump] = makeTriplet(128, (u, v, _x, _y, i, f, br, bm) => {
    const curd = fbm2D(u, v, 10, 3, 211);
    const fine = fbm2D(u, v, 22, 2, 223);
    const t = curd * 0.7 + fine * 0.3;
    f[i] = clampB(mix(240, 250, t));
    f[i + 1] = clampB(mix(230, 244, t));
    f[i + 2] = clampB(mix(208, 226, t));
    f[i + 3] = 255;

    const gold = smoothstep(0.38, 0.82, curd * 0.75 + fine * 0.25);
    const toast = smoothstep(0.76, 0.94, curd) * 0.5;
    br[i] = clampB(mix(mix(238, 199, gold), 122, toast));
    br[i + 1] = clampB(mix(mix(210, 134, gold), 60, toast));
    br[i + 2] = clampB(mix(mix(152, 46, gold), 18, toast));
    br[i + 3] = 255;

    const bv = clampB((0.36 + curd * 0.4 + fine * 0.2) * 255);
    bm[i] = bm[i + 1] = bm[i + 2] = bv;
    bm[i + 3] = 255;
  }, true);

  // Silky stoneware ceramic with soft subtle clay flecks (no harsh streaks on beveled rim)
  const [ceramicMap, ceramicBump] = makePair(128, (u, v, _x, _y, i, c, b) => {
    const glaze = fbm2D(u, v, 5, 2, 503);
    const fleck = smoothstep(0.84, 0.95, fbm2D(u, v, 28, 2, 509)) * 0.35;
    c[i] = clampB(mix(mix(220, 236, glaze), 166, fleck));
    c[i + 1] = clampB(mix(mix(212, 228, glaze), 156, fleck));
    c[i + 2] = clampB(mix(mix(200, 217, glaze), 144, fleck));
    c[i + 3] = 255;
    const bv = clampB((0.48 + glaze * 0.3) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
  });

  const all = [rotiMap, rotiBump, rotiRough, makhaniMap, makhaniBump, makhaniRough, paneerFreshMap, paneerBroiledMap, paneerBump, ceramicMap, ceramicBump];
  return {
    rotiMap, rotiBump, rotiRough, makhaniMap, makhaniBump, makhaniRough,
    paneerFreshMap, paneerBroiledMap, paneerBump, ceramicMap, ceramicBump,
    dispose() { for (const t of all) t.dispose(); },
  };
}

export function createShakshukaTextures(): ShakshukaTextures {
  // Opaque chunky brick-orange tomato-onion sauce (zero polka dots)
  const [rajmaSauceMap, rajmaSauceBump, rajmaSauceRough] = makeTriplet(128, (u, v, _x, _y, i, c, b, rOut) => {
    const chunk = fbm2D(u, v, 8, 3, 307);
    const pulp = fbm2D(u, v, 18, 2, 313);
    const grain = fbm2D(u, v, 32, 2, 331);
    const onion = smoothstep(0.73, 0.88, pulp);
    const tomatoChunk = smoothstep(0.58, 0.82, grain);
    let r = mix(132, 176, chunk);
    let g = mix(40, 66, chunk);
    let bCol = mix(16, 26, chunk);
    r = mix(mix(r, 186, tomatoChunk * 0.28), 198, onion * 0.42);
    g = mix(mix(g, 62, tomatoChunk * 0.25), 128, onion * 0.42);
    bCol = mix(mix(bCol, 24, tomatoChunk * 0.22), 64, onion * 0.38);
    if (pulp < 0.24) {
      const sp = Math.min(0.55, (0.24 - pulp) * 2.8);
      r = mix(r, 82, sp);
      g = mix(g, 28, sp);
      bCol = mix(bCol, 14, sp);
    }
    c[i] = clampB(r);
    c[i + 1] = clampB(g);
    c[i + 2] = clampB(bCol);
    c[i + 3] = 255;
    const bv = clampB((0.24 + chunk * 0.42 + pulp * 0.24 + grain * 0.1) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
    const rv = clampB(mix(0.74, 0.48, chunk) * 255);
    rOut[i] = rOut[i + 1] = rOut[i + 2] = rv;
    rOut[i + 3] = 255;
  });

  const [castIronMap, castIronBump] = makePair(128, (u, v, _x, _y, i, c, b) => {
    const pebble = fbm2D(u, v, 32, 2, 401);
    const val = mix(28, 48, pebble * 0.55 + fbm2D(u, v, 6, 2, 409) * 0.45);
    c[i] = clampB(val);
    c[i + 1] = clampB(val * 0.98);
    c[i + 2] = clampB(val * 1.02);
    c[i + 3] = 255;
    const bv = clampB((0.25 + pebble * 0.75) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
  });

  const [eggshellMap, eggshellBump] = makePair(96, (u, v, x, y, i, c, b) => {
    const tone = fbm2D(u, v, 8, 2, 601);
    const freck = hash2(x, y, 613) > 0.975 ? 1 : 0;
    c[i] = clampB(mix(204, 224, tone) - freck * 46);
    c[i + 1] = clampB(mix(154, 178, tone) - freck * 44);
    c[i + 2] = clampB(mix(118, 140, tone) - freck * 38);
    c[i + 3] = 255;
    const bv = clampB((0.45 + tone * 0.4) * 255);
    b[i] = b[i + 1] = b[i + 2] = bv;
    b[i + 3] = 255;
  });

  const all = [rajmaSauceMap, rajmaSauceBump, rajmaSauceRough, castIronMap, castIronBump, eggshellMap, eggshellBump];
  return {
    rajmaSauceMap, rajmaSauceBump, rajmaSauceRough, castIronMap, castIronBump, eggshellMap, eggshellBump,
    dispose() { for (const t of all) t.dispose(); },
  };
}
