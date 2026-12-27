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
  COURT_Z_MIN,
  PALETTE,
} from './constants';

/** Deterministic PRNG for repeatable hardwood grain without flicker */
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

/**
 * Generates a high-resolution sunlit architectural maple hardwood court texture
 * with authentic plank seams, subtle warm tone variation, painted key, 3-point arc,
 * free-throw lane, restricted arc, and crisp white court markings.
 */
export function createCourtTexture(maxAnisotropy: number): CanvasTexture {
  const width = 1536;
  const height = Math.round(width * (COURT_LENGTH / COURT_WIDTH));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const rand = mulberry32(1996);

  // World (x, z) -> Canvas (u, v)
  // PlaneGeometry rotated -PI/2 around X maps:
  // u = (x + COURT_WIDTH/2) / COURT_WIDTH
  // v = (z - COURT_Z_MIN) / COURT_LENGTH  (top of canvas = z = COURT_Z_MIN, bottom = COURT_Z_MAX)
  const pxPerMeterX = width / COURT_WIDTH;
  const pxPerMeterZ = height / COURT_LENGTH;
  const toX = (wx: number) => (wx + COURT_WIDTH * 0.5) * pxPerMeterX;
  const toY = (wz: number) => (wz - COURT_Z_MIN) * pxPerMeterZ;

  // Base warm maple fill
  ctx.fillStyle = PALETTE.mapleMid;
  ctx.fillRect(0, 0, width, height);

  // Draw hardwood planks running vertically (along court length)
  const plankCols = 44;
  const plankW = width / plankCols;
  for (let col = 0; col < plankCols; col++) {
    const x = col * plankW;
    let y = -rand() * 140;
    while (y < height) {
      const len = 110 + rand() * 150;
      const tone = rand();
      const l = 81 + (tone - 0.5) * 6.5;
      const s = 42 + (rand() - 0.5) * 7;
      ctx.fillStyle = `hsl(35, ${s.toFixed(1)}%, ${l.toFixed(1)}%)`;
      ctx.fillRect(x, y, plankW + 0.5, len + 0.5);

      // Subtle wood grain lines inside plank
      ctx.strokeStyle = `rgba(145, 108, 68, ${(0.04 + rand() * 0.045).toFixed(3)})`;
      ctx.lineWidth = 1;
      const grains = 2 + Math.floor(rand() * 2);
      for (let g = 0; g < grains; g++) {
        const gx = x + (g + 0.5) * (plankW / grains) + (rand() - 0.5) * 3;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx + (rand() - 0.5) * 2, y + len);
        ctx.stroke();
      }

      // Plank butt joint
      ctx.fillStyle = 'rgba(122, 92, 58, 0.14)';
      ctx.fillRect(x, y, plankW, 1);

      y += len;
    }
    // Vertical seam
    ctx.fillStyle = 'rgba(122, 92, 58, 0.11)';
    ctx.fillRect(x, 0, 1, height);
  }

  // Subtle sunlit sheen gradient from top-left toward lower-right
  const sunGrad = ctx.createLinearGradient(0, 0, width * 0.85, height);
  sunGrad.addColorStop(0, 'rgba(255, 252, 245, 0.16)');
  sunGrad.addColorStop(0.55, 'rgba(255, 248, 236, 0.03)');
  sunGrad.addColorStop(1, 'rgba(130, 96, 62, 0.07)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle painted key (free-throw lane)
  const keyHalfW = 1.9;
  const keyLen = 4.65; // from baseline
  const keyTopY = toY(BASELINE_Z);
  const keyBotY = toY(BASELINE_Z + keyLen);
  ctx.fillStyle = 'rgba(196, 134, 88, 0.16)';
  ctx.fillRect(toX(-keyHalfW), keyTopY, keyHalfW * 2 * pxPerMeterX, keyBotY - keyTopY);

  // Crisp court markings
  ctx.strokeStyle = PALETTE.courtLine;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  // Outer boundary (baseline + sidelines)
  const sidelineX = 5.85;
  ctx.beginPath();
  ctx.moveTo(toX(-sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.lineTo(toX(-sidelineX), toY(BASELINE_Z));
  ctx.lineTo(toX(sidelineX), toY(BASELINE_Z));
  ctx.lineTo(toX(sidelineX), toY(COURT_Z_MAX - 0.25));
  ctx.stroke();

  // Key outline
  ctx.strokeRect(
    toX(-keyHalfW),
    keyTopY,
    keyHalfW * 2 * pxPerMeterX,
    keyBotY - keyTopY
  );

  // Free-throw circle (solid top half, dashed bottom half)
  const ftRadiusPx = keyHalfW * pxPerMeterX;
  const ftCenterX = toX(0);
  const ftCenterY = keyBotY;
  ctx.beginPath();
  ctx.arc(ftCenterX, ftCenterY, ftRadiusPx, 0, Math.PI, false);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([16, 16]);
  ctx.beginPath();
  ctx.arc(ftCenterX, ftCenterY, ftRadiusPx, Math.PI, Math.PI * 2, false);
  ctx.stroke();
  ctx.restore();

  // Lane hash marks
  const hashOffsets = [1.45, 2.25, 3.05, 3.85];
  for (const hz of hashOffsets) {
    const y = toY(BASELINE_Z + hz);
    const tick = 0.22 * pxPerMeterX;
    ctx.beginPath();
    ctx.moveTo(toX(-keyHalfW) - tick, y);
    ctx.lineTo(toX(-keyHalfW), y);
    ctx.moveTo(toX(keyHalfW), y);
    ctx.lineTo(toX(keyHalfW) + tick, y);
    ctx.stroke();
  }

  // Restricted area arc under rim
  ctx.beginPath();
  ctx.arc(toX(0), toY(0), 1.05 * pxPerMeterX, 0, Math.PI, false);
  ctx.stroke();

  // Three-point arc (straight corners + clean arc centered on hoop)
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

  // Subtle midcourt boundary accent line near top edge
  ctx.strokeStyle = 'rgba(252, 250, 245, 0.65)';
  ctx.lineWidth = 4;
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

/**
 * Generates an equirectangular basketball texture with matte terracotta leather
 * pebbling and classic charcoal seams so backspin rotation reads crisply in 3D.
 */
export function createBasketballTexture(): CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = PALETTE.ballOrange;
  ctx.fillRect(0, 0, width, height);

  // Subtle leather pebble texture
  const rand = mulberry32(4242);
  for (let i = 0; i < 2400; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? 'rgba(255, 220, 190, 0.11)'
      : 'rgba(80, 28, 12, 0.13)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Classic basketball seams
  ctx.strokeStyle = PALETTE.ballSeam;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';

  // Equator seam
  ctx.beginPath();
  ctx.moveTo(0, height * 0.5);
  ctx.lineTo(width, height * 0.5);
  ctx.stroke();

  // Meridian seams
  ctx.beginPath();
  ctx.moveTo(width * 0.25, 0);
  ctx.lineTo(width * 0.25, height);
  ctx.moveTo(width * 0.75, 0);
  ctx.lineTo(width * 0.75, height);
  ctx.stroke();

  // Curved side panel ribs
  const drawRib = (centerX: number) => {
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const y = t * height;
      const curve = Math.sin(t * Math.PI) * (width * 0.125);
      const x = centerX + curve;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const y = t * height;
      const curve = Math.sin(t * Math.PI) * (width * 0.125);
      const x = centerX - curve;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  drawRib(width * 0.5);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft radial shadow blob texture for crisp ground contact shadows
 * under the basketball and players.
 */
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
