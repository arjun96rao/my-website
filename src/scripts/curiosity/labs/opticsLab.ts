import { clamp, type LabContext, type LabInstance } from '../types';

interface Vec2 {
  x: number;
  y: number;
}

interface MaterialSpec {
  id: string;
  label: string;
  nBase: number;
  dispersion: number;
}

const MATERIALS: Record<string, MaterialSpec> = {
  water: { id: 'water', label: 'Water', nBase: 1.33, dispersion: 0.018 },
  glass: { id: 'glass', label: 'Glass', nBase: 1.52, dispersion: 0.042 },
  diamond: { id: 'diamond', label: 'Diamond', nBase: 2.38, dispersion: 0.145 },
};

const SPECTRUM = [
  { lambda: 0, color: '#d93b3b', name: 'Red' },
  { lambda: 0.17, color: '#e67e22', name: 'Orange' },
  { lambda: 0.34, color: '#d4ac0d', name: 'Yellow' },
  { lambda: 0.5, color: '#27ae60', name: 'Green' },
  { lambda: 0.67, color: '#2296b8', name: 'Cyan' },
  { lambda: 0.84, color: '#2e5ec9', name: 'Blue' },
  { lambda: 1.0, color: '#7842b8', name: 'Violet' },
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
    // Outward normal pointing against incoming ray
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
    // Total Internal Reflection!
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
    height: 360,
    dpr: 1,
    reducedMotion: false,
    onStatusChange: () => {},
  };

  let materialKey: 'water' | 'glass' | 'diamond' = 'glass';
  let beamAngleDeg = -14; // Emitter vertical offset / aiming angle
  let prismAngleDeg = 0; // Prism rotation in degrees

  let dragging: 'none' | 'emitter' | 'prism' = 'none';
  let prismDragStartAngle = 0;
  let prismStartRot = 0;
  let hoverTarget: 'none' | 'emitter' | 'prism' = 'none';

  let lastHadTIR = false;
  let lastSpreadDeg = 0;

  function center(): Vec2 {
    return { x: ctxInfo.width * 0.48, y: ctxInfo.height * 0.49 };
  }

  function prismRadius(): number {
    return clamp(Math.min(ctxInfo.width, ctxInfo.height) * 0.26, 62, 92);
  }

  function emitterPos(): Vec2 {
    const c = center();
    const r = clamp(ctxInfo.width * 0.38, 128, 224);
    const rad = (beamAngleDeg * Math.PI) / 180;
    return {
      x: c.x - Math.cos(rad) * r,
      y: c.y + Math.sin(rad) * r,
    };
  }

  function prismVertices(): [Vec2, Vec2, Vec2] {
    const c = center();
    const R = prismRadius();
    const rot = ((prismAngleDeg - 90) * Math.PI) / 180;
    const pts: Vec2[] = [];
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI * 2) / 3;
      pts.push({ x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R });
    }
    return [pts[0], pts[1], pts[2]];
  }

  function emitStatus() {
    const mat = MATERIALS[materialKey];
    const critDeg = Math.round((Math.asin(1 / mat.nBase) * 180) / Math.PI);
    if (lastHadTIR) {
      ctxInfo.onStatusChange(
        `Total Internal Reflection! ${mat.label} (n=${mat.nBase.toFixed(2)}, θc=${critDeg}°)`,
        '#2c6ac9',
      );
    } else if (lastSpreadDeg > 0.2) {
      ctxInfo.onStatusChange(
        `${mat.label} (n=${mat.nBase.toFixed(2)}) · Dispersion Δθ ${lastSpreadDeg.toFixed(1)}° · θc=${critDeg}°`,
        '#2c6ac9',
      );
    } else {
      ctxInfo.onStatusChange(
        `${mat.label} (n=${mat.nBase.toFixed(2)}) · Aim the beam into the prism`,
        '#6a6a6a',
      );
    }
  }

  function traceRay(
    origin: Vec2,
    dir: Vec2,
    verts: [Vec2, Vec2, Vec2],
    nVal: number,
  ): {
    segments: Array<[Vec2, Vec2]>;
    tirPoints: Vec2[];
    exitDir: Vec2 | null;
    exitPoint: Vec2 | null;
    fresnelSegment: [Vec2, Vec2] | null;
  } {
    const edges: Array<[Vec2, Vec2]> = [
      [verts[0], verts[1]],
      [verts[1], verts[2]],
      [verts[2], verts[0]],
    ];

    // Find entry hit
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

    // Delicate reflected Fresnel ray off the entry surface
    const cosi = -dot(entryHit.normal, dir);
    const reflDir = normalize({
      x: dir.x + 2 * cosi * entryHit.normal.x,
      y: dir.y + 2 * cosi * entryHit.normal.y,
    });
    const fresnelSegment: [Vec2, Vec2] = [
      entryHit.point,
      { x: entryHit.point.x + reflDir.x * 78, y: entryHit.point.y + reflDir.y * 78 },
    ];

    // Refract into prism (air -> material, eta = 1 / n)
    const inside = refract(dir, entryHit.normal, 1 / nVal);
    let currOrigin = entryHit.point;
    let currDir = inside.dir;

    // Bounce inside up to 4 times (supporting Total Internal Reflection!)
    for (let bounce = 0; bounce < 4; bounce++) {
      let nextHit: { t: number; point: Vec2; normal: Vec2 } | null = null;
      for (const [a, b] of edges) {
        const hit = intersectRaySegment(currOrigin, currDir, a, b);
        if (hit && (!nextHit || hit.t < nextHit.t)) nextHit = hit;
      }
      if (!nextHit) break;
      segments.push([currOrigin, nextHit.point]);

      // Attempt exit (material -> air, eta = n / 1)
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

  return {
    id: 'optics',
    init(ctx) {
      ctxInfo = ctx;
      emitStatus();
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
    },
    update() {
      // Pure analytical ray-optics evaluated crisply every frame
    },
    draw(g) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      const w = ctxInfo.width;
      const h = ctxInfo.height;
      const c = center();
      const verts = prismVertices();
      const mat = MATERIALS[materialKey];
      const emitter = emitterPos();
      // Aim beam slightly above prism center for maximum classic dispersion
      const aimTarget = { x: c.x - prismRadius() * 0.14, y: c.y - prismRadius() * 0.06 };
      const beamDir = normalize({ x: aimTarget.x - emitter.x, y: aimTarget.y - emitter.y });

      // Faint optical bench polar protractor ring
      const ringR = clamp(w * 0.38, 128, 224);
      g.save();
      g.strokeStyle = '#ececec';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(c.x, c.y, ringR, Math.PI * 0.68, Math.PI * 1.32);
      g.stroke();

      // Small degree tick marks on emitter rail
      for (let deg = -50; deg <= 50; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const r0 = ringR - (deg % 20 === 0 ? 5 : 3);
        const r1 = ringR + 2;
        g.beginPath();
        g.moveTo(c.x - Math.cos(rad) * r0, c.y + Math.sin(rad) * r0);
        g.lineTo(c.x - Math.cos(rad) * r1, c.y + Math.sin(rad) * r1);
        g.stroke();
      }
      g.restore();

      // Right-hand white-paper spectrum collector margin
      const collectorX = w - 22;
      g.strokeStyle = '#e5e5e5';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(collectorX, 24);
      g.lineTo(collectorX, h - 42);
      g.stroke();

      // Draw optical prism glass body
      g.save();
      g.beginPath();
      g.moveTo(verts[0].x, verts[0].y);
      g.lineTo(verts[1].x, verts[1].y);
      g.lineTo(verts[2].x, verts[2].y);
      g.closePath();

      const tint =
        materialKey === 'diamond'
          ? 'rgba(44, 106, 201, 0.08)'
          : materialKey === 'water'
            ? 'rgba(62, 168, 212, 0.08)'
            : 'rgba(17, 17, 17, 0.035)';
      g.fillStyle = tint;
      g.fill();
      g.strokeStyle = dragging === 'prism' || hoverTarget === 'prism' ? '#111111' : '#555555';
      g.lineWidth = 1.6;
      g.lineJoin = 'round';
      g.stroke();
      g.restore();

      // Trace all 7 spectral wavelengths independently through Snell's Law!
      let hadTIR = false;
      const tirHits: Vec2[] = [];
      let redExitAngle: number | null = null;
      let violetExitAngle: number | null = null;
      let sharedEntrySeg: [Vec2, Vec2] | null = null;
      let sharedFresnel: [Vec2, Vec2] | null = null;

      for (let i = 0; i < SPECTRUM.length; i++) {
        const band = SPECTRUM[i];
        // Cauchy-style dispersion: shorter wavelength bends more sharply
        const nVal = mat.nBase + (band.lambda - 0.5) * mat.dispersion * 2;
        const result = traceRay(emitter, beamDir, verts, nVal);

        if (i === 3) {
          sharedEntrySeg = result.segments[0];
          sharedFresnel = result.fresnelSegment;
        }
        if (result.tirPoints.length > 0) {
          hadTIR = true;
          if (i === 3) tirHits.push(...result.tirPoints);
        }
        if (result.exitDir) {
          const ang = (Math.atan2(result.exitDir.y, result.exitDir.x) * 180) / Math.PI;
          if (i === 0) redExitAngle = ang;
          if (i === SPECTRUM.length - 1) violetExitAngle = ang;
        }

        // Draw refracted & exiting colored rays (segments 1+)
        g.save();
        g.strokeStyle = band.color;
        g.lineWidth = 2.1;
        g.globalAlpha = 0.72;
        for (let s = 1; s < result.segments.length; s++) {
          const [p0, p1] = result.segments[s];
          g.beginPath();
          g.moveTo(p0.x, p0.y);
          g.lineTo(p1.x, p1.y);
          g.stroke();
        }

        // Spectrum collector spot on right margin
        if (result.exitPoint && result.exitDir && result.exitDir.x > 0.08) {
          const tCol = (collectorX - result.exitPoint.x) / result.exitDir.x;
          if (tCol > 0) {
            const hitY = result.exitPoint.y + result.exitDir.y * tCol;
            if (hitY >= 24 && hitY <= h - 42) {
              g.fillStyle = band.color;
              g.globalAlpha = 0.85;
              g.fillRect(collectorX - 2, hitY - 4, 6, 8);
            }
          }
        }
        g.restore();
      }

      // Draw crisp incoming white/ink beam before entering prism
      if (sharedEntrySeg) {
        const [p0, p1] = sharedEntrySeg;
        g.strokeStyle = '#111111';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(p0.x, p0.y);
        g.lineTo(p1.x, p1.y);
        g.stroke();

        // Subtle luminous inner core
        g.strokeStyle = '#ffffff';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(p0.x, p0.y);
        g.lineTo(p1.x, p1.y);
        g.stroke();
      }

      // Faint Fresnel reflection off entry face
      if (sharedFresnel) {
        g.save();
        g.setLineDash([3, 3]);
        g.strokeStyle = 'rgba(17, 17, 17, 0.28)';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(sharedFresnel[0].x, sharedFresnel[0].y);
        g.lineTo(sharedFresnel[1].x, sharedFresnel[1].y);
        g.stroke();
        g.restore();
      }

      // Highlight Total Internal Reflection vertex
      if (tirHits.length > 0) {
        const pt = tirHits[0];
        g.beginPath();
        g.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        g.strokeStyle = '#2c6ac9';
        g.lineWidth = 1.4;
        g.stroke();

        g.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.fillStyle = '#2c6ac9';
        g.textAlign = 'center';
        g.fillText('TIR', pt.x, pt.y - 11);
      }

      // Track changes for status readout without flooding DOM
      const spread =
        redExitAngle !== null && violetExitAngle !== null
          ? Math.abs(violetExitAngle - redExitAngle)
          : 0;
      if (hadTIR !== lastHadTIR || Math.abs(spread - lastSpreadDeg) > 0.35) {
        lastHadTIR = hadTIR;
        lastSpreadDeg = spread;
        emitStatus();
      }

      // Emitter handle on rail
      g.beginPath();
      g.arc(emitter.x, emitter.y, dragging === 'emitter' ? 9.5 : hoverTarget === 'emitter' ? 8.5 : 7.5, 0, Math.PI * 2);
      g.fillStyle = dragging === 'emitter' ? '#111111' : '#ffffff';
      g.fill();
      g.strokeStyle = '#111111';
      g.lineWidth = 1.8;
      g.stroke();

      // Tiny inner emitter lens dot
      g.beginPath();
      g.arc(emitter.x, emitter.y, 2.3, 0, Math.PI * 2);
      g.fillStyle = dragging === 'emitter' ? '#ffffff' : '#111111';
      g.fill();

      // Subtle rotation handle at prism center
      g.beginPath();
      g.arc(c.x, c.y, 4, 0, Math.PI * 2);
      g.fillStyle = dragging === 'prism' ? '#2c6ac9' : '#ffffff';
      g.fill();
      g.strokeStyle = '#888888';
      g.lineWidth = 1.2;
      g.stroke();

      // Clean drafting telemetry footer
      const footY = h - 26;
      const critDeg = Math.round((Math.asin(1 / mat.nBase) * 180) / Math.PI);
      g.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(`n = ${mat.nBase.toFixed(2)}  ·  θc = ${critDeg}°  ·  PRISM ${Math.round(prismAngleDeg)}°`, 20, footY);

      g.textAlign = 'right';
      g.fillStyle = hadTIR ? '#2c6ac9' : '#111111';
      g.fillText(hadTIR ? 'TRAPPED (TIR)' : `SPREAD Δθ ${spread.toFixed(1)}°`, w - 20, footY);

      g.restore();
    },
    onPointerDown(x, y) {
      const em = emitterPos();
      if (Math.hypot(x - em.x, y - em.y) <= 24) {
        dragging = 'emitter';
        return true;
      }
      const c = center();
      if (Math.hypot(x - c.x, y - c.y) <= prismRadius() * 0.92) {
        dragging = 'prism';
        prismDragStartAngle = Math.atan2(y - c.y, x - c.x);
        prismStartRot = prismAngleDeg;
        return true;
      }
      return false;
    },
    onPointerMove(x, y) {
      const c = center();
      if (dragging === 'emitter') {
        const ang = (Math.atan2(y - c.y, c.x - x) * 180) / Math.PI;
        beamAngleDeg = clamp(ang, -54, 54);
        return;
      }
      if (dragging === 'prism') {
        const cur = Math.atan2(y - c.y, x - c.x);
        const deltaDeg = ((cur - prismDragStartAngle) * 180) / Math.PI;
        prismAngleDeg = clamp(prismStartRot + deltaDeg, -75, 75);
        return;
      }
      const em = emitterPos();
      if (Math.hypot(x - em.x, y - em.y) <= 22) hoverTarget = 'emitter';
      else if (Math.hypot(x - c.x, y - c.y) <= prismRadius() * 0.85) hoverTarget = 'prism';
      else hoverTarget = 'none';
    },
    onPointerUp() {
      dragging = 'none';
    },
    setParam(name, value) {
      if (name === 'material' && (value === 'water' || value === 'glass' || value === 'diamond')) {
        materialKey = value;
        emitStatus();
      } else if (name === 'prismAngle') {
        prismAngleDeg = clamp(Number(value), -75, 75);
        emitStatus();
      }
    },
    triggerAction(action) {
      if (action === 'tirPreset') {
        materialKey = 'diamond';
        beamAngleDeg = 28;
        prismAngleDeg = -22;
        emitStatus();
      } else if (action === 'rainbowPreset') {
        materialKey = 'glass';
        beamAngleDeg = -14;
        prismAngleDeg = 0;
        emitStatus();
      }
    },
    getState() {
      return { material: materialKey, prismAngle: Math.round(prismAngleDeg) };
    },
    destroy() {},
  };
}
