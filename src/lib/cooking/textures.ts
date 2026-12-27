import {
  CanvasTexture,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

/** Fast deterministic PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Seamless tileable 2D value noise over period `p` */
function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const gx = ((x % period) + period) % period;
  const gy = ((y % period) + period) % period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const fx = smoothstep(gx - x0);
  const fy = smoothstep(gy - y0);

  const v00 = hash2(x0, y0, seed);
  const v10 = hash2(x1, y0, seed);
  const v01 = hash2(x0, y1, seed);
  const v11 = hash2(x1, y1, seed);

  const vx0 = v00 + (v10 - v00) * fx;
  const vx1 = v01 + (v11 - v01) * fx;
  return vx0 + (vx1 - vx0) * fy;
}

/** Tileable FBM noise in [0, 1] */
export function fbm2D(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
): number {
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

/** Tileable cellular / Worley distance (nearest cell center distance in [0, ~0.8]) */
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
      const px = ix + dx + hash2(cx, cy, seed);
      const py = iy + dy + hash2(cx, cy, seed + 97);
      const ddx = gx - px;
      const ddy = gy - py;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.sqrt(minD2);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat = true,
): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.wrapS = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  if (isColor) {
    tex.colorSpace = SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface TextureBundle {
  rotiMap: CanvasTexture;
  rotiBump: CanvasTexture;
  rotiRough: CanvasTexture;
  makhaniMap: CanvasTexture;
  makhaniBump: CanvasTexture;
  makhaniRough: CanvasTexture;
  paneerFreshMap: CanvasTexture;
  paneerBroiledMap: CanvasTexture;
  paneerBump: CanvasTexture;
  rajmaSauceMap: CanvasTexture;
  rajmaSauceBump: CanvasTexture;
  rajmaSauceRough: CanvasTexture;
  castIronMap: CanvasTexture;
  castIronBump: CanvasTexture;
  ceramicMap: CanvasTexture;
  ceramicBump: CanvasTexture;
  eggshellMap: CanvasTexture;
  eggshellBump: CanvasTexture;
  shadowMap: CanvasTexture;
  steamMap: CanvasTexture;
  dispose(): void;
}

/** Bake all procedural textures once for crisp 60fps rendering */
export function createTextureBundle(): TextureBundle {
  const all: CanvasTexture[] = [];
  const track = (t: CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. Blistered Whole-Wheat Roti (256x256)
  const rotiSize = 256;
  const [rotiC, rotiCtx] = makeCanvas(rotiSize);
  const [rotiBC, rotiBCtx] = makeCanvas(rotiSize);
  const [rotiRC, rotiRCtx] = makeCanvas(rotiSize);
  const rotiImg = rotiCtx.createImageData(rotiSize, rotiSize);
  const rotiBImg = rotiBCtx.createImageData(rotiSize, rotiSize);
  const rotiRImg = rotiRCtx.createImageData(rotiSize, rotiSize);

  for (let y = 0; y < rotiSize; y++) {
    const v = y / rotiSize;
    for (let x = 0; x < rotiSize; x++) {
      const u = x / rotiSize;
      const idx = (y * rotiSize + x) * 4;

      // Dough warmth & subtle flour dusting
      const baseN = fbm2D(u, v, 6, 4, 11);
      const bran = fbm2D(u, v, 28, 2, 23);
      // Organic puffed char blisters (Worley spots modulated by FBM)
      const w1 = worley2D(u, v, 7, 37);
      const w2 = worley2D(u, v, 13, 53);
      const puffMask = smoothRange(0.36, 0.06, w1 + (baseN - 0.5) * 0.16);
      const charCore = smoothRange(0.24, 0.04, w1 + (baseN - 0.5) * 0.12);
      const smallSpeck = smoothRange(0.18, 0.03, w2 + (baseN - 0.5) * 0.08);
      const charAmt = Math.min(1, charCore * 0.92 + smallSpeck * 0.55);

      // Whole-wheat atta dough palette: warm golden-tan to pale puffed ring to mahogany char
      let r = mix(196, 232, baseN);
      let g = mix(150, 194, baseN);
      let b = mix(98, 134, baseN);

      // Puffed lighter golden halo around blisters
      const halo = Math.max(0, puffMask - charAmt * 0.8);
      r = mix(r, 238, halo * 0.45);
      g = mix(g, 206, halo * 0.45);
      b = mix(b, 148, halo * 0.35);

      // Whole-wheat bran speckles
      if (bran > 0.72) {
        const s = (bran - 0.72) * 2.2;
        r = mix(r, 128, s * 0.55);
        g = mix(g, 88, s * 0.55);
        b = mix(b, 50, s * 0.55);
      }

      // Rich toasted brown -> deep char blisters
      const toast = smoothRange(0.05, 0.55, charAmt);
      const deepChar = smoothRange(0.55, 0.96, charAmt);
      r = mix(r, 132, toast * 0.85);
      g = mix(g, 70, toast * 0.85);
      b = mix(b, 30, toast * 0.85);

      r = mix(r, 42, deepChar * 0.9);
      g = mix(g, 22, deepChar * 0.9);
      b = mix(b, 12, deepChar * 0.9);

      // Subtle brushed-ghee sheen pockets
      const ghee = smoothRange(0.56, 0.82, fbm2D(u, v, 5, 3, 71));
      r = mix(r, r * 0.94 + 12, ghee * 0.28);
      g = mix(g, g * 0.9 + 6, ghee * 0.28);

      rotiImg.data[idx] = clampByte(r);
      rotiImg.data[idx + 1] = clampByte(g);
      rotiImg.data[idx + 2] = clampByte(b);
      rotiImg.data[idx + 3] = 255;

      const bump = clampByte((0.45 + puffMask * 0.42 + (baseN - 0.5) * 0.22 - deepChar * 0.08) * 255);
      rotiBImg.data[idx] = bump;
      rotiBImg.data[idx + 1] = bump;
      rotiBImg.data[idx + 2] = bump;
      rotiBImg.data[idx + 3] = 255;

      // Matte floury dough, shinier ghee pockets, dry matte char
      const rough = clampByte(mix(0.84, 0.42, ghee * (1 - deepChar * 0.8)) * 255);
      rotiRImg.data[idx] = rough;
      rotiRImg.data[idx + 1] = rough;
      rotiRImg.data[idx + 2] = rough;
      rotiRImg.data[idx + 3] = 255;
    }
  }
  rotiCtx.putImageData(rotiImg, 0, 0);
  rotiBCtx.putImageData(rotiBImg, 0, 0);
  rotiRCtx.putImageData(rotiRImg, 0, 0);

  // 2. Velvety Paneer Butter Masala (Makhani) Sauce (256x256)
  const [makC, makCtx] = makeCanvas(256);
  const [makBC, makBCtx] = makeCanvas(256);
  const [makRC, makRCtx] = makeCanvas(256);
  const makImg = makCtx.createImageData(256, 256);
  const makBImg = makBCtx.createImageData(256, 256);
  const makRImg = makRCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const idx = (y * 256 + x) * 4;

      const swirl = fbm2D(u + fbm2D(u, v, 4, 2, 101) * 0.14, v + fbm2D(u, v, 4, 2, 107) * 0.14, 5, 4, 113);
      const oilCell = worley2D(u, v, 14, 127);
      const oilDrop = smoothRange(0.22, 0.06, oilCell);
      const creamSwirl = smoothRange(0.68, 0.86, swirl);
      const methi = fbm2D(u, v, 32, 2, 139);

      // Rich spiced tomato-butter-kashmiri-chili makhani (deep appetizing orange-crimson)
      let r = mix(154, 206, swirl);
      let g = mix(38, 76, swirl);
      let b = mix(12, 22, swirl);

      // Creamy butter ribbons
      r = mix(r, 226, creamSwirl * 0.42);
      g = mix(g, 118, creamSwirl * 0.42);
      b = mix(b, 48, creamSwirl * 0.36);

      // Glistening golden-red butter/ghee oil droplets
      r = mix(r, 232, oilDrop * 0.55);
      g = mix(g, 98, oilDrop * 0.48);
      b = mix(b, 16, oilDrop * 0.38);

      // Tiny kasuri methi & roasted spice flecks
      if (methi > 0.81) {
        const m = (methi - 0.81) * 4.5;
        r = mix(r, 52, Math.min(0.75, m));
        g = mix(g, 64, Math.min(0.75, m));
        b = mix(b, 26, Math.min(0.75, m));
      }

      makImg.data[idx] = clampByte(r);
      makImg.data[idx + 1] = clampByte(g);
      makImg.data[idx + 2] = clampByte(b);
      makImg.data[idx + 3] = 255;

      const bump = clampByte((0.42 + swirl * 0.36 + oilDrop * 0.2) * 255);
      makBImg.data[idx] = bump;
      makBImg.data[idx + 1] = bump;
      makBImg.data[idx + 2] = bump;
      makBImg.data[idx + 3] = 255;

      // Glossy butter-emulsion sauce, ultra-glossy oil drops
      const rough = clampByte(mix(0.32, 0.1, oilDrop) * 255);
      makRImg.data[idx] = rough;
      makRImg.data[idx + 1] = rough;
      makRImg.data[idx + 2] = rough;
      makRImg.data[idx + 3] = 255;
    }
  }
  makCtx.putImageData(makImg, 0, 0);
  makBCtx.putImageData(makBImg, 0, 0);
  makRCtx.putImageData(makRImg, 0, 0);

  // 3. Shredded Paneer Gratin (Fresh + Broiled + Bump) (256x256)
  const [panFC, panFCtx] = makeCanvas(256);
  const [panBC, panBCtx] = makeCanvas(256);
  const [panHC, panHCtx] = makeCanvas(256);
  const panFImg = panFCtx.createImageData(256, 256);
  const panBImg = panBCtx.createImageData(256, 256);
  const panHImg = panHCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const idx = (y * 256 + x) * 4;

      const curd = fbm2D(u, v, 10, 4, 211);
      const fine = fbm2D(u, v, 24, 2, 223);
      const blister = smoothRange(0.28, 0.05, worley2D(u, v, 9, 229) + (curd - 0.5) * 0.14);

      // Fresh creamy airy paneer (warm ricotta-ivory, never chalk white)
      const fr = mix(234, 248, curd * 0.75 + fine * 0.25);
      const fg = mix(220, 239, curd * 0.75 + fine * 0.25);
      const fb = mix(194, 218, curd * 0.75 + fine * 0.25);
      panFImg.data[idx] = clampByte(fr);
      panFImg.data[idx + 1] = clampByte(fg);
      panFImg.data[idx + 2] = clampByte(fb);
      panFImg.data[idx + 3] = 255;

      // Broiled golden Maillard crust + deep mahogany char blisters
      let br = mix(222, 188, curd);
      let bg = mix(146, 98, curd);
      let bb = mix(54, 24, curd);

      const gold = smoothRange(0.12, 0.6, blister * 0.85 + curd * 0.35);
      const dark = smoothRange(0.48, 0.92, blister);
      br = mix(br, 162, gold * 0.72);
      bg = mix(bg, 76, gold * 0.8);
      bb = mix(bb, 16, gold * 0.88);

      br = mix(br, 58, dark * 0.92);
      bg = mix(bg, 22, dark * 0.92);
      bb = mix(bb, 8, dark * 0.92);

      panBImg.data[idx] = clampByte(br);
      panBImg.data[idx + 1] = clampByte(bg);
      panBImg.data[idx + 2] = clampByte(bb);
      panBImg.data[idx + 3] = 255;

      const bump = clampByte((0.35 + curd * 0.38 + fine * 0.16 + blister * 0.24) * 255);
      panHImg.data[idx] = bump;
      panHImg.data[idx + 1] = bump;
      panHImg.data[idx + 2] = bump;
      panHImg.data[idx + 3] = 255;
    }
  }
  panFCtx.putImageData(panFImg, 0, 0);
  panBCtx.putImageData(panBImg, 0, 0);
  panHCtx.putImageData(panHImg, 0, 0);

  // 4. Spiced Rajma Tomato-Onion Shakshuka Sauce (256x256)
  const [rajC, rajCtx] = makeCanvas(256);
  const [rajBC, rajBCtx] = makeCanvas(256);
  const [rajRC, rajRCtx] = makeCanvas(256);
  const rajImg = rajCtx.createImageData(256, 256);
  const rajBImg = rajBCtx.createImageData(256, 256);
  const rajRImg = rajRCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const idx = (y * 256 + x) * 4;

      const chunk = fbm2D(u, v, 8, 4, 307);
      const pulp = fbm2D(u, v, 18, 3, 313);
      const oilRing = smoothRange(0.24, 0.05, worley2D(u, v, 11, 331) + (chunk - 0.5) * 0.12);
      const onion = smoothRange(0.76, 0.89, pulp);

      // Deeper roasted crimson-rust spiced rajma tomato-onion base
      let r = mix(98, 154, chunk);
      let g = mix(20, 44, chunk);
      let b = mix(9, 16, chunk);

      // Caramelized onion & garlic slivers
      r = mix(r, 174, onion * 0.48);
      g = mix(g, 92, onion * 0.48);
      b = mix(b, 38, onion * 0.4);

      // Fiery chili-ghee tadka sheen pools
      r = mix(r, 208, oilRing * 0.65);
      g = mix(g, 52, oilRing * 0.5);
      b = mix(b, 10, oilRing * 0.4);

      // Spice speckles
      if (pulp < 0.22) {
        const sp = (0.22 - pulp) * 3.2;
        r = mix(r, 56, Math.min(0.65, sp));
        g = mix(g, 20, Math.min(0.65, sp));
        b = mix(b, 10, Math.min(0.65, sp));
      }

      rajImg.data[idx] = clampByte(r);
      rajImg.data[idx + 1] = clampByte(g);
      rajImg.data[idx + 2] = clampByte(b);
      rajImg.data[idx + 3] = 255;

      const bump = clampByte((0.32 + chunk * 0.42 + pulp * 0.26) * 255);
      rajBImg.data[idx] = bump;
      rajBImg.data[idx + 1] = bump;
      rajBImg.data[idx + 2] = bump;
      rajBImg.data[idx + 3] = 255;

      const rough = clampByte(mix(0.36, 0.1, oilRing) * 255);
      rajRImg.data[idx] = rough;
      rajRImg.data[idx + 1] = rough;
      rajRImg.data[idx + 2] = rough;
      rajRImg.data[idx + 3] = 255;
    }
  }
  rajCtx.putImageData(rajImg, 0, 0);
  rajBCtx.putImageData(rajBImg, 0, 0);
  rajRCtx.putImageData(rajRImg, 0, 0);

  // 5. Seasoned Cast Iron (256x256)
  const [ciC, ciCtx] = makeCanvas(256);
  const [ciBC, ciBCtx] = makeCanvas(256);
  const ciImg = ciCtx.createImageData(256, 256);
  const ciBImg = ciBCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const idx = (y * 256 + x) * 4;
      const pebble = fbm2D(u, v, 36, 3, 401);
      const season = fbm2D(u, v, 6, 3, 409);
      const val = mix(28, 48, pebble * 0.55 + season * 0.45);
      ciImg.data[idx] = clampByte(val);
      ciImg.data[idx + 1] = clampByte(val * 0.98);
      ciImg.data[idx + 2] = clampByte(val * 1.02);
      ciImg.data[idx + 3] = 255;

      const bVal = clampByte((0.25 + pebble * 0.75) * 255);
      ciBImg.data[idx] = bVal;
      ciBImg.data[idx + 1] = bVal;
      ciBImg.data[idx + 2] = bVal;
      ciBImg.data[idx + 3] = 255;
    }
  }
  ciCtx.putImageData(ciImg, 0, 0);
  ciBCtx.putImageData(ciBImg, 0, 0);

  // 6. Handmade Speckled Stoneware Ceramic (256x256)
  const [cerC, cerCtx] = makeCanvas(256);
  const [cerBC, cerBCtx] = makeCanvas(256);
  const cerImg = cerCtx.createImageData(256, 256);
  const cerBImg = cerBCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const idx = (y * 256 + x) * 4;
      // Handmade warm stoneware oatmeal glaze with subtle ironstone clay speckles
      const glaze = fbm2D(u, v, 5, 3, 503);
      const speck = hash2(x, y, 509);
      let r = mix(214, 232, glaze);
      let g = mix(205, 224, glaze);
      let b = mix(193, 212, glaze);
      if (speck > 0.985) {
        r -= 78;
        g -= 84;
        b -= 92;
      }
      cerImg.data[idx] = clampByte(r);
      cerImg.data[idx + 1] = clampByte(g);
      cerImg.data[idx + 2] = clampByte(b);
      cerImg.data[idx + 3] = 255;

      const bv = clampByte((0.45 + glaze * 0.35) * 255);
      cerBImg.data[idx] = bv;
      cerBImg.data[idx + 1] = bv;
      cerBImg.data[idx + 2] = bv;
      cerBImg.data[idx + 3] = 255;
    }
  }
  cerCtx.putImageData(cerImg, 0, 0);
  cerBCtx.putImageData(cerBImg, 0, 0);

  // 7. Speckled Farm-Brown Eggshell (128x128)
  const [eggC, eggCtx] = makeCanvas(128);
  const [eggBC, eggBCtx] = makeCanvas(128);
  const eggImg = eggCtx.createImageData(128, 128);
  const eggBImg = eggBCtx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 128;
    for (let x = 0; x < 128; x++) {
      const u = x / 128;
      const idx = (y * 128 + x) * 4;
      const tone = fbm2D(u, v, 8, 3, 601);
      const freck = hash2(x, y, 613);
      let r = mix(204, 224, tone);
      let g = mix(154, 178, tone);
      let b = mix(118, 140, tone);
      if (freck > 0.975) {
        r -= 46;
        g -= 44;
        b -= 38;
      }
      eggImg.data[idx] = clampByte(r);
      eggImg.data[idx + 1] = clampByte(g);
      eggImg.data[idx + 2] = clampByte(b);
      eggImg.data[idx + 3] = 255;

      const bv = clampByte((0.45 + tone * 0.4) * 255);
      eggBImg.data[idx] = bv;
      eggBImg.data[idx + 1] = bv;
      eggBImg.data[idx + 2] = bv;
      eggBImg.data[idx + 3] = 255;
    }
  }
  eggCtx.putImageData(eggImg, 0, 0);
  eggBCtx.putImageData(eggBImg, 0, 0);

  // 8. Soft Editorial Tabletop Contact Shadow (128x128)
  const [shC, shCtx] = makeCanvas(128);
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(30, 22, 16, 0.24)');
  grad.addColorStop(0.45, 'rgba(30, 22, 16, 0.11)');
  grad.addColorStop(0.78, 'rgba(30, 22, 16, 0.03)');
  grad.addColorStop(1, 'rgba(30, 22, 16, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);

  // 9. Gentle Wispy Steam Puff (128x128)
  const [stC, stCtx] = makeCanvas(128);
  const stImg = stCtx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 128;
    const dy = (v - 0.5) * 2;
    for (let x = 0; x < 128; x++) {
      const u = x / 128;
      const dx = (u - 0.5) * 2;
      const r2 = dx * dx + dy * dy;
      const falloff = Math.max(0, 1 - r2);
      const wisp = fbm2D(u, v, 3, 3, 709);
      const alpha = falloff * falloff * smoothRange(0.28, 0.82, wisp) * 0.72;
      const idx = (y * 128 + x) * 4;
      stImg.data[idx] = 246;
      stImg.data[idx + 1] = 244;
      stImg.data[idx + 2] = 240;
      stImg.data[idx + 3] = clampByte(alpha * 255);
    }
  }
  stCtx.putImageData(stImg, 0, 0);

  return {
    rotiMap: track(finalizeTexture(rotiC, true)),
    rotiBump: track(finalizeTexture(rotiBC, false)),
    rotiRough: track(finalizeTexture(rotiRC, false)),
    makhaniMap: track(finalizeTexture(makC, true)),
    makhaniBump: track(finalizeTexture(makBC, false)),
    makhaniRough: track(finalizeTexture(makRC, false)),
    paneerFreshMap: track(finalizeTexture(panFC, true)),
    paneerBroiledMap: track(finalizeTexture(panBC, true)),
    paneerBump: track(finalizeTexture(panHC, false)),
    rajmaSauceMap: track(finalizeTexture(rajC, true)),
    rajmaSauceBump: track(finalizeTexture(rajBC, false)),
    rajmaSauceRough: track(finalizeTexture(rajRC, false)),
    castIronMap: track(finalizeTexture(ciC, true)),
    castIronBump: track(finalizeTexture(ciBC, false)),
    ceramicMap: track(finalizeTexture(cerC, true)),
    ceramicBump: track(finalizeTexture(cerBC, false)),
    eggshellMap: track(finalizeTexture(eggC, true)),
    eggshellBump: track(finalizeTexture(eggBC, false)),
    shadowMap: track(finalizeTexture(shC, false, false)),
    steamMap: track(finalizeTexture(stC, true, false)),
    dispose() {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
