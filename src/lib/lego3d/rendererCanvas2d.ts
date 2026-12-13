import { drawBrickFacePlaque } from "./labels";
import type { SculptureModel } from "./layout";
import type { PhysicsState } from "./physics";
import {
  STUD_HEIGHT,
  STUD_PITCH,
  STUD_RADIUS,
  type FaceKey,
  type LegoPieceSpec,
  type LegoRendererBackend,
} from "./types";

interface Point2D {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly persp: number;
}

interface HitPolygon {
  readonly pieceIndex: number;
  readonly pts: readonly Point2D[];
}

function rgba(rgb: readonly [number, number, number], alpha: number, boost = 1): string {
  const r = Math.min(255, Math.round(rgb[0] * 255 * boost));
  const g = Math.min(255, Math.round(rgb[1] * 255 * boost));
  const b = Math.min(255, Math.round(rgb[2] * 255 * boost));
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function pointInQuad(px: number, py: number, pts: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-7) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Automatic HiDPI 2D Canvas isometric/perspective fallback when WebGL is disabled.
 * Shares the exact 6-era 57-piece layout, 2-phase physics, 360° + underside orbit,
 * zoom, hit-testing, and minimal face-attached typography!
 */
export function createCanvas2dBackend(model: SculptureModel): LegoRendererBackend {
  const canvas = document.createElement("canvas");
  canvas.className = "lego-hero-canvas";
  const ctx = canvas.getContext("2d");

  let vw = 640;
  let vh = 480;
  let dpr = 1;
  let hitPolys: HitPolygon[] = [];
  let lastScale = 40;
  let lastOriginX = 320;
  let lastOriginY = 240;

  function resize(width: number, height: number, nextDpr: number): void {
    vw = Math.max(1, width);
    vh = Math.max(1, height);
    dpr = nextDpr;
    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
  }

  function project(x: number, y: number, z: number, st: PhysicsState): Point2D {
    const cyw = Math.cos(st.yaw);
    const syw = Math.sin(st.yaw);
    const cp = Math.cos(st.pitch);
    const sp = Math.sin(st.pitch);

    const rx = x * cyw - z * syw;
    const rz = x * syw + z * cyw;
    const ry = (y - 0.12) * cp - rz * sp;
    const depth = (y - 0.12) * sp + rz * cp;
    const persp = 24 / Math.max(8, 24 - depth * 0.55);

    return {
      x: lastOriginX + rx * lastScale * persp,
      y: lastOriginY - ry * lastScale * persp,
      depth,
      persp,
    };
  }

  function render(st: PhysicsState, bottomInsetPx: number): void {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const freeH = Math.max(vh * 0.45, vh - bottomInsetPx);
    const widthDiv = vw < 520 ? 12.8 : 14.8;
    const baseFit = Math.min(vw / widthDiv, freeH / 14.2);
    lastScale = baseFit * st.zoom;
    lastOriginX = vw * 0.5;
    lastOriginY = (vh - bottomInsetPx * 0.5) * 0.485;

    // Subtle studio blueprint grid when looking from above
    if (st.pitch > -0.05) {
      const floorY = -model.midY - 0.035;
      ctx.save();
      ctx.lineWidth = 1;
      for (let gx = -7; gx <= 7; gx++) {
        const p0 = project(gx * STUD_PITCH, floorY, -6 * STUD_PITCH, st);
        const p1 = project(gx * STUD_PITCH, floorY, 6 * STUD_PITCH, st);
        ctx.strokeStyle = gx === -6 || gx === 6 || gx === 0 ? "rgba(72,158,235,0.20)" : "rgba(72,158,235,0.08)";
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      for (let gz = -6; gz <= 6; gz++) {
        const q0 = project(-7 * STUD_PITCH, floorY, gz * STUD_PITCH, st);
        const q1 = project(7 * STUD_PITCH, floorY, gz * STUD_PITCH, st);
        ctx.strokeStyle = gz === -5 || gz === 5 || gz === 0 ? "rgba(72,158,235,0.20)" : "rgba(72,158,235,0.08)";
        ctx.beginPath();
        ctx.moveTo(q0.x, q0.y);
        ctx.lineTo(q1.x, q1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Exact separating-axis back-to-front sort within each physical sub-layer
    const camDirX = Math.sin(st.yaw) * Math.cos(st.pitch);
    const camDirZ = Math.cos(st.yaw) * Math.cos(st.pitch);
    const sp = Math.sin(st.pitch);
    const subCount = model.subLayerHeights.length;

    interface BoxItem {
      readonly piece: LegoPieceSpec;
      readonly x0: number;
      readonly x1: number;
      readonly z0: number;
      readonly z1: number;
    }

    function mustDrawBefore(a: BoxItem, b: BoxItem): boolean {
      const eps = 1e-4;
      if (a.x1 <= b.x0 + eps) return camDirX > 0;
      if (b.x1 <= a.x0 + eps) return camDirX < 0;
      if (a.z1 <= b.z0 + eps) return camDirZ > 0;
      if (b.z1 <= a.z0 + eps) return camDirZ < 0;
      return false;
    }

    const sorted: BoxItem[] = [];
    for (let step = 0; step < subCount; step++) {
      const subIdx = sp >= 0 ? step : subCount - 1 - step;
      const layerItems: BoxItem[] = [];
      for (const p of model.pieces) {
        if (p.subLayerIndex !== subIdx || !st.pieceVisible[p.pieceIndex]) continue;
        const b3 = p.pieceIndex * 3;
        const cx = p.restX + st.pieceOffset[b3];
        const cz = p.restZ + st.pieceOffset[b3 + 2];
        const hx = p.lx * 0.5;
        const hz = p.lz * 0.5;
        layerItems.push({ piece: p, x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
      }
      // Bubble/topological pass for separating-axis partial order across non-overlapping AABBs
      for (let a = 0; a < layerItems.length; a++) {
        for (let c = 0; c < layerItems.length - 1 - a; c++) {
          if (mustDrawBefore(layerItems[c + 1], layerItems[c])) {
            const tmp = layerItems[c];
            layerItems[c] = layerItems[c + 1];
            layerItems[c + 1] = tmp;
          }
        }
      }
      sorted.push(...layerItems);
    }

    hitPolys = [];
    const sideDefs: readonly { ids: readonly [number, number, number, number]; face: FaceKey; shade: number }[] = [
      { ids: [0, 1, 5, 4], face: "posZ", shade: 1.0 },
      { ids: [1, 2, 6, 5], face: "posX", shade: 0.90 },
      { ids: [2, 3, 7, 6], face: "negZ", shade: 0.84 },
      { ids: [3, 0, 4, 7], face: "negX", shade: 0.88 },
    ];

    for (const item of sorted) {
      const p = item.piece;
      const pi = p.pieceIndex;
      const b3 = pi * 3;
      const cx = p.restX + st.pieceOffset[b3];
      const y0 = p.restY + st.pieceOffset[b3 + 1];
      const y1 = y0 + p.height;
      const cz = p.restZ + st.pieceOffset[b3 + 2];
      const hx = p.lx * 0.5;
      const hz = p.lz * 0.5;

      const glow = st.pieceGlow[pi];
      const alphaMul = st.pieceAlphaMul[pi];
      if (alphaMul < 0.005) continue;
      const underBlend = st.pitch < 0.02 ? Math.min(1, (0.02 - st.pitch) / 0.44) : 0;
      const plateAlpha = 0.88 - underBlend * 0.48;
      const baseAlpha = (p.kind === "plate" ? plateAlpha : 0.72) * alphaMul;
      const fadeIn = Math.min(1, alphaMul / 0.22);
      const strokeAlpha = Math.min(
        0.96,
        fadeIn * (0.76 + Math.max(0, glow) * 0.2) * (0.42 + 0.58 * alphaMul),
      );
      const boost = 1 + Math.max(0, glow) * 0.18;

      const corners: readonly [number, number, number][] = [
        [cx - hx, y0, cz + hz],
        [cx + hx, y0, cz + hz],
        [cx + hx, y0, cz - hz],
        [cx - hx, y0, cz - hz],
        [cx - hx, y1, cz + hz],
        [cx + hx, y1, cz + hz],
        [cx + hx, y1, cz - hz],
        [cx - hx, y1, cz - hz],
      ];
      const pts = corners.map((c) => project(c[0], c[1], c[2], st));

      // Side faces facing camera
      for (const sd of sideDefs) {
        const quad = [pts[sd.ids[0]], pts[sd.ids[1]], pts[sd.ids[2]], pts[sd.ids[3]]];
        const area2 =
          (quad[1].x - quad[0].x) * (quad[2].y - quad[0].y) -
          (quad[1].y - quad[0].y) * (quad[2].x - quad[0].x);
        if (area2 >= 0) continue;

        ctx.beginPath();
        ctx.moveTo(quad[0].x, quad[0].y);
        ctx.lineTo(quad[1].x, quad[1].y);
        ctx.lineTo(quad[2].x, quad[2].y);
        ctx.lineTo(quad[3].x, quad[3].y);
        ctx.closePath();
        ctx.fillStyle = rgba(p.colorRgb, baseAlpha, sd.shade * boost);
        ctx.fill();
        ctx.strokeStyle = rgba(p.edgeRgb, strokeAlpha, boost);
        ctx.lineWidth = glow > 0.35 ? 1.65 : 1.1;
        ctx.stroke();

        hitPolys.push({ pieceIndex: pi, pts: quad });

        // Affine face-attached plaque typography (vector-sharp, zero dates)
        if (p.labeled && p.labelFaces.includes(sd.face)) {
          const edgeW = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
          const edgeH = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y);
          if (edgeW > 26 && edgeH > 12) {
            const logicalH = 140;
            const logicalW = Math.max(96, logicalH * (edgeW / Math.max(1, edgeH)));
            const ux = (quad[1].x - quad[0].x) / logicalW;
            const uy = (quad[1].y - quad[0].y) / logicalW;
            const vx = (quad[0].x - quad[3].x) / logicalH;
            const vy = (quad[0].y - quad[3].y) / logicalH;
            const faceStuds = sd.face === "posZ" || sd.face === "negZ" ? p.w : p.d;
            ctx.save();
            ctx.globalAlpha = fadeIn * Math.min(1, Math.max(0.18, alphaMul * 1.04));
            ctx.transform(ux, uy, vx, vy, quad[3].x, quad[3].y);
            drawBrickFacePlaque(ctx, 4, 6, logicalW - 8, logicalH - 12, p, faceStuds);
            ctx.restore();
          }
        }
      }

      if (sp >= 0) {
        // Top face + beveled studs
        const topQ = [pts[4], pts[5], pts[6], pts[7]];
        ctx.beginPath();
        ctx.moveTo(topQ[0].x, topQ[0].y);
        ctx.lineTo(topQ[1].x, topQ[1].y);
        ctx.lineTo(topQ[2].x, topQ[2].y);
        ctx.lineTo(topQ[3].x, topQ[3].y);
        ctx.closePath();
        ctx.fillStyle = rgba(p.colorRgb, baseAlpha, 1.08 * boost);
        ctx.fill();
        ctx.strokeStyle = rgba(p.edgeRgb, strokeAlpha, boost);
        ctx.lineWidth = glow > 0.35 ? 1.65 : 1.1;
        ctx.stroke();
        hitPolys.push({ pieceIndex: pi, pts: topQ });

        for (let i = 0; i < p.w; i++) {
          for (let j = 0; j < p.d; j++) {
            const sx = cx + (i - (p.w - 1) * 0.5) * STUD_PITCH;
            const sz = cz + (j - (p.d - 1) * 0.5) * STUD_PITCH;
            const stTop = project(sx, y1 + STUD_HEIGHT, sz, st);
            const rx = STUD_RADIUS * lastScale * stTop.persp;
            const ry = Math.max(1.2, rx * Math.max(0.22, sp));
            ctx.beginPath();
            ctx.ellipse(stTop.x, stTop.y, rx, ry, 0, 0, Math.PI * 2);
            ctx.fillStyle = rgba(p.colorRgb, baseAlpha * 0.95, 1.12 * boost);
            ctx.fill();
            ctx.strokeStyle = rgba(p.edgeRgb, strokeAlpha * 0.85, boost);
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }
      } else {
        // Underside view: recessed cavity + hollow coupling tubes (2xN+) / solid pins (1xN)
        const botQ = [pts[0], pts[3], pts[2], pts[1]];
        ctx.beginPath();
        ctx.moveTo(botQ[0].x, botQ[0].y);
        ctx.lineTo(botQ[1].x, botQ[1].y);
        ctx.lineTo(botQ[2].x, botQ[2].y);
        ctx.lineTo(botQ[3].x, botQ[3].y);
        ctx.closePath();
        ctx.fillStyle = rgba(p.colorRgb, baseAlpha * 0.88, 0.72 * boost);
        ctx.fill();
        ctx.strokeStyle = rgba(p.edgeRgb, strokeAlpha, boost);
        ctx.lineWidth = 1.1;
        ctx.stroke();
        hitPolys.push({ pieceIndex: pi, pts: botQ });

        const absSp = Math.max(0.22, Math.abs(sp));
        for (const tb of p.undersides) {
          const tc = project(cx + tb.cx, y0 + 0.015, cz + tb.cz, st);
          const ro = tb.rOut * lastScale * tc.persp;
          ctx.beginPath();
          ctx.ellipse(tc.x, tc.y, ro, ro * absSp, 0, 0, Math.PI * 2);
          ctx.fillStyle = rgba(p.colorRgb, baseAlpha, (tb.rIn > 0 ? 0.85 : 1.0) * boost);
          ctx.fill();
          ctx.strokeStyle = rgba(p.edgeRgb, strokeAlpha * 0.9, boost);
          ctx.lineWidth = 1;
          ctx.stroke();

          if (tb.rIn > 0) {
            const ri = tb.rIn * lastScale * tc.persp;
            ctx.beginPath();
            ctx.ellipse(tc.x, tc.y, ri, ri * absSp, 0, 0, Math.PI * 2);
            ctx.fillStyle = rgba(p.colorRgb, baseAlpha, 0.48);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }
  }

  function pick(localX: number, localY: number): number {
    for (let i = hitPolys.length - 1; i >= 0; i--) {
      if (pointInQuad(localX, localY, hitPolys[i].pts)) {
        return hitPolys[i].pieceIndex;
      }
    }
    return -1;
  }

  function hitsPieceAtOffset(
    localX: number,
    localY: number,
    st: PhysicsState,
    pieceIndex: number,
    offX: number,
    offY: number,
    offZ: number,
    _tapBottomInsetPx: number,
  ): boolean {
    const p = model.pieces[pieceIndex];
    if (!p || !st.pieceVisible[pieceIndex]) return false;
    const cx = p.restX + offX;
    const y0 = p.restY + offY;
    const cz = p.restZ + offZ;
    const y1 = y0 + p.height + (p.kind === "brick" ? STUD_HEIGHT * 0.85 : STUD_HEIGHT * 0.4);
    const hx = p.lx * 0.5;
    const hz = p.lz * 0.5;
    const pts = [
      project(cx - hx, y0, cz - hz, st),
      project(cx + hx, y0, cz - hz, st),
      project(cx + hx, y0, cz + hz, st),
      project(cx - hx, y0, cz + hz, st),
      project(cx - hx, y1, cz - hz, st),
      project(cx + hx, y1, cz - hz, st),
      project(cx + hx, y1, cz + hz, st),
      project(cx - hx, y1, cz + hz, st),
    ];
    const quads = [
      [pts[3], pts[2], pts[6], pts[7]],
      [pts[1], pts[0], pts[4], pts[5]],
      [pts[2], pts[1], pts[5], pts[6]],
      [pts[0], pts[3], pts[7], pts[4]],
      [pts[4], pts[5], pts[6], pts[7]],
      [pts[0], pts[3], pts[2], pts[1]],
    ];
    for (const q of quads) {
      if (pointInQuad(localX, localY, q)) return true;
    }
    return false;
  }

  function projectPieceCenter(pieceIndex: number, st: PhysicsState): { x: number; y: number } | null {
    const p = model.pieces[pieceIndex];
    if (!p || !st.pieceVisible[pieceIndex]) return null;
    const b3 = pieceIndex * 3;
    const pt = project(
      p.restX + st.pieceOffset[b3],
      p.restY + p.height * 0.5 + st.pieceOffset[b3 + 1],
      p.restZ + st.pieceOffset[b3 + 2],
      st,
    );
    return { x: pt.x, y: pt.y };
  }

  return {
    mode: "canvas2d",
    canvas,
    resize,
    render,
    pick,
    hitsPieceAtOffset,
    projectPieceCenter,
    repaintLabels: () => {},
    getMetrics: () => ({ drawCalls: 1, triangles: 0, lineSegments: 0 }),
    destroy: () => {
      canvas.remove();
    },
  };
}
