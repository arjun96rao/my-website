import { LABS, clamp, lerp } from './types';

export interface ThreadController {
  setActive(index: number, impulse?: number): void;
  pluck(x: number, strength?: number): void;
  resize(): void;
  destroy(): void;
}

interface RopeNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * A continuous elastic "Why?" thread spanning the 4 curiosity knots.
 * Visitors can click any knot, pluck the string, or pull the hanging
 * right-side tab to snap cleanly into the next rabbit hole.
 */
export function createThread(
  canvas: HTMLCanvasElement,
  onSelect: (index: number) => void,
  reducedMotion: boolean,
): ThreadController {
  const ctx = canvas.getContext('2d')!;
  const SEGMENTS = 36;
  const nodes: RopeNode[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    nodes.push({ x: 0, y: 0, vx: 0, vy: 0 });
  }

  let width = 600;
  let height = 74;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let activeIndex = 0;
  let displayProgress = 0;
  let targetProgress = 0;

  let draggingTab = false;
  let draggingString = false;
  let dragX = 0;
  let dragY = 0;
  let pullDelta = 0;
  let tabSnapFlash = 0;
  let hoveredKnot = -1;
  let hoveredTab = false;

  let rafId = 0;
  let lastTime = performance.now();
  let destroyed = false;

  const padLeft = 28;
  const tabZoneRight = 56;
  const baseY = 30;

  function knotX(i: number): number {
    const usable = Math.max(120, width - padLeft - tabZoneRight - 28);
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
      nodes[i].y = baseY;
      nodes[i].vx = 0;
      nodes[i].vy = 0;
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    layoutNodes();
    draw();
  }

  function pluck(x: number, strength = 220) {
    if (reducedMotion) return;
    const startX = padLeft;
    const endX = tabAnchorX();
    const norm = clamp((x - startX) / Math.max(1, endX - startX), 0.05, 0.95);
    const centerIdx = Math.round(norm * SEGMENTS);
    for (let i = 1; i < SEGMENTS; i++) {
      const dist = Math.abs(i - centerIdx);
      if (dist < 7) {
        const falloff = Math.cos((dist / 7) * (Math.PI / 2));
        nodes[i].vy += strength * falloff;
      }
    }
  }

  function setActive(index: number, impulse = 190) {
    activeIndex = ((index % LABS.length) + LABS.length) % LABS.length;
    targetProgress = activeIndex / (LABS.length - 1);
    if (reducedMotion) {
      displayProgress = targetProgress;
    } else {
      pluck(knotX(activeIndex), impulse);
    }
  }

  function getPoint(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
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
    const ty = baseY + 18 + pullDelta;
    return Math.abs(x - tx) <= 24 && Math.abs(y - ty) <= 24;
  }

  function onPointerDown(e: PointerEvent) {
    const pt = getPoint(e);
    if (hitTestTab(pt.x, pt.y)) {
      draggingTab = true;
      dragX = pt.x;
      dragY = pt.y;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      return;
    }
    const k = hitTestKnot(pt.x, pt.y);
    if (k !== -1) {
      if (k !== activeIndex) {
        setActive(k, 210);
        onSelect(k);
      } else {
        pluck(knotX(k), 180);
      }
      return;
    }
    if (Math.abs(pt.y - baseY) < 22 && pt.x >= padLeft && pt.x <= tabAnchorX()) {
      draggingString = true;
      dragX = pt.x;
      dragY = pt.y;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  }

  function onPointerMove(e: PointerEvent) {
    const pt = getPoint(e);
    if (draggingTab) {
      pullDelta = clamp(pt.y - (baseY + 18), 0, 26);
      dragX = pt.x;
      dragY = pt.y;
      if (!reducedMotion) {
        for (let i = Math.floor(SEGMENTS * 0.65); i <= SEGMENTS; i++) {
          const factor = (i - SEGMENTS * 0.65) / (SEGMENTS * 0.35);
          nodes[i].y = lerp(nodes[i].y, baseY + pullDelta * 0.52 * factor, 0.45);
        }
      }
      return;
    }
    if (draggingString) {
      dragX = pt.x;
      dragY = clamp(pt.y, baseY - 22, baseY + 24);
      const startX = padLeft;
      const endX = tabAnchorX();
      const idx = clamp(
        Math.round(((dragX - startX) / Math.max(1, endX - startX)) * SEGMENTS),
        1,
        SEGMENTS - 1,
      );
      nodes[idx].y = dragY;
      nodes[idx].vy = 0;
      return;
    }

    hoveredTab = hitTestTab(pt.x, pt.y);
    hoveredKnot = hoveredTab ? -1 : hitTestKnot(pt.x, pt.y);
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
      const triggered = pullDelta >= 13;
      draggingTab = false;
      pullDelta = 0;
      canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor = 'grab';
      if (triggered) {
        tabSnapFlash = 1;
        const next = (activeIndex + 1) % LABS.length;
        setActive(next, -260);
        onSelect(next);
      } else {
        // Quick tap on the Why? pull tab also advances
        tabSnapFlash = 0.8;
        const next = (activeIndex + 1) % LABS.length;
        setActive(next, -210);
        onSelect(next);
      }
      return;
    }
    if (draggingString) {
      draggingString = false;
      canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor = 'default';
      // Release launches a crisp wave along the thread
      pluck(dragX, (baseY - dragY) * 14);
    }
  }

  function onPointerLeave() {
    if (!draggingTab && !draggingString) {
      hoveredKnot = -1;
      hoveredTab = false;
      canvas.style.cursor = 'default';
    }
  }

  function step(dt: number) {
    displayProgress = reducedMotion
      ? targetProgress
      : lerp(displayProgress, targetProgress, 1 - Math.exp(-dt * 12));

    tabSnapFlash = Math.max(0, tabSnapFlash - dt * 3.5);

    const startX = padLeft;
    const endX = tabAnchorX();

    if (reducedMotion) {
      for (let i = 0; i <= SEGMENTS; i++) {
        nodes[i].x = lerp(startX, endX, i / SEGMENTS);
        nodes[i].y = baseY;
      }
      return;
    }

    // Spring-wave dynamics along the horizontal curiosity thread
    const stiffness = 190;
    const tension = 540;
    const damping = 7.4;

    for (let i = 1; i < SEGMENTS; i++) {
      const n = nodes[i];
      n.x = lerp(startX, endX, i / SEGMENTS);
      const neighborAvg = (nodes[i - 1].y + nodes[i + 1].y) * 0.5;
      const force = (baseY - n.y) * stiffness + (neighborAvg - n.y) * tension;
      n.vy += force * dt;
      n.vy *= Math.exp(-damping * dt);
    }

    for (let i = 1; i < SEGMENTS; i++) {
      nodes[i].y += nodes[i].vy * dt;
    }

    nodes[0].x = startX;
    nodes[0].y = baseY;
    nodes[SEGMENTS].x = endX;
    nodes[SEGMENTS].y = baseY + (draggingTab ? pullDelta * 0.45 : 0);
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
    const activeEndX = lerp(knotX(0), knotX(LABS.length - 1), displayProgress);

    // Full unspooled quiet thread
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
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Active inked portion of the thread up to the active knot
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, activeEndX + 2, height);
    ctx.clip();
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
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // Draw the 4 curiosity knots + quiet labels
    ctx.font = '500 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let i = 0; i < LABS.length; i++) {
      const kx = knotX(i);
      const ky = sampleThreadY(kx);
      const isActive = i === activeIndex;
      const isPast = i < activeIndex;
      const isHover = i === hoveredKnot;

      // Halo ring for active knot
      if (isActive) {
        ctx.beginPath();
        ctx.arc(kx, ky, 9.5, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(kx, ky, isActive ? 5.2 : isHover ? 4.8 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? accent : isPast ? '#111111' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = isActive ? 1.8 : 1.4;
      ctx.strokeStyle = isActive ? accent : isPast || isHover ? '#111111' : '#b8b8b8';
      ctx.stroke();

      // Short crisp label beneath knot
      ctx.fillStyle = isActive ? '#111111' : isHover ? '#333333' : '#767676';
      ctx.fillText(LABS[i].label, kx, baseY + 14);
    }

    // Right-end hanging pull cord + tactile "Why?" tab
    const tx = tabAnchorX();
    const topY = nodes[SEGMENTS].y;
    const tabY = baseY + 20 + pullDelta;

    // Small brass eyelet on the thread end
    ctx.beginPath();
    ctx.arc(tx, topY, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#999999';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Vertical hanging cord
    ctx.beginPath();
    ctx.moveTo(tx, topY + 2.6);
    ctx.lineTo(tx, tabY - 10);
    ctx.strokeStyle = draggingTab || hoveredTab ? '#111111' : '#a8a8a8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Tactile pull ring / tab
    const ringRadius = 11;
    ctx.beginPath();
    ctx.arc(tx, tabY, ringRadius, 0, Math.PI * 2);
    ctx.fillStyle = draggingTab ? '#111111' : tabSnapFlash > 0.1 ? accent : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = draggingTab || hoveredTab ? '#111111' : pullDelta > 12 ? accent : '#bdbdbd';
    ctx.stroke();

    // Tiny "?" glyph inside the pull ring
    ctx.font = '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = draggingTab || tabSnapFlash > 0.1 ? '#ffffff' : '#111111';
    ctx.fillText('?', tx, tabY + 0.5);

    // Whisper hint next to ring when untouched
    if (!draggingTab && pullDelta === 0) {
      ctx.font = '500 9.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = hoveredTab ? '#111111' : '#8a8a8a';
      ctx.fillText('pull', tx, tabY + 19);
    }

    ctx.restore();
  }

  function loop(now: number) {
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    step(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  resize();
  rafId = requestAnimationFrame(loop);

  return {
    setActive,
    pluck,
    resize,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
