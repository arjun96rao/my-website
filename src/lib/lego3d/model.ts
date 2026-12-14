/**
 * Turns the whiteboard blueprint into placed pieces (world units) and proves the build.
 * DOM-free, so the same proof runs in the browser and under Node.
 */
import { TIMELINE_ERAS } from "../../data/timeline";
import {
  ERA_BLUEPRINTS,
  GRID_X,
  GRID_Z,
  STANDARD_SIZES,
  type BrickSpec,
  type EraBlueprint,
  type FaceKey,
} from "./blueprint";
import { BRICK_HEIGHT, PLATE_HEIGHT, STUD_HEIGHT, STUD_PITCH, TOL } from "./constants";

export const FACE_KEYS: readonly FaceKey[] = ["+z", "+x", "-x", "-z"];
export const FACE_DIRS: Record<FaceKey, { readonly x: number; readonly z: number }> = {
  "+x": { x: 1, z: 0 },
  "-x": { x: -1, z: 0 },
  "+z": { x: 0, z: 1 },
  "-z": { x: 0, z: -1 },
};

export interface Piece {
  readonly index: number;
  /** Stable id, e.g. `cerner/hadoop-mapreduce`, `origins/plate`, `origins/l1-b12`. */
  readonly id: string;
  readonly era: number;
  /** Level in the stack, bottom → top (plates and brick layers each count as one). */
  readonly slab: number;
  /** Order inside its level, for the landing stagger. */
  readonly order: number;
  readonly kind: "plate" | "brick";
  /** Min-corner stud cell on the base grid, and footprint in studs. */
  readonly gx: number;
  readonly gz: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  /** Seated position: centre on the floor plane and base height. */
  readonly cx: number;
  readonly cz: number;
  readonly y0: number;
  /** Half extents after the moulding tolerance. */
  readonly hx: number;
  readonly hz: number;
  readonly title: string | null;
  readonly hook: string | null;
  /** Exposed side faces that carry the label. */
  readonly faces: readonly FaceKey[];
  /** Label faces that the level above overhangs: their type sits lower, clear of it. */
  readonly overhung: readonly FaceKey[];
  /** Outward axis the brick slides along, or null if it never leaves the layer. */
  readonly dir: FaceKey | null;
  readonly slideDist: number;
  /** Per stud (row-major, z then x): 1 when the level above sits on it. */
  readonly covered: Uint8Array;
}

export interface Slab {
  readonly index: number;
  readonly era: number;
  readonly kind: "plate" | "brick";
  readonly y0: number;
  readonly h: number;
  readonly pieces: number[];
}

export interface EraInfo {
  readonly index: number;
  readonly id: string;
  readonly title: string;
  readonly range: string;
  readonly hook: string;
  readonly months: number;
  readonly color: string;
  readonly token: string | null;
}

export interface ModelReport {
  readonly ok: boolean;
  readonly errors: string[];
  readonly pieces: number;
  readonly bricks: number;
  readonly plates: number;
  readonly studs: number;
  readonly labelled: number;
  readonly sliding: number;
}

export interface Model {
  readonly pieces: Piece[];
  readonly slabs: Slab[];
  readonly eras: EraInfo[];
  /** Top of the seated sculpture, studs included. */
  readonly height: number;
  /**
   * Silhouette for camera framing: (height, radius) rings that bound every level,
   * so the fit hugs the stepped shape instead of one loose sphere.
   */
  readonly profile: readonly (readonly [number, number])[];
  readonly report: ModelReport;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const cell = (x: number, z: number) => z * GRID_X + x;
const inGrid = (x: number, z: number) => x >= 0 && x < GRID_X && z >= 0 && z < GRID_Z;

interface Draft {
  id: string;
  era: number;
  slab: number;
  order: number;
  kind: "plate" | "brick";
  gx: number;
  gz: number;
  w: number;
  d: number;
  h: number;
  y0: number;
  spec: BrickSpec | null;
}

export function buildModel(): Model {
  const errors: string[] = [];
  const drafts: Draft[] = [];
  const slabs: Slab[] = [];
  const eras: EraInfo[] = [];
  let y = 0;

  TIMELINE_ERAS.forEach((era, eraIdx) => {
    const bp: EraBlueprint | undefined = ERA_BLUEPRINTS.find((b) => b.id === era.id);
    if (!bp) {
      errors.push(`NO_BLUEPRINT ${era.id}`);
      return;
    }
    const [ox, oz] = bp.origin;
    const [sw, sd] = bp.size;
    if (sw * sd !== bp.months) errors.push(`MONTHS ${bp.id}: ${sw}×${sd} is not ${bp.months} studs`);
    eras.push({
      index: eraIdx,
      id: bp.id,
      title: era.title,
      range: era.range,
      hook: bp.hook,
      months: bp.months,
      color: bp.color,
      token: bp.token ?? null,
    });

    const plateSlab = slabs.length;
    slabs.push({ index: plateSlab, era: eraIdx, kind: "plate", y0: y, h: PLATE_HEIGHT, pieces: [] });
    drafts.push({
      id: `${bp.id}/plate`, era: eraIdx, slab: plateSlab, order: 0, kind: "plate",
      gx: ox, gz: oz, w: sw, d: sd, h: PLATE_HEIGHT, y0: y, spec: null,
    });
    y += PLATE_HEIGHT;

    bp.layers.forEach((layer, li) => {
      const slab = slabs.length;
      slabs.push({ index: slab, era: eraIdx, kind: "brick", y0: y, h: BRICK_HEIGHT, pieces: [] });
      layer.forEach((spec, bi) => {
        if (spec.x < 0 || spec.z < 0 || spec.x + spec.w > sw || spec.z + spec.d > sd) {
          errors.push(`OUT_OF_PLATE ${bp.id} layer ${li + 1} brick ${bi}`);
        }
        const lo = Math.min(spec.w, spec.d);
        const hi = Math.max(spec.w, spec.d);
        if (!STANDARD_SIZES.some(([a, b]) => a === lo && b === hi)) {
          errors.push(`NON_STANDARD ${bp.id} layer ${li + 1} brick ${bi}: ${spec.w}×${spec.d}`);
        }
        drafts.push({
          id: `${bp.id}/${spec.title ? slug(spec.title) : `l${li + 1}-b${bi + 1}`}`,
          era: eraIdx, slab, order: bi, kind: "brick",
          gx: ox + spec.x, gz: oz + spec.z, w: spec.w, d: spec.d, h: BRICK_HEIGHT, y0: y, spec,
        });
      });
      y += BRICK_HEIGHT;
    });
  });

  // Occupancy per level: which piece owns each stud cell.
  const grids = slabs.map(() => new Int16Array(GRID_X * GRID_Z).fill(-1));
  drafts.forEach((p, index) => {
    slabs[p.slab].pieces.push(index);
    for (let j = 0; j < p.d; j++) {
      for (let i = 0; i < p.w; i++) {
        const x = p.gx + i;
        const z = p.gz + j;
        if (!inGrid(x, z)) {
          errors.push(`OUT_OF_GRID ${p.id} @${x},${z}`);
          continue;
        }
        if (grids[p.slab][cell(x, z)] >= 0) errors.push(`OVERLAP ${p.id} @${x},${z}`);
        grids[p.slab][cell(x, z)] = index;
      }
    }
  });

  // Every brick layer fills its plate exactly; every piece stands on studs below it.
  let studs = 0;
  slabs.forEach((slab, s) => {
    const cells = grids[s].reduce((n, v) => n + (v >= 0 ? 1 : 0), 0);
    studs += cells;
    if (cells !== eras[slab.era].months) {
      errors.push(`LAYER_NOT_FULL ${eras[slab.era].id} level ${s}: ${cells}/${eras[slab.era].months}`);
    }
  });
  drafts.forEach((p) => {
    if (p.slab === 0) return;
    const below = grids[p.slab - 1];
    let supported = 0;
    for (let j = 0; j < p.d; j++) {
      for (let i = 0; i < p.w; i++) if (below[cell(p.gx + i, p.gz + j)] >= 0) supported++;
    }
    // A brick rests on studs under its whole footprint; a plate may bridge an overhang.
    if (p.kind === "brick" && supported !== p.w * p.d) errors.push(`FLOATING ${p.id}`);
    if (p.kind === "plate" && supported < 2) errors.push(`UNSUPPORTED ${p.id}`);
  });

  /** True when nothing in the same level stands between the piece and the grid edge. */
  const sweepFree = (p: Draft, key: FaceKey): boolean => {
    const dir = FACE_DIRS[key];
    const grid = grids[p.slab];
    if (dir.x !== 0) {
      for (let x = dir.x > 0 ? p.gx + p.w : p.gx - 1; x >= 0 && x < GRID_X; x += dir.x) {
        for (let j = 0; j < p.d; j++) if (grid[cell(x, p.gz + j)] >= 0) return false;
      }
    } else {
      for (let z = dir.z > 0 ? p.gz + p.d : p.gz - 1; z >= 0 && z < GRID_Z; z += dir.z) {
        for (let i = 0; i < p.w; i++) if (grid[cell(p.gx + i, z)] >= 0) return false;
      }
    }
    return true;
  };

  const pieces: Piece[] = drafts.map((p, index) => {
    const spec = p.spec;
    const faces: FaceKey[] = [];
    let dir: FaceKey | null = null;
    if (p.kind === "brick") {
      for (const key of spec?.faces ?? []) {
        if (sweepFree(p, key)) faces.push(key);
        else errors.push(`LABEL_FACE_BLOCKED ${p.id} ${key}`);
      }
      dir = faces[0] ?? FACE_KEYS.find((key) => sweepFree(p, key)) ?? null;
    }
    const extent = dir ? (FACE_DIRS[dir].x !== 0 ? p.w : p.d) * STUD_PITCH : 0;
    const above = grids[p.slab + 1];
    // A label face is overhung when the level above reaches out past it.
    const overhung = faces.filter((key) => {
      if (!above) return false;
      const d = FACE_DIRS[key];
      const along = d.x !== 0 ? p.d : p.w;
      for (let i = 0; i < along; i++) {
        const x = d.x !== 0 ? (d.x > 0 ? p.gx + p.w : p.gx - 1) : p.gx + i;
        const z = d.z !== 0 ? (d.z > 0 ? p.gz + p.d : p.gz - 1) : p.gz + i;
        if (inGrid(x, z) && above[cell(x, z)] >= 0) return true;
      }
      return false;
    });
    const covered = new Uint8Array(p.w * p.d);
    if (above) {
      for (let j = 0; j < p.d; j++) {
        for (let i = 0; i < p.w; i++) covered[j * p.w + i] = above[cell(p.gx + i, p.gz + j)] >= 0 ? 1 : 0;
      }
    }
    return {
      index,
      id: p.id,
      era: p.era,
      slab: p.slab,
      order: p.order,
      kind: p.kind,
      gx: p.gx,
      gz: p.gz,
      w: p.w,
      d: p.d,
      h: p.h,
      cx: (p.gx + p.w / 2 - GRID_X / 2) * STUD_PITCH,
      cz: (p.gz + p.d / 2 - GRID_Z / 2) * STUD_PITCH,
      y0: p.y0,
      hx: (p.w * STUD_PITCH) / 2 - TOL,
      hz: (p.d * STUD_PITCH) / 2 - TOL,
      title: spec?.title ?? null,
      hook: spec?.hook ?? null,
      faces,
      overhung,
      dir,
      slideDist: dir ? Math.min(1.75, Math.max(1.0, extent * 0.62)) : 0,
      covered,
    };
  });

  const ids = new Set<string>();
  for (const p of pieces) {
    if (ids.has(p.id)) errors.push(`DUPLICATE_ID ${p.id}`);
    ids.add(p.id);
  }

  const bricks = pieces.filter((p) => p.kind === "brick");
  return {
    pieces,
    slabs,
    eras,
    height: y + STUD_HEIGHT,
    profile: slabs.flatMap((slab) => {
      // Farthest footprint corner of the level from the sculpture's axis.
      const r = Math.max(
        ...slab.pieces.map((i) => Math.hypot(Math.abs(pieces[i].cx) + pieces[i].hx, Math.abs(pieces[i].cz) + pieces[i].hz)),
      );
      const y0 = pieces[slab.pieces[0]].y0;
      return [[y0, r], [y0 + slab.h + STUD_HEIGHT, r]] as const;
    }),
    report: {
      ok: errors.length === 0,
      errors,
      pieces: pieces.length,
      bricks: bricks.length,
      plates: pieces.length - bricks.length,
      studs,
      labelled: bricks.filter((p) => p.title).length,
      sliding: bricks.filter((p) => p.dir).length,
    },
  };
}
