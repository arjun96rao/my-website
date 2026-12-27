export type LabId = 'rom' | 'print' | 'poker' | 'optics';

export interface LabMeta {
  id: LabId;
  index: string;
  label: string;
  question: string;
  ariaLabel: string;
  accent: string;
  caption: string;
}

export interface LabContext {
  width: number;
  height: number;
  dpr: number;
  reducedMotion: boolean;
  onCaptionChange: (text: string) => void;
  requestRender: () => void;
}

export interface LabInstance {
  id: LabId;
  init(ctx: LabContext): void;
  resize(width: number, height: number, dpr: number): void;
  setReducedMotion(reduced: boolean): void;
  /** Advance simulation by dt seconds. Returns true if another frame is needed. */
  update(dt: number, time: number): boolean;
  draw(g: CanvasRenderingContext2D, time: number): void;
  onPointerDown(x: number, y: number, pointerId: number): boolean;
  onPointerMove(x: number, y: number, pointerId: number): void;
  onPointerUp(x: number, y: number, pointerId: number): void;
  onKeyDown?(key: string): boolean;
  setParam(name: string, value: number | string | boolean): void;
  triggerAction(action: string): void;
  getState(): Record<string, number | string | boolean>;
  destroy(): void;
}

export const LABS: LabMeta[] = [
  {
    id: 'rom',
    index: '01',
    label: 'Route 1',
    question: 'Why does a Lv. 100 in Route 1 break the whole game?',
    ariaLabel: 'Route 1 map. Drag to paint tiles, or use arrow keys to move the trainer.',
    accent: '#3d7a47',
    caption:
      'Edited about six Pokémon ROMs to see how encounter tables hold up. One overpowered spawn breaks the whole curve.',
  },
  {
    id: 'print',
    index: '02',
    label: '3D Print',
    question: 'Why does a 55° overhang sag off the nozzle?',
    ariaLabel:
      '3D printer overhang simulation. Drag the corner handle to set overhang angle, or click the part to drop a 500 gram weight.',
    accent: '#c45a28',
    caption:
      'Past 45°, fresh filament prints into thin air and sags under gravity before it cools.',
  },
  {
    id: 'poker',
    index: '03',
    label: 'Odds',
    question: 'Why can a losing hand still be the right call?',
    ariaLabel:
      'Texas Hold’em expected value table. Drag the bet knob to adjust call size, or click the board to reveal streets.',
    accent: '#a83232',
    caption:
      'A losing hand can still be positive expected value. Judge the price you paid, not the river card.',
  },
  {
    id: 'optics',
    index: '04',
    label: 'Optics',
    question: 'Why does light bend, split, and trap itself inside glass?',
    ariaLabel:
      'Optical prism bench. Drag the light emitter or prism, or use arrow keys to adjust beam angle and prism rotation.',
    accent: '#2c5ea8',
    caption:
      'Shorter wavelengths bend harder inside dense glass, until steep angles trap the beam inside.',
  },
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
