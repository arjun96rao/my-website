import { clamp, lerp, type LabContext, type LabInstance } from '../types';

interface PrintedLayer {
  index: number;
  leftX: number;
  rightX: number;
  y: number;
  droop: number;
  droopTarget: number;
  cool: number;
  spaghettiSeed: number;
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
  resultText: string;
}

const TOTAL_LAYERS = 26;
const BASE_LAYERS = 8;

export function createPrintLab(): LabInstance {
  let ctxInfo: LabContext = {
    width: 600,
    height: 360,
    dpr: 1,
    reducedMotion: false,
    onStatusChange: () => {},
  };

  let overhangAngle = 35; // 0 to 72 degrees from vertical
  let infill = 25; // 10, 25, 50
  let supports = false;

  let layers: PrintedLayer[] = [];
  let currentLayer = 0;
  let nozzleProgress = 0; // 0..1 across current layer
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
    resultText: '',
  };

  // Layout geometry
  let bedY = 286;
  let bedLeft = 40;
  let bedRight = 560;
  let pillarLeft = 110;
  let pillarWidth = 54;
  let layerH = 6.2;

  function computeLayout() {
    const w = ctxInfo.width;
    const h = ctxInfo.height;
    bedY = Math.round(h - 56);
    bedLeft = Math.round(Math.max(24, w * 0.08));
    bedRight = Math.round(Math.min(w - 24, w * 0.92));
    layerH = clamp((h - 140) / TOTAL_LAYERS, 4.6, 7.2);
    pillarWidth = clamp(w * 0.11, 44, 64);
    pillarLeft = Math.round(bedLeft + (bedRight - bedLeft) * 0.16);
  }

  function layerBounds(layerIdx: number): { left: number; right: number; y: number } {
    const y = bedY - (layerIdx + 1) * layerH;
    const baseRight = pillarLeft + pillarWidth;
    if (layerIdx < BASE_LAYERS) {
      return { left: pillarLeft, right: baseRight, y };
    }
    const overSteps = layerIdx - BASE_LAYERS + 1;
    const rad = (overhangAngle * Math.PI) / 180;
    const maxReach = (bedRight - baseRight) * 0.78;
    const dx = Math.min(maxReach, overSteps * layerH * Math.tan(rad));
    // Keep wall thickness consistent so overhang extends right cleanly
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

  function emitStatus() {
    if (drop.active && drop.phase !== 'fall' && drop.resultText) {
      ctxInfo.onStatusChange(drop.resultText, drop.snapped ? '#b83232' : '#2e7d36');
      return;
    }
    const score = structuralScore();
    if (!supports && overhangAngle >= 56) {
      ctxInfo.onStatusChange(`Overhang ${overhangAngle}° without supports: filament droops`, '#b83232');
    } else if (!supports && overhangAngle > 45) {
      ctxInfo.onStatusChange(`Overhang ${overhangAngle}°: curling edge past 45° limit`, '#c97a16');
    } else if (supports && overhangAngle > 45) {
      ctxInfo.onStatusChange(`Supported ${overhangAngle}° arch · ${infill}% infill · strength ${score}%`, '#2c6ac9');
    } else {
      ctxInfo.onStatusChange(`Clean print ${overhangAngle}° · ${infill}% infill · strength ${score}%`, '#d46224');
    }
  }

  function resetPrint(instant = false) {
    layers = [];
    currentLayer = 0;
    nozzleProgress = 0;
    nozzleDir = 1;
    printDone = false;
    drop.active = false;
    drop.snapped = false;
    drop.flex = 0;
    drop.flexV = 0;
    drop.snapAngle = 0;
    drop.snapV = 0;
    drop.resultText = '';

    if (instant || ctxInfo.reducedMotion) {
      for (let i = 0; i < TOTAL_LAYERS; i++) {
        addLayer(i, true);
      }
      currentLayer = TOTAL_LAYERS;
      printDone = true;
      const top = layerBounds(TOTAL_LAYERS - 1);
      nozzleX = top.right + 14;
      nozzleY = top.y - 26;
    } else {
      const b = layerBounds(0);
      nozzleX = b.left;
      nozzleY = b.y;
    }
    emitStatus();
  }

  function addLayer(idx: number, cooled = false) {
    const b = layerBounds(idx);
    const excess = supports || idx < BASE_LAYERS ? 0 : Math.max(0, overhangAngle - 45);
    const heightFactor = idx < BASE_LAYERS ? 0 : (idx - BASE_LAYERS + 1) / (TOTAL_LAYERS - BASE_LAYERS);
    const droopTarget = excess > 0 ? excess * 0.42 * (0.45 + heightFactor) : 0;
    layers.push({
      index: idx,
      leftX: b.left,
      rightX: b.right,
      y: b.y,
      droop: cooled ? droopTarget : 0,
      droopTarget,
      cool: cooled ? 1 : 0,
      spaghettiSeed: Math.sin(idx * 12.9898) * 43758.5453 % 1,
    });
  }

  function triggerDropTest() {
    if (!printDone) {
      // Complete remaining layers quickly so the test weight lands on the finished part
      for (let i = layers.length; i < TOTAL_LAYERS; i++) {
        addLayer(i, true);
      }
      currentLayer = TOTAL_LAYERS;
      printDone = true;
    }
    const top = layerBounds(TOTAL_LAYERS - 1);
    drop.active = true;
    drop.phase = 'fall';
    drop.weightY = Math.max(30, top.y - 68);
    drop.weightVy = 0;
    drop.flex = 0;
    drop.flexV = 0;
    drop.snapped = false;
    drop.snapAngle = 0;
    drop.snapV = 0;
    drop.resultText = '';
    nozzleX = bedLeft + 18;
    nozzleY = Math.max(46, top.y - 36);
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

  function drawInfillPattern(g: CanvasRenderingContext2D) {
    if (layers.length < 3) return;
    g.save();
    // Clip to solid body polygon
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
    g.strokeStyle = 'rgba(212, 98, 36, 0.28)';
    g.lineWidth = 1;
    const minX = pillarLeft - 10;
    const maxX = bedRight;
    const topY = bedY - TOTAL_LAYERS * layerH - 20;

    for (let x = minX - 180; x < maxX + 180; x += spacing) {
      g.beginPath();
      g.moveTo(x, bedY);
      g.lineTo(x + 140, topY);
      g.stroke();

      g.beginPath();
      g.moveTo(x, bedY);
      g.lineTo(x - 140, topY);
      g.stroke();
    }
    g.restore();
  }

  return {
    id: 'print',
    init(ctx) {
      ctxInfo = ctx;
      computeLayout();
      resetPrint(false);
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      computeLayout();
      // Remap layer coordinates on resize
      for (const l of layers) {
        const b = layerBounds(l.index);
        l.leftX = b.left;
        l.rightX = b.right;
        l.y = b.y;
      }
      if (printDone) {
        const top = layerBounds(TOTAL_LAYERS - 1);
        nozzleX = top.right + 12;
        nozzleY = top.y - 24;
      }
      emitStatus();
    },
    update(dt) {
      // Animate layer cooling & gravity sag
      for (const l of layers) {
        l.cool = Math.min(1, l.cool + dt * 2.4);
        if (l.droop < l.droopTarget) {
          l.droop = Math.min(l.droopTarget, l.droop + dt * 26);
        }
      }

      // Live printing gantry animation
      if (!printDone && !draggingHandle) {
        const speed = 4.6; // layers per second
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
            emitStatus();
          }
        }
      } else if (printDone && !drop.active) {
        // Park nozzle cleanly up and out of the way
        const top = layerBounds(TOTAL_LAYERS - 1);
        nozzleX = lerp(nozzleX, Math.min(bedRight - 14, top.right + 22), 1 - Math.exp(-dt * 6));
        nozzleY = lerp(nozzleY, Math.max(46, top.y - 28), 1 - Math.exp(-dt * 6));
      }

      // Calibrated brass weight drop-test physics
      if (drop.active) {
        const top = layerBounds(TOTAL_LAYERS - 1);
        const impactY = top.y - 12;
        const score = structuralScore();

        if (drop.phase === 'fall') {
          drop.weightVy += 740 * dt;
          drop.weightY += drop.weightVy * dt;
          if (drop.weightY >= impactY) {
            drop.weightY = impactY;
            drop.phase = 'impact';
            if (score < 58) {
              drop.snapped = true;
              drop.snapV = 2.8;
              drop.weightVy = 120;
              drop.resultText = !supports && overhangAngle > 48
                ? `Snapped: ${overhangAngle}° overhang delaminated under load`
                : `Buckled: ${infill}% infill collapsed under load`;
            } else {
              drop.flexV = clamp(180 - score * 1.4, 24, 120);
              drop.weightVy = -drop.weightVy * 0.28;
              drop.resultText = `Held solid: ${score}% structural integrity`;
            }
            emitStatus();
          }
        } else if (drop.phase === 'impact') {
          if (drop.snapped) {
            drop.snapAngle = Math.min(0.68, drop.snapAngle + drop.snapV * dt);
            drop.snapV += 2.2 * dt;
            drop.weightVy += 520 * dt;
            drop.weightY = Math.min(bedY - 12, drop.weightY + drop.weightVy * dt);
            if (drop.weightY >= bedY - 12) {
              drop.phase = 'settled';
            }
          } else {
            // Damped elastic spring bounce on strong cantilever
            const springK = 240;
            const damp = 8.5;
            drop.flexV += (-drop.flex * springK) * dt;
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
    },
    draw(g, time) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      // Subtle drafting paper grid
      g.strokeStyle = '#f3f3f3';
      g.lineWidth = 1;
      for (let x = bedLeft; x <= bedRight; x += 24) {
        g.beginPath();
        g.moveTo(x + 0.5, 24);
        g.lineTo(x + 0.5, bedY);
        g.stroke();
      }
      for (let y = bedY; y >= 24; y -= 24) {
        g.beginPath();
        g.moveTo(bedLeft, y + 0.5);
        g.lineTo(bedRight, y + 0.5);
        g.stroke();
      }

      // Heated build plate
      g.fillStyle = '#111111';
      g.fillRect(bedLeft, bedY, bedRight - bedLeft, 4);
      g.fillStyle = '#f0f0f0';
      g.fillRect(bedLeft + 4, bedY + 4, bedRight - bedLeft - 8, 5);
      // Millimeter ruler ticks on bed
      g.strokeStyle = '#cccccc';
      g.lineWidth = 1;
      for (let x = bedLeft + 12; x <= bedRight - 12; x += 20) {
        g.beginPath();
        g.moveTo(x, bedY + 4);
        g.lineTo(x, bedY + 9);
        g.stroke();
      }

      // Ghost CAD blueprint outline of target geometry
      const b0 = layerBounds(0);
      const bMid = layerBounds(BASE_LAYERS - 1);
      const bTop = layerBounds(TOTAL_LAYERS - 1);
      g.save();
      g.setLineDash([3, 3]);
      g.strokeStyle = '#c8c8c8';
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

      // 45° reference guide line from overhang hinge
      const hingeX = bMid.right;
      const hingeY = bMid.y;
      const refLen = (TOTAL_LAYERS - BASE_LAYERS) * layerH;
      g.save();
      g.setLineDash([2, 4]);
      g.strokeStyle = overhangAngle > 45 && !supports ? 'rgba(184, 50, 50, 0.45)' : 'rgba(106, 106, 106, 0.35)';
      g.beginPath();
      g.moveTo(hingeX, hingeY);
      g.lineTo(hingeX + refLen, hingeY - refLen);
      g.stroke();
      g.font = '500 9.5px ui-monospace, monospace';
      g.fillStyle = '#888888';
      g.fillText('45°', hingeX + refLen * 0.56 + 4, hingeY - refLen * 0.56 + 8);
      g.restore();

      // Optional breakaway support pillars under the overhang
      if (supports && overhangAngle > 8) {
        g.save();
        g.strokeStyle = '#9aa8b8';
        g.lineWidth = 1;
        g.setLineDash([2, 2]);
        const spanStart = hingeX + 8;
        const spanEnd = bTop.right - 4;
        for (let sx = spanStart; sx <= spanEnd; sx += 14) {
          // Find layer height above this x
          const ratio = clamp((sx - hingeX) / Math.max(1, bTop.right - hingeX), 0, 1);
          const roofY = lerp(hingeY, bTop.y, ratio);
          if (layers.length > BASE_LAYERS) {
            const printedMaxY = layers[layers.length - 1].y;
            const topSupportY = Math.max(roofY + 2, printedMaxY);
            g.beginPath();
            g.moveTo(sx, bedY);
            g.lineTo(sx, topSupportY);
            g.stroke();
          }
        }
        g.restore();
      }

      // Draw printed object (with flex or fracture rotation during drop test)
      g.save();
      if (drop.active && (drop.flex !== 0 || drop.snapAngle > 0)) {
        const pivotX = hingeX;
        const pivotY = hingeY;
        const angle = drop.snapped ? drop.snapAngle : drop.flex * 0.0045;
        g.translate(pivotX, pivotY);
        g.rotate(angle);
        g.translate(-pivotX, -pivotY);
      }

      // Soft warm body fill + internal infill pattern
      if (layers.length > 0) {
        g.fillStyle = 'rgba(212, 98, 36, 0.11)';
        for (const l of layers) {
          g.fillRect(l.leftX, l.y, l.rightX - l.leftX, layerH);
        }
        drawInfillPattern(g);
      }

      // Individual extruded filament layers
      for (const l of layers) {
        const hot = 1 - l.cool;
        const strokeColor = hot > 0.25 ? '#f27824' : '#d46224';
        const hasDroop = l.droop > 0.6;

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
        g.strokeStyle = strokeColor;
        g.lineWidth = Math.max(2.2, layerH - 1.3);
        g.lineCap = 'round';
        g.stroke();

        // Crisp hairline layer seam
        g.strokeStyle = 'rgba(17, 17, 17, 0.14)';
        g.lineWidth = 0.6;
        g.stroke();

        // Loose curling filament spaghetti when way over 52° without supports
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
          g.strokeStyle = '#d46224';
          g.lineWidth = 1.4;
          g.stroke();
        }
      }

      // Fracture crack flash when snapped
      if (drop.snapped) {
        g.strokeStyle = '#111111';
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(hingeX - 16, hingeY + 4);
        g.lineTo(hingeX - 6, hingeY - 3);
        g.lineTo(hingeX + 3, hingeY + 2);
        g.stroke();
      }
      g.restore();

      // Horizontal printer X-gantry rail & brass hotend nozzle
      const gantryY = Math.max(22, nozzleY - 26);
      g.strokeStyle = '#d6d6d6';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(bedLeft, gantryY);
      g.lineTo(bedRight, gantryY);
      g.stroke();

      // Carriage block
      g.fillStyle = '#111111';
      g.fillRect(nozzleX - 11, gantryY - 6, 22, 12);
      // Heater block
      g.fillStyle = '#8d8d8d';
      g.fillRect(nozzleX - 7, nozzleY - 14, 14, 7);
      // Brass nozzle cone
      g.beginPath();
      g.moveTo(nozzleX - 5, nozzleY - 7);
      g.lineTo(nozzleX + 5, nozzleY - 7);
      g.lineTo(nozzleX + 1.5, nozzleY);
      g.lineTo(nozzleX - 1.5, nozzleY);
      g.closePath();
      g.fillStyle = '#c49a3a';
      g.fill();
      g.strokeStyle = '#111111';
      g.lineWidth = 0.8;
      g.stroke();

      // Molten bead glow while actively extruding
      if (!printDone && !draggingHandle) {
        g.beginPath();
        g.arc(nozzleX, nozzleY + 1, 3.2, 0, Math.PI * 2);
        g.fillStyle = 'rgba(242, 120, 36, 0.55)';
        g.fill();
      }

      // Calibrated brass drop-test weight
      if (drop.active) {
        const wx = bTop.right - 14;
        const wy = drop.weightY;
        g.fillStyle = '#c49a3a';
        g.strokeStyle = '#111111';
        g.lineWidth = 1.3;
        g.fillRect(wx - 11, wy - 14, 22, 16);
        g.strokeRect(wx - 11, wy - 14, 22, 16);
        // Handle loop
        g.beginPath();
        g.arc(wx, wy - 16, 4, Math.PI, 0);
        g.stroke();
        g.font = '700 8.5px ui-monospace, monospace';
        g.fillStyle = '#111111';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('500g', wx, wy - 5.5);
      }

      // Interactive draggable overhang angle handle
      const hPt = handlePoint();
      g.beginPath();
      g.arc(hPt.x, hPt.y, draggingHandle ? 8.5 : hoverHandle ? 7.5 : 6.5, 0, Math.PI * 2);
      g.fillStyle = draggingHandle ? '#111111' : '#ffffff';
      g.fill();
      g.strokeStyle = overhangAngle > 45 && !supports ? '#b83232' : '#111111';
      g.lineWidth = 1.8;
      g.stroke();

      // Angle callout next to handle
      g.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = overhangAngle > 45 && !supports ? '#b83232' : '#111111';
      const labelX = Math.min(bedRight - 36, hPt.x + 12);
      g.fillText(`${overhangAngle}°`, labelX, hPt.y);

      // Clean bottom telemetry bar
      const footY = bedY + 22;
      g.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillStyle = '#6a6a6a';
      const estMins = Math.round(18 + infill * 0.45 + (supports ? 12 : 0) + overhangAngle * 0.12);
      g.fillText(`INFILL ${infill}%  ·  EST ${estMins}m`, bedLeft, footY);

      g.textAlign = 'right';
      const score = structuralScore();
      g.fillStyle = score < 58 ? '#b83232' : '#111111';
      g.fillText(`INTEGRITY ${score}%`, bedRight, footY);

      g.restore();
    },
    onPointerDown(x, y) {
      const hPt = handlePoint();
      const dx = x - hPt.x;
      const dy = y - hPt.y;
      if (dx * dx + dy * dy <= 24 * 24) {
        draggingHandle = true;
        return true;
      }
      // Clicking directly on the printed part triggers the drop test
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
          resetPrint(true);
        }
        return;
      }
      const hPt = handlePoint();
      const dx = x - hPt.x;
      const dy = y - hPt.y;
      hoverHandle = dx * dx + dy * dy <= 22 * 22;
    },
    onPointerUp() {
      if (draggingHandle) {
        draggingHandle = false;
        resetPrint(false);
      }
    },
    setParam(name, value) {
      if (name === 'angle') {
        overhangAngle = clamp(Math.round(Number(value)), 0, 70);
        resetPrint(false);
      } else if (name === 'infill') {
        infill = Number(value);
        resetPrint(false);
      } else if (name === 'supports') {
        supports = Boolean(value);
        resetPrint(false);
      }
    },
    triggerAction(action) {
      if (action === 'drop') triggerDropTest();
      if (action === 'reprint') resetPrint(false);
    },
    getState() {
      return { angle: overhangAngle, infill, supports };
    },
    destroy() {
      layers = [];
    },
  };
}
