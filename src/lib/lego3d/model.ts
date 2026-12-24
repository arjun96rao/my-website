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
import { BRICK_HEIGHT, PLATE_HEIGHT, REVEAL_GAP, STUD_HEIGHT, STUD_PITCH, TOL } from "./constants";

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
  /** Slab in the stack, bottom → top (plates and brick layers each count as one). */
  readonly slab: number;
  /** Landing group (chronological) and the order inside it, for the landing stagger. */
  readonly group: number;
  readonly order: number;
  readonly kind: "plate" | "brick";
  /** Min-corner stud cell on the base grid, and footprint in studs. */
  readonly gx: number;
  readonly gz: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  /** Seated position: centre of the body on the floor plane and base height. */
  readonly cx: number;
  readonly cz: number;
  readonly y0: number;
  /** Half extents of the body after the moulding tolerance (and a reveal, on a seam). */
  readonly hx: number;
  readonly hz: number;
  /** Centre of the stud grid of the piece; the body may sit a hair off it beside a reveal. */
  readonly sx: number;
  readonly sz: number;
  /** Brick title, or null for a structural brick and for a plate. */
  readonly title: string | null;
  /** Text on the label faces: the brick title, or the era name on a plate. */
  readonly label: string | null;
  /** Optional beat anchor on `/timeline/#<beatId>` for brick-level deep linking. */
  readonly beatId: string | null;
  /** Exposed side faces that carry the label. */
  readonly faces: readonly FaceKey[];
  /** Label faces that the level above overhangs: their type sits lower, clear of it. */
  readonly overhung: readonly FaceKey[];
  /** Outward axis the brick slides along, or null if it never leaves the layer. */
  readonly dir: FaceKey | null;
  readonly slideDist: number;
  /** Colour slot inside the era's palette (labelled and structural bricks count apart). */
  readonly tint: number;
  /** Per stud (row-major, z then x): 1 when the level above sits on it. */
  readonly covered: Uint8Array;
}

export interface Slab {
  readonly index: number;
  /** Vertical tier of the blueprint this slab belongs to. */
  readonly level: number;
  /** Eras that stand on this slab: one, or two side by side on a shared level. */
  readonly eras: readonly number[];
  readonly kind: "plate" | "brick";
  readonly y0: number;
  readonly h: number;
  /** Centre of the slab's footprint: an exploded view spreads its pieces away from it. */
  readonly cx: number;
  readonly cz: number;
  readonly pieces: number[];
}

export interface EraInfo {
  readonly index: number;
  readonly id: string;
  readonly title: string;
  readonly range: string;
  readonly months: number;
  readonly level: number;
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
  readonly levels: number;
  /** Per build plate: studs of the level below it stands on, out of its own. */
  readonly plateSupport: Record<string, string>;
}

export interface Model {
  readonly pieces: Piece[];
  readonly slabs: Slab[];
  readonly eras: EraInfo[];
  /** Number of landing groups. */
  readonly groups: number;
  /** Top of the seated sculpture, studs included. */
  readonly height: number;
  /**
   * Silhouette for camera framing: per slab a (height, radius) ring at its base and at
   * its top, so the fit hugs the stepped shape instead of one loose sphere.
   */
  readonly profile: readonly (readonly [number, number])[];
  readonly report: ModelReport;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const cell = (x: number, z: number) => z * GRID_X + x;
const inGrid = (x: number, z: number) => x >= 0 && x < GRID_X && z >= 0 && z < GRID_Z;

interface Draft {
  id: string;
  era: number;
  slab: number;
  group: number;
  order: number;
  kind: "plate" | "brick";
  gx: number;
  gz: number;
  w: number;
  d: number;
  h: number;
  y0: number;
  tint: number;
  spec: BrickSpec | null;
}

interface PlacedEra {
  readonly index: number;
  readonly bp: EraBlueprint;
}

export function buildModel(): Model {
  const errors: string[] = [];
  const drafts: Draft[] = [];
  const slabs: Slab[] = [];
  const eras: EraInfo[] = [];
  const placed: PlacedEra[] = [];

  TIMELINE_ERAS.forEach((era, index) => {
    const bp = ERA_BLUEPRINTS.find((b) => b.id === era.id);
    if (!bp) {
      errors.push(`NO_BLUEPRINT ${era.id}`);
      return;
    }
    const [sw, sd] = bp.size;
    if (sw * sd !== bp.months) errors.push(`MONTHS ${bp.id}: ${sw}×${sd} is not ${bp.months} studs`);
    eras.push({ index, id: bp.id, title: era.title, range: era.range, months: bp.months, level: bp.level });
    placed.push({ index, bp });
  });

  // Eras with the same level stand side by side: they share one plate slab and one
  // slab per brick layer, and land one after the other in chronological order.
  const levelIds = [...new Set(placed.map((e) => e.bp.level))].sort((a, b) => a - b);
  let y = 0;
  let group = 0;
  /** Per landing group: the drafts it holds, to number them inside the group. */
  const slabOf = new Map<string, number>();
  for (const level of levelIds) {
    const here = placed.filter((e) => e.bp.level === level);
    const layers = here[0].bp.layers.length;
    if (here.some((e) => e.bp.layers.length !== layers)) errors.push(`LEVEL_LAYERS level ${level}`);
    const eraList = here.map((e) => e.index);
    const xs = here.flatMap((e) => [e.bp.origin[0], e.bp.origin[0] + e.bp.size[0]]);
    const zs = here.flatMap((e) => [e.bp.origin[1], e.bp.origin[1] + e.bp.size[1]]);
    const cx = ((Math.min(...xs) + Math.max(...xs)) / 2 - GRID_X / 2) * STUD_PITCH;
    const cz = ((Math.min(...zs) + Math.max(...zs)) / 2 - GRID_Z / 2) * STUD_PITCH;

    slabOf.set(`${level}:plate`, slabs.length);
    slabs.push({ index: slabs.length, level, eras: eraList, kind: "plate", y0: y, h: PLATE_HEIGHT, cx, cz, pieces: [] });
    for (let li = 0; li < layers; li++) {
      slabOf.set(`${level}:${li}`, slabs.length);
      slabs.push({
        index: slabs.length, level, eras: eraList, kind: "brick",
        y0: y + PLATE_HEIGHT + li * BRICK_HEIGHT, h: BRICK_HEIGHT, cx, cz, pieces: [],
      });
    }

    for (const { index: eraIdx, bp } of here) {
      const [ox, oz] = bp.origin;
      const [sw, sd] = bp.size;
      drafts.push({
        id: `${bp.id}/plate`, era: eraIdx, slab: slabOf.get(`${level}:plate`)!, group: group++, order: 0,
        kind: "plate", gx: ox, gz: oz, w: sw, d: sd, h: PLATE_HEIGHT, y0: y, tint: 0, spec: null,
      });
      bp.layers.forEach((layer, li) => {
        let labelled = 0;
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
            era: eraIdx, slab: slabOf.get(`${level}:${li}`)!, group, order: bi, kind: "brick",
            gx: ox + spec.x, gz: oz + spec.z, w: spec.w, d: spec.d, h: BRICK_HEIGHT,
            y0: y + PLATE_HEIGHT + li * BRICK_HEIGHT,
            // Labelled bricks step through the era's label colours; structural ones
            // quilt between its filler colours.
            tint: spec.title ? labelled++ + li : (spec.x >> 1) + (spec.z >> 1) + li,
            spec,
          });
        });
        group++;
      });
    }
    y += PLATE_HEIGHT + layers * BRICK_HEIGHT;
  }

  // Occupancy per slab: which piece owns each stud cell.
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

  // Every era fills its plate exactly on each of its slabs.
  let studs = 0;
  slabs.forEach((slab, s) => {
    for (const eraIdx of slab.eras) {
      const cells = grids[s].reduce((n, v) => n + (v >= 0 && drafts[v].era === eraIdx ? 1 : 0), 0);
      studs += cells;
      if (cells !== eras[eraIdx].months) {
        errors.push(`LAYER_NOT_FULL ${eras[eraIdx].id} slab ${s}: ${cells}/${eras[eraIdx].months}`);
      }
    }
  });

  // Every piece stands on studs of the slab below it.
  const plateSupport: Record<string, string> = {};
  drafts.forEach((p) => {
    if (p.slab === 0) return;
    const below = grids[p.slab - 1];
    let supported = 0;
    for (let j = 0; j < p.d; j++) {
      for (let i = 0; i < p.w; i++) if (below[cell(p.gx + i, p.gz + j)] >= 0) supported++;
    }
    // A brick rests on studs under its whole footprint; a plate may bridge an overhang.
    if (p.kind === "brick" && supported !== p.w * p.d) errors.push(`FLOATING ${p.id}`);
    if (p.kind === "plate") {
      plateSupport[p.id] = `${supported}/${p.w * p.d}`;
      if (supported < 2) errors.push(`UNSUPPORTED ${p.id}`);
    }
  });

  /**
   * Sides of an era's footprint that touch another era of the same level. Nothing of
   * the era slides or is labelled across such a seam, and its faces there step back
   * for the reveal.
   */
  const seams = new Map<number, Set<FaceKey>>();
  for (const a of placed) {
    const sides = new Set<FaceKey>();
    const [ax, az] = a.bp.origin;
    const [aw, ad] = a.bp.size;
    for (const b of placed) {
      if (b === a || b.bp.level !== a.bp.level) continue;
      const [bx, bz] = b.bp.origin;
      const [bw, bd] = b.bp.size;
      const overlapX = ax < bx + bw && bx < ax + aw;
      const overlapZ = az < bz + bd && bz < az + ad;
      if (overlapX && overlapZ) errors.push(`ERA_OVERLAP ${a.bp.id} ${b.bp.id}`);
      if (overlapX && bz + bd <= az) sides.add("-z");
      if (overlapX && bz >= az + ad) sides.add("+z");
      if (overlapZ && bx + bw <= ax) sides.add("-x");
      if (overlapZ && bx >= ax + aw) sides.add("+x");
    }
    seams.set(a.index, sides);
  }
  const bpOf = (eraIdx: number) => placed.find((e) => e.index === eraIdx)!.bp;
  /** True when the piece lies on the edge of its era's footprint on that side. */
  const onEraEdge = (p: Draft, key: FaceKey): boolean => {
    const bp = bpOf(p.era);
    if (key === "-z") return p.gz === bp.origin[1];
    if (key === "+z") return p.gz + p.d === bp.origin[1] + bp.size[1];
    if (key === "-x") return p.gx === bp.origin[0];
    return p.gx + p.w === bp.origin[0] + bp.size[0];
  };

  /** True when the piece may leave its slab that way: no seam, and nothing in between. */
  const sweepFree = (p: Draft, key: FaceKey): boolean => {
    if (seams.get(p.era)?.has(key)) return false;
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
    } else {
      // A plate never slides; its name goes on the faces nothing stands against.
      for (const key of bpOf(p.era).plateFaces) {
        if (sweepFree(p, key)) faces.push(key);
        else errors.push(`PLATE_FACE_BLOCKED ${p.id} ${key}`);
      }
    }
    const extent = dir ? (FACE_DIRS[dir].x !== 0 ? p.w : p.d) * STUD_PITCH : 0;
    const above = grids[p.slab + 1];
    // A label face is overhung when the slab above reaches out past it.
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
    // Each side gives up the moulding tolerance, or half the reveal on a seam.
    const inset = (key: FaceKey) => (seams.get(p.era)?.has(key) && onEraEdge(p, key) ? REVEAL_GAP / 2 : TOL);
    const sx = (p.gx + p.w / 2 - GRID_X / 2) * STUD_PITCH;
    const sz = (p.gz + p.d / 2 - GRID_Z / 2) * STUD_PITCH;
    return {
      index,
      id: p.id,
      era: p.era,
      slab: p.slab,
      group: p.group,
      order: p.order,
      kind: p.kind,
      gx: p.gx,
      gz: p.gz,
      w: p.w,
      d: p.d,
      h: p.h,
      cx: sx + (inset("-x") - inset("+x")) / 2,
      cz: sz + (inset("-z") - inset("+z")) / 2,
      y0: p.y0,
      hx: (p.w * STUD_PITCH - inset("-x") - inset("+x")) / 2,
      hz: (p.d * STUD_PITCH - inset("-z") - inset("+z")) / 2,
      sx,
      sz,
      title: spec?.title ?? null,
      label: p.kind === "plate" ? eras[p.era].title : (spec?.title ?? null),
      beatId: spec?.beatId ?? null,
      faces,
      overhung,
      dir,
      slideDist: dir ? Math.min(1.75, Math.max(1.0, extent * 0.62)) : 0,
      tint: p.tint,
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
    groups: group,
    height: y + STUD_HEIGHT,
    profile: slabs.flatMap((slab) => {
      // Farthest footprint corner of the slab from the sculpture's axis.
      const r = Math.max(
        ...slab.pieces.map((i) => Math.hypot(Math.abs(pieces[i].cx) + pieces[i].hx, Math.abs(pieces[i].cz) + pieces[i].hz)),
      );
      return [[slab.y0, r], [slab.y0 + slab.h + STUD_HEIGHT, r]] as const;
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
      levels: levelIds.length,
      plateSupport,
    },
  };
}
