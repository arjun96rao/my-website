/** Mesh builders. Every mesh is a bent grid, so one function makes all of them. */
import { arenas, height, inPocket, type Arena, type ArenaId } from './physics.ts';
import { ringHole, type Disk, type Outline, type Ring, type Tip } from './parts.ts';

type Point = [number, number, number];
/** Interleaved triangles: position (3), normal (3), shade or coverage (1). */
export type MeshData = Float32Array;
/** A part, plus the solid of revolution it smears into at speed. */
export interface SpunMesh {
  solid: MeshData;
  swept: MeshData;
}

const TAU = Math.PI * 2;
const CREASE = Math.cos(0.62);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function grid(
  rows: number,
  cols: number,
  at: (i: number, j: number) => Point,
  shade: (i: number, j: number) => number = () => 1,
  wrapRows = false,
): MeshData {
  const points: Point[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) points.push(at(i, j));
  const p = (i: number, j: number) => points[i * (cols + 1) + j];

  const faces: Point[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = p(i, j), b = p(i + 1, j + 1), c = p(i + 1, j), d = p(i, j + 1);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      const n: Point = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n) || 1;
      faces.push([n[0] / l, n[1] / l, n[2] / l]);
    }
  }
  // Columns always close on themselves; rows only for ring-shaped sections.
  const face = (i: number, j: number) => {
    if (wrapRows) i = (i + rows) % rows;
    if (i < 0 || i >= rows) return null;
    return faces[i * cols + ((j + cols) % cols)];
  };

  const out = new Float32Array(rows * cols * 6 * 7);
  let o = 0;
  const corner = (i: number, j: number, f: Point) => {
    let x = 0, y = 0, z = 0;
    for (const n of [face(i - 1, j - 1), face(i - 1, j), face(i, j - 1), face(i, j)]) {
      if (!n || n[0] * f[0] + n[1] * f[1] + n[2] * f[2] < CREASE) continue;
      x += n[0]; y += n[1]; z += n[2];
    }
    const l = Math.hypot(x, y, z) || 1;
    out.set(p(i, j), o);
    out[o + 3] = x / l; out[o + 4] = y / l; out[o + 5] = z / l;
    out[o + 6] = shade(i, j);
    o += 7;
  };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const f = faces[i * cols + j];
      corner(i, j, f); corner(i + 1, j, f); corner(i + 1, j + 1, f);
      corner(i, j, f); corner(i + 1, j + 1, f); corner(i, j + 1, f);
    }
  }
  return out;
}

const join = (...meshes: MeshData[]) => {
  const out = new Float32Array(meshes.reduce((n, m) => n + m.length, 0));
  let o = 0;
  for (const m of meshes) { out.set(m, o); o += m.length; }
  return out;
};

/** [radius, height], and optionally how much light reaches it. */
type Section = [r: number, y: number, light?: number][];

/** Carry a cross-section around the axis. Outlines give it a new shape at every angle. */
function loft(angles: number[], section: (a: number) => Section, closed = true): MeshData {
  const cols = angles.length;
  const cuts = angles.map(section);
  const n = cuts[0].length;
  const at = (i: number, j: number) => cuts[j % cols][i % n];
  return grid(closed ? n : n - 1, cols, (i, j) => {
    const [r, y] = at(i, j);
    const a = angles[j % cols];
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }, (i, j) => at(i, j)[2] ?? 1, closed);
}

const around = (count: number) => Array.from({ length: count }, (_, i) => (i / count) * TAU);

/**
 * Spend a fixed number of columns where an outline needs them: start fine and
 * keep dropping the point that matters least, so notches and corners stay
 * exact while long arcs get by on very few.
 */
function columns(outline: Outline, count: number) {
  const gap = (1.7 * TAU) / count;
  const points = around(720).map((a) => ({ a, x: Math.cos(a) * outline(a), y: Math.sin(a) * outline(a) }));
  while (points.length > count) {
    let least = Infinity;
    let drop = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[(i || points.length) - 1], q = points[i], r = points[(i + 1) % points.length];
      if ((r.a - p.a + TAU) % TAU > gap) continue;
      const area = Math.abs((q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y));
      if (area < least) { least = area; drop = i; }
    }
    points.splice(drop, 1);
  }
  return points.map((p) => p.a);
}

/** Spin a profile around the axis. */
export const lathe = (profile: Section, cols = 48, closed = false) => loft(around(cols), () => profile, closed);

/** What a part smears into: its solid core, then blades fading by how often they pass. */
function sweep(outline: Outline, hole: number, low: number, high: number): MeshData {
  const samples = around(360).map(outline);
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  const solid = lathe([[hole, low], [hole, high - 0.1], [min - 0.06, high], [min, high - 0.06], [min, low]], 48, true);
  const steps = Math.min(4, Math.ceil((max - min) / 0.16));
  const fins = [low + 0.05, (low + high) / 2, high - 0.07].map((y) =>
    lathe(Array.from({ length: steps + 1 }, (_, i) => {
      const r = min + ((max - min) * i) / steps;
      return [r, y, (samples.filter((s) => s >= r - 1e-6).length / samples.length) * 0.62];
    })),
  );
  return join(solid, ...fins);
}

/** A capped bar lying along the radius at `turn`. */
const box = (cx: number, half: number, low: number, high: number, wide: number, turn: number): MeshData => {
  const c = Math.cos(turn), s = Math.sin(turn);
  const y = (low + high) / 2, tall = (high - low) / 2;
  const loop = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  return grid(4, 3, (i, j) => {
    const [z, v] = loop[i % 4];
    const x = cx + (j < 2 ? -half : half);
    const open = j === 1 || j === 2 ? 1 : 0;
    return [x * c - z * wide * open * s, y + v * tall * open, x * s + z * wide * open * c];
  }, undefined, true);
};

export function ringMesh(ring: Ring): SpunMesh {
  const { outline } = ring;
  const round = ring.id === 'round';
  const low = 1.86;
  // A flat collar around the axle, then blades that climb toward the edge.
  const solid = loft(columns((a) => outline(a) + ringHole(a), 96), (a) => {
    const R = outline(a);
    const hole = ringHole(a);
    const top = round ? 2.4 : 2.26 + 0.38 * clamp((R - 2.1) / 0.6);
    return [
      [hole, low, 0.6], [hole, 2.2], [hole + 0.05, 2.24], [1.4, 2.24, 0.9], [1.56, top],
      [R - 0.1, top], [R, top - 0.08], [R - 0.02, low, 0.72],
    ];
  });
  return { solid, swept: sweep(outline, 1, low, round ? 2.4 : 2.5) };
}

export function diskMesh(disk: Disk): SpunMesh {
  const { outline, hole, boss, hoop } = disk;
  if (hoop) {
    // A heavy hoop on thin spokes: the mass is where it counts.
    const rim = loft(columns(outline, 56), (a) => {
      const R = outline(a);
      return [
        [hoop, 1.33, 0.8], [hoop, 1.75], [hoop + 0.05, 1.8, 0.78], [R - 0.05, 1.8, 0.92],
        [R, 1.75], [R, 1.33], [R - 0.05, 1.28], [hoop + 0.05, 1.28],
      ];
    });
    const hub = lathe([[1.28, 1.42], [1.28, 1.66, 0.8], [1.46, 1.66, 0.8], [1.46, 1.42]], 32, true);
    const spokes = [0, 1, 2, 3].map((i) => box(1.68, 0.27, 1.46, 1.62, 0.17, (i / 4) * TAU + TAU / 16));
    return { solid: join(rim, hub, ...spokes), swept: sweep(outline, hoop, 1.28, 1.8) };
  }
  // The faces the ring covers sit in its shade.
  const solid = loft(columns((a) => outline(a) + hole(a), 56), (a) => {
    const R = outline(a);
    const h = hole(a);
    return boss
      ? [
          [h, 1.24], [h, 1.84, 0.8], [boss - 0.06, 1.84, 0.8], [boss, 1.78, 0.86], [boss, 1.6, 0.62],
          [R - 0.05, 1.6, 0.95], [R, 1.55], [R, 1.45], [R - 0.05, 1.4],
        ]
      : [
          [h, 1.3], [h, 1.7, 0.7], [h + 0.1, 1.8, 0.7], [R - 0.3, 1.8, 0.74], [R - 0.05, 1.8, 0.96], [R, 1.75], [R, 1.35], [R - 0.05, 1.3],
        ];
  });
  return { solid, swept: boss ? sweep(outline, 0.86, 1.4, 1.6) : sweep(outline, 0.86, 1.3, 1.8) };
}

export function chipMesh(): SpunMesh {
  const hex: Outline = (a) => {
    const step = TAU / 6;
    return (0.92 * Math.cos(step / 2)) / Math.cos((((a % step) + step) % step) - step / 2);
  };
  const cap = (outline: Outline) =>
    loft(around(48), (a) => {
      const R = outline(a);
      return [[0, 2.54], [R - 0.05, 2.54], [R, 2.5], [R, 2.34, 0.8]];
    }, false);
  return { solid: cap(hex), swept: cap(() => 0.88) };
}

/** The spin gear the ripcord bites into, topped by the two lugs that hold the ring down. */
export function gearMesh() {
  const teeth = loft(around(48), (a) => {
    const R = 0.7 + 0.13 * ease(0.3, 0.7, 0.5 + 0.5 * Math.cos(a * 12));
    return [[0.3, 1.15], [0.3, 2.26], [R - 0.06, 2.36], [R, 2.32], [R, 1.19], [R - 0.04, 1.15]];
  });
  const lug = (turn: number) => box(1, 0.24, 2.25, 2.34, 0.16, turn);
  return join(teeth, lug(0), lug(TAU / 2));
}

export const baseMesh = (tip: Tip) => ({ body: lathe(tip.body), foot: lathe(tip.foot, 32) });

/* Arenas */

/** Dishes are drawn deeper than they are simulated, so slopes read at a glance. */
const DEPTH = { stadium: 3.2, kadai: 8.5 };
export const drawnHeight = (arena: Arena, r: number) =>
  (DEPTH[arena.id] * height(arena, Math.min(r, arena.radius))) / height(arena, arena.radius);

/** The molded edge bulges out around each pocket. */
const stadiumEdge = (a: number) => {
  const { pockets, radius } = arenas.stadium;
  return radius + 1.5 + 4.6 * ease(0.62, 1, Math.max(...pockets.map((c) => 0.5 + 0.5 * Math.cos(a - c))));
};

export function stadiumMesh(): MeshData {
  const arena = arenas.stadium;
  const R = arena.radius;
  const edge = drawnHeight(arena, R);
  const rim = edge + 1.7;
  const well = edge - 2.4;
  // Dish, wall, pocket floor, rim, then the outer skirt.
  const dish = Array.from({ length: 10 }, (_, i): [number, number] => {
    const r = (i / 9) * R;
    return [r, drawnHeight(arena, r)];
  });
  const open = (a: number) => inPocket(arena, a);
  return loft(columns((a) => stadiumEdge(a) + (open(a) ? 3 : 0), 96), (a) => {
    const out = stadiumEdge(a);
    const beyond = [0.08, 0.16, 0.3, 0.8, 0.84, 0.94, 1].map((t, k): [number, number, number] => {
      const inWell = open(a) && t > 0.1 && t < 0.82;
      return [k ? R + (out - R) * t : R + 0.12, inWell ? well : open(a) && !k ? edge : rim, inWell ? 0.5 : 1];
    });
    return [...dish, ...beyond, [out + 0.25, rim - 0.3], [out + 0.6, -0.6, 0.92]];
  }, false);
}

export function kadaiMesh(): MeshData {
  const arena = arenas.kadai;
  const R = arena.radius;
  const inside = Array.from({ length: 15 }, (_, i): [number, number] => {
    const r = (i / 14) * R;
    return [r, drawnHeight(arena, r)];
  });
  const lip = drawnHeight(arena, R);
  const outside = inside
    .filter((_, i) => i % 3 === 2)
    .reverse()
    .map(([r, y]): [number, number] => [r + 0.25, y - 0.45]);
  return lathe([...inside, [R + 0.55, lip + 0.12], [R + 0.7, lip - 0.05], [R + 0.5, lip - 0.25], ...outside], 96);
}

/** Two looped handles, each held under the lip by a pair of rivets. */
export function handlesMesh(): MeshData {
  const lip = drawnHeight(arenas.kadai, arenas.kadai.radius) - 0.35;
  const R = arenas.kadai.radius + 0.1;
  const tube = 0.42;
  // A squared-off loop in plan, lifting slightly away from the bowl.
  const path = (t: number) => {
    const px = 3.3 * Math.sin(t) ** 0.6;
    return [px, lip + px * 0.22, -4 * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.75];
  };
  const loops = [1, -1].map((side) =>
    grid(20, 8, (i, j) => {
      const t = (i / 20) * Math.PI;
      const b = (j / 8) * TAU;
      const [px, y, pz] = path(t);
      return [
        side * (R + px + Math.sin(t) * Math.cos(b) * tube),
        y + Math.sin(b) * tube,
        pz - Math.cos(t) * Math.cos(b) * tube,
      ];
    }),
  );
  const dome = lathe([[0.62, 0], [0.56, 0.2], [0.36, 0.36], [0, 0.42]], 12);
  const rivets = [[1, 0.13], [1, Math.PI - 0.13], [-1, 0.13], [-1, Math.PI - 0.13]].map(([side, t]) => {
    const [px, y, pz] = path(t);
    const rivet = dome.slice();
    for (let i = 0; i < rivet.length; i += 7) {
      rivet[i] += side * (R + px);
      rivet[i + 1] += y + tube * 0.72;
      rivet[i + 2] += pz;
    }
    return rivet;
  });
  return join(...loops, ...rivets);
}

/** Soft contact shadows on the paper. Shade is coverage here, as on a swept blade. */
export function groundMesh(id: ArenaId): MeshData {
  const stadium = id === 'stadium';
  const edge = (a: number) => (stadium ? stadiumEdge(a) + 0.6 : 11);
  const [x, y, z] = stadium ? [0.5, -0.62, -0.3] : [1.6, -0.5, -1.2];
  const soft = stadium ? 2.2 : 5;
  const mesh = loft(around(48), (a) => {
    const R = edge(a);
    return [[0, y, 1], [R - soft, y, 1], [R - soft * 0.4, y, 0.74], [R + soft * 0.2, y, 0.3], [R + soft * 0.6, y, 0.08], [R + soft, y, 0]];
  }, false);
  for (let i = 0; i < mesh.length; i += 7) { mesh[i] += x; mesh[i + 2] += z; }
  return mesh;
}
