/**
 * Canvas 2D fallback for browsers without WebGL: the same model, physics and
 * typography drawn as an orthographic (isometric-style) picture. It orbits and
 * inspects like the WebGL view, but stays above the horizon because a painter's
 * algorithm cannot show the undersides.
 */
import { mix, scale, toCss, type Rgb } from "./color";
import { STUD_HEIGHT, STUD_PITCH, STUD_RADIUS } from "./constants";
import type { FaceKey } from "./blueprint";
import { drawLabel } from "./labels";
import type { Model, Piece } from "./model";
import type { CoreState } from "./physics";
import type { HeroRenderer, Palette, Ray, ViewState } from "./types";
import { frameFor } from "./view";

const PITCH_FLOOR = 0.14;
const PITCH_CEIL = 1.3;
/** Label drawing resolution (pixels per world unit before the face transform). */
const LABEL_SCALE = 160;
const LIGHT = [0.2046, 0.7774, 0.5947];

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
  let shown: ViewState | null = null;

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
    if (at && shown) aim(shown);
    return ray;
  }

  /** True when `a` must be painted before `b` (both in one level). */
  function behind(a: Box, b: Box, vx: number, vz: number): boolean {
    const e = 1e-4;
    if (a.x1 <= b.x0 + e) return vx > 0;
    if (b.x1 <= a.x0 + e) return vx < 0;
    if (a.z1 <= b.z0 + e) return vz > 0;
    if (b.z1 <= a.z0 + e) return vz < 0;
    return false;
  }

  function render(view: ViewState) {
    aim(view);
    shown = { ...view };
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
      // Dark ink turns light as the brick ghosts, exactly as in the WebGL shader.
      const dim = state.dim[p.index];
      const toLight = Math.min(1, Math.max(0, (dim - 0.45) / 0.4));
      const ink = palette.inkDark[p.index]
        ? mix(palette.inkNavy, palette.inkLight, toLight * toLight * (3 - 2 * toLight))
        : palette.inkLight;
      c.save();
      c.globalAlpha = alpha;
      c.transform(
        (pu[0] - p0[0]) / LABEL_SCALE, (pu[1] - p0[1]) / LABEL_SCALE,
        (pv[0] - p0[0]) / LABEL_SCALE, (pv[1] - p0[1]) / LABEL_SCALE,
        p0[0], p0[1],
      );
      drawLabel(
        c, 0, 0, wu * LABEL_SCALE, p.h * LABEL_SCALE,
        { title: p.title ?? "", sub: model.eras[p.era].title, drop: p.overhung.includes(key) },
        { title: toCss(ink, 0.95), sub: toCss(ink, 0.62) },
      );
      c.restore();
    };

    const drawPiece = (b: Box) => {
      const p = b.p;
      const k = p.index;
      const glow = state.glow[k];
      const dim = state.dim[k];
      const lift = 1 + 0.16 * Math.max(0, glow) + 0.22 * Math.min(0, glow);
      const body: Rgb = scale(palette.body[k], lift);
      const edge = mix(palette.edge[k], [1, 1, 1], Math.max(0, glow) * 0.5);
      const fillAlpha = 1 - 0.8 * dim;
      const lineAlpha = 0.9 - 0.4 * dim;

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
        if (f.key && p.title && p.faces.includes(f.key)) drawFaceLabel(b, f.key, 1 - 0.55 * dim);
        path(f.pts);
        c.globalAlpha = lineAlpha;
        c.strokeStyle = toCss(edge);
        c.lineWidth = 1;
        c.stroke();
      }

      // Studs, far → near. A stud under a seated level is hidden, so skip it.
      const seatedAbove = p.slab + 1 < model.slabs.length && state.gap[p.slab + 1] < 0.02;
      const studs: [number, number, number][] = [];
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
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

    // The camera is always above the horizon, so levels paint bottom → top; inside a
    // level the boxes are ordered by which one stands behind the other.
    for (const slab of model.slabs) {
      const boxes: Box[] = [];
      for (const k of slab.pieces) {
        if (!state.visible[k]) continue;
        const p = model.pieces[k];
        const x = p.cx + state.off[k * 3];
        const y = p.y0 + state.off[k * 3 + 1];
        const z = p.cz + state.off[k * 3 + 2];
        boxes.push({ p, x0: x - p.hx, x1: x + p.hx, y0: y, y1: y + p.h, z0: z - p.hz, z1: z + p.hz });
      }
      const pending = boxes.slice();
      while (pending.length) {
        let pick = pending.findIndex((a) => !pending.some((b) => b !== a && behind(b, a, vx, vz)));
        if (pick < 0) pick = 0;
        drawPiece(pending.splice(pick, 1)[0]);
      }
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
    repaintLabels: () => {},
    destroy: () => canvas.remove(),
  };
}
