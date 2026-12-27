import { BRICK_UNIT } from '../../data/bricks';

export interface BrickMeshData {
  /** Interleaved float32: pos(3), normal(3), ao(1) = 7 floats per vertex. */
  vertices: Float32Array;
  indices: Uint16Array;
  halfWidth: number;
  halfDepth: number;
  height: number;
  studTopY: number;
}

interface MeshBuilder {
  verts: number[];
  idx: number[];
}

function addVert(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  ao: number,
): number {
  const len = Math.hypot(nx, ny, nz) || 1;
  const i = b.verts.length / 7;
  b.verts.push(x, y, z, nx / len, ny / len, nz / len, ao);
  return i;
}

function addQuad(b: MeshBuilder, a: number, c: number, d: number, e: number): void {
  b.idx.push(a, c, d, a, d, e);
}

/**
 * Generates a rounded-edge rectangular box centered on X/Z, resting on y = yMin..yMax.
 * Smooth curved bevels along all 12 edges and 8 corners give authentic satin ABS edge glints.
 */
function addRoundedBox(
  b: MeshBuilder,
  hx: number,
  hz: number,
  yMin: number,
  yMax: number,
  bevel: number,
  skipBottomCenter: boolean,
): void {
  const r = Math.min(bevel, hx * 0.25, hz * 0.25, (yMax - yMin) * 0.25);
  const seg = 3; // 3 segments per 90-deg corner -> crisp smooth normals

  const cy = (yMin + yMax) * 0.5;
  const hy = (yMax - yMin) * 0.5;
  const ix = hx - r;
  const iy = hy - r;
  const iz = hz - r;

  /**
   * Computes exact 1D coordinates along an axis of half-length `half` so that
   * 3 subdivisions land smoothly across each rounded bevel edge [half-r, half],
   * plus a clean interior margin for the underside cutout.
   */
  const axisSamples = (half: number): number[] => {
    const inner = (half - r) / half;
    const inset = Math.max(0.72, (half - 1.35) / half);
    const b1 = inner + (1 - inner) * 0.38;
    const b2 = inner + (1 - inner) * 0.76;
    return [-1, -b2, -b1, -inner, -inset, inset, inner, b1, b2, 1];
  };

  const samplesByAxis = [axisSamples(hx), axisSamples(hy), axisSamples(hz)];

  const mapPoint = (sx: number, sy: number, sz: number): [number, number, number, number, number, number] => {
    const px = sx * hx;
    const py = sy * hy;
    const pz = sz * hz;

    const cx0 = Math.max(-ix, Math.min(ix, px));
    const cy0 = Math.max(-iy, Math.min(iy, py));
    const cz0 = Math.max(-iz, Math.min(iz, pz));

    let dx = px - cx0;
    let dy = py - cy0;
    let dz = pz - cz0;
    const len = Math.hypot(dx, dy, dz);

    if (len > 1e-6) {
      dx /= len;
      dy /= len;
      dz /= len;
      return [cx0 + dx * r, cy + cy0 + dy * r, cz0 + dz * r, dx, dy, dz];
    }
    let nx = 0, ny = 0, nz = 0;
    if (Math.abs(sx) === 1) nx = Math.sign(sx);
    else if (Math.abs(sy) === 1) ny = Math.sign(sy);
    else nz = Math.sign(sz);
    return [px, cy + py, pz, nx, ny, nz];
  };

  const faces: {
    dir: [number, number, number];
    u: [number, number, number];
    v: [number, number, number];
    uAxis: number;
    vAxis: number;
    isBottom?: boolean;
  }[] = [
    { dir: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], uAxis: 0, vAxis: 2 }, // +Y top
    { dir: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], uAxis: 0, vAxis: 2, isBottom: true }, // -Y bottom
    { dir: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], uAxis: 0, vAxis: 1 }, // +Z front
    { dir: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], uAxis: 0, vAxis: 1 }, // -Z back
    { dir: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], uAxis: 2, vAxis: 1 }, // +X right
    { dir: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], uAxis: 2, vAxis: 1 }, // -X left
  ];

  for (const f of faces) {
    const uSamples = samplesByAxis[f.uAxis];
    const vSamples = samplesByAxis[f.vAxis];
    const nU = uSamples.length;
    const nV = vSamples.length;
    const grid: number[][] = [];
    for (let j = 0; j < nV; j++) {
      const row: number[] = [];
      const sv = vSamples[j];
      for (let i = 0; i < nU; i++) {
        const su = uSamples[i];
        const sx = f.dir[0] + f.u[0] * su + f.v[0] * sv;
        const sy = f.dir[1] + f.u[1] * su + f.v[1] * sv;
        const sz = f.dir[2] + f.u[2] * su + f.v[2] * sv;
        const [x, y, z, nx, ny, nz] = mapPoint(sx, sy, sz);

        // Subtle physical crease AO along bottom and top seams of vertical walls
        let ao = 1.0;
        if (f.isBottom) {
          ao = 0.74;
        } else if (f.dir[1] === 0) {
          const yNorm = (y - yMin) / (yMax - yMin);
          if (yNorm < 0.08) ao = 0.87 + (yNorm / 0.08) * 0.13;
          else if (yNorm > 0.92) ao = 0.93 + ((1 - yNorm) / 0.08) * 0.07;
        }
        row.push(addVert(b, x, y, z, nx, ny, nz, ao));
      }
      grid.push(row);
    }

    for (let j = 0; j < nV - 1; j++) {
      for (let i = 0; i < nU - 1; i++) {
        // Leave the central interior of the bottom open for the hollow underside cavity
        if (skipBottomCenter && f.isBottom && i === 4 && j === 4) {
          continue;
        }
        addQuad(b, grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
      }
    }
  }
}

/**
 * Adds a hollow recessed underside cavity and authentic inner clutch tubes
 * so lifted or bottom-viewed bricks read as genuine molded ABS pieces.
 */
function addHollowUnderside(
  b: MeshBuilder,
  hx: number,
  hz: number,
  wStuds: number,
  dStuds: number,
  yMin: number,
): void {
  // Match the bottom face's open center cutout exactly
  const ix = hx * Math.max(0.72, (hx - 1.35) / hx);
  const iz = hz * Math.max(0.72, (hz - 1.35) / hz);
  const ceilingY = yMin + 3.2;

  // Inner dark cavity ceiling facing downward (-Y)
  const c0 = addVert(b, -ix, ceilingY, -iz, 0, -1, 0, 0.36);
  const c1 = addVert(b, ix, ceilingY, -iz, 0, -1, 0, 0.36);
  const c2 = addVert(b, ix, ceilingY, iz, 0, -1, 0, 0.36);
  const c3 = addVert(b, -ix, ceilingY, iz, 0, -1, 0, 0.36);
  addQuad(b, c0, c1, c2, c3);

  // Four inner skirt walls facing inward
  const walls: [number, number, number, number, number, number][] = [
    [-ix, -iz, ix, -iz, 0, 1], // back wall facing +Z
    [ix, iz, -ix, iz, 0, -1], // front wall facing -Z
    [-ix, iz, -ix, -iz, 1, 0], // left wall facing +X
    [ix, -iz, ix, iz, -1, 0], // right wall facing -X
  ];

  for (const [x0, z0, x1, z1, nx, nz] of walls) {
    const v0 = addVert(b, x0, yMin, z0, nx, 0, nz, 0.64);
    const v1 = addVert(b, x1, yMin, z1, nx, 0, nz, 0.64);
    const v2 = addVert(b, x1, ceilingY, z1, nx, 0, nz, 0.40);
    const v3 = addVert(b, x0, ceilingY, z0, nx, 0, nz, 0.40);
    addQuad(b, v0, v1, v2, v3);
  }

  // Authentic inner clutch tubes centered between studs for >=2x2 bricks
  if (wStuds >= 2 && dStuds >= 2) {
    const pitch = BRICK_UNIT.pitch;
    const outerR = 3.1;
    const innerR = 2.3;
    const segs = 16;
    const tubeBottom = yMin + 0.12;

    for (let tx = 0; tx < wStuds - 1; tx++) {
      for (let tz = 0; tz < dStuds - 1; tz++) {
        const cx = (tx - (wStuds - 2) * 0.5) * pitch;
        const cz = (tz - (dStuds - 2) * 0.5) * pitch;
        if (Math.abs(cx) + outerR > ix - 0.1 || Math.abs(cz) + outerR > iz - 0.1) continue;

        const outBot: number[] = [];
        const outTop: number[] = [];
        const inBot: number[] = [];
        const inTop: number[] = [];
        const rimOut: number[] = [];
        const rimIn: number[] = [];

        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          outBot.push(addVert(b, cx + ca * outerR, tubeBottom, cz + sa * outerR, ca, 0, sa, 0.58));
          outTop.push(addVert(b, cx + ca * outerR, ceilingY, cz + sa * outerR, ca, 0, sa, 0.38));
          inBot.push(addVert(b, cx + ca * innerR, tubeBottom, cz + sa * innerR, -ca, 0, -sa, 0.52));
          inTop.push(addVert(b, cx + ca * innerR, ceilingY, cz + sa * innerR, -ca, 0, -sa, 0.34));
          rimOut.push(addVert(b, cx + ca * outerR, tubeBottom, cz + sa * outerR, 0, -1, 0, 0.62));
          rimIn.push(addVert(b, cx + ca * innerR, tubeBottom, cz + sa * innerR, 0, -1, 0, 0.56));
        }

        for (let s = 0; s < segs; s++) {
          addQuad(b, outBot[s + 1], outBot[s], outTop[s], outTop[s + 1]);
          addQuad(b, inBot[s], inBot[s + 1], inTop[s + 1], inTop[s]);
          addQuad(b, rimOut[s], rimOut[s + 1], rimIn[s + 1], rimIn[s]);
        }
      }
    }
  }
}

/**
 * Adds a clean beveled cylindrical stud (no logo/wordmark) with smooth shoulder catchlights
 * and subtle ambient occlusion right at the base seam.
 */
function addStud(b: MeshBuilder, cx: number, yBase: number, cz: number): void {
  const R = BRICK_UNIT.studRadius;
  const H = BRICK_UNIT.studHeight;
  const bevel = 0.22;
  const segs = 24;

  // Profile rings from base up to top bevel: [radius, y, nr, ny, ao]
  const rings: [number, number, number, number, number][] = [
    [R, yBase - 0.05, 1, 0, 0.68],
    [R, yBase + 0.45, 1, 0, 0.94],
    [R, yBase + H - bevel, 1, 0, 1.0],
    [R - bevel * 0.29, yBase + H - bevel * 0.29, 0.707, 0.707, 1.0],
    [R - bevel, yBase + H, 0, 1, 1.0],
  ];

  const ringVerts: number[][] = [];
  for (const [rad, y, nr, ny, ao] of rings) {
    const row: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      row.push(addVert(b, cx + ca * rad, y, cz + sa * rad, ca * nr, ny, sa * nr, ao));
    }
    ringVerts.push(row);
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      addQuad(b, ringVerts[r][s + 1], ringVerts[r][s], ringVerts[r + 1][s], ringVerts[r + 1][s + 1]);
    }
  }

  // Flat top cap (clean, no logo)
  const capCenter = addVert(b, cx, yBase + H, cz, 0, 1, 0, 1.0);
  const topRing = ringVerts[rings.length - 1];
  for (let s = 0; s < segs; s++) {
    b.idx.push(capCenter, topRing[s + 1], topRing[s]);
  }
}

export function createBrickGeometry(wStuds: number, dStuds: number): BrickMeshData {
  const { pitch, height, clearance, bevel, studHeight } = BRICK_UNIT;
  const halfWidth = (wStuds * pitch - clearance) * 0.5;
  const halfDepth = (dStuds * pitch - clearance) * 0.5;

  const builder: MeshBuilder = { verts: [], idx: [] };

  addRoundedBox(builder, halfWidth, halfDepth, 0, height, bevel, true);
  addHollowUnderside(builder, halfWidth, halfDepth, wStuds, dStuds, 0);

  for (let ix = 0; ix < wStuds; ix++) {
    const sx = (ix - (wStuds - 1) * 0.5) * pitch;
    for (let iz = 0; iz < dStuds; iz++) {
      const sz = (iz - (dStuds - 1) * 0.5) * pitch;
      addStud(builder, sx, height, sz);
    }
  }

  return {
    vertices: new Float32Array(builder.verts),
    indices: new Uint16Array(builder.idx),
    halfWidth,
    halfDepth,
    height,
    studTopY: height + studHeight,
  };
}
