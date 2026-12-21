/**
 * Canvas 2D fallback for browsers without WebGL: the same model, physics, palette
 * and typography drawn as an orthographic (isometric-style) picture. It orbits,
 * inspects, explodes and changes theme like the WebGL view, but stays above the
 * horizon because a painter's algorithm cannot show the undersides.
 */
import { mix, scale, toCss, type Rgb } from "./color";
import {
  STUD_HEIGHT,
  STUD_PITCH,
  STUD_RADIUS,
  UNFOCUSED_ALPHA_DIM,
  UNFOCUSED_BODY_DIM,
  UNFOCUSED_EDGE_ALPHA_DIM,
  UNFOCUSED_EDGE_DIM,
} from "./constants";
import type { FaceKey } from "./blueprint";
import { drawBrickLabel, drawPlateLabel, invalidateLabelMetrics, type LabelInk } from "./labels";
import type { Model, Piece } from "./model";
import type { CoreState } from "./physics";
import { createSorter } from "./sort";
import type { HeroRenderer, Palette, Ray, ViewState } from "./types";
import { frameFor } from "./view";

const PITCH_FLOOR = 0.14;
const PITCH_CEIL = 1.3;
/** Label drawing resolution (pixels per world unit before the face transform). */
const LABEL_SCALE = 160;
const LIGHT = [0.2046, 0.7774, 0.5947];
const WHITE: Rgb = [1, 1, 1];
/** Glass in two dimensions: each face lets a little of what is behind it through. */
const FACE_ALPHA = 0.84;

/** Same studio light as the WebGL shader, per face normal. */
const lightFor = (nx: number, ny: number, nz: number) =>
  0.4 + 0.52 * ((nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) * 0.5 + 0.5) + 0.1 * (ny * 0.5 + 0.5) + 0.04;

interface Box {
  p: Piece;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export function createCanvas2DRenderer(
  model: Model,
  state: CoreState,
  palette: Palette,
  canvas: HTMLCanvasElement,
): HeroRenderer {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  let width = 1;
  let height = 1;
  let dpr = 1;

  // Projection of the last frame, reused for picking.
  let cy = 1, sy = 0, cp = 1, sp = 0, px = 1, ox = 0, oy = 0, ty = 0;
  /** The camera of the last frame, to put back after a ray is cast with an older one. */
  const shown: ViewState = { yaw: 0, pitch: 0, zoom: 1, pan: 0, insetTop: 0, insetBottom: 0, rise: 0, spread: 0 };
  let hasShown = false;
  const sorter = createSorter(model);
  const rgb = (list: Float32Array, k: number): Rgb => [list[k * 3], list[k * 3 + 1], list[k * 3 + 2]];

  // Label inks as CSS strings, per piece: rebuilt when the palette moves (a theme
  // crossfade), never on an ordinary frame. Layouts are cached in `labels.ts`; they
  // are measured in whatever font is loaded now, so start from a clean slate.
  invalidateLabelMetrics();
  const inks: (LabelInk | null)[] = model.pieces.map(() => null);
  let inkVersion = -1;
  function syncInks() {
    if (inkVersion === palette.version) return;
    inkVersion = palette.version;
    for (const p of model.pieces) {
      if (!p.label) continue;
      inks[p.index] = { title: toCss(rgb(palette.ink, p.index)), rule: toCss(rgb(palette.edge, p.index), 0.82) };
    }
  }

  function resize(w: number, h: number, ratio: number) {
    width = w;
    height = h;
    dpr = ratio;
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
  }

  function aim(view: ViewState) {
    const frame = frameFor(width, height, view, model);
    const pitch = Math.min(PITCH_CEIL, Math.max(PITCH_FLOOR, view.pitch));
    cy = Math.cos(view.yaw);
    sy = Math.sin(view.yaw);
    cp = Math.cos(pitch);
    sp = Math.sin(pitch);
    px = 1 / frame.upp;
    ox = width / 2;
    oy = height / 2 - frame.shift;
    ty = frame.targetY;
  }

  /** World point → CSS pixel. */
  function project(x: number, y: number, z: number): [number, number] {
    return [ox + px * (x * cy - z * sy), oy - px * (-x * sy * sp + (y - ty) * cp - z * cy * sp)];
  }

  function rayAt(x: number, y: number, at?: ViewState): Ray {
    if (at) aim(at);
    const a = (x - ox) / px;
    const b = (oy - y) / px;
    // Towards the camera, and the screen's right and up axes in world space.
    const tx = sy * cp, tyy = sp, tz = cy * cp;
    const far = 100;
    const ray = {
      ox: cy * a - sy * sp * b + tx * far,
      oy: ty + cp * b + tyy * far,
      oz: -sy * a - cy * sp * b + tz * far,
      dx: -tx,
      dy: -tyy,
      dz: -tz,
    };
    if (at && hasShown) aim(shown);
    return ray;
  }

  function render(view: ViewState) {
    aim(view);
    Object.assign(shown, view);
    hasShown = true;
    syncInks();
    const c = ctx!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    c.lineJoin = "round";
    const vx = sy * cp;
    const vz = cy * cp;

    // Floor pool.
    const [fx, fy] = project(0, 0, 0);
    const pool = c.createRadialGradient(fx, fy, 0, fx, fy, px * 11);
    pool.addColorStop(0, toCss(palette.floor, 0.24));
    pool.addColorStop(1, toCss(palette.floor, 0));
    c.save();
    c.translate(fx, fy);
    c.scale(1, Math.max(0.12, sp));
    c.translate(-fx, -fy);
    c.fillStyle = pool;
    c.beginPath();
    c.arc(fx, fy, px * 11, 0, Math.PI * 2);
    c.fill();
    c.restore();

    const path = (pts: [number, number][]) => {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath();
    };

    const drawFaceLabel = (b: Box, key: FaceKey, alpha: number) => {
      const p = b.p;
      const o: [number, number, number] =
        key === "+z" ? [b.x0, b.y1, b.z1] : key === "-z" ? [b.x1, b.y1, b.z0] : key === "+x" ? [b.x1, b.y1, b.z1] : [b.x0, b.y1, b.z0];
      const r: [number, number] = key === "+z" ? [1, 0] : key === "-z" ? [-1, 0] : key === "+x" ? [0, -1] : [0, 1];
      const wu = key === "+x" || key === "-x" ? 2 * p.hz : 2 * p.hx;
      const p0 = project(o[0], o[1], o[2]);
      const pu = project(o[0] + r[0], o[1], o[2] + r[1]);
      const pv = project(o[0], o[1] - 1, o[2]);
      c.save();
      c.globalAlpha = alpha;
      c.transform(
        (pu[0] - p0[0]) / LABEL_SCALE, (pu[1] - p0[1]) / LABEL_SCALE,
        (pv[0] - p0[0]) / LABEL_SCALE, (pv[1] - p0[1]) / LABEL_SCALE,
        p0[0], p0[1],
      );
      const ink = inks[p.index];
      const w = wu * LABEL_SCALE;
      const h = p.h * LABEL_SCALE;
      if (!ink || !p.label) {
        // Nothing to write.
      } else if (p.kind === "plate") drawPlateLabel(c, 0, 0, w, h, p.label, ink.title);
      else drawBrickLabel(c, 0, 0, w, h, p.label, p.overhung.includes(key), ink);
      c.restore();
    };

    const drawPiece = (b: Box) => {
      const p = b.p;
      const k = p.index;
      const glow = state.glow[k];
      const focus = state.focus[k];
      const dim = state.dim[k];
      const textOp = state.textOp[k];
      // The era in focus lifts a little; non-focused layers recede very slightly; the inspected brick lifts more.
      const body: Rgb = scale(rgb(palette.body, k), (1 + 0.1 * focus + 0.14 * glow) * (1 - UNFOCUSED_BODY_DIM * dim));
      const edge = scale(mix(rgb(palette.edge, k), WHITE, 0.16 * focus + 0.34 * glow), 1 - UNFOCUSED_EDGE_DIM * dim);
      const fillAlpha = Math.min(
        0.96,
        ((FACE_ALPHA + palette.opacityBoost * 0.5) * (0.4 + 0.6 * palette.quiet[k]) + 0.07 * focus + 0.05 * glow) *
          (1 - UNFOCUSED_ALPHA_DIM * dim),
      );
      const lineAlpha = (0.8 + 0.12 * focus + 0.08 * glow) * (1 - UNFOCUSED_EDGE_ALPHA_DIM * dim);

      const xf = vx > 0 ? b.x1 : b.x0;
      const zf = vz > 0 ? b.z1 : b.z0;
      const keyX: FaceKey = vx > 0 ? "+x" : "-x";
      const keyZ: FaceKey = vz > 0 ? "+z" : "-z";
      const faces: { pts: [number, number][]; shade: number; key: FaceKey | null }[] = [
        {
          pts: [project(xf, b.y0, b.z0), project(xf, b.y0, b.z1), project(xf, b.y1, b.z1), project(xf, b.y1, b.z0)],
          shade: lightFor(vx > 0 ? 1 : -1, 0, 0),
          key: keyX,
        },
        {
          pts: [project(b.x0, b.y0, zf), project(b.x1, b.y0, zf), project(b.x1, b.y1, zf), project(b.x0, b.y1, zf)],
          shade: lightFor(0, 0, vz > 0 ? 1 : -1),
          key: keyZ,
        },
        {
          pts: [project(b.x0, b.y1, b.z0), project(b.x1, b.y1, b.z0), project(b.x1, b.y1, b.z1), project(b.x0, b.y1, b.z1)],
          shade: lightFor(0, 1, 0),
          key: null,
        },
      ];
      for (const f of faces) {
        path(f.pts);
        c.globalAlpha = fillAlpha;
        c.fillStyle = toCss(scale(body, f.shade));
        c.fill();
        if (f.key && p.label && p.faces.includes(f.key) && textOp > 0.01) {
          const faceVis = f.key === keyX ? Math.abs(vx) : Math.abs(vz);
          const angleFade = Math.max(0, Math.min(1, (faceVis - 0.05) / 0.25));
          const effOp = textOp * angleFade;
          if (effOp > 0.01) {
            if (p.kind === "brick") {
              // Frosted text face: cool navy-smoked glass, flush edge to edge.
              c.globalAlpha = (0.54 + palette.opacityBoost * 0.55) * effOp;
              c.fillStyle = toCss(scale(mix(palette.frost, body, 0.22), 0.66 + 0.4 * f.shade));
              c.fill();
            }
            drawFaceLabel(b, f.key, effOp);
          }
        }
        path(f.pts);
        c.globalAlpha = lineAlpha;
        c.strokeStyle = toCss(edge);
        c.lineWidth = 1;
        c.stroke();
      }

      // Studs, far → near. A stud under a seated level is hidden, so skip it.
      const seatedAbove = p.slab + 1 < model.slabs.length && state.gap[p.slab + 1] < 0.02;
      const studs: [number, number, number][] = [];
      const cx = p.sx + state.off[k * 3];
      const cz = p.sz + state.off[k * 3 + 2];
      for (let j = 0; j < p.d; j++) {
        for (let i = 0; i < p.w; i++) {
          if (seatedAbove && p.covered[j * p.w + i]) continue;
          const sx = cx + (i - (p.w - 1) / 2) * STUD_PITCH;
          const sz = cz + (j - (p.d - 1) / 2) * STUD_PITCH;
          studs.push([sx, sz, sx * vx + sz * vz]);
        }
      }
      studs.sort((m, q) => m[2] - q[2]);
      const rx = STUD_RADIUS * px;
      const ry = rx * sp;
      const wall = toCss(scale(body, lightFor(vx, 0, vz) * 0.94));
      const cap = toCss(scale(body, lightFor(0, 1, 0)));
      for (const s of studs) {
        const lo = project(s[0], b.y1, s[1]);
        const hi = project(s[0], b.y1 + STUD_HEIGHT, s[1]);
        c.globalAlpha = fillAlpha;
        c.fillStyle = wall;
        c.beginPath();
        c.ellipse(lo[0], lo[1], rx, ry, 0, 0, Math.PI, false);
        c.lineTo(hi[0] - rx, hi[1]);
        c.lineTo(hi[0] + rx, hi[1]);
        c.closePath();
        c.fill();
        c.beginPath();
        c.ellipse(hi[0], hi[1], rx, ry, 0, 0, Math.PI * 2);
        c.fillStyle = cap;
        c.fill();
        c.globalAlpha = lineAlpha * 0.6;
        c.strokeStyle = toCss(edge);
        c.lineWidth = 1;
        c.stroke();
      }
      c.globalAlpha = 1;
    };

    // Exact back-to-front order from the planes that separate the piece boxes, as in
    // the WebGL view; an orthographic camera is simply one that stands very far away.
    const FAR_AWAY = 1e5;
    sorter.update(sy * cp * FAR_AWAY, sp * FAR_AWAY, cy * cp * FAR_AWAY, state.off, state.visible);
    for (let slot = 0; slot < sorter.count; slot++) {
      const k = sorter.order[slot];
      const p = model.pieces[k];
      const x = p.cx + state.off[k * 3];
      const y = p.y0 + state.off[k * 3 + 1];
      const z = p.cz + state.off[k * 3 + 2];
      drawPiece({ p, x0: x - p.hx, x1: x + p.hx, y0: y, y1: y + p.h, z0: z - p.hz, z1: z + p.hz });
    }
  }

  return {
    kind: "canvas2d",
    pitchRange: [PITCH_FLOOR, PITCH_CEIL],
    canvas,
    info: { calls: 0, triangles: 0 },
    meta: {},
    resize,
    render,
    rayAt,
    project,
    // Nothing is painted ahead of time here: dropping the measured layouts is the repaint.
    repaintLabels: invalidateLabelMetrics,
    destroy: () => canvas.remove(),
  };
}
