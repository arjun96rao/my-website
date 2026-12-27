import { BRICK_CHAPTERS, BRICK_UNIT } from '../../data/bricks';
import { createBrickGeometry, type BrickMeshData } from './geometry';
import {
  hexToRgb,
  intersectRayAabb,
  mat4BrickTransform,
  mat4Create,
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
  transformDirection,
  transformPoint,
  type Mat4,
  type Vec3,
} from './math';
import {
  BRICK_FRAG,
  BRICK_VERT,
  DEPTH_FRAG,
  DEPTH_VERT,
  GROUND_FRAG,
  GROUND_VERT,
} from './shaders';

interface BrickGpu {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
  mesh: BrickMeshData;
  baseCenter: Vec3;
  color: Vec3;
  studCount: [number, number];
  layer: number;
}

export interface BrickPose {
  /** Offset from resting world position */
  dx: number;
  dy: number;
  dz: number;
  /** Tilt around local center */
  rx: number;
  rz: number;
  /** Hover / keyboard focus emphasis (0..1) */
  highlight: number;
  /** Selection state (0..1) */
  selected: number;
  /** Gallery quiet dim when another brick is selected (0..1) */
  dim: number;
}

export interface CameraOrbit {
  azimuth: number;
  elevation: number;
  distance: number;
}

const SHADOW_SIZE = 1024;
const LIGHT_DIR: Vec3 = [0.5, 0.79, 0.35];

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('WebGL shader creation failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s) || 'Unknown compile error';
    gl.deleteShader(s);
    throw new Error(info);
  }
  return s;
}

function createProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL program creation failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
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

  private width = 1;
  private height = 1;

  // Sculpture visual center in world space
  private readonly center: Vec3 = [0, 31.0, 0];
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
  private disposed = false;

  // Cached uniform / attribute locations
  private dLoc: Record<string, WebGLUniformLocation | null> = {};
  private dAttrPos = -1;
  private bLoc: Record<string, WebGLUniformLocation | null> = {};
  private bAttr = { pos: -1, norm: -1, ao: -1 };
  private gLoc: Record<string, WebGLUniformLocation | null> = {};
  private gAttrPos = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initGl();
  }

  public isReady(): boolean {
    return this.gl !== null && !this.disposed;
  }

  public initGl(): boolean {
    if (this.gl && !this.gl.isContextLost()) return true;

    const opts: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    };

    const gl =
      (this.canvas.getContext('webgl2', opts) as WebGLRenderingContext | null) ||
      (this.canvas.getContext('webgl', opts) as WebGLRenderingContext | null);

    if (!gl) return false;
    this.gl = gl;
    this.disposed = false;

    this.depthProg = createProgram(gl, DEPTH_VERT, DEPTH_FRAG);
    this.brickProg = createProgram(gl, BRICK_VERT, BRICK_FRAG);
    this.groundProg = createProgram(gl, GROUND_VERT, GROUND_FRAG);

    this.dAttrPos = gl.getAttribLocation(this.depthProg, 'aPos');
    this.dLoc = {
      uLightMvp: gl.getUniformLocation(this.depthProg, 'uLightMvp'),
    };

    this.bAttr = {
      pos: gl.getAttribLocation(this.brickProg, 'aPos'),
      norm: gl.getAttribLocation(this.brickProg, 'aNorm'),
      ao: gl.getAttribLocation(this.brickProg, 'aAo'),
    };
    this.bLoc = {
      uModel: gl.getUniformLocation(this.brickProg, 'uModel'),
      uViewProj: gl.getUniformLocation(this.brickProg, 'uViewProj'),
      uLightVp: gl.getUniformLocation(this.brickProg, 'uLightVp'),
      uShadowMap: gl.getUniformLocation(this.brickProg, 'uShadowMap'),
      uCameraPos: gl.getUniformLocation(this.brickProg, 'uCameraPos'),
      uBaseColor: gl.getUniformLocation(this.brickProg, 'uBaseColor'),
      uStudCount: gl.getUniformLocation(this.brickProg, 'uStudCount'),
      uHighlight: gl.getUniformLocation(this.brickProg, 'uHighlight'),
      uDim: gl.getUniformLocation(this.brickProg, 'uDim'),
      uSelected: gl.getUniformLocation(this.brickProg, 'uSelected'),
      uShadowTexel: gl.getUniformLocation(this.brickProg, 'uShadowTexel'),
    };

    this.gAttrPos = gl.getAttribLocation(this.groundProg, 'aPos');
    this.gLoc = {
      uViewProj: gl.getUniformLocation(this.groundProg, 'uViewProj'),
      uLightVp: gl.getUniformLocation(this.groundProg, 'uLightVp'),
      uShadowMap: gl.getUniformLocation(this.groundProg, 'uShadowMap'),
      uShadowTexel: gl.getUniformLocation(this.groundProg, 'uShadowTexel'),
      uBaseCenter: gl.getUniformLocation(this.groundProg, 'uBaseCenter'),
      uBaseHalf: gl.getUniformLocation(this.groundProg, 'uBaseHalf'),
      uBaseLift: gl.getUniformLocation(this.groundProg, 'uBaseLift'),
    };

    this.initShadowTarget(gl);
    this.initGroundMesh(gl);
    this.initBrickMeshes(gl);
    this.setupLightMatrix();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    return true;
  }

  private initShadowTarget(gl: WebGLRenderingContext): void {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    const rb = gl.createRenderbuffer();
    if (!tex || !fbo || !rb) throw new Error('Shadow target allocation failed');

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      SHADOW_SIZE,
      SHADOW_SIZE,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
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

    this.shadowTex = tex;
    this.shadowFbo = fbo;
    this.shadowDepthRb = rb;
  }

  private initGroundMesh(gl: WebGLRenderingContext): void {
    const s = 66;
    const verts = new Float32Array([
      -s, 0, -s,
      -s, 0, s,
      s, 0, s,
      -s, 0, -s,
      s, 0, s,
      s, 0, -s,
    ]);
    const vbo = gl.createBuffer();
    if (!vbo) throw new Error('Ground buffer failed');
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.groundVbo = vbo;
  }

  private initBrickMeshes(gl: WebGLRenderingContext): void {
    const pitch = BRICK_UNIT.pitch;
    const brickH = BRICK_UNIT.height;
    // Grid footprint is x:[0..4), z:[0..4) -> center around (2.0, 2.0)
    const gridCenterX = 2.0;
    const gridCenterZ = 2.0;

    this.bricks = [];
    this.modelMats = [];

    for (const ch of BRICK_CHAPTERS) {
      const mesh = createBrickGeometry(ch.w, ch.d);
      const vbo = gl.createBuffer();
      const ibo = gl.createBuffer();
      if (!vbo || !ibo) throw new Error('Brick buffer failed');

      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

      const cx = (ch.gx + ch.w * 0.5 - gridCenterX) * pitch;
      const cy = ch.gy * brickH;
      const cz = (ch.gz + ch.d * 0.5 - gridCenterZ) * pitch;

      this.bricks.push({
        vbo,
        ibo,
        indexCount: mesh.indices.length,
        mesh,
        baseCenter: [cx, cy, cz],
        color: hexToRgb(ch.color),
        studCount: [ch.w, ch.d],
        layer: ch.gy,
      });
      this.modelMats.push(mat4Create());
    }
  }

  private setupLightMatrix(): void {
    const len = Math.hypot(LIGHT_DIR[0], LIGHT_DIR[1], LIGHT_DIR[2]);
    const dist = 125;
    const eye: Vec3 = [
      (LIGHT_DIR[0] / len) * dist,
      this.center[1] + (LIGHT_DIR[1] / len) * dist,
      (LIGHT_DIR[2] / len) * dist,
    ];
    mat4LookAt(this.lightViewMat, eye, [0, 26, 0], [0, 1, 0]);
    mat4Ortho(this.lightProjMat, -56, 56, -56, 56, 25, 220);
    mat4Multiply(this.lightVpMat, this.lightProjMat, this.lightViewMat);
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
  }

  public render(orbit: CameraOrbit, poses: BrickPose[]): void {
    const gl = this.gl;
    if (!gl || this.disposed || gl.isContextLost()) return;

    const aspect = this.width / Math.max(1, this.height);
    // Low-distortion architectural lens (26 deg vertical FOV)
    const fovy = (26 * Math.PI) / 180;
    // Slight framing compensation on narrow viewports so extracted bricks stay inside frame
    const distScale = aspect < 0.92 ? 0.92 / Math.max(0.68, aspect) : 1.0;
    const dist = orbit.distance * distScale;

    const ce = Math.cos(orbit.elevation);
    const se = Math.sin(orbit.elevation);
    const ca = Math.cos(orbit.azimuth);
    const sa = Math.sin(orbit.azimuth);

    this.cameraPos = [
      this.center[0] + dist * ce * sa,
      this.center[1] + dist * se,
      this.center[2] + dist * ce * ca,
    ];

    mat4Perspective(this.projMat, fovy, aspect, 10, 600);
    mat4LookAt(this.viewMat, this.cameraPos, this.center, [0, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);
    mat4Invert(this.invViewProjMat, this.viewProjMat);

    // Update world transforms for each brick
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      const p = poses[i];
      mat4BrickTransform(
        this.modelMats[i],
        b.baseCenter[0] + p.dx,
        b.baseCenter[1] + p.dy,
        b.baseCenter[2] + p.dz,
        p.rx,
        p.rz,
        BRICK_UNIT.height * 0.5,
      );
    }

    // 1. Shadow depth pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(this.depthProg);
    gl.enableVertexAttribArray(this.dAttrPos);

    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      mat4Multiply(this.tmpMat, this.lightVpMat, this.modelMats[i]);
      gl.uniformMatrix4fv(this.dLoc.uLightMvp, false, this.tmpMat);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
      gl.vertexAttribPointer(this.dAttrPos, 3, gl.FLOAT, false, 28, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
      gl.drawElements(gl.TRIANGLES, b.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.disableVertexAttribArray(this.dAttrPos);

    // 2. Main transparent-paper studio pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);

    // 2a. Transparent contact shadow ground plane
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.groundProg);
    gl.enableVertexAttribArray(this.gAttrPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundVbo);
    gl.vertexAttribPointer(this.gAttrPos, 3, gl.FLOAT, false, 0, 0);

    const baseBrick = this.bricks[0];
    const basePose = poses[0];
    gl.uniformMatrix4fv(this.gLoc.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(this.gLoc.uLightVp, false, this.lightVpMat);
    gl.uniform1i(this.gLoc.uShadowMap, 0);
    gl.uniform1f(this.gLoc.uShadowTexel, 1 / SHADOW_SIZE);
    gl.uniform2f(
      this.gLoc.uBaseCenter,
      baseBrick.baseCenter[0] + basePose.dx,
      baseBrick.baseCenter[2] + basePose.dz,
    );
    gl.uniform2f(this.gLoc.uBaseHalf, baseBrick.mesh.halfWidth, baseBrick.mesh.halfDepth);
    gl.uniform1f(this.gLoc.uBaseLift, Math.max(0, basePose.dy));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(this.gAttrPos);

    // 2b. Opaque satin ABS bricks
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(this.brickProg);
    gl.enableVertexAttribArray(this.bAttr.pos);
    gl.enableVertexAttribArray(this.bAttr.norm);
    gl.enableVertexAttribArray(this.bAttr.ao);

    gl.uniformMatrix4fv(this.bLoc.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(this.bLoc.uLightVp, false, this.lightVpMat);
    gl.uniform1i(this.bLoc.uShadowMap, 0);
    gl.uniform3f(this.bLoc.uCameraPos, this.cameraPos[0], this.cameraPos[1], this.cameraPos[2]);
    gl.uniform1f(this.bLoc.uShadowTexel, 1 / SHADOW_SIZE);

    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      const p = poses[i];
      gl.uniformMatrix4fv(this.bLoc.uModel, false, this.modelMats[i]);
      gl.uniform3f(this.bLoc.uBaseColor, b.color[0], b.color[1], b.color[2]);
      gl.uniform2f(this.bLoc.uStudCount, b.studCount[0], b.studCount[1]);
      gl.uniform1f(this.bLoc.uHighlight, p.highlight);
      gl.uniform1f(this.bLoc.uDim, p.dim);
      gl.uniform1f(this.bLoc.uSelected, p.selected);

      gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
      gl.vertexAttribPointer(this.bAttr.pos, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(this.bAttr.norm, 3, gl.FLOAT, false, 28, 12);
      gl.vertexAttribPointer(this.bAttr.ao, 1, gl.FLOAT, false, 28, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
      gl.drawElements(gl.TRIANGLES, b.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.disableVertexAttribArray(this.bAttr.pos);
    gl.disableVertexAttribArray(this.bAttr.norm);
    gl.disableVertexAttribArray(this.bAttr.ao);
  }

  /**
   * Exact analytical ray-OBB picking in each brick's current animated transform.
   * Accepts normalized CSS coordinates relative to the canvas element.
   */
  public pick(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return -1;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;

    const pNear = transformPoint(this.invViewProjMat, ndcX, ndcY, -1);
    const pFar = transformPoint(this.invViewProjMat, ndcX, ndcY, 1);
    let rdx = pFar[0] - pNear[0];
    let rdy = pFar[1] - pNear[1];
    let rdz = pFar[2] - pNear[2];
    const rLen = Math.hypot(rdx, rdy, rdz) || 1;
    rdx /= rLen;
    rdy /= rLen;
    rdz /= rLen;

    let bestIdx = -1;
    let bestT = Infinity;

    for (let i = 0; i < this.bricks.length; i++) {
      if (!mat4Invert(this.invModelMat, this.modelMats[i])) continue;
      const localOrigin = transformPoint(this.invModelMat, pNear[0], pNear[1], pNear[2]);
      const localDir = transformDirection(this.invModelMat, rdx, rdy, rdz);
      const { halfWidth, halfDepth, studTopY } = this.bricks[i].mesh;

      // Slight hit-padding (+0.35) makes touch tapping on edges effortless
      const pad = 0.35;
      const t = intersectRayAabb(
        localOrigin,
        localDir,
        -halfWidth - pad,
        -0.1,
        -halfDepth - pad,
        halfWidth + pad,
        studTopY + 0.15,
        halfDepth + pad,
      );
      if (t >= 0 && t < bestT) {
        bestT = t;
        bestIdx = i;
      }
    }

    return bestIdx;
  }

  public dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    this.disposed = true;

    for (const b of this.bricks) {
      gl.deleteBuffer(b.vbo);
      gl.deleteBuffer(b.ibo);
    }
    this.bricks = [];

    if (this.groundVbo) gl.deleteBuffer(this.groundVbo);
    if (this.shadowTex) gl.deleteTexture(this.shadowTex);
    if (this.shadowDepthRb) gl.deleteRenderbuffer(this.shadowDepthRb);
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.depthProg) gl.deleteProgram(this.depthProg);
    if (this.brickProg) gl.deleteProgram(this.brickProg);
    if (this.groundProg) gl.deleteProgram(this.groundProg);

    this.groundVbo = null;
    this.shadowTex = null;
    this.shadowDepthRb = null;
    this.shadowFbo = null;
    this.depthProg = null;
    this.brickProg = null;
    this.groundProg = null;
    this.gl = null;
  }
}
