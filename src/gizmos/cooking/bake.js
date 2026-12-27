// Procedural textures, baked once on the GPU into mipmapped targets.
// Every surface is one GLSL function: position on the dish in, color, roughness and height out.
import {
  GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera,
  PlaneGeometry, RawShaderMaterial, RepeatWrapping, ClampToEdgeWrapping, SRGBColorSpace, WebGLRenderTarget,
} from 'three';

const NOISE = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;

uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 h3(ivec2 c, int s) { return vec3(pcg(uvec3(c.x + 32768, c.y + 32768, s))) * (1.0 / 4294967295.0); }
vec2 g2(ivec2 c, int s) { float a = h3(c, s).x * 6.2831853; return vec2(cos(a), sin(a)); }
ivec2 wrap(ivec2 c, int per) { return per > 0 ? ((c % per) + per) % per : c; }
float gn(vec2 p, int s, int per) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(g2(wrap(i, per), s), f);
  float b = dot(g2(wrap(i + ivec2(1, 0), per), s), f - vec2(1.0, 0.0));
  float c = dot(g2(wrap(i + ivec2(0, 1), per), s), f - vec2(0.0, 1.0));
  float d = dot(g2(wrap(i + ivec2(1, 1), per), s), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.5;
}
float fbm(vec2 p, int oct) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < oct; i++) { v += a * gn(p, 11 + i, 0); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; }
  return v;
}
float fbmTile(vec2 p, int per, int oct, int s) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < oct; i++) { v += a * gn(p, s + i, per); p *= 2.0; per *= 2; a *= 0.5; }
  return v;
}
// x: distance to the nearest scattered point, yz: that point's own random numbers.
vec3 scatter(vec2 p, int s) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec3 best = vec3(9.0, 0.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 r = h3(i + ivec2(x, y), s);
    float d = length(vec2(x, y) + r.xy - f);
    if (d < best.x) best = vec3(d, r.z, fract(r.z * 17.31));
  }
  return best;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const ROTI = /* glsl */ `
uniform vec4 uBlisters[48];
uniform float uSeed;
void surf(vec2 p, out vec3 col, out float rough, out float h) {
  vec2 q = p + uSeed;
  float broad = fbm(q * 1.7, 4), mid = fbm(q * 6.0 + 3.0, 4), fine = fbm(q * 26.0, 3);
  col = mix(vec3(0.80, 0.585, 0.315), vec3(0.60, 0.355, 0.145), smoothstep(-0.45, 0.6, broad + mid * 0.35));
  col = mix(col, vec3(0.88, 0.74, 0.52), 0.55 * smoothstep(0.08, 0.5, fbm(q * 3.1 + 9.0, 4)));
  vec3 bran = scatter(q * 21.0, 5);
  col = mix(col, vec3(0.30, 0.15, 0.06), 0.55 * step(0.45, bran.y) * smoothstep(0.24, 0.10, bran.x));
  h = mid * 0.007 + fine * 0.0022;

  // Small toasted freckles where the dough touched the pan.
  vec3 f = scatter(q * 5.2 + vec2(mid, fine) * 0.35, 9);
  float fr = step(0.42, f.y) * smoothstep(0.12 + 0.24 * f.z, 0.02, f.x + fine * 0.14);
  col = mix(col, vec3(0.36, 0.155, 0.045), fr * 0.8);

  float toast = 0.0, burnt = 0.0;
  for (int i = 0; i < 48; i++) {
    vec4 b = uBlisters[i];
    if (b.z <= 0.0) continue;
    vec2 e = p - b.xy;
    float d = (length(e) + mid * 0.05 + fine * 0.012) / b.z;
    toast = max(toast, smoothstep(1.35, 0.55, d) * (0.45 + 0.55 * b.w));
    burnt = max(burnt, smoothstep(0.92, 0.28, d + fine * 0.5 + (1.0 - b.w) * 0.55));
    h += 0.008 * b.w * smoothstep(0.7, 0.2, d) * fine * 2.0;
  }
  toast = max(toast, 0.75 * smoothstep(1.30, 1.50, length(p) + mid * 0.22 + fine * 0.05));
  col = mix(col, vec3(0.44, 0.205, 0.062), toast * 0.86);
  col = mix(col, vec3(0.060, 0.028, 0.014), burnt * 0.93);
  rough = mix(0.78, 0.55, toast);
}
`;

export const MASALA = /* glsl */ `
uniform float uSeed;
void surf(vec2 p, out vec3 col, out float rough, out float h) {
  vec2 q = p + uSeed;
  vec2 w = q + 0.30 * vec2(fbm(q * 1.5, 3), fbm(q * 1.5 + 7.0, 3));
  float swirl = fbm(rot(0.6) * w * vec2(1.8, 5.2), 4);
  float body = fbm(w * 3.0 + 4.0, 4), grit = fbm(q * 24.0, 3);
  col = mix(vec3(0.42, 0.066, 0.010), vec3(0.68, 0.165, 0.026), smoothstep(-0.4, 0.5, body + grit * 0.25));
  col = mix(col, vec3(0.88, 0.50, 0.21), 0.85 * smoothstep(0.20, 0.50, swirl));
  rough = 0.30 + grit * 0.10;
  h = body * 0.012 + swirl * 0.010 + grit * 0.0022;
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? 6.5 : 15.0;
    vec3 o = scatter(w * s, 21 + i);
    float m = step(0.52, o.y) * smoothstep(0.10 + 0.22 * o.z, 0.05 + 0.20 * o.z, o.x);
    col = mix(col, vec3(0.50, 0.050, 0.003), m * 0.78);
    rough = mix(rough, 0.09, m);
    h += m * 0.0035;
  }
  vec3 k = scatter(rot(1.0) * q * vec2(13.0, 21.0), 31);
  col = mix(col, vec3(0.085, 0.060, 0.012), 0.85 * step(0.72, k.y) * smoothstep(0.17, 0.09, k.x + grit * 0.1));
}
`;

export const TOMATO = /* glsl */ `
uniform float uSeed;
void surf(vec2 p, out vec3 col, out float rough, out float h) {
  vec2 q = p + uSeed;
  vec2 w = q + 0.22 * vec2(fbm(q * 2.0, 3), fbm(q * 2.0 + 5.0, 3));
  float body = fbm(w * 3.4, 5), grit = fbm(q * 22.0, 3), mid = fbm(q * 8.0 + 2.0, 3);
  col = mix(vec3(0.30, 0.030, 0.006), vec3(0.58, 0.088, 0.013), smoothstep(-0.45, 0.5, body + grit * 0.3));
  rough = 0.25 + grit * 0.10;
  h = body * 0.022 + mid * 0.009 + grit * 0.003;
  // Collapsed tomato.
  vec3 t = scatter(w * 3.6 + mid * 0.2, 41);
  float tm = step(0.35, t.y) * smoothstep(0.40, 0.22, t.x + mid * 0.12);
  col = mix(col, vec3(0.66, 0.062, 0.012), tm * 0.75);
  h += tm * 0.012;
  // Soft onion.
  vec3 o = scatter(rot(0.9) * w * vec2(6.0, 14.0) + mid * 0.5, 47);
  float om = step(0.62, o.y) * smoothstep(0.34, 0.20, o.x);
  col = mix(col, vec3(0.74, 0.27, 0.070), om * 0.62);
  h += om * 0.007;
  // Chili oil.
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? 4.6 : 13.0;
    vec3 g = scatter(q * s + mid * 0.25, 51 + i);
    float m = step(0.5, g.y) * smoothstep(0.14 + 0.22 * g.z, 0.09 + 0.20 * g.z, g.x);
    col = mix(col, vec3(0.72, 0.135, 0.004), m * 0.62);
    rough = mix(rough, 0.06, m);
    h = mix(h, h * 0.6 + 0.008, m);
  }
  vec3 k = scatter(q * 17.0, 61);
  col = mix(col, vec3(0.05, 0.018, 0.008), 0.8 * step(0.74, k.y) * smoothstep(0.17, 0.10, k.x));
}
`;

// One program per surface: the first pass writes colour and roughness, the second packs height into two bytes.
const SURFACE_MAIN = /* glsl */ `
uniform float uSpan;
uniform bool uHeight;
void main() {
  vec3 c; float r, h;
  surf((vUv * 2.0 - 1.0) * uSpan, c, r, h);
  float k = clamp((h + 0.1) * 5.0, 0.0, 1.0) * 255.0;
  outColor = uHeight ? vec4(floor(k) / 255.0, fract(k), 0.0, 1.0) : vec4(clamp(c, 0.0, 1.0), clamp(r, 0.04, 1.0));
}`;
const NORMAL_MAIN = /* glsl */ `
precision highp float;
uniform sampler2D uSource;
uniform float uSpan;
in vec2 vUv;
out vec4 outColor;
float hAt(ivec2 o) {
  ivec2 size = textureSize(uSource, 0);
  vec2 t = texelFetch(uSource, clamp(ivec2(vUv * vec2(size)) + o, ivec2(0), size - 1), 0).rg;
  return (t.r + t.g / 255.0) / 5.0;
}
void main() {
  float e = 4.0 * uSpan / float(textureSize(uSource, 0).x);
  float dx = hAt(ivec2(1, 0)) - hAt(ivec2(-1, 0)), dy = hAt(ivec2(0, 1)) - hAt(ivec2(0, -1));
  outColor = vec4(normalize(vec3(-dx, -dy, e)) * 0.5 + 0.5, 1.0);
}`;
// Tileable: rg fine and coarse fbm, b spots, a very fine grain.
const GRAIN_MAIN = /* glsl */ `
void main() {
  float a = fbmTile(vUv * 6.0, 6, 5, 70), b = fbmTile(vUv * 14.0 + 0.3, 14, 4, 80);
  float c = fbmTile(vUv * 40.0, 40, 3, 90), d = fbmTile(vUv * 3.0, 3, 5, 99);
  outColor = vec4(a, b, c, d) * 0.62 + 0.5;
}`;

export function createBaker(renderer) {
  const quad = new Mesh(new PlaneGeometry(2, 2));
  const cam = new OrthographicCamera();
  const programs = new Map();
  const surfaceCode = (code) => NOISE + code + SURFACE_MAIN;

  function program(frag) {
    if (!programs.has(frag)) {
      programs.set(frag, new RawShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, blending: NoBlending,
        uniforms: Object.fromEntries(['uSpan', 'uHeight', 'uSeed', 'uBlisters', 'uSource'].map((k) => [k, { value: null }])),
      }));
    }
    return programs.get(frag);
  }
  function compile(frag) { quad.material = program(frag); return renderer.compileAsync(quad, cam); }

  function run(size, frag, values, { srgb, tile, raw } = {}) {
    const target = new WebGLRenderTarget(size, size, {
      depthBuffer: false, generateMipmaps: !raw, anisotropy: raw ? 1 : 4,
      minFilter: raw ? NearestFilter : LinearMipmapLinearFilter, magFilter: raw ? NearestFilter : LinearFilter,
      colorSpace: srgb ? SRGBColorSpace : NoColorSpace,
      wrapS: tile ? RepeatWrapping : ClampToEdgeWrapping, wrapT: tile ? RepeatWrapping : ClampToEdgeWrapping,
    });
    quad.material = program(frag);
    for (const k in values) quad.material.uniforms[k].value = values[k];
    renderer.setRenderTarget(target);
    renderer.render(quad, cam);
    renderer.setRenderTarget(null);
    return target;
  }

  return {
    // Compiles off the main thread what `surface` will soon need.
    warm: (...codes) => Promise.all([NORMAL_MAIN, ...codes.map(surfaceCode)].map(compile)),
    // uv covers x and -z from -span to +span.
    surface(code, { size, span, uniforms = {} }) {
      const frag = surfaceCode(code);
      const color = run(size, frag, { ...uniforms, uSpan: span, uHeight: false }, { srgb: true });
      const height = run(size, frag, { ...uniforms, uSpan: span, uHeight: true }, { raw: true });
      const normal = run(size, NORMAL_MAIN, { uSpan: span, uSource: height.texture });
      height.dispose();
      return { map: color.texture, normalMap: normal.texture, dispose() { color.dispose(); normal.dispose(); } };
    },
    async grain(size) {
      await compile(NOISE + GRAIN_MAIN);
      const t = run(size, NOISE + GRAIN_MAIN, {}, { tile: true });
      return { texture: t.texture, dispose: () => t.dispose() };
    },
    dispose() { quad.geometry.dispose(); programs.forEach((m) => m.dispose()); },
  };
}
