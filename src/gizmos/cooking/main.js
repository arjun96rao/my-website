// Wires the page's real controls to the stage.
import { clamp } from './organic.js';
import { createLasagna } from './lasagna.js';
import { createShakshuka } from './shakshuka.js';
import { SIDE_NOTE, createStage } from './stage.js';

export async function mount(root) {
  const $ = (name) => root.querySelector(`[data-${name}]`);
  const canvas = $('canvas'), surface = $('surface'), note = $('note'), marks = $('marks'), slider = $('slider');
  const action = $('action'), live = $('live');
  const ends = [...root.querySelectorAll('[data-end]')], tabs = [...root.querySelectorAll('[data-dish]')];
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const used = new Set(), at = { x: 0, y: 0 };
  let name = tabs[0].dataset.dish, hovered = -1, focused = -1, pinned = -1, shown = '', pending = false, grab = null;

  const stage = createStage(canvas, { lasagna: createLasagna, shakshuka: createShakshuka }, {
    onFrame() { place(); if (pending && stage.state.explode < 0.03) fire(); },
  });
  const { state } = stage;
  state.reduced = quiet.matches;

  function place() {
    const layers = stage.dish.layers, c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    const mark = marks.children[focused];
    if (mark) {
      const l = layers[focused], r = l.r * 0.96;
      stage.project((c * 0.75 - s * 0.66) * r, l.group.position.y + l.h * 0.5, (s * 0.75 + c * 0.66) * r, at);
      mark.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    }
    // The live moment has the stage to itself.
    note.style.opacity = stage.dish.busy ? 0 : '';
    const l = layers[state.focus];
    if (!l || stage.width < SIDE_NOTE) return;
    // Beside the rightmost point of the layer, or of the whole dish while it is assembled, and clear of a handle.
    const apart = clamp((state.explode - 0.3) * 2.5), r = 1.07 * (l.r * apart + layers[0].r * (1 - apart));
    const raise = stage.dish.handle && (apart < 1 || !state.focus) && Math.abs(stage.dish.handle - state.yaw) < 0.5 ? 64 : 18;
    stage.project(c * r, l.group.position.y + l.h * 0.5, s * r, at);
    note.style.transform = `translate(${Math.min(at.x + 16, stage.width - 210).toFixed(1)}px, ${(at.y - raise).toFixed(1)}px)`;
  }
  function point() {
    const i = focused >= 0 ? focused : hovered >= 0 ? hovered : pinned, key = `${name}${i}`, l = stage.dish.layers[i];
    if (key === shown) return;
    shown = key; state.focus = i;
    note.classList.toggle('on', Boolean(l));
    if (l) { note.firstElementChild.textContent = l.name; note.lastElementChild.textContent = l.from; }
    stage.refresh();
  }
  function setExplode(v) {
    state.target = clamp(v);
    const percent = Math.round(state.target * 100);
    slider.value = percent;
    slider.style.setProperty('--at', `${percent}%`);
    slider.setAttribute('aria-valuetext', percent < 3 ? 'Plated' : percent > 97 ? 'Exploded' : `${percent} percent apart`);
    ends.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.end) === state.target)));
    stage.refresh();
  }
  const label = () => { action.textContent = used.has(name) ? stage.dish.again : stage.dish.action; };
  function choose(next, first) {
    name = next; pinned = hovered = focused = -1; pending = false;
    stage.show(name); point(); label();
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.dish === name)));
    canvas.setAttribute('aria-label', canvas.dataset[name]);
    marks.replaceChildren(...stage.dish.layers.map((l, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-label', `${l.name}: ${l.from}`);
      b.addEventListener('focus', () => { focused = i; point(); });
      b.addEventListener('blur', () => { focused = -1; point(); });
      return b;
    }));
    // Each dish arrives with its layers still settling.
    if (!quiet.matches) state.explode = first ? 0.4 : Math.max(0.2, state.target * 0.8);
    stage.refresh();
  }
  function fire() {
    pending = false; used.add(name);
    stage.dish.trigger(quiet.matches);
    label(); live.textContent = ''; stage.refresh();
    const { said } = stage.dish;
    setTimeout(() => { live.textContent = said; }, quiet.matches ? 50 : 3000);
  }

  quiet.addEventListener('change', () => { state.reduced = quiet.matches; stage.refresh(); });
  tabs.forEach((t) => t.addEventListener('click', () => { if (t.dataset.dish !== name) choose(t.dataset.dish); }));
  ends.forEach((b) => b.addEventListener('click', () => { pending = false; setExplode(Number(b.dataset.end)); }));
  slider.addEventListener('input', () => { pending = false; setExplode(slider.value / 100); });
  action.addEventListener('click', () => { if (!stage.dish.busy || stage.dish.interrupt) { pending = true; setExplode(0); } });

  // Drag up or down to lift the layers, sideways to turn the dish. Hover or tap names a layer.
  const pickAt = (e) => { const b = canvas.getBoundingClientRect(); return stage.pick(e.clientX - b.left, e.clientY - b.top); };
  surface.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button) return;
    surface.setPointerCapture(e.pointerId);
    grab = { x: e.clientX, y: e.clientY, from: state.target, yaw: state.yawTarget, axis: '' };
  });
  surface.addEventListener('pointermove', (e) => {
    if (!grab) {
      if (e.pointerType === 'mouse') { hovered = pickAt(e); point(); }
      return;
    }
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    if (!grab.axis && Math.hypot(dx, dy) > 7) {
      grab.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      surface.classList.add('held'); hovered = -1; point();
    }
    if (grab.axis === 'y') { pending = false; setExplode(grab.from - dy / (stage.height * 0.55)); }
    if (grab.axis === 'x') { state.yawTarget = clamp(grab.yaw + dx * 0.007, -0.95, 0.95); stage.refresh(); }
  });
  function release(e) {
    if (grab && !grab.axis && e.type === 'pointerup' && e.pointerType !== 'mouse') { const i = pickAt(e); pinned = i === pinned ? -1 : i; point(); }
    grab = null; surface.classList.remove('held');
  }
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
  surface.addEventListener('pointerleave', () => { hovered = -1; point(); });

  canvas.addEventListener('webglcontextlost', () => { root.dataset.state = 'plain'; });
  addEventListener('pagehide', (e) => { if (!e.persisted) stage.dispose(); });

  await stage.compile(name);
  choose(name, true);
  setExplode(0);
  root.dataset.state = 'ready';
  // Build the second dish once the first has settled.
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 400));
  setTimeout(() => idle(() => stage.compile(tabs[1].dataset.dish)), 1000);
}
