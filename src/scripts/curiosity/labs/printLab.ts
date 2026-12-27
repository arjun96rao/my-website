import { LABS, clamp, lerp, type LabContext, type LabInstance } from '../types';

interface PrintedLayer {
  index: number;
  leftX: number;
  rightX: number;
  y: number;
  droop: number;
  droopVel: number;
  droopTarget: number;
  droopDelay: number;
  cool: number;
}

interface DropTestState {
  active: boolean;
  phase: 'fall' | 'impact' | 'settled';
  weightY: number;
  weightVy: number;
  flex: number;
  flexV: number;
  snapped: boolean;
  snapAngle: number;
  snapV: number;
  hitStopTimer: number;
  bedShakeTimer: number;
  crackProgress: number;
  resultText: string;
}

const TOTAL_LAYERS = 26;
const BASE_LAYERS = 8;

export function createPrintLab(): LabInstance {
  let ctxInfo: LabContext = {
    width: 600,
    height: 348,
    dpr: 1,
    reducedMotion: false,
    onCaptionChange: () => {},
    requestRender: () => {},
  };

  let overhangAngle = 35; // 0 to 70 degrees from vertical
  let infill = 25; // 10, 25, 50
  let supports = false;

  let layers: PrintedLayer[] = [];
  let currentLayer = 0;
  let nozzleProgress = 0;
  let nozzleDir = 1;
  let nozzleX = 200;
  let nozzleY = 200;
  let printDone = false;

  let draggingHandle = false;
  let hoverHandle = false;

  const drop: DropTestState = {
    active: false,
    phase: 'fall',
    weightY: 0,
    weightVy: 0,
    flex: 0,
    flexV: 0,
    snapped: false,
    snapAngle: 0,
    snapV: 0,
    hitStopTimer: 0,
    bedShakeTimer: 0,
    crackProgress: 0,
    resultText: '',
  };

  let bedY = 304;
  let bedLeft = 36;
  let bedRight = 564;
  let pillarLeft = 104;
  let pillarWidth = 54;
  let layerH = 6.5;

  function computeLayout() {
    const w = ctxInfo.width;
    const h = ctxInfo.height;
    bedY = Math.round(h - 30);
    bedLeft = Math.round(Math.max(18, w * 0.06));
    bedRight = Math.round(Math.min(w - 18, w * 0.94));
    layerH = clamp((h - 116) / TOTAL_LAYERS, 4.8, 7.6);
    pillarWidth = clamp(w * 0.11, 44, 64);
    pillarLeft = Math.round(bedLeft + (bedRight - bedLeft) * 0.15);
  }

  function layerBounds(layerIdx: number): { left: number; right: number; y: number } {
    const y = bedY - (layerIdx + 1) * layerH;
    const baseRight = pillarLeft + pillarWidth;
    if (layerIdx < BASE_LAYERS) {
      return { left: pillarLeft, right: baseRight, y };
    }
    const overSteps = layerIdx - BASE_LAYERS + 1;
    const rad = (overhangAngle * Math.PI) / 180;
    const maxReach = (bedRight - baseRight) * 0.76;
    const dx = Math.min(maxReach, overSteps * layerH * Math.tan(rad));
    const leftShift = Math.min(dx * 0.42, maxReach * 0.38);
    return {
      left: pillarLeft + leftShift,
      right: baseRight + dx,
      y,
    };
  }

  function structuralScore(): number {
    const overhangPenalty = supports ? 0 : Math.max(0, (overhangAngle - 45) * 2.2);
    const infillBonus = infill === 50 ? 22 : infill === 25 ? 8 : -24;
    return clamp(Math.round(82 + infillBonus - overhangPenalty), 8, 99);
  }

  function emitCaption() {
    if (drop.active && drop.phase !== 'fall' && drop.resultText) {
      ctxInfo.onCaptionChange(drop.resultText);
      return;
    }
    if (!supports && overhangAngle >= 56) {
      ctxInfo.onCaptionChange(
        `At ${overhangAngle}° with no supports, hot filament sags into thin air before it cools.`,
      );
    } else if (!supports && overhangAngle > 45) {
      ctxInfo.onCaptionChange(
        `Past 45° (${overhangAngle}°), each new perimeter overhangs too far and curls downward.`,
      );
    } else if (supports && overhangAngle > 45) {
      ctxInfo.onCaptionChange(
        `Breakaway supports catch the ${overhangAngle}° arch so layers bond cleanly at ${infill}% infill.`,
      );
    } else {
      ctxInfo.onCaptionChange(LABS[1].caption);
    }
  }

  function addLayer(idx: number, cooled = false) {
    const b = layerBounds(idx);
    const excess = supports || idx < BASE_LAYERS ? 0 : Math.max(0, overhangAngle - 45);
    const heightFactor =
      idx < BASE_LAYERS ? 0 : (idx - BASE_LAYERS + 1) / (TOTAL_LAYERS - BASE_LAYERS);
    const droopTarget = excess > 0 ? excess * 0.44 * (0.45 + heightFactor) : 0;
    const stagger = idx < BASE_LAYERS ? 0 : ((idx - BASE_LAYERS) % 4) * 0.025;

    layers.push({
      index: idx,
      leftX: b.left,
      rightX: b.right,
      y: b.y,
      droop: cooled ? droopTarget : 0,
      droopVel: 0,
      droopTarget,
      droopDelay: cooled ? 0 : stagger,
      cool: cooled ? 1 : 0,
    });
  }

  function resetPrint(instant = false, shouldEmit = true) {
    layers = [];
    currentLayer = 0;
    nozzleProgress = 0;
    nozzleDir = 1;
    printDone = false;
    drop.active = false;
    drop.phase = 'fall';
    drop.snapped = false;
    drop.flex = 0;
    drop.flexV = 0;
    drop.snapAngle = 0;
    drop.snapV = 0;
    drop.hitStopTimer = 0;
    drop.bedShakeTimer = 0;
    drop.crackProgress = 0;
    drop.resultText = '';

    if (instant || ctxInfo.reducedMotion) {
      for (let i = 0; i < TOTAL_LAYERS; i++) {
        addLayer(i, true);
      }
      currentLayer = TOTAL_LAYERS;
      printDone = true;
      const top = layerBounds(TOTAL_LAYERS - 1);
      nozzleX = Math.min(bedRight - 14, top.right + 18);
      nozzleY = Math.max(40, top.y - 24);
    } else {
      const b = layerBounds(0);
      nozzleX = b.left;
      nozzleY = b.y;
    }

    if (shouldEmit) emitCaption();
    ctxInfo.requestRender();
  }

  function triggerDropTest() {
    if (!printDone) {
      for (let i = layers.length; i < TOTAL_LAYERS; i++) {
        addLayer(i, true);
      }
      currentLayer = TOTAL_LAYERS;
      printDone = true;
    }
    const top = layerBounds(TOTAL_LAYERS - 1);
    const impactY = top.y - 12;
    const score = structuralScore();

    drop.active = true;
    drop.flex = 0;
    drop.flexV = 0;
    drop.hitStopTimer = 0;
    drop.bedShakeTimer = 0;
    drop.crackProgress = 0;
    nozzleX = bedLeft + 18;
    nozzleY = Math.max(40, top.y - 34);

    if (ctxInfo.reducedMotion) {
      drop.phase = 'settled';
      if (score < 58) {
        drop.snapped = true;
        drop.snapAngle = 0.62;
        drop.snapV = 0;
        drop.weightY = bedY - 12;
        drop.weightVy = 0;
        drop.crackProgress = 1;
        drop.resultText =
          !supports && overhangAngle > 48
            ? `Snapped under 500g: the ${overhangAngle}° overhang delaminated at the hinge.`
            : `Buckled under 500g: ${infill}% infill collapsed under load.`;
      } else {
        drop.snapped = false;
        drop.snapAngle = 0;
        drop.weightY = impactY;
        drop.weightVy = 0;
        drop.resultText = `Held solid under 500g at ${infill}% infill.`;
      }
      emitCaption();
      ctxInfo.requestRender();
      return;
    }

    drop.phase = 'fall';
    drop.weightY = Math.max(26, top.y - 68);
    drop.weightVy = 0;
    drop.snapped = false;
    drop.snapAngle = 0;
    drop.snapV = 0;
    drop.resultText = '';
    ctxInfo.requestRender();
  }

  function handlePoint(): { x: number; y: number } {
    const top = layerBounds(TOTAL_LAYERS - 1);
    return { x: top.right, y: top.y + layerH * 0.5 };
  }

  function angleFromPointer(x: number): number {
    const baseRight = pillarLeft + pillarWidth;
    const overH = (TOTAL_LAYERS - BASE_LAYERS) * layerH;
    const dx = Math.max(0, x - baseRight);
    const rad = Math.atan2(dx, overH);
    return Math.round(clamp((rad * 180) / Math.PI, 0, 70));
  }

  function cooledFilamentColor(cool: number): string {
    const t = clamp(cool, 0, 1);
    const r = Math.round(lerp(232, 196, t));
    const g = Math.round(lerp(130, 90, t));
    const b = Math.round(lerp(60, 40, t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function drawInfillPattern(g: CanvasRenderingContext2D) {
    if (layers.length < 3) return;
    g.save();
    g.beginPath();
    const first = layers[0];
    g.moveTo(first.leftX + 3, bedY);
    for (let i = 0; i < layers.length; i++) {
      g.lineTo(layers[i].leftX + 3, layers[i].y);
    }
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      g.lineTo(l.rightX - 3, l.y + l.droop * 0.35);
    }
    g.lineTo(first.rightX - 3, bedY);
    g.closePath();
    g.clip();

    const spacing = infill === 50 ? 9 : infill === 25 ? 16 : 28;
    const minX = pillarLeft - 10;
    const maxX = bedRight;
    const topY = bedY - TOTAL_LAYERS * layerH - 20;

    // Single batched infill stroke path
    g.strokeStyle = 'rgba(196, 90, 40, 0.28)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = minX - 180; x < maxX + 180; x += spacing) {
      g.moveTo(x, bedY);
      g.lineTo(x + 140, topY);
      g.moveTo(x, bedY);
      g.lineTo(x - 140, topY);
    }
    g.stroke();
    g.restore();
  }

  function drawProgressiveCrack(g: CanvasRenderingContext2D, hingeX: number, hingeY: number, progress: number) {
    if (progress <= 0) return;
    const pts = [
      { x: hingeX - 16, y: hingeY + 4 },
      { x: hingeX - 9, y: hingeY - 2 },
      { x: hingeX - 2, y: hingeY + 3 },
      { x: hingeX + 4, y: hingeY - 1 },
    ];
    const segs = pts.length - 1;
    const scaled = clamp(progress, 0, 1) * segs;

    g.strokeStyle = '#111111';
    g.lineWidth = 1.8;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < segs; i++) {
      if (scaled <= i) break;
      const t = clamp(scaled - i, 0, 1);
      g.lineTo(lerp(pts[i].x, pts[i + 1].x, t), lerp(pts[i].y, pts[i + 1].y, t));
    }
    g.stroke();
  }

  return {
    id: 'print',
    init(ctx) {
      ctxInfo = ctx;
      computeLayout();
      resetPrint(false, false);
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      computeLayout();
      for (const l of layers) {
        const b = layerBounds(l.index);
        l.leftX = b.left;
        l.rightX = b.right;
        l.y = b.y;
      }
      if (printDone && !drop.active) {
        const top = layerBounds(TOTAL_LAYERS - 1);
        nozzleX = Math.min(bedRight - 14, top.right + 18);
        nozzleY = Math.max(40, top.y - 24);
      }
    },
    setReducedMotion(reduced) {
      ctxInfo.reducedMotion = reduced;
      if (reduced) {
        if (!printDone) {
          resetPrint(true, false);
        } else {
          for (const l of layers) {
            l.cool = 1;
            l.droop = l.droopTarget;
            l.droopVel = 0;
            l.droopDelay = 0;
          }
        }
        if (drop.active && drop.phase !== 'settled') {
          triggerDropTest();
        }
      }
    },
    update(dt) {
      if (ctxInfo.reducedMotion) {
        return false;
      }

      let activeMotion = false;

      // Staggered spring overhang droop (k=120, c=9) + smooth cooling lerp
      for (const l of layers) {
        if (l.cool < 1) {
          l.cool = Math.min(1, l.cool + dt * 1.9);
          activeMotion = true;
        }
        if (l.droopTarget > 0 || Math.abs(l.droop) > 0.04 || Math.abs(l.droopVel) > 0.04) {
          if (l.droopDelay > 0) {
            l.droopDelay = Math.max(0, l.droopDelay - dt);
            activeMotion = true;
          } else {
            const acc = (l.droopTarget - l.droop) * 120 - 9 * l.droopVel;
            l.droopVel += acc * dt;
            l.droop += l.droopVel * dt;
            if (Math.abs(l.droop - l.droopTarget) < 0.04 && Math.abs(l.droopVel) < 0.04) {
              l.droop = l.droopTarget;
              l.droopVel = 0;
            } else {
              activeMotion = true;
            }
          }
        }
      }

      // Live printing gantry animation
      if (!printDone && !draggingHandle) {
        activeMotion = true;
        const speed = 4.8;
        nozzleProgress += dt * speed;
        const b = layerBounds(currentLayer);
        const t = clamp(nozzleProgress, 0, 1);
        const dirT = nozzleDir === 1 ? t : 1 - t;
        nozzleX = lerp(b.left, b.right, dirT);
        nozzleY = b.y;

        if (nozzleProgress >= 1) {
          addLayer(currentLayer, false);
          currentLayer++;
          nozzleProgress = 0;
          nozzleDir *= -1;
          if (currentLayer >= TOTAL_LAYERS) {
            printDone = true;
          }
        }
      } else if (printDone && !drop.active) {
        const top = layerBounds(TOTAL_LAYERS - 1);
        const parkX = Math.min(bedRight - 14, top.right + 18);
        const parkY = Math.max(40, top.y - 24);
        if (Math.hypot(nozzleX - parkX, nozzleY - parkY) > 0.4) {
          nozzleX = lerp(nozzleX, parkX, 1 - Math.exp(-dt * 7));
          nozzleY = lerp(nozzleY, parkY, 1 - Math.exp(-dt * 7));
          activeMotion = true;
        } else {
          nozzleX = parkX;
          nozzleY = parkY;
        }
      }

      // Calibrated 500g drop-test physics with 70ms hit-stop, 3px bed shake, 120ms progressive crack
      if (drop.active) {
        if (drop.bedShakeTimer > 0) {
          drop.bedShakeTimer = Math.max(0, drop.bedShakeTimer - dt);
          activeMotion = true;
        }

        if (drop.snapped && drop.crackProgress < 1 && drop.hitStopTimer <= 0) {
          drop.crackProgress = Math.min(1, drop.crackProgress + dt / 0.12);
          activeMotion = true;
        }

        if (drop.hitStopTimer > 0) {
          drop.hitStopTimer = Math.max(0, drop.hitStopTimer - dt);
          return true;
        }

        const top = layerBounds(TOTAL_LAYERS - 1);
        const impactY = top.y - 12;
        const score = structuralScore();

        if (drop.phase === 'fall') {
          activeMotion = true;
          drop.weightVy += 760 * dt;
          drop.weightY += drop.weightVy * dt;
          if (drop.weightY >= impactY) {
            drop.weightY = impactY;
            drop.phase = 'impact';
            drop.hitStopTimer = 0.07; // 70ms hit-stop on impact
            drop.bedShakeTimer = 0.22; // 3px bed shake
            if (score < 58) {
              drop.snapped = true;
              drop.snapV = 2.8;
              drop.weightVy = 120;
              drop.crackProgress = 0.05;
              drop.resultText =
                !supports && overhangAngle > 48
                  ? `Snapped under 500g: the ${overhangAngle}° overhang delaminated at the hinge.`
                  : `Buckled under 500g: ${infill}% infill collapsed under load.`;
            } else {
              drop.flexV = clamp(175 - score * 1.35, 24, 115);
              drop.weightVy = -drop.weightVy * 0.26;
              drop.resultText = `Held solid under 500g at ${infill}% infill.`;
            }
            emitCaption();
          }
        } else if (drop.phase === 'impact') {
          activeMotion = true;
          if (drop.snapped) {
            drop.snapAngle = Math.min(0.66, drop.snapAngle + drop.snapV * dt);
            drop.snapV += 2.2 * dt;
            drop.weightVy += 520 * dt;
            drop.weightY = Math.min(bedY - 12, drop.weightY + drop.weightVy * dt);
            if (drop.weightY >= bedY - 12) {
              drop.phase = 'settled';
            }
          } else {
            const springK = 240;
            const damp = 8.5;
            drop.flexV += -drop.flex * springK * dt;
            drop.flexV *= Math.exp(-damp * dt);
            drop.flex += drop.flexV * dt;
            drop.weightY = impactY + drop.flex;
            if (Math.abs(drop.flex) < 0.15 && Math.abs(drop.flexV) < 0.8) {
              drop.flex = 0;
              drop.weightY = impactY;
              drop.phase = 'settled';
            }
          }
        }
      }

      if (!supports && overhangAngle >= 54 && layers.length > BASE_LAYERS + 3) {
        activeMotion = true;
      }

      return activeMotion;
    },
    draw(g, time) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      // Batched drafting paper grid
      g.strokeStyle = '#f2f2f2';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = bedLeft; x <= bedRight; x += 24) {
        g.moveTo(x + 0.5, 20);
        g.lineTo(x + 0.5, bedY);
      }
      for (let y = bedY; y >= 20; y -= 24) {
        g.moveTo(bedLeft, y + 0.5);
        g.lineTo(bedRight, y + 0.5);
      }
      g.stroke();

      // 3px decaying-sine bed shake on drop impact
      let shakeX = 0;
      let shakeY = 0;
      if (drop.bedShakeTimer > 0 && !ctxInfo.reducedMotion) {
        const norm = drop.bedShakeTimer / 0.22;
        shakeX = Math.sin(drop.bedShakeTimer * 105) * 3 * norm * norm;
        shakeY = Math.cos(drop.bedShakeTimer * 88) * 2.2 * norm * norm;
      }

      g.save();
      g.translate(shakeX, shakeY);

      // Heated build plate + batched ruler ticks
      g.fillStyle = '#111111';
      g.fillRect(bedLeft, bedY, bedRight - bedLeft, 4);
      g.fillStyle = '#f0f0f0';
      g.fillRect(bedLeft + 4, bedY + 4, bedRight - bedLeft - 8, 5);
      g.strokeStyle = '#cccccc';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = bedLeft + 12; x <= bedRight - 12; x += 20) {
        g.moveTo(x, bedY + 4);
        g.lineTo(x, bedY + 9);
      }
      g.stroke();

      // Ghost CAD blueprint outline
      const b0 = layerBounds(0);
      const bMid = layerBounds(BASE_LAYERS - 1);
      const bTop = layerBounds(TOTAL_LAYERS - 1);
      g.save();
      g.setLineDash([3, 3]);
      g.strokeStyle = '#cccccc';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(b0.left, bedY);
      g.lineTo(bMid.left, bMid.y);
      g.lineTo(bTop.left, bTop.y);
      g.lineTo(bTop.right, bTop.y);
      g.lineTo(bMid.right, bMid.y);
      g.lineTo(b0.right, bedY);
      g.stroke();
      g.restore();

      // 45° reference guide line
      const hingeX = bMid.right;
      const hingeY = bMid.y;
      const refLen = (TOTAL_LAYERS - BASE_LAYERS) * layerH;
      g.save();
      g.setLineDash([2, 4]);
      g.strokeStyle =
        overhangAngle > 45 && !supports ? 'rgba(196, 90, 40, 0.5)' : 'rgba(106, 106, 106, 0.35)';
      g.beginPath();
      g.moveTo(hingeX, hingeY);
      g.lineTo(hingeX + refLen, hingeY - refLen);
      g.stroke();
      g.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('45°', hingeX + refLen * 0.56 + 4, hingeY - refLen * 0.56 + 8);
      g.restore();

      // Batched breakaway support pillars under the overhang
      if (supports && overhangAngle > 8 && layers.length > BASE_LAYERS) {
        g.save();
        g.strokeStyle = '#999999';
        g.lineWidth = 1;
        g.setLineDash([2, 2]);
        const spanStart = hingeX + 8;
        const spanEnd = bTop.right - 4;
        const printedMaxY = layers[layers.length - 1].y;
        g.beginPath();
        for (let sx = spanStart; sx <= spanEnd; sx += 14) {
          const ratio = clamp((sx - hingeX) / Math.max(1, bTop.right - hingeX), 0, 1);
          const roofY = lerp(hingeY, bTop.y, ratio);
          const topSupportY = Math.max(roofY + 2, printedMaxY);
          g.moveTo(sx, bedY);
          g.lineTo(sx, topSupportY);
        }
        g.stroke();
        g.restore();
      }

      // Draw printed object (with flex or fracture rotation during drop test)
      g.save();
      if (drop.active && (drop.flex !== 0 || drop.snapAngle > 0)) {
        const angle = drop.snapped ? drop.snapAngle : drop.flex * 0.0045;
        g.translate(hingeX, hingeY);
        g.rotate(angle);
        g.translate(-hingeX, -hingeY);
      }

      if (layers.length > 0) {
        g.fillStyle = 'rgba(196, 90, 40, 0.1)';
        for (const l of layers) {
          g.fillRect(l.leftX, l.y, l.rightX - l.leftX, layerH);
        }
        drawInfillPattern(g);
      }

      for (const l of layers) {
        const hasDroop = l.droop > 0.5;
        g.beginPath();
        g.moveTo(l.leftX, l.y + layerH * 0.5);
        if (hasDroop) {
          const midX = lerp(l.leftX, l.rightX, 0.68);
          g.lineTo(midX, l.y + layerH * 0.5);
          g.quadraticCurveTo(
            lerp(midX, l.rightX, 0.55),
            l.y + layerH * 0.5 + l.droop * 0.3,
            l.rightX,
            l.y + layerH * 0.5 + l.droop,
          );
        } else {
          g.lineTo(l.rightX, l.y + layerH * 0.5);
        }
        g.strokeStyle = cooledFilamentColor(l.cool);
        g.lineWidth = Math.max(2.2, layerH - 1.3);
        g.lineCap = 'round';
        g.stroke();

        g.strokeStyle = 'rgba(17, 17, 17, 0.12)';
        g.lineWidth = 0.6;
        g.stroke();

        if (!supports && overhangAngle >= 54 && l.index >= BASE_LAYERS + 3 && l.index % 3 === 0) {
          const hang = clamp((overhangAngle - 50) * 1.45, 6, 36);
          const sway = ctxInfo.reducedMotion ? 0 : Math.sin(time * 2.5 + l.index) * 2.5;
          g.beginPath();
          g.moveTo(l.rightX - 1, l.y + l.droop);
          g.bezierCurveTo(
            l.rightX + 8 + sway,
            l.y + l.droop + hang * 0.45,
            l.rightX - 9 - sway,
            l.y + l.droop + hang * 0.85,
            l.rightX + 4 + sway,
            Math.min(bedY - 2, l.y + l.droop + hang),
          );
          g.strokeStyle = '#c45a28';
          g.lineWidth = 1.4;
          g.stroke();
        }
      }

      if (drop.snapped) {
        drawProgressiveCrack(g, hingeX, hingeY, drop.crackProgress);
      }
      g.restore();

      // Drop-test weight
      if (drop.active) {
        const wx = bTop.right - 16;
        const wy = drop.weightY;
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#111111';
        g.lineWidth = 1.4;
        g.fillRect(wx - 19, wy - 16, 38, 18);
        g.strokeRect(wx - 19, wy - 16, 38, 18);
        g.beginPath();
        g.arc(wx, wy - 18, 4, Math.PI, 0);
        g.stroke();
        g.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.fillStyle = '#111111';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('500g', wx, wy - 6.5, 34);
      }

      g.restore(); // end bed shake

      // Horizontal X-gantry rail & hotend nozzle
      const gantryY = Math.max(18, nozzleY - 24);
      g.strokeStyle = '#dddddd';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(bedLeft, gantryY);
      g.lineTo(bedRight, gantryY);
      g.stroke();

      g.fillStyle = '#111111';
      g.fillRect(nozzleX - 11, gantryY - 6, 22, 12);
      g.fillStyle = '#6a6a6a';
      g.fillRect(nozzleX - 7, nozzleY - 14, 14, 7);
      g.beginPath();
      g.moveTo(nozzleX - 5, nozzleY - 7);
      g.lineTo(nozzleX + 5, nozzleY - 7);
      g.lineTo(nozzleX + 1.5, nozzleY);
      g.lineTo(nozzleX - 1.5, nozzleY);
      g.closePath();
      g.fillStyle = '#c45a28';
      g.fill();
      g.strokeStyle = '#111111';
      g.lineWidth = 0.8;
      g.stroke();

      if (!printDone && !draggingHandle) {
        g.beginPath();
        g.arc(nozzleX, nozzleY + 1, 3.2, 0, Math.PI * 2);
        g.fillStyle = 'rgba(232, 130, 60, 0.6)';
        g.fill();
      }

      // Interactive draggable overhang angle handle
      const hPt = handlePoint();
      g.beginPath();
      g.arc(hPt.x, hPt.y, draggingHandle ? 9 : hoverHandle ? 8 : 7, 0, Math.PI * 2);
      g.fillStyle = draggingHandle ? '#111111' : '#ffffff';
      g.fill();
      g.strokeStyle = overhangAngle > 45 && !supports ? '#c45a28' : '#111111';
      g.lineWidth = 1.8;
      g.stroke();

      g.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = overhangAngle > 45 && !supports ? '#c45a28' : '#111111';
      const labelX = Math.min(bedRight - 34, hPt.x + 12);
      g.fillText(`${overhangAngle}°`, labelX, hPt.y, 34);

      g.restore();
    },
    onPointerDown(x, y) {
      const hPt = handlePoint();
      const dx = x - hPt.x;
      const dy = y - hPt.y;
      if (dx * dx + dy * dy <= 26 * 26) {
        draggingHandle = true;
        return true;
      }
      const bTop = layerBounds(TOTAL_LAYERS - 1);
      if (printDone && x >= pillarLeft && x <= bTop.right + 12 && y >= bTop.y - 10 && y <= bedY) {
        triggerDropTest();
        return true;
      }
      return false;
    },
    onPointerMove(x, y) {
      if (draggingHandle) {
        const nextAngle = angleFromPointer(x);
        if (nextAngle !== overhangAngle) {
          overhangAngle = nextAngle;
          resetPrint(true, true);
        }
        return;
      }
      const hPt = handlePoint();
      const dx = x - hPt.x;
      const dy = y - hPt.y;
      const nextHover = dx * dx + dy * dy <= 24 * 24;
      if (nextHover !== hoverHandle) {
        hoverHandle = nextHover;
        ctxInfo.requestRender();
      }
    },
    onPointerUp() {
      if (draggingHandle) {
        draggingHandle = false;
        resetPrint(false, true);
      }
    },
    setParam(name, value) {
      if (name === 'angle') {
        overhangAngle = clamp(Math.round(Number(value)), 0, 70);
        resetPrint(false, true);
      } else if (name === 'infill') {
        infill = Number(value);
        resetPrint(false, true);
      } else if (name === 'supports') {
        supports = Boolean(value);
        resetPrint(false, true);
      }
    },
    triggerAction(action) {
      if (action === 'drop') triggerDropTest();
    },
    getState() {
      return { angle: overhangAngle, infill, supports };
    },
    destroy() {
      layers = [];
    },
  };
}
