// Rajma shakshuka: cast iron, a simmering tomato and onion masala, kidney beans, eggs, a chili-ghee tadka.
import { DoubleSide, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, Mesh, Object3D, Path, Shape, Vector4 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOMATO } from './bake.js';
import { GRAIN, TAU, around, clamp, fbm, lerp, material, noise, revolve, rng, smooth, tube } from './organic.js';
import { createGarnish } from './garnish.js';

const PAN = 1.47, LEVEL = 0.30, BUBBLES = 12, GRAVITY = 13;
const NESTS = [[0.60, 0.42], [-0.68, 0.30], [0.04, -0.70]];

// Moving liquid: rising and bursting bubbles, plus the ring left by a falling egg. Returns height and slope.
const LIQUID = /* glsl */ `
uniform vec4 uBubbles[${BUBBLES}];
uniform vec4 uSplash;
vec3 liquid(vec2 p) {
  vec3 h = vec3(0.0);
  for (int i = 0; i < ${BUBBLES}; i++) {
    vec4 b = uBubbles[i];
    if (b.z <= 0.0) continue;
    vec2 q = (p - b.xy) / b.z;
    float d = length(q);
    if (d > 2.6) continue;
    float up = min(1.0, b.w), left = 1.0 - max(0.0, b.w - 1.0);
    if (left >= 1.0) {
      float dome = sqrt(max(0.0, 1.0 - d * d)), skirt = 0.14 * exp(-d * d * 1.4);
      h += up * up * vec3(b.z * (0.80 * dome + skirt), q * -((d < 1.0 ? 0.80 / max(dome, 0.05) : 0.0) + 2.8 * skirt));
    } else {
      float w = d - (1.0 - left) * 1.9, ring = 0.30 * exp(-w * w * 9.0), dent = 0.22 * exp(-d * d * 3.0);
      h += left * vec3(b.z * (ring - dent), q * (6.0 * dent - 18.0 * w * ring / max(d, 0.01)));
    }
  }
  if (uSplash.w > 0.0) {
    vec2 q = p - uSplash.xy;
    float d = length(q), w = d - uSplash.z * 0.95, ring = 0.075 * exp(-w * w * 46.0), dent = 0.07 * exp(-d * d * 14.0 - uSplash.z * 6.0);
    h += uSplash.w * vec3(ring * cos(w * 19.0) - dent, q * (28.0 * dent - ring * (92.0 * w * cos(w * 19.0) + 19.0 * sin(w * 19.0)) / max(d, 0.01)));
  }
  return h;
}`;

function eggPoint(p, out) { // long axis along x, blunt end at +x
  const w = Math.sin(p) * (1 + 0.14 * Math.cos(p));
  out[0] = Math.cos(p) * 0.315; out[1] = w * 0.235;
}

// Yields between pieces of work, so that it can be spread over idle moments.
export function* createShakshuka(kit) {
  const { baker, grain } = kit, trash = [], group = new Group(), rand = rng(21), dummy = new Object3D();
  const bubbles = Array.from({ length: BUBBLES }, () => new Vector4(0, 0, 0, 0)), splash = new Vector4(0, 0, 0, 0);
  const uniforms = { uGrain: { value: grain }, uBubbles: { value: bubbles }, uSplash: { value: splash }, uTight: { value: 1 }, uTime: { value: 0 } };
  const mesh = (geo, mat) => { const m = new Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; };

  yield baker.warm(TOMATO);

  // Skillet: one continuous casting, inside floor to outside base, with two pouring lips.
  const line = [[0, 0.055], [0.8, 0.055], [1.24, 0.058], [1.35, 0.082], [1.41, 0.16], [1.47, 0.30], [1.525, 0.435], [1.545, 0.468], [1.58, 0.480], [1.622, 0.468], [1.632, 0.440], [1.612, 0.405], [1.578, 0.33], [1.535, 0.20], [1.48, 0.06], [1.42, 0.012], [1.30, 0.0], [0.4, 0.0]];
  const HANDLE = 0.62; // radians, towards the viewer's right
  const iron = (sauced) => material({ color: 0xffffff, roughness: 0.5, metalness: 0.55 }, {
    uniforms: { ...uniforms, uSauced: { value: sauced } }, fragPars: `${GRAIN} uniform float uSauced;`,
    color: `
      vec4 g = grainAt(vObj * 0.7, vFacing), g2 = grainAt(vObj * 3.1, vFacing);
      diffuseColor.rgb = mix(vec3(0.030, 0.028, 0.027), vec3(0.075, 0.068, 0.062), g.a * 0.7 + g2.r * 0.3);
      rough = mix(0.42, 0.70, g.r * 0.6 + g2.g * 0.4);
      float inside = step(length(vObj.xz), 1.53) * step(0.03, vObj.y) * step(dot(vFacing.xz, vObj.xz), 0.05) * uSauced;
      float lick = inside * smoothstep(0.40, 0.33, vObj.y + (g.a - 0.5) * 0.16 + (g.g - 0.5) * 0.05);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.022, 0.006), lick * 0.75);
      rough = mix(rough, 0.28, lick * 0.7);`,
    normal: 'normal = normalize(normal + (grainAt(vObj * 2.6, vFacing).rgb - 0.5) * 0.26 + (grainAt(vObj * 0.6, vFacing).rgb - 0.5) * 0.10);',
  });
  const pan = mesh(revolve(52, 144, (i, a, o) => {
    const t = (i / 51) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(t)), f = t - k;
    const p0 = line[Math.max(0, k - 1)], p1 = line[k], p2 = line[k + 1], p3 = line[Math.min(line.length - 1, k + 2)];
    const c = (n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * f + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * f * f + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * f ** 3);
    let r = Math.max(0, c(0)), y = Math.max(0, c(1));
    for (const side of [HANDLE + Math.PI / 2, HANDLE - Math.PI / 2]) {
      let e = Math.abs(a - ((side + TAU) % TAU)); if (e > Math.PI) e = TAU - e;
      const s = Math.exp(-((e / 0.13) ** 2)) * smooth(0.22, 0.47, y) * smooth(1.35, 1.5, r);
      r += 0.095 * s; y -= 0.030 * s;
    }
    o[0] = r; o[1] = y;
  }), iron(1));

  const outline = new Shape();
  outline.moveTo(-0.10, -0.34);
  outline.bezierCurveTo(0.10, -0.22, 0.16, -0.125, 0.36, -0.115);
  outline.bezierCurveTo(0.70, -0.105, 0.92, -0.150, 1.12, -0.165);
  outline.bezierCurveTo(1.42, -0.185, 1.42, 0.185, 1.12, 0.165);
  outline.bezierCurveTo(0.92, 0.150, 0.70, 0.105, 0.36, 0.115);
  outline.bezierCurveTo(0.16, 0.125, 0.10, 0.22, -0.10, 0.34);
  outline.closePath();
  const hole = new Path();
  hole.moveTo(0.86, 0);
  hole.bezierCurveTo(0.96, -0.060, 1.05, -0.090, 1.14, -0.080);
  hole.bezierCurveTo(1.27, -0.066, 1.27, 0.066, 1.14, 0.080);
  hole.bezierCurveTo(1.05, 0.090, 0.96, 0.060, 0.86, 0);
  outline.holes.push(hole);
  let grip = new ExtrudeGeometry(outline, { depth: 0.030, bevelEnabled: true, bevelThickness: 0.026, bevelSize: 0.026, bevelOffset: -0.02, bevelSegments: 4, curveSegments: 16 });
  grip.deleteAttribute('uv'); grip.deleteAttribute('normal');
  grip = mergeVertices(grip, 1e-4);
  grip.rotateX(-Math.PI / 2); grip.computeVertexNormals();
  const handle = new Group(), gripMesh = mesh(grip, iron(0));
  gripMesh.position.set(1.60, 0.385, 0); gripMesh.rotation.z = 0.085;
  handle.add(gripMesh); handle.rotation.y = -HANDLE;

  yield;

  // Where things sit, painted soft so the sauce can darken around them.
  const S = 256, occ = new Float32Array(S * S);
  function press(x, z, r, k) {
    const cx = (x / 1.55 * 0.5 + 0.5) * S, cz = (z / 1.55 * 0.5 + 0.5) * S, R = r / 3.1 * S, m = Math.ceil(R * 2);
    for (let j = Math.max(0, Math.floor(cz - m)); j < Math.min(S, cz + m); j++) for (let i = Math.max(0, Math.floor(cx - m)); i < Math.min(S, cx + m); i++) {
      const d = Math.hypot(i - cx, j - cz) / R; if (d < 2) { const q = j * S + i; occ[q] = Math.max(occ[q], k * (1 - smooth(0.55, 1.9, d))); }
    }
  }

  // Sauce
  const tex = baker.surface(TOMATO, { size: kit.detail, span: 1.58, uniforms: { uSeed: 5.0 } });
  trash.push(tex);
  yield;
  const TOP = 48;
  const sauceGeo = revolve(TOP + 7, 128, (i, a, o) => {
    const edge = PAN + 0.012 * around(a, 6, 2), under = i - TOP;
    if (under <= 0) {
      const s = i / TOP, r = s * edge, x = Math.cos(a) * r, z = Math.sin(a) * r;
      let y = 0.055 * fbm(x * 2.3 + 1, z * 2.3, 4, 3) + 0.020 * noise(x * 7, z * 7, 1);
      for (const n of NESTS) y -= 0.030 * Math.exp(-(((x - n[0]) ** 2 + (z - n[1]) ** 2) / 0.16));
      o[0] = r; o[1] = y * (1 - s ** 10) + 0.022 * s ** 30;
      return;
    }
    const t = under / 6;
    o[0] = edge + 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.6)) - 0.30 * t * t; o[1] = 0.022 - 0.20 * Math.sin(t * Math.PI / 2);
  }, 1.58);
  const sauceMat = material({ map: tex.map, normalMap: tex.normalMap, bakedRoughness: true, roughness: 1, clearcoat: 0.9, clearcoatRoughness: 0.10 }, {
    uniforms,
    vertPars: LIQUID,
    vert: 'if (normal.y > 0.2) transformed.y += liquid(position.xz).x;',
    fragPars: `${LIQUID} uniform sampler2D uOcc; uniform float uTight;`,
    color: `
      float shade = texture2D(uOcc, vObj.xz / 3.1 + 0.5).r;
      float brim = smoothstep(1.30, 1.47, length(vObj.xz));
      vec3 wave = liquid(vObj.xz);
      float lq = wave.x;
      float wall = smoothstep(0.7, 0.2, abs(vFacing.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.045, 0.008), wall * 0.85);
      diffuseColor.rgb *= 1.0 - uTight * (0.62 * shade + 0.35 * brim);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 1.7, 1.4) + vec3(0.03, 0.006, 0.0), clamp(lq * 14.0, 0.0, 0.8));
      rough = mix(rough, 0.16, clamp(lq * 20.0, 0.0, 1.0));`,
    normal: `
      if (vFacing.y > 0.2) {
        vec2 dl = clamp(wave.yz, -2.2, 2.2);
        normal = normalize(normal - normalMatrix * vec3(dl.x, 0.0, dl.y));
      }`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.14, 0.05, 0.02);',
  });
  const sauce = mesh(sauceGeo, sauceMat);

  // Soft onion and tomato pieces breaking the surface.
  const sliver = tube(9, 6, (t, o) => { o[0] = t - 0.5; o[1] = 0.16 * Math.sin(t * Math.PI); o[2] = 0.34 * Math.sin(t * Math.PI); }, (t, a) => 0.11 * Math.pow(Math.sin(Math.PI * clamp(0.04 + 0.92 * t)), 0.5) * (0.42 + 0.58 * Math.abs(Math.sin(a))));
  const softMat = material({ color: 0xffffff, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.12 }, {
    uniforms, fragPars: GRAIN,
    color: `vec4 g = grainAt(vSet * 0.8, vec3(0.0, 1.0, 0.0));
      diffuseColor.rgb *= mix(vec3(0.72, 0.22, 0.045), vec3(0.66, 0.105, 0.016), smoothstep(0.35, 0.65, g.r));`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.18, 0.08, 0.03);',
  });
  const onion = new InstancedMesh(sliver, softMat, 52);
  for (let i = 0; i < 52; i++) {
    const a = rand() * TAU, d = 1.36 * Math.sqrt(rand()), s = 0.12 + 0.12 * rand();
    dummy.position.set(Math.cos(a) * d, 0.012 + 0.02 * rand(), Math.sin(a) * d);
    dummy.rotation.set((rand() - 0.5) * 0.8, rand() * TAU, (rand() - 0.5) * 0.3); dummy.scale.set(s, s * 0.9, s); dummy.updateMatrix();
    onion.setMatrixAt(i, dummy.matrix);
  }
  onion.castShadow = onion.receiveShadow = true;
  yield;

  // Rajma. Bent, pinched at the eye, fat at both ends.
  const bean = revolve(14, 16, (i, a, o) => { const p = (i / 13) * Math.PI; o[0] = Math.sin(p); o[1] = Math.cos(p); });
  {
    const p = bean.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getY(i), v = p.getX(i), w = p.getZ(i), x = u * 0.110;
      const fat = 1.08 + 0.12 * u * u - 0.04 * u, pinch = Math.exp(-((u / 0.34) ** 2));
      let z = v * 0.064 * fat;
      if (v < 0) z += 0.0185 * pinch * v * v;
      z += -1.86 * x * x + 0.008;
      p.setXYZ(i, x, w * 0.058 * fat * (1 - 0.06 * pinch), z);
    }
    bean.computeVertexNormals();
  }
  const beanMat = material({ color: 0xffffff, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 }, {
    uniforms, fragPars: `${GRAIN} uniform float uTight;`,
    color: `
      vec4 g = grainAt(vec3(vObj.x * 1.3, vObj.y * 4.0, vObj.z * 4.0) + vSet * 0.6, vFacing);
      diffuseColor.rgb *= mix(vec3(0.085, 0.009, 0.008), vec3(0.235, 0.028, 0.017), smoothstep(0.25, 0.8, g.r * 0.6 + g.a * 0.5));
      float eye = smoothstep(1.0, 0.55, length(vec3(vObj.x / 0.030, vObj.y / 0.0145, (vObj.z + 0.039) / 0.020)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.27), eye * 0.8);
      float dip = smoothstep(0.045, -0.005, vSet.y + (g.b - 0.5) * 0.03);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.036, 0.007), dip * 0.8 * uTight);`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.03, 0.02);',
  });
  const beanAt = [];
  for (let tries = 0; tries < 6000 && beanAt.length < 120; tries++) {
    const a = rand() * TAU, d = 1.33 * Math.sqrt(rand()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (NESTS.some((n) => Math.hypot(x - n[0], z - n[1]) < 0.47)) continue;
    if (beanAt.some((b) => Math.hypot(x - b.x, z - b.z) < (tries < 2500 ? 0.165 : 0.125))) continue;
    const sunk = beanAt.length % 3 === 0; // a third lie half under the sauce
    beanAt.push({ x, z, y: (sunk ? -0.030 : 0.008) + 0.026 * rand(), yaw: rand() * TAU, roll: (rand() - 0.5) * 1.3, pitch: (rand() - 0.5) * 0.35, s: 0.92 + 0.22 * rand(), high: rand() });
    press(x, z, 0.10, sunk ? 0.5 : 0.85);
  }
  const beans = new InstancedMesh(bean, beanMat, beanAt.length);
  beans.instanceMatrix.setUsage(DynamicDrawUsage); beans.castShadow = beans.receiveShadow = true; beans.frustumCulled = false;
  const ripple = (x, z) => { // the same ring the sauce shader draws
    if (splash.w <= 0) return 0;
    const w = Math.hypot(x - splash.x, z - splash.y) - splash.z * 0.95;
    return splash.w * 0.075 * Math.exp(-w * w * 46) * Math.cos(w * 19);
  };
  function setBeans(open) {
    beanAt.forEach((b, i) => {
      const k = ripple(b.x, b.z);
      dummy.position.set(b.x, b.y + k + open * 0.10 * b.high, b.z); dummy.rotation.set(b.roll + k * 4, b.yaw, b.pitch + k * 3, 'YXZ'); dummy.scale.setScalar(b.s);
      dummy.updateMatrix(); beans.setMatrixAt(i, dummy.matrix);
    });
    beans.instanceMatrix.needsUpdate = true;
  }
  setBeans(0);
  yield;

  // Eggs
  function whiteGeometry(seed) {
    const top = 22;
    return revolve(top + 4, 128, (i, a, o) => {
      const lobe = 0.13 * around(a, 1.4, seed) + 0.075 * around(a, 3.4, seed + 4), lace = 0.030 * around(a, 10, seed + 1) + 0.016 * around(a, 24, seed + 2);
      const edge = 0.475 * (1 + lobe * 1.5 + lace);
      if (i > top) { const t = (i - top) / 3; o[0] = edge + 0.006 * Math.sin(t * Math.PI) - 0.05 * t * t; o[1] = 0.007 - 0.03 * t; return; }
      const s = Math.pow(i / top, 0.92), r = s * edge, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const mound = 0.060 * Math.exp(-((r / 0.27) ** 4)), body = 0.045 * Math.pow(Math.max(0, 1 - s * s), 0.55);
      const folds = 0.040 * smooth(0.25, 0.7, s) * (1 - smooth(0.86, 1, s)) * (0.35 + fbm(x * 4.2 + seed, z * 4.2, seed, 2) * 1.4);
      const frill = 0.024 * smooth(0.74, 0.96, s) * (0.5 + 0.9 * noise(Math.cos(a) * 11 + seed, Math.sin(a) * 11, s * 3));
      o[0] = r; o[1] = 0.008 + mound + body + folds + frill;
    });
  }
  const YOLK = 0.185;
  const yolkGeo = revolve(20, 36, (i, a, o) => { const p = (i / 19) * Math.PI, c = Math.cos(p); o[0] = Math.sin(p) * YOLK; o[1] = c * YOLK * (c > 0 ? 0.80 : 0.45); });
  const yolkMat = material({ color: 0xffffff, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.045 }, {
    uniforms, fragPars: GRAIN,
    color: `
      vec4 g = grainAt(vObj * 1.5, vec3(0.0, 1.0, 0.0));
      float up = clamp(vFacing.y, 0.0, 1.0);
      diffuseColor.rgb = mix(vec3(0.82, 0.225, 0.004), vec3(0.98, 0.42, 0.010), smoothstep(0.05, 0.95, up) + (g.a - 0.5) * 0.35);`,
    glow: 'totalEmissiveRadiance += vec3(0.34, 0.080, 0.0) * (0.35 + 0.65 * (1.0 - clamp(normal.z, 0.0, 1.0)));',
  });
  const eggs = NESTS.map((n, i) => {
    const set = { value: 1 }, seed = 3.1 + i * 5.7;
    const whiteMat = material({ color: 0xffffff, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.14, transparent: true }, {
      uniforms: { ...uniforms, uSet: set, uShift: { value: i * 0.37 } }, fragPars: `${GRAIN} uniform float uSet, uShift;`,
      color: `
        vec4 g = grainAt(vObj * 1.1 + uShift, vec3(0.0, 1.0, 0.0)), g2 = grainAt(vObj * 3.3, vec3(0.0, 1.0, 0.0));
        float thin = smoothstep(0.052, 0.006, vObj.y + (g.g - 0.5) * 0.030), out01 = length(vObj.xz) / 0.5;
        float cooked = smoothstep(0.0, 0.42, uSet * 1.5 - (1.0 - out01) * 0.7 - (g.a - 0.5) * 0.6 - 0.08);
        vec3 set = mix(vec3(0.93, 0.905, 0.84), vec3(0.84, 0.77, 0.64), g.a * 0.5);
        set = mix(set, vec3(0.86, 0.47, 0.20), thin * 0.42 * smoothstep(0.40, 0.72, g2.g + thin * 0.15));
        diffuseColor.rgb = mix(vec3(0.80, 0.52, 0.30), set, cooked);
        float hole = smoothstep(0.66, 0.74, g2.b) * smoothstep(0.62, 0.9, out01);
        diffuseColor.a = mix(0.26 + 0.1 * g.r, mix(1.0, 0.80, thin), cooked) * (1.0 - 0.6 * hole) * smoothstep(-0.022, 0.006, vObj.y);
        rough = mix(0.10, 0.36, cooked);`,
      normal: 'normal = normalize(normal + (grainAt(vObj * 1.7, vec3(0.0, 1.0, 0.0)).rgb - 0.5) * 0.09);',
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.13, 0.115, 0.095) * cooked;',
    });
    const white = mesh(whiteGeometry(seed), whiteMat), yolk = mesh(yolkGeo, yolkMat), nest = new Group();
    white.renderOrder = 2; yolk.renderOrder = 3; yolk.position.set(0.03 * Math.cos(seed), 0.068, 0.03 * Math.sin(seed));
    nest.position.set(n[0], 0.012, n[1]); nest.rotation.y = seed; nest.add(white, yolk);
    return { nest, white, yolk, set, full: i !== 0 };
  });
  NESTS.forEach((n) => press(n[0], n[1], 0.40, 0.42));
  yield;

  // Tadka: ghee tinted by chili, whole dried chilies, cumin.
  const gheeGeo = [0, 1, 2].map((k) => revolve(8, 40, (i, a, o) => {
    const s = i / 7; o[0] = s * (1 + 0.38 * around(a, 1.1, k * 3 + 1) + 0.05 * around(a, 3.0, k)); o[1] = 0.10 * Math.pow(Math.max(0, 1 - s * s), 0.6);
  }));
  const gheeMat = material({ color: 0x9c2200, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.86, depthWrite: false }, {
    uniforms, glow: 'totalEmissiveRadiance += vec3(0.10, 0.018, 0.0);',
  });
  const tadka = new Group();
  const pools = new Mesh(mergeGeometries([[0.62, -0.42, 0.20], [-0.30, 0.86, 0.17], [-0.92, -0.42, 0.19], [0.05, 0.10, 0.18], [1.12, 0.02, 0.10], [-0.42, -0.22, 0.09], [0.22, 1.12, 0.10], [-1.16, 0.12, 0.08], [0.66, -0.95, 0.10]].map(([x, z, s], i) => gheeGeo[i % 3].clone().scale(s, s * 0.9, s).rotateY(i * 1.9).translate(x, 0.012, z))), gheeMat);
  pools.renderOrder = 1; tadka.add(pools);
  const chiliMat = material({ color: 0xffffff, roughness: 0.30, clearcoat: 0.9, clearcoatRoughness: 0.14 }, {
    uniforms, fragPars: GRAIN,
    color: `vec4 g = grainAt(vObj * vec3(0.5, 2.2, 2.2), vFacing);
      diffuseColor.rgb = mix(vec3(0.15, 0.008, 0.005), vec3(0.43, 0.026, 0.012), smoothstep(0.2, 0.75, g.a * 0.6 + g.r * 0.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.13, 0.05), smoothstep(-0.36, -0.41, vObj.x));`,
    normal: 'normal = normalize(normal + (grainAt(vObj * vec3(0.7, 3.0, 3.0), vFacing).rgb - 0.5) * 0.45);',
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.03, 0.02);',
  });
  const chiliGeo = [0, 1, 2].map((k) => tube(30, 10,
    (t, o) => { o[0] = t * 1.0 - 0.5; o[1] = 0.02 * Math.sin(t * 7 + k); o[2] = 0.14 * Math.sin(t * 2.6 + k * 0.7) + 0.03 * Math.sin(t * 8 + k); },
    (t, a) => (t < 0.12 ? 0.014 + 0.004 * Math.cos(t * 60) : 0.062 * Math.pow(smooth(0.10, 0.24, t), 0.6) * Math.pow(1 - t, 0.55) * (1 + 0.22 * noise(t * 9, Math.cos(a) * 1.6 + k * 4, Math.sin(a) * 1.6) + 0.10 * noise(t * 24, a, k)))));
  const chilies = [[0.36, -0.22, 0.5, 0.62], [-0.44, 0.88, -0.35, 0.56], [-0.78, -0.62, 2.3, 0.60]];
  chilies.forEach(([x, z, yaw, s], i) => {
    const m = mesh(chiliGeo[i], chiliMat); m.position.set(x, 0.095, z); m.rotation.set(0.05, yaw, 0.04); m.scale.setScalar(s); tadka.add(m);
    press(x, z, 0.16, 0.35);
  });
  const seed = revolve(6, 6, (i, a, o) => { const p = (i / 5) * Math.PI; o[0] = Math.sin(p) * 0.24 * (1 + 0.12 * Math.cos(a * 4)); o[1] = Math.cos(p); });
  const cumin = new InstancedMesh(seed, material({ color: 0x4a2a10, roughness: 0.5, clearcoat: 0.4 }, { uniforms }), 90);
  for (let i = 0; i < 90; i++) {
    let x, z;
    do { const a = rand() * TAU, d = 1.3 * Math.sqrt(rand()); x = Math.cos(a) * d; z = Math.sin(a) * d; } while (NESTS.some((n) => Math.hypot(x - n[0], z - n[1]) < 0.40));
    dummy.position.set(x, 0.040 + 0.02 * rand(), z); dummy.rotation.set(Math.PI / 2 + (rand() - 0.5) * 0.4, 0, rand() * TAU); dummy.scale.setScalar(0.026 + 0.008 * rand());
    dummy.updateMatrix(); cumin.setMatrixAt(i, dummy.matrix);
  }
  cumin.receiveShadow = true; tadka.add(cumin);
  const sprigs = [[-0.14, -0.20, 0.8, 0.30], [0.98, -0.30, 2.6, 0.24], [-1.06, -0.12, -0.9, 0.24], [0.16, 0.66, 3.6, 0.28], [-0.52, -0.98, 4.4, 0.20]];
  const garnish = createGarnish(kit, sprigs.map(([x, z, yaw, s]) => [x, 0.105, z, yaw, s, 0.08, -0.06]));
  tadka.add(garnish.group); sprigs.forEach(([x, z]) => press(x, z, 0.14, 0.3));
  uniforms.uOcc = { value: kit.mask(occ, S) }; trash.push(uniforms.uOcc.value);
  yield;

  // The egg that falls.
  const crack = (a) => 0.10 * Math.abs(((a * 11 / TAU) % 1) * 2 - 1) - 0.05 + 0.035 * around(a, 3.2, 6);
  const point = [0, 0];
  const shellMat = material({ color: 0xffffff, roughness: 0.62, side: DoubleSide, sheen: 0.2 }, {
    uniforms, fragPars: GRAIN,
    color: `vec4 g = grainAt(vObj * 2.2, vFacing);
      diffuseColor.rgb = mix(vec3(0.60, 0.335, 0.185), vec3(0.70, 0.43, 0.265), g.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.19, 0.09), 0.5 * smoothstep(0.68, 0.76, g.b));
      if (!gl_FrontFacing) { diffuseColor.rgb = vec3(0.88, 0.83, 0.75); rough = 0.3; }`,
    normal: 'normal = normalize(normal + (grainAt(vObj * 4.0, vFacing).rgb - 0.5) * 0.08);',
  });
  const half = (side) => {
    const g = revolve(14, 66, (i, a, o) => {
      const end = Math.PI / 2 + crack(a) * 1.5, p = side > 0 ? lerp(0, end, i / 13) : lerp(Math.PI, end, i / 13);
      eggPoint(p, point); o[0] = point[1]; o[1] = point[0];
    });
    if (side < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
    g.rotateZ(-Math.PI / 2);
    g.translate(0, -0.235, 0);
    const pivot = new Group(), m = mesh(g, shellMat);
    pivot.add(m); return pivot;
  };
  const shell = new Group(), left = half(-1), right = half(1);
  shell.add(left, right); shell.visible = false;
  const rawMat = material({ color: 0xf3e3c4, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.42, depthWrite: false }, { uniforms, glow: 'totalEmissiveRadiance += vec3(0.05, 0.04, 0.025);' });
  const blob = new Mesh(revolve(24, 24, (i, a, o) => {
    const t = i / 23;
    // A drop: thin strand above, heavy belly below.
    const w = 0.030 * smooth(0, 0.06, t) + 0.235 * Math.pow(Math.sin(Math.PI * smooth(0.22, 1.0, t)), 0.8);
    o[0] = Math.max(0, w * (1 + 0.10 * around(a, 1.4, t * 3)) * (t > 0.999 ? 0 : 1)); o[1] = 0.62 - 0.88 * t;
  }), rawMat);
  blob.visible = false; blob.renderOrder = 4;
  const drops = new InstancedMesh(revolve(8, 10, (i, a, o) => { const p = (i / 7) * Math.PI; o[0] = Math.sin(p); o[1] = Math.cos(p); }), material({ color: 0xa8260a, roughness: 0.1, clearcoat: 1 }, { uniforms }), 14);
  drops.instanceMatrix.setUsage(DynamicDrawUsage); drops.visible = false; drops.frustumCulled = false; drops.castShadow = true;
  const spray = Array.from({ length: 14 }, (_, i) => ({ a: (i / 14) * TAU + rand() * 0.4, v: 0.5 + 0.6 * rand(), up: 1.6 + 1.3 * rand(), s: 0.012 + 0.018 * rand() }));

  const broth = new Group(); broth.add(sauce, onion);
  const eggLayer = new Group(); eggs.forEach((e) => eggLayer.add(e.nest));
  const layers = [
    { name: 'Cast iron skillet', from: 'Cooked and served in one pan', y0: 0, lift: 0, r: 1.62, h: 0.48, items: [pan, handle] },
    { name: 'Tomato and onion', from: 'The shakshuka base', y0: LEVEL, lift: 0.80, r: 1.47, h: 0.05, items: [broth] },
    { name: 'Rajma', from: 'Punjabi', y0: LEVEL, lift: 1.42, r: 1.40, h: 0.12, items: [beans] },
    { name: 'Eggs', from: 'North African and Middle Eastern', y0: LEVEL, lift: 1.98, r: 1.15, h: 0.18, items: [eggLayer] },
    { name: 'Chili-ghee tadka', from: 'Indian', y0: LEVEL, lift: 2.52, r: 1.25, h: 0.16, items: [tadka] },
  ].map((l) => { l.group = new Group(); l.group.add(...l.items); group.add(l.group); return l; });
  group.add(shell, blob, drops);

  // Free spots where the sauce can bubble.
  const spots = [];
  for (let i = 0; i < 900 && spots.length < 70; i++) {
    const a = rand() * TAU, d = 1.38 * Math.sqrt(rand()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    let room = 0.13;
    for (const b of beanAt) room = Math.min(room, Math.hypot(b.x - x, b.z - z) - 0.070);
    for (const n of NESTS) room = Math.min(room, Math.hypot(n[0] - x, n[1] - z) - 0.46);
    if (room > 0.03) spots.push([x, z, room]);
  }
  const speeds = bubbles.map(() => 1);
  function newBubble(i, age) {
    const s = spots[Math.floor(rand() * spots.length)];
    if (!s) return;
    bubbles[i].set(s[0], s[1], Math.min(0.10, s[2]) * (0.55 + 0.45 * rand()), age); speeds[i] = 0.9 + 1.3 * rand();
  }

  const DROP = 1.35;
  // `hold` stands in for the animation when motion is reduced: an open spot for a moment, then the set egg.
  let clock = -1, hold = 0, egg = eggs[0], next = 0, hit = 0, swap = false, eased = -1;
  function show(e, spread, tall, set) {
    e.nest.visible = spread > 0; e.white.scale.set(spread, tall, spread); e.set.value = set;
  }
  eggs.forEach((e) => { if (!e.full) e.nest.visible = false; });
  function done() { clock = -1; hold = 0; egg.full = true; show(egg, 1, 1, 1); egg.yolk.scale.setScalar(1); egg.nest.position.y = 0.012; shell.visible = blob.visible = drops.visible = false; splash.w = 0; setBeans(eased); }

  return {
    group, layers, foot: 1.40, handle: HANDLE, tilt: 0.66, interrupt: true, action: 'Crack an egg', again: 'Crack another', headroom: 1.9, ambient: true,
    said: 'The egg drops into the sauce, spreads and sets.',
    // Returns the seconds until the egg is set.
    trigger(instant) {
      if (clock >= 0 || hold > 0) done();
      egg = eggs[next]; next = (next + 1) % eggs.length; swap = egg.full;
      if (instant) {
        if (swap) { hold = 0.9; egg.nest.visible = false; } else done();
        return hold;
      }
      clock = swap ? 0 : 0.45; hit = 0;
      return swap ? 3.9 : 3.4;
    },
    get busy() { return clock >= 0 || hold > 0; },
    get reach() { return clock < 0 ? 0 : smooth(0.45, 1.05, clock) * (1 - smooth(1.75, 2.55, clock)); },
    steam: () => 0.75,
    pick(x, z, i) {
      if (i < 1) return 0;
      if (garnish.near(x, z, 0.13) || chilies.some((c) => Math.hypot(c[0] - x, c[1] - z) < 0.13)) return 4;
      for (const e of eggs) if (e.nest.visible && Math.hypot(e.nest.position.x - x, e.nest.position.z - z) < 0.43) return 3;
      for (const b of beanAt) if (Math.hypot(b.x - x, b.z - z) < 0.10) return 2;
      return 1;
    },
    update(dt, explode, calm, yaw) {
      uniforms.uTight.value = 1 - smooth(0.02, 0.35, explode);
      const open = smooth(0.1, 1, explode);
      if (!calm) for (let i = 0; i < BUBBLES; i++) {
        const b = bubbles[i];
        if (b.z <= 0) { if (rand() < dt * 2.5) newBubble(i, 0.01); continue; }
        b.w += dt * speeds[i] * (b.w > 1 ? 2.4 : 1);
        if (b.w >= 2) b.z = 0;
      }
      if (hold > 0) { hold -= dt; if (hold <= 0) done(); }
      if (clock < 0) { if (Math.abs(open - eased) > 1e-4) { eased = open; setBeans(open); } return; }
      eased = open;
      clock += dt;
      if (swap) { // the oldest egg is folded under before the new one lands
        const s = smooth(0, 0.55, clock); egg.nest.position.y = 0.012 - 0.24 * s; egg.white.scale.setScalar(1 - 0.35 * s);
        if (clock > 0.55) { swap = false; egg.nest.visible = false; egg.nest.position.y = 0.012; }
      }
      const c = clock - 0.45, x = egg.nest.position.x, z = egg.nest.position.z;
      if (c <= 0) return;
      const inn = smooth(0, 0.45, c), tap = c > 0.5 && c < 0.72 ? Math.sin((c - 0.5) * 57) * 0.035 : 0;
      const open2 = smooth(0.74, 1.12, c), away = smooth(1.5, 2.15, c);
      shell.visible = c < 2.15;
      shell.position.set(x, LEVEL + DROP + 0.95 * (1 - inn) + 2.4 * away * away + tap + 0.235, z);
      shell.rotation.set(0.10, 0.35 - yaw, 0.22 * (1 - inn) + tap * 1.2);
      right.rotation.z = 0.95 * open2; left.rotation.z = -0.95 * open2; right.position.x = 0.14 * open2 + 0.006 * (c > 0.6); left.position.x = -0.14 * open2 - 0.006 * (c > 0.6);

      const f = c - 0.84;
      if (f > 0 && !hit) {
        const y = LEVEL + DROP - 0.5 * GRAVITY * f * f, v = GRAVITY * f, stretch = 1 + Math.min(0.55, v * 0.075);
        blob.visible = true; blob.position.set(x, y, z); blob.scale.set(smooth(-0.05, 0.12, f) / Math.sqrt(stretch), stretch * (0.55 + 0.45 * smooth(0, 0.2, f)), smooth(-0.05, 0.12, f) / Math.sqrt(stretch));
        egg.nest.visible = true; egg.white.visible = false;
        egg.yolk.scale.set(0.92 / Math.sqrt(stretch), 1.25 * Math.sqrt(stretch), 0.92 / Math.sqrt(stretch));
        egg.nest.position.y = y - LEVEL - 0.10;
        if (y < LEVEL + 0.13) hit = f;
      }
      if (hit) {
        const t = f - hit;
        egg.nest.position.y = 0.012; egg.white.visible = true;
        // The white runs out fast, overshoots a little, then creeps.
        const run = 1 - Math.exp(-t * 5.2) * (Math.cos(t * 9) * 0.80);
        const wob = Math.exp(-t * 3.6) * Math.cos(t * 21);
        show(egg, clamp(run, 0.18, 1.06), 1 + 1.6 * Math.exp(-t * 6) * Math.abs(Math.cos(t * 9)) + 0.10 * wob, smooth(0.45, 2.6, t));
        egg.yolk.scale.set(1 + 0.20 * wob, 1 - 0.34 * wob, 1 + 0.20 * wob);
        const k = 1 - smooth(0, 0.16, t);
        blob.visible = k > 0; blob.position.y = LEVEL + 0.10 - 0.25 * (1 - k); blob.scale.set(0.8 + 0.8 * (1 - k), Math.max(0.01, k * 0.9), 0.8 + 0.8 * (1 - k));
        splash.set(x, z, t, Math.exp(-t * 1.9) * (1 - smooth(1.5, 2.0, t)));
        setBeans(open);
        drops.visible = t < 0.6;
        if (drops.visible) {
          spray.forEach((d, i) => {
            const r = 0.24 + d.v * t, y = LEVEL + 0.02 + d.up * t - 4.6 * t * t;
            dummy.position.set(x + Math.cos(d.a) * r, y, z + Math.sin(d.a) * r); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(y > LEVEL ? d.s : 0); dummy.updateMatrix(); drops.setMatrixAt(i, dummy.matrix);
          });
          drops.instanceMatrix.needsUpdate = true;
        }
        if (t > 2.8) done();
      }
    },
    dispose() { trash.forEach((t) => t.dispose()); },
  };
}
