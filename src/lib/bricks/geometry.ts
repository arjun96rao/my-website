import { BRICK_UNIT } from '../../data/bricks';

export interface BrickMeshData {
  vertices: Float32Array;
  indices: Uint16Array;
  halfWidth: number;
  halfDepth: number;
  studTopY: number;
}

interface MeshBuilder { verts: number[]; idx: number[]; }

function addVert(
  b: MeshBuilder, x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number,
): number {
  const len = Math.hypot(nx, ny, nz) || 1;
  const i = b.verts.length / 7;
  b.verts.push(x, y, z, nx / len, ny / len, nz / len, ao);
  return i;
}

function addQuad(b: MeshBuilder, a: number, c: number, d: number, e: number): void {
  b.idx.push(a, c, d, a, d, e);
}

function addRoundedBox(b: MeshBuilder, hx: number, hz: number, yMax: number, bevel: number): void {
  const r = Math.min(bevel, hx * 0.25, hz * 0.25, yMax * 0.25);
  const cy = yMax * 0.5, hy = cy;
  const ix = hx - r, iy = hy - r, iz = hz - r;

  // Subdivisions cluster across each beveled edge and leave a central cutout for the hollow underside.
  const axisSamples = (half: number): number[] => {
    const inner = (half - r) / half;
    const inset = Math.max(0.72, (half - 1.35) / half);
    const b1 = inner + (1 - inner) * 0.38, b2 = inner + (1 - inner) * 0.76;
    return [-1, -b2, -b1, -inner, -inset, inset, inner, b1, b2, 1];
  };

  const samples = [axisSamples(hx), axisSamples(hy), axisSamples(hz)];
  const faces: [number[], number[], number[], number, number, boolean?][] = [
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], 0, 2],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], 0, 2, true],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], 0, 1],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 0, 1],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], 2, 1],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 2, 1],
  ];

  for (const [dir, u, v, uAxis, vAxis, isBottom] of faces) {
    const uS = samples[uAxis], vS = samples[vAxis];
    const grid = vS.map((sv) => uS.map((su) => {
      const sx = dir[0] + u[0] * su + v[0] * sv;
      const sy = dir[1] + u[1] * su + v[1] * sv;
      const sz = dir[2] + u[2] * su + v[2] * sv;
      const px = sx * hx, py = sy * hy, pz = sz * hz;
      const cx0 = Math.max(-ix, Math.min(ix, px));
      const cy0 = Math.max(-iy, Math.min(iy, py));
      const cz0 = Math.max(-iz, Math.min(iz, pz));
      let dx = px - cx0, dy = py - cy0, dz = pz - cz0;
      const len = Math.hypot(dx, dy, dz);

      let x = px, y = cy + py, z = pz, nx = 0, ny = 0, nz = 0;
      if (len > 1e-6) {
        dx /= len; dy /= len; dz /= len;
        x = cx0 + dx * r; y = cy + cy0 + dy * r; z = cz0 + dz * r;
        nx = dx; ny = dy; nz = dz;
      } else if (Math.abs(sx) === 1) nx = Math.sign(sx);
      else if (Math.abs(sy) === 1) ny = Math.sign(sy);
      else nz = Math.sign(sz);

      let ao = isBottom ? 0.74 : 1.0;
      if (!isBottom && dir[1] === 0) {
        const yn = y / yMax;
        if (yn < 0.08) ao = 0.87 + (yn / 0.08) * 0.13;
        else if (yn > 0.92) ao = 0.93 + ((1 - yn) / 0.08) * 0.07;
      }
      return addVert(b, x, y, z, nx, ny, nz, ao);
    }));

    for (let j = 0; j < vS.length - 1; j++) {
      for (let i = 0; i < uS.length - 1; i++) {
        if (isBottom && i === 4 && j === 4) continue;
        addQuad(b, grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
      }
    }
  }
}

function addHollowUnderside(b: MeshBuilder, hx: number, hz: number, wStuds: number, dStuds: number): void {
  const ix = hx * Math.max(0.72, (hx - 1.35) / hx), iz = hz * Math.max(0.72, (hz - 1.35) / hz);
  const ceilY = 3.2;

  addQuad(
    b,
    addVert(b, -ix, ceilY, -iz, 0, -1, 0, 0.36), addVert(b, ix, ceilY, -iz, 0, -1, 0, 0.36),
    addVert(b, ix, ceilY, iz, 0, -1, 0, 0.36), addVert(b, -ix, ceilY, iz, 0, -1, 0, 0.36),
  );

  for (const [x0, z0, x1, z1, nx, nz] of [
    [-ix, -iz, ix, -iz, 0, 1], [ix, iz, -ix, iz, 0, -1],
    [-ix, iz, -ix, -iz, 1, 0], [ix, -iz, ix, iz, -1, 0],
  ]) {
    addQuad(
      b,
      addVert(b, x0, 0, z0, nx, 0, nz, 0.64), addVert(b, x1, 0, z1, nx, 0, nz, 0.64),
      addVert(b, x1, ceilY, z1, nx, 0, nz, 0.40), addVert(b, x0, ceilY, z0, nx, 0, nz, 0.40),
    );
  }

  const { pitch } = BRICK_UNIT;
  const outerR = 3.1, innerR = 2.3, segs = 16, bot = 0.12;
  for (let tx = 0; tx < wStuds - 1; tx++) {
    for (let tz = 0; tz < dStuds - 1; tz++) {
      const cx = (tx - (wStuds - 2) * 0.5) * pitch, cz = (tz - (dStuds - 2) * 0.5) * pitch;
      if (Math.abs(cx) + outerR > ix - 0.1 || Math.abs(cz) + outerR > iz - 0.1) continue;
      const rings: number[][] = [[], [], [], [], [], []];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        rings[0].push(addVert(b, cx + ca * outerR, bot, cz + sa * outerR, ca, 0, sa, 0.58));
        rings[1].push(addVert(b, cx + ca * outerR, ceilY, cz + sa * outerR, ca, 0, sa, 0.38));
        rings[2].push(addVert(b, cx + ca * innerR, bot, cz + sa * innerR, -ca, 0, -sa, 0.52));
        rings[3].push(addVert(b, cx + ca * innerR, ceilY, cz + sa * innerR, -ca, 0, -sa, 0.34));
        rings[4].push(addVert(b, cx + ca * outerR, bot, cz + sa * outerR, 0, -1, 0, 0.62));
        rings[5].push(addVert(b, cx + ca * innerR, bot, cz + sa * innerR, 0, -1, 0, 0.56));
      }
      for (let s = 0; s < segs; s++) {
        addQuad(b, rings[0][s + 1], rings[0][s], rings[1][s], rings[1][s + 1]);
        addQuad(b, rings[2][s], rings[2][s + 1], rings[3][s + 1], rings[3][s]);
        addQuad(b, rings[4][s], rings[4][s + 1], rings[5][s + 1], rings[5][s]);
      }
    }
  }
}

function addStud(b: MeshBuilder, cx: number, yBase: number, cz: number): void {
  const { studRadius: R, studHeight: H } = BRICK_UNIT;
  const bevel = 0.22, segs = 24;
  const rings: [number, number, number, number, number][] = [
    [R, yBase - 0.05, 1, 0, 0.68],
    [R, yBase + 0.45, 1, 0, 0.94],
    [R, yBase + H - bevel, 1, 0, 1.0],
    [R - bevel * 0.29, yBase + H - bevel * 0.29, 0.707, 0.707, 1.0],
    [R - bevel, yBase + H, 0, 1, 1.0],
  ];

  const rv = rings.map(([rad, y, nr, ny, ao]) => {
    const row: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      row.push(addVert(b, cx + ca * rad, y, cz + sa * rad, ca * nr, ny, sa * nr, ao));
    }
    return row;
  });

  for (let r = 0; r < rv.length - 1; r++) {
    for (let s = 0; s < segs; s++) addQuad(b, rv[r][s + 1], rv[r][s], rv[r + 1][s], rv[r + 1][s + 1]);
  }
  const cap = addVert(b, cx, yBase + H, cz, 0, 1, 0, 1.0);
  const top = rv[rv.length - 1];
  for (let s = 0; s < segs; s++) b.idx.push(cap, top[s + 1], top[s]);
}

export function createBrickGeometry(wStuds: number, dStuds: number): BrickMeshData {
  const { pitch, height, clearance, bevel, studHeight } = BRICK_UNIT;
  const halfWidth = (wStuds * pitch - clearance) * 0.5;
  const halfDepth = (dStuds * pitch - clearance) * 0.5;
  const builder: MeshBuilder = { verts: [], idx: [] };

  addRoundedBox(builder, halfWidth, halfDepth, height, bevel);
  addHollowUnderside(builder, halfWidth, halfDepth, wStuds, dStuds);
  for (let ix = 0; ix < wStuds; ix++) {
    const sx = (ix - (wStuds - 1) * 0.5) * pitch;
    for (let iz = 0; iz < dStuds; iz++) addStud(builder, sx, height, (iz - (dStuds - 1) * 0.5) * pitch);
  }
  return {
    vertices: new Float32Array(builder.verts),
    indices: new Uint16Array(builder.idx),
    halfWidth, halfDepth, studTopY: height + studHeight,
  };
}
