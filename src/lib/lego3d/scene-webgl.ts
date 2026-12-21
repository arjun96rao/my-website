/**
 * The three.js scene of the sculpture: geometry, label atlas, shaders and camera.
 * `renderer-webgl.ts` hosts it in a WebGLRenderer; the two load in parallel as
 * separate chunks, on demand, so the Home page never waits for either.
 *
 * Split glass, always on. Every piece is translucent all the time, so nothing is
 * resolved by the depth buffer: there is no depth write and no depth pre-pass, and
 * the tubes, pins and studs inside a brick stay visible through its walls. Order does
 * the work instead:
 *
 *   between pieces  `sort.ts` gives the exact back-to-front order from the planes
 *                   that separate the piece boxes, cached until the camera crosses one.
 *   inside a piece  two passes, back to front. Pass 1 is everything behind the front
 *                   shell: the back-facing outer walls, the cavity, the coupling tubes
 *                   and pins. Pass 2 is the front shell: the front-facing outer walls
 *                   with their bevels and flush text faces, and the studs. Seen from
 *                   below the top of a piece its studs are the farthest thing, so they
 *                   move to the head of pass 1.
 *
 * The whole sculpture is still one vertex buffer and one index buffer, uploaded once.
 * The back walls are a second copy of the shell with inward normals and no label
 * coordinates, so one back-face-culled program draws both passes and a title can
 * never show mirrored through a wall. Each piece is one contiguous run of the index
 * buffer (studs, pass 1, pass 2, studs again), drawn as one range that either starts
 * after the leading studs or stops before the trailing ones. The sorted order only
 * rearranges those ranges: nothing is re-uploaded, and a frame is one draw call per
 * visible piece plus the floor.
 *
 * A small float texture carries each piece's live offset, label opacity, highlight
 * and colours, so motion, focus and a theme crossfade cost one tiny texture upload.
 * No shadow maps, no render targets, no post-processing.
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
  UNFOCUSED_ALPHA_DIM,
  UNFOCUSED_BODY_DIM,
  UNFOCUSED_EDGE_ALPHA_DIM,
  UNFOCUSED_EDGE_DIM,
  WALL,
} from "./constants";
import type { FaceKey } from "./blueprint";
import { drawBrickLabel, drawPlateLabel, invalidateLabelMetrics } from "./labels";
import type { Model, Piece } from "./model";
import type { CoreState } from "./physics";
import { createSorter } from "./sort";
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
 * Shelf-packs one label per (piece, face width, overhang) at the largest scale that
 * fits: brick titles and the era names of the plates. Red carries the ink of the
 * type, green the micro-rule, so the shader can colour and fade each on its own
 * without any alpha fringes.
 */
function buildAtlas(model: Model, width: number, height: number): Atlas {
  const GUTTER = 8;
  const entries: { piece: Piece; wu: number; rect: AtlasRect; drop: boolean }[] = [];
  const rects = new Map<string, AtlasRect>();
  const keyOf = (p: Piece, face: FaceKey) =>
    `${p.index}:${faceWidth(p, face).toFixed(3)}:${p.overhung.includes(face) ? 1 : 0}`;
  for (const p of model.pieces) {
    if (!p.label) continue;
    for (const face of p.faces) {
      const key = keyOf(p, face);
      if (!rects.has(key)) {
        const rect = { x: 0, y: 0, w: 0, h: 0 };
        rects.set(key, rect);
        entries.push({ piece: p, wu: faceWidth(p, face), rect, drop: p.overhung.includes(face) });
      }
    }
  }
  // Tall faces first, so every shelf holds labels of one height.
  entries.sort((a, b) => b.piece.h - a.piece.h || b.wu - a.wu);

  let scale = 240;
  for (; scale >= 40; scale -= 4) {
    let x = GUTTER;
    let y = GUTTER;
    let shelf = 0;
    let fits = true;
    for (const e of entries) {
      const w = Math.round(e.wu * scale);
      const h = Math.round(e.piece.h * scale);
      if (x + w + GUTTER > width) {
        x = GUTTER;
        y += shelf + GUTTER;
        shelf = 0;
      }
      if (x + w + GUTTER > width || y + h + GUTTER > height) {
        fits = false;
        break;
      }
      e.rect.x = x;
      e.rect.y = y;
      e.rect.w = w;
      e.rect.h = h;
      shelf = Math.max(shelf, h);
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
    // Every paint measures afresh, in the font that is loaded now.
    invalidateLabelMetrics();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    for (const e of entries) {
      const { x, y, w, h } = e.rect;
      if (e.piece.kind === "plate") drawPlateLabel(ctx, x, y, w, h, e.piece.label ?? "", "#ff0000");
      else drawBrickLabel(ctx, x, y, w, h, e.piece.label ?? "", e.drop, { title: "#ff0000", rule: "#00ff00" });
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

/** What a surface is, for the glass shader. */
const SHELL = 0;
const SHELL_BACK = 1;
const CAVITY = 2;
const COUPLING = 3;
const STUD = 4;

class MeshBuilder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly face: number[] = [];
  readonly meta: number[] = [];
  /** Index list the triangles are being added to. */
  out: number[] = [];
  piece = 0;
  kind = SHELL;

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
    this.meta.push(this.piece, shade, edge, this.kind);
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
    if (facing < 0) this.out.push(a, c, b);
    else this.out.push(a, b, c);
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

/** Index lists of one piece, each already in back-to-front order. */
interface PieceParts {
  /** Studs: the nearest thing from above, the farthest from below. */
  readonly studs: number[];
  /** Pass 1: back walls of the shell, then the cavity, tubes, pins and rim. */
  readonly behind: number[];
  /** Pass 2: the front shell, with the label faces. */
  readonly shell: number[];
}

function addPiece(b: MeshBuilder, p: Piece, atlas: Atlas): PieceParts {
  const parts: PieceParts = { studs: [], behind: [], shell: [] };
  b.piece = p.index;
  const x0 = p.cx - p.hx, x1 = p.cx + p.hx, z0 = p.cz - p.hz, z1 = p.cz + p.hz;
  const y0 = p.y0, y1 = p.y0 + p.h;
  const W = 2 * p.hx, D = 2 * p.hz;
  const sides = ["+z", "-z", "+x", "-x"] as const;

  // ---- Pass 1 -------------------------------------------------------------
  // Back of the shell: the same walls and top, facing inwards, so front-face culling
  // keeps exactly the ones on the far side. They carry the bevel, never a label.
  b.out = parts.behind;
  b.kind = SHELL_BACK;
  for (const key of sides) {
    const f = sideFrame(p, key);
    const corner = (s: number, t: number) =>
      b.vert(
        f.ox + f.rx * f.len * s, y0 + p.h * t, f.oz + f.rz * f.len * s,
        -f.nx, 0, -f.nz, 0.86, 0.7, f.len * s, p.h * t, f.len, p.h,
      );
    b.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1));
  }
  b.quad(
    b.vert(x0, y1, z0, 0, -1, 0, 0.86, 0.7, 0, 0, W, D),
    b.vert(x1, y1, z0, 0, -1, 0, 0.86, 0.7, W, 0, W, D),
    b.vert(x1, y1, z1, 0, -1, 0, 0.86, 0.7, W, D, W, D),
    b.vert(x0, y1, z1, 0, -1, 0, 0.86, 0.7, 0, D, W, D),
  );

  // Hollow underside: cavity walls and ceiling, a faint inner skin of the same glass.
  b.kind = CAVITY;
  const roof = p.kind === "plate" ? ROOF_PLATE : ROOF_BRICK;
  const yc = y1 - roof;
  const ix0 = x0 + WALL, ix1 = x1 - WALL, iz0 = z0 + WALL, iz1 = z1 - WALL;
  const outer = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const inner = [[ix0, iz0], [ix1, iz0], [ix1, iz1], [ix0, iz1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // Cavity wall, facing the middle of the piece.
    const mx = p.cx - (inner[i][0] + inner[j][0]) / 2;
    const mz = p.cz - (inner[i][1] + inner[j][1]) / 2;
    const len = Math.hypot(mx, mz) || 1;
    const nx = mx / len, nz = mz / len;
    b.quad(
      b.vert(inner[i][0], y0, inner[i][1], nx, 0, nz, 0.8),
      b.vert(inner[j][0], y0, inner[j][1], nx, 0, nz, 0.8),
      b.vert(inner[j][0], yc, inner[j][1], nx, 0, nz, 0.8),
      b.vert(inner[i][0], yc, inner[i][1], nx, 0, nz, 0.8),
    );
  }
  b.quad(
    b.vert(ix0, yc, iz0, 0, -1, 0, 0.7),
    b.vert(ix1, yc, iz0, 0, -1, 0, 0.7),
    b.vert(ix1, yc, iz1, 0, -1, 0, 0.7),
    b.vert(ix0, yc, iz1, 0, -1, 0, 0.7),
  );

  // Coupling: hollow tubes between the studs of 2×N and wider, solid pins under 1×N.
  // Bore first, then the outer wall, then the open end with its luminous rim.
  b.kind = COUPLING;
  const tubeH = yc - y0;
  const ring = (cx: number, cz: number, ro: number, ri: number) => {
    const ob: number[] = [], ot: number[] = [], bo: number[] = [], bi: number[] = [], ib: number[] = [], it: number[] = [];
    // Width of the end face: wall to wall for a tube, rim to rim for a solid pin.
    const band = ri > 0 ? ro - ri : 2 * ro;
    for (let q = 0; q < TUBE_SEGMENTS; q++) {
      const a = (q / TUBE_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      // The outer wall carries the band along its open end only.
      ob.push(b.vert(cx + ro * c, y0, cz + ro * s, c, 0, s, 0.96, 0.75, FAR, 0));
      ot.push(b.vert(cx + ro * c, yc, cz + ro * s, c, 0, s, 0.96, 0.75, FAR, tubeH));
      bo.push(b.vert(cx + ro * c, y0, cz + ro * s, 0, -1, 0, 1, 0.9, FAR, 0, 2 * FAR, band));
      if (ri > 0) {
        bi.push(b.vert(cx + ri * c, y0, cz + ri * s, 0, -1, 0, 1, 0.9, FAR, band, 2 * FAR, band));
        ib.push(b.vert(cx + ri * c, y0, cz + ri * s, -c, 0, -s, 0.7));
        it.push(b.vert(cx + ri * c, yc, cz + ri * s, -c, 0, -s, 0.7));
      }
    }
    const centre = ri > 0 ? -1 : b.vert(cx, y0, cz, 0, -1, 0, 1, 0.9, FAR, ro, 2 * FAR, band);
    if (ri > 0) {
      for (let q = 0; q < TUBE_SEGMENTS; q++) {
        const r = (q + 1) % TUBE_SEGMENTS;
        b.quad(ib[q], ib[r], it[r], it[q]);
      }
    }
    for (let q = 0; q < TUBE_SEGMENTS; q++) {
      const r = (q + 1) % TUBE_SEGMENTS;
      b.quad(ob[q], ob[r], ot[r], ot[q]);
    }
    for (let q = 0; q < TUBE_SEGMENTS; q++) {
      const r = (q + 1) % TUBE_SEGMENTS;
      if (ri > 0) b.quad(bo[q], bo[r], bi[r], bi[q]);
      else b.tri(centre, bo[q], bo[r]);
    }
  };
  if (p.w >= 2 && p.d >= 2) {
    for (let i = 1; i < p.w; i++) {
      for (let j = 1; j < p.d; j++) {
        ring(p.sx + (i - p.w / 2) * STUD_PITCH, p.sz + (j - p.d / 2) * STUD_PITCH, TUBE_RO, TUBE_RI);
      }
    }
  } else {
    const n = Math.max(p.w, p.d);
    for (let i = 1; i < n; i++) {
      const o = (i - n / 2) * STUD_PITCH;
      ring(p.sx + (p.w > 1 ? o : 0), p.sz + (p.d > 1 ? o : 0), PIN_R, 0);
    }
  }

  // Bottom rim of the walls: only its outer border gets the edge band.
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    b.quad(
      b.vert(outer[i][0], y0, outer[i][1], 0, -1, 0, 0.9, 0.85, FAR, 0),
      b.vert(outer[j][0], y0, outer[j][1], 0, -1, 0, 0.9, 0.85, FAR, 0),
      b.vert(inner[j][0], y0, inner[j][1], 0, -1, 0, 0.9, 0.85, FAR, WALL),
      b.vert(inner[i][0], y0, inner[i][1], 0, -1, 0, 0.9, 0.85, FAR, WALL),
    );
  }

  // ---- Pass 2 -------------------------------------------------------------
  // Front of the shell: four side walls, with the label mapped onto the faces that
  // carry one, and the top.
  b.out = parts.shell;
  b.kind = SHELL;
  for (const key of sides) {
    const f = sideFrame(p, key);
    const rect = p.label && p.faces.includes(key) ? atlas.rectFor(p.index, key) : null;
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
  b.quad(
    b.vert(x0, y1, z0, 0, 1, 0, 1, 1, 0, 0, W, D),
    b.vert(x1, y1, z0, 0, 1, 0, 1, 1, W, 0, W, D),
    b.vert(x1, y1, z1, 0, 1, 0, 1, 1, W, D, W, D),
    b.vert(x0, y1, z1, 0, 1, 0, 1, 1, 0, D, W, D),
  );

  // ---- Studs --------------------------------------------------------------
  // Smooth wall plus a cap, the rim picked out by the edge band.
  b.out = parts.studs;
  b.kind = STUD;
  const topY = y1 + STUD_HEIGHT;
  for (let i = 0; i < p.w; i++) {
    for (let j = 0; j < p.d; j++) {
      const sx = p.sx + (i - (p.w - 1) / 2) * STUD_PITCH;
      const sz = p.sz + (j - (p.d - 1) / 2) * STUD_PITCH;
      const base: number[] = [], top: number[] = [], cap: number[] = [];
      for (let q = 0; q < STUD_SEGMENTS; q++) {
        const a = (q / STUD_SEGMENTS) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        const px = sx + STUD_RADIUS * c, pz = sz + STUD_RADIUS * s;
        base.push(b.vert(px, y1, pz, c, 0, s, 1, 0.8, FAR, STUD_HEIGHT));
        top.push(b.vert(px, topY, pz, c, 0, s, 1, 0.8, FAR, 0));
        cap.push(b.vert(px, topY, pz, 0, 1, 0, 1, 0.8, FAR, 0));
      }
      const centre = b.vert(sx, topY, sz, 0, 1, 0, 1, 0.8, FAR, STUD_RADIUS);
      for (let q = 0; q < STUD_SEGMENTS; q++) {
        const r = (q + 1) % STUD_SEGMENTS;
        b.quad(base[q], base[r], top[r], top[q]);
        b.tri(centre, cap[q], cap[r]);
      }
    }
  }
  return parts;
}

// -------------------------------------------------------------------- shaders
const VERTEX = /* glsl */ `
uniform highp sampler2D uPieces;
uniform float uOpacityBoost;
attribute vec4 aFace;
attribute vec4 aMeta;
varying vec3 vN;
varying vec3 vW;
varying vec3 vColor;
varying vec3 vEdgeCol;
varying vec3 vInk;
varying vec4 vFace;
varying vec4 vFx;
varying vec4 vGlass;
varying vec2 vUv;
varying vec2 vShade;

void main() {
  int id = int(aMeta.x + 0.5);
  vec4 motion = texelFetch(uPieces, ivec2(id, 0), 0); // offset xyz, label opacity
  vec4 state = texelFetch(uPieces, ivec2(id, 1), 0);  // glow, focus, quiet, plate
  vec4 body = texelFetch(uPieces, ivec2(id, 2), 0);   // body colour, dim
  vec3 world = position + motion.xyz;
  vN = normal;
  vW = world;
  vColor = body.rgb;
  vEdgeCol = texelFetch(uPieces, ivec2(id, 3), 0).rgb;
  vInk = texelFetch(uPieces, ivec2(id, 4), 0).rgb;
  vFace = aFace;
  vFx = vec4(motion.w, state.x, state.y, state.w);
  vUv = uv;
  vShade = aMeta.yz;

  // Split glass with per-theme density boost (+15 % Reef, +10 % Tokyo). Far walls and
  // the inner cavity skin stay thinner so bricks never turn opaque and tubes read clearly.
  float kind = aMeta.w;
  float wall = 0.31 + uOpacityBoost;                                  // front shell
  float rim = 0.0;
  if (kind > 3.5) { wall = 0.30 + uOpacityBoost; rim = 0.85; }        // stud
  else if (kind > 2.5) { wall = 0.27 + uOpacityBoost * 0.75; rim = 1.0; } // tube, pin, bottom rim
  else if (kind > 1.5) { wall = 0.08 + uOpacityBoost * 0.25; }        // cavity skin
  else if (kind > 0.5) { wall = 0.19 + uOpacityBoost * 0.60; }        // far wall of the shell
  // A plate is a thin band of era-tinted glass: a little denser, so it reads as one.
  wall *= mix(state.z, 1.18, state.w);
  vGlass = vec4(wall, rim, mix(state.z, 1.0, 0.45), body.a);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uPx;
uniform float uOpacityBoost;
uniform vec3 uFrost;
uniform vec3 uBounce;
varying vec3 vN;
varying vec3 vW;
varying vec3 vColor;
varying vec3 vEdgeCol;
varying vec3 vInk;
varying vec4 vFace;
varying vec4 vFx;
varying vec4 vGlass;
varying vec2 vUv;
varying vec2 vShade;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float textOp = vFx.x;
  float glow = vFx.y;
  // Focus and dim travel apart: while the focus moves from one level to another a
  // piece is part lit and part dimmed, exactly as the Canvas 2D renderer draws it.
  float focus = vFx.z;
  float dim = vGlass.w;
  float plate = vFx.w;

  // Soft studio light: a wrapped key, sky fill and the floor's bounce, which only
  // reaches the surfaces that face down.
  const vec3 L = vec3(0.2046, 0.7774, 0.5947);
  float key = dot(N, L) * 0.5 + 0.5;
  float bounce = max(-N.y, 0.0);
  float light = 0.50 + 0.50 * key + 0.08 * (N.y * 0.5 + 0.5) + 0.30 * bounce;
  vec3 col = vColor * light * vShade.x + uBounce * (bounce * 0.06 * vShade.x);

  // Frosted scatter towards grazing angles, and a satin sheen.
  float fr = pow(1.0 - ndv, 2.4);
  col = mix(col, mix(vColor, vec3(1.0), 0.55), fr * 0.40);
  col += vec3(pow(max(dot(N, normalize(L + V)), 0.0), 26.0) * 0.10);
  float alpha = vGlass.x + 0.16 * fr;

  // The era in focus lifts a little; non-focused layers recede very slightly; the inspected brick lifts more.
  col *= (1.0 + 0.10 * focus + 0.14 * glow) * (1.0 - ${UNFOCUSED_BODY_DIM.toFixed(2)} * dim);
  alpha += (0.07 * focus + 0.05 * glow) * step(vGlass.x, 0.72);
  alpha *= 1.0 - ${UNFOCUSED_ALPHA_DIM.toFixed(2)} * dim;

  // Round parts light up along their silhouette, in the hue of the edges.
  float sil = pow(1.0 - ndv, 1.5) * vGlass.y;
  col = mix(col, vEdgeCol * (1.0 - ${UNFOCUSED_EDGE_DIM.toFixed(2)} * dim), sil * 0.78);
  alpha = mix(alpha, (0.62 + uOpacityBoost * 0.40) * vGlass.z * (1.0 - ${UNFOCUSED_EDGE_ALPHA_DIM.toFixed(2)} * dim), sil);

  // Edge band: constant width on screen, crisp luminous glass of the era's hue.
  vec2 fw = max(fwidth(vFace.xy), vec2(1e-6));
  vec2 border = vec2(min(vFace.x, vFace.z - vFace.x), min(vFace.y, vFace.w - vFace.y)) / fw;
  float edge = (1.0 - smoothstep(uPx, uPx + 1.25, min(border.x, border.y))) * vShade.y;
  vec3 edgeCol = mix(vEdgeCol, vec3(1.0), 0.16 * focus + 0.34 * glow) * (0.86 + 0.14 * light) * (1.0 - ${UNFOCUSED_EDGE_DIM.toFixed(2)} * dim);
  col = mix(col, edgeCol, edge * 0.94);
  alpha = mix(alpha, (0.64 + 0.12 * focus + 0.20 * glow) * vGlass.z * (1.0 - ${UNFOCUSED_EDGE_ALPHA_DIM.toFixed(2)} * dim), edge);

  // Text face: only the front of a wall that carries a label, fading out towards a
  // grazing view. Behind a brick title the whole face turns to cool navy-smoked
  // frosted glass, flush edge to edge, so the light ink stays crisp over any hue;
  // an era name sits straight on the glass of its plate.
  float face = step(0.0, vUv.x) * float(gl_FrontFacing) * textOp;
  vec4 label = texture2D(uAtlas, vUv);
  float graze = smoothstep(0.05, 0.30, ndv);
  float panel = face * (1.0 - plate) * (1.0 - edge);
  vec3 frost = mix(uFrost, vColor, 0.22) * (0.66 + 0.40 * light) + vec3(0.05 * fr);
  col = mix(col, frost, panel * 0.92);
  alpha = mix(alpha, 0.54 + uOpacityBoost * 0.55, panel);
  // Micro-rule in the hue of the edges, then the ink itself.
  float rule = label.g * face * graze;
  col = mix(col, vEdgeCol, rule * 0.82);
  alpha = mix(alpha, 0.86, rule);
  float ink = label.r * face * graze;
  col = mix(col, vInk, ink);
  alpha = mix(alpha, 0.97, ink);

  // A whisper of grain keeps the frosted gradients free of banding.
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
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
  /** Aims the camera, sorts the pieces and uploads their live state; call right before rendering. */
  update(view: ViewState): void;
  /** Ray through a stage pixel; `at` aims it with an earlier camera instead of the current one. */
  rayAt(x: number, y: number, at?: ViewState): Ray;
  project(x: number, y: number, z: number): [number, number];
  repaintLabels(): void;
  dispose(): void;
}

export type SceneFactory = (model: Model, state: CoreState, palette: Palette, caps: SceneCaps) => HeroScene;

/** Rows of the per-piece float texture. */
const ROWS = 5;

export const createScene: SceneFactory = (model, state, palette, caps) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV_DEG, 1, 1, 400);

  const big = !caps.smallAtlas && caps.maxTextureSize >= 4096;
  const atlas = buildAtlas(model, 2048, big ? 2048 : 1024);
  const atlasTex = new CanvasTexture(atlas.canvas);
  atlasTex.generateMipmaps = true;
  atlasTex.minFilter = LinearMipmapLinearFilter;
  atlasTex.magFilter = LinearFilter;
  atlasTex.anisotropy = Math.min(8, caps.maxAnisotropy);

  // Per-piece rows: 0 offset + label opacity, 1 glow + focus + quiet + plate,
  // 2 body colour + dim, 3 edge colour, 4 label ink.
  const n = model.pieces.length;
  const data = new Float32Array(n * ROWS * 4);
  const dataTex = new DataTexture(data, n, ROWS, RGBAFormat, FloatType);
  dataTex.minFilter = NearestFilter;
  dataTex.magFilter = NearestFilter;
  dataTex.generateMipmaps = false;
  let stateVersion = -1;
  let paletteVersion = -1;

  // One vertex buffer and one index buffer for everything. Per piece the index run is
  // [studs][pass 1][pass 2][studs]: the studs are listed twice, so a single range
  // can put them last (seen from above) or first (seen from below).
  const builder = new MeshBuilder();
  const indices: number[] = [];
  /** Per piece: start and length of its range seen from above, then seen from below. */
  const ranges = new Uint32Array(n * 4);
  let drawnTriangles = 0;
  for (const p of model.pieces) {
    const parts = addPiece(builder, p, atlas);
    const start = indices.length;
    const body = parts.behind.length + parts.shell.length;
    for (const i of parts.studs) indices.push(i);
    for (const i of parts.behind) indices.push(i);
    for (const i of parts.shell) indices.push(i);
    for (const i of parts.studs) indices.push(i);
    ranges[p.index * 4] = start + parts.studs.length;
    ranges[p.index * 4 + 1] = body + parts.studs.length;
    ranges[p.index * 4 + 2] = start;
    ranges[p.index * 4 + 3] = parts.studs.length + body;
    drawnTriangles += (body + parts.studs.length) / 3;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(builder.pos), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(builder.nor), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(builder.uv), 2));
  geometry.setAttribute("aFace", new BufferAttribute(new Float32Array(builder.face), 4));
  geometry.setAttribute("aMeta", new BufferAttribute(new Float32Array(builder.meta), 4));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  const vertices = builder.pos.length / 3;

  const uniforms = {
    uPieces: { value: dataTex },
    uAtlas: { value: atlasTex },
    uPx: { value: 1 },
    uOpacityBoost: { value: palette.opacityBoost },
    uFrost: { value: new Vector3(...palette.frost) },
    uBounce: { value: new Vector3(...palette.floor) },
  };
  const glass = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  // One mesh; each visible piece is one group (an index range) of it, listed in draw
  // order. Reordering the groups is all a new sort ever costs.
  const sculpture = new Mesh(geometry, [glass]);
  sculpture.frustumCulled = false;
  sculpture.matrixAutoUpdate = false;
  const groupPool = model.pieces.map(() => ({ start: 0, count: 0, materialIndex: 0 }));
  const sorter = createSorter(model);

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
    depthTest: false,
    depthWrite: false,
  });
  const floor = new Mesh(floorGeo, floorMat);
  floor.frustumCulled = false;
  // The host renders in scene order (no object sorting): floor first, then the glass.
  scene.add(floor);
  scene.add(sculpture);

  const scratch = new Vector3();
  let width = 1;
  let height = 1;
  let lastShift = 0;
  /** The camera of the last frame, to put back after a ray is cast with an older one. */
  const shown: ViewState = { yaw: 0, pitch: 0, zoom: 1, pan: 0, insetTop: 0, insetBottom: 0, rise: 0, spread: 0 };
  let hasShown = false;

  const meta: Record<string, string | number> = {
    triangles: drawnTriangles,
    vertices,
    atlas: `${atlas.width}×${atlas.height}`,
    labelPxPerUnit: atlas.scale,
    labelFaces: atlas.faces,
    sorts: 0,
  };

  function setSize(w: number, h: number, dpr: number) {
    width = w;
    height = h;
    lastShift = 0;
    camera.clearViewOffset();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uniforms.uPx.value = 0.55 * dpr;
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
    Object.assign(shown, view);
    hasShown = true;

    // Live state of every piece. `state.version` moves with every write to the arrays
    // read here (see `CoreState.version`), so a frame that only turns the camera, such
    // as the idle spin, uploads nothing.
    let upload = false;
    if (stateVersion !== state.version) {
      stateVersion = state.version;
      upload = true;
      for (let k = 0; k < n; k++) {
        const o = k * 4;
        data[o] = state.off[k * 3];
        data[o + 1] = state.off[k * 3 + 1];
        data[o + 2] = state.off[k * 3 + 2];
        data[o + 3] = state.textOp[k];
        data[n * 4 + o] = state.glow[k];
        data[n * 4 + o + 1] = state.focus[k];
        data[n * 8 + o + 3] = state.dim[k];
      }
    }
    if (paletteVersion !== palette.version) {
      // Colours & opacity boost: also every frame of a theme crossfade, and never otherwise.
      paletteVersion = palette.version;
      upload = true;
      uniforms.uOpacityBoost.value = palette.opacityBoost;
      for (let k = 0; k < n; k++) {
        const o = k * 4;
        data[n * 4 + o + 2] = palette.quiet[k];
        data[n * 4 + o + 3] = model.pieces[k].kind === "plate" ? 1 : 0;
        for (let c = 0; c < 3; c++) {
          data[n * 8 + o + c] = palette.body[k * 3 + c];
          data[n * 12 + o + c] = palette.edge[k * 3 + c];
          data[n * 16 + o + c] = palette.ink[k * 3 + c];
        }
      }
    }
    if (upload) dataTex.needsUpdate = true;

    // Draw order: exact, back to front. Each piece is one range of the index buffer;
    // which of its two ranges depends on the side of its top the camera is on.
    const eye = camera.position;
    sorter.update(eye.x, eye.y, eye.z, state.off, state.visible);
    const groups = geometry.groups;
    groups.length = 0;
    for (let slot = 0; slot < sorter.count; slot++) {
      const k = sorter.order[slot];
      const p = model.pieces[k];
      const below = eye.y < p.y0 + p.h + state.off[k * 3 + 1] ? 2 : 0;
      const group = groupPool[slot];
      group.start = ranges[k * 4 + below];
      group.count = ranges[k * 4 + below + 1];
      groups.push(group);
    }
    meta.sorts = sorter.sorts;
  }

  function rayAt(x: number, y: number, at?: ViewState): Ray {
    if (at) aim(at);
    scratch.set((x / width) * 2 - 1, -(y / height) * 2 + 1, 0.5).unproject(camera);
    const o = camera.position;
    const dx = scratch.x - o.x, dy = scratch.y - o.y, dz = scratch.z - o.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const ray = { ox: o.x, oy: o.y, oz: o.z, dx: dx / len, dy: dy / len, dz: dz / len };
    if (at && hasShown) aim(shown);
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
    glass.dispose();
    floorMat.dispose();
    atlasTex.dispose();
    dataTex.dispose();
  }

  return { scene, camera, meta, setSize, update, rayAt, project, repaintLabels, dispose };
};
