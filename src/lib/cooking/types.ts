export type DishId = 'lasagna' | 'shakshuka';

export interface LayerInfo {
  id: string;
  name: string;
  tradition: string;
  baseY: number;
  explodeY: number;
  /** Optional subtle tilt/drift when exploded for organic editorial composition */
  explodeTiltX?: number;
  explodeTiltZ?: number;
  /** Only inspectable/visible when present (e.g. eggs once cracked) */
  isActive?: () => boolean;
}

export interface DishController {
  readonly id: DishId;
  readonly root: import('three').Group;
  readonly layers: readonly LayerInfo[];
  readonly pickMeshes: import('three').Object3D[];
  /** Update per frame; dt is clamped seconds, elapsed is total seconds */
  update(
    dt: number,
    elapsed: number,
    explode: number,
    hoveredLayerId: string | null,
    reducedMotion: boolean,
  ): void;
  /** Trigger the dish's signature moment */
  triggerAction(reducedMotion: boolean): void;
  /** Whether the signature moment has already completed at least once */
  isActionComplete(): boolean;
  /** Whether the signature moment is currently animating */
  isActionActive(): boolean;
  /** Reset signature moment to initial state if needed */
  resetAction(): void;
  /** Cleanly dispose all geometries, materials, and local resources */
  dispose(): void;
}
