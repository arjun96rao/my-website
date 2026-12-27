// Each frame lights the bricks with 16 samples of an area light. Once everything is still, the next
// few frames move those samples and blend in, so the picture settles into a smooth one.
import type { Brick } from '../copy/chapters';

const STUD = 8;
const PLATE = 3.2;
const STUD_R = 2.4;
const STUD_H = 1.7;
const BEVEL = 0.42;
const GRID = 4; // light samples along each side of the shadow atlas
const TILE = 512;
const REACH = 88; // radius around the sculpture that casts shadows
const CENTER_Y = 40;

type V3 = [number, number, number];

interface Frame {
  pass: number; // 0 replaces the picture, later passes blend into it
  viewProj: Float32Array;
  eye: V3;
  azimuth: number;
  lift: Float32Array;
  alpha: Float32Array;
}

export const boxOf = (b: Brick): { min: V3; max: V3 } => ({
  min: [b.x * STUD + 0.08, b.y * PLATE + 0.02, b.z * STUD + 0.08],
  max: [(b.x + b.w) * STUD - 0.08, (b.y + b.h) * PLATE - 0.02, (b.z + b.d) * STUD - 0.08],
});

const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// Position (3), normal (3), brick index, stud flag. Sky occlusion is solved per vertex, so the fine
// mesh has lines along the stud grid, where bricks can touch. The coarse mesh only casts shadows.
function buildMesh(bricks: Brick[], fine: boolean) {
  const v: number[] = [];
  const idx: number[] = [];
  function sheet(rows: number[], cols: number[], flip: boolean, vertex: (r: number, c: number) => number[]) {
    const start = v.length / 8;
    const n = cols.length;
    for (const r of rows) for (const c of cols) v.push(...vertex(r, c));
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const q = start + i * n + j;
        const quad = [q, q + n, q + n + 1, q, q + n + 1, q + 1];
        idx.push(...(flip ? quad.reverse() : quad));
      }
    }
  }

  const bends = fine ? 2 : 1;
  const arc = range(0, Math.PI / 2, Math.PI / 2 / bends);
  const wrap = arc.map((t) => BEVEL * Math.tan(t / 2));
  const around = range(0, Math.PI * 2, (Math.PI * 2) / (fine ? 22 : 8));
  const r = 0.32;
  const profile = [
    [STUD_R, -0.1, 1, 0],
    ...(fine ? arc : [Math.PI / 4]).map((t) => [STUD_R - r + r * Math.cos(t), STUD_H - r + r * Math.sin(t), Math.cos(t), Math.sin(t)]),
    [0, STUD_H, 0, 1],
  ];

  bricks.forEach((brick, id) => {
    const { min, max } = boxOf(brick);
    const mid = min.map((m, i) => (m + max[i]) / 2);
    const half = min.map((m, i) => (max[i] - m) / 2);

    // Softened box: the outer lines of each side wrap around the edge radius.
    const lines = (i: number) => {
      const h = half[i] - BEVEL;
      const step = i === 1 ? PLATE / 2 : STUD / 4;
      const end = Math.round((half[i] * 2) / step) * (step / 2) - step;
      return [...wrap.map((s) => -h - s).reverse(), ...(fine ? range(-end, end, step) : []), ...wrap.map((s) => h + s)];
    };
    for (let axis = 0; axis < 3; axis++) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const side of [-1, 1]) {
        sheet(lines(a), lines(b), side < 0, (pa, pb) => {
          const p = [0, 0, 0];
          [p[axis], p[a], p[b]] = [side * half[axis], pa, pb];
          const core = p.map((c, i) => Math.max(BEVEL - half[i], Math.min(half[i] - BEVEL, c)));
          const length = Math.hypot(...p.map((c, i) => c - core[i]));
          const n = p.map((c, i) => (c - core[i]) / length);
          return [...core.map((c, i) => mid[i] + c + n[i] * BEVEL), ...n, id, 0];
        });
      }
    }

    for (let sx = 0; sx < brick.w; sx++) {
      for (let sz = 0; sz < brick.d; sz++) {
        const cx = (brick.x + sx + 0.5) * STUD;
        const cz = (brick.z + sz + 0.5) * STUD;
        sheet([...profile.keys()], around, false, (i, t) => {
          const [pr, py, nr, ny] = profile[i];
          const [c, s] = [Math.cos(t), Math.sin(t)];
          return [cx + pr * c, max[1] + py, cz + pr * s, nr * c, ny, nr * s, id, 1];
        });
      }
    }
  });

  if (fine) {
    const span = [-136, -112, -92, -76, ...range(-64, 64, 4), 76, 92, 112, 136];
    sheet(span, span, false, (z, x) => [x, 0, z, 0, 1, 0, bricks.length, 0]);
    // No normal: the blank page behind it all, so edges against it blend between passes too.
    sheet([-1, 1], [-1, 1], false, (x, y) => [x, y, 0, 0, 0, 0, bricks.length, 0]);
  }
  return { vertices: new Float32Array(v), indices: new Uint32Array(idx) };
}

const INPUTS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aInfo;
layout(location=3) in vec4 aSky;
uniform float uLift[COUNT];
uniform float uAlpha[COUNT];`;

// Shared, because the depth and color passes must agree on position to the last bit.
const PLACE = `${INPUTS}
uniform mat4 uViewProj;
uniform vec2 uJitter;
invariant gl_Position;
vec3 place(int id) {
  vec3 p = aPos;
  if (id < COUNT) p.y += uLift[id];
  gl_Position = uViewProj * vec4(p, 1.0);
  gl_Position.xy += uJitter * gl_Position.w;
  if (aNor == vec3(0.0)) {
    gl_Position = vec4(aPos.xy, 1.0, 1.0);
    p = vec3(1e4);
  }
  return p;
}
`;

const DITHER = `
uniform float uPass;
float dither() {
  vec2 p = gl_FragCoord.xy + uPass * 5.588238;
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}`;

const DEPTH_VERTEX = `${PLACE}
flat out float vAlpha;
void main() {
  int id = int(aInfo.x);
  vAlpha = id < COUNT ? uAlpha[id] : 1.0;
  place(id);
}`;

const DEPTH_FRAGMENT = `flat in float vAlpha;
${DITHER}
void main() {
  if (vAlpha <= dither() + 0.5) discard;
}`;

// Every light sample is one instance, drawn into its own tile of the atlas.
const SHADOW_VERTEX = `${INPUTS}
uniform vec3 uSide, uOver, uKey;
uniform vec2 uDisc[SAMPLES];
void main() {
  int id = int(aInfo.x);
  vec3 p = aPos + vec3(0.0, uLift[id] - CENTER_Y, 0.0);
  // A brick that is still fading in only blocks part of the area light.
  float on = uAlpha[id] * float(SAMPLES) > float(gl_InstanceID) ? 1.0 : 0.0;
  float depth = dot(uKey, p);
  vec2 at = (vec2(dot(uSide, p), dot(uOver, p)) - depth * uDisc[gl_InstanceID]) / REACH * on;
  vec2 cell = vec2(gl_InstanceID % GRID, gl_InstanceID / GRID);
  gl_Position = vec4((at + 1.0 + 2.0 * cell) / float(GRID) - 1.0, -depth / REACH, 1.0);
}`;

const NO_FRAGMENT = 'void main() {}';

const VERTEX = `${PLACE}
out vec3 vPos;
out vec3 vNor;
out vec3 vLocal;
out vec4 vSky;
flat out int vId;
flat out float vStud;
void main() {
  vId = int(aInfo.x);
  vStud = aInfo.y;
  vLocal = aPos;
  vNor = aNor;
  vSky = aSky;
  vPos = place(vId);
}`;

// Writes one vec4 per vertex into a buffer. Runs only when a brick has moved.
const SKY_VERTEX = `${INPUTS}
uniform vec3 uMin[COUNT];
uniform vec3 uMax[COUNT];
uniform vec3 uColor[COUNT];
out vec4 vSky;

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
    vec3 lift = vec3(0.0, uLift[i], 0.0);
    vec3 lo = mix(uMin[i] + lift, max(uMin[i] + lift, p + 1e-3), plus);
    vec3 hi = mix(uMax[i] + lift, min(uMax[i] + lift, p - 1e-3), minus);
    if (any(greaterThanEqual(lo, hi))) continue;
    float c = covered(p, n, lo, hi) * uAlpha[i];
    bounce += open * c * uColor[i];
    open *= 1.0 - c;
  }
  return vec4(bounce, open);
}

void main() {
  int id = int(aInfo.x);
  vec3 lift = vec3(0.0, id < COUNT ? uLift[id] : 0.0, 0.0);
  vSky = ambient(aPos + lift, aNor, id);
}`;

const FRAGMENT = `precision highp sampler2DShadow;
uniform vec3 uColor[COUNT];
uniform float uPrinted[COUNT];
uniform vec3 uSide, uOver, uKey, uEye, uSoftbox;
uniform vec2 uSize;
uniform sampler2DShadow uShadow;
in vec3 vPos;
in vec3 vNor;
in vec3 vLocal;
in vec4 vSky;
flat in int vId;
flat in float vStud;
out vec4 color;
uniform vec2 uDisc[SAMPLES];
${DITHER}

float keyLight(vec3 n) {
  vec3 p = vPos + n * 0.4 - vec3(0.0, CENTER_Y, 0.0);
  float depth = dot(uKey, p) / REACH;
  // Grain hides the steps between samples.
  vec2 at = vec2(dot(uSide, p), dot(uOver, p)) / REACH + dither() * vec2(0.006, -0.004);
  float lit = 0.0;
  // From the rim of the light inward: when the rim agrees, so does the middle.
  for (int i = SAMPLES - 1; i >= 0; i--) {
    vec2 uv = clamp(at - depth * uDisc[i], -0.985, 0.985) * 0.5 + 0.5;
    vec2 cell = vec2(i % GRID, i / GRID);
    lit += textureLod(uShadow, vec3((uv + cell) / float(GRID), 0.5 - depth * 0.5 - 0.0016), 0.0);
    if (i == SAMPLES - 6 && (lit < 0.01 || lit > 5.99)) return lit / 6.0;
  }
  return lit / float(SAMPLES);
}

// Linear to sRGB. Three square roots land within 0.002 of the exact curve and cost less than pow().
vec3 encode(vec3 c) {
  vec3 a = sqrt(clamp(c, 0.0, 1.0)), b = sqrt(a);
  return 0.5851 * a + 0.7832 * b - 0.3683 * sqrt(b);
}

vec3 paper() {
  // Shade dissolves into the page well before the canvas ends.
  vec2 rim = min(gl_FragCoord.xy, uSize - gl_FragCoord.xy) / uSize.y;
  float mask = smoothstep(0.0, 0.16, rim.x) * smoothstep(0.0, 0.1, rim.y);
  mask *= 1.0 - smoothstep(60.0, 135.0, length(vPos.xz));
  if (mask <= 0.0) return vec3(1.0);
  vec3 e = vSky.a * AMBIENT + vSky.rgb * 0.36 + uKey.y * keyLight(vec3(0.0, 1.0, 0.0)) * KEY;
  vec3 s = encode(e / (AMBIENT + uKey.y * KEY));
  // Drop the faintest shade to clean white, and keep the rest a little lighter than physics.
  s = 1.0 - max(1.0 - s - 0.03, 0.0) * 0.85 * mask;
  return s + dither() / 255.0 * step(s.g, 0.998);
}

vec3 plastic() {
  vec3 n = normalize(vNor);
  vec3 v = normalize(uEye - vPos);
  vec3 base = uColor[vId];
  float open = vSky.a;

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
  float near = length((fract(vLocal.xz / STUD) - 0.5) * STUD) - STUD_R;
  if (vStud > 0.5) {
    open *= mix(0.72, 1.0, smoothstep(0.0, 0.9, n.y));
  } else if (n.y > 0.9) {
    open *= 1.0 - 0.34 * exp(-max(near, 0.0) * 1.3);
  }

  float key = max(dot(n, uKey), 0.0);
  float lit = key > 0.0 ? keyLight(n) : 0.0;

  vec3 ground = vec3(0.74) * smoothstep(-0.2, 1.0, 0.45 + vPos.y / 60.0);
  // Undersides near the paper sit in their own shade.
  open *= mix(1.0, smoothstep(0.0, 10.0, vPos.y), clamp(-n.y * 2.0, 0.0, 1.0));
  vec3 sky = mix(ground, vec3(1.0), n.y * 0.5 + 0.5);
  vec3 light = sky * open * AMBIENT + vSky.rgb * 0.36 + vec3(1.0, 0.985, 0.96) * key * lit * KEY;
  vec3 c = base * light;

  // Satin plastic: a broad overhead softbox plus the key light, both at a grazing-weighted 4%.
  vec3 h = normalize(uKey + v);
  float graze = 1.0 - max(dot(n, v), 0.0);
  float fresnel = 0.04 + 0.5 * graze * graze * graze * graze * graze;
  vec3 r = reflect(-v, n);
  float panel = smoothstep(0.35, 0.95, dot(r, uSoftbox));
  float env = mix(0.35, 0.8, smoothstep(-0.3, 0.8, r.y)) + panel * 1.6;
  float nh = max(dot(n, h), 0.0);
  float d = 1.0 - 0.98 * nh * nh;
  c += fresnel * env * open * open + 0.00019 / (d * d) * lit * key;

  // Straight response with a soft shoulder, so hues stay rich and whites keep their shape.
  c *= 0.8;
  c = mix(c, 1.0 - 0.3 * exp((0.7 - c) / 0.3), step(0.7, c));
  return encode(c) + dither() / 255.0;
}

void main() {
  color = vec4(vId < COUNT ? plastic() : paper(), 1.0);
}`;

export function createRenderer(canvas: HTMLCanvasElement, bricks: Brick[]) {
  // The later passes smooth every edge. Until then, fine pixels hide the steps and coarse ones need help.
  const antialias = devicePixelRatio < 2;
  const gl = canvas.getContext('webgl2', { antialias, alpha: false, preserveDrawingBuffer: true })!;
  if (!gl) return null;
  const boxes = bricks.map(boxOf);
  const prologue = `#version 300 es
precision highp float;
precision highp int;
#define COUNT ${bricks.length}
#define GRID ${GRID}
#define SAMPLES ${GRID * GRID}
#define REACH ${REACH}.0
#define CENTER_Y ${CENTER_Y}.0
#define STUD ${STUD}.0
#define STUD_R ${STUD_R}
#define AMBIENT 0.62
#define KEY 0.95
`;

  // Compilation runs off the main thread where the browser allows it; ready() says when it is done.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  function compile(vs: string, fs: string) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, prologue + source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    if (vs === SKY_VERTEX) gl.transformFeedbackVaryings(program, ['vSky'], gl.SEPARATE_ATTRIBS);
    gl.linkProgram(program);
    const cache = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name)!;
    };
    return { program, at };
  }
  const shadow = compile(SHADOW_VERTEX, NO_FRAGMENT);
  const sky = compile(SKY_VERTEX, NO_FRAGMENT);
  const depth = compile(DEPTH_VERTEX, DEPTH_FRAGMENT);
  const shade = compile(VERTEX, FRAGMENT);

  let checked = false;
  function ready() {
    if (checked) return true;
    const programs = [shadow, sky, depth, shade].map((p) => p.program);
    if (parallel && !programs.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
    for (const program of programs) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost()) continue;
      throw new Error(`Brick shader failed: ${gl.getProgramInfoLog(program)}`);
    }
    for (const { program, at } of [sky, shade]) {
      gl.useProgram(program);
      gl.uniform3fv(at('uMin'), boxes.flatMap((b) => b.min));
      gl.uniform3fv(at('uMax'), boxes.flatMap((b) => b.max));
      gl.uniform3fv(at('uColor'), bricks.flatMap((b) => linear(b.color)));
      gl.uniform1fv(at('uPrinted'), bricks.map((b) => (b.printed ? 1 : 0)));
    }
    return (checked = true);
  }

  function buffer(target: number, data: BufferSource | number) {
    const id = gl.createBuffer();
    gl.bindBuffer(target, id);
    gl.bufferData(target, data as BufferSource, gl.STATIC_DRAW);
    return id;
  }
  function upload(fine: boolean) {
    const { vertices, indices } = buildMesh(bricks, fine);
    const vertexBuffer = buffer(gl.ARRAY_BUFFER, vertices);
    const layout = () => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset);
      });
      return array;
    };
    const bare = layout();
    const array = layout();
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    return { bare, array, vertices: vertices.length / 8, length: indices.length };
  }
  const casters = upload(false);
  const scene = upload(true);
  const skyBuffer = buffer(gl.ARRAY_BUFFER, scene.vertices * 16);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, GRID * TILE, GRID * TILE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const atlasBuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, atlasBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, atlas, 0);
  gl.drawBuffers([gl.NONE]);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);

  function use({ program, at }: typeof shade, f: Frame) {
    gl.useProgram(program);
    gl.uniform1fv(at('uLift'), f.lift);
    gl.uniform1fv(at('uAlpha'), f.alpha);
    gl.uniform1f(at('uPass'), f.pass);
    // The light turns with the viewer, so the sculpture feels like an object turned by hand.
    const [s, c] = [Math.sin(f.azimuth - 1.02), Math.cos(f.azimuth - 1.02)];
    const [flat, rise] = [Math.cos(0.95), Math.sin(0.95)];
    gl.uniform3f(at('uKey'), s * flat, rise, c * flat);
    gl.uniform3f(at('uSide'), c, 0, -s);
    gl.uniform3f(at('uOver'), -s * rise, flat, -c * rise);
    gl.uniformMatrix4fv(at('uViewProj'), false, f.viewProj);
    // Where each sample sits on the face of the light, as a slope away from its center.
    gl.uniform2fv(at('uDisc'), Array.from({ length: GRID * GRID }, (_, i) => {
      const t = (i + f.pass * GRID * GRID) * 2.399963;
      const r = 0.115 * Math.sqrt((i + ((0.5 + f.pass * 0.618034) % 1)) / (GRID * GRID));
      return [r * Math.cos(t), r * Math.sin(t)];
    }).flat());
    const jitter = (step: number, size: number) => (((0.5 + f.pass * step) % 1) * 2 - 1) / size;
    gl.uniform2f(at('uJitter'), jitter(0.7549, canvas.width), jitter(0.5698, canvas.height));
  }

  let solved = '';
  function solveSky(f: Frame) {
    const state = `${f.lift} ${f.alpha}`;
    if (state === solved) return;
    solved = state;
    use(sky, f);
    gl.bindVertexArray(scene.bare);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, skyBuffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, scene.vertices);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
  }

  function draw(f: Frame) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, atlasBuffer);
    gl.viewport(0, 0, GRID * TILE, GRID * TILE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(shadow, f);
    gl.bindVertexArray(casters.array);
    gl.drawElementsInstanced(gl.TRIANGLES, casters.length, gl.UNSIGNED_INT, 0, GRID * GRID);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    solveSky(f);
    gl.bindVertexArray(scene.array);

    // Depth first, so the color pass runs, and blends, exactly once per sample.
    use(depth, f);
    gl.colorMask(false, false, false, false);
    gl.drawElements(gl.TRIANGLES, scene.length, gl.UNSIGNED_INT, 0);
    gl.colorMask(true, true, true, true);

    use(shade, f);
    gl.uniform3fv(shade.at('uEye'), f.eye);
    const [s, c] = [Math.sin(f.azimuth + 0.5), Math.cos(f.azimuth + 0.5)];
    gl.uniform3f(shade.at('uSoftbox'), s * 0.6216, 0.7833, c * 0.6216);
    gl.uniform2f(shade.at('uSize'), canvas.width, canvas.height);
    gl.blendColor(0, 0, 0, 1 / (f.pass + 1));
    if (f.pass) gl.enable(gl.BLEND);
    gl.depthFunc(gl.EQUAL);
    gl.drawElements(gl.TRIANGLES, scene.length, gl.UNSIGNED_INT, 0);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  }

  return {
    ready,
    draw,
    release: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

export type Renderer = NonNullable<ReturnType<typeof createRenderer>>;
