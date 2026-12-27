/** Mesh builders. Every mesh is a bent grid, so one function makes all of them. */
import { arenas, height, type Arena } from './physics.ts';
import type { Disk, Outline, Ring, Tip } from './parts.ts';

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

/** Spin a [radius, height] profile around the axis. */
export const lathe = (profile: [number, number][], cols = 72, closed = false) => {
  const rows = closed ? profile.length : profile.length - 1;
  return grid(rows, cols, (i, j) => {
    const [r, y] = profile[i % profile.length];
    const a = (j / cols) * TAU;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }, undefined, closed);
};

/** Extrude an outline into a bevelled ring with a round hole. */
function band(outline: Outline, hole: number, low: number, top: (a: number) => number, cols: number, bevel = 0.07) {
  return grid(6, cols, (i, j) => {
    const a = (j / cols) * TAU;
    const R = outline(a);
    const t = top(a);
    const section: [number, number][] = [
      [hole, low], [hole, t - 0.1], [R - bevel * 1.6, t], [R, t - bevel], [R, low + bevel], [R - bevel, low],
    ];
    const [r, y] = section[i % 6];
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }, undefined, true);
}

function sweep(outline: Outline, hole: number, low: number, high: number): MeshData {
  const samples = Array.from({ length: 360 }, (_, i) => outline((i / 360) * TAU));
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  const solid = lathe([[hole, low], [hole, high - 0.1], [min - 0.06, high], [min, high - 0.06], [min, low]], 72, true);
  // Outside the solid core you see each radius for as long as a blade covers it.
  const fins = [low + 0.05, (low + high) / 2, high - 0.07].map((y) =>
    grid(8, 72, (i, j) => {
      const r = min + ((max - min) * i) / 8;
      const a = -(j / 72) * TAU;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, (i) => {
      const r = min + ((max - min) * i) / 8;
      return (samples.filter((s) => s >= r - 1e-6).length / samples.length) * 0.62;
    }),
  );
  return join(solid, ...fins);
}

const box = (cx: number, half: number, low: number, high: number, wide: number, turn: number): MeshData => {
  const c = Math.cos(turn), s = Math.sin(turn);
  const loop: [number, number][] = [[-wide, low], [-wide, high], [wide, high], [wide, low]];
  return grid(4, 1, (i, j) => {
    const [z, y] = loop[i % 4];
    const x = cx + (j ? half : -half);
    return [x * c - z * s, y, x * s + z * c];
  }, undefined, true);
};

export function ringMesh(ring: Ring): SpunMesh {
  const top =
    ring.id === 'round'
      ? () => 2.4
      : (a: number) => 2.26 + 0.38 * clamp((ring.outline(a) - 2.1) / 0.6);
  const low = 1.86;
  // A flat collar around the axle, then blades that climb toward the edge.
  const solid = grid(8, 360, (i, j) => {
    const a = (j / 360) * TAU;
    const R = ring.outline(a);
    const t = top(a);
    const section: [number, number][] = [
      [1, low], [1, 2.2], [1.05, 2.24], [1.4, 2.24], [1.56, t], [R - 0.1, t], [R, t - 0.08], [R - 0.02, low],
    ];
    const [r, y] = section[i % 8];
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }, undefined, true);
  return {
    solid,
    swept: sweep(ring.outline, 1, low, ring.id === 'round' ? 2.4 : 2.5),
  };
}

export function diskMesh(disk: Disk): SpunMesh {
  const { outline } = disk;
  if (disk.id === 'rim') {
    // A heavy hoop on thin spokes: the mass is where it counts.
    const hoop = grid(4, 240, (i, j) => {
      const a = (j / 240) * TAU;
      const section: [number, number][] = [[1.86, 1.28], [1.86, 1.8], [outline(a), 1.8], [outline(a), 1.28]];
      const [r, y] = section[i % 4];
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, undefined, true);
    const spokes = Array.from({ length: 4 }, (_, i) => box(1.4, 0.52, 1.46, 1.62, 0.17, (i / 4) * TAU + TAU / 16));
    return {
      solid: join(hoop, lathe([[0.86, 1.42], [0.86, 1.66], [1.08, 1.66], [1.08, 1.42]], 48, true), ...spokes),
      swept: sweep(outline, 0.86, 1.28, 1.8),
    };
  }
  const thick = disk.id === 'core' ? 0.42 : 0.5;
  return {
    solid: band(outline, 0.86, 1.3, () => 1.3 + thick, 240, 0.05),
    swept: sweep(outline, 0.86, 1.3, 1.3 + thick),
  };
}

export function chipMesh(): SpunMesh {
  const outline: Outline = (a) => {
    const step = TAU / 6;
    return (0.92 * Math.cos(step / 2)) / Math.cos((((a % step) + step) % step) - step / 2);
  };
  const low = 2.34, high = 2.54;
  const flat = (o: Outline) =>
    grid(3, 144, (i, j) => {
      const a = (j / 144) * TAU;
      const R = o(a);
      const [r, y] = ([[R, low], [R, high - 0.04], [R - 0.05, high], [0, high]] as [number, number][])[i];
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
  return { solid: flat(outline), swept: flat(() => 0.88) };
}

/** The spin gear the ripcord bites into. It is also the axle the layers clip to. */
export const gearMesh = () =>
  band((a) => 0.7 + 0.13 * ease(0.3, 0.7, 0.5 + 0.5 * Math.cos(a * 12)), 0.3, 1.15, () => 2.36, 288, 0.04);

export function baseMesh(tip: Tip): { body: MeshData; foot: MeshData } {
  const bodies: Record<string, [number, number][]> = {
    flat: [[0, 0.42], [0.74, 0.42], [0.86, 0.52], [1.02, 0.74], [1.72, 0.92], [1.84, 1.0], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
    ball: [[0, 0.4], [0.44, 0.4], [0.62, 0.62], [0.9, 0.8], [1.72, 0.96], [1.84, 1.02], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
    sharp: [[0, 0.5], [0.34, 0.5], [0.42, 0.74], [0.66, 0.9], [1.72, 1.0], [1.84, 1.05], [1.84, 1.16], [1.76, 1.22], [0, 1.22]],
  };
  const feet: Record<string, [number, number][]> = {
    flat: [[0, 0], [0.5, 0], [0.56, 0.06], [0.56, 0.44]],
    ball: Array.from({ length: 9 }, (_, i): [number, number] => {
      const a = (i / 8) * (TAU / 3.4);
      return [Math.sin(a) * 0.27, 0.27 - Math.cos(a) * 0.27];
    }),
    sharp: [[0, 0], [0.05, 0.015], [0.26, 0.52]],
  };
  return { body: lathe(bodies[tip.id] ?? bodies.ball), foot: lathe(feet[tip.id] ?? feet.ball, 40) };
}

/* Arenas */

/** Dishes are drawn deeper than they are simulated, so slopes read at a glance. */
const DEPTH = { stadium: 3.2, kadai: 8.5 };
export const drawnHeight = (arena: Arena, r: number) =>
  (DEPTH[arena.id] * height(arena, Math.min(r, arena.radius))) / height(arena, arena.radius);

/** How open the rim is at this angle: 1 in the middle of a pocket. */
const opening = (arena: Arena, a: number, soft: number) =>
  Math.max(
    0,
    ...arena.pockets.map((center) => {
      const d = Math.abs(((((a - center) % TAU) + TAU * 1.5) % TAU) - Math.PI);
      return 1 - ease(arena.pocketHalf - soft, arena.pocketHalf + soft, d);
    }),
  );

export function stadiumMesh(): MeshData {
  const arena = arenas.stadium;
  const R = arena.radius;
  const edge = drawnHeight(arena, R);
  const rim = edge + 1.7;
  const well = edge - 2.4;
  const cols = 360;
  const outer = (a: number) => {
    const swell = Math.max(...arena.pockets.map((c) => 0.5 + 0.5 * Math.cos(a - c)));
    return R + 1.5 + 4.6 * ease(0.62, 1, swell);
  };
  // Radius as a parameter: dish, wall, pocket floor, rim, then the outer skirt.
  const dish = Array.from({ length: 25 }, (_, i) => (i / 24) * R);
  const beyond = [0.08, 0.16, 0.3, 0.8, 0.84, 0.94, 1];
  const rows = dish.length + beyond.length + 2;
  const point = (i: number, a: number): [number, number, number] => {
    if (i < dish.length) return [dish[i], drawnHeight(arena, dish[i]), 1];
    const out = outer(a);
    const open = opening(arena, a, 0.012);
    const k = i - dish.length;
    if (k < beyond.length) {
      const t = beyond[k];
      const r = R + (out - R) * t;
      const inWell = t > 0.1 && t < 0.82;
      const y = open > 0.5 && inWell ? well : open > 0.5 && t < 0.1 ? edge : rim;
      return [k === 0 ? R + 0.12 : r, y, open > 0.5 && inWell ? 0.5 : 1];
    }
    return k === beyond.length ? [out + 0.25, rim - 0.3, 1] : [out + 0.6, -0.6, 0.92];
  };
  return grid(rows - 1, cols, (i, j) => {
    const a = (j / cols) * TAU;
    const [r, y] = point(i, a);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }, (i, j) => point(i, (j / cols) * TAU)[2]);
}

export function kadaiMesh(): MeshData {
  const arena = arenas.kadai;
  const R = arena.radius;
  const inside = Array.from({ length: 33 }, (_, i): [number, number] => {
    const r = (i / 32) * R;
    return [r, drawnHeight(arena, r)];
  });
  const lip = drawnHeight(arena, R);
  const outside = inside
    .filter((_, i) => i % 2 === 0)
    .reverse()
    .map(([r, y]): [number, number] => [r + 0.25, y - 0.45]);
  return lathe([...inside, [R + 0.55, lip + 0.12], [R + 0.7, lip - 0.05], [R + 0.5, lip - 0.25], ...outside], 144);
}

/** Two looped handles riveted under the lip. */
export function handlesMesh(): MeshData {
  const lip = drawnHeight(arenas.kadai, arenas.kadai.radius) - 0.35;
  const R = arenas.kadai.radius + 0.1;
  const tube = 0.42;
  return join(
    ...[1, -1].map((side) =>
      grid(36, 12, (i, j) => {
        const t = (i / 36) * Math.PI;
        const b = (j / 12) * TAU;
        // A squared-off loop in plan, lifting slightly away from the bowl.
        const px = 3.3 * Math.pow(Math.sin(t), 0.6);
        const pz = -4 * Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.75);
        const l = Math.hypot(Math.sin(t), Math.cos(t));
        const nx = Math.sin(t) / l, nz = -Math.cos(t) / l;
        return [
          side * (R + px + nx * Math.cos(b) * tube),
          lip + px * 0.22 + Math.sin(b) * tube,
          pz + nz * Math.cos(b) * tube,
        ];
      }),
    ),
  );
}
