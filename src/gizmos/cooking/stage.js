// Studio: renderer, window light, soft ground shadow, steam, framing and the frame loop.
import {
  BackSide, BoxGeometry, DataTexture, DirectionalLight, DoubleSide, Group, LinearFilter, Mesh, MeshBasicMaterial,
  NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, RedFormat, Scene, ShaderMaterial,
  ShadowMaterial, UnsignedByteType, Vector3, WebGLRenderer,
} from 'three';
import { createBaker } from './bake.js';
import { lerp, smooth } from './organic.js';

// From this stage width up, callouts sit beside the dish instead of under it.
export const SIDE_NOTE = 900;

function studio(renderer) {
  const room = new Scene(), box = new BoxGeometry(1, 1, 1), plane = new PlaneGeometry(1, 1), mats = [];
  const add = (geo, rgb, pos, scale, look) => {
    const m = new MeshBasicMaterial({ side: geo === box ? BackSide : DoubleSide }); m.color.setRGB(...rgb); mats.push(m);
    const o = new Mesh(geo, m); o.position.set(...pos); o.scale.set(...scale); if (look) o.lookAt(0, 0, 0); room.add(o);
  };
  add(box, [0.24, 0.235, 0.23], [0, 0, 0], [20, 14, 20]);
  add(plane, [0.55, 0.52, 0.48], [0, -3, 0], [20, 20, 1], true);
  // A four-pane window to the left, for yolks and beans, and a slim one behind that puts glints on wet sauce.
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    add(plane, [13, 11.9, 10.3], [-6.4 + u * 0.95, 6.2 + v * 1.25, -4.0 + u * -1.3], [2.5, 2.4, 1], true);
  }
  add(plane, [7, 6.6, 6.0], [-2.7, 6.6, -6.6], [0.8, 2.4, 1], true);
  add(plane, [5, 4.8, 4.5], [2.4, 7.0, -6.2], [0.5, 2.0, 1], true);
  add(plane, [3.4, 3.35, 3.3], [1, 6.8, 1], [9, 7, 1], true);
  add(plane, [2.4, 2.4, 2.5], [7, 4, 3], [4, 5, 1], true);
  add(plane, [1.5, 1.45, 1.4], [0, 4, 9], [9, 4, 1], true);
  const gen = new PMREMGenerator(renderer), env = gen.fromScene(room, 0.012);
  gen.dispose(); box.dispose(); plane.dispose(); mats.forEach((m) => m.dispose());
  return env;
}

export async function createStage(canvas, makers, { onFrame }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0xffffff, 0);

  const small = matchMedia('(max-width: 48rem), (pointer: coarse)').matches;
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 0.5, 60), turntable = new Group();
  scene.add(turntable);
  const env = studio(renderer);
  scene.environment = env.texture; scene.environmentIntensity = 0.60;

  const sun = new DirectionalLight(0xffecd2, 3.1);
  sun.position.set(-4.2, 6.4, -2.2); sun.target.position.set(0, 1.2, 0);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); sun.shadow.radius = 3.2;
  Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 16 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.022;
  // Lives here, not in the dish, so that switching dishes never changes the light count and recompiles shaders.
  const ember = new PointLight(0xff9a4a, 0, 3, 1.4);
  scene.add(sun, sun.target, ember);

  const floorGeo = new PlaneGeometry(12, 12).rotateX(-Math.PI / 2);
  const shadowMat = new ShadowMaterial({ color: 0x3a2a20, opacity: 0.30 });
  shadowMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= smoothstep(3.0, 1.5, length(vGround));');
  };
  const floor = new Mesh(floorGeo, shadowMat); floor.receiveShadow = true;
  const contactMat = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uR: { value: 1.6 } },
    vertexShader: 'varying vec2 v; void main() { v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v; uniform float uR;
      void main() {
        float d = length(v - vec2(0.05, 0.03));
        float a = 0.36 * smoothstep(uR + 0.16, uR - 0.22, d) + 0.13 * exp(-pow(max(0.0, d - uR) * 2.4, 1.2)) * smoothstep(uR + 1.0, uR, d);
        gl_FragColor = vec4(0.13, 0.09, 0.07, a);
      }`,
  });
  const contact = new Mesh(floorGeo, contactMat); contact.position.y = -0.004; contact.renderOrder = -1;
  scene.add(floor, contact);

  const baker = createBaker(renderer), grain = await baker.grain(small ? 512 : 1024);
  const kit = {
    baker, ember, grain: grain.texture, small, detail: small ? 512 : 1024,
    mask(values, size) {
      const t = new DataTexture(Uint8Array.from(values, (v) => v * 255), size, size, RedFormat, UnsignedByteType);
      t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
      return t;
    },
  };

  const steamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uGrain: { value: grain.texture }, uT: { value: 0 }, uA: { value: 0 } },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v; uniform sampler2D uGrain; uniform float uT, uA;
      void main() {
        float bend = (texture2D(uGrain, vec2(v.x * 0.16, v.y * 0.13 - uT * 0.030)).a - 0.5) * 0.55 * v.y;
        vec2 p = vec2(v.x + bend, v.y);
        float a = texture2D(uGrain, vec2(p.x * 0.42, p.y * 0.16 - uT * 0.055)).a, b = texture2D(uGrain, vec2(p.x * 0.75 + 0.4, p.y * 0.22 - uT * 0.085)).r;
        float wisp = smoothstep(0.50, 0.80, a * 0.62 + b * 0.46);
        float edge = smoothstep(0.0, 0.30, p.x) * smoothstep(1.0, 0.70, p.x) * smoothstep(0.0, 0.22, v.y) * smoothstep(1.0, 0.25, v.y);
        gl_FragColor = vec4(1.0, 0.985, 0.97, wisp * edge * uA);
      }`,
  });
  const steam = new Mesh(new PlaneGeometry(2.5, 2.3), steamMat); steam.renderOrder = 10; steam.position.set(0, 1.28, 0.2);
  scene.add(steam);

  const dishes = {};
  let dish = null, width = 1, height = 1, ratio = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
  const state = { explode: 0, target: 0, yaw: 0, yawTarget: 0, focus: -1, lifts: new Float32Array(12), reduced: false, held: false };

  // Framing: the smallest distance at which every layer's outline stays inside the frame.
  const up = new Vector3(), back = new Vector3(), centre = new Vector3();
  const f = { x: 0, y: 0, D: 14, x0: 0, x1: 0, y0: 0, y1: 0, need: 0, kx: 1, ky: 1 };
  function see(x, y, z) {
    const c = y * back.y + z * back.z, a = x - f.x, b = y * up.y + z * up.z - f.y, w = f.D - c;
    f.x0 = Math.min(f.x0, a / w); f.x1 = Math.max(f.x1, a / w); f.y0 = Math.min(f.y0, b / w); f.y1 = Math.max(f.y1, b / w);
    f.need = Math.max(f.need, c + Math.abs(a) / f.kx, c + Math.abs(b) / f.ky);
  }
  function frame() {
    const e = state.explode, el = lerp(dish.tilt, 0.40, smooth(0, 1, e)), tan = Math.tan((camera.fov * Math.PI) / 360);
    back.set(0, Math.sin(el), Math.cos(el)); up.set(0, Math.cos(el), -Math.sin(el));
    const layers = dish.layers, top = layers[layers.length - 1], reach = dish.reach, rim = layers[0].r;
    // With room to spare, keep a callout's width free to the right of the rim.
    const tip = dish.handle ? Math.max(rim, 3.02 * Math.cos(dish.handle - state.yaw)) : rim;
    const fill = width < 520 ? 0.84 : width < SIDE_NOTE ? 0.86 : Math.min(0.86, ((tip + rim) * (1 - 480 / width)) / (3 * rim - tip));
    f.kx = tan * camera.aspect * fill; f.ky = tan * 0.88;
    for (let pass = 0; pass < 6; pass++) {
      f.x0 = f.y0 = 9; f.x1 = f.y1 = -9; f.need = 0;
      for (const l of layers) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, x = Math.cos(a) * l.r, z = Math.sin(a) * l.r, y = l.y0 + l.lift * e;
        see(x, y, z); see(x, y + l.h, z);
      }
      if (dish.handle) for (let k = -1; k <= 1; k++) {
        const a = dish.handle - state.yaw + k * 0.05;
        see(Math.cos(a) * 3.02, 0.42, Math.sin(a) * 3.02); see(Math.cos(a) * 3.02, 0.56, Math.sin(a) * 3.02);
      }
      if (reach > 0) see(0, top.y0 + top.lift * e + 0.2 + dish.headroom * reach, 0);
      f.D = f.need; f.x += (f.x0 + f.x1) * 0.5 * f.D * 0.9; f.y += (f.y0 + f.y1) * 0.5 * f.D * 0.9;
    }
    centre.set(f.x, 0, 0).addScaledVector(up, f.y);
    camera.position.copy(centre).addScaledVector(back, f.D); camera.lookAt(centre); camera.updateMatrixWorld();
  }

  const v = new Vector3(), dir = new Vector3();
  function project(x, y, z, out) { // turntable space to css pixels
    v.set(x, y, z).applyMatrix4(turntable.matrixWorld).project(camera);
    out.x = (v.x * 0.5 + 0.5) * width; out.y = (0.5 - v.y * 0.5) * height;
    return out;
  }
  function pick(px, py) {
    const from = camera.position, layers = dish.layers, c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    dir.set((px / width) * 2 - 1, 1 - (py / height) * 2, 0.5).unproject(camera).sub(from);
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i], t = (l.group.position.y + l.h * 0.7 - from.y) / dir.y;
      if (t <= 0) continue;
      const wx = from.x + dir.x * t, wz = from.z + dir.z * t, x = wx * c - wz * s, z = wx * s + wz * c;
      if (Math.hypot(x, z) > l.r) continue;
      return state.explode > 0.25 ? i : dish.pick(x, z, i);
    }
    return -1;
  }

  let raf = 0, last = 0, visible = true, slow = 0, frames = 0, dirty = true;
  const settle = (now, goal, dt, rate) => { const n = lerp(goal, now, Math.exp(-dt * rate)); return Math.abs(n - goal) < 4e-4 ? goal : n; };
  function tick(now) {
    raf = 0;
    if (!dish || !visible || document.hidden) { last = 0; return; }
    const gap = last ? now - last : 16.7, dt = Math.min(0.034, gap / 1000); last = now;
    // On a slow device give up resolution, never smoothness.
    if (gap < 120 && ++frames > 20) {
      slow = lerp(slow, gap, 0.05);
      if (slow > 24 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); size(); slow = 16; frames = 0; }
    }
    const calm = state.reduced;
    state.explode = calm ? state.target : settle(state.explode, state.target, dt, 7.5);
    state.yaw = calm ? state.yawTarget : settle(state.yaw, state.yawTarget, dt, 10);
    let moving = state.explode !== state.target || state.yaw !== state.yawTarget;
    dish.update(dt, state.explode, calm, state.yaw);
    dish.layers.forEach((l, i) => {
      const goal = i === state.focus && i > 0 ? 0.07 * smooth(0.1, 0.5, state.explode) : 0;
      state.lifts[i] = calm ? goal : settle(state.lifts[i], goal, dt, 11);
      if (state.lifts[i] !== goal) moving = true;
      l.group.position.y = l.y0 + l.lift * state.explode + state.lifts[i];
    });
    turntable.rotation.y = state.yaw; turntable.updateMatrixWorld();
    contactMat.uniforms.uR.value = dish.foot;
    // Layers held high throw a softer, paler shadow.
    sun.shadow.radius = 3.2 + 5 * state.explode; sun.shadow.intensity = 1 - 0.32 * state.explode;
    frame();
    const vapour = calm ? 0 : dish.steam() * (1 - 0.75 * smooth(0.05, 0.5, state.explode));
    steam.visible = vapour > 0.01; steamMat.uniforms.uA.value = vapour * 0.62; steamMat.uniforms.uT.value += dt;
    const active = moving || dish.busy;
    // An idle simmer barely moves its shadows, so they are kept.
    renderer.shadowMap.needsUpdate = active || dirty;
    dirty = false;
    renderer.render(scene, camera);
    onFrame();
    if (active || (dish.ambient && !calm)) wake(); else last = 0;
  }
  function wake() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick); }
  function refresh() { dirty = true; wake(); }
  function size() {
    const box = canvas.getBoundingClientRect(); width = Math.max(1, box.width); height = Math.max(1, box.height);
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix(); dirty = true;
  }
  size();
  const ro = new ResizeObserver(() => { size(); if (raf) cancelAnimationFrame(raf); tick(performance.now()); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) refresh(); });
  io.observe(canvas);
  document.addEventListener('visibilitychange', refresh);

  // Cooking a dish ahead of time, in small steps: textures, shapes, then one shader at a time.
  const cooking = {};
  let rush = '', closed = false;
  function* cook(name) {
    const d = yield* makers[name](kit), seen = new Set(), meshes = [], shaders = [];
    d.group.visible = false; turntable.add(d.group); dishes[name] = d;
    d.group.traverse((o) => { if (o.material && !seen.has(o.material)) { seen.add(o.material); meshes.push(o); } });
    for (const m of meshes) { shaders.push(renderer.compileAsync(m, camera, scene)); yield; }
    yield Promise.all(shaders);
  }
  const idle = () => new Promise((go) => { if (window.requestIdleCallback) requestIdleCallback(go); else setTimeout(go, 60); });
  // In the background, work only while the stage is still and no finger is on it. Without `later` it is wanted now.
  function ready(name, later) {
    if (!later) rush = name;
    return cooking[name] ??= (async () => {
      for (const step of cook(name)) {
        await step;
        while (!closed && rush !== name) { await idle(); if (!raf && !state.held) break; }
        if (closed) return;
      }
    })();
  }
  return {
    state, refresh, project, pick,
    get dish() { return dish; },
    get width() { return width; },
    get height() { return height; },
    ready,
    show(name) {
      if (dish) dish.group.visible = false;
      dish = dishes[name]; dish.group.visible = true; ember.intensity = 0; state.lifts.fill(0); state.focus = -1; refresh();
    },
    dispose() {
      if (closed) return;
      cancelAnimationFrame(raf); raf = 0; visible = false; closed = true;
      ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', refresh);
      scene.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); });
      Object.values(dishes).forEach((d) => d.dispose()); sun.dispose(); grain.dispose(); baker.dispose(); env.dispose(); renderer.dispose(); dish = null;
    },
  };
}
