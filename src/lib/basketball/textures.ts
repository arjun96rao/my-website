import {
  CanvasTexture,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import {
  BASELINE_Z,
  COURT_LENGTH,
  COURT_WIDTH,
  COURT_Z_MAX,
  COURT_Z_MIN,
  PALETTE,
} from './constants';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCourtTexture(maxAnisotropy: number): CanvasTexture {
  const width = 1024;
  const height = Math.round(width * (COURT_LENGTH / COURT_WIDTH));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(1996);

  const pxPerMeterX = width / COURT_WIDTH;
  const pxPerMeterZ = height / COURT_LENGTH;
  const toX = (wx: number) => (wx + COURT_WIDTH * 0.5) * pxPerMeterX;
  const toY = (wz: number) => (wz - COURT_Z_MIN) * pxPerMeterZ;

  ctx.fillStyle = PALETTE.mapleBase;
  ctx.fillRect(0, 0, width, height);

  // Warm hardwood planks running along court length
  const plankCols = 36;
  const plankW = width / plankCols;
  for (let col = 0; col < plankCols; col++) {
    const x = col * plankW;
    let y = -rand() * 100;
    while (y < height) {
      const len = 76 + rand() * 104;
      const tone = rand();
      const l = 70 + (tone - 0.5) * 6.5;
      const s = 48 + (rand() - 0.5) * 5;
      ctx.fillStyle = `hsl(33, ${s.toFixed(1)}%, ${l.toFixed(1)}%)`;
      ctx.fillRect(x, y, plankW + 0.5, len + 0.5);

      ctx.strokeStyle = `rgba(122, 82, 46, ${(0.05 + rand() * 0.05).toFixed(3)})`;
      ctx.lineWidth = 1;
      const grains = 2 + Math.floor(rand() * 2);
      for (let g = 0; g < grains; g++) {
        const gx = x + (g + 0.5) * (plankW / grains) + (rand() - 0.5) * 2.5;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx + (rand() - 0.5) * 1.6, y + len);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(104, 72, 42, 0.16)';
      ctx.fillRect(x, y, plankW, 1);
      y += len;
    }
    ctx.fillStyle = 'rgba(104, 72, 42, 0.12)';
    ctx.fillRect(x, 0, 1, height);
  }

  // Painted key
  const keyHalfW = 1.9;
  const keyLen = 4.65;
  const keyTopY = toY(BASELINE_Z);
  const keyBotY = toY(BASELINE_Z + keyLen);
  ctx.fillStyle = 'rgba(176, 112, 66, 0.18)';
  ctx.fillRect(toX(-keyHalfW), keyTopY, keyHalfW * 2 * pxPerMeterX, keyBotY - keyTopY);

  // Crisp court markings
  ctx.strokeStyle = PALETTE.courtLine;
  ctx.lineWidth = 8;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  const sidelineX = 5.85;
  ctx.beginPath();
  ctx.moveTo(toX(-sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.lineTo(toX(-sidelineX), toY(BASELINE_Z));
  ctx.lineTo(toX(sidelineX), toY(BASELINE_Z));
  ctx.lineTo(toX(sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.stroke();

  ctx.strokeRect(
    toX(-keyHalfW),
    keyTopY,
    keyHalfW * 2 * pxPerMeterX,
    keyBotY - keyTopY
  );

  // Free-throw circle
  const ftRadiusPx = keyHalfW * pxPerMeterX;
  const ftCenterX = toX(0);
  ctx.beginPath();
  ctx.arc(ftCenterX, keyBotY, ftRadiusPx, 0, Math.PI, false);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.arc(ftCenterX, keyBotY, ftRadiusPx, Math.PI, Math.PI * 2, false);
  ctx.stroke();
  ctx.restore();

  // Lane hash marks
  const tick = 0.22 * pxPerMeterX;
  for (const hz of [1.45, 2.25, 3.05, 3.85]) {
    const y = toY(BASELINE_Z + hz);
    ctx.beginPath();
    ctx.moveTo(toX(-keyHalfW) - tick, y);
    ctx.lineTo(toX(-keyHalfW), y);
    ctx.moveTo(toX(keyHalfW), y);
    ctx.lineTo(toX(keyHalfW) + tick, y);
    ctx.stroke();
  }

  // Restricted arc
  ctx.beginPath();
  ctx.arc(toX(0), toY(0), 1.05 * pxPerMeterX, 0, Math.PI, false);
  ctx.stroke();

  // Three-point arc
  const threeR = 5.25;
  const cornerX = 4.95;
  const cornerZ = Math.sqrt(Math.max(0, threeR * threeR - cornerX * cornerX));
  const startAngle = Math.atan2(cornerZ, cornerX);
  const endAngle = Math.PI - startAngle;

  ctx.beginPath();
  ctx.moveTo(toX(-cornerX), toY(BASELINE_Z));
  ctx.lineTo(toX(-cornerX), toY(cornerZ));
  ctx.arc(toX(0), toY(0), threeR * pxPerMeterX, endAngle, startAngle, true);
  ctx.lineTo(toX(cornerX), toY(BASELINE_Z));
  ctx.stroke();

  // Midcourt boundary accent
  ctx.strokeStyle = 'rgba(252, 250, 245, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(toX(-sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.lineTo(toX(sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.stroke();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

export function createBasketballTexture(): CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = PALETTE.ballOrange;
  ctx.fillRect(0, 0, width, height);

  const rand = mulberry32(4242);
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255, 220, 190, 0.11)' : 'rgba(80, 28, 12, 0.13)';
    ctx.fillRect(rand() * width, rand() * height, 2, 2);
  }

  ctx.strokeStyle = PALETTE.ballSeam;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';

  // Equator & meridian seams
  ctx.beginPath();
  ctx.moveTo(0, height * 0.5);
  ctx.lineTo(width, height * 0.5);
  ctx.moveTo(width * 0.25, 0);
  ctx.lineTo(width * 0.25, height);
  ctx.moveTo(width * 0.75, 0);
  ctx.lineTo(width * 0.75, height);
  ctx.stroke();

  // Symmetric curved panel ribs
  const drawRib = (centerX: number) => {
    for (const sign of [1, -1]) {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const x = centerX + sign * Math.sin(t * Math.PI) * (width * 0.125);
        const y = t * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };

  drawRib(0);
  drawRib(width * 0.5);
  drawRib(width);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadowTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const r = size * 0.5;
  const grad = ctx.createRadialGradient(r, r, r * 0.08, r, r, r);
  grad.addColorStop(0, 'rgba(30, 22, 14, 0.42)');
  grad.addColorStop(0.55, 'rgba(30, 22, 14, 0.18)');
  grad.addColorStop(1, 'rgba(30, 22, 14, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
