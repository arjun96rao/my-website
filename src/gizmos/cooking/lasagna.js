// Paneer butter masala lasagna: stoneware, three rotis, two pours of masala, a crown of paneer.
import { Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, Object3D, Vector4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROTI, MASALA } from './bake.js';
import { GRAIN, TAU, around, clamp, fbm, lerp, material, noise, revolve, rng, smooth, tube } from './organic.js';
import { createGarnish } from './garnish.js';

const R = 1.46, SPAN = R * 1.12;
const sag = (x, z) => 0.035 * noise(x * 1.1 + 4, z * 1.1, 2);

const rotiEdge = (seed, a) => R * (1 + 0.040 * around(a, 1.3, seed) + 0.018 * around(a, 4, seed + 3) + 0.007 * around(a, 12, seed + 5));

// How far a sheet lifts or droops towards its rim.
const drape = ({ seed, up, down }, a, k) => Math.pow(k, 9) * lerp(down, up, clamp(0.5 + 0.3 * Math.sin(a * 3 + seed) + 0.7 * around(a, 1.6, seed + 9)));
const FIRST = { seed: 3, up: 0.10, down: 0 }, SECOND = { seed: 8, up: 0.06, down: -0.05 }, THIRD = { seed: 13, up: 0.05, down: -0.09 };

function blisters(seed) {
  const r = rng(seed), list = [];
  for (let i = 0; i < 48; i++) {
    // Mostly small, a few big ones, and a share of them right on the rim where curled dough catches.
    const rim = i % 3 === 0, a = r() * TAU, d = rim ? R * (0.86 + 0.14 * r()) : R * 0.86 * Math.sqrt(r());
    const size = i < 14 ? 0.11 + 0.12 * r() : 0.035 + 0.07 * r();
    list.push(new Vector4(Math.cos(a) * d, Math.sin(a) * d, size, 0.25 + 0.75 * r()));
  }
  return list;
}

function rotiGeometry(sheet, bumps) {
  const { seed } = sheet;
  const rows = 37, top = 30;
  return revolve(rows, 128, (i, a, o) => {
    const edge = rotiEdge(seed, a);
    const s = i <= top ? Math.pow(i / top, 0.85) : 1;
    let r = s * edge, y = 0;
    const under = i - top;
    if (under > 0) { // roll over the rim and come back underneath
      const t = under / (rows - 1 - top);
      r = edge + 0.014 * Math.sin(Math.PI * Math.min(1, t * 3)) - 0.5 * Math.max(0, t - 0.3);
      y = -0.036 * smooth(0, 0.45, t);
    }
    const x = Math.cos(a) * r, z = Math.sin(a) * r, k = clamp(r / edge);
    y += sag(x, z) + 0.016 * fbm(x * 2.4 + seed, z * 2.4, seed, 3);
    for (const b of bumps) {
      const dx = x - b.x, dz = z + b.y, d = Math.sqrt(dx * dx + dz * dz) / (b.z * 1.15);
      if (d < 1) y += (0.12 + 0.34 * b.w) * b.z * (1 - d * d) * (1 - d * d);
    }
    y += 0.030 * smooth(0.72, 1, k) * around(a, 7, seed + 12);
    y += drape(sheet, a, k);
    o[0] = r; o[1] = y;
  }, SPAN);
}

// A pour: lumpy on top, a fat rounded lip that wanders around the roti's edge, and tongues where it spills.
// It lies on `bed` and gives way where the sheet above, `lid`, droops.
function sauceGeometry(seed, radius, depth, bed, spills, lid) {
  const top = 26, rows = top + 10;
  return revolve(rows, 128, (i, a, o) => {
    const rim = rotiEdge(bed.seed, a);
    let edge = Math.min(rim - 0.02, radius * (1 + 0.050 * around(a, 1.7, seed) + 0.040 * around(a, 4.2, seed + 2))), spill = 0;
    for (const [at, , thick] of spills) {
      let e = Math.abs(a - at); if (e > Math.PI) e = TAU - e;
      spill = Math.max(spill, Math.exp(-((e / (0.14 + thick * 3.6)) ** 2.4)));
    }
    edge = lerp(edge, rim + 0.012, spill);
    const rest = (k) => drape(bed, a, k) + (lid ? 1.2 * Math.min(0, drape(lid, a, k)) : 0);
    const deep = depth * (1 + 0.35 * around(a, 2.6, seed + 5)) * (1 - 0.25 * spill), lip = deep * 0.5;
    if (i <= top) {
      const s = Math.pow(i / top, 0.8), r = s * (edge - lip), x = Math.cos(a) * r, z = Math.sin(a) * r;
      o[0] = r;
      o[1] = lerp(depth, deep, s * s) + sag(x, z) + rest(r / rim)
        + (0.055 * fbm(x * 2.1 + seed, z * 2.1, seed, 3) + 0.016 * noise(x * 7, z * 7, seed)) * Math.min(1, depth * 8) * (1 - s ** 8);
      return;
    }
    const t = (i - top) / (rows - 1 - top), p = Math.PI * Math.min(1, t * 1.15);
    o[0] = edge - lip + lip * Math.sin(p) * 1.05 - 0.25 * Math.max(0, t - 0.87);
    o[1] = lip + lip * Math.cos(p) + sag(Math.cos(a) * edge, Math.sin(a) * edge) + rest(edge / rim);
  }, SPAN, seed);
}

// The run below a spill, heavy at the tip. A spill is [angle, length, thickness].
function dripGeometry([a, length, thick], depth, bed, below) {
  let out = rotiEdge(bed.seed, a) + 0.010;
  for (const seed of below) out = Math.max(out, rotiEdge(seed, a) + thick * 0.2);
  const c = Math.cos(a), s = Math.sin(a), start = rotiEdge(bed.seed, a) - 0.09, lip = depth * 0.36;
  const from = lip * 0.72 + sag(c * out, s * out) + drape(bed, a, 1);
  return tube(20, 10, (t, o) => {
    const over = smooth(0, 0.30, t), down = Math.max(0, t - 0.14) / 0.86;
    const r = lerp(start, out, over) + 0.010 * Math.sin(down * 5 + a * 7), w = 0.010 * Math.sin(down * 4 + a * 11);
    o[0] = c * r - s * w; o[1] = from - down * down * (1.6 - 0.6 * down) * length; o[2] = s * r + c * w;
  }, (t, ang) => {
    const run = thick * (0.66 + 0.22 * smooth(0.52, 0.88, t));
    const tip = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.88) / 0.12) ** 2));
    // Leaves the lip as a low, wide sheet and gathers into a round run.
    const wide = lerp(thick * 1.7, run, smooth(0, 0.42, t)), high = lerp(lip, run, smooth(0.08, 0.34, t));
    return tip * Math.min(1, t * 20 + 0.02) * wide * high / Math.hypot(high * Math.cos(ang), wide * Math.sin(ang));
  });
}

// Yields between pieces of work, so that it can be spread over idle moments.
export function* createLasagna(kit) {
  const { baker, grain } = kit, trash = [], group = new Group(), rand = rng(5);
  const uniforms = {
    uGrain: { value: grain }, uBroil: { value: 0 }, uSizzle: { value: 0 }, uTime: { value: 0 }, uTight: { value: 1 }, uCover: { value: 1 },
  };
  const own = (x) => { trash.push(x); return x; };
  const mesh = (geo, mat) => { const m = new Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; };

  yield baker.warm(ROTI, MASALA);

  // Speckled stoneware plate.
  const plateLine = [[0, 0.055], [0.7, 0.055], [1.3, 0.058], [1.5, 0.066], [1.66, 0.095], [1.79, 0.150], [1.86, 0.195], [1.885, 0.206], [1.905, 0.198], [1.90, 0.175], [1.82, 0.115], [1.66, 0.045], [1.45, 0.012], [1.2, 0.0], [0.3, 0.0]];
  const plate = mesh(revolve(43, 96, (i, a, o) => {
    const t = (i / 42) * (plateLine.length - 1), k = Math.min(plateLine.length - 2, Math.floor(t)), f = t - k;
    const p0 = plateLine[Math.max(0, k - 1)], p1 = plateLine[k], p2 = plateLine[k + 1], p3 = plateLine[Math.min(plateLine.length - 1, k + 2)];
    const c = (n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * f + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * f * f + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * f ** 3);
    o[0] = Math.max(0, c(0)) * (1 + 0.006 * around(a, 1.2, 3)); o[1] = Math.max(0, c(1)) + 0.006 * around(a, 1.4, 8) * smooth(1.3, 1.8, c(0));
  }), material({ color: 0xffffff, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }, {
    uniforms, fragPars: GRAIN,
    color: `
      vec4 g = grainAt(vObj * 0.9, vFacing), g2 = grainAt(vObj * 2.3 + 0.4, vFacing);
      diffuseColor.rgb = mix(vec3(0.60, 0.545, 0.465), vec3(0.74, 0.70, 0.625), g.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.105, 0.065), 0.75 * smoothstep(0.70, 0.78, g2.b));
      float bare = smoothstep(0.188, 0.203, vObj.y + (g.r - 0.5) * 0.02);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.20, 0.115), bare * 0.8);
      rough = mix(rough, 0.8, bare);`,
    normal: 'normal = normalize(normal + (grainAt(vObj * 1.6, vFacing).rgb - 0.5) * 0.05);',
  }));

  // Shade that gathers between layers while the dish is assembled.
  const tuck = 'diffuseColor.rgb *= 1.0 - 0.72 * uTight * smoothstep(1.50, 1.20, length(vSet.xz));';
  // The planar texture smears down vertical faces, so running sauce takes one body colour there.
  const run = 'float wall = smoothstep(0.75, 0.25, abs(vFacing.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.125, 0.018), wall * 0.85); rough = mix(rough, 0.2, wall);';
  function roti(sheet, covered) {
    const { seed } = sheet;
    const bumps = blisters(seed);
    const skinTex = own(baker.surface(ROTI, { size: kit.detail, span: SPAN, uniforms: { uBlisters: bumps, uSeed: seed * 3.7 } }));
    return mesh(rotiGeometry(sheet, bumps), material({ map: skinTex.map, normalMap: skinTex.normalMap, bakedRoughness: true, roughness: 1, sheen: 0.25, sheenRoughness: 0.7, sheenColor: 0xffe2b0 }, {
      uniforms, fragPars: 'uniform float uTight;', color: covered ? tuck : '',
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.07, 0.045, 0.02);',
    }));
  }
  const sheets = [];
  for (const sheet of [FIRST, SECOND, THIRD]) { sheets.push(roti(sheet, sheet !== THIRD)); yield; }
  const masala = own(baker.surface(MASALA, { size: kit.detail, span: SPAN, uniforms: { uSeed: 2.0 } }));
  yield;
  // Shade under the paneer: `uHeap` is the heap's own height map.
  const under = 'diffuseColor.rgb *= 1.0 - 0.62 * uTight * uCover * smoothstep(0.02, 0.30, texture2D(uHeap, vObj.xz / HEAP + 0.5).r);';
  const sauceMat = (covered) => material({
    map: masala.map, normalMap: masala.normalMap, bakedRoughness: true, roughness: 1, clearcoat: 0.85, clearcoatRoughness: 0.12,
  }, {
    uniforms, fragPars: `uniform float uTight, uCover; uniform sampler2D uHeap;\n#define HEAP ${(2 * R).toFixed(3)}`, color: run + (covered ? tuck : under),
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.13, 0.07, 0.03);',
  });

  const pourOver = (seed, radius, depth, bed, below, mat, spills, lid) => mesh(
    mergeGeometries([sauceGeometry(seed, radius, depth, bed, spills, lid), ...spills.map((d) => dripGeometry(d, depth, bed, below))]), mat);
  const tucked = sauceMat(true);
  const sauceA = pourOver(2, 1.40, 0.150, FIRST, [], tucked, [[1.36, 0.15, 0.036], [2.74, 0.09, 0.030], [4.7, 0.12, 0.036]], SECOND);
  yield;
  const sauceB = pourOver(6, 1.40, 0.145, SECOND, [3], tucked, [[0.64, 0.17, 0.030], [1.98, 0.25, 0.031], [4.4, 0.26, 0.04]], THIRD);
  yield;
  const smear = pourOver(9, 1.37, 0.060, THIRD, [3, 8], sauceMat(false), [[0.26, 0.20, 0.028], [1.04, 0.43, 0.044], [2.38, 0.29, 0.034], [5.4, 0.26, 0.036]]);
  yield;

  // Paneer folded through the masala: soft cubes with sauce clinging to them.
  const chunk = revolve(11, 14, (i, a, o) => {
    const p = (i / 10) * Math.PI, x = Math.sin(p) * Math.cos(a), y = Math.cos(p), z = Math.sin(p) * Math.sin(a);
    const l = Math.pow(Math.abs(x) ** 5 + Math.abs(y) ** 5 + Math.abs(z) ** 5, -0.2) * (1 + 0.07 * noise(x * 3, y * 3, z * 3) + 0.035 * noise(x * 8, y * 8, z * 8));
    o[0] = Math.sin(p) * l; o[1] = y * l;
  });
  const chunkMat = material({ color: 0xffffff, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3 }, {
    uniforms, fragPars: `${GRAIN} uniform float uTight;`,
    color: `
      vec4 g = grainAt(vSet * 0.7 + vObj * 0.12, vFacing);
      float coat = smoothstep(0.35, 0.66, g.r * 0.8 + g.a * 0.5 - vObj.y * 0.22);
      diffuseColor.rgb = mix(vec3(0.88, 0.76, 0.56), vec3(0.74, 0.20, 0.026), coat);
      rough = mix(0.62, 0.25, coat);
      diffuseColor.rgb *= 1.0 - 0.5 * uTight * smoothstep(1.46, 1.16, length(vSet.xz));`,
    normal: 'normal = normalize(normal + (grainAt(vObj * 0.35, vFacing).rgb - 0.5) * 0.5);',
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.08;',
  });
  const dummy = new Object3D();
  function folded(count, seed, y) {
    const r = rng(seed), m = new InstancedMesh(chunk, chunkMat, count);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU * 2.4 + r() * 0.35, d = i % 3 ? 1.02 + 0.2 * r() : 0.25 + 0.6 * r();
      dummy.position.set(Math.cos(a) * d, y + sag(Math.cos(a) * d, Math.sin(a) * d) + 0.03 * r(), Math.sin(a) * d);
      dummy.rotation.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5);
      dummy.scale.set(0.075 + 0.035 * r(), 0.052 + 0.016 * r(), 0.075 + 0.03 * r());
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    }
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // The crown: loose shreds and crumbs, heaped by letting each one settle on what is already there.
  const crownMat = material({ color: 0xffffff, roughness: 0.58, sheen: 0.3, sheenRoughness: 0.6 }, {
    uniforms,
    vertPars: 'uniform float uBroil, uSizzle, uTime;',
    vert: `
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 31.0 + instanceMatrix[3].z * 17.0;
        // Heat softens it: strands slump, swell and run into one another.
        transformed = (transformed + normal * 0.022 * uBroil) * vec3(1.0, 1.0 - 0.30 * uBroil, 1.0);
        transformed.y += uSizzle * 0.10 * sin(uTime * 26.0 + ph) * max(0.0, sin(uTime * 5.0 + ph * 0.7));
      #endif`,
    fragPars: `${GRAIN} uniform float uBroil;`,
    color: `
      vec4 g = grainAt(vSet * 0.72 + 0.35, vec3(0.0, 1.0, 0.0)), g2 = grainAt(vSet * 1.9 + 0.2, vFacing);
      float high = smoothstep(0.02, 0.22, vSet.y);
      float heat = uBroil * 1.55 + (g.a - 0.5) * 4.2 + (g2.r - 0.5) * 2.2 + high * 1.20 - 1.32;
      vec3 raw = mix(vec3(0.89, 0.79, 0.61), vec3(0.97, 0.92, 0.81), g2.g + 0.25);
      raw = mix(raw, vec3(0.86, 0.36, 0.09), 0.62 * smoothstep(0.045, -0.01, vSet.y + (g2.r - 0.5) * 0.05));
      raw *= mix(vec3(1.0), vec3(1.0, 0.92, 0.74), uBroil);
      vec3 c = mix(raw, vec3(0.94, 0.70, 0.34), smoothstep(-0.60, 0.10, heat) * uBroil);
      c = mix(c, vec3(0.80, 0.42, 0.095), 0.75 * smoothstep(0.25, 0.75, heat));
      c = mix(c, vec3(0.40, 0.140, 0.028), 0.9 * smoothstep(0.85, 1.25, heat));
      // Depth in the heap: strands near the bottom see less sky.
      diffuseColor.rgb *= c * mix(vec3(0.66, 0.50, 0.34), vec3(1.0), smoothstep(-0.035, 0.11, vSet.y + (g2.r - 0.5) * 0.05));
      rough = mix(0.62, 0.34, uBroil * smoothstep(-0.3, 0.4, heat));`,
    normal: 'normal = normalize(normal + (grainAt(vObj * 0.9 + vSet, vFacing).rgb - 0.5) * 0.9);',
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.20, 0.155, 0.095);',
  });
  const DEEP = new Color(0.62, 0.46, 0.28), tint = new Color();
  const crown = new Group(), shreds = [], heap = new Float32Array(48 * 48);
  const cell = (v) => clamp(Math.floor((v / R + 1) * 24), 0, 47);
  const kinds = [];
  // Each kind is a pinch of short, flat curls lying across one another.
  for (let k = 0; k < 6; k++) {
    kinds.push(mergeGeometries(Array.from({ length: 3 + (k % 3) }, (_, j) => {
      const s = k * 7.3 + j * 3.1, bend = 0.05 + 0.13 * rand(), yaw = rand() * TAU, c = Math.cos(yaw), n = Math.sin(yaw);
      const x = (rand() - 0.5) * 0.8, y = 0.035 * j, z = (rand() - 0.5) * 0.8, thick = 0.068 + 0.030 * rand();
      const end = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t); // blunt tips
      return tube(6, 4, (i, o) => {
        const t = end(i), u = (t - 0.5) * 0.50, w = bend * Math.sin(t * 3.6 + s) + 0.05 * noise(t * 5, s, 4);
        o[0] = x + c * u - n * w; o[1] = y + bend * Math.sin(t * Math.PI) * 0.45 + 0.03 * noise(t * 4, s); o[2] = z + n * u + c * w;
      }, (i, a) => thick * Math.pow(Math.sin(Math.PI * end(i)), 0.3) * (1 + 0.8 * noise(end(i) * 5, Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3)) * (0.40 + 0.60 * Math.abs(Math.cos(a))));
    })));
  }
  const crumb = revolve(5, 6, (i, a, o) => {
    const p = (i / 4) * Math.PI, w = 1 + 0.5 * noise(Math.sin(p) * Math.cos(a) * 2, Math.cos(p) * 2, Math.sin(p) * Math.sin(a) * 2);
    o[0] = Math.sin(p) * w; o[1] = Math.cos(p) * w * 0.8;
  });
  const total = kit.small ? 430 : 500, crumbs = kit.small ? 400 : 560;
  const bundles = [...kinds, crumb].map((geo, k) => {
    const n = k < 6 ? Math.ceil(total / 6) : crumbs, m = new InstancedMesh(geo, crownMat, n);
    m.instanceMatrix.setUsage(DynamicDrawUsage); m.receiveShadow = true; m.frustumCulled = false;
    crown.add(m);
    return m;
  });
  const order = [];
  bundles.forEach((m, k) => { for (let i = 0; i < m.count; i++) order.push([k, i]); });
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach(([k, i], n) => {
    let x, z, tries = 0;
    do { // open patches let the masala show through
      const a = rand() * TAU, d = 1.30 * Math.pow(rand(), 0.60); x = Math.cos(a) * d; z = Math.sin(a) * d;
    } while (noise(x * 2.1 + 3, z * 2.1, 7) < 0.12 * Math.hypot(x, z) - 0.24 && ++tries < 5);
    const length = k < 6 ? 0.19 + 0.11 * rand() : 0, yaw = rand() * TAU, c = Math.cos(yaw) * length * 0.35, s = -Math.sin(yaw) * length * 0.35;
    const cells = [cell(z) * 48 + cell(x), cell(z + s) * 48 + cell(x + c), cell(z - s) * 48 + cell(x - c)];
    const h0 = heap[cells[0]], h1 = heap[cells[1]], h2 = heap[cells[2]], rest = Math.max(h0, (h1 + h2) / 2);
    const pitch = k < 6 ? clamp(Math.atan2(h1 - h2, length * 0.9 + 0.01), -0.55, 0.55) + (rand() - 0.5) * 0.12 : 0;
    for (const q of cells) heap[q] = Math.min(0.30, Math.max(heap[q], rest) + (k < 6 ? 0.011 : 0.004));
    shreds.push({
      m: bundles[k], i, x, z, y: rest + 0.012 + sag(x, z), yaw, pitch, roll: rand() * TAU,
      size: k < 6 ? length : 0.016 + 0.024 * rand() ** 2, loose: k < 6,
      delay: 0.75 * (n / order.length) + 0.12 * rand(), from: 1.5 + 0.7 * rand(), spin: (rand() - 0.5) * 5,
    });
  });
  // Whatever ends up buried sees less light.
  for (const s of shreds) s.m.setColorAt(s.i, tint.setScalar(1).lerp(DEEP, smooth(0.005, 0.045, heap[cell(s.z) * 48 + cell(s.x)] + sag(s.x, s.z) - s.y)));
  uniforms.uHeap = { value: own(kit.mask(heap.map((h) => Math.min(1, h * 8)), 48)) };
  // fall: seconds since fresh paneer was thrown, shrink: 1 normally, 0 when cleared away.
  function setCrown(fall, shrink) {
    for (const s of shreds) {
      const landed = shrink === 1 && fall > s.delay + 0.7;
      if (landed && s.landed) continue;
      s.landed = landed;
      const t = Math.max(0, fall - s.delay), gone = Math.min(1, (6.5 * t * t) / s.from), up = (1 - gone) * s.from;
      dummy.position.set(s.x, s.y + up, s.z);
      dummy.rotation.set(s.roll * (s.loose ? 0.03 : 1) + up * s.spin, s.yaw, s.pitch + up * s.spin * 0.4, 'YZX');
      dummy.scale.setScalar(gone > 0 ? s.size * shrink : 0);
      dummy.updateMatrix(); s.m.setMatrixAt(s.i, dummy.matrix);
    }
    for (const b of bundles) b.instanceMatrix.needsUpdate = true;
  }
  setCrown(99, 1);
  yield;

  // Blisters that swell and collapse under the heat.
  const dome = revolve(6, 11, (i, a, o) => { const p = (i / 5) * Math.PI * 0.55; o[0] = Math.sin(p) * (1 + 0.12 * around(a, 1.5, 2)); o[1] = Math.cos(p) * 0.8 - 0.1; });
  const pops = [], popMesh = new InstancedMesh(dome, crownMat, 54);
  popMesh.receiveShadow = true; popMesh.frustumCulled = false; crown.add(popMesh);
  for (let i = 0; i < 54; i++) {
    const a = rand() * TAU, d = 1.05 * Math.sqrt(rand()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    pops.push({ x, z, y: heap[cell(z) * 48 + cell(x)] + sag(x, z) - 0.012, r: 0.028 + 0.045 * rand() ** 2, at: 0.25 + 0.6 * rand(), tilt: (rand() - 0.5) * 0.6 });
  }
  function setPops(b) {
    pops.forEach((p, i) => {
      const t = (b - p.at) / 0.12, s = t <= 0 ? 0 : t < 1 ? smooth(0, 1, t) * 1.15 : lerp(1.15, 0.8, smooth(1, 1.8, t));
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(p.tilt, p.at * 40, 0);
      dummy.scale.set(p.r * (s > 0 ? 0.6 + 0.4 * s : 0), p.r * s, p.r * (s > 0 ? 0.6 + 0.4 * s : 0));
      dummy.updateMatrix(); popMesh.setMatrixAt(i, dummy.matrix);
    });
    popMesh.instanceMatrix.needsUpdate = true; popMesh.visible = b > 0;
  }
  setPops(0);

  // Garnish.
  const onTop = ([x, z, ...rest]) => [x, heap[cell(z) * 48 + cell(x)] + sag(x, z) + 0.06, z, ...rest];
  const garnish = createGarnish(kit,
    [[0.20, 0.28, 0.5, 0.40, 0.10, -0.06], [-0.50, -0.26, 2.3, 0.31, -0.08, 0.10], [0.62, -0.52, -1.2, 0.25, 0.06, 0.04], [-0.22, 0.80, 3.9, 0.22, 0.08, 0.10]].map(onTop),
    [[-0.32, 0.30, 0.6, 0.27, 0.25, -0.2], [0.55, 0.02, 2.4, 0.24, -0.2, 0.25], [-0.02, -0.55, 4.0, 0.25, 0.15, 0.2], [0.66, 0.62, 5.3, 0.20, 0.3, 0.1], [-0.88, 0.12, 1.5, 0.19, -0.2, -0.2]].map(onTop));

  // The grill element.
  const heat = { value: 0 };
  const coilMat = material({ color: 0x2b2624, roughness: 0.5, transparent: true, opacity: 0 }, {
    uniforms: { uHeat: heat }, fragPars: 'uniform float uHeat;',
    color: 'diffuseColor.rgb *= 1.0 - 0.9 * uHeat;',
    glow: 'float core = pow(clamp(normal.z, 0.0, 1.0), 1.5); totalEmissiveRadiance += uHeat * mix(vec3(0.75, 0.035, 0.004), vec3(1.0, 0.33, 0.055), core);',
  });
  const coil = new Mesh(tube(150, 7, (t, o) => {
    const turn = 0.9 + t * 3 * TAU, r = 1.10 - 0.25 * t * 3; o[0] = Math.cos(turn) * r; o[1] = 0; o[2] = Math.sin(turn) * r;
  }, (t) => 0.019 * Math.sqrt(clamp(Math.min(t, 1 - t) * 90))), coilMat);
  coil.visible = false;
  const heatLight = kit.ember;

  const layers = [
    { name: 'Speckled stoneware', from: 'Serving plate', y0: 0, lift: 0, r: 1.86, h: 0.1, items: [plate] },
    { name: 'Whole-wheat roti', from: 'North Indian', y0: 0.090, lift: 0.50, r: 1.4, h: 0.03, items: [sheets[0]] },
    { name: 'Paneer butter masala', from: 'Punjabi, with a hint of rose', y0: 0.118, lift: 1.00, r: 1.33, h: 0.13, items: [sauceA, folded(26, 8, 0.115)] },
    { name: 'Second roti', from: 'In place of Italian pasta', y0: 0.300, lift: 1.50, r: 1.4, h: 0.03, items: [sheets[1]] },
    { name: 'Paneer butter masala', from: 'Punjabi', y0: 0.328, lift: 2.02, r: 1.33, h: 0.13, items: [sauceB, folded(26, 14, 0.110)] },
    { name: 'Top roti, masala glaze', from: 'North Indian', y0: 0.516, lift: 2.60, r: 1.4, h: 0.06, items: [sheets[2], smear] },
    { name: 'Shredded paneer', from: 'Indian, in place of mozzarella', y0: 0.588, lift: 3.22, r: 1.25, h: 0.12, items: [crown] },
    { name: 'Cilantro and rose petals', from: 'Fresh garnish', y0: 0.588, lift: 3.78, r: 0.95, h: 0.16, items: [garnish.group] },
  ].map((l) => { l.group = new Group(); l.group.add(...l.items); group.add(l.group); return l; });
  smear.position.y = 0.018;
  group.add(coil);

  // `hold` stands in for the animation when motion is reduced: fresh paneer for a moment, then the broiled top.
  let clock = -1, hold = 0, broiled = false, again = false, fell = true;
  const finish = () => { clock = -1; hold = 0; uniforms.uCover.value = 1; uniforms.uBroil.value = 1; uniforms.uSizzle.value = 0; coil.visible = false; heatLight.intensity = 0; coilMat.opacity = 0; setCrown(99, 1); setPops(1); garnish.pose(1); };
  return {
    group, layers, foot: 1.42, tilt: 0.47, action: 'Broil the paneer', again: 'Broil it again', headroom: 1.35, ambient: false,
    said: 'The paneer blisters and turns golden.',
    // Returns the seconds until the paneer is golden.
    trigger(instant) {
      again = broiled; broiled = true;
      if (instant) {
        finish();
        if (again) { hold = 0.9; uniforms.uBroil.value = 0; setPops(0); }
        return hold;
      }
      clock = again ? 0 : 1.6; fell = !again;
      return again ? 4.9 : 3.3;
    },
    get busy() { return clock >= 0 || hold > 0; },
    // How much the frame should open up for the element above the dish.
    get reach() { return clock < 0 ? 0 : smooth(1.6, 2.2, clock) * (1 - smooth(5.0, 5.7, clock)) + (fell ? 0 : 0.9 * smooth(0.1, 0.4, clock) * (1 - smooth(1.4, 1.7, clock))); },
    steam: () => (clock < 0 ? 0 : 0.7 * smooth(3.0, 4.4, clock) * (1 - smooth(5.4, 6.6, clock))),
    // A click on the crown versus the greens on top of it.
    pick: (x, z, i) => (i < 6 ? i : garnish.near(x, z, 0.17) ? 7 : 6),
    update(dt, explode) {
      uniforms.uTight.value = 1 - smooth(0.02, 0.4, explode);
      if (hold > 0) { hold -= dt; if (hold <= 0) finish(); }
      if (clock < 0) return;
      clock += dt; uniforms.uTime.value += dt;
      if (!fell) {
        // Clear the golden top away, then throw on fresh paneer.
        if (clock < 0.35) { const s = 1 - smooth(0, 0.32, clock); setCrown(99, s); garnish.pose(s); uniforms.uCover.value = s; setPops(1 - 0.999 * smooth(0, 0.2, clock)); }
        else { uniforms.uBroil.value = 0; setPops(0); setCrown(clock - 0.35, 1); uniforms.uCover.value = smooth(0.8, 1.7, clock); if (clock > 1.85) { fell = true; setCrown(99, 1); } }
      }
      const c = clock - 1.6;
      if (c > 0) {
        const glow = smooth(0.15, 0.9, c) * (1 - smooth(3.1, 3.7, c)), shown = smooth(0, 0.35, c) * (1 - smooth(3.4, 3.9, c));
        coil.visible = shown > 0; coilMat.opacity = shown; heat.value = glow;
        coil.position.y = 1.36 + 0.35 * (1 - smooth(0, 0.7, c)) + 0.35 * smooth(3.2, 3.9, c);
        heatLight.intensity = 2.2 * glow; heatLight.position.y = 1.45;
        const b = smooth(0.7, 3.3, c); uniforms.uBroil.value = b; uniforms.uSizzle.value = smooth(0.8, 1.3, c) * (1 - smooth(2.9, 3.6, c)); setPops(b);
        // The greens step out of the heat and drop back on at the end.
        const greens = Math.max(again ? 0 : 1 - smooth(0, 0.3, c), smooth(4.0, 4.5, c)); garnish.pose(greens, 0.12 * (1 - greens));
        if (c > 5) finish();
      }
    },
    dispose() { trash.forEach((t) => t.dispose()); },
  };
}
