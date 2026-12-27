/**
 * A small WebGL2 renderer: one studio-lit shader, no dependencies.
 * World space is centimetres with y up; the physics plane (x, y) maps to (x, z).
 */
import {
  baseMesh, chipMesh, diskMesh, drawnHeight, gearMesh, handlesMesh, kadaiMesh, lathe, ringMesh, stadiumMesh,
  type MeshData, type SpunMesh,
} from './geometry.ts';
import { disks, rings, tips, type Build, type Slot } from './parts.ts';
import { arenas, type ArenaId } from './physics.ts';

type Vec3 = [number, number, number];
type Mat4 = Float32Array;

export interface TopPose {
  build: Build;
  color: Vec3;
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
  /** Sideways travel of a layer being swapped, in cm, and its size. */
  slide: Record<Slot, { x: number; size: number }>;
  /** Twist lock of the ring against the base. */
  twist: number;
}
export interface Spark { a: Vec3; b: Vec3; life: number }
export interface Frame {
  arena: ArenaId;
  /** 0 fades the arena to paper, 1 is fully present. */
  presence: number;
  /** 0 is the workbench view, 1 looks down into the bowl. */
  view: number;
  tops: TopPose[];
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
  polymer += .16 * pow(max(dot(N, H), 0.), 38.) + studio(R) * .3 * pow(1. - facing, 4.);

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
      dark = max(dark, (1. - smoothstep(size - soft, size + soft, d)) * min(size, 1.) / (1. + lift * .06));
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

interface Mesh { vao: WebGLVertexArrayObject; count: number }
interface Material { color: Vec3; metal: number; brush: number }
const STEEL: Material = { color: [0.9, 0.905, 0.915], metal: 1, brush: 1 };
const DARK_STEEL: Material = { color: [0.62, 0.63, 0.65], metal: 1, brush: 0.6 };
const GRAPHITE: Material = { color: [0.25, 0.26, 0.28], metal: 0, brush: 0 };
const RUBBER: Material = { color: [0.12, 0.12, 0.125], metal: 0, brush: 0 };
const IVORY: Material = { color: [0.95, 0.94, 0.92], metal: 0, brush: 0 };
const PLASTIC: Material = { color: [0.9, 0.895, 0.88], metal: 0, brush: 0 };

/** Where each layer goes when the top is laid out. */
const LIFT = { tip: 0, disk: 1.55, ring: 2.9, chip: 3.75 };
/** Vertical band of each layer when clipped, for hit testing. */
const BAND: Record<Slot, [number, number]> = { tip: [0, 1.25], disk: [1.25, 1.84], ring: [1.84, 2.55] };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** Rotate v by the shortest turn that takes straight up to the axis u. */
function lean(v: Vec3, u: Vec3): Vec3 {
  const k: Vec3 = [u[2], 0, -u[0]];
  const s = cross(k, v);
  const f = dot(k, v) / (1 + u[1]);
  return [v[0] * u[1] + s[0] + k[0] * f, v[1] * u[1] + s[1] + k[1] * f, v[2] * u[1] + s[2] + k[2] * f];
}

export class Scene {
  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;
  private program!: WebGLProgram;
  private sparkProgram!: WebGLProgram;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private meshes = new Map<string, Mesh>();
  private sparkBuffer!: WebGLBuffer;
  private sparkArray!: WebGLVertexArrayObject;
  private viewProjection: Mat4 = IDENTITY;
  private eye: Vec3 = [0, 0, 1];

  /** Returns null when WebGL2 is not available. */
  static create(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
    return gl ? new Scene(canvas, gl) : null;
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    this.load();
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.load());
  }

  private load() {
    const { gl } = this;
    this.program = this.link(VERTEX, FRAGMENT);
    this.sparkProgram = this.link(SPARK_VERTEX, SPARK_FRAGMENT);
    this.uniforms = {};
    for (const name of ['uModel', 'uView', 'uEye', 'uColor', 'uMetal', 'uBrush', 'uAlpha', 'uPresence', 'uFins', 'uFloor', 'uShadow'])
      this.uniforms[name] = gl.getUniformLocation(this.program, name);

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

    this.sparkArray = gl.createVertexArray()!;
    this.sparkBuffer = gl.createBuffer()!;
    gl.bindVertexArray(this.sparkArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);

    gl.clearColor(1, 1, 1, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private link(vertex: string, fragment: string) {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    }
    gl.linkProgram(program);
    return program;
  }

  private upload(name: string, data: MeshData) {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 28, offset);
    }
    this.meshes.set(name, { vao, count: data.length / 7 });
  }

  private aim(view: number, arena: ArenaId) {
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const half = Math.tan(0.23);
    const pitch = mix(0.4, 0.93, view);
    const wide = 22 / (half * aspect);
    const tall = mix(18.5, arena === 'kadai' ? 17 : 18.5, view) / half;
    const distance = Math.max(wide, tall) + 8;
    const target: Vec3 = [0, mix(9, arena === 'kadai' ? 4 : 0.4, view), mix(0, 0.6, view)];
    this.eye = [0, target[1] + Math.sin(pitch) * distance, target[2] + Math.cos(pitch) * distance];
    const f: Vec3 = [0, -Math.sin(pitch), -Math.cos(pitch)];
    const u: Vec3 = [0, Math.cos(pitch), -Math.sin(pitch)];
    const near = distance * 0.3, far = distance * 2.2;
    const sx = 1 / (half * aspect), sy = 1 / half;
    const a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
    const e = this.eye;
    const uy = -dot(u, e), fz = dot(f, e);
    // Projection times view, written out because the camera never rolls or yaws.
    this.viewProjection = new Float32Array([
      sx, 0, 0, 0,
      0, sy * u[1], -a * f[1], f[1],
      0, sy * u[2], -a * f[2], f[2],
      0, sy * uy, a * fz + b, -fz,
    ]);
  }

  /** World point to CSS pixels inside the canvas. */
  private project([x, y, z]: Vec3): [number, number] {
    const m = this.viewProjection;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    const py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    return [((px + 1) / 2) * this.canvas.clientWidth, ((1 - py) / 2) * this.canvas.clientHeight];
  }

  /** Which layer of the workbench top is under the pointer? */
  pick(top: TopPose, x: number, y: number): Slot | null {
    const [px, py, pz] = top.position;
    for (const slot of ['ring', 'disk', 'tip'] as const) {
      const [low, high] = BAND[slot];
      const lift = LIFT[slot] * top.apart;
      const [cx, bottom] = this.project([px, py + (low + lift) * top.scale, pz + 2 * top.scale]);
      const [edge] = this.project([px + 2.8 * top.scale, py, pz]);
      const [, ceiling] = this.project([px, py + (high + lift) * top.scale, pz - 2 * top.scale]);
      if (Math.abs(x - cx) < edge - cx && y < bottom && y > ceiling) return slot;
    }
    return null;
  }

  private draw(name: string, model: Mat4, material: Material, alpha = 1, fins = 0) {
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
  private drawSpun(name: string, model: Mat4, material: Material, blur: number) {
    const { gl } = this;
    if (blur < 0.02) return this.draw(name, model, material);
    gl.enable(gl.BLEND);
    this.draw(`${name}~`, model, material, Math.min(1, blur * 2.5), 1);
    const ghost = 1 - 0.7 * Math.min(1, Math.max(0, (blur - 0.3) / 0.7));
    gl.colorMask(false, false, false, false);
    this.draw(name, model, material);
    gl.colorMask(true, true, true, true);
    this.draw(name, model, material, ghost);
    gl.disable(gl.BLEND);
  }

  private drawTop(top: TopPose) {
    const axis: Vec3 = [Math.sin(top.tilt) * Math.cos(top.phase), Math.cos(top.tilt), Math.sin(top.tilt) * Math.sin(top.phase)];
    const place = (lift: number, x = 0, size = 1, twist = 0): Mat4 => {
      const angle = top.angle + twist;
      const s = top.scale * size;
      const c = Math.cos(angle), d = Math.sin(angle);
      const X = lean([c, 0, d], axis);
      const Z = lean([-d, 0, c], axis);
      const h = lift * top.scale;
      const [px, py, pz] = top.position;
      return new Float32Array([
        X[0] * s, X[1] * s, X[2] * s, 0,
        axis[0] * s, axis[1] * s, axis[2] * s, 0,
        Z[0] * s, Z[1] * s, Z[2] * s, 0,
        px + axis[0] * h + x * top.scale, py + axis[1] * h, pz + axis[2] * h, 1,
      ]);
    };
    const { build, slide, apart, blur, twist } = top;
    const plastic: Material = { color: top.color, metal: 0, brush: 0 };

    const base = place(0, slide.tip.x, slide.tip.size);
    this.draw(build.tip.id, base, GRAPHITE);
    this.draw(`${build.tip.id}-foot`, base, build.tip.id === 'flat' ? RUBBER : STEEL);
    this.draw('gear', place(0), DARK_STEEL);
    if (apart > 0.05) {
      const m = place(2.3);
      const long = LIFT.chip * apart;
      m[4] *= long; m[5] *= long; m[6] *= long;
      this.draw('axle', m, DARK_STEEL);
    }
    this.drawSpun(build.disk.id, place(LIFT.disk * apart, slide.disk.x, slide.disk.size), STEEL, blur);
    this.drawSpun(build.ring.id, place(LIFT.ring * apart, slide.ring.x, slide.ring.size, twist), plastic, blur);
    this.drawSpun('chip', place(LIFT.chip * apart, 0, 1, twist), IVORY, blur);
  }

  private drawSparks(sparks: Spark[]) {
    const { gl } = this;
    if (!sparks.length) return;
    const m = this.viewProjection;
    const ratio = this.canvas.width / this.canvas.height;
    const clip = ([x, y, z]: Vec3) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * ratio, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w];
    };
    const data = new Float32Array(sparks.length * 18);
    sparks.forEach((spark, i) => {
      const [ax, ay] = clip(spark.a);
      const [bx, by] = clip(spark.b);
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const w = 0.0055;
      const nx = (-(by - ay) / l) * w, ny = ((bx - ax) / l) * w;
      // Bright straw at the head cooling to burnt orange, dark enough to read on paper.
      const hot = spark.life;
      const rgb = [0.95 * hot + 0.55 * (1 - hot), 0.55 * hot + 0.16 * (1 - hot), 0.12];
      const alpha = Math.min(1, spark.life * 1.8);
      data.set([(ax + nx) / ratio, ay + ny, ...rgb, alpha, (ax - nx) / ratio, ay - ny, ...rgb, alpha, bx / ratio, by, ...rgb, 0], i * 18);
    });
    gl.useProgram(this.sparkProgram);
    gl.bindVertexArray(this.sparkArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, sparks.length * 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  render(frame: Frame) {
    const { gl, canvas, uniforms: u } = this;
    if (gl.isContextLost()) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.aim(frame.view, frame.arena);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.uView, false, this.viewProjection);
    gl.uniform3fv(u.uEye, this.eye);
    const shadows = new Float32Array(8);
    frame.tops.slice(0, 2).forEach((top, i) => {
      shadows.set([top.position[0], top.position[1] + top.scale, top.position[2], 2.3 * top.scale], i * 4);
    });
    gl.uniform4fv(u.uShadow, shadows);

    gl.uniform1f(u.uPresence, frame.presence);
    if (frame.arena === 'stadium') {
      gl.uniform1f(u.uFloor, 2);
      this.draw('stadium', IDENTITY, PLASTIC);
    } else {
      gl.uniform1f(u.uFloor, 1);
      this.draw('kadai', IDENTITY, STEEL);
      this.draw('handles', IDENTITY, { ...STEEL, brush: 0 });
    }
    gl.uniform1f(u.uFloor, 0);
    gl.uniform1f(u.uPresence, 1);
    for (const top of [...frame.tops].sort((a, b) => a.position[2] - b.position[2])) this.drawTop(top);
    this.drawSparks(frame.sparks);
  }
}

export const floorAt = (arena: ArenaId, x: number, y: number) => drawnHeight(arenas[arena], Math.hypot(x, y));
