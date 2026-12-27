import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { COURT_HALF_W, COURT_LEN, HOOP_Z } from './constants';

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas');
  el.width = size;
  el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return [el, ctx];
}

function toTexture(el: HTMLCanvasElement, repeat = false): Texture {
  const tex = new CanvasTexture(el);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function makeWoodTexture(): Texture {
  const [el, ctx] = canvas(1024);
  ctx.fillStyle = '#d7b07a';
  ctx.fillRect(0, 0, 1024, 1024);

  const plankH = 28;
  for (let y = 0; y < 1024; y += plankH) {
    const tone = 0.9 + ((y * 17) % 13) / 80;
    ctx.fillStyle = `rgb(${Math.round(214 * tone)}, ${Math.round(168 * tone)}, ${Math.round(108 * tone)})`;
    ctx.fillRect(0, y, 1024, plankH - 1);
    ctx.fillStyle = 'rgba(120, 78, 36, 0.12)';
    ctx.fillRect(0, y + plankH - 1, 1024, 1);
    for (let i = 0; i < 18; i += 1) {
      const x = (i * 97 + y * 3) % 1024;
      ctx.strokeStyle = `rgba(150, 96, 48, ${0.05 + (i % 4) * 0.015})`;
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.bezierCurveTo(x + 40, y + 8, x + 80, y + 16, x + 140, y + plankH - 4);
      ctx.stroke();
    }
  }
  return toTexture(el);
}

export function makeCourtLinesTexture(): Texture {
  const size = 2048;
  const [el, ctx] = canvas(size);
  ctx.clearRect(0, 0, size, size);

  const pad = 48;
  const inner = size - pad * 2;
  const toX = (x: number) => pad + ((x + COURT_HALF_W) / (COURT_HALF_W * 2)) * inner;
  const toY = (z: number) => pad + (z / COURT_LEN) * inner;

  ctx.strokeStyle = 'rgba(255, 252, 246, 0.96)';
  ctx.lineWidth = 11;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const xScale = inner / (COURT_HALF_W * 2);
  const zScale = inner / COURT_LEN;
  const toR = (meters: number) => meters * ((xScale + zScale) / 2);

  ctx.strokeRect(toX(-COURT_HALF_W), toY(0), toX(COURT_HALF_W) - toX(-COURT_HALF_W), toY(COURT_LEN) - toY(0));

  const keyW = 4.88;
  const keyL = 5.8;
  ctx.strokeRect(toX(-keyW / 2), toY(0), toX(keyW / 2) - toX(-keyW / 2), toY(keyL) - toY(0));

  ctx.beginPath();
  ctx.ellipse(toX(0), toY(keyL), (keyW / 2) * xScale, (keyW / 2) * zScale, 0, 0, Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(toX(0), toY(HOOP_Z), 1.25 * xScale, 1.25 * zScale, 0, 0, Math.PI);
  ctx.stroke();

  const threeR = 6.75;
  const cornerX = COURT_HALF_W - 0.9;
  const cornerZ = HOOP_Z + Math.sqrt(Math.max(0.01, threeR * threeR - cornerX * cornerX));
  ctx.beginPath();
  ctx.moveTo(toX(-cornerX), toY(0));
  ctx.lineTo(toX(-cornerX), toY(cornerZ));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toX(cornerX), toY(0));
  ctx.lineTo(toX(cornerX), toY(cornerZ));
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(toX(0), toY(HOOP_Z), threeR * xScale, threeR * zScale, 0, 0.08, Math.PI - 0.08);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(toX(0), toY(COURT_LEN), 1.8 * xScale, 1.8 * zScale, 0, Math.PI, 0, true);
  ctx.stroke();

  return toTexture(el);
}

export function makeBallTexture(): Texture {
  const [el, ctx] = canvas(512);
  ctx.fillStyle = '#d2652a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(256, 256, 248, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(256, 8);
  ctx.bezierCurveTo(300, 160, 300, 352, 256, 504);
  ctx.moveTo(256, 8);
  ctx.bezierCurveTo(212, 160, 212, 352, 256, 504);
  ctx.moveTo(8, 256);
  ctx.bezierCurveTo(160, 210, 352, 210, 504, 256);
  ctx.moveTo(40, 140);
  ctx.bezierCurveTo(180, 200, 332, 200, 472, 140);
  ctx.moveTo(40, 372);
  ctx.bezierCurveTo(180, 312, 332, 312, 472, 372);
  ctx.stroke();
  return toTexture(el);
}

export function makeBackboardTexture(): Texture {
  const [el, ctx] = canvas(512);
  ctx.fillStyle = 'rgba(236, 244, 248, 0.18)';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 492);
  ctx.strokeStyle = '#e24b2a';
  ctx.lineWidth = 10;
  ctx.strokeRect(176, 250, 160, 120);
  return toTexture(el);
}
