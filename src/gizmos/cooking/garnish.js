// Cilantro and rose, used on both dishes.
import { DoubleSide, Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { material, noise, skin, tube, GRAIN } from './organic.js';

function blade(seed) {
  // One cilantro leaflet: a fan of three lobes with toothed ends.
  return skin(6, 33, (i, j, o) => {
    const s = i / 5, a = ((j / 32) * 2 - 1) * 2.15;
    const lobes = 0.46 + 0.54 * Math.pow(Math.abs(Math.cos(a * 1.42)), 0.7);
    const teeth = 1 - 0.20 * Math.pow(Math.abs(Math.sin(a * 5.6 + seed)), 1.6);
    const r = s * lobes * teeth * (1 - 0.18 * Math.abs(a) / 2.15);
    o[0] = Math.sin(a) * r * 0.92;
    o[2] = -Math.cos(a) * r;
    o[1] = 0.16 * s * s * noise(a * 1.3 + seed, seed) + 0.10 * r * Math.abs(Math.sin(a * 1.42)) - 0.16 * s * s * s;
  }, { wrap: false, flip: true });
}

const matrix = (x, y, z, rx, ry, rz, s) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(s, s, s));
// Three leaflets and a stem make a sprig.
const LEAVES = [[0, 0, -0.32, 0.62], [1.15, 0.20, -0.02, 0.50], [-1.10, -0.20, 0.02, 0.52]]
  .map(([yaw, x, z, s], i) => matrix(x, 0.03 * i, z, 0.12 * (i - 1), -yaw, 0.16 * (i - 1), s));
const STEM = matrix(0, 0, -0.36, 0, 0, 0, 0.95), PETAL = new Matrix4();

// Each sprig and petal is [x, y, z, yaw, size, tilt x, tilt z].
export function createGarnish(kit, sprigs, petals = []) {
  const uniforms = { uGrain: { value: kit.grain } };
  const leafMat = material({ color: 0xffffff, roughness: 0.46, side: DoubleSide, sheen: 0.4, sheenRoughness: 0.5 }, {
    uniforms, fragPars: GRAIN,
    color: `
      float ang = atan(vObj.x, -vObj.z), rad = length(vObj.xz);
      vec4 g = grainAt(vObj * 0.8 + 0.3, vec3(0.0, 1.0, 0.0));
      float vein = smoothstep(0.10, 0.0, abs(fract(ang * 1.36 + 0.5) - 0.5) * rad * 1.6) * 0.8
        + 0.35 * smoothstep(0.09, 0.0, abs(fract(rad * 6.0 - abs(sin(ang * 1.42)) * 1.6) - 0.5) - 0.05);
      diffuseColor.rgb = mix(vec3(0.050, 0.150, 0.014), vec3(0.150, 0.300, 0.032), g.r + (0.35 - rad * 0.4));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.42, 0.10), clamp(vein, 0.0, 1.0) * 0.45);
      if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.34, 0.12), 0.5);`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.13, 0.02);',
  });

  const group = new Group(), sets = [];
  const add = (geo, mat, slots) => {
    const mesh = new InstancedMesh(geo, mat, slots.length);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    group.add(mesh); sets.push({ mesh, slots });
  };
  [1.3, 4.1, 7.7].forEach((seed, k) => {
    add(blade(seed), leafMat, sprigs.flatMap((at, i) => LEAVES.filter((_, j) => (i + j) % 3 === k).map((part) => ({ at, part }))));
  });
  add(tube(5, 5, (t, o) => { o[0] = 0.10 * Math.sin(t * 2.4); o[1] = 0.05 * Math.sin(t * 3.1); o[2] = t; }, (t) => 0.034 - 0.012 * t), leafMat, sprigs.map((at) => ({ at, part: STEM })));

  if (petals.length) {
    const petalMat = material({ color: 0xffffff, roughness: 0.52, side: DoubleSide, sheen: 0.7, sheenRoughness: 0.4, sheenColor: 0xffb3c4 }, {
      uniforms, fragPars: GRAIN,
      color: `
        float v = vObj.z + 0.5;
        vec4 g = grainAt(vec3(vObj.x * 1.4, 0.0, vObj.z * 0.25), vec3(0.0, 1.0, 0.0));
        diffuseColor.rgb = mix(vec3(0.80, 0.34, 0.36), vec3(0.56, 0.040, 0.105), smoothstep(0.0, 0.75, v + (g.b - 0.5) * 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.022, 0.060), smoothstep(0.80, 1.05, v + (g.r - 0.5) * 0.4) * 0.7);`,
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.10;',
    });
    [0, 1].forEach((seed) => add(skin(12, 13, (i, j, o) => {
      const v = i / 11, u = (j / 12) * 2 - 1;
      const w = 0.60 * Math.pow(Math.sin(Math.PI * Math.min(0.94, 0.05 + v * 0.80)), 0.72);
      o[0] = u * w;
      o[2] = v * (1 - 0.10 * u * u) - 0.5 + 0.05 * (1 - Math.abs(u)) * -Number(v > 0.95);
      o[1] = 0.34 * u * u * w + 0.30 * Math.pow(v - 0.45, 2) - 0.32 * Math.pow(v, 5) * (0.5 + 0.5 * u * u)
        + 0.09 * noise(u * 2.2 + seed * 5, v * 2.4, seed);
    }, { wrap: false, flip: true }), petalMat, petals.filter((_, i) => i % 2 === seed).map((at) => ({ at, part: PETAL }))));
  }

  // Every piece grows and drops in its own place.
  function pose(scale, lift = 0) {
    group.visible = scale > 0;
    for (const { mesh, slots } of sets) {
      slots.forEach(({ at: [x, y, z, yaw, size, tx, tz], part }, i) => mesh.setMatrixAt(i, matrix(x, y + lift, z, tx, yaw, tz, size * scale).multiply(part)));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  pose(1);
  const spots = [...sprigs, ...petals];
  return { group, pose, near: (x, z, r) => spots.some((s) => Math.hypot(s[0] - x, s[2] - z) < r) };
}
