export type LabId = 'rom' | 'print' | 'poker' | 'optics';

export interface LabMeta {
  id: LabId;
  index: string;
  label: string;
  question: string;
  accent: string;
  caption: string;
  hint: string;
}

export interface LabContext {
  width: number;
  height: number;
  dpr: number;
  reducedMotion: boolean;
  onStatusChange: (status: string, accent?: string) => void;
}

export interface LabInstance {
  id: LabId;
  init(ctx: LabContext): void;
  resize(width: number, height: number, dpr: number): void;
  update(dt: number, time: number): void;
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
    accent: '#3e8e46',
    caption: 'Built ~6 custom Gen 1 to 3 Pokemon ROMs off YouTube editors. Breaking encounter tables taught systems balance fast.',
    hint: 'Paint tiles on the map or push the wild level slider.',
  },
  {
    id: 'print',
    index: '02',
    label: '3D Print',
    question: 'Why does a 55° overhang sag off the nozzle?',
    accent: '#d46224',
    caption: 'From taking apart toys and Bionicles to a college electronics bench and a home 3D printer. Geometry meets gravity.',
    hint: 'Drag the overhang corner directly or drop the test weight.',
  },
  {
    id: 'poker',
    index: '03',
    label: 'Odds',
    question: 'Why can a losing hand still be the right call?',
    accent: '#b83232',
    caption: 'Years of Texas Hold\'em turned into a habit: update Expected Value as new cards land, and judge the bet rather than the river.',
    hint: 'Adjust the bet size, call or fold, or run 100 simulations.',
  },
  {
    id: 'optics',
    index: '04',
    label: 'Optics',
    question: 'Why does light bend, split, and trap itself inside glass?',
    accent: '#2c6ac9',
    caption: 'One question leads into another: dog training to vet biotech, robotics to optics and astrophysics. YouTube University stays open.',
    hint: 'Drag the light emitter or rotate the prism to find total internal reflection.',
  },
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
