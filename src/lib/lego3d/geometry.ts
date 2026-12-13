import {
  DynamicDrawUsage,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from "three/src/constants.js";
import { BufferAttribute, Float32BufferAttribute } from "three/src/core/BufferAttribute.js";
import { BufferGeometry } from "three/src/core/BufferGeometry.js";
import { CanvasTexture } from "three/src/textures/CanvasTexture.js";
import { drawBrickFacePlaque } from "./labels";
import type { SculptureModel } from "./layout";
import {
  BEVEL,
  BRICK_ROOF,
  PLATE_ROOF,
  STUD_CHAMFER,
  STUD_HEIGHT,
  STUD_PITCH,
  STUD_RADIUS,
  WALL_THICKNESS,
  type FaceKey,
  type LegoPieceSpec,
} from "./types";

const STUD_SEG = 12;
const TUBE_SEG = 12;

type Vec3 = readonly [number, number, number];

class EraGeometryAcc {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly shade: number[] = [];
  readonly part: number[] = [];
  readonly localIdx: number[] = [];
  readonly indices: number[] = [];
  vertCount = 0;
  triCount = 0;

  private currentLocalIdx = 0;
  private currentPart = 0;

  setPieceAndPart(eraLocalIdx: number, partType: number): void {
    this.currentLocalIdx = eraLocalIdx;
    this.currentPart = partType;
  }

  addVert(p: Vec3, n: Vec3, sh: number): number {
    const idx = this.vertCount++;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.shade.push(sh);
    this.part.push(this.currentPart);
    this.localIdx.push(this.currentLocalIdx);
    return idx;
  }

  addTri(a: Vec3, b: Vec3, c: Vec3, na: Vec3, nb: Vec3, nc: Vec3, sh: number): void {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const dot = cx * (na[0] + nb[0] + nc[0]) + cy * (na[1] + nb[1] + nc[1]) + cz * (na[2] + nb[2] + nc[2]);

    const i0 = this.addVert(a, na, sh);
    if (dot >= 0) {
      const i1 = this.addVert(b, nb, sh);
      const i2 = this.addVert(c, nc, sh);
      this.indices.push(i0, i1, i2);
    } else {
      const i1 = this.addVert(c, nc, sh);
      const i2 = this.addVert(b, nb, sh);
      this.indices.push(i0, i1, i2);
    }
    this.triCount++;
  }

  addQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3 | readonly [Vec3, Vec3, Vec3, Vec3], sh: number): void {
    const isSingle = typeof n[0] === "number";
    const n0 = (isSingle ? n : n[0]) as Vec3;
    const n1 = (isSingle ? n : n[1]) as Vec3;
    const n2 = (isSingle ? n : n[2]) as Vec3;
    const n3 = (isSingle ? n : n[3]) as Vec3;

    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const dot =
      cx * (n0[0] + n1[0] + n2[0] + n3[0]) +
      cy * (n0[1] + n1[1] + n2[1] + n3[1]) +
      cz * (n0[2] + n1[2] + n2[2] + n3[2]);

    const i0 = this.addVert(a, n0, sh);
    const i1 = this.addVert(b, n1, sh);
    const i2 = this.addVert(c, n2, sh);
    const i3 = this.addVert(d, n3, sh);

    if (dot >= 0) {
      this.indices.push(i0, i1, i2, i0, i2, i3);
    } else {
      this.indices.push(i0, i2, i1, i0, i3, i2);
    }
    this.triCount += 2;
  }
}

function norm3(x: number, y: number, z: number): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/**
 * Appends one complete authentic LEGO piece (recessed cavity + hollow coupling tubes / solid pins
 * + chamfered shell + beveled top studs) in piece-rest world coordinates.
 * Internal underside geometry is emitted first, then outer shell, then top studs so depthWrite
 * produces clean translucent layering from both overhead AND underside 360° views.
 */
function appendCompletePiece(acc: EraGeometryAcc, p: LegoPieceSpec): void {
  const rx = p.restX;
  const ry = p.restY;
  const rz = p.restZ;
  const hx = p.lx * 0.5;
  const hz = p.lz * 0.5;
  const h = p.height;
  const bev = Math.min(BEVEL, h * 0.14);
  const roof = p.kind === "plate" ? PLATE_ROOF : BRICK_ROOF;
  const yc = Math.max(0.08, h - roof);

  const ox = hx - bev;
  const oz = hz - bev;
  const ix = Math.max(0.08, hx - WALL_THICKNESS);
  const iz = Math.max(0.08, hz - WALL_THICKNESS);
  const dn: Vec3 = [0, -1, 0];
  const up: Vec3 = [0, 1, 0];

  // --- PART 2: Recessed underside cavity + hollow coupling tubes (2xN+) / solid pins (1xN) ---
  acc.setPieceAndPart(p.eraLocalIndex, 2);

  // Recessed cavity ceiling
  acc.addQuad(
    [rx - ix, ry + yc, rz - iz],
    [rx + ix, ry + yc, rz - iz],
    [rx + ix, ry + yc, rz + iz],
    [rx - ix, ry + yc, rz + iz],
    dn,
    0.58,
  );

  // Recessed inner cavity walls & bottom perimeter rim
  const outerRim: readonly Vec3[] = [
    [rx - ox, ry, rz - oz],
    [rx + ox, ry, rz - oz],
    [rx + ox, ry, rz + oz],
    [rx - ox, ry, rz + oz],
  ];
  const innerRim: readonly Vec3[] = [
    [rx - ix, ry, rz - iz],
    [rx + ix, ry, rz - iz],
    [rx + ix, ry, rz + iz],
    [rx - ix, ry, rz + iz],
  ];

  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // Bottom rim ring (-Y)
    acc.addQuad(outerRim[i], outerRim[j], innerRim[j], innerRim[i], dn, 0.84);
    // Inner cavity wall facing inward toward brick center
    const mx = rx - (innerRim[i][0] + innerRim[j][0]) * 0.5;
    const mz = rz - (innerRim[i][2] + innerRim[j][2]) * 0.5;
    const inNorm = norm3(mx, 0, mz);
    acc.addQuad(
      innerRim[i],
      innerRim[j],
      [innerRim[j][0], ry + yc, innerRim[j][2]],
      [innerRim[i][0], ry + yc, innerRim[i][2]],
      inNorm,
      0.66,
    );
  }

  // Hollow cylindrical coupling tubes (w>=2 && d>=2) OR solid cylindrical pins (1xN)
  const yBot = ry + 0.012;
  const yTop = ry + yc;
  for (const t of p.undersides) {
    const tcx = rx + t.cx;
    const tcz = rz + t.cz;
    for (let s = 0; s < TUBE_SEG; s++) {
      const a0 = (s / TUBE_SEG) * Math.PI * 2;
      const a1 = ((s + 1) / TUBE_SEG) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const n0: Vec3 = [c0, 0, s0];
      const n1: Vec3 = [c1, 0, s1];
      const o0b: Vec3 = [tcx + t.rOut * c0, yBot, tcz + t.rOut * s0];
      const o1b: Vec3 = [tcx + t.rOut * c1, yBot, tcz + t.rOut * s1];
      const o1t: Vec3 = [o1b[0], yTop, o1b[2]];
      const o0t: Vec3 = [o0b[0], yTop, o0b[2]];

      // Outer cylinder wall
      acc.addQuad(o0b, o1b, o1t, o0t, [n0, n1, n1, n0], 0.80);

      if (t.rIn > 0) {
        // Authentic hollow coupling tube: bottom annular ring + inner hollow cylinder wall
        const i0b: Vec3 = [tcx + t.rIn * c0, yBot, tcz + t.rIn * s0];
        const i1b: Vec3 = [tcx + t.rIn * c1, yBot, tcz + t.rIn * s1];
        const i1t: Vec3 = [i1b[0], yTop, i1b[2]];
        const i0t: Vec3 = [i0b[0], yTop, i0b[2]];
        const in0: Vec3 = [-c0, 0, -s0];
        const in1: Vec3 = [-c1, 0, -s1];

        acc.addQuad(o0b, o1b, i1b, i0b, dn, 0.90);
        acc.addQuad(i0b, i1b, i1t, i0t, [in0, in1, in1, in0], 0.56);
      } else {
        // Authentic solid non-hollow pin under 1xN bricks: solid bottom cap
        acc.addTri([tcx, yBot, tcz], o0b, o1b, dn, dn, dn, 0.90);
      }
    }
  }

  // --- PART 0: Analytically chamfered outer brick/plate shell (open bottom) ---
  acc.setPieceAndPart(p.eraLocalIndex, 0);
  const iy0 = ry + bev;
  const iy1 = ry + h - bev;
  const ty = ry + h;
  const by = ry;

  const tFL: Vec3 = [rx - ox, ty, rz + oz];
  const tFR: Vec3 = [rx + ox, ty, rz + oz];
  const tBR: Vec3 = [rx + ox, ty, rz - oz];
  const tBL: Vec3 = [rx - ox, ty, rz - oz];

  const bFL: Vec3 = [rx - ox, by, rz + oz];
  const bFR: Vec3 = [rx + ox, by, rz + oz];
  const bBR: Vec3 = [rx + ox, by, rz - oz];
  const bBL: Vec3 = [rx - ox, by, rz - oz];

  const fTL: Vec3 = [rx - ox, iy1, rz + hz];
  const fTR: Vec3 = [rx + ox, iy1, rz + hz];
  const fBR: Vec3 = [rx + ox, iy0, rz + hz];
  const fBL: Vec3 = [rx - ox, iy0, rz + hz];

  const kTL: Vec3 = [rx - ox, iy1, rz - hz];
  const kTR: Vec3 = [rx + ox, iy1, rz - hz];
  const kBR: Vec3 = [rx + ox, iy0, rz - hz];
  const kBL: Vec3 = [rx - ox, iy0, rz - hz];

  const rTF: Vec3 = [rx + hx, iy1, rz + oz];
  const rTB: Vec3 = [rx + hx, iy1, rz - oz];
  const rBB: Vec3 = [rx + hx, iy0, rz - oz];
  const rBF: Vec3 = [rx + hx, iy0, rz + oz];

  const lTF: Vec3 = [rx - hx, iy1, rz + oz];
  const lTB: Vec3 = [rx - hx, iy1, rz - oz];
  const lBB: Vec3 = [rx - hx, iy0, rz - oz];
  const lBF: Vec3 = [rx - hx, iy0, rz + oz];

  // Top + 4 side flat faces
  acc.addQuad(tFL, tFR, tBR, tBL, up, 1.0);
  acc.addQuad(fBL, fBR, fTR, fTL, [0, 0, 1], 0.96);
  acc.addQuad(kBR, kBL, kTL, kTR, [0, 0, -1], 0.92);
  acc.addQuad(rBF, rBB, rTB, rTF, [1, 0, 0], 0.95);
  acc.addQuad(lBB, lBF, lTF, lTB, [-1, 0, 0], 0.93);

  // 12 chamfer bevel strips
  const inv2 = Math.SQRT1_2;
  acc.addQuad(fTL, fTR, tFR, tFL, [0, inv2, inv2], 1.06);
  acc.addQuad(kTR, kTL, tBL, tBR, [0, inv2, -inv2], 1.04);
  acc.addQuad(rTF, rTB, tBR, tFR, [inv2, inv2, 0], 1.05);
  acc.addQuad(lTB, lTF, tFL, tBL, [-inv2, inv2, 0], 1.03);

  acc.addQuad(bFL, bFR, fBR, fBL, [0, -inv2, inv2], 0.88);
  acc.addQuad(bBR, bBL, kBL, kBR, [0, -inv2, -inv2], 0.86);
  acc.addQuad(bFR, bBR, rBB, rBF, [inv2, -inv2, 0], 0.88);
  acc.addQuad(bBL, bFL, lBF, lBB, [-inv2, -inv2, 0], 0.86);

  acc.addQuad(fBR, rBF, rTF, fTR, [inv2, 0, inv2], 1.02);
  acc.addQuad(rBB, kBR, kTR, rTB, [inv2, 0, -inv2], 0.98);
  acc.addQuad(kBL, lBB, lTB, kTL, [-inv2, 0, -inv2], 0.96);
  acc.addQuad(lBF, fBL, fTL, lTF, [-inv2, 0, inv2], 1.0);

  // 8 corner bevel triangles
  const inv3 = 1 / Math.sqrt(3);
  const cTFR: Vec3 = [inv3, inv3, inv3];
  const cTBR: Vec3 = [inv3, inv3, -inv3];
  const cTBL: Vec3 = [-inv3, inv3, -inv3];
  const cTFL: Vec3 = [-inv3, inv3, inv3];
  const cBFR: Vec3 = [inv3, -inv3, inv3];
  const cBBR: Vec3 = [inv3, -inv3, -inv3];
  const cBBL: Vec3 = [-inv3, -inv3, -inv3];
  const cBFL: Vec3 = [-inv3, -inv3, inv3];

  acc.addTri(tFR, fTR, rTF, cTFR, cTFR, cTFR, 1.06);
  acc.addTri(tBR, rTB, kTR, cTBR, cTBR, cTBR, 1.04);
  acc.addTri(tBL, kTL, lTB, cTBL, cTBL, cTBL, 1.02);
  acc.addTri(tFL, lTF, fTL, cTFL, cTFL, cTFL, 1.05);
  acc.addTri(bFR, rBF, fBR, cBFR, cBFR, cBFR, 0.88);
  acc.addTri(bBR, kBR, rBB, cBBR, cBBR, cBBR, 0.86);
  acc.addTri(bBL, lBB, kBL, cBBL, cBBL, cBBL, 0.86);
  acc.addTri(bFL, fBL, lBF, cBFL, cBFL, cBFL, 0.88);

  // --- PART 1: Beveled cylindrical top studs ---
  acc.setPieceAndPart(p.eraLocalIndex, 1);
  const sy0 = ry + h;
  const sy1 = sy0 + STUD_HEIGHT - STUD_CHAMFER;
  const sy2 = sy0 + STUD_HEIGHT;
  const sr0 = STUD_RADIUS;
  const sr1 = STUD_RADIUS - STUD_CHAMFER;

  for (let i = 0; i < p.w; i++) {
    for (let j = 0; j < p.d; j++) {
      const scx = rx + (i - (p.w - 1) * 0.5) * STUD_PITCH;
      const scz = rz + (j - (p.d - 1) * 0.5) * STUD_PITCH;

      for (let s = 0; s < STUD_SEG; s++) {
        const a0 = (s / STUD_SEG) * Math.PI * 2;
        const a1 = ((s + 1) / STUD_SEG) * Math.PI * 2;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);

        const n0: Vec3 = [c0, 0, s0];
        const n1: Vec3 = [c1, 0, s1];
        const cn0: Vec3 = [c0 * inv2, inv2, s0 * inv2];
        const cn1: Vec3 = [c1 * inv2, inv2, s1 * inv2];

        const w00: Vec3 = [scx + sr0 * c0, sy0, scz + sr0 * s0];
        const w10: Vec3 = [scx + sr0 * c1, sy0, scz + sr0 * s1];
        const w11: Vec3 = [scx + sr0 * c1, sy1, scz + sr0 * s1];
        const w01: Vec3 = [scx + sr0 * c0, sy1, scz + sr0 * s0];

        const t0: Vec3 = [scx + sr1 * c0, sy2, scz + sr1 * s0];
        const t1: Vec3 = [scx + sr1 * c1, sy2, scz + sr1 * s1];

        acc.addQuad(w00, w10, w11, w01, [n0, n1, n1, n0], 0.98);
        acc.addQuad(w01, w11, t1, t0, [cn0, cn1, cn1, cn0], 1.07);
        acc.addTri([scx, sy2, scz], t0, t1, up, up, up, 1.03);
      }
    }
  }
}

export interface EraBatchedGeometry {
  readonly eraIndex: number;
  readonly pieceSpecs: readonly LegoPieceSpec[];
  readonly geometry: BufferGeometry;
  readonly indexArray: Uint16Array | Uint32Array;
  readonly pieceIndexSlices: readonly (Uint16Array | Uint32Array)[];
  readonly triangleCount: number;
  readonly scratchOrder: Int16Array;
  readonly scratchDepths: Float32Array;
  readonly lastOrder: Int16Array;
  lastVisibleCount: number;
}

export function buildEraGeometries(model: SculptureModel): readonly EraBatchedGeometry[] {
  const result: EraBatchedGeometry[] = [];

  for (let e = 0; e < model.eraPieces.length; e++) {
    const list = model.eraPieces[e];
    const acc = new EraGeometryAcc();
    const sliceRanges: [number, number][] = [];

    for (const p of list) {
      const start = acc.indices.length;
      appendCompletePiece(acc, p);
      sliceRanges.push([start, acc.indices.length]);
    }

    const use16 = acc.vertCount <= 65535;
    const indexArray = use16 ? new Uint16Array(acc.indices) : new Uint32Array(acc.indices);
    const pieceIndexSlices = sliceRanges.map(([s, end]) => indexArray.slice(s, end));
    const lastOrder = new Int16Array(list.length);
    lastOrder.fill(-1);

    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(acc.pos, 3));
    geo.setAttribute("normal", new Float32BufferAttribute(acc.nor, 3));
    geo.setAttribute("aShade", new Float32BufferAttribute(acc.shade, 1));
    geo.setAttribute("aPartType", new Float32BufferAttribute(acc.part, 1));
    geo.setAttribute("aLocalIdx", new Float32BufferAttribute(acc.localIdx, 1));
    const indexAttr = new BufferAttribute(indexArray, 1);
    indexAttr.setUsage(DynamicDrawUsage);
    geo.setIndex(indexAttr);
    geo.computeBoundingSphere();

    result.push({
      eraIndex: e,
      pieceSpecs: list,
      geometry: geo,
      indexArray,
      pieceIndexSlices,
      triangleCount: acc.triCount,
      scratchOrder: new Int16Array(list.length),
      scratchDepths: new Float32Array(list.length),
      lastOrder,
      lastVisibleCount: -1,
    });
  }

  return result;
}

/**
 * Reorders an Era's index buffer back-to-front relative to the camera forward vector
 * using zero per-frame allocations, and skips index buffer copy + GPU upload whenever
 * the sorted draw order is unchanged from the previous frame.
 */
export function sortEraIndicesBackToFront(
  batch: EraBatchedGeometry,
  pieceOffsets: Float32Array,
  pieceVisible: Uint8Array,
  camFwdX: number,
  camFwdY: number,
  camFwdZ: number,
): void {
  const count = batch.pieceSpecs.length;
  const order = batch.scratchOrder;
  const depths = batch.scratchDepths;
  let visCount = 0;

  for (let i = 0; i < count; i++) {
    const p = batch.pieceSpecs[i];
    if (!pieceVisible[p.pieceIndex]) continue;
    const base = p.pieceIndex * 3;
    const cx = p.restX + pieceOffsets[base];
    const cy = p.restY + p.height * 0.5 + pieceOffsets[base + 1];
    const cz = p.restZ + pieceOffsets[base + 2];
    // Larger dot along camera-forward = further from camera -> draw first!
    depths[i] = cx * camFwdX + cy * camFwdY + cz * camFwdZ;
    order[visCount++] = i;
  }

  // Zero-allocation insertion sort descending by depth (era piece count <= 16)
  for (let i = 1; i < visCount; i++) {
    const curIdx = order[i];
    const curDepth = depths[curIdx];
    let j = i - 1;
    while (j >= 0 && depths[order[j]] < curDepth) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = curIdx;
  }

  if (visCount === batch.lastVisibleCount) {
    let same = true;
    for (let i = 0; i < visCount; i++) {
      if (order[i] !== batch.lastOrder[i]) {
        same = false;
        break;
      }
    }
    if (same) return;
  }

  batch.lastVisibleCount = visCount;
  let cursor = 0;
  const dst = batch.indexArray;
  for (let i = 0; i < visCount; i++) {
    const localIdx = order[i];
    batch.lastOrder[i] = localIdx;
    const slice = batch.pieceIndexSlices[localIdx];
    dst.set(slice, cursor);
    cursor += slice.length;
  }

  batch.geometry.setDrawRange(0, cursor);
  const idxAttr = batch.geometry.getIndex();
  if (idxAttr) idxAttr.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Batched same-hue edge & stud/tube highlight wireframes (2 batches <= 30 pieces each)

export interface EdgeBatchGeometry {
  readonly pieceIndices: readonly number[];
  readonly geometry: BufferGeometry;
  readonly segmentCount: number;
}

export function buildEdgeBatches(model: SculptureModel): readonly EdgeBatchGeometry[] {
  const BATCH_CAP = 30;
  const batches: EdgeBatchGeometry[] = [];

  for (let start = 0; start < model.pieces.length; start += BATCH_CAP) {
    const subList = model.pieces.slice(start, start + BATCH_CAP);
    const pos: number[] = [];
    const col: number[] = [];
    const bIdx: number[] = [];
    const kind: number[] = [];
    let segCount = 0;

    const seg = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      rgb: readonly [number, number, number],
      localI: number,
      k: number,
    ) => {
      pos.push(x0, y0, z0, x1, y1, z1);
      col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
      bIdx.push(localI, localI);
      kind.push(k, k);
      segCount++;
    };

    subList.forEach((p, localI) => {
      const rx = p.restX;
      const ry = p.restY;
      const rz = p.restZ;
      const hx = p.lx * 0.5 + 0.002;
      const hz = p.lz * 0.5 + 0.002;
      const y0 = ry + 0.002;
      const y1 = ry + p.height + 0.002;
      const rgb = p.edgeRgb;

      // 12 outer molding edges (kind = 0)
      seg(rx - hx, y0, rz + hz, rx + hx, y0, rz + hz, rgb, localI, 0);
      seg(rx + hx, y0, rz + hz, rx + hx, y0, rz - hz, rgb, localI, 0);
      seg(rx + hx, y0, rz - hz, rx - hx, y0, rz - hz, rgb, localI, 0);
      seg(rx - hx, y0, rz - hz, rx - hx, y0, rz + hz, rgb, localI, 0);

      seg(rx - hx, y1, rz + hz, rx + hx, y1, rz + hz, rgb, localI, 0);
      seg(rx + hx, y1, rz + hz, rx + hx, y1, rz - hz, rgb, localI, 0);
      seg(rx + hx, y1, rz - hz, rx - hx, y1, rz - hz, rgb, localI, 0);
      seg(rx - hx, y1, rz - hz, rx - hx, y1, rz + hz, rgb, localI, 0);

      seg(rx - hx, y0, rz + hz, rx - hx, y1, rz + hz, rgb, localI, 0);
      seg(rx + hx, y0, rz + hz, rx + hx, y1, rz + hz, rgb, localI, 0);
      seg(rx + hx, y0, rz - hz, rx + hx, y1, rz - hz, rgb, localI, 0);
      seg(rx - hx, y0, rz - hz, rx - hx, y1, rz - hz, rgb, localI, 0);

      // Stud top circular rims (kind = 1; omitted on dark build plates to save 3,864 hidden segments under bricks)
      if (p.kind !== "plate") {
        const ringSegs = 14;
        const syTop = ry + p.height + STUD_HEIGHT + 0.002;
        const rTop = STUD_RADIUS - STUD_CHAMFER * 0.5;
        for (let i = 0; i < p.w; i++) {
          for (let j = 0; j < p.d; j++) {
            const cx = rx + (i - (p.w - 1) * 0.5) * STUD_PITCH;
            const cz = rz + (j - (p.d - 1) * 0.5) * STUD_PITCH;
            for (let s = 0; s < ringSegs; s++) {
              const a0 = (s / ringSegs) * Math.PI * 2;
              const a1 = ((s + 1) / ringSegs) * Math.PI * 2;
              seg(
                cx + rTop * Math.cos(a0),
                syTop,
                cz + rTop * Math.sin(a0),
                cx + rTop * Math.cos(a1),
                syTop,
                cz + rTop * Math.sin(a1),
                rgb,
                localI,
                1,
              );
            }
          }
        }
      }

      // Underside coupling tube / solid pin bottom rings (bricks kind=2.0 with inner ring for hollow tubes; plates kind=1.6)
      const isBrick = p.kind === "brick";
      const tSegs = isBrick ? 12 : 10;
      const tKind = isBrick ? 2.0 : 1.6;
      const uy = ry + 0.012;
      for (const tb of p.undersides) {
        const tcx = rx + tb.cx;
        const tcz = rz + tb.cz;
        for (let s = 0; s < tSegs; s++) {
          const a0 = (s / tSegs) * Math.PI * 2;
          const a1 = ((s + 1) / tSegs) * Math.PI * 2;
          const c0 = Math.cos(a0);
          const s0 = Math.sin(a0);
          const c1 = Math.cos(a1);
          const s1 = Math.sin(a1);
          seg(
            tcx + tb.rOut * c0,
            uy,
            tcz + tb.rOut * s0,
            tcx + tb.rOut * c1,
            uy,
            tcz + tb.rOut * s1,
            rgb,
            localI,
            tKind,
          );
          if (isBrick && tb.rIn > 0) {
            seg(
              tcx + tb.rIn * c0,
              uy,
              tcz + tb.rIn * s0,
              tcx + tb.rIn * c1,
              uy,
              tcz + tb.rIn * s1,
              rgb,
              localI,
              tKind,
            );
          }
        }
      }
    });

    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new Float32BufferAttribute(col, 3));
    geo.setAttribute("aBatchIdx", new Float32BufferAttribute(bIdx, 1));
    geo.setAttribute("aKind", new Float32BufferAttribute(kind, 1));
    geo.computeBoundingSphere();

    batches.push({
      pieceIndices: subList.map((p) => p.pieceIndex),
      geometry: geo,
      segmentCount: segCount,
    });
  }

  return batches;
}

export interface LabelAtlasBatch {
  readonly texture: CanvasTexture;
  readonly geometry: BufferGeometry;
  readonly labeledPieces: readonly LegoPieceSpec[];
  readonly repaint: () => void;
}

export function buildLabelAtlasBatch(model: SculptureModel, maxAnisotropy: number): LabelAtlasBatch {
  const AW = 2048;
  const AH = 2048;
  const canvas = document.createElement("canvas");
  canvas.width = AW;
  canvas.height = AH;

  const yBotLocal = 0.085;
  const yTopLocal = 0.875; // 0.79u plaque height on 0.96u standard brick
  const quadH = yTopLocal - yBotLocal;
  const drawH = 160; // crisp 160px atlas row height (~203 px per world unit)

  interface PlaqueSlot {
    readonly piece: LegoPieceSpec;
    readonly faceStuds: number;
    readonly ox: number;
    readonly oy: number;
    readonly pw: number;
    readonly ph: number;
    readonly u0: number;
    readonly u1: number;
    readonly v0: number;
    readonly v1: number;
  }

  const slots: PlaqueSlot[] = [];
  const pos: number[] = [];
  const uvs: number[] = [];
  const labelIdxAttr: number[] = [];

  let curX = 10;
  let curY = 10;
  const rowStep = drawH + 12;

  function allocPlaque(piece: LegoPieceSpec, spanWorld: number, faceStuds: number): PlaqueSlot {
    const pw = Math.min(860, Math.max(160, Math.round(drawH * (spanWorld / quadH))));
    if (curX + pw + 10 > AW) {
      curX = 10;
      curY += rowStep;
    }
    const slot: PlaqueSlot = {
      piece,
      faceStuds,
      ox: curX,
      oy: curY,
      pw,
      ph: drawH,
      u0: curX / AW,
      u1: (curX + pw) / AW,
      v0: 1 - (curY + drawH) / AH,
      v1: 1 - curY / AH,
    };
    curX += pw + 10;
    slots.push(slot);
    return slot;
  }

  function addQuad(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, s: PlaqueSlot, lIdx: number): void {
    pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p0[0], p0[1], p0[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    uvs.push(
      s.u0, s.v0,
      s.u1, s.v0,
      s.u1, s.v1,
      s.u0, s.v0,
      s.u1, s.v1,
      s.u0, s.v1,
    );
    labelIdxAttr.push(lIdx, lIdx, lIdx, lIdx, lIdx, lIdx);
  }

  for (const p of model.labeledPieces) {
    const rx = p.restX;
    const ry = p.restY;
    const rz = p.restZ;
    const hx = p.lx * 0.5;
    const hz = p.lz * 0.5;
    const eps = 0.006;
    const padX = Math.min(0.055, p.lx * 0.042);
    const padZ = Math.min(0.055, p.lz * 0.042);
    const spanX = Math.max(0.4, p.lx - padX * 2);
    const spanZ = Math.max(0.4, p.lz - padZ * 2);
    const yb = ry + yBotLocal;
    const yt = ry + yTopLocal;

    const needsXFace = p.labelFaces.includes("posZ") || p.labelFaces.includes("negZ");
    const needsZFace = p.labelFaces.includes("posX") || p.labelFaces.includes("negX");

    const slotX = needsXFace ? allocPlaque(p, spanX, p.w) : null;
    const slotZ =
      needsZFace
        ? p.w === p.d && slotX
          ? slotX
          : allocPlaque(p, spanZ, p.d)
        : null;

    for (const face of p.labelFaces as readonly FaceKey[]) {
      if (face === "posZ" && slotX) {
        addQuad(
          [rx - hx + padX, yb, rz + hz + eps],
          [rx + hx - padX, yb, rz + hz + eps],
          [rx + hx - padX, yt, rz + hz + eps],
          [rx - hx + padX, yt, rz + hz + eps],
          slotX,
          p.labelIndex,
        );
      } else if (face === "negZ" && slotX) {
        addQuad(
          [rx + hx - padX, yb, rz - hz - eps],
          [rx - hx + padX, yb, rz - hz - eps],
          [rx - hx + padX, yt, rz - hz - eps],
          [rx + hx - padX, yt, rz - hz - eps],
          slotX,
          p.labelIndex,
        );
      } else if (face === "posX" && slotZ) {
        addQuad(
          [rx + hx + eps, yb, rz + hz - padZ],
          [rx + hx + eps, yb, rz - hz + padZ],
          [rx + hx + eps, yt, rz - hz + padZ],
          [rx + hx + eps, yt, rz + hz - padZ],
          slotZ,
          p.labelIndex,
        );
      } else if (face === "negX" && slotZ) {
        addQuad(
          [rx - hx - eps, yb, rz - hz + padZ],
          [rx - hx - eps, yb, rz + hz - padZ],
          [rx - hx - eps, yt, rz + hz - padZ],
          [rx - hx - eps, yt, rz - hz + padZ],
          slotZ,
          p.labelIndex,
        );
      }
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;

  const repaint = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, AW, AH);
    for (const s of slots) {
      drawBrickFacePlaque(ctx, s.ox, s.oy, s.pw, s.ph, s.piece, s.faceStuds);
    }
    texture.needsUpdate = true;
  };

  repaint();

  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geo.setAttribute("aLabelIdx", new Float32BufferAttribute(labelIdxAttr, 1));
  geo.computeBoundingSphere();

  return {
    texture,
    geometry: geo,
    labeledPieces: model.labeledPieces,
    repaint,
  };
}
