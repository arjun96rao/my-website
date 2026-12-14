/**
 * The three.js scene of the sculpture: geometry, label atlas, shaders and camera.
 * `renderer-webgl.ts` hosts it in a WebGLRenderer; the two load in parallel as
 * separate chunks, on demand, so the Home page never waits for either.
 *
 * The whole sculpture is one merged geometry. A tiny float texture carries each
 * piece's live offset, ghost amount and colours, so 59 pieces and 608 studs cost a
 * fixed handful of draw calls however they move:
 *   1. solid pieces
 *   2. floor glow
 *   3. depth of the ghosted pieces   (only while something is ghosted)
 *   4. colour of the ghosted pieces  (only while something is ghosted)
 * Edges, stud rims and the face typography are shaded in the same pass as the body,
 * so they can never drift, z-fight or sort wrongly. No shadow maps, no render
 * targets, no post-processing.
 */
// three's per-file source modules (a supported package export): the same classes as
// the bundled build, but tree-shaken per file and split cleanly between chunks.
import { PerspectiveCamera } from "three/src/cameras/PerspectiveCamera.js";
import { FloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RGBAFormat } from "three/src/constants.js";
import { BufferAttribute } from "three/src/core/BufferAttribute.js";
import { BufferGeometry } from "three/src/core/BufferGeometry.js";
import { ShaderMaterial } from "three/src/materials/ShaderMaterial.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { Mesh } from "three/src/objects/Mesh.js";
import { Scene } from "three/src/scenes/Scene.js";
import { CanvasTexture } from "three/src/textures/CanvasTexture.js";
import { DataTexture } from "three/src/textures/DataTexture.js";
import {
  FOV_DEG,
  PIN_R,
  ROOF_BRICK,
  ROOF_PLATE,
  STUD_HEIGHT,
  STUD_PITCH,
  STUD_RADIUS,
  STUD_SEGMENTS,
  TUBE_RI,
  TUBE_RO,
  TUBE_SEGMENTS,
  WALL,
} from "./constants";
import type { FaceKey } from "./blueprint";
import { drawLabel } from "./labels";
import type { Model, Piece } from "./model";
import type { CoreState } from "./physics";
import type { Palette, Ray, ViewState } from "./types";
import { frameFor } from "./view";

// ---------------------------------------------------------------- label atlas
interface AtlasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Atlas {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  /** Pixels per world unit the labels were packed at. */
  readonly scale: number;
  readonly faces: number;
  rectFor(piece: number, key: FaceKey): AtlasRect | null;
  paint(): void;
}

const faceWidth = (p: Piece, key: FaceKey) => (key === "+x" || key === "-x" ? 2 * p.hz : 2 * p.hx);

/**
 * Shelf-packs one label per (brick, face width, overhang) at the largest scale that fits.
 * Red carries the title ink, green the muted subtitle, so the shader can colour and
 * fade them without any alpha fringes.
 */
function buildAtlas(model: Model, width: number, height: number): Atlas {
  const GUTTER = 10;
  const entries: { piece: Piece; wu: number; rect: AtlasRect; drop: boolean }[] = [];
  const rects = new Map<string, AtlasRect>();
  const keyOf = (p: Piece, face: FaceKey) =>
    `${p.index}:${faceWidth(p, face).toFixed(3)}:${p.overhung.includes(face) ? 1 : 0}`;
  for (const p of model.pieces) {
    if (!p.title) continue;
    for (const face of p.faces) {
      const key = keyOf(p, face);
      if (!rects.has(key)) {
        const rect = { x: 0, y: 0, w: 0, h: 0 };
        rects.set(key, rect);
        entries.push({ piece: p, wu: faceWidth(p, face), rect, drop: p.overhung.includes(face) });
      }
    }
  }
  entries.sort((a, b) => b.wu - a.wu);

  let scale = 260;
  for (; scale >= 48; scale -= 4) {
    let x = GUTTER;
    let y = GUTTER;
    let fits = true;
    for (const e of entries) {
      const w = Math.round(e.wu * scale);
      const h = Math.round(e.piece.h * scale);
      if (x + w + GUTTER > width) {
        x = GUTTER;
        y += h + GUTTER;
      }
      if (y + h + GUTTER > height) {
        fits = false;
        break;
      }
      e.rect.x = x;
      e.rect.y = y;
      e.rect.w = w;
      e.rect.h = h;
      x += w + GUTTER;
    }
    if (fits) break;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const paint = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    for (const e of entries) {
      drawLabel(
        ctx, e.rect.x, e.rect.y, e.rect.w, e.rect.h,
        { title: e.piece.title ?? "", sub: model.eras[e.piece.era].title, drop: e.drop },
        { title: "#ff0000", sub: "#00ff00" },
      );
    }
  };
  paint();

  return {
    canvas,
    width,
    height,
    scale,
    faces: entries.length,
    rectFor: (piece, key) => rects.get(keyOf(model.pieces[piece], key)) ?? null,
    paint,
  };
}

// ------------------------------------------------------------------- geometry
/** No edge band: every distance to a face border is far away. */
const FAR = 1000;

class MeshBuilder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly face: number[] = [];
  readonly meta: number[] = [];
  readonly idx: number[] = [];
  piece = 0;

  /** `f0..f3` are (u, v, width, height) across the face, used for the edge band. */
  vert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    shade: number, edge = 0,
    f0 = FAR, f1 = FAR, f2 = 2 * FAR, f3 = 2 * FAR,
    u = -1, v = -1,
  ): number {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    this.face.push(f0, f1, f2, f3);
    this.meta.push(this.piece, shade, edge);
    return i;
  }

  /** Adds a triangle wound to face the way its vertex normals point. */
  tri(a: number, b: number, c: number) {
    const p = this.pos;
    const n = this.nor;
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const facing =
      cx * (n[a * 3] + n[b * 3] + n[c * 3]) +
      cy * (n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1]) +
      cz * (n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]);
    if (facing < 0) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

/** Per side face: bottom-left corner as seen from outside, the "right" axis, and the normal. */
function sideFrame(p: Piece, key: FaceKey) {
  const x0 = p.cx - p.hx, x1 = p.cx + p.hx, z0 = p.cz - p.hz, z1 = p.cz + p.hz;
  switch (key) {
    case "+z": return { ox: x0, oz: z1, rx: 1, rz: 0, len: 2 * p.hx, nx: 0, nz: 1 };
    case "-z": return { ox: x1, oz: z0, rx: -1, rz: 0, len: 2 * p.hx, nx: 0, nz: -1 };
    case "+x": return { ox: x1, oz: z1, rx: 0, rz: -1, len: 2 * p.hz, nx: 1, nz: 0 };
    default: return { ox: x0, oz: z0, rx: 0, rz: 1, len: 2 * p.hz, nx: -1, nz: 0 };
  }
}

function addPiece(b: MeshBuilder, p: Piece, atlas: Atlas) {
  b.piece = p.index;
  const x0 = p.cx - p.hx, x1 = p.cx + p.hx, z0 = p.cz - p.hz, z1 = p.cz + p.hz;
  const y0 = p.y0, y1 = p.y0 + p.h;
  const W = 2 * p.hx, D = 2 * p.hz;

  // Four side walls, with the label mapped onto the faces that carry one.
  for (const key of ["+z", "-z", "+x", "-x"] as const) {
    const f = sideFrame(p, key);
    const rect = p.faces.includes(key) ? atlas.rectFor(p.index, key) : null;
    const corner = (s: number, t: number) => {
      const u = rect ? (rect.x + s * rect.w) / atlas.width : -1;
      const v = rect ? 1 - (rect.y + (1 - t) * rect.h) / atlas.height : -1;
      return b.vert(
        f.ox + f.rx * f.len * s, y0 + p.h * t, f.oz + f.rz * f.len * s,
        f.nx, 0, f.nz, 1, 1, f.len * s, p.h * t, f.len, p.h, u, v,
      );
    };
    b.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1));
  }

  // Top.
  b.quad(
    b.vert(x0, y1, z0, 0, 1, 0, 1, 1, 0, 0, W, D),
    b.vert(x1, y1, z0, 0, 1, 0, 1, 1, W, 0, W, D),
    b.vert(x1, y1, z1, 0, 1, 0, 1, 1, W, D, W, D),
    b.vert(x0, y1, z1, 0, 1, 0, 1, 1, 0, D, W, D),
  );

  // Hollow underside: rim, cavity walls and ceiling.
  const roof = p.kind === "plate" ? ROOF_PLATE : ROOF_BRICK;
  const yc = y1 - roof;
  const ix0 = x0 + WALL, ix1 = x1 - WALL, iz0 = z0 + WALL, iz1 = z1 - WALL;
  const outer = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const inner = [[ix0, iz0], [ix1, iz0], [ix1, iz1], [ix0, iz1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // Rim: only its outer border gets the edge band.
    b.quad(
      b.vert(outer[i][0], y0, outer[i][1], 0, -1, 0, 0.8, 0.8, FAR, 0),
      b.vert(outer[j][0], y0, outer[j][1], 0, -1, 0, 0.8, 0.8, FAR, 0),
      b.vert(inner[j][0], y0, inner[j][1], 0, -1, 0, 0.8, 0.8, FAR, WALL),
      b.vert(inner[i][0], y0, inner[i][1], 0, -1, 0, 0.8, 0.8, FAR, WALL),
    );
    // Cavity wall, facing the middle of the piece.
    const mx = p.cx - (inner[i][0] + inner[j][0]) / 2;
    const mz = p.cz - (inner[i][1] + inner[j][1]) / 2;
    const len = Math.hypot(mx, mz) || 1;
    const nx = mx / len, nz = mz / len;
    b.quad(
      b.vert(inner[i][0], y0, inner[i][1], nx, 0, nz, 0.56),
      b.vert(inner[j][0], y0, inner[j][1], nx, 0, nz, 0.56),
      b.vert(inner[j][0], yc, inner[j][1], nx, 0, nz, 0.56),
      b.vert(inner[i][0], yc, inner[i][1], nx, 0, nz, 0.56),
    );
  }
  b.quad(
    b.vert(ix0, yc, iz0, 0, -1, 0, 0.42),
    b.vert(ix1, yc, iz0, 0, -1, 0, 0.42),
    b.vert(ix1, yc, iz1, 0, -1, 0, 0.42),
    b.vert(ix0, yc, iz1, 0, -1, 0, 0.42),
  );

  // Studs: smooth wall plus a cap, the rim picked out by the edge band.
  const topY = y1 + STUD_HEIGHT;
  for (let i = 0; i < p.w; i++) {
    for (let j = 0; j < p.d; j++) {
      const sx = p.cx + (i - (p.w - 1) / 2) * STUD_PITCH;
      const sz = p.cz + (j - (p.d - 1) / 2) * STUD_PITCH;
      const base: number[] = [], top: number[] = [], cap: number[] = [];
      for (let q = 0; q < STUD_SEGMENTS; q++) {
        const a = (q / STUD_SEGMENTS) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        const px = sx + STUD_RADIUS * c, pz = sz + STUD_RADIUS * s;
        base.push(b.vert(px, y1, pz, c, 0, s, 1, 0.6, FAR, STUD_HEIGHT));
        top.push(b.vert(px, topY, pz, c, 0, s, 1, 0.6, FAR, 0));
        cap.push(b.vert(px, topY, pz, 0, 1, 0, 1, 0.6, FAR, 0));
      }
      const centre = b.vert(sx, topY, sz, 0, 1, 0, 1, 0.6, FAR, STUD_RADIUS);
      for (let q = 0; q < STUD_SEGMENTS; q++) {
        const r = (q + 1) % STUD_SEGMENTS;
        b.quad(base[q], base[r], top[r], top[q]);
        b.tri(centre, cap[q], cap[r]);
      }
    }
  }

  // Coupling: hollow tubes between the studs of 2×N and wider, solid pins under 1×N.
  const ring = (cx: number, cz: number, ro: number, ri: number) => {
    const ob: number[] = [], ot: number[] = [], bo: number[] = [], bi: number[] = [], ib: number[] = [], it: number[] = [];
    // Width of the end face: wall to wall for a tube, rim to rim for a solid pin.
    const band = ri > 0 ? ro - ri : 2 * ro;
    for (let q = 0; q < TUBE_SEGMENTS; q++) {
      const a = (q / TUBE_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      ob.push(b.vert(cx + ro * c, y0, cz + ro * s, c, 0, s, 0.72));
      ot.push(b.vert(cx + ro * c, yc, cz + ro * s, c, 0, s, 0.72));
      // The end face carries the edge band on its rims, so tubes and pins read from below.
      bo.push(b.vert(cx + ro * c, y0, cz + ro * s, 0, -1, 0, 0.96, 0.55, FAR, 0, 2 * FAR, band));
      if (ri > 0) {
        bi.push(b.vert(cx + ri * c, y0, cz + ri * s, 0, -1, 0, 0.96, 0.55, FAR, band, 2 * FAR, band));
        ib.push(b.vert(cx + ri * c, y0, cz + ri * s, -c, 0, -s, 0.36));
        it.push(b.vert(cx + ri * c, yc, cz + ri * s, -c, 0, -s, 0.36));
      }
    }
    const centre = ri > 0 ? -1 : b.vert(cx, y0, cz, 0, -1, 0, 0.96, 0.55, FAR, ro, 2 * FAR, band);
    for (let q = 0; q < TUBE_SEGMENTS; q++) {
      const r = (q + 1) % TUBE_SEGMENTS;
      b.quad(ob[q], ob[r], ot[r], ot[q]);
      if (ri > 0) {
        b.quad(bo[q], bo[r], bi[r], bi[q]);
        b.quad(ib[q], ib[r], it[r], it[q]);
      } else {
        b.tri(centre, bo[q], bo[r]);
      }
    }
  };
  if (p.w >= 2 && p.d >= 2) {
    for (let i = 1; i < p.w; i++) {
      for (let j = 1; j < p.d; j++) {
        ring(p.cx + (i - p.w / 2) * STUD_PITCH, p.cz + (j - p.d / 2) * STUD_PITCH, TUBE_RO, TUBE_RI);
      }
    }
  } else {
    const n = Math.max(p.w, p.d);
    for (let i = 1; i < n; i++) {
      const o = (i - n / 2) * STUD_PITCH;
      ring(p.cx + (p.w > 1 ? o : 0), p.cz + (p.d > 1 ? o : 0), PIN_R, 0);
    }
  }
}

/** Camera pitch (radians) where the base plate starts to turn to glass, and where it is done. */
const UNDER_FROM = -0.6;
const UNDER_FULL = -1.05;

// -------------------------------------------------------------------- shaders
const VERTEX = /* glsl */ `
invariant gl_Position;
uniform highp sampler2D uPieces;
uniform float uGhostPass;
attribute vec4 aFace;
attribute vec3 aMeta;
varying vec3 vN;
varying vec3 vW;
varying vec3 vColor;
varying vec3 vEdgeCol;
varying vec4 vFace;
varying vec4 vFx;
varying vec2 vUv;
varying vec2 vShade;

void main() {
  int id = int(aMeta.x + 0.5);
  vec4 motion = texelFetch(uPieces, ivec2(id, 0), 0); // offset xyz, ghost amount
  vec4 state = texelFetch(uPieces, ivec2(id, 1), 0);  // glow, visible, glass
  vec4 body = texelFetch(uPieces, ivec2(id, 2), 0);   // colour, dark ink flag
  vec4 rim = texelFetch(uPieces, ivec2(id, 3), 0);    // edge colour
  vec3 world = position + motion.xyz;
  vN = normal;
  vW = world;
  vColor = body.rgb;
  vEdgeCol = rim.rgb;
  vFace = aFace;
  vFx = vec4(motion.w, state.x, state.z, body.w);
  vUv = uv;
  vShade = aMeta.yz;
  // A piece belongs to exactly one pass (solid or ghost); the other pass drops it.
  float ghost = step(0.004, max(motion.w, state.z));
  bool drop = state.y < 0.5 || abs(ghost - uGhostPass) > 0.5;
  gl_Position = drop ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uPx;
uniform vec3 uInkLight;
uniform vec3 uInkNavy;
uniform vec3 uBounce;
varying vec3 vN;
varying vec3 vW;
varying vec3 vColor;
varying vec3 vEdgeCol;
varying vec4 vFace;
varying vec4 vFx;
varying vec2 vUv;
varying vec2 vShade;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float dim = vFx.x;
  float glow = vFx.y;

  // Soft studio light: a wrapped key, sky fill and a touch of headlight, plus the
  // floor's bounce, which only reaches the surfaces that face down.
  const vec3 L = vec3(0.2046, 0.7774, 0.5947);
  float key = dot(N, L) * 0.5 + 0.5;
  float bounce = max(-N.y, 0.0);
  float light = 0.40 + 0.52 * key + 0.10 * (N.y * 0.5 + 0.5) + 0.06 * ndv + 0.34 * bounce;
  vec3 col = vColor * light * vShade.x + uBounce * (bounce * 0.07 * vShade.x);

  // Frosted scatter towards grazing angles, and a satin sheen.
  float fr = pow(1.0 - ndv, 2.4);
  col = mix(col, mix(vColor, vec3(1.0), 0.62), fr * 0.36);
  col += vec3(pow(max(dot(N, normalize(L + V)), 0.0), 26.0) * 0.09);

  // Edge band: constant width on screen, the same hue a little brighter.
  vec2 fw = max(fwidth(vFace.xy), vec2(1e-6));
  vec2 border = vec2(min(vFace.x, vFace.z - vFace.x), min(vFace.y, vFace.w - vFace.y)) / fw;
  float edge = (1.0 - smoothstep(uPx, uPx + 1.25, min(border.x, border.y))) * vShade.y;
  col = mix(col, vEdgeCol * (0.84 + 0.16 * light), edge * 0.9);

  // Face typography: red is the title, green the muted subtitle. Dark ink on the light
  // eras turns light as the brick ghosts, where it would otherwise read as a smudge.
  vec4 label = texture2D(uAtlas, vUv) * step(0.0, vUv.x);
  vec3 ink = mix(uInkLight, uInkNavy, vFx.w * (1.0 - smoothstep(0.45, 0.85, dim)));
  float inkMix = max(label.r * 0.95, label.g * 0.62);
  float inked = max(label.r, label.g * 0.7);
  col = mix(col, ink, inkMix);

  // Calm highlight for the inspected brick; its neighbours step back.
  col *= 1.0 + 0.16 * max(glow, 0.0) + 0.22 * min(glow, 0.0);
  col = mix(col, vec3(1.0), max(glow, 0.0) * (0.05 + edge * 0.5));

  // Ghost: luminous frosted glass. The shell lifts to a pale tint of its own hue, so a
  // bright era never turns muddy over the dark stage; edges and type stay crisp.
  vec3 ghostCol = mix(vColor, vec3(1.0), 0.60) * (0.60 + 0.40 * light * vShade.x);
  ghostCol = mix(ghostCol, vec3(1.0), fr * 0.30);
  ghostCol = mix(ghostCol, mix(vEdgeCol, vec3(1.0), 0.22), edge * 0.92);
  ghostCol = mix(ghostCol, ink, inkMix);
  float ghostAlpha = clamp(0.17 + 0.40 * fr + 0.56 * edge + 0.66 * inked, 0.0, 1.0);

  // A whisper of grain keeps the frosted gradients free of banding.
  vec3 outCol = mix(col, ghostCol, dim);
  outCol += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
  // Smoked glass (the base plate seen from below): the flats thin out, the rims stay,
  // so the tubes of the plate stay crisp over the bricks that show through it.
  float alpha = mix(1.0, ghostAlpha, dim);
  alpha *= 1.0 - vFx.z * 0.38 * (1.0 - clamp(edge + fr, 0.0, 1.0));
  gl_FragColor = vec4(outCol, alpha);
}
`;

const FLOOR_VERTEX = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FLOOR_FRAGMENT = /* glsl */ `
uniform vec3 uGlow;
varying vec2 vP;
void main() {
  float r = length(vP);
  float pool = 1.0 - smoothstep(0.0, 11.5, r);
  gl_FragColor = vec4(uGlow, pool * pool * 0.28);
}
`;

// ---------------------------------------------------------------------- scene
export interface SceneCaps {
  readonly maxTextureSize: number;
  readonly maxAnisotropy: number;
  /** Phones and small GPUs get a label atlas of half the area. */
  readonly smallAtlas: boolean;
}

export interface HeroScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly meta: Record<string, string | number>;
  setSize(width: number, height: number, dpr: number): void;
  /** Aims the camera and uploads the live piece state; call right before rendering. */
  update(view: ViewState): void;
  /** Ray through a stage pixel; `at` aims it with an earlier camera instead of the current one. */
  rayAt(x: number, y: number, at?: ViewState): Ray;
  project(x: number, y: number, z: number): [number, number];
  repaintLabels(): void;
  dispose(): void;
}

export type SceneFactory = (model: Model, state: CoreState, palette: Palette, caps: SceneCaps) => HeroScene;

export const createScene: SceneFactory = (model, state, palette, caps) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV_DEG, 1, 1, 200);

  const big = !caps.smallAtlas && caps.maxTextureSize >= 4096;
  const atlas = buildAtlas(model, 2048, big ? 2048 : 1024);
  const atlasTex = new CanvasTexture(atlas.canvas);
  atlasTex.generateMipmaps = true;
  atlasTex.minFilter = LinearMipmapLinearFilter;
  atlasTex.magFilter = LinearFilter;
  atlasTex.anisotropy = Math.min(8, caps.maxAnisotropy);

  // Per-piece rows: 0 offset + ghost, 1 glow + visible + glass, 2 body colour + ink, 3 edge colour.
  const n = model.pieces.length;
  const data = new Float32Array(n * 4 * 4);
  for (let i = 0; i < n; i++) {
    data.set([...palette.body[i], palette.inkDark[i]], (2 * n + i) * 4);
    data.set([...palette.edge[i], 0], (3 * n + i) * 4);
  }
  const dataTex = new DataTexture(data, n, 4, RGBAFormat, FloatType);
  dataTex.minFilter = NearestFilter;
  dataTex.magFilter = NearestFilter;
  dataTex.generateMipmaps = false;
  dataTex.needsUpdate = true;

  const builder = new MeshBuilder();
  for (const p of model.pieces) addPiece(builder, p, atlas);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(builder.pos), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(builder.nor), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(builder.uv), 2));
  geometry.setAttribute("aFace", new BufferAttribute(new Float32Array(builder.face), 4));
  geometry.setAttribute("aMeta", new BufferAttribute(new Float32Array(builder.meta), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(builder.idx), 1));
  const triangles = builder.idx.length / 3;
  const vertices = builder.pos.length / 3;

  const shared = {
    uPieces: { value: dataTex },
    uAtlas: { value: atlasTex },
    uPx: { value: 1 },
    uInkLight: { value: new Vector3(...palette.inkLight) },
    uInkNavy: { value: new Vector3(...palette.inkNavy) },
    uBounce: { value: new Vector3(...palette.floor) },
  };
  const material = (ghostPass: number, extra: { transparent?: boolean; colorWrite?: boolean; depthWrite?: boolean }) =>
    new ShaderMaterial({
      uniforms: { ...shared, uGhostPass: { value: ghostPass } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      ...extra,
    });
  const solidMat = material(0, {});
  // The ghost depth pass shares its program with the ghost colour pass, so the two
  // agree on every depth value and each pixel shows only its nearest ghost surface.
  const ghostDepthMat = material(1, { transparent: true, colorWrite: false });
  const ghostColorMat = material(1, { transparent: true, depthWrite: false });

  const solid = new Mesh(geometry, solidMat);
  const ghostDepth = new Mesh(geometry, ghostDepthMat);
  const ghostColor = new Mesh(geometry, ghostColorMat);
  ghostDepth.renderOrder = 1;
  ghostColor.renderOrder = 2;
  for (const mesh of [solid, ghostDepth, ghostColor]) {
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }

  // Floor: a soft pool of light, seen from above only.
  const F = 13;
  const floorGeo = new BufferGeometry();
  floorGeo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([-F, -0.02, -F, -F, -0.02, F, F, -0.02, F, -F, -0.02, -F, F, -0.02, F, F, -0.02, -F]), 3),
  );
  const floorMat = new ShaderMaterial({
    uniforms: { uGlow: { value: new Vector3(...palette.floor) } },
    vertexShader: FLOOR_VERTEX,
    fragmentShader: FLOOR_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const floor = new Mesh(floorGeo, floorMat);
  floor.frustumCulled = false;
  floor.renderOrder = -1;
  scene.add(floor);

  const scratch = new Vector3();
  let width = 1;
  let height = 1;
  let lastShift = 0;
  /** The camera of the last frame, to put back after a ray is cast with an older one. */
  let shown: ViewState | null = null;
  // Seen from far below, the base plate turns to smoked glass, so the bricks standing
  // on it show their tubes through it.
  const basePlate = model.slabs[0]?.pieces.find((k) => model.pieces[k].kind === "plate") ?? -1;

  function setSize(w: number, h: number, dpr: number) {
    width = w;
    height = h;
    lastShift = 0;
    camera.clearViewOffset();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    shared.uPx.value = 0.55 * dpr;
  }

  function aim(view: ViewState) {
    const frame = frameFor(width, height, view, model);
    if (Math.abs(frame.shift - lastShift) > 0.01) {
      lastShift = frame.shift;
      if (Math.abs(frame.shift) > 0.01) camera.setViewOffset(width, height, 0, frame.shift, width, height);
      else camera.clearViewOffset();
    }
    const cp = Math.cos(view.pitch);
    camera.position.set(
      Math.sin(view.yaw) * cp * frame.dist,
      frame.targetY + Math.sin(view.pitch) * frame.dist,
      Math.cos(view.yaw) * cp * frame.dist,
    );
    camera.lookAt(0, frame.targetY, 0);
    camera.updateMatrixWorld();
  }

  function update(view: ViewState) {
    aim(view);
    shown = { ...view };
    const steep = Math.min(1, Math.max(0, (UNDER_FROM - view.pitch) / (UNDER_FROM - UNDER_FULL)));
    const under = steep * steep * (3 - 2 * steep);
    let ghosts = 0;
    for (let k = 0; k < n; k++) {
      const o = k * 4;
      const glass = k === basePlate ? under : 0;
      data[o] = state.off[k * 3];
      data[o + 1] = state.off[k * 3 + 1];
      data[o + 2] = state.off[k * 3 + 2];
      data[o + 3] = state.dim[k];
      data[n * 4 + o] = state.glow[k];
      data[n * 4 + o + 1] = state.visible[k];
      data[n * 4 + o + 2] = glass;
      // Ghosted or glass pieces are drawn by the two transparent passes.
      if (state.visible[k] && Math.max(state.dim[k], glass) >= 0.004) ghosts++;
    }
    dataTex.needsUpdate = true;
    ghostDepth.visible = ghostColor.visible = ghosts > 0;
  }

  function rayAt(x: number, y: number, at?: ViewState): Ray {
    if (at) aim(at);
    scratch.set((x / width) * 2 - 1, -(y / height) * 2 + 1, 0.5).unproject(camera);
    const o = camera.position;
    const dx = scratch.x - o.x, dy = scratch.y - o.y, dz = scratch.z - o.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const ray = { ox: o.x, oy: o.y, oz: o.z, dx: dx / len, dy: dy / len, dz: dz / len };
    if (at && shown) aim(shown);
    return ray;
  }

  function project(x: number, y: number, z: number): [number, number] {
    scratch.set(x, y, z).project(camera);
    return [((scratch.x + 1) / 2) * width, ((1 - scratch.y) / 2) * height];
  }

  function repaintLabels() {
    atlas.paint();
    atlasTex.needsUpdate = true;
  }

  function dispose() {
    geometry.dispose();
    floorGeo.dispose();
    for (const m of [solidMat, ghostDepthMat, ghostColorMat, floorMat]) m.dispose();
    atlasTex.dispose();
    dataTex.dispose();
  }

  return {
    scene,
    camera,
    meta: {
      triangles,
      vertices,
      atlas: `${atlas.width}×${atlas.height}`,
      labelPxPerUnit: atlas.scale,
      labelFaces: atlas.faces,
    },
    setSize,
    update,
    rayAt,
    project,
    repaintLabels,
    dispose,
  };
};
