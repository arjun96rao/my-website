/**
 * A small WebGL2 renderer: one studio-lit shader, no dependencies.
 * World space is centimetres with y up; the physics plane (x, y) maps to (x, z).
 */
import {
  baseMesh, chipMesh, diskMesh, drawnHeight, gearMesh, groundMesh, handlesMesh, kadaiMesh, lathe, ringMesh, stadiumMesh,
  type MeshData, type SpunMesh,
} from './geometry.ts';
import { disks, rings, tips, type Build, type Slot } from './parts.ts';
import { arenas, type ArenaId } from './physics.ts';

type Vec3 = [number, number, number];

export interface TopPose {
  build: Build;
  /** Yours is the warm one. */
  mine: boolean;
  position: Vec3;
  scale: number;
  tilt: number;
  phase: number;
  /** Drawn rotation, already slowed down enough not to strobe. */
  angle: number;
  /** 0 is crisp, 1 is a full motion smear. */
  blur: number;
  /** 0 is clipped together, 1 is laid out along the axle. */
  apart: number;
  /** Sideways travel of each layer while it is being swapped, in cm. */
  slide: Record<Slot, number>;
  /** Twist lock of the ring against the base. */
  twist: number;
}
export interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; fade: number }
export const MAX_SPARKS = 140;
export interface Frame {
  arena: ArenaId;
  /** 0 fades the arena to paper, 1 is fully present. */
  presence: number;
  /** 0 is the workbench view, 1 looks down into the bowl. */
  view: number;
  /** Only the first `count` are drawn. */
  tops: [TopPose, TopPose];
  count: 1 | 2;
  sparks: Spark[];
}

const VERTEX = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float a;
uniform mat4 uModel, uView;
out vec3 vPos, vNormal, vLocal; out float vShade;
void main() {
  vec4 w = uModel * vec4(p, 1.);
  vPos = w.xyz; vNormal = mat3(uModel) * n; vLocal = p; vShade = a;
  gl_Position = uView * w;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPos, vNormal, vLocal; in float vShade;
uniform mat4 uModel;
uniform vec3 uEye, uColor;
uniform float uMetal, uBrush, uAlpha, uPresence, uFins, uFloor;
uniform vec4 uShadow[2];
out vec4 color;
const vec3 KEY = normalize(vec3(-.5, .92, .42));

// A white studio: big overhead softbox, darker floor, one black flag for edges.
vec3 studio(vec3 r) {
  float up = smoothstep(-.35, .75, r.y);
  float light = mix(.46, .95, up);
  light -= .26 * exp(-pow((r.y - .22) / .14, 2.));
  float side = r.x * .8 + r.z * .35;
  light += .32 * smoothstep(.35, .6, -side) * smoothstep(.1, .4, r.y);
  light -= .16 * smoothstep(.2, .8, side) * smoothstep(.75, .3, r.y);
  return light * vec3(1., .995, .985);
}
float hash(float x) { return fract(sin(x * 91.17) * 4375.85); }

void main() {
  vec3 N = normalize(vNormal), V = normalize(uEye - vPos);
  if (dot(N, V) < 0.) N = -N;
  vec3 H = normalize(KEY + V);
  float facing = max(dot(N, V), 0.);
  float diffuse = max(dot(N, KEY), 0.);
  float sky = N.y * .5 + .5;
  vec3 R = reflect(-V, N);
  float radius = length(vLocal.xz);

  vec3 polymer = uColor * (.42 + .3 * sky + .42 * diffuse);
  polymer += .11 * pow(max(dot(N, H), 0.), 16.) + studio(R) * .22 * pow(1. - facing, 4.);

  // Lathe-brushed metal: highlights stretch across the grain into a bow tie.
  vec3 grain = normalize(mat3(uModel) * vec3(-vLocal.z, 0., vLocal.x) + 1e-5);
  float along = dot(grain, H);
  float streak = pow(max(1. - along * along, 0.), 60.);
  vec3 K2 = normalize(vec3(.75, .8, -.3) + V);
  float along2 = dot(grain, K2);
  streak += .5 * pow(max(1. - along2 * along2, 0.), 90.);
  float line = radius * 26.;
  float fine = clamp(1. - fwidth(line) * .9, 0., 1.);
  float groove = (hash(floor(line)) - .5) * fine;
  vec3 metal = uColor * (studio(R) * .82 + .1 * diffuse + uBrush * (streak * .3 * max(N.y, 0.) + groove * .09));

  vec3 c = mix(polymer, metal, uMetal) * mix(1., vShade, 1. - uFins);
  c *= 1. - .22 * pow(1. - facing, 3.);

  if (uFloor > 0.) {
    float dark = 0.;
    for (int i = 0; i < 2; i++) {
      float lift = max(uShadow[i].y - vPos.y, 0.);
      vec2 at = uShadow[i].xz - KEY.xz / KEY.y * lift;
      float d = distance(vPos.xz, at), size = uShadow[i].w;
      float soft = .5 + lift * .55;
      float below = 1. - smoothstep(1., 3., vPos.y - uShadow[i].y);
      dark = max(dark, (1. - smoothstep(size - soft, size + soft, d)) * min(size, 1.) * below / (1. + lift * .06));
    }
    c *= 1. - dark * mix(.42, .5, uMetal);
    if (uFloor > 1.5) {
      // Two hairlines scribed into the plastic dish.
      float w = fwidth(radius);
      float mark = 0.;
      for (int i = 1; i <= 2; i++) mark = max(mark, 1. - smoothstep(0., w * 1.2, abs(radius - float(i) * 5.)));
      c *= 1. - .16 * mark;
    }
  }
  float alpha = uAlpha * mix(1., vShade, uFins);
  color = vec4(mix(vec3(1.), c, uPresence) * alpha, alpha);
}`;

const SPARK_VERTEX = `#version 300 es
layout(location=0) in vec2 p; layout(location=1) in vec4 c; out vec4 v;
void main() { v = c; gl_Position = vec4(p, 0., 1.); }`;
const SPARK_FRAGMENT = `#version 300 es
precision mediump float; in vec4 v; out vec4 color;
void main() { color = vec4(v.rgb * v.a, v.a); }`;

interface Mesh { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; count: number }
interface Material { color: Vec3; metal: number; brush: number }
const STEEL: Material = { color: [0.9, 0.905, 0.915], metal: 1, brush: 1 };
const DARK_STEEL: Material = { color: [0.62, 0.63, 0.65], metal: 1, brush: 0.6 };
const GRAPHITE: Material = { color: [0.25, 0.26, 0.28], metal: 0, brush: 0 };
const RUBBER: Material = { color: [0.12, 0.12, 0.125], metal: 0, brush: 0 };
const PLASTIC: Material = { color: [0.9, 0.895, 0.88], metal: 0, brush: 0 };
const TUBE: Material = { ...STEEL, brush: 0 };
/** Black "metal" reflects nothing, which is all a shadow needs. */
const SHADOW: Material = { color: [0, 0, 0], metal: 1, brush: 0 };
/** Two molded greys, one warm and one cool. Only the bit chips carry color. */
const RINGS = { mine: { color: [0.68, 0.645, 0.605], metal: 0, brush: 0 }, theirs: { color: [0.5, 0.535, 0.575], metal: 0, brush: 0 } } satisfies Record<string, Material>;
const CHIPS = { mine: { color: [0.86, 0.36, 0.18], metal: 0, brush: 0 }, theirs: { color: [0.27, 0.43, 0.55], metal: 0, brush: 0 } } satisfies Record<string, Material>;

/** Where each layer goes when the top is laid out. */
const LIFT = { tip: 0, disk: 1.55, ring: 2.9, chip: 3.75 };
/** Vertical band of each layer when clipped, for hit testing. */
const BAND: Record<Slot, [number, number]> = { tip: [0, 1.25], disk: [1.25, 1.84], ring: [1.84, 2.55] };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export class Scene {
  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;
  private program!: WebGLProgram;
  private sparkProgram!: WebGLProgram;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private meshes = new Map<string, Mesh>();
  private sparkBuffer!: WebGLBuffer;
  private sparkArray!: WebGLVertexArrayObject;
  // Scratch space, so a frame allocates nothing.
  private viewProjection = new Float32Array(16);
  private eye = new Float32Array(3);
  private model = new Float32Array(16);
  private axis = new Float32Array(3);
  private shadows = new Float32Array(8);
  private sparkData = new Float32Array(MAX_SPARKS * 18);
  private width = 1;
  private height = 1;
  /** Half the width of the view at the middle of the stage, in cm. */
  span = 30;

  /**
   * Returns null when WebGL2 is missing or broken. `stale` is called whenever
   * the picture needs drawing again for reasons of its own.
   */
  static create(canvas: HTMLCanvasElement, stale: () => void) {
    try {
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
      return gl ? new Scene(canvas, gl, stale) : null;
    } catch {
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, stale: () => void) {
    this.canvas = canvas;
    this.gl = gl;
    this.load();
    new ResizeObserver(() => {
      this.width = Math.max(1, canvas.clientWidth);
      this.height = Math.max(1, canvas.clientHeight);
      stale();
    }).observe(canvas);
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.load(); stale(); });
  }

  private load() {
    const { gl } = this;
    this.program = this.link(VERTEX, FRAGMENT);
    this.sparkProgram = this.link(SPARK_VERTEX, SPARK_FRAGMENT);
    this.uniforms = {};
    for (const name of ['uModel', 'uView', 'uEye', 'uColor', 'uMetal', 'uBrush', 'uAlpha', 'uPresence', 'uFins', 'uFloor', 'uShadow'])
      this.uniforms[name] = gl.getUniformLocation(this.program, name);

    // Only reached again after a lost context, which takes its buffers with it.
    this.meshes.clear();
    const spun = (name: string, mesh: SpunMesh) => {
      this.upload(name, mesh.solid);
      this.upload(`${name}~`, mesh.swept);
    };
    for (const ring of rings) spun(ring.id, ringMesh(ring));
    for (const disk of disks) spun(disk.id, diskMesh(disk));
    for (const tip of tips) {
      const { body, foot } = baseMesh(tip);
      this.upload(tip.id, body);
      this.upload(`${tip.id}-foot`, foot);
    }
    spun('chip', chipMesh());
    this.upload('gear', gearMesh());
    this.upload('axle', lathe([[0.035, 0], [0.035, 1]], 10));
    this.upload('stadium', stadiumMesh());
    this.upload('kadai', kadaiMesh());
    this.upload('handles', handlesMesh());
    this.upload('stadium-ground', groundMesh('stadium'));
    this.upload('kadai-ground', groundMesh('kadai'));

    this.sparkArray = gl.createVertexArray()!;
    this.sparkBuffer = gl.createBuffer()!;
    gl.bindVertexArray(this.sparkArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.sparkData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);

    gl.clearColor(1, 1, 1, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // Mesh sections run clockwise. Only see-through ghosts are culled.
    gl.frontFace(gl.CW);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private link(vertex: string, fragment: string) {
    const { gl } = this;
    const program = gl.createProgram()!;
    const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost();
    const log = linked ? '' : [gl.getProgramInfoLog(program), ...shaders.map((shader) => gl.getShaderInfoLog(shader))].join('\n');
    for (const shader of shaders) gl.deleteShader(shader);
    if (!linked) throw new Error(log);
    return program;
  }

  private upload(name: string, data: MeshData) {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 28, offset);
    }
    this.meshes.set(name, { vao, vbo, count: data.length / 7 });
  }

  private aim(view: number, arena: ArenaId) {
    const aspect = this.width / this.height;
    const half = Math.tan(0.23);
    const pitch = mix(0.4, 0.93, view);
    const wide = 22 / (half * aspect);
    const tall = mix(18.5, arena === 'kadai' ? 17 : 18.5, view) / half;
    const distance = Math.max(wide, tall) + 8;
    this.span = half * aspect * distance;
    const sin = Math.sin(pitch), cos = Math.cos(pitch);
    const y = mix(7.9, arena === 'kadai' ? 4 : -0.5, view) + sin * distance;
    const z = mix(0, 0.6, view) + cos * distance;
    this.eye[1] = y;
    this.eye[2] = z;
    const near = distance * 0.3, far = distance * 2.2;
    const a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
    const depth = -sin * y - cos * z;
    // Projection times view, written out because the camera never rolls or yaws.
    const m = this.viewProjection;
    m[0] = 1 / (half * aspect);
    m[5] = cos / half; m[6] = a * sin; m[7] = -sin;
    m[9] = -sin / half; m[10] = a * cos; m[11] = -cos;
    m[13] = (sin * z - cos * y) / half; m[14] = a * depth + b; m[15] = -depth;
  }

  /** World point to CSS pixels inside the canvas. */
  private project(x: number, y: number, z: number): [number, number] {
    const m = this.viewProjection;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    const py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    return [((px + 1) / 2) * this.width, ((1 - py) / 2) * this.height];
  }

  /** Which layer of the workbench top is under the pointer? */
  pick(top: TopPose, x: number, y: number): Slot | null {
    const [px, py, pz] = top.position;
    for (const slot of ['ring', 'disk', 'tip'] as const) {
      const [low, high] = BAND[slot];
      const lift = LIFT[slot] * top.apart;
      const [cx, bottom] = this.project(px, py + (low + lift) * top.scale, pz + 2 * top.scale);
      const [edge] = this.project(px + 2.8 * top.scale, py, pz);
      const [, ceiling] = this.project(px, py + (high + lift) * top.scale, pz - 2 * top.scale);
      if (Math.abs(x - cx) < edge - cx && y < bottom && y > ceiling) return slot;
    }
    return null;
  }

  private draw(name: string, model: Float32Array, material: Material, alpha = 1, fins = 0) {
    const { gl, uniforms: u } = this;
    const mesh = this.meshes.get(name)!;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform3fv(u.uColor, material.color);
    gl.uniform1f(u.uMetal, material.metal);
    gl.uniform1f(u.uBrush, material.brush);
    gl.uniform1f(u.uAlpha, alpha);
    gl.uniform1f(u.uFins, fins);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  /** A part that smears at speed: the solid of revolution, then a faint crisp ghost. */
  private drawSpun(name: string, material: Material, blur: number) {
    const { gl, model } = this;
    if (blur < 0.02) return this.draw(name, model, material);
    gl.enable(gl.BLEND);
    this.draw(`${name}~`, model, material, Math.min(1, blur * 2.5), 1);
    gl.enable(gl.CULL_FACE);
    this.draw(name, model, material, 1 - 0.7 * Math.min(1, Math.max(0, (blur - 0.3) / 0.7)));
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  }

  /** Write a column of the model matrix: a flat direction, tipped onto the axis. */
  private tip(at: number, x: number, z: number, size: number) {
    const { axis, model } = this;
    const f = (axis[2] * x - axis[0] * z) / (1 + axis[1]);
    model[at] = (x * axis[1] + axis[2] * f) * size;
    model[at + 1] = -(axis[0] * x + axis[2] * z) * size;
    model[at + 2] = (z * axis[1] - axis[0] * f) * size;
  }

  /** Aim the model matrix at one layer of a top. */
  private place(top: TopPose, lift: number, x = 0, twist = 0) {
    const { model: m, axis } = this;
    const s = top.scale;
    const c = Math.cos(top.angle + twist), d = Math.sin(top.angle + twist);
    this.tip(0, c, d, s);
    this.tip(8, -d, c, s);
    m[4] = axis[0] * s; m[5] = axis[1] * s; m[6] = axis[2] * s;
    m[12] = top.position[0] + axis[0] * lift * s + x * s;
    m[13] = top.position[1] + axis[1] * lift * s;
    m[14] = top.position[2] + axis[2] * lift * s;
    m[15] = 1;
    return m;
  }

  private drawTop(top: TopPose) {
    const { axis } = this;
    const { build, slide, apart, blur, twist } = top;
    axis[0] = Math.sin(top.tilt) * Math.cos(top.phase);
    axis[1] = Math.cos(top.tilt);
    axis[2] = Math.sin(top.tilt) * Math.sin(top.phase);

    this.draw(build.tip.id, this.place(top, 0, slide.tip), GRAPHITE);
    this.draw(`${build.tip.id}-foot`, this.model, build.tip.id === 'flat' ? RUBBER : STEEL);
    this.draw('gear', this.place(top, 0), DARK_STEEL);
    if (apart > 0.05) {
      const m = this.place(top, 2.3);
      for (let i = 4; i < 7; i++) m[i] *= LIFT.chip * apart;
      this.draw('axle', m, DARK_STEEL);
    }
    const side = top.mine ? 'mine' : 'theirs';
    this.place(top, LIFT.disk * apart, slide.disk);
    this.drawSpun(build.disk.id, STEEL, blur);
    this.place(top, LIFT.ring * apart, slide.ring, twist);
    this.drawSpun(build.ring.id, RINGS[side], blur);
    this.place(top, LIFT.chip * apart, 0, twist);
    this.drawSpun('chip', CHIPS[side], blur);
  }

  private drawSparks(sparks: Spark[]) {
    const { gl, viewProjection: m, sparkData: data } = this;
    const ratio = this.width / this.height;
    // Never thinner than about two pixels at the head, however short the stage.
    const wide = Math.max(0.0055, 2.4 / this.height);
    let o = 0;
    for (const s of sparks) {
      if (s.life <= 0) continue;
      const bx = s.x - s.vx * 0.05, by = s.y - s.vy * 0.05, bz = s.z - s.vz * 0.05;
      const w0 = m[7] * s.y + m[11] * s.z + m[15];
      const w1 = m[7] * by + m[11] * bz + m[15];
      const x0 = ((m[0] * s.x) / w0) * ratio, y0 = (m[5] * s.y + m[9] * s.z + m[13]) / w0;
      const x1 = ((m[0] * bx) / w1) * ratio, y1 = (m[5] * by + m[9] * bz + m[13]) / w1;
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = (-(y1 - y0) / l) * wide, ny = ((x1 - x0) / l) * wide;
      // Bright straw at the head cooling to burnt orange, dark enough to read on paper.
      const hot = s.life;
      for (let k = 0; k < 3; k++) {
        const side = k === 2 ? 0 : 1 - 2 * k;
        data[o++] = ((k === 2 ? x1 : x0) + nx * side) / ratio;
        data[o++] = (k === 2 ? y1 : y0) + ny * side;
        data[o++] = 0.55 + 0.4 * hot;
        data[o++] = 0.16 + 0.39 * hot;
        data[o++] = 0.12;
        data[o++] = k === 2 ? 0 : Math.min(1, hot * 1.8);
      }
    }
    if (!o) return;
    gl.useProgram(this.sparkProgram);
    gl.bindVertexArray(this.sparkArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, o);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, o / 6);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  render({ arena, presence, view, tops, count, sparks }: Frame) {
    const { gl, canvas, uniforms: u, shadows } = this;
    if (gl.isContextLost()) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(this.width * ratio);
    const height = Math.round(this.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.aim(view, arena);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.uView, false, this.viewProjection);
    gl.uniform3fv(u.uEye, this.eye);
    shadows.fill(0);
    for (let i = 0; i < count; i++) {
      const { position, scale } = tops[i];
      shadows[i * 4] = position[0];
      shadows[i * 4 + 1] = position[1] + scale;
      shadows[i * 4 + 2] = position[2];
      shadows[i * 4 + 3] = 2.3 * scale;
    }
    gl.uniform4fv(u.uShadow, shadows);

    // The arena rests on the paper, then holds the tops.
    gl.uniform1f(u.uPresence, presence);
    gl.uniform1f(u.uFloor, 0);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    this.draw(`${arena}-ground`, IDENTITY, SHADOW, 0.2, 1);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (arena === 'stadium') {
      gl.uniform1f(u.uFloor, 2);
      this.draw('stadium', IDENTITY, PLASTIC);
    } else {
      gl.uniform1f(u.uFloor, 1);
      this.draw('kadai', IDENTITY, STEEL);
      this.draw('handles', IDENTITY, TUBE);
    }
    gl.uniform1f(u.uFloor, 0);
    gl.uniform1f(u.uPresence, 1);
    // Back to front, so one blurred top shows through the other.
    const first = count === 2 && tops[1].position[2] < tops[0].position[2] ? 1 : 0;
    for (let i = 0; i < count; i++) this.drawTop(tops[i ^ first]);
    this.drawSparks(sparks);
  }
}

export const floorAt = (arena: ArenaId, x: number, y: number) => drawnHeight(arenas[arena], Math.hypot(x, y));
