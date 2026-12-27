export type DishId = 'lasagna' | 'shakshuka';

export interface LayerInfo {
  id: string;
  name: string;
  tradition: string;
  baseY: number;
  explodeY: number;
  explodeTiltX?: number;
  explodeTiltZ?: number;
}

export interface DishController {
  readonly id: DishId;
  readonly root: import('three').Group;
  readonly layers: readonly LayerInfo[];
  readonly pickMeshes: import('three').Object3D[];
  /** Update per frame; returns true if the dish needs continuous animation next frame */
  update(
    dt: number,
    elapsed: number,
    explode: number,
    hoveredLayerId: string | null,
    reducedMotion: boolean,
  ): boolean;
  /** Trigger the dish's signature moment (returns false if ignored because active) */
  triggerAction(reducedMotion: boolean): boolean;
  isActionComplete(): boolean;
  isActionActive(): boolean;
  /** Temporarily reveal hidden dynamic meshes for WebGL precompilation; returns restore fn */
  prepareForCompile(): () => void;
  dispose(): void;
}
