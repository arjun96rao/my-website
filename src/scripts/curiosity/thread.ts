import { LABS, clamp, lerp } from './types';

export interface ThreadController {
  setActive(index: number, impulse?: number): void;
  setReducedMotion(reduced: boolean): void;
  resize(): void;
  /** Advance spring-wave simulation. Returns true if another frame is needed. */
  step(dt: number): boolean;
  draw(): void;
  destroy(): void;
}

interface RopeNode {
  x: number;
  y: number;
  vy: number;
}

export function createThread(
  canvas: HTMLCanvasElement,
  onSelect: (index: number) => void,
  onWake: () => void,
  initialReducedMotion: boolean,
): ThreadController {
  const ctx = canvas.getContext('2d')!;
  const SEGMENTS = 36;
  const nodes: RopeNode[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    nodes.push({ x: 0, y: 0, vy: 0 });
  }

  let reducedMotion = initialReducedMotion;
  let width = 600;
  let height = 104;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cachedRect: DOMRect | null = null;

  let activeIndex = 0;
  let displayProgress = 0;
  let targetProgress = 0;

  let draggingTab = false;
  let draggingString = false;
  let dragX = 0;
  let stringDragY = 0;

  // Pull ring spring recoil (k=380, c=14 -> overshoots ~6px on release)
  let pullDelta = 0;
  let pullVel = 0;
  let tabSnapFlash = 0;

  // Traveling wave pulse between old and new knot
  let pulseActive = false;
  let pulseFromX = 0;
  let pulseToX = 0;
  let pulseT = 1;
  let pulseLastIdx = -1;

  let hoveredKnot = -1;
  let hoveredTab = false;

  const padLeft = 28;
  const tabZoneRight = 56;
  const baseY = 26;
  const ringRestOffset = 26;

  function restY(i: number): number {
    const t = i / SEGMENTS;
    return baseY + Math.sin(t * Math.PI) * 3.5;
  }

  function knotX(i: number): number {
    const usable = Math.max(120, width - padLeft - tabZoneRight - 24);
    return padLeft + (usable * i) / (LABS.length - 1);
  }

  function tabAnchorX(): number {
    return width - 26;
  }

  function layoutNodes() {
    const startX = padLeft;
    const endX = tabAnchorX();
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS;
      nodes[i].x = lerp(startX, endX, t);
      nodes[i].y = restY(i);
      nodes[i].vy = 0;
    }
  }

  function refreshRect() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width >= 10) cachedRect = rect;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10) return;
    cachedRect = rect;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    layoutNodes();
    draw();
  }

  function pluckInternal(x: number, strength = 210) {
    if (reducedMotion) return;
    const startX = padLeft;
    const endX = tabAnchorX();
    const norm = clamp((x - startX) / Math.max(1, endX - startX), 0.04, 0.96);
    const centerIdx = Math.round(norm * SEGMENTS);
    for (let i = 1; i < SEGMENTS; i++) {
      const dist = Math.abs(i - centerIdx);
      if (dist < 7) {
        const falloff = Math.cos((dist / 7) * (Math.PI / 2));
        nodes[i].vy += strength * falloff;
      }
    }
    onWake();
  }

  function setActive(index: number, impulse = 185) {
    const prevIdx = activeIndex;
    activeIndex = ((index % LABS.length) + LABS.length) % LABS.length;
    targetProgress = activeIndex / (LABS.length - 1);

    if (reducedMotion) {
      displayProgress = targetProgress;
      pulseActive = false;
      layoutNodes();
    } else {
      if (prevIdx !== activeIndex) {
        pulseFromX = knotX(prevIdx);
        pulseToX = knotX(activeIndex);
        pulseT = 0;
        pulseLastIdx = -1;
        pulseActive = true;
      }
      pluckInternal(knotX(activeIndex), impulse);
    }
    onWake();
  }

  function setReducedMotion(reduced: boolean) {
    reducedMotion = reduced;
    if (reduced) {
      displayProgress = targetProgress;
      pullDelta = 0;
      pullVel = 0;
      tabSnapFlash = 0;
      pulseActive = false;
      layoutNodes();
    }
    onWake();
  }

  function getPoint(e: PointerEvent) {
    const rect = cachedRect ?? canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function hitTestKnot(x: number, y: number): number {
    for (let i = 0; i < LABS.length; i++) {
      const kx = knotX(i);
      const dx = x - kx;
      const dy = y - baseY;
      if (dx * dx + dy * dy <= 24 * 24) return i;
    }
    return -1;
  }

  function hitTestTab(x: number, y: number): boolean {
    const tx = tabAnchorX();
    const ty = baseY + ringRestOffset + pullDelta;
    return Math.abs(x - tx) <= 24 && Math.abs(y - ty) <= 24;
  }

  function safeReleaseCapture(pointerId: number) {
    try {
      if (canvas.hasPointerCapture(pointerId)) {
        canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if pointer capture was already released
    }
  }

  function onPointerEnter() {
    refreshRect();
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    refreshRect();
    const pt = getPoint(e);

    if (hitTestTab(pt.x, pt.y)) {
      draggingTab = true;
      pullVel = 0;
      dragX = pt.x;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      canvas.style.cursor = 'grabbing';
      onWake();
      return;
    }

    const k = hitTestKnot(pt.x, pt.y);
    if (k !== -1) {
      if (k !== activeIndex) {
        setActive(k, 195);
        onSelect(k);
      } else {
        pluckInternal(knotX(k), 170);
      }
      return;
    }

    if (Math.abs(pt.y - baseY) < 22 && pt.x >= padLeft && pt.x <= tabAnchorX()) {
      draggingString = true;
      dragX = pt.x;
      stringDragY = clamp(pt.y, baseY - 20, baseY + 24);
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      canvas.style.cursor = 'grabbing';
      onWake();
    }
  }

  function onPointerMove(e: PointerEvent) {
    const pt = getPoint(e);
    if (draggingTab) {
      pullDelta = clamp(pt.y - (baseY + ringRestOffset), 0, 28);
      dragX = pt.x;
      if (!reducedMotion) {
        for (let i = Math.floor(SEGMENTS * 0.65); i <= SEGMENTS; i++) {
          const factor = (i - SEGMENTS * 0.65) / (SEGMENTS * 0.35);
          nodes[i].y = lerp(nodes[i].y, restY(i) + pullDelta * 0.48 * factor, 0.45);
        }
      }
      onWake();
      return;
    }

    if (draggingString) {
      dragX = pt.x;
      stringDragY = clamp(pt.y, baseY - 20, baseY + 24);
      const startX = padLeft;
      const endX = tabAnchorX();
      const idx = clamp(
        Math.round(((dragX - startX) / Math.max(1, endX - startX)) * SEGMENTS),
        1,
        SEGMENTS - 1,
      );
      nodes[idx].y = stringDragY;
      nodes[idx].vy = 0;
      onWake();
      return;
    }

    const nextHoverTab = hitTestTab(pt.x, pt.y);
    const nextHoverKnot = nextHoverTab ? -1 : hitTestKnot(pt.x, pt.y);
    if (nextHoverTab !== hoveredTab || nextHoverKnot !== hoveredKnot) {
      hoveredTab = nextHoverTab;
      hoveredKnot = nextHoverKnot;
      onWake();
    }

    if (hoveredTab) {
      canvas.style.cursor = 'grab';
    } else if (hoveredKnot !== -1) {
      canvas.style.cursor = 'pointer';
    } else if (Math.abs(pt.y - baseY) < 16 && pt.x >= padLeft && pt.x <= tabAnchorX()) {
      canvas.style.cursor = 'grab';
    } else {
      canvas.style.cursor = 'default';
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (draggingTab) {
      const pulled = pullDelta;
      draggingTab = false;
      safeReleaseCapture(e.pointerId);
      canvas.style.cursor = 'grab';

      if (reducedMotion) {
        pullDelta = 0;
        pullVel = 0;
      } else {
        // Spring recoil from pulled distance (or crisp impulse on tap) so ring overshoots ~6px
        if (pulled < 10) {
          pullDelta = Math.max(pulled, 8);
          pullVel = -160;
        } else {
          pullVel = -65;
        }
        pluckInternal(tabAnchorX() - 10, -230);
      }

      tabSnapFlash = reducedMotion ? 0 : 0.9;
      const next = (activeIndex + 1) % LABS.length;
      setActive(next, -220);
      onSelect(next);
      return;
    }

    if (draggingString) {
      draggingString = false;
      safeReleaseCapture(e.pointerId);
      canvas.style.cursor = 'default';
      pluckInternal(dragX, (baseY - stringDragY) * 14);
    }
  }

  function onPointerCancel(e: PointerEvent) {
    if (draggingTab) {
      draggingTab = false;
      safeReleaseCapture(e.pointerId);
      canvas.style.cursor = 'default';
      if (reducedMotion) {
        pullDelta = 0;
        pullVel = 0;
      } else {
        pullVel = 0;
      }
      onWake();
    }
    if (draggingString) {
      draggingString = false;
      safeReleaseCapture(e.pointerId);
      canvas.style.cursor = 'default';
      onWake();
    }
  }

  function onPointerLeave() {
    if (!draggingTab && !draggingString) {
      if (hoveredKnot !== -1 || hoveredTab) {
        hoveredKnot = -1;
        hoveredTab = false;
        onWake();
      }
      canvas.style.cursor = 'default';
    }
  }

  function step(dt: number): boolean {
    const startX = padLeft;
    const endX = tabAnchorX();

    if (reducedMotion) {
      displayProgress = targetProgress;
      pullDelta = 0;
      pullVel = 0;
      tabSnapFlash = 0;
      pulseActive = false;
      layoutNodes();
      return false;
    }

    displayProgress = lerp(displayProgress, targetProgress, 1 - Math.exp(-dt * 12));
    tabSnapFlash = Math.max(0, tabSnapFlash - dt * 3.5);

    // Pull-ring spring recoil (k=380, c=14)
    if (!draggingTab && (Math.abs(pullDelta) >= 0.05 || Math.abs(pullVel) >= 0.05)) {
      const k = 380;
      const c = 14;
      const acc = -k * pullDelta - c * pullVel;
      pullVel += acc * dt;
      pullDelta += pullVel * dt;
      if (Math.abs(pullDelta) < 0.05 && Math.abs(pullVel) < 0.05) {
        pullDelta = 0;
        pullVel = 0;
      }
    }

    // Traveling wave pulse between old knot and new knot
    if (pulseActive) {
      pulseT += dt / 0.26;
      if (pulseT >= 1) {
        pulseT = 1;
        pulseActive = false;
      } else {
        const eased = 1 - Math.pow(1 - pulseT, 3);
        const px = lerp(pulseFromX, pulseToX, eased);
        const norm = clamp((px - startX) / Math.max(1, endX - startX), 0.02, 0.98);
        const idx = clamp(Math.round(norm * SEGMENTS), 1, SEGMENTS - 1);
        if (idx !== pulseLastIdx) {
          pulseLastIdx = idx;
          nodes[idx].vy -= 115 * (1 - pulseT * 0.4);
        }
      }
    }

    // Spring-wave dynamics along the horizontal thread
    const stiffness = 190;
    const tension = 540;
    const damping = 7.6;

    for (let i = 1; i < SEGMENTS; i++) {
      const n = nodes[i];
      n.x = lerp(startX, endX, i / SEGMENTS);
      const ry = restY(i);
      const neighborAvg = (nodes[i - 1].y + nodes[i + 1].y) * 0.5;
      const force = (ry - n.y) * stiffness + (neighborAvg - n.y) * tension;
      n.vy += force * dt;
      n.vy *= Math.exp(-damping * dt);
    }

    let maxDisplacement = 0;
    let maxVelocity = 0;
    for (let i = 1; i < SEGMENTS; i++) {
      nodes[i].y += nodes[i].vy * dt;
      const disp = Math.abs(nodes[i].y - restY(i));
      const vel = Math.abs(nodes[i].vy);
      if (disp > maxDisplacement) maxDisplacement = disp;
      if (vel > maxVelocity) maxVelocity = vel;
    }

    nodes[0].x = startX;
    nodes[0].y = restY(0);
    nodes[SEGMENTS].x = endX;
    nodes[SEGMENTS].y = restY(SEGMENTS) + pullDelta * 0.42;

    const progressSettled = Math.abs(displayProgress - targetProgress) < 0.001;
    const recoilSettled = !draggingTab && Math.abs(pullDelta) < 0.05 && Math.abs(pullVel) < 0.05;
    const stringSettled = !draggingString && maxDisplacement < 0.05 && maxVelocity < 0.05;

    if (progressSettled && recoilSettled && stringSettled && !pulseActive && tabSnapFlash <= 0.01) {
      displayProgress = targetProgress;
      pullDelta = 0;
      pullVel = 0;
      tabSnapFlash = 0;
      layoutNodes();
      return false;
    }
    return true;
  }

  function sampleThreadY(x: number): number {
    const startX = padLeft;
    const endX = tabAnchorX();
    const f = clamp((x - startX) / Math.max(1, endX - startX), 0, 1) * SEGMENTS;
    const i0 = Math.floor(f);
    const i1 = Math.min(SEGMENTS, i0 + 1);
    return lerp(nodes[i0].y, nodes[i1].y, f - i0);
  }

  function draw() {
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const accent = LABS[activeIndex].accent;

    // Single subtly sagging hairline thread (no filled-past checkout stepper)
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i <= SEGMENTS; i++) {
      const prev = nodes[i - 1];
      const curr = nodes[i];
      const mx = (prev.x + curr.x) * 0.5;
      const my = (prev.y + curr.y) * 0.5;
      ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
    }
    ctx.lineTo(nodes[SEGMENTS].x, nodes[SEGMENTS].y);
    ctx.strokeStyle = '#d4d4d4';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Traveling wave pulse highlight riding the thread during lab switch
    if (pulseActive) {
      const eased = 1 - Math.pow(1 - pulseT, 3);
      const px = lerp(pulseFromX, pulseToX, eased);
      const py = sampleThreadY(px);
      const alpha = Math.sin(pulseT * Math.PI);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.arc(px, py, 4.5 + (1 - pulseT) * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
    }

    // Draw the 4 curiosity knots (ink ONLY the active knot)
    const knotSpacing = LABS.length > 1 ? knotX(1) - knotX(0) : 90;
    const labelMaxW = Math.max(48, knotSpacing - 10);
    ctx.font = '500 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let i = 0; i < LABS.length; i++) {
      const kx = knotX(i);
      const ky = sampleThreadY(kx);
      const isActive = i === activeIndex;
      const isHover = i === hoveredKnot;

      if (isActive) {
        ctx.beginPath();
        ctx.arc(kx, ky, 9.5, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(kx, ky, isActive ? 5.2 : isHover ? 4.6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? accent : '#ffffff';
      ctx.fill();
      ctx.lineWidth = isActive ? 1.8 : 1.4;
      ctx.strokeStyle = isActive ? accent : isHover ? '#111111' : '#bdbdbd';
      ctx.stroke();

      ctx.fillStyle = isActive ? '#111111' : isHover ? '#111111' : '#6a6a6a';
      ctx.fillText(LABS[i].label, kx, baseY + 18, labelMaxW);
    }

    // Right-end hanging pull cord + tactile "?" ring
    const tx = tabAnchorX();
    const topY = nodes[SEGMENTS].y;
    const tabY = baseY + ringRestOffset + pullDelta;

    ctx.beginPath();
    ctx.arc(tx, topY, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#999999';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tx, topY + 2.5);
    ctx.lineTo(tx, Math.max(topY + 4, tabY - 12));
    ctx.strokeStyle = draggingTab || hoveredTab ? '#111111' : '#a8a8a8';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    const ringRadius = 12;
    ctx.beginPath();
    ctx.arc(tx, tabY, ringRadius, 0, Math.PI * 2);
    ctx.fillStyle = draggingTab ? '#111111' : tabSnapFlash > 0.12 ? accent : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle =
      draggingTab || hoveredTab ? '#111111' : pullDelta > 12 ? accent : '#bdbdbd';
    ctx.stroke();

    ctx.font = '600 13px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = draggingTab || tabSnapFlash > 0.12 ? '#ffffff' : '#111111';
    ctx.fillText('?', tx, tabY + 0.5);

    if (!draggingTab && Math.abs(pullDelta) < 0.5) {
      ctx.font = '500 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = hoveredTab ? '#111111' : '#6a6a6a';
      ctx.fillText('pull', tx, tabY + 21, 44);
    }

    ctx.restore();
  }

  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);

  resize();

  return {
    setActive,
    setReducedMotion,
    resize,
    step,
    draw,
    destroy() {
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
