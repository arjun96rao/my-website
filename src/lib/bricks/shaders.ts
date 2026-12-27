export const DEPTH_VERT = `
attribute vec3 aPos;
uniform mat4 uLightMvp;
varying float vDepth;

void main() {
  vec4 clip = uLightMvp * vec4(aPos, 1.0);
  vDepth = clip.z * 0.5 + 0.5;
  gl_Position = clip;
}
`;

export const DEPTH_FRAG = `
precision highp float;
varying float vDepth;

vec4 packDepth(float d) {
  const vec4 bitShift = vec4(16777216.0, 65536.0, 256.0, 1.0);
  const vec4 bitMask = vec4(0.0, 1.0 / 256.0, 1.0 / 256.0, 1.0 / 256.0);
  vec4 comp = fract(d * bitShift);
  comp -= comp.xxyz * bitMask;
  return comp;
}

void main() {
  gl_FragColor = packDepth(clamp(vDepth, 0.0, 1.0));
}
`;

export const BRICK_VERT = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute float aAo;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat4 uLightVp;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vLocalPos;
varying vec3 vLocalNorm;
varying float vAo;
varying vec4 vShadowPos;

void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorldPos = world.xyz;
  vWorldNorm = normalize(mat3(uModel) * aNorm);
  vLocalPos = aPos;
  vLocalNorm = aNorm;
  vAo = aAo;
  vShadowPos = uLightVp * world;
  gl_Position = uViewProj * world;
}
`;

export const BRICK_FRAG = `
precision highp float;

uniform sampler2D uShadowMap;
uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform vec2 uStudCount;
uniform float uHighlight; // 0..1 hover/focus sheen
uniform float uDim;       // 0..1 quiet gallery recess when another brick is selected
uniform float uSelected;  // 0..1 selected state
uniform float uShadowTexel;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vLocalPos;
varying vec3 vLocalNorm;
varying float vAo;
varying vec4 vShadowPos;

const float PI = 3.14159265;

float unpackDepth(vec4 rgba) {
  const vec4 bitShift = vec4(1.0 / 16777216.0, 1.0 / 65536.0, 1.0 / 256.0, 1.0);
  return dot(rgba, bitShift);
}

float sampleShadow(vec4 shadowPos, float ndl) {
  vec3 proj = shadowPos.xyz / shadowPos.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.999) {
    return 1.0;
  }
  float bias = max(0.0022 * (1.0 - ndl), 0.0008);
  float cur = proj.z - bias;

  // 12-tap Vogel disk PCF for soft studio softbox penumbra
  float lit = 0.0;
  float r = uShadowTexel * 2.1;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 12.0) * r;
    float ang = fi * 2.39996323;
    vec2 ofs = vec2(cos(ang), sin(ang)) * rad;
    float d = unpackDepth(texture2D(uShadowMap, proj.xy + ofs));
    lit += cur <= d ? 1.0 : 0.0;
  }
  return lit / 12.0;
}

float ggxDistribution(float ndh, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom + 1e-5);
}

float geomSchlick(float ndv, float rough) {
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  return ndv / (ndv * (1.0 - k) + k + 1e-5);
}

vec3 cookTorrance(vec3 N, vec3 V, vec3 L, vec3 albedo, float rough, vec3 radiance) {
  vec3 H = normalize(V + L);
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 0.001);
  float ndh = max(dot(N, H), 0.0);
  float hdv = max(dot(H, V), 0.0);

  // Satin ABS dielectric F0 = 0.042
  vec3 F0 = vec3(0.042);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
  float D = ggxDistribution(ndh, rough);
  float G = geomSchlick(ndv, rough) * geomSchlick(ndl, rough);

  vec3 spec = (D * G * F) / (4.0 * ndv * ndl + 0.001);
  vec3 kd = (vec3(1.0) - F);
  return (kd * albedo / PI + spec) * radiance * ndl;
}

/**
 * Analytical stud-base contact AO on the brick top face for photographic seam sharpness.
 */
float studContactAo(vec3 localPos, vec3 localNorm) {
  if (localNorm.y < 0.65 || localPos.y < 9.15 || localPos.y > 9.75) {
    return 1.0;
  }
  vec2 halfSpan = (uStudCount - 1.0) * 4.0;
  vec2 clamped = clamp(localPos.xz, -halfSpan, halfSpan);
  vec2 nearest = floor((clamped + halfSpan) / 8.0 + 0.5) * 8.0 - halfSpan;
  float dist = length(localPos.xz - nearest);
  // Darken ring immediately around stud radius (2.4) out to 3.55
  float ring = smoothstep(2.35, 3.6, dist);
  return mix(0.68, 1.0, ring);
}

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float ndv = max(dot(N, V), 0.001);

  // Convert sRGB base color to linear
  vec3 baseLin = pow(uBaseColor, vec3(2.2));
  // Subtle gallery focus shift when another brick is selected
  float luma = dot(baseLin, vec3(0.2126, 0.7152, 0.0722));
  vec3 quietLin = mix(baseLin, vec3(luma) * 0.96 + vec3(0.03), 0.24 * uDim);
  vec3 albedo = quietLin * (1.0 + 0.07 * uHighlight + 0.04 * uSelected);

  // Studio ABS roughness: authentic satin injection-molded plastic
  float rough = mix(0.24, 0.20, uSelected + uHighlight * 0.5);

  // Studio 3-point softbox rig
  vec3 Lkey = normalize(vec3(0.48, 0.80, 0.36));
  vec3 Lfill = normalize(vec3(-0.72, 0.42, 0.55));
  vec3 Lrim = normalize(vec3(-0.22, 0.54, -0.81));

  float keyNdl = max(dot(N, Lkey), 0.0);
  float shadow = sampleShadow(vShadowPos, keyNdl);
  // Soft studio wrap: shadow never crushes into black on white seamless paper
  float shadowLit = mix(0.46, 1.0, shadow);

  vec3 Lo = vec3(0.0);
  Lo += cookTorrance(N, V, Lkey, albedo, rough, vec3(2.35, 2.30, 2.22)) * shadowLit;
  Lo += cookTorrance(N, V, Lfill, albedo, rough + 0.08, vec3(0.76, 0.80, 0.86));
  Lo += cookTorrance(N, V, Lrim, albedo, rough + 0.03, vec3(0.68, 0.71, 0.76));

  // Crisp satin ABS clearcoat micro-glint along beveled edges and stud shoulders
  vec3 Hkey = normalize(V + Lkey);
  float coatD = ggxDistribution(max(dot(N, Hkey), 0.0), 0.13);
  float coatF = 0.04 + 0.96 * pow(1.0 - max(dot(Hkey, V), 0.0), 5.0);
  vec3 clearcoat = vec3(1.0, 0.99, 0.97) * coatD * coatF * keyNdl * shadowLit * 0.22;

  // Hemisphere white-paper bounce (generous upward fill from the white paper beneath)
  float hemi = N.y * 0.5 + 0.5;
  vec3 skyCol = vec3(0.96, 0.97, 1.0);
  vec3 paperBounce = vec3(0.88, 0.87, 0.85);
  vec3 ambient = mix(paperBounce, skyCol, hemi) * albedo * 0.43;

  // Broad analytical studio overhead softbox reflection on bevels and stud rims
  vec3 R = reflect(-V, N);
  float softbox = smoothstep(0.50, 0.94, dot(R, normalize(vec3(0.28, 0.88, 0.38))));
  float sideStrip = smoothstep(0.60, 0.96, dot(R, normalize(vec3(-0.74, 0.44, 0.50))));
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
  vec3 envSpec = (vec3(0.36) * softbox + vec3(0.14) * sideStrip) * (0.38 + 0.62 * fresnel);

  // Combine vertex AO + analytical stud-base contact AO + gentle ground proximity bounce
  float ao = vAo * studContactAo(vLocalPos, vLocalNorm);
  float groundProx = smoothstep(0.0, 2.4, vWorldPos.y);
  ao *= mix(0.88, 1.0, groundProx);

  vec3 color = (ambient + envSpec) * ao + (Lo + clearcoat) * mix(0.78, 1.0, ao);

  // Subtle tactile focus rim sheen when keyboard-focused or hovered
  color += vec3(0.09, 0.095, 0.10) * pow(1.0 - ndv, 2.5) * (uHighlight * 0.72 + uSelected * 0.42);

  // ACES-inspired filmic curve preserving clean ABS hues and crisp white edge highlights
  color = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
  color = clamp(color, 0.0, 1.0);
  color = pow(color, vec3(1.0 / 2.2));

  gl_FragColor = vec4(color, 1.0);
}
`;

export const GROUND_VERT = `
attribute vec3 aPos;
uniform mat4 uViewProj;
uniform mat4 uLightVp;

varying vec3 vWorldPos;
varying vec4 vShadowPos;

void main() {
  vWorldPos = aPos;
  vShadowPos = uLightVp * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const GROUND_FRAG = `
precision highp float;

uniform sampler2D uShadowMap;
uniform float uShadowTexel;
uniform vec2 uBaseCenter;
uniform vec2 uBaseHalf;
uniform float uBaseLift;

varying vec3 vWorldPos;
varying vec4 vShadowPos;

float unpackDepth(vec4 rgba) {
  const vec4 bitShift = vec4(1.0 / 16777216.0, 1.0 / 65536.0, 1.0 / 256.0, 1.0);
  return dot(rgba, bitShift);
}

float sampleGroundShadow(vec4 shadowPos) {
  vec3 proj = shadowPos.xyz / shadowPos.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99) {
    return 1.0;
  }
  float cur = proj.z - 0.0014;
  float lit = 0.0;
  // Wide softbox penumbra on seamless white studio paper
  float r = uShadowTexel * 5.6;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 16.0) * r;
    float ang = fi * 2.39996323;
    vec2 ofs = vec2(cos(ang), sin(ang)) * rad;
    float d = unpackDepth(texture2D(uShadowMap, proj.xy + ofs));
    lit += cur <= d ? 1.0 : 0.0;
  }
  return lit / 16.0;
}

void main() {
  // Diffused softbox directional shadow cast onto white paper
  float lit = sampleGroundShadow(vShadowPos);
  float castShadow = (1.0 - lit) * 0.085;

  // Soft analytical ambient contact shadow tightly hugging the base plinth on the paper
  vec2 d = abs(vWorldPos.xz - uBaseCenter) - uBaseHalf;
  float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float spread = 1.0 + uBaseLift * 0.35;
  float tightContact = (1.0 - smoothstep(-0.2, 2.0 * spread, sdf)) * (0.19 / (1.0 + uBaseLift * 0.45));
  float midAmbient = (1.0 - smoothstep(-0.8, 9.5 * spread, sdf)) * (0.08 / (1.0 + uBaseLift * 0.14));
  float wideAmbient = (1.0 - smoothstep(0.0, 22.0, sdf)) * 0.028;

  // Smooth circular edge fade so the plane never shows any boundary on white paper
  float radialFade = 1.0 - smoothstep(38.0, 62.0, length(vWorldPos.xz));
  float alpha = clamp((castShadow + tightContact + midAmbient + wideAmbient) * radialFade, 0.0, 0.28);

  if (alpha < 0.002) discard;

  // Cool neutral museum paper shadow (premultiplied alpha output)
  vec3 shadowCol = vec3(0.08, 0.10, 0.13);
  gl_FragColor = vec4(shadowCol * alpha, alpha);
}
`;
