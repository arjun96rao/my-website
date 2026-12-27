// A small WebGL2 renderer for one thing: a stack of plastic bricks on white paper.
// - Key light: a real area light, sampled as a disc of shadow maps in one atlas, so shadows
//   sharpen on contact. 25 samples while moving, 64 for the frame that stays on screen.
// - Fill light: analytic. Every pixel solves how much sky each brick hides, with one colored bounce.
import type { Brick } from '../copy/chapters';

export const STUD = 8;
export const PLATE = 3.2;
const STUD_R = 2.4;
const STUD_H = 1.7;
const BEVEL = 0.42;
const ATLAS = 4080; // divides evenly by both sample grids
const REACH = 88; // radius around the sculpture that casts shadows
const CENTER_Y = 40;

type V3 = [number, number, number];

export interface Box {
  min: V3;
  max: V3;
}

export interface Frame {
  moving: boolean;
  width: number;
  height: number;
  viewProj: Float32Array;
  eye: V3;
  azimuth: number;
  lift: Float32Array;
  alpha: Float32Array;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const boxOf = (b: Brick): Box => ({
  min: [b.x * STUD + 0.08, b.y * PLATE + 0.02, b.z * STUD + 0.08],
  max: [(b.x + b.w) * STUD - 0.08, (b.y + b.h) * PLATE - 0.02, (b.z + b.d) * STUD - 0.08],
});

const linear = (hex: string): V3 =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as V3;

// Position (3), normal (3), brick index, stud flag.
function buildMesh(bricks: Brick[]) {
  const v: number[] = [];
  const idx: number[] = [];
  const first: number[] = [];

  bricks.forEach((brick, id) => {
    first.push(idx.length);
    const { min, max } = boxOf(brick);
    const mid = min.map((m, i) => (m + max[i]) / 2);
    const half = min.map((m, i) => (max[i] - m) / 2);

    // Softened box: a cube grid whose outer lines wrap around the edge radius.
    const steps = [0, 1, 2, 3].map((i) => BEVEL * Math.tan((i / 3) * (Math.PI / 4)));
    for (let axis = 0; axis < 3; axis++) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
      const lines = (h: number) => [
        ...[...steps].reverse().map((s) => -(h - BEVEL) - s),
        ...steps.map((s) => h - BEVEL + s),
      ];
      const [la, lb] = [lines(half[a]), lines(half[b])];
      for (const side of [-1, 1]) {
        const start = v.length / 8;
        for (const pa of la) {
          for (const pb of lb) {
            const p = [0, 0, 0];
            p[axis] = side * half[axis];
            p[a] = pa;
            p[b] = pb;
            const core = p.map((c, i) => Math.max(BEVEL - half[i], Math.min(half[i] - BEVEL, c)));
            const n = norm(p.map((c, i) => c - core[i]) as V3);
            v.push(...core.map((c, i) => mid[i] + c + n[i] * BEVEL), ...n, id, 0);
          }
        }
        for (let i = 0; i < 7; i++) {
          for (let j = 0; j < 7; j++) {
            const q = start + i * 8 + j;
            const quad = [q, q + 8, q + 9, q, q + 9, q + 1];
            idx.push(...(side > 0 ? quad : quad.reverse()));
          }
        }
      }
    }

    // Studs: a revolved profile, foot to crown.
    const r = 0.32;
    const profile: number[][] = [[STUD_R, -0.1, 1, 0]];
    for (let i = 0; i <= 3; i++) {
      const t = (i / 3) * (Math.PI / 2);
      profile.push([STUD_R - r + r * Math.cos(t), STUD_H - r + r * Math.sin(t), Math.cos(t), Math.sin(t)]);
    }
    profile.push([0, STUD_H, 0, 1]);
    const seg = 28;
    for (let sx = 0; sx < brick.w; sx++) {
      for (let sz = 0; sz < brick.d; sz++) {
        const cx = (brick.x + sx + 0.5) * STUD;
        const cz = (brick.z + sz + 0.5) * STUD;
        const start = v.length / 8;
        for (const [pr, py, nr, ny] of profile) {
          for (let k = 0; k < seg; k++) {
            const t = (k / seg) * Math.PI * 2;
            const [c, s] = [Math.cos(t), Math.sin(t)];
            v.push(cx + pr * c, max[1] + py, cz + pr * s, nr * c, ny, nr * s, id, 1);
          }
        }
        for (let ring = 0; ring < profile.length - 1; ring++) {
          for (let k = 0; k < seg; k++) {
            const [p, q] = [start + ring * seg + k, start + ring * seg + ((k + 1) % seg)];
            idx.push(p, p + seg, q + seg, p, q + seg, q);
          }
        }
      }
    }
  });
  first.push(idx.length);
  return { vertices: new Float32Array(v), indices: new Uint32Array(idx), first };
}

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aInfo;
uniform mat4 uViewProj;
uniform float uLift[COUNT];
out vec3 vPos;
out vec3 vLocal;
out vec3 vNor;
flat out int vId;
flat out float vStud;
void main() {
  vId = int(aInfo.x);
  vStud = aInfo.y;
  vLocal = aPos;
  vPos = aPos + vec3(0.0, uLift[vId], 0.0);
  vNor = aNor;
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

const PAPER_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform mat4 uViewProj;
out vec3 vPos;
void main() {
  vPos = vec3(aPos.x, 0.0, aPos.y) * PAPER;
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

// Where sample i sits on the face of the light, as a slope away from its center.
const DISC = `
uniform int uGrid;
vec2 disc(int i) {
  float t = float(i) * 2.399963;
  return SPREAD * sqrt((float(i) + 0.5) / float(uGrid * uGrid)) * vec2(cos(t), sin(t));
}`;

const SHADOW_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec2 aInfo;
uniform vec3 uSide, uOver, uKey;
uniform float uLift[COUNT];
uniform float uAlpha[COUNT];
uniform int uIndex;
${DISC}
void main() {
  int id = int(aInfo.x);
  vec3 p = aPos + vec3(0.0, uLift[id] - CENTER_Y, 0.0);
  // A brick that is still fading in only blocks part of the area light.
  float on = uAlpha[id] * float(uGrid * uGrid) > float(uIndex) ? 1.0 : 0.0;
  float depth = dot(uKey, p);
  vec2 at = vec2(dot(uSide, p), dot(uOver, p)) - depth * disc(uIndex);
  gl_Position = vec4(at * on, -depth * on, REACH);
}`;

const SHADOW_FRAGMENT = `#version 300 es
precision lowp float;
void main() {}`;

const LIGHTING = `
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform vec3 uMin[COUNT];
uniform vec3 uMax[COUNT];
uniform vec3 uColor[COUNT];
uniform float uAlpha[COUNT];
uniform vec3 uSide, uOver, uKey;
uniform sampler2DShadow uShadow;
${DISC}

const vec3 SKY = vec3(1.0, 1.0, 1.0);

float edge(vec3 a, vec3 b, vec3 n) {
  vec3 c = cross(a, b);
  float l = length(c);
  if (l < 1e-5) return 0.0;
  return dot(n, c) / l * acos(clamp(dot(a, b), -1.0, 1.0));
}

float quad(vec3 a, vec3 b, vec3 c, vec3 d, vec3 n) {
  return abs(edge(a, b, n) + edge(b, c, n) + edge(c, d, n) + edge(d, a, n));
}

// Cosine-weighted share of the hemisphere around n that a box covers, seen from p.
float covered(vec3 p, vec3 n, vec3 lo, vec3 hi) {
  vec3 a = lo - p, b = hi - p;
  vec3 v0 = normalize(a);
  vec3 v1 = normalize(vec3(b.x, a.y, a.z));
  vec3 v2 = normalize(vec3(a.x, b.y, a.z));
  vec3 v3 = normalize(vec3(b.x, b.y, a.z));
  vec3 v4 = normalize(vec3(a.x, a.y, b.z));
  vec3 v5 = normalize(vec3(b.x, a.y, b.z));
  vec3 v6 = normalize(vec3(a.x, b.y, b.z));
  vec3 v7 = normalize(b);
  float s = 0.0;
  if (a.x > 0.0) s += quad(v0, v2, v6, v4, n);
  if (b.x < 0.0) s += quad(v1, v3, v7, v5, n);
  if (a.y > 0.0) s += quad(v0, v1, v5, v4, n);
  if (b.y < 0.0) s += quad(v2, v3, v7, v6, n);
  if (a.z > 0.0) s += quad(v0, v1, v3, v2, n);
  if (b.z < 0.0) s += quad(v4, v5, v7, v6, n);
  return clamp(s / 6.28318531, 0.0, 1.0);
}

// rgb: light bounced off neighbors. a: share of open sky left.
vec4 ambient(vec3 p, vec3 n, int self) {
  vec3 a = abs(n);
  vec3 axis = a.x > a.y && a.x > a.z ? vec3(1, 0, 0) : a.y > a.z ? vec3(0, 1, 0) : vec3(0, 0, 1);
  vec3 plus = axis * step(0.0, n), minus = axis - plus;
  p += n * 0.02;
  vec3 bounce = vec3(0.0);
  float open = 1.0;
  for (int i = 0; i < COUNT; i++) {
    if (i == self || uAlpha[i] <= 0.0) continue;
    // Keep only the part of the box in front of the surface.
    vec3 lo = mix(uMin[i], max(uMin[i], p + 1e-3), plus);
    vec3 hi = mix(uMax[i], min(uMax[i], p - 1e-3), minus);
    if (any(greaterThanEqual(lo, hi))) continue;
    float c = covered(p, n, lo, hi) * uAlpha[i];
    bounce += open * c * uColor[i];
    open *= 1.0 - c;
  }
  return vec4(bounce, open);
}

float dither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float keyLight(vec3 p, vec3 n) {
  p += n * 0.4;
  p.y -= CENTER_Y;
  float depth = dot(uKey, p) / REACH;
  // Grain hides the steps between samples; the finer grid needs much less of it.
  float grain = (dither(gl_FragCoord.xy) - 0.5) * (uGrid > 5 ? 0.3 : 1.0);
  vec2 at = vec2(dot(uSide, p), dot(uOver, p)) / REACH + grain * vec2(0.006, -0.004);
  float lit = 0.0;
  for (int i = 0; i < uGrid * uGrid; i++) {
    vec2 uv = at - depth * disc(i);
    if (max(abs(uv.x), abs(uv.y)) > 0.985) { lit += 1.0; continue; }
    vec2 cell = vec2(i % uGrid, i / uGrid);
    lit += textureLod(uShadow, vec3((uv * 0.5 + 0.5 + cell) / float(uGrid), 0.5 - depth * 0.5 - 0.0016), 0.0);
  }
  return lit / float(uGrid * uGrid);
}

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;

const FRAGMENT = `#version 300 es
${LIGHTING}
uniform vec3 uEye;
uniform vec3 uSoftbox;
uniform float uPrinted[COUNT];
in vec3 vPos;
in vec3 vLocal;
in vec3 vNor;
flat in int vId;
flat in float vStud;
out vec4 color;
void main() {
  vec3 n = normalize(vNor);
  vec3 v = normalize(uEye - vPos);
  vec3 base = uColor[vId];
  vec4 amb = ambient(vPos, n, vId);
  float open = amb.a;

  // The 3D printed brick keeps its layer lines.
  if (uPrinted[vId] > 0.5) {
    float layer = vLocal.y / 0.64;
    float soft = 1.0 - smoothstep(0.25, 0.7, fwidth(layer));
    float side = 1.0 - smoothstep(0.3, 0.9, abs(n.y));
    float wave = fract(layer) * 2.0 - 1.0;
    n = normalize(n + vec3(0.0, wave * 0.55 * soft * side, 0.0));
    base *= 1.0 - 0.28 * soft * side * smoothstep(0.55, 1.0, abs(wave));
  }

  // Studs nest in soft shade where they meet the top face.
  vec2 cell = (fract(vLocal.xz / STUD) - 0.5) * STUD;
  float near = length(cell) - STUD_R;
  if (vStud > 0.5) {
    open *= mix(0.72, 1.0, smoothstep(0.0, 0.9, n.y));
  } else if (n.y > 0.9) {
    open *= 1.0 - 0.34 * exp(-max(near, 0.0) * 1.3);
  }

  float key = max(dot(n, uKey), 0.0);
  float lit = key > 0.0 ? keyLight(vPos, n) : 0.0;

  vec3 ground = vec3(0.74) * smoothstep(-0.2, 1.0, 0.45 + vPos.y / 60.0);
  // Undersides near the paper sit in their own shade.
  float air = mix(1.0, smoothstep(0.0, 10.0, vPos.y), clamp(-n.y * 2.0, 0.0, 1.0));
  open *= air;
  vec3 sky = mix(ground, SKY, n.y * 0.5 + 0.5);
  vec3 light = sky * open * AMBIENT + amb.rgb * 0.36 + vec3(1.0, 0.985, 0.96) * key * lit * KEY;
  vec3 c = base * light;

  // Satin plastic: a broad overhead softbox plus the key light, both at a grazing-weighted 4%.
  vec3 h = normalize(uKey + v);
  float nv = max(dot(n, v), 0.0);
  float fresnel = 0.04 + 0.5 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n);
  float panel = smoothstep(0.35, 0.95, dot(r, uSoftbox));
  float env = mix(0.35, 0.8, smoothstep(-0.3, 0.8, r.y)) + panel * 1.6;
  float a2 = 0.02;
  float nh = max(dot(n, h), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float gloss = a2 / (3.14159 * d * d) * 0.25;
  c += fresnel * env * open * open + 0.04 * gloss * lit * key * 3.0;

  // Straight response with a soft shoulder, so hues stay rich and whites keep their shape.
  c *= EXPOSURE;
  c = mix(c, 1.0 - 0.3 * exp((0.7 - c) / 0.3), step(0.7, c));
  vec3 s = encode(c);
  s += (dither(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(s, 1.0) * uAlpha[vId];
}`;

const PAPER_FRAGMENT = `#version 300 es
${LIGHTING}
uniform vec2 uSize;
in vec3 vPos;
out vec4 color;
void main() {
  vec3 n = vec3(0.0, 1.0, 0.0);
  // Shade dissolves into the page well before the canvas ends.
  vec2 rim = min(gl_FragCoord.xy, uSize - gl_FragCoord.xy) / uSize.y;
  float mask = smoothstep(0.0, 0.16, rim.x) * smoothstep(0.0, 0.1, rim.y);
  mask *= 1.0 - smoothstep(0.4, 0.9, length(vPos.xz) / PAPER);
  if (mask <= 0.0) discard;
  vec4 amb = ambient(vPos, n, -1);
  float lit = keyLight(vPos, n);
  vec3 e = amb.a * AMBIENT + amb.rgb * 0.36 + uKey.y * lit * KEY;
  vec3 s = encode(e / (AMBIENT + uKey.y * KEY));
  // Drop the faintest shade to clean white, and keep the rest a little lighter than physics.
  s = 1.0 - max(1.0 - s - 0.03, 0.0) * 0.85 * mask;
  s += (dither(gl_FragCoord.xy) - 0.5) / 255.0 * step(s.g, 0.998);
  color = vec4(s, 1.0);
}`;

export function createRenderer(canvas: HTMLCanvasElement, bricks: Brick[]) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) return null;
  const gl = context;
  const count = bricks.length;
  const mesh = buildMesh(bricks);
  const boxes = bricks.map(boxOf);
  const defines = `
#define COUNT ${count}
#define SPREAD 0.115
#define REACH ${REACH}.0
#define CENTER_Y ${CENTER_Y}.0
#define PAPER 150.0
#define STUD ${STUD}.0
#define STUD_R ${STUD_R}
#define AMBIENT 0.62
#define KEY 0.95
#define EXPOSURE 0.8
`;

  // Compilation runs off the main thread where the browser allows it; ready() says when it is done.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  function compile(vs: string, fs: string) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source.replace('#version 300 es', `#version 300 es${defines}`));
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const cache = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name)!;
    };
    return { program, at };
  }
  const solid = compile(VERTEX, FRAGMENT);
  const paper = compile(PAPER_VERTEX, PAPER_FRAGMENT);
  const shadow = compile(SHADOW_VERTEX, SHADOW_FRAGMENT);

  let checked = false;
  function ready() {
    if (checked) return true;
    const programs = [solid, paper, shadow].map((p) => p.program);
    if (parallel && !programs.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
    for (const program of programs) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost()) continue;
      const logs = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s));
      throw new Error(`Brick shader failed: ${gl.getProgramInfoLog(program)} ${logs.join(' ')}`);
    }
    return (checked = true);
  }

  const brickArray = gl.createVertexArray();
  gl.bindVertexArray(brickArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const paperArray = gl.createVertexArray();
  gl.bindVertexArray(paperArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, ATLAS, ATLAS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const atlasBuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, atlasBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, atlas, 0);
  gl.drawBuffers([gl.NONE]);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(1, 1, 1, 1);

  const color = new Float32Array(bricks.flatMap((b) => linear(b.color)));
  const printed = new Float32Array(bricks.map((b) => (b.printed ? 1 : 0)));
  const min = new Float32Array(count * 3);
  const max = new Float32Array(count * 3);

  // Lights turn with the viewer, so the sculpture feels like an object turned by hand.
  const aim = (azimuth: number, elevation: number): V3 => [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  ];

  function draw(f: Frame) {
    const grid = f.moving ? 5 : 8;
    const key = aim(f.azimuth - 1.02, 0.95);
    const side = norm(cross([0, 1, 0], key));
    const over = cross(key, side);
    boxes.forEach((box, i) => {
      min.set([box.min[0], box.min[1] + f.lift[i], box.min[2]], i * 3);
      max.set([box.max[0], box.max[1] + f.lift[i], box.max[2]], i * 3);
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, atlasBuffer);
    gl.useProgram(shadow.program);
    gl.bindVertexArray(brickArray);
    gl.uniform1fv(shadow.at('uLift'), f.lift);
    gl.uniform1fv(shadow.at('uAlpha'), f.alpha);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(shadow.at('uGrid'), grid);
    gl.uniform3fv(shadow.at('uSide'), side);
    gl.uniform3fv(shadow.at('uOver'), over);
    gl.uniform3fv(shadow.at('uKey'), key);
    const tile = Math.floor(ATLAS / grid);
    for (let i = 0; i < grid * grid; i++) {
      gl.viewport((i % grid) * tile, Math.floor(i / grid) * tile, tile, tile);
      gl.uniform1i(shadow.at('uIndex'), i);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, f.width, f.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const { program, at } of [paper, solid]) {
      gl.useProgram(program);
      gl.uniformMatrix4fv(at('uViewProj'), false, f.viewProj);
      gl.uniform3fv(at('uMin'), min);
      gl.uniform3fv(at('uMax'), max);
      gl.uniform3fv(at('uColor'), color);
      gl.uniform1fv(at('uAlpha'), f.alpha);
      gl.uniform1i(at('uGrid'), grid);
      gl.uniform3fv(at('uSide'), side);
      gl.uniform3fv(at('uOver'), over);
      gl.uniform3fv(at('uKey'), key);
    }
    gl.uniform1fv(solid.at('uLift'), f.lift);
    gl.uniform1fv(solid.at('uPrinted'), printed);
    gl.uniform3fv(solid.at('uEye'), f.eye);
    gl.uniform3fv(solid.at('uSoftbox'), aim(f.azimuth + 0.5, 0.9));
    gl.useProgram(paper.program);
    gl.uniform2f(paper.at('uSize'), f.width, f.height);
    gl.bindVertexArray(paperArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(solid.program);
    gl.bindVertexArray(brickArray);
    for (let i = 0; i < count; i++) {
      if (f.alpha[i] <= 0) continue;
      if (f.alpha[i] < 1) gl.enable(gl.BLEND);
      else gl.disable(gl.BLEND);
      gl.drawElements(gl.TRIANGLES, mesh.first[i + 1] - mesh.first[i], gl.UNSIGNED_INT, mesh.first[i] * 4);
    }
    gl.disable(gl.BLEND);
  }

  return {
    ready,
    draw,
    release: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

export type Renderer = NonNullable<ReturnType<typeof createRenderer>>;
