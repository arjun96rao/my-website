import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { COURT_HALF_W, COURT_LEN, HOOP_Z } from './constants';

function canvas(size: number, height = size): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas');
  el.width = size;
  el.height = height;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return [el, ctx];
}

function toTexture(el: HTMLCanvasElement, anisotropy: number, repeat = false): Texture {
  const tex = new CanvasTexture(el);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function makeFloorTexture(anisotropy: number): Texture {
  const size = 1024;
  const [el, ctx] = canvas(size);

  ctx.fillStyle = 'rgb(224, 187, 138)';
  ctx.fillRect(0, 0, size, size);

  const plankW = 8;
  for (let x = 0; x < size; x += plankW) {
    const tone = 0.94 + ((x * 13) % 11) / 90;
    ctx.fillStyle = `rgb(${Math.round(224 * tone)}, ${Math.round(187 * tone)}, ${Math.round(138 * tone)})`;
    ctx.fillRect(x, 0, plankW - 1, size);
    ctx.fillStyle = 'rgba(150, 108, 62, 0.16)';
    ctx.fillRect(x + plankW - 1, 0, 1, size);

    const jointShift = ((x / plankW) % 3) * 86;
    for (let y = jointShift; y < size; y += 258) {
      ctx.fillStyle = 'rgba(132, 92, 48, 0.22)';
      ctx.fillRect(x, y, plankW - 1, 1.5);
    }

    for (let i = 0; i < 10; i += 1) {
      const y = (i * 97 + x * 5) % size;
      ctx.strokeStyle = `rgba(168, 122, 70, ${0.05 + (i % 4) * 0.012})`;
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y);
      ctx.bezierCurveTo(x + 3, y + 40, x + 5, y + 90, x + 2.5, y + 150);
      ctx.stroke();
    }
  }

  const pad = 36;
  const innerW = size - pad * 2;
  const innerH = size - pad * 2;
  const toX = (x: number) => pad + ((x + COURT_HALF_W) / (COURT_HALF_W * 2)) * innerW;
  const toY = (z: number) => pad + ((COURT_LEN - z) / COURT_LEN) * innerH;
  const xScale = innerW / (COURT_HALF_W * 2);
  const zScale = innerH / COURT_LEN;

  ctx.strokeStyle = 'rgba(255, 252, 246, 0.96)';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeRect(toX(-COURT_HALF_W), toY(0), toX(COURT_HALF_W) - toX(-COURT_HALF_W), toY(COURT_LEN) - toY(0));

  const keyW = 4.88;
  const keyL = 5.8;
  ctx.strokeRect(toX(-keyW / 2), toY(0), toX(keyW / 2) - toX(-keyW / 2), toY(keyL) - toY(0));

  ctx.beginPath();
  ctx.ellipse(toX(0), toY(keyL), (keyW / 2) * xScale, (keyW / 2) * zScale, 0, Math.PI, 0, true);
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
  ctx.ellipse(toX(0), toY(HOOP_Z), threeR * xScale, threeR * zScale, 0, Math.PI + 0.08, Math.PI * 2 - 0.08);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(toX(0), toY(COURT_LEN), 1.8 * xScale, 1.8 * zScale, 0, 0, Math.PI);
  ctx.stroke();

  return toTexture(el, anisotropy);
}

export function makeBallTexture(anisotropy: number): Texture {
  const w = 512;
  const h = 256;
  const [el, ctx] = canvas(w, h);
  ctx.fillStyle = '#d2652a';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#2a1a12';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.25, 0);
  ctx.lineTo(w * 0.25, h);
  ctx.moveTo(w * 0.75, 0);
  ctx.lineTo(w * 0.75, h);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, 18);
  ctx.bezierCurveTo(w * 0.18, h * 0.42, w * 0.18, h * 0.58, 0, h - 18);
  ctx.moveTo(w * 0.5, 18);
  ctx.bezierCurveTo(w * 0.32, h * 0.42, w * 0.32, h * 0.58, w * 0.5, h - 18);
  ctx.moveTo(w * 0.5, 18);
  ctx.bezierCurveTo(w * 0.68, h * 0.42, w * 0.68, h * 0.58, w * 0.5, h - 18);
  ctx.moveTo(w, 18);
  ctx.bezierCurveTo(w * 0.82, h * 0.42, w * 0.82, h * 0.58, w, h - 18);
  ctx.stroke();

  return toTexture(el, anisotropy);
}

export function makeBackboardTexture(anisotropy: number): Texture {
  const [el, ctx] = canvas(512);
  ctx.clearRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(214, 229, 236, 0.3)';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.strokeStyle = '#e24b2a';
  ctx.lineWidth = 8;
  ctx.strokeRect(172, 220, 168, 219);
  return toTexture(el, anisotropy);
}

export function makeBallShadowTexture(): Texture {
  const [el, ctx] = canvas(128);
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(42, 28, 16, 0.38)');
  gradient.addColorStop(0.45, 'rgba(42, 28, 16, 0.16)');
  gradient.addColorStop(1, 'rgba(42, 28, 16, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(el);
  tex.needsUpdate = true;
  return tex;
}
