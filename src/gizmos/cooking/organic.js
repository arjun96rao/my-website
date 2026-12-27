// Shared helpers for shapes that should look grown, rolled or poured rather than modelled.
import { BufferAttribute, BufferGeometry, MeshPhysicalMaterial } from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = (() => {
  const r = rng(77), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  return Uint8Array.from({ length: 512 }, (_, i) => p[i & 255]);
})();
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => {
  const u = (h & 15) < 8 ? x : y, v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
export function noise(x, y = 0, z = 0) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const X = fx & 255, Y = fy & 255, Z = fz & 255;
  x -= fx; y -= fy; z -= fz;
  const u = fade(x), v = fade(y), w = fade(z), P = PERM;
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(
    lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v),
    w,
  );
}
export function fbm(x, y, z = 0, octaves = 4) {
  let v = 0, a = 0.55;
  for (let i = 0; i < octaves; i++) { v += a * noise(x, y, z); x = x * 2.03 + 5.1; y = y * 2.03 + 1.7; z = z * 2.03 + 3.3; a *= 0.5; }
  return v;
}
// Noise around a closed outline.
export const around = (a, freq, seed) => noise(Math.cos(a) * freq + seed, Math.sin(a) * freq + seed * 1.7, seed * 0.31);

// Skin a grid of rows x cols points. `at(row, col, out)` writes [x, y, z].
// With a span, uv is the view from above, turned by `turn` so that one texture can serve several layers.
export function skin(rows, cols, at, { wrap = true, flip = false, span = 0, turn = 0 } = {}) {
  const c = Math.cos(turn) / (2 * span), s = Math.sin(turn) / (2 * span);
  const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), out = [0, 0, 0];
  for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < cols; j++, k++) {
    at(i, j, out);
    pos[k * 3] = out[0]; pos[k * 3 + 1] = out[1]; pos[k * 3 + 2] = out[2];
    uv[k * 2] = span ? out[0] * c + out[2] * s + 0.5 : j / (cols - 1);
    uv[k * 2 + 1] = span ? out[0] * s - out[2] * c + 0.5 : i / (rows - 1);
  }
  const last = wrap ? cols : cols - 1, idx = new (pos.length > 196605 ? Uint32Array : Uint16Array)((rows - 1) * last * 6);
  for (let i = 0, k = 0; i < rows - 1; i++) for (let j = 0; j < last; j++, k += 6) {
    const a = i * cols + j, b = i * cols + ((j + 1) % cols), over = a + cols, d = b + cols;
    idx[k] = a; idx[k + 3] = b;
    if (flip) { idx[k + 1] = over; idx[k + 2] = b; idx[k + 4] = over; idx[k + 5] = d; } else { idx[k + 1] = b; idx[k + 2] = over; idx[k + 4] = d; idx[k + 5] = over; }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

// A surface of revolution whose profile may change with the angle. `at(row, angle, out)` writes [radius, y].
export function revolve(rows, cols, at, span = 0, turn = 0) {
  const p = [0, 0];
  return skin(rows, cols, (i, j, out) => {
    const a = (j / cols) * TAU;
    at(i, a, p);
    out[0] = Math.cos(a) * p[0]; out[1] = p[1]; out[2] = Math.sin(a) * p[0];
  }, { span, turn });
}

// A tapered tube along a curve. `centre(t, out)` writes the spine, `radius(t, angle)` its thickness.
export function tube(rows, cols, centre, radius) {
  const c = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  return skin(rows, cols, (i, j, out) => {
    const t = i / (rows - 1), ang = (j / cols) * TAU;
    centre(t, c); centre(Math.max(0, t - 0.01), a); centre(Math.min(1, t + 0.01), b);
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // side = d x up, lift = side x d
    let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
    const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy, r = radius(t, ang);
    const co = Math.cos(ang) * r, si = Math.sin(ang) * r;
    out[0] = c[0] + sx * co + ux * si; out[1] = c[1] + uy * si; out[2] = c[2] + sz * co + uz * si;
  }, { flip: true });
}

// MeshPhysicalMaterial with small GLSL additions. Varyings on offer in every snippet:
// vObj (the shape's own space), vSet (after instancing), vFacing (own-space normal).
export function material(params, { uniforms = {}, vertPars = '', vert = '', fragPars = '', color = '', normal = '', glow = '' } = {}) {
  const { bakedRoughness, ...rest } = params;
  const m = new MeshPhysicalMaterial(rest);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const vary = 'varying vec3 vObj; varying vec3 vSet; varying vec3 vFacing;\n';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vary}${vertPars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position; vFacing = normal;\n${vert}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 setPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          setPos = instanceMatrix * setPos;
        #endif
        vSet = setPos.xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform mat3 normalMatrix;\n${vary}${fragPars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough = roughness;
        ${bakedRoughness ? 'rough = diffuseColor.a * roughness; diffuseColor.a = opacity;' : ''}
        ${color}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`);
  };
  const key = [bakedRoughness, vertPars, vert, fragPars, color, normal, glow].join('|');
  m.customProgramCacheKey = () => key;
  return m;
}

// Three-way projected grain, for shapes with no useful uv.
export const GRAIN = /* glsl */ `
uniform sampler2D uGrain;
vec4 grainAt(vec3 p, vec3 n) {
  vec3 w = abs(n); w = w * w; w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(uGrain, p.zy) * w.x + texture2D(uGrain, p.xz) * w.y + texture2D(uGrain, p.xy) * w.z;
}
`;
