import { BRICK_CHAPTERS, BRICK_UNIT } from '../../data/bricks';
import { createBrickGeometry, type BrickMeshData } from './geometry';
import {
  hexToRgb, intersectRayAabb, mat4BrickTransform, mat4Create, mat4Invert,
  mat4LookAt, mat4Multiply, mat4Ortho, mat4Perspective, transformDirection, transformPoint,
  type Mat4, type Vec3,
} from './math';
import { BRICK_FRAG, BRICK_VERT, DEPTH_FRAG, DEPTH_VERT, GROUND_FRAG, GROUND_VERT } from './shaders';

interface BrickGpu {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
  mesh: BrickMeshData;
  baseCenter: Vec3;
  color: Vec3;
  studCount: [number, number];
}

export interface BrickPose {
  dx: number; dy: number; dz: number; rx: number; rz: number; highlight: number; selected: number;
}

export interface CameraOrbit { azimuth: number; elevation: number; distance: number; }

const SHADOW_SIZE = 1024;
const LIGHT_DIR: Vec3 = [0.30, 0.90, 0.30];

// Defer status checks so all shaders compile and link in parallel during startup.
function startProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string, attribs: string[]): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) throw new Error('WebGL program allocation failed');
  gl.shaderSource(vs, vertSrc); gl.compileShader(vs);
  gl.shaderSource(fs, fragSrc); gl.compileShader(fs);
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  attribs.forEach((name, i) => gl.bindAttribLocation(prog, i, name));
  gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  return prog;
}

export class BrickRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private depthProg: WebGLProgram | null = null;
  private brickProg: WebGLProgram | null = null;
  private groundProg: WebGLProgram | null = null;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowTex: WebGLTexture | null = null;
  private shadowDepthRb: WebGLRenderbuffer | null = null;
  private groundVbo: WebGLBuffer | null = null;
  private bricks: BrickGpu[] = [];
  private modelMats: Mat4[] = [];
  private prevPoses = new Float32Array(BRICK_CHAPTERS.length * 5);

  private width = 1;
  private height = 1;
  private ready = false;
  private uniformsReady = false;
  private shadowDirty = true;

  private readonly center: Vec3 = [0, 30.2, 0];
  private readonly projMat = mat4Create();
  private readonly viewMat = mat4Create();
  private readonly viewProjMat = mat4Create();
  private readonly invViewProjMat = mat4Create();
  private readonly lightViewMat = mat4Create();
  private readonly lightProjMat = mat4Create();
  private readonly lightVpMat = mat4Create();
  private readonly tmpMat = mat4Create();
  private readonly invModelMat = mat4Create();
  private cameraPos: Vec3 = [0, 0, 1];
  private dLoc: Record<string, WebGLUniformLocation | null> = {};
  private bLoc: Record<string, WebGLUniformLocation | null> = {};
  private gLoc: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initGl();
  }

  public isReady(): boolean {
    return this.ready && this.gl !== null && !this.gl.isContextLost();
  }

  public handleContextLost(): void {
    this.ready = this.uniformsReady = false;
    this.shadowDirty = true;
    this.gl = null;
    this.bricks = [];
    this.groundVbo = this.shadowTex = this.shadowDepthRb = this.shadowFbo = null;
    this.depthProg = this.brickProg = this.groundProg = null;
  }

  public initGl(): boolean {
    if (this.isReady()) return true;
    const opts: WebGLContextAttributes = {
      alpha: true, antialias: true, depth: true,
      premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false,
    };
    const gl =
      (this.canvas.getContext('webgl2', opts) as WebGLRenderingContext | null) ||
      (this.canvas.getContext('webgl', opts) as WebGLRenderingContext | null);
    if (!gl || gl.isContextLost()) return false;

    this.gl = gl;
    this.uniformsReady = false;
    this.shadowDirty = true;
    this.prevPoses.fill(NaN);

    this.depthProg = startProgram(gl, DEPTH_VERT, DEPTH_FRAG, ['aPos']);
    this.brickProg = startProgram(gl, BRICK_VERT, BRICK_FRAG, ['aPos', 'aNorm', 'aAo']);
    this.groundProg = startProgram(gl, GROUND_VERT, GROUND_FRAG, ['aPos']);

    const tex = gl.createTexture(), fbo = gl.createFramebuffer(), rb = gl.createRenderbuffer();
    if (!tex || !fbo || !rb) throw new Error('Shadow target allocation failed');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADOW_SIZE, SHADOW_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowTex = tex; this.shadowFbo = fbo; this.shadowDepthRb = rb;

    const s = 56, groundVbo = gl.createBuffer();
    if (!groundVbo) throw new Error('Ground buffer failed');
    gl.bindBuffer(gl.ARRAY_BUFFER, groundVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-s, 0, -s, -s, 0, s, s, 0, s, -s, 0, -s, s, 0, s, s, 0, -s]), gl.STATIC_DRAW);
    this.groundVbo = groundVbo;

    const { pitch, height } = BRICK_UNIT;
    this.bricks = [];
    this.modelMats = [];
    for (const ch of BRICK_CHAPTERS) {
      const mesh = createBrickGeometry(ch.w, ch.d);
      const vbo = gl.createBuffer(), ibo = gl.createBuffer();
      if (!vbo || !ibo) throw new Error('Brick buffer failed');
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      this.bricks.push({
        vbo, ibo, indexCount: mesh.indices.length, mesh,
        baseCenter: [(ch.gx + ch.w * 0.5 - 2) * pitch, ch.gy * height, (ch.gz + ch.d * 0.5 - 2) * pitch],
        color: hexToRgb(ch.color),
        studCount: [ch.w, ch.d],
      });
      this.modelMats.push(mat4Create());
    }

    const len = Math.hypot(...LIGHT_DIR), dist = 125;
    mat4LookAt(this.lightViewMat, [
      (LIGHT_DIR[0] / len) * dist, this.center[1] + (LIGHT_DIR[1] / len) * dist, (LIGHT_DIR[2] / len) * dist,
    ], [0, 26, 0], [0, 1, 0]);
    mat4Ortho(this.lightProjMat, -56, 56, -56, 56, 25, 220);
    mat4Multiply(this.lightVpMat, this.lightProjMat, this.lightViewMat);

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    this.ready = true;
    return true;
  }

  private resolveUniforms(gl: WebGLRenderingContext): boolean {
    const map = (prog: WebGLProgram, names: string[]) =>
      Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
    this.dLoc = map(this.depthProg!, ['uLightMvp']);
    this.bLoc = map(this.brickProg!, [
      'uModel', 'uViewProj', 'uLightVp', 'uShadowMap', 'uCameraPos',
      'uBaseColor', 'uStudCount', 'uHighlight', 'uSelected', 'uShadowTexel',
    ]);
    this.gLoc = map(this.groundProg!, [
      'uViewProj', 'uLightVp', 'uShadowMap', 'uShadowTexel', 'uBaseCenter', 'uBaseHalf', 'uBaseLift',
    ]);
    if (!this.dLoc.uLightMvp || !this.bLoc.uViewProj || !this.gLoc.uViewProj) {
      if ([this.depthProg!, this.brickProg!, this.groundProg!].some((p) => !gl.getProgramParameter(p, gl.LINK_STATUS))) {
        this.ready = false;
        return false;
      }
    }
    this.uniformsReady = true;
    return true;
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.width = w; this.height = h;
  }

  public render(orbit: CameraOrbit, poses: BrickPose[]): void {
    const gl = this.gl;
    if (!this.isReady() || !gl) return;
    if (!this.uniformsReady && !this.resolveUniforms(gl)) return;

    const aspect = this.width / Math.max(1, this.height);
    const dist = orbit.distance * (aspect < 0.92 ? 0.92 / Math.max(0.68, aspect) : 1.0);
    const ce = Math.cos(orbit.elevation), se = Math.sin(orbit.elevation);
    this.cameraPos = [
      this.center[0] + dist * ce * Math.sin(orbit.azimuth),
      this.center[1] + dist * se,
      this.center[2] + dist * ce * Math.cos(orbit.azimuth),
    ];

    mat4Perspective(this.projMat, (26 * Math.PI) / 180, aspect, 10, 600);
    mat4LookAt(this.viewMat, this.cameraPos, this.center, [0, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);
    mat4Invert(this.invViewProjMat, this.viewProjMat);

    let bricksMoved = false;
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i], p = poses[i], o = i * 5;
      if (
        this.prevPoses[o] !== p.dx || this.prevPoses[o + 1] !== p.dy ||
        this.prevPoses[o + 2] !== p.dz || this.prevPoses[o + 3] !== p.rx || this.prevPoses[o + 4] !== p.rz
      ) {
        this.prevPoses[o] = p.dx; this.prevPoses[o + 1] = p.dy;
        this.prevPoses[o + 2] = p.dz; this.prevPoses[o + 3] = p.rx; this.prevPoses[o + 4] = p.rz;
        bricksMoved = true;
        mat4BrickTransform(
          this.modelMats[i],
          b.baseCenter[0] + p.dx, b.baseCenter[1] + p.dy, b.baseCenter[2] + p.dz,
          p.rx, p.rz, BRICK_UNIT.height * 0.5,
        );
      }
    }

    if (this.shadowDirty || bricksMoved) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(this.depthProg);
      gl.enableVertexAttribArray(0);
      for (let i = 0; i < this.bricks.length; i++) {
        const b = this.bricks[i];
        mat4Multiply(this.tmpMat, this.lightVpMat, this.modelMats[i]);
        gl.uniformMatrix4fv(this.dLoc.uLightMvp, false, this.tmpMat);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
        gl.drawElements(gl.TRIANGLES, b.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.disableVertexAttribArray(0);
      this.shadowDirty = false;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(this.groundProg);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundVbo);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const baseBrick = this.bricks[0], basePose = poses[0];
    gl.uniformMatrix4fv(this.gLoc.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(this.gLoc.uLightVp, false, this.lightVpMat);
    gl.uniform1i(this.gLoc.uShadowMap, 0);
    gl.uniform1f(this.gLoc.uShadowTexel, 1 / SHADOW_SIZE);
    gl.uniform2f(this.gLoc.uBaseCenter, baseBrick.baseCenter[0] + basePose.dx, baseBrick.baseCenter[2] + basePose.dz);
    gl.uniform2f(this.gLoc.uBaseHalf, baseBrick.mesh.halfWidth, baseBrick.mesh.halfDepth);
    gl.uniform1f(this.gLoc.uBaseLift, Math.max(0, basePose.dy));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(0);

    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.useProgram(this.brickProg);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    gl.uniformMatrix4fv(this.bLoc.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(this.bLoc.uLightVp, false, this.lightVpMat);
    gl.uniform1i(this.bLoc.uShadowMap, 0);
    gl.uniform3f(this.bLoc.uCameraPos, this.cameraPos[0], this.cameraPos[1], this.cameraPos[2]);
    gl.uniform1f(this.bLoc.uShadowTexel, 1 / SHADOW_SIZE);

    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i], p = poses[i];
      gl.uniformMatrix4fv(this.bLoc.uModel, false, this.modelMats[i]);
      gl.uniform3f(this.bLoc.uBaseColor, b.color[0], b.color[1], b.color[2]);
      gl.uniform2f(this.bLoc.uStudCount, b.studCount[0], b.studCount[1]);
      gl.uniform1f(this.bLoc.uHighlight, p.highlight);
      gl.uniform1f(this.bLoc.uSelected, p.selected);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
      gl.drawElements(gl.TRIANGLES, b.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.disableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
  }

  public pick(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return -1;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const pNear = transformPoint(this.invViewProjMat, ndcX, ndcY, -1);
    const pFar = transformPoint(this.invViewProjMat, ndcX, ndcY, 1);
    let rdx = pFar[0] - pNear[0], rdy = pFar[1] - pNear[1], rdz = pFar[2] - pNear[2];
    const rLen = Math.hypot(rdx, rdy, rdz) || 1;
    rdx /= rLen; rdy /= rLen; rdz /= rLen;

    let bestIdx = -1, bestT = Infinity;
    for (let i = 0; i < this.bricks.length; i++) {
      if (!mat4Invert(this.invModelMat, this.modelMats[i])) continue;
      const ro = transformPoint(this.invModelMat, pNear[0], pNear[1], pNear[2]);
      const rd = transformDirection(this.invModelMat, rdx, rdy, rdz);
      const { halfWidth: hw, halfDepth: hd, studTopY } = this.bricks[i].mesh;
      const t = intersectRayAabb(ro, rd, [-hw - 0.35, -0.1, -hd - 0.35], [hw + 0.35, studTopY + 0.15, hd + 0.35]);
      if (t >= 0 && t < bestT) { bestT = t; bestIdx = i; }
    }
    return bestIdx;
  }

  public dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    if (!gl.isContextLost()) {
      for (const b of this.bricks) { gl.deleteBuffer(b.vbo); gl.deleteBuffer(b.ibo); }
      if (this.groundVbo) gl.deleteBuffer(this.groundVbo);
      if (this.shadowTex) gl.deleteTexture(this.shadowTex);
      if (this.shadowDepthRb) gl.deleteRenderbuffer(this.shadowDepthRb);
      if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
      if (this.depthProg) gl.deleteProgram(this.depthProg);
      if (this.brickProg) gl.deleteProgram(this.brickProg);
      if (this.groundProg) gl.deleteProgram(this.groundProg);
    }
    this.handleContextLost();
  }
}
