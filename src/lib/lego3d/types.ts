export const STUD_PITCH = 0.80;
export const BRICK_HEIGHT = 0.96;
export const PLATE_HEIGHT = 0.32; // Authentic 1/3-height thin LEGO build plate
export const STUD_RADIUS = 0.24;
export const STUD_HEIGHT = 0.17;
export const STUD_CHAMFER = 0.022;
export const BRICK_GAP = 0.018;
export const BEVEL = 0.018;

// Authentic LEGO underside dimensions
export const WALL_THICKNESS = 0.11;
export const BRICK_ROOF = 0.10;
export const PLATE_ROOF = 0.08;
export const TUBE_OUTER_R = 0.325;
export const TUBE_INNER_R = 0.24;
export const PIN_RADIUS = 0.155;

// Two-phase stud-clearance gates (horizontal slide strictly gated on vertical stud clearance)
export const CLEARANCE_GATE = STUD_HEIGHT + 0.09; // 0.26u (> STUD_HEIGHT 0.17u)
export const LIFT_CLEARANCE = 0.48;               // > 2.8x STUD_HEIGHT
export const FOCUS_ERA_GAP = 0.34;                // Subtle separation when scrubbing eras

export type SlideDir = readonly [-1 | 0 | 1, -1 | 0 | 1];
export type FaceKey = "posZ" | "negZ" | "posX" | "negX";
export type LegoPieceKind = "plate" | "brick";
export type LabelMotif = "hex" | "prism" | "circuit" | "pulse" | "orbit" | "crown";

export interface EraBlueprint {
  readonly eraIndex: number;
  readonly eraId: string;
  readonly eraSubtitle: string;
  readonly eraHeadline: string;
  readonly months: number;
  readonly plateX0: number;
  readonly plateZ0: number;
  readonly plateW: number;
  readonly plateD: number;
  readonly brickLayerCount: 1 | 2;
  /** Unified frosted LEGO body/stud/underside color for all bricks in this era. */
  readonly colorHex: string;
  /** Slightly brighter same-hue edge highlight color (unified single-color family). */
  readonly edgeHex: string;
  /** Dark architectural graphite-navy separator build plate fill. */
  readonly plateHex: string;
  /** Era-harmonized hairline highlight on the thin build plate. */
  readonly plateEdgeHex: string;
  readonly motif: LabelMotif;
  readonly eraHook: string;
}

export interface RawBrickDef {
  readonly id: string;
  readonly brickLayer: 0 | 1;
  readonly x0: number;
  readonly z0: number;
  readonly w: number;
  readonly d: number;
  readonly slide: SlideDir;
  /** Short face-attached title (ZERO dates/years!). Omit for unlabeled structural bricks. */
  readonly title?: string;
  /** Concise 1-line story hook for the minimal inspect pill. */
  readonly hook?: string;
}

export interface TubeOrPinSpec {
  readonly cx: number;
  readonly cz: number;
  readonly rOut: number;
  readonly rIn: number; // 0 = solid pin (1xN), > 0 = hollow coupling tube (2xN+)
}

export interface LegoPieceSpec {
  readonly pieceIndex: number;
  readonly eraIndex: number;
  readonly eraLocalIndex: number;
  readonly subLayerIndex: number;
  readonly inLevelIndex: number;
  readonly labelIndex: number; // 0..labeledCount-1, or -1 if unlabeled
  readonly kind: LegoPieceKind;
  readonly id: string;
  readonly eraId: string;
  readonly eraSubtitle: string;
  readonly x0: number;
  readonly z0: number;
  readonly w: number;
  readonly d: number;
  readonly height: number;
  readonly lx: number;
  readonly lz: number;
  readonly restX: number;
  readonly restY: number;
  readonly restZ: number;
  readonly baseSubLayerY: number;
  readonly slide: SlideDir;
  readonly slideDist: number;
  readonly colorHex: string;
  readonly colorRgb: readonly [number, number, number];
  readonly edgeHex: string;
  readonly edgeRgb: readonly [number, number, number];
  readonly motif: LabelMotif;
  readonly labeled: boolean;
  readonly title: string;
  readonly inspectTitle: string;
  readonly hook: string;
  readonly exposed: Readonly<Record<FaceKey, boolean>>;
  readonly labelFaces: readonly FaceKey[];
  readonly undersides: readonly TubeOrPinSpec[];
}

export interface LayoutVerificationReport {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly eraCount: number;
  readonly subLayerCount: number;
  readonly plateCount: number;
  readonly brickCount: number;
  readonly labeledBrickCount: number;
  readonly unlabeledBrickCount: number;
  readonly plateStudCount: number;
  readonly brickStudCount: number;
  readonly totalStudCount: number;
  readonly hollowTubeCount: number;
  readonly solidPinCount: number;
}

export interface BrickInspectPayload {
  readonly pieceIndex: number;
  readonly pieceId: string;
  readonly eraIndex: number;
  readonly eraId: string;
  readonly eraSubtitle: string;
  readonly title: string;
  readonly hook: string;
  readonly accentHex: string;
  readonly footprint: string;
  readonly labeled: boolean;
}

export interface LegoHeroStats {
  readonly mode: "webgl" | "canvas2d";
  readonly sleeping: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly lineSegments: number;
  readonly dpr: number;
  readonly viewport: readonly [number, number];
  readonly pitchDeg: number;
  readonly yawDeg: number;
  readonly zoom: number;
  readonly focusedEraIndex: number;
  readonly selectedPieceIndex: number;
  readonly hoveredPieceIndex: number;
  readonly introActive: boolean;
  readonly physicsViolations: number;
  readonly minClearanceWhileSliding: number | null;
  readonly layout: LayoutVerificationReport;
}

export interface LegoHeroMountOptions {
  readonly force2D?: boolean;
  readonly onInspectChange?: (payload: BrickInspectPayload | null) => void;
  readonly onEraSelect?: (eraIndex: number, eraId: string) => void;
  readonly onEraNavigate?: (eraId: string, payload: BrickInspectPayload) => void;
  readonly onViewDirtyChange?: (isModified: boolean) => void;
}

import type { PhysicsState } from "./physics";

export interface LegoRendererBackend {
  readonly mode: "webgl" | "canvas2d";
  readonly canvas: HTMLCanvasElement;
  readonly resize: (width: number, height: number, dpr: number) => void;
  readonly render: (st: PhysicsState, bottomInsetPx: number) => void;
  readonly pick: (localX: number, localY: number, st: PhysicsState) => number;
  readonly hitsPieceAtOffset: (
    localX: number,
    localY: number,
    st: PhysicsState,
    pieceIndex: number,
    offX: number,
    offY: number,
    offZ: number,
    tapBottomInsetPx: number,
  ) => boolean;
  readonly projectPieceCenter: (pieceIndex: number, st: PhysicsState) => { x: number; y: number } | null;
  readonly repaintLabels: () => void;
  readonly getMetrics: () => { drawCalls: number; triangles: number; lineSegments: number };
  readonly destroy: () => void;
}

export interface LegoHeroController {
  readonly focusEraFromScrubber: (eraIndex: number) => void;
  readonly clearSelection: () => void;
  readonly resetView: () => void;
  readonly replayIntro: () => void;
  readonly getStats: () => LegoHeroStats;
  readonly pickPieceAtClientPoint: (clientX: number, clientY: number) => number;
  readonly getPieceScreenCenter: (pieceIndex: number) => { x: number; y: number } | null;
  readonly destroy: () => void;
}
