/**
 * Exact back-to-front order of the pieces, for drawing glass without a depth buffer.
 *
 * Pieces only ever translate, and the physics core never lets two of them overlap, so
 * every pair of piece bodies is a pair of disjoint axis-aligned boxes with at least
 * one separating axis. On such an axis the box on the camera's side of the gap can
 * hide the other one, never the reverse. A piece may hide another only if every
 * separating axis of the pair agrees; that relation is what gets sorted (a
 * topological order, farthest first among the pieces free to go).
 *
 * The answer only depends on which side of each box face the camera is, so it is
 * cached: it is recomputed when a piece moves or appears, or when the camera crosses
 * the plane of a box face, and reused for every other frame.
 */
import type { Model } from "./model";

/** Faces closer than this still count as separated (stacked slabs touch exactly). */
const EPS = 1e-4;

export interface PieceSorter {
  /** Draw order, far → near: the first `count` entries are piece indices. */
  readonly order: Int16Array;
  count: number;
  /** How many times the order was actually recomputed. */
  sorts: number;
  /** Brings the order up to date; returns true when it changed. */
  update(camX: number, camY: number, camZ: number, off: Float32Array, visible: Uint8Array): boolean;
}

export function createSorter(model: Model): PieceSorter {
  const n = model.pieces.length;
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  const lastOff = new Float32Array(n * 3).fill(Number.NaN);
  const lastVisible = new Uint8Array(n).fill(2);
  /** Per axis: every box face coordinate, sorted. */
  const planes = [new Float32Array(n * 2), new Float32Array(n * 2), new Float32Array(n * 2)];
  /** Per axis: how many planes lie below the camera, and how many at or below it. */
  const cellKey = new Int32Array(6).fill(-1);
  const cam = new Float32Array(3);

  const before = new Uint8Array(n * n);
  const waiting = new Int16Array(n);
  const done = new Uint8Array(n);
  const dist = new Float32Array(n);

  const sorter: PieceSorter = {
    order: new Int16Array(n),
    count: 0,
    sorts: 0,
    update,
  };

  /** Number of planes below `v` (strict), or at or below it. */
  function rank(list: Float32Array, v: number, inclusive: boolean): number {
    let a = 0;
    let b = list.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (inclusive ? list[m] <= v : list[m] < v) a = m + 1;
      else b = m;
    }
    return a;
  }

  function update(camX: number, camY: number, camZ: number, off: Float32Array, visible: Uint8Array): boolean {
    let moved = false;
    for (let i = 0; i < n * 3; i++) {
      if (off[i] !== lastOff[i]) {
        moved = true;
        break;
      }
    }
    for (let k = 0; k < n && !moved; k++) if (visible[k] !== lastVisible[k]) moved = true;

    if (moved) {
      lastOff.set(off);
      lastVisible.set(visible);
      for (let k = 0; k < n; k++) {
        const p = model.pieces[k];
        const x = p.cx + off[k * 3];
        const y = p.y0 + off[k * 3 + 1];
        const z = p.cz + off[k * 3 + 2];
        lo[k * 3] = x - p.hx;
        hi[k * 3] = x + p.hx;
        lo[k * 3 + 1] = y;
        hi[k * 3 + 1] = y + p.h;
        lo[k * 3 + 2] = z - p.hz;
        hi[k * 3 + 2] = z + p.hz;
        for (let a = 0; a < 3; a++) {
          planes[a][k * 2] = lo[k * 3 + a];
          planes[a][k * 2 + 1] = hi[k * 3 + a];
        }
      }
      for (const list of planes) list.sort();
    }

    cam[0] = camX;
    cam[1] = camY;
    cam[2] = camZ;
    let crossed = false;
    for (let a = 0; a < 3; a++) {
      const below = rank(planes[a], cam[a], false);
      const upTo = rank(planes[a], cam[a], true);
      if (below !== cellKey[a * 2] || upTo !== cellKey[a * 2 + 1]) crossed = true;
      cellKey[a * 2] = below;
      cellKey[a * 2 + 1] = upTo;
    }
    if (!moved && !crossed) return false;

    // Who must be drawn before whom.
    before.fill(0);
    waiting.fill(0);
    let count = 0;
    for (let i = 0; i < n; i++) {
      done[i] = visible[i] ? 0 : 1;
      if (!visible[i]) continue;
      count++;
      const dx = (lo[i * 3] + hi[i * 3]) / 2 - camX;
      const dy = (lo[i * 3 + 1] + hi[i * 3 + 1]) / 2 - camY;
      const dz = (lo[i * 3 + 2] + hi[i * 3 + 2]) / 2 - camZ;
      dist[i] = dx * dx + dy * dy + dz * dz;
    }
    for (let i = 0; i < n; i++) {
      if (!visible[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!visible[j]) continue;
        let separated = false;
        let iHides = true;
        let jHides = true;
        for (let a = 0; a < 3; a++) {
          const c = cam[a];
          if (hi[i * 3 + a] <= lo[j * 3 + a] + EPS) {
            // i on the low side: it can only hide j from below its own face.
            separated = true;
            if (!(c < hi[i * 3 + a])) iHides = false;
            if (!(c > lo[j * 3 + a])) jHides = false;
          } else if (hi[j * 3 + a] <= lo[i * 3 + a] + EPS) {
            separated = true;
            if (!(c < hi[j * 3 + a])) jHides = false;
            if (!(c > lo[i * 3 + a])) iHides = false;
          }
        }
        if (!separated || iHides === jHides) continue;
        if (iHides) {
          before[j * n + i] = 1;
          waiting[i]++;
        } else {
          before[i * n + j] = 1;
          waiting[j]++;
        }
      }
    }

    // Topological order, farthest first. Three long boxes can hide each other in a
    // ring; if that ever happens the farthest of them simply goes first.
    const order = sorter.order;
    for (let slot = 0; slot < count; slot++) {
      let pick = -1;
      let free = false;
      for (let k = 0; k < n; k++) {
        if (done[k]) continue;
        const ready = waiting[k] === 0;
        if (pick < 0 || (ready && !free) || (ready === free && dist[k] > dist[pick])) {
          pick = k;
          free = ready;
        }
      }
      done[pick] = 1;
      order[slot] = pick;
      for (let k = 0; k < n; k++) if (before[pick * n + k]) waiting[k]--;
    }
    sorter.count = count;
    sorter.sorts++;
    return true;
  }

  return sorter;
}
