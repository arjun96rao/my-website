import { LABS, clamp, type LabContext, type LabInstance } from '../types';

interface Vec2 {
  x: number;
  y: number;
}

interface MaterialSpec {
  id: 'water' | 'glass' | 'diamond';
  label: string;
  nBase: number;
  dispersion: number;
}

interface RayTraceResult {
  segments: Array<[Vec2, Vec2]>;
  tirPoints: Vec2[];
  exitDir: Vec2 | null;
  exitPoint: Vec2 | null;
  fresnelSegment: [Vec2, Vec2] | null;
}

interface CachedOpticsFrame {
  key: string;
  center: Vec2;
  verts: [Vec2, Vec2, Vec2];
  emitter: Vec2;
  ringR: number;
  rays: RayTraceResult[];
  sharedEntrySeg: [Vec2, Vec2] | null;
  sharedFresnel: [Vec2, Vec2] | null;
  tirHits: Vec2[];
  hadTIR: boolean;
  spreadDeg: number;
}

const MATERIALS: Record<'water' | 'glass' | 'diamond', MaterialSpec> = {
  water: { id: 'water', label: 'Water', nBase: 1.33, dispersion: 0.018 },
  glass: { id: 'glass', label: 'Glass', nBase: 1.52, dispersion: 0.042 },
  diamond: { id: 'diamond', label: 'Diamond', nBase: 2.38, dispersion: 0.145 },
};

const SPECTRUM = [
  { lambda: 0, color: '#cf3c3c' },
  { lambda: 0.17, color: '#de7824' },
  { lambda: 0.34, color: '#c9a218' },
  { lambda: 0.5, color: '#2b9c59' },
  { lambda: 0.67, color: '#248cad' },
  { lambda: 0.84, color: '#2c5ea8' },
  { lambda: 1.0, color: '#6f42ad' },
];

function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / len, y: v.y / len };
}

function intersectRaySegment(
  origin: Vec2,
  dir: Vec2,
  a: Vec2,
  b: Vec2,
): { t: number; point: Vec2; normal: Vec2 } | null {
  const rx = dir.x;
  const ry = dir.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-7) return null;

  const qpx = a.x - origin.x;
  const qpy = a.y - origin.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t > 0.5 && u >= -0.001 && u <= 1.001) {
    let nx = -sy;
    let ny = sx;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    if (nx * rx + ny * ry > 0) {
      nx = -nx;
      ny = -ny;
    }
    return {
      t,
      point: { x: origin.x + rx * t, y: origin.y + ry * t },
      normal: { x: nx, y: ny },
    };
  }
  return null;
}

function refract(dir: Vec2, normal: Vec2, eta: number): { dir: Vec2; tir: boolean } {
  const cosi = -dot(normal, dir);
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) {
    return {
      dir: normalize({
        x: dir.x + 2 * cosi * normal.x,
        y: dir.y + 2 * cosi * normal.y,
      }),
      tir: true,
    };
  }
  const cosT = Math.sqrt(k);
  return {
    dir: normalize({
      x: eta * dir.x + (eta * cosi - cosT) * normal.x,
      y: eta * dir.y + (eta * cosi - cosT) * normal.y,
    }),
    tir: false,
  };
}

export function createOpticsLab(): LabInstance {
  let ctxInfo: LabContext = {
    width: 600,
    height: 348,
    dpr: 1,
    reducedMotion: false,
    onCaptionChange: () => {},
    requestRender: () => {},
  };

  let materialKey: 'water' | 'glass' | 'diamond' = 'glass';
  let beamAngleDeg = 16;
  let prismAngleDeg = 0;

  let dragging: 'none' | 'emitter' | 'prism' = 'none';
  let prismPrevAngle = 0;
  let hoverTarget: 'none' | 'emitter' | 'prism' = 'none';

  let cached: CachedOpticsFrame | null = null;
  let prevHadTIR = false;
  let prevTirCount = 0;
  let tirGlow = 0;

  function center(): Vec2 {
    return { x: ctxInfo.width * 0.48, y: ctxInfo.height * 0.5 };
  }

  function prismRadius(): number {
    return clamp(Math.min(ctxInfo.width, ctxInfo.height) * 0.3, 66, 98);
  }

  function emitterRingR(): number {
    return clamp(ctxInfo.width * 0.38, 124, 224);
  }

  function emitterPos(): Vec2 {
    const c = center();
    const r = emitterRingR();
    const rad = (beamAngleDeg * Math.PI) / 180;
    return {
      x: c.x - Math.cos(rad) * r,
      y: c.y + Math.sin(rad) * r,
    };
  }

  function prismVertices(): [Vec2, Vec2, Vec2] {
    // 54° apex isosceles dispersive prism: clean rainbow dispersion in glass,
    // and >= 2 crisp internal TIR bounces when trapped in high-index diamond.
    const c = center();
    const R = prismRadius();
    const halfApex = (27 * Math.PI) / 180;
    const baseH = R * 1.65;
    const halfBase = baseH * Math.tan(halfApex);
    const localTop = { x: 0, y: -R };
    const localBR = { x: halfBase, y: -R + baseH };
    const localBL = { x: -halfBase, y: -R + baseH };
    const centroidY = (localTop.y + localBR.y + localBL.y) / 3;
    const rot = (prismAngleDeg * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const transform = (p: Vec2): Vec2 => {
      const ly = p.y - centroidY;
      return {
        x: c.x + p.x * cos - ly * sin,
        y: c.y + p.x * sin + ly * cos,
      };
    };
    return [transform(localTop), transform(localBR), transform(localBL)];
  }

  function traceRay(
    origin: Vec2,
    dir: Vec2,
    verts: [Vec2, Vec2, Vec2],
    nVal: number,
  ): RayTraceResult {
    const edges: Array<[Vec2, Vec2]> = [
      [verts[0], verts[1]],
      [verts[1], verts[2]],
      [verts[2], verts[0]],
    ];

    let entryHit: { t: number; point: Vec2; normal: Vec2 } | null = null;
    for (const [a, b] of edges) {
      const hit = intersectRaySegment(origin, dir, a, b);
      if (hit && (!entryHit || hit.t < entryHit.t)) entryHit = hit;
    }

    const farLen = Math.max(ctxInfo.width, ctxInfo.height) * 1.4;
    if (!entryHit) {
      return {
        segments: [[origin, { x: origin.x + dir.x * farLen, y: origin.y + dir.y * farLen }]],
        tirPoints: [],
        exitDir: null,
        exitPoint: null,
        fresnelSegment: null,
      };
    }

    const segments: Array<[Vec2, Vec2]> = [[origin, entryHit.point]];
    const tirPoints: Vec2[] = [];

    const cosi = -dot(entryHit.normal, dir);
    const reflDir = normalize({
      x: dir.x + 2 * cosi * entryHit.normal.x,
      y: dir.y + 2 * cosi * entryHit.normal.y,
    });
    const fresnelSegment: [Vec2, Vec2] = [
      entryHit.point,
      { x: entryHit.point.x + reflDir.x * 74, y: entryHit.point.y + reflDir.y * 74 },
    ];

    const inside = refract(dir, entryHit.normal, 1 / nVal);
    let currOrigin = entryHit.point;
    let currDir = inside.dir;

    // Allow up to 6 internal bounces so diamond & steep angles show >= 2 crisp internal TIR reflections
    for (let bounce = 0; bounce < 6; bounce++) {
      let nextHit: { t: number; point: Vec2; normal: Vec2 } | null = null;
      for (const [a, b] of edges) {
        const hit = intersectRaySegment(currOrigin, currDir, a, b);
        if (hit && (!nextHit || hit.t < nextHit.t)) nextHit = hit;
      }
      if (!nextHit) break;
      segments.push([currOrigin, nextHit.point]);

      const out = refract(currDir, nextHit.normal, nVal);
      if (out.tir) {
        tirPoints.push(nextHit.point);
        currOrigin = nextHit.point;
        currDir = out.dir;
      } else {
        const endPt = {
          x: nextHit.point.x + out.dir.x * farLen,
          y: nextHit.point.y + out.dir.y * farLen,
        };
        segments.push([nextHit.point, endPt]);
        return {
          segments,
          tirPoints,
          exitDir: out.dir,
          exitPoint: nextHit.point,
          fresnelSegment,
        };
      }
    }

    return { segments, tirPoints, exitDir: null, exitPoint: null, fresnelSegment };
  }

  function cacheKey(): string {
    return `${materialKey}|${beamAngleDeg.toFixed(2)}|${prismAngleDeg.toFixed(2)}|${Math.round(ctxInfo.width)}|${Math.round(ctxInfo.height)}`;
  }

  function recomputeTrace(emitCaption = false) {
    const key = cacheKey();
    if (cached && cached.key === key) return;

    const c = center();
    const verts = prismVertices();
    const mat = MATERIALS[materialKey];
    const emitter = emitterPos();
    const ringR = emitterRingR();
    const beamDir = normalize({ x: c.x - emitter.x, y: c.y - emitter.y });

    const rays: RayTraceResult[] = [];
    let hadTIR = false;
    const tirHits: Vec2[] = [];
    let redExitAngle: number | null = null;
    let violetExitAngle: number | null = null;
    let sharedEntrySeg: [Vec2, Vec2] | null = null;
    let sharedFresnel: [Vec2, Vec2] | null = null;

    for (let i = 0; i < SPECTRUM.length; i++) {
      const band = SPECTRUM[i];
      const nVal = mat.nBase + (band.lambda - 0.5) * mat.dispersion * 2;
      const result = traceRay(emitter, beamDir, verts, nVal);
      rays.push(result);

      if (i === 3) {
        sharedEntrySeg = result.segments[0];
        sharedFresnel = result.fresnelSegment;
        if (result.tirPoints.length > 0) {
          tirHits.push(...result.tirPoints);
        }
      }
      if (result.tirPoints.length > 0) {
        hadTIR = true;
      }
      if (result.exitDir) {
        const ang = (Math.atan2(result.exitDir.y, result.exitDir.x) * 180) / Math.PI;
        if (i === 0) redExitAngle = ang;
        if (i === SPECTRUM.length - 1) violetExitAngle = ang;
      }
    }

    // Fallback TIR points if green didn't hit TIR but violet did
    if (hadTIR && tirHits.length === 0) {
      for (let i = rays.length - 1; i >= 0; i--) {
        if (rays[i].tirPoints.length > 0) {
          tirHits.push(...rays[i].tirPoints);
          break;
        }
      }
    }

    const spreadDeg =
      redExitAngle !== null && violetExitAngle !== null
        ? Math.abs(violetExitAngle - redExitAngle)
        : 0;

    cached = {
      key,
      center: c,
      verts,
      emitter,
      ringR,
      rays,
      sharedEntrySeg,
      sharedFresnel,
      tirHits,
      hadTIR,
      spreadDeg,
    };

    // One-time subtle reflection glow ring when entering TIR or adding internal bounces
    if (hadTIR && (!prevHadTIR || tirHits.length > prevTirCount)) {
      if (!ctxInfo.reducedMotion) {
        tirGlow = 1;
      }
    }
    prevHadTIR = hadTIR;
    prevTirCount = tirHits.length;

    if (emitCaption) {
      const critDeg = Math.round((Math.asin(1 / mat.nBase) * 180) / Math.PI);
      if (hadTIR) {
        const bounces = tirHits.length;
        ctxInfo.onCaptionChange(
          `Total internal reflection in ${mat.label.toLowerCase()} (n = ${mat.nBase.toFixed(2)}, critical angle ${critDeg}°, ${bounces} internal ${bounces === 1 ? 'bounce' : 'bounces'}).`,
        );
      } else if (spreadDeg > 0.25) {
        ctxInfo.onCaptionChange(
          `${mat.label} (n = ${mat.nBase.toFixed(2)}) fans the beam across ${spreadDeg.toFixed(1)}° as violet bends tighter than red.`,
        );
      } else {
        ctxInfo.onCaptionChange(LABS[3].caption);
      }
    }
  }

  return {
    id: 'optics',
    init(ctx) {
      ctxInfo = ctx;
      recomputeTrace(false);
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      recomputeTrace(false);
    },
    setReducedMotion(reduced) {
      ctxInfo.reducedMotion = reduced;
      if (reduced) {
        tirGlow = 0;
      }
    },
    update(dt) {
      if (ctxInfo.reducedMotion || tirGlow <= 0.01) {
        tirGlow = 0;
        return false;
      }
      tirGlow = Math.max(0, tirGlow - dt / 0.45);
      return tirGlow > 0.01;
    },
    draw(g) {
      recomputeTrace(false);
      if (!cached) return;

      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      const w = ctxInfo.width;
      const h = ctxInfo.height;
      const { center: c, verts, emitter, ringR, rays, sharedEntrySeg, sharedFresnel, tirHits } =
        cached;

      // Polar emitter rail + batched degree ticks (single beginPath/stroke)
      g.strokeStyle = '#e8e8e8';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(c.x, c.y, ringR, Math.PI * 0.68, Math.PI * 1.32);
      for (let deg = -50; deg <= 50; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const r0 = ringR - (deg % 20 === 0 ? 5 : 3);
        const r1 = ringR + 2;
        g.moveTo(c.x - Math.cos(rad) * r0, c.y + Math.sin(rad) * r0);
        g.lineTo(c.x - Math.cos(rad) * r1, c.y + Math.sin(rad) * r1);
      }
      g.stroke();

      // Right-hand spectrum collector margin
      const collectorX = w - 20;
      g.strokeStyle = '#e5e5e5';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(collectorX, 18);
      g.lineTo(collectorX, h - 18);
      g.stroke();

      // Prism glass body
      g.save();
      g.beginPath();
      g.moveTo(verts[0].x, verts[0].y);
      g.lineTo(verts[1].x, verts[1].y);
      g.lineTo(verts[2].x, verts[2].y);
      g.closePath();

      g.fillStyle =
        materialKey === 'diamond'
          ? 'rgba(44, 94, 168, 0.08)'
          : materialKey === 'water'
            ? 'rgba(44, 94, 168, 0.045)'
            : 'rgba(17, 17, 17, 0.03)';
      g.fill();
      g.strokeStyle = dragging === 'prism' || hoverTarget === 'prism' ? '#111111' : '#6a6a6a';
      g.lineWidth = 1.6;
      g.lineJoin = 'round';
      g.stroke();
      g.restore();

      // Translucent spectrum bands between adjacent rays so dispersion glows cleanly on white paper
      g.save();
      g.globalAlpha = 0.22;
      for (let i = 0; i < rays.length - 1; i++) {
        const rA = rays[i];
        const rB = rays[i + 1];
        const sharedSegCount = Math.min(rA.segments.length, rB.segments.length);
        g.fillStyle = SPECTRUM[i].color;
        for (let s = 1; s < sharedSegCount; s++) {
          const [a0, a1] = rA.segments[s];
          const [b0, b1] = rB.segments[s];
          g.beginPath();
          g.moveTo(a0.x, a0.y);
          g.lineTo(a1.x, a1.y);
          g.lineTo(b1.x, b1.y);
          g.lineTo(b0.x, b0.y);
          g.closePath();
          g.fill();
        }
      }
      g.restore();

      // Individual crisp spectral rays + collector ticks
      for (let i = 0; i < rays.length; i++) {
        const band = SPECTRUM[i];
        const result = rays[i];

        g.save();
        g.strokeStyle = band.color;
        g.lineWidth = 1.6;
        g.globalAlpha = 0.78;
        g.beginPath();
        for (let s = 1; s < result.segments.length; s++) {
          const [p0, p1] = result.segments[s];
          g.moveTo(p0.x, p0.y);
          g.lineTo(p1.x, p1.y);
        }
        g.stroke();

        if (result.exitPoint && result.exitDir && result.exitDir.x > 0.08) {
          const tCol = (collectorX - result.exitPoint.x) / result.exitDir.x;
          if (tCol > 0) {
            const hitY = result.exitPoint.y + result.exitDir.y * tCol;
            if (hitY >= 18 && hitY <= h - 18) {
              g.fillStyle = band.color;
              g.globalAlpha = 0.88;
              g.fillRect(collectorX - 2, hitY - 4, 6, 8);
            }
          }
        }
        g.restore();
      }

      // Incoming ink beam before prism entry
      if (sharedEntrySeg) {
        const [p0, p1] = sharedEntrySeg;
        g.strokeStyle = '#111111';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(p0.x, p0.y);
        g.lineTo(p1.x, p1.y);
        g.stroke();

        g.strokeStyle = '#ffffff';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(p0.x, p0.y);
        g.lineTo(p1.x, p1.y);
        g.stroke();
      }

      // Faint Fresnel reflection off entry surface
      if (sharedFresnel) {
        g.save();
        g.setLineDash([3, 3]);
        g.strokeStyle = 'rgba(17, 17, 17, 0.25)';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(sharedFresnel[0].x, sharedFresnel[0].y);
        g.lineTo(sharedFresnel[1].x, sharedFresnel[1].y);
        g.stroke();
        g.restore();
      }

      // Highlight TIR bounce points + subtle one-time glow ring
      if (tirHits.length > 0) {
        for (let i = 0; i < tirHits.length; i++) {
          const pt = tirHits[i];

          if (tirGlow > 0.01 && !ctxInfo.reducedMotion) {
            g.save();
            g.globalAlpha = tirGlow * 0.55;
            g.beginPath();
            g.arc(pt.x, pt.y, 6 + (1 - tirGlow) * 14, 0, Math.PI * 2);
            g.strokeStyle = '#2c5ea8';
            g.lineWidth = 1.6;
            g.stroke();
            g.restore();
          }

          g.beginPath();
          g.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          g.strokeStyle = '#2c5ea8';
          g.lineWidth = 1.5;
          g.stroke();
        }

        const first = tirHits[0];
        g.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.fillStyle = '#2c5ea8';
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        g.fillText('TIR', clamp(first.x, 24, w - 24), Math.max(20, first.y - 10));
      }

      // Emitter handle on rail
      g.beginPath();
      g.arc(
        emitter.x,
        emitter.y,
        dragging === 'emitter' ? 9.5 : hoverTarget === 'emitter' ? 8.5 : 7.5,
        0,
        Math.PI * 2,
      );
      g.fillStyle = dragging === 'emitter' ? '#111111' : '#ffffff';
      g.fill();
      g.strokeStyle = '#111111';
      g.lineWidth = 1.8;
      g.stroke();

      g.beginPath();
      g.arc(emitter.x, emitter.y, 2.3, 0, Math.PI * 2);
      g.fillStyle = dragging === 'emitter' ? '#ffffff' : '#111111';
      g.fill();

      // Subtle prism rotation center pin
      g.beginPath();
      g.arc(c.x, c.y, 4, 0, Math.PI * 2);
      g.fillStyle = dragging === 'prism' ? '#2c5ea8' : '#ffffff';
      g.fill();
      g.strokeStyle = '#6a6a6a';
      g.lineWidth = 1.2;
      g.stroke();

      g.restore();
    },
    onPointerDown(x, y) {
      const em = emitterPos();
      if (Math.hypot(x - em.x, y - em.y) <= 26) {
        dragging = 'emitter';
        return true;
      }
      const c = center();
      if (Math.hypot(x - c.x, y - c.y) <= prismRadius() * 0.94) {
        dragging = 'prism';
        prismPrevAngle = Math.atan2(y - c.y, x - c.x);
        return true;
      }
      return false;
    },
    onPointerMove(x, y) {
      const c = center();
      if (dragging === 'emitter') {
        const ang = (Math.atan2(y - c.y, c.x - x) * 180) / Math.PI;
        const next = clamp(ang, -54, 54);
        if (Math.abs(next - beamAngleDeg) > 0.05) {
          beamAngleDeg = next;
          recomputeTrace(true);
          ctxInfo.requestRender();
        }
        return;
      }
      if (dragging === 'prism') {
        const cur = Math.atan2(y - c.y, x - c.x);
        const rawDelta = cur - prismPrevAngle;
        prismPrevAngle = cur;
        // Wrap delta cleanly across +-pi seam so rotation never jumps 360 degrees
        const wrappedDelta = Math.atan2(Math.sin(rawDelta), Math.cos(rawDelta));
        const nextRot = clamp(prismAngleDeg + (wrappedDelta * 180) / Math.PI, -75, 75);
        if (Math.abs(nextRot - prismAngleDeg) > 0.05) {
          prismAngleDeg = nextRot;
          recomputeTrace(true);
          ctxInfo.requestRender();
        }
        return;
      }

      const em = emitterPos();
      let nextHover: 'none' | 'emitter' | 'prism' = 'none';
      if (Math.hypot(x - em.x, y - em.y) <= 24) nextHover = 'emitter';
      else if (Math.hypot(x - c.x, y - c.y) <= prismRadius() * 0.88) nextHover = 'prism';
      if (nextHover !== hoverTarget) {
        hoverTarget = nextHover;
        ctxInfo.requestRender();
      }
    },
    onPointerUp() {
      dragging = 'none';
    },
    onKeyDown(key) {
      if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        beamAngleDeg = clamp(beamAngleDeg - 3, -54, 54);
        recomputeTrace(true);
        return true;
      }
      if (key === 'ArrowDown' || key === 's' || key === 'S') {
        beamAngleDeg = clamp(beamAngleDeg + 3, -54, 54);
        recomputeTrace(true);
        return true;
      }
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        prismAngleDeg = clamp(prismAngleDeg - 4, -75, 75);
        recomputeTrace(true);
        return true;
      }
      if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        prismAngleDeg = clamp(prismAngleDeg + 4, -75, 75);
        recomputeTrace(true);
        return true;
      }
      return false;
    },
    setParam(name, value) {
      if (name === 'material' && (value === 'water' || value === 'glass' || value === 'diamond')) {
        materialKey = value;
        recomputeTrace(true);
      }
    },
    triggerAction() {},
    getState() {
      return { material: materialKey };
    },
    destroy() {
      cached = null;
    },
  };
}
