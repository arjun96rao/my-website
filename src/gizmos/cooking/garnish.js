// Cilantro and rose, used on both dishes.
import { DoubleSide, Group, Mesh } from 'three';
import { material, noise, skin, tube, GRAIN } from './organic.js';

function blade(seed) {
  // One cilantro leaflet: a fan of three lobes with toothed ends.
  return skin(9, 61, (i, j, o) => {
    const s = i / 8, a = ((j / 60) * 2 - 1) * 2.15;
    const lobes = 0.46 + 0.54 * Math.pow(Math.abs(Math.cos(a * 1.42)), 0.7);
    const teeth = 1 - 0.20 * Math.pow(Math.abs(Math.sin(a * 5.6 + seed)), 1.6);
    const r = s * lobes * teeth * (1 - 0.18 * Math.abs(a) / 2.15);
    o[0] = Math.sin(a) * r * 0.92;
    o[2] = -Math.cos(a) * r;
    o[1] = 0.16 * s * s * noise(a * 1.3 + seed, seed) + 0.10 * r * Math.abs(Math.sin(a * 1.42)) - 0.16 * s * s * s;
  }, { wrap: false, flip: true });
}

export function createGarnish(kit) {
  const leafGeo = [blade(1.3), blade(4.1), blade(7.7)];
  const stemGeo = tube(8, 6, (t, o) => { o[0] = 0.10 * Math.sin(t * 2.4); o[1] = 0.05 * Math.sin(t * 3.1); o[2] = t; }, (t) => 0.034 - 0.012 * t);
  const petalGeo = [0, 1].map((seed) => skin(16, 19, (i, j, o) => {
    const v = i / 15, u = (j / 18) * 2 - 1;
    const w = 0.60 * Math.pow(Math.sin(Math.PI * Math.min(0.94, 0.05 + v * 0.80)), 0.72);
    o[0] = u * w;
    o[2] = v * (1 - 0.10 * u * u) - 0.5 + 0.05 * (1 - Math.abs(u)) * -Number(v > 0.95);
    o[1] = 0.34 * u * u * w + 0.30 * Math.pow(v - 0.45, 2) - 0.32 * Math.pow(v, 5) * (0.5 + 0.5 * u * u)
      + 0.09 * noise(u * 2.2 + seed * 5, v * 2.4, seed);
  }, { wrap: false, flip: true }));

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
  const petalMat = material({ color: 0xffffff, roughness: 0.52, side: DoubleSide, sheen: 0.7, sheenRoughness: 0.4, sheenColor: 0xffb3c4 }, {
    uniforms, fragPars: GRAIN,
    color: `
      float v = vObj.z + 0.5;
      vec4 g = grainAt(vec3(vObj.x * 1.4, 0.0, vObj.z * 0.25), vec3(0.0, 1.0, 0.0));
      diffuseColor.rgb = mix(vec3(0.80, 0.34, 0.36), vec3(0.56, 0.040, 0.105), smoothstep(0.0, 0.75, v + (g.b - 0.5) * 0.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.022, 0.060), smoothstep(0.80, 1.05, v + (g.r - 0.5) * 0.4) * 0.7);`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.10;',
  });

  function sprig(size, seed) {
    const g = new Group();
    [[0, 0, -0.32, 0.62], [1.15, 0.20, -0.02, 0.50], [-1.10, -0.20, 0.02, 0.52]].forEach(([yaw, x, z, s], i) => {
      const m = new Mesh(leafGeo[(i + seed) % 3], leafMat);
      m.position.set(x, 0.03 * i, z); m.rotation.set(0.12 * (i - 1), -yaw, 0.16 * (i - 1)); m.scale.setScalar(s);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    });
    const stem = new Mesh(stemGeo, leafMat);
    stem.position.z = -0.36; stem.scale.setScalar(0.95); stem.castShadow = true;
    g.add(stem);
    g.scale.setScalar(size);
    return g;
  }
  function petal(size, seed) {
    const m = new Mesh(petalGeo[seed % 2], petalMat);
    m.scale.setScalar(size); m.castShadow = m.receiveShadow = true;
    return m;
  }
  return { sprig, petal };
}
