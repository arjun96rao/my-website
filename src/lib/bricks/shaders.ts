// Shared by the lighting and the shadow camera.
export const LIGHT_DIR: [number, number, number] = [0.3, 0.9, 0.3];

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
void main() {
  const vec4 bitShift = vec4(16777216.0, 65536.0, 256.0, 1.0);
  const vec4 bitMask = vec4(0.0, 1.0 / 256.0, 1.0 / 256.0, 1.0 / 256.0);
  vec4 comp = fract(clamp(vDepth, 0.0, 1.0) * bitShift);
  gl_FragColor = comp - comp.xxyz * bitMask;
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
uniform float uHighlight;
uniform float uSelected;
uniform float uShadowTexel;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vLocalPos;
varying vec3 vLocalNorm;
varying float vAo;
varying vec4 vShadowPos;
const float PI = 3.14159265;

float unpackDepth(vec4 rgba) {
  return dot(rgba, vec4(1.0 / 16777216.0, 1.0 / 65536.0, 1.0 / 256.0, 1.0));
}

float sampleShadow(vec4 shadowPos, float ndl) {
  vec3 proj = (shadowPos.xyz / shadowPos.w) * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.999) return 1.0;
  float cur = proj.z - max(0.0024 * (1.0 - ndl), 0.0009);
  float lit = 0.0;
  float r = uShadowTexel * 4.5;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 12.0) * r;
    float ang = fi * 2.39996323;
    float d = unpackDepth(texture2D(uShadowMap, proj.xy + vec2(cos(ang), sin(ang)) * rad));
    lit += cur <= d ? 1.0 : 0.0;
  }
  return lit / 12.0;
}

float ggxD(float ndh, float rough) {
  float a2 = rough * rough;
  a2 *= a2;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom + 1e-5);
}

float geomSchlick(float x, float rough) {
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  return x / (x * (1.0 - k) + k + 1e-5);
}

vec3 cookTorrance(vec3 N, vec3 V, vec3 L, vec3 albedo, float rough, vec3 rad) {
  vec3 H = normalize(V + L);
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 0.001);
  vec3 F = vec3(0.042) + vec3(0.958) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  float D = ggxD(max(dot(N, H), 0.0), rough);
  float G = geomSchlick(ndv, rough) * geomSchlick(ndl, rough);
  vec3 spec = (D * G * F) / (4.0 * ndv * ndl + 0.001);
  return ((vec3(1.0) - F) * albedo / PI + spec) * rad * ndl;
}

float studContactAo(vec3 lp, vec3 ln) {
  if (ln.y < 0.65 || lp.y < 9.15 || lp.y > 9.75) return 1.0;
  vec2 halfSpan = (uStudCount - 1.0) * 4.0;
  vec2 clamped = clamp(lp.xz, -halfSpan, halfSpan);
  vec2 nearest = floor((clamped + halfSpan) / 8.0 + 0.5) * 8.0 - halfSpan;
  return mix(0.68, 1.0, smoothstep(2.35, 3.6, length(lp.xz - nearest)));
}

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float ndv = max(dot(N, V), 0.001);

  vec3 albedo = pow(uBaseColor, vec3(2.2)) * (1.0 + 0.07 * uHighlight + 0.04 * uSelected);
  float rough = mix(0.24, 0.20, uSelected + uHighlight * 0.5);

  vec3 Lkey = normalize(vec3(${LIGHT_DIR.map((n) => n.toFixed(2)).join(', ')}));
  vec3 Lfill = normalize(vec3(-0.72, 0.42, 0.55));
  vec3 Lrim = normalize(vec3(-0.22, 0.54, -0.81));

  float keyNdl = max(dot(N, Lkey), 0.0);
  float shadowLit = mix(0.58, 1.0, sampleShadow(vShadowPos, keyNdl));

  vec3 Lo = cookTorrance(N, V, Lkey, albedo, rough, vec3(2.35, 2.30, 2.22)) * shadowLit;
  Lo += cookTorrance(N, V, Lfill, albedo, rough + 0.08, vec3(0.76, 0.80, 0.86));
  Lo += cookTorrance(N, V, Lrim, albedo, rough + 0.03, vec3(0.68, 0.71, 0.76));

  vec3 Hkey = normalize(V + Lkey);
  float coatD = ggxD(max(dot(N, Hkey), 0.0), 0.13);
  float coatF = 0.04 + 0.96 * pow(1.0 - max(dot(Hkey, V), 0.0), 5.0);
  vec3 clearcoat = vec3(1.0, 0.99, 0.97) * coatD * coatF * keyNdl * shadowLit * 0.22;

  vec3 ambient = mix(vec3(0.88, 0.87, 0.85), vec3(0.96, 0.97, 1.0), N.y * 0.5 + 0.5) * albedo * 0.43;

  vec3 R = reflect(-V, N);
  float softbox = smoothstep(0.50, 0.94, dot(R, normalize(vec3(0.28, 0.88, 0.38))));
  float sideStrip = smoothstep(0.60, 0.96, dot(R, normalize(vec3(-0.74, 0.44, 0.50))));
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
  vec3 envSpec = (vec3(0.36) * softbox + vec3(0.14) * sideStrip) * (0.38 + 0.62 * fresnel);

  float ao = vAo * studContactAo(vLocalPos, vLocalNorm) * mix(0.88, 1.0, smoothstep(0.0, 2.4, vWorldPos.y));
  vec3 color = (ambient + envSpec) * ao + (Lo + clearcoat) * mix(0.78, 1.0, ao);
  color += vec3(0.09, 0.095, 0.10) * pow(1.0 - ndv, 2.5) * (uHighlight * 0.72 + uSelected * 0.42);

  color = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
  gl_FragColor = vec4(pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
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
  return dot(rgba, vec4(1.0 / 16777216.0, 1.0 / 65536.0, 1.0 / 256.0, 1.0));
}

float sampleGroundShadow(vec4 shadowPos) {
  vec3 proj = (shadowPos.xyz / shadowPos.w) * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99) return 1.0;
  float cur = proj.z - 0.0016;
  float lit = 0.0;
  float r = uShadowTexel * 22.0;
  // Interleaved gradient noise breaks wide-radius PCF tap stepping into smooth softbox falloff.
  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 16.0) * r;
    float ang = fi * 2.39996323 + rot;
    float d = unpackDepth(texture2D(uShadowMap, proj.xy + vec2(cos(ang), sin(ang)) * rad));
    lit += cur <= d ? 1.0 : 0.0;
  }
  return lit / 16.0;
}

void main() {
  vec2 d = abs(vWorldPos.xz - uBaseCenter) - uBaseHalf;
  float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float spread = 1.0 + uBaseLift * 0.35;
  float plinthFade = 1.0 - smoothstep(1.5, 13.0 * spread, sdf);
  if (plinthFade < 0.002) discard;

  float castMask = 1.0 - smoothstep(0.0, 11.0 * spread, sdf);
  float castShadow = (1.0 - sampleGroundShadow(vShadowPos)) * 0.075 * castMask;
  float tightContact = (1.0 - smoothstep(-0.2, 2.2 * spread, sdf)) * (0.19 / (1.0 + uBaseLift * 0.45));
  float midAmbient = (1.0 - smoothstep(-0.8, 8.5 * spread, sdf)) * (0.075 / (1.0 + uBaseLift * 0.14));

  float alpha = clamp((castShadow + tightContact + midAmbient) * plinthFade, 0.0, 0.27);
  if (alpha < 0.002) discard;

  vec3 shadowCol = vec3(0.08, 0.10, 0.13);
  gl_FragColor = vec4(shadowCol * alpha, alpha);
}
`;
