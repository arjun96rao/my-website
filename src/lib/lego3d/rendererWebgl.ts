import { PerspectiveCamera } from "three/src/cameras/PerspectiveCamera.js";
import { FrontSide, NoToneMapping, SRGBColorSpace } from "three/src/constants.js";
import { Float32BufferAttribute } from "three/src/core/BufferAttribute.js";
import { BufferGeometry } from "three/src/core/BufferGeometry.js";
import { ShaderMaterial } from "three/src/materials/ShaderMaterial.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { Vector4 } from "three/src/math/Vector4.js";
import { Group } from "three/src/objects/Group.js";
import { LineSegments } from "three/src/objects/LineSegments.js";
import { Mesh } from "three/src/objects/Mesh.js";
import { Scene } from "three/src/scenes/Scene.js";
import {
  buildEdgeBatches,
  buildEraGeometries,
  buildLabelAtlasBatch,
  sortEraIndicesBackToFront,
} from "./geometry";
import type { SculptureModel } from "./layout";
import type { PhysicsState } from "./physics";
import { STUD_HEIGHT, STUD_PITCH, type LegoRendererBackend } from "./types";

const CAMERA_FOV_DEG = 32;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildStudioFloor(model: SculptureModel): {
  group: Group;
  discMat: ShaderMaterial;
  gridMat: ShaderMaterial;
  disposables: { dispose: () => void }[];
} {
  const group = new Group();
  const floorY = -model.midY - 0.035;

  const discGeo = new BufferGeometry();
  const hw = 7.4;
  const hd = 6.3;
  discGeo.setAttribute(
    "position",
    new Float32BufferAttribute(
      [-hw, 0, hd, hw, 0, hd, hw, 0, -hd, -hw, 0, hd, hw, 0, -hd, -hw, 0, -hd],
      3,
    ),
  );
  discGeo.setAttribute(
    "uv",
    new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2),
  );
  const discMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    uniforms: {
      uOpacity: { value: 1.0 },
    },
    vertexShader: [
      "varying vec2 vUv;",
      "void main() {",
      "  vUv = uv;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float uOpacity;",
      "varying vec2 vUv;",
      "void main() {",
      "  vec2 p = (vUv - 0.5) * 2.0;",
      "  float r = length(p * vec2(1.0, 1.08));",
      "  float fade = smoothstep(1.0, 0.14, r);",
      "  vec3 col = mix(vec3(0.055, 0.125, 0.235), vec3(0.15, 0.36, 0.60), fade * 0.42);",
      "  gl_FragColor = vec4(col, fade * 0.26 * uOpacity);",
      "}",
    ].join("\n"),
  });
  const disc = new Mesh(discGeo, discMat);
  disc.position.y = floorY - 0.008;
  disc.renderOrder = 1;
  group.add(disc);

  // Stud-pitch aligned architectural floor grid around the 12x10 Origins footprint
  const pts: number[] = [];
  const cols: number[] = [];
  const pushLine = (x0: number, z0: number, x1: number, z1: number, r: number, g: number, b: number) => {
    pts.push(x0, floorY, z0, x1, floorY, z1);
    cols.push(r, g, b, r, g, b);
  };

  const gxMin = -8;
  const gxMax = 8;
  const gzMin = -7;
  const gzMax = 7;
  for (let gx = gxMin; gx <= gxMax; gx++) {
    const x = gx * STUD_PITCH;
    const major = gx === -6 || gx === 6 || gx === 0;
    const c = major ? [0.28, 0.62, 0.92] : [0.15, 0.33, 0.52];
    pushLine(x, gzMin * STUD_PITCH, x, gzMax * STUD_PITCH, c[0], c[1], c[2]);
  }
  for (let gz = gzMin; gz <= gzMax; gz++) {
    const z = gz * STUD_PITCH;
    const major = gz === -5 || gz === 5 || gz === 0;
    const c = major ? [0.28, 0.62, 0.92] : [0.15, 0.33, 0.52];
    pushLine(gxMin * STUD_PITCH, z, gxMax * STUD_PITCH, z, c[0], c[1], c[2]);
  }

  // Subtle warm perimeter calibration frame around the 12x10 Origins baseplate
  const fx0 = -6 * STUD_PITCH - 0.04;
  const fx1 = 6 * STUD_PITCH + 0.04;
  const fz0 = -5 * STUD_PITCH - 0.04;
  const fz1 = 5 * STUD_PITCH + 0.04;
  pushLine(fx0, fz0, fx1, fz0, 0.95, 0.45, 0.14);
  pushLine(fx1, fz0, fx1, fz1, 0.95, 0.45, 0.14);
  pushLine(fx1, fz1, fx0, fz1, 0.95, 0.45, 0.14);
  pushLine(fx0, fz1, fx0, fz0, 0.95, 0.45, 0.14);

  const gridGeo = new BufferGeometry();
  gridGeo.setAttribute("position", new Float32BufferAttribute(pts, 3));
  gridGeo.setAttribute("aCol", new Float32BufferAttribute(cols, 3));
  const gridMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uOpacity: { value: 0.24 } },
    vertexShader: [
      "attribute vec3 aCol;",
      "varying vec3 vCol;",
      "void main() {",
      "  vCol = aCol;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float uOpacity;",
      "varying vec3 vCol;",
      "void main() { gl_FragColor = vec4(vCol, uOpacity); }",
    ].join("\n"),
  });
  const grid = new LineSegments(gridGeo, gridMat);
  grid.renderOrder = 2;
  group.add(grid);

  return {
    group,
    discMat,
    gridMat,
    disposables: [discGeo, discMat, gridGeo, gridMat],
  };
}

function createEraFrostedMaterial(
  pieceCount: number,
  eraColorRgb: readonly [number, number, number],
  eraEdgeRgb: readonly [number, number, number],
  plateColorRgb: readonly [number, number, number],
  plateEdgeRgb: readonly [number, number, number],
): {
  material: ShaderMaterial;
  uOffsets: Vector3[];
  uStates: Vector4[]; // x = glow, y = alphaMul, z = liftVis, w = visible
} {
  const uOffsets: Vector3[] = [];
  const uStates: Vector4[] = [];
  for (let i = 0; i < pieceCount; i++) {
    uOffsets.push(new Vector3());
    uStates.push(new Vector4(0, 1, 0, 1));
  }

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: FrontSide,
    uniforms: {
      uOffsets: { value: uOffsets },
      uStates: { value: uStates },
      uEraColor: { value: new Vector3(eraColorRgb[0], eraColorRgb[1], eraColorRgb[2]) },
      uEdgeColor: { value: new Vector3(eraEdgeRgb[0], eraEdgeRgb[1], eraEdgeRgb[2]) },
      uPlateColor: { value: new Vector3(plateColorRgb[0], plateColorRgb[1], plateColorRgb[2]) },
      uPlateEdge: { value: new Vector3(plateEdgeRgb[0], plateEdgeRgb[1], plateEdgeRgb[2]) },
      uUnderView: { value: 0.0 },
    },
    vertexShader: [
      `uniform vec3 uOffsets[${pieceCount}];`,
      `uniform vec4 uStates[${pieceCount}];`,
      "attribute float aShade;",
      "attribute float aPartType;",
      "attribute float aLocalIdx;",
      "varying vec3 vWorldNormal;",
      "varying vec3 vWorldPos;",
      "varying float vShade;",
      "varying float vPartType;",
      "varying float vLocalIdx;",
      "varying vec4 vState;",
      "void main() {",
      "  int idx = int(aLocalIdx + 0.5);",
      "  vec4 st = uStates[idx];",
      "  vState = st;",
      "  vShade = aShade;",
      "  vPartType = aPartType;",
      "  vLocalIdx = aLocalIdx;",
      "  vec3 pos = position + uOffsets[idx];",
      "  vec4 wp = modelMatrix * vec4(pos, 1.0);",
      "  vWorldPos = wp.xyz;",
      "  vWorldNormal = normalize(mat3(modelMatrix) * normal);",
      "  gl_Position = st.w < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * wp;",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uEraColor;",
      "uniform vec3 uEdgeColor;",
      "uniform vec3 uPlateColor;",
      "uniform vec3 uPlateEdge;",
      "uniform float uUnderView;",
      "varying vec3 vWorldNormal;",
      "varying vec3 vWorldPos;",
      "varying float vShade;",
      "varying float vPartType;",
      "varying float vLocalIdx;",
      "varying vec4 vState;",
      "void main() {",
      "  if (vState.w < 0.5) discard;",
      "  float glow = vState.x;",
      "  float alphaMul = vState.y;",
      "  float liftVis = vState.z;",
      "  bool isPlate = vLocalIdx < 0.5;",
      "  vec3 bodyHue = isPlate ? uPlateColor : uEraColor;",
      "  vec3 rimHue = isPlate ? uPlateEdge : uEdgeColor;",
      "",
      "  vec3 N = normalize(vWorldNormal);",
      "  vec3 V = normalize(cameraPosition - vWorldPos);",
      "  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);",
      "  float fresnel = pow(1.0 - ndv, 2.15);",
      "",
      "  // Three-point studio softboxes (key + cool fill + underside inspection bounce)",
      "  vec3 L1 = normalize(vec3(0.46, 0.80, 0.39));",
      "  vec3 L2 = normalize(vec3(-0.66, 0.32, -0.55));",
      "  vec3 L3 = normalize(vec3(0.12, -0.92, 0.36));",
      "  float d1 = max(dot(N, L1), 0.0);",
      "  float d2 = max(dot(N, L2), 0.0);",
      "  float d3 = max(dot(N, L3), 0.0);",
      "  vec3 H1 = normalize(L1 + V);",
      "  float spec = pow(max(dot(N, H1), 0.0), 34.0);",
      "",
      "  // Cohesive unified frosted LEGO polycarbonate color across body, studs & undersides",
      "  float lighting = 0.50 + d1 * 0.44 + d2 * 0.20 + d3 * 0.28;",
      "  vec3 col = bodyHue * lighting * vShade;",
      "  float topLift = smoothstep(0.45, 0.98, N.y);",
      "  col += rimHue * (topLift * 0.11 + fresnel * (0.34 + max(glow, 0.0) * 0.26));",
      "  col += vec3(0.95, 0.98, 1.0) * spec * (isPlate ? 0.16 : 0.26);",
      "",
      "  // Studs & underside tubes share the exact same era hue with crisp underside inspection clarity",
      "  if (vPartType > 0.5 && vPartType < 1.5) {",
      "    col += rimHue * (0.06 + fresnel * 0.12);",
      "  } else if (vPartType > 1.5) {",
      "    float underLift = isPlate ? uUnderView * 0.10 : uUnderView * 0.28;",
      "    col = mix(col, bodyHue * (0.80 + underLift) + rimHue * (0.24 + underLift), 0.24 + liftVis * 0.28 + underLift);",
      "  }",
      "  col *= (1.0 + max(glow, 0.0) * 0.18 + min(glow, 0.0) * 0.14);",
      "",
      "  float plateBaseAlpha = mix(0.91, 0.38, uUnderView) * (vPartType > 1.5 ? (1.0 - uUnderView * 0.42) : 1.0);",
      "  float brickBaseAlpha = clamp(0.68 + fresnel * 0.20 + max(glow, 0.0) * 0.10 + (vPartType > 1.5 ? uUnderView * 0.16 : 0.0), 0.54, 0.95);",
      "  float baseAlpha = isPlate ? plateBaseAlpha : brickBaseAlpha;",
      "  if (vPartType > 1.5 && cameraPosition.y > vWorldPos.y - 0.1) {",
      "    // Soften internal tubes slightly when viewed from above through frosted walls",
      "    baseAlpha *= (0.56 + liftVis * 0.34);",
      "  }",
      "  float alpha = clamp(baseAlpha * alphaMul, 0.0, 0.96);",
      "  if (alpha < 0.004) discard;",
      "  gl_FragColor = vec4(col, alpha);",
      "}",
    ].join("\n"),
  });

  return { material, uOffsets, uStates };
}

export async function createWebglBackend(
  model: SculptureModel,
): Promise<LegoRendererBackend | null> {
  const { WebGLRenderer } = await import("./threeRenderer");
  const canvas = document.createElement("canvas");
  canvas.className = "lego-hero-canvas";

  const ctxAttrs: WebGLContextAttributes = {
    alpha: true,
    antialias: true,
    depth: true,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    powerPreference: "default",
  };

  const gl =
    (canvas.getContext("webgl2", ctxAttrs) as WebGLRenderingContext | null) ||
    (canvas.getContext("webgl", ctxAttrs) as WebGLRenderingContext | null);
  if (!gl) return null;

  let renderer: InstanceType<typeof WebGLRenderer>;
  try {
    renderer = new WebGLRenderer({
      canvas,
      context: gl,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "default",
      stencil: false,
    });
  } catch {
    return null;
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.4, 180);
  const disposables: { dispose: () => void }[] = [];

  // 1. Studio floor (2 draw calls)
  const floor = buildStudioFloor(model);
  scene.add(floor.group);
  disposables.push(...floor.disposables);

  // 2. Six Era frosted LEGO meshes (6 draw calls total for all 57 pieces + 608 studs + all undersides!)
  const eraGeos = buildEraGeometries(model);
  const eraStates = eraGeos.map((batch, e) => {
    const bp = model.eras[e];
    const matInfo = createEraFrostedMaterial(
      batch.pieceSpecs.length,
      hexToRgb(bp.colorHex),
      hexToRgb(bp.edgeHex),
      hexToRgb(bp.plateHex),
      hexToRgb(bp.plateEdgeHex),
    );
    const mesh = new Mesh(batch.geometry, matInfo.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10 + e;
    scene.add(mesh);
    disposables.push(batch.geometry, matInfo.material);
    return { batch, mesh, ...matInfo };
  });

  // 3. Batched same-hue edge & stud/tube highlight lines (2 draw calls)
  const edgeBatches = buildEdgeBatches(model);
  const edgeUniformSets = edgeBatches.map((eb) => {
    const count = eb.pieceIndices.length;
    const uOff: Vector3[] = [];
    const uSt: Vector4[] = []; // x = glow, y = alphaMul, z = liftVis, w = visible
    for (let i = 0; i < count; i++) {
      uOff.push(new Vector3());
      uSt.push(new Vector4(0, 1, 0, 1));
    }

    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uOffsets: { value: uOff },
        uStates: { value: uSt },
        uUnderView: { value: 0.0 },
      },
      vertexShader: [
        `uniform vec3 uOffsets[${count}];`,
        `uniform vec4 uStates[${count}];`,
        "attribute vec3 aColor;",
        "attribute float aBatchIdx;",
        "attribute float aKind;",
        "varying vec3 vColor;",
        "varying vec4 vState;",
        "varying float vKind;",
        "void main() {",
        "  int idx = int(aBatchIdx + 0.5);",
        "  vec4 st = uStates[idx];",
        "  vColor = aColor;",
        "  vState = st;",
        "  vKind = aKind;",
        "  vec3 pos = position + uOffsets[idx];",
        "  gl_Position = st.w < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(pos, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform float uUnderView;",
        "varying vec3 vColor;",
        "varying vec4 vState;",
        "varying float vKind;",
        "void main() {",
        "  if (vState.w < 0.5) discard;",
        "  float glow = vState.x;",
        "  float alphaMul = vState.y;",
        "  float liftVis = vState.z;",
        "  float underBoost = vKind > 1.8 ? uUnderView * 0.28 : 0.0;",
        "  vec3 col = mix(vColor, vec3(1.0), clamp(max(glow, 0.0) * 0.34 + underBoost, 0.0, 0.72));",
        "  float a = 0.68;",
        "  if (vKind > 1.8) {",
        "    // Brick hollow coupling tube & solid pin rings gleam sharply when lifted or orbited underneath",
        "    a = clamp(0.16 + liftVis * 0.58 + uUnderView * 0.76, 0.14, 0.96);",
        "  } else if (vKind > 1.4) {",
        "    // Build-plate underside rings stay subtle so brick tubes above read clearly through the plate",
        "    a = clamp(0.10 + liftVis * 0.32 + uUnderView * 0.22, 0.08, 0.42);",
        "  } else if (vKind > 0.8) {",
        "    a = 0.56;",
        "  } else {",
        "    a = 0.78;",
        "  }",
        "  float fadeIn = smoothstep(0.0, 0.22, alphaMul);",
        "  a *= fadeIn * (0.45 + 0.55 * alphaMul) * (1.0 + max(glow, 0.0) * 0.25);",
        "  if (a < 0.005) discard;",
        "  gl_FragColor = vec4(col, clamp(a, 0.0, 0.98));",
        "}",
      ].join("\n"),
    });

    const lines = new LineSegments(eb.geometry, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 22;
    scene.add(lines);
    disposables.push(eb.geometry, mat);
    return { eb, mat, uOff, uSt };
  });

  // 4. Single batched CanvasTexture face-attached typography mesh (1 draw call, 25 labeled bricks)
  const maxAniso = renderer.capabilities.getMaxAnisotropy?.() ?? 4;
  const labelBatch = buildLabelAtlasBatch(model, maxAniso);
  const labelCount = labelBatch.labeledPieces.length;
  const uLabelOff: Vector3[] = [];
  const uLabelSt: Vector4[] = []; // x = glow, y = alphaMul, z = unused, w = visible
  for (let i = 0; i < labelCount; i++) {
    uLabelOff.push(new Vector3());
    uLabelSt.push(new Vector4(0, 1, 0, 1));
  }

  const labelMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uMap: { value: labelBatch.texture },
      uOffsets: { value: uLabelOff },
      uStates: { value: uLabelSt },
    },
    vertexShader: [
      `uniform vec3 uOffsets[${labelCount}];`,
      `uniform vec4 uStates[${labelCount}];`,
      "attribute float aLabelIdx;",
      "varying vec2 vUv;",
      "varying vec4 vState;",
      "void main() {",
      "  int idx = int(aLabelIdx + 0.5);",
      "  vec4 st = uStates[idx];",
      "  vUv = uv;",
      "  vState = st;",
      "  vec3 pos = position + uOffsets[idx];",
      "  gl_Position = st.w < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(pos, 1.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform sampler2D uMap;",
      "varying vec2 vUv;",
      "varying vec4 vState;",
      "void main() {",
      "  if (vState.w < 0.5) discard;",
      "  vec4 tex = texture2D(uMap, vUv);",
      "  if (tex.a < 0.02) discard;",
      "  float glow = vState.x;",
      "  float alphaMul = vState.y;",
      "  float lum = 1.0 + max(glow, 0.0) * 0.18 + min(glow, 0.0) * 0.20;",
      "  float fadeIn = smoothstep(0.0, 0.22, alphaMul);",
      "  float alpha = tex.a * fadeIn * clamp(alphaMul * 1.04, 0.18, 1.0);",
      "  if (alpha < 0.005) discard;",
      "  gl_FragColor = vec4(tex.rgb * lum, clamp(alpha, 0.0, 1.0));",
      "}",
    ].join("\n"),
  });

  const labelMesh = new Mesh(labelBatch.geometry, labelMat);
  labelMesh.frustumCulled = false;
  labelMesh.renderOrder = 26;
  scene.add(labelMesh);
  disposables.push(labelBatch.texture, labelBatch.geometry, labelMat);

  let vw = 640;
  let vh = 480;
  let lastCalls = 0;
  let lastTris = 0;
  let lastLines = 0;
  let lastViewOffset = 0;

  const rayDir = new Vector3();
  const projVec = new Vector3();

  function updateCamera(st: PhysicsState, bottomInsetPx: number): void {
    const aspect = Math.max(0.25, vw / Math.max(1, vh));
    const tanV = Math.tan((CAMERA_FOV_DEG * DEG_TO_RAD) * 0.5);
    const tanH = tanV * aspect;

    const cp = Math.cos(st.pitch);
    const sp = Math.sin(st.pitch);
    const cy = Math.cos(st.yaw);
    const sy = Math.sin(st.yaw);
    const underBlend = smoothstep(0.02, -0.42, st.pitch);

    // Tighten mobile portrait framing (~60-65% stage fill) while keeping 12x10 baseplate corners inside frame from below
    const portraitBlend = smoothstep(0.95, 0.60, aspect);
    const baseHorizR = 6.65 - portraitBlend * 0.69;
    const horizR = baseHorizR + underBlend * 0.65;
    const pitchTail = sp >= 0 ? sp * 4.10 : Math.abs(sp) * 5.20;
    const vertHalf = Math.max(5.58, (model.midY + 1.15) * cp + pitchTail);

    const freeH = Math.max(0.45, (vh - bottomInsetPx) / Math.max(1, vh));
    const baseDist = Math.max(vertHalf / (tanV * freeH), horizR / tanH) * 1.035;
    const dist = baseDist / st.zoom;

    const shiftY = bottomInsetPx * 0.5;
    if (Math.abs(shiftY - lastViewOffset) > 0.25) {
      lastViewOffset = shiftY;
      if (shiftY > 0.5) {
        camera.setViewOffset(vw, vh, 0, shiftY, vw, vh);
      } else {
        camera.clearViewOffset();
      }
    }

    const lookY = -0.24 * (1 - underBlend);
    camera.position.set(sy * cp * dist, sp * dist + lookY, cy * cp * dist);
    camera.lookAt(0, lookY, 0);
  }

  function resize(width: number, height: number, dpr: number): void {
    vw = Math.max(1, width);
    vh = Math.max(1, height);
    lastViewOffset = -999;
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
  }

  function render(st: PhysicsState, bottomInsetPx: number): void {
    updateCamera(st, bottomInsetPx);

    const lookingFromBelow = st.pitch < -0.04;
    const underBlend = smoothstep(0.02, -0.42, st.pitch);
    const lookY = -0.24 * (1 - underBlend);
    // Camera forward vector (from camera toward lookAt target) for exact back-to-front translucent sorting
    const fwdX = -camera.position.x;
    const fwdY = lookY - camera.position.y;
    const fwdZ = -camera.position.z;
    const fwdLen = Math.hypot(fwdX, fwdY, fwdZ) || 1;
    const nx = fwdX / fwdLen;
    const ny = fwdY / fwdLen;
    const nz = fwdZ / fwdLen;

    const floorFade = smoothstep(-0.14, 0.12, st.pitch);
    floor.discMat.uniforms.uOpacity.value = floorFade;
    floor.gridMat.uniforms.uOpacity.value = 0.24 * floorFade;
    floor.group.visible = floorFade > 0.005;

    // Update 6 Era batches & sort translucent pieces back-to-front (cached when draw order unchanged)
    for (let e = 0; e < eraStates.length; e++) {
      const es = eraStates[e];
      // Flip Era draw order when looking up from underneath so lower plates blend cleanly over upper eras
      es.mesh.renderOrder = lookingFromBelow ? 10 + (eraStates.length - 1 - e) : 10 + e;
      es.material.uniforms.uUnderView.value = underBlend;

      for (let i = 0; i < es.batch.pieceSpecs.length; i++) {
        const p = es.batch.pieceSpecs[i];
        const pi = p.pieceIndex;
        const b3 = pi * 3;
        es.uOffsets[i].set(st.pieceOffset[b3], st.pieceOffset[b3 + 1], st.pieceOffset[b3 + 2]);
        es.uStates[i].set(
          st.pieceGlow[pi],
          st.pieceAlphaMul[pi],
          st.pieceLiftVis[pi],
          st.pieceVisible[pi],
        );
      }

      sortEraIndicesBackToFront(es.batch, st.pieceOffset, st.pieceVisible, nx, ny, nz);
    }

    // Update 2 Edge batches
    for (const eu of edgeUniformSets) {
      eu.mat.uniforms.uUnderView.value = underBlend;
      for (let i = 0; i < eu.eb.pieceIndices.length; i++) {
        const pi = eu.eb.pieceIndices[i];
        const b3 = pi * 3;
        eu.uOff[i].set(st.pieceOffset[b3], st.pieceOffset[b3 + 1], st.pieceOffset[b3 + 2]);
        eu.uSt[i].set(
          st.pieceGlow[pi],
          st.pieceAlphaMul[pi],
          st.pieceLiftVis[pi],
          st.pieceVisible[pi],
        );
      }
    }

    // Update 1 Label Atlas batch
    for (let i = 0; i < labelBatch.labeledPieces.length; i++) {
      const pi = labelBatch.labeledPieces[i].pieceIndex;
      const b3 = pi * 3;
      uLabelOff[i].set(st.pieceOffset[b3], st.pieceOffset[b3 + 1], st.pieceOffset[b3 + 2]);
      uLabelSt[i].set(st.pieceGlow[pi], st.pieceAlphaMul[pi], 0, st.pieceVisible[pi]);
    }

    renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls;
    lastTris = renderer.info.render.triangles;
    lastLines = renderer.info.render.lines;
  }

  // Exact analytic ray-vs-AABB picking across all 57 pieces
  function pick(localX: number, localY: number, st: PhysicsState): number {
    if (vw <= 0 || vh <= 0) return -1;
    camera.updateMatrixWorld();
    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;
    rayDir
      .set((localX / vw) * 2 - 1, -(localY / vh) * 2 + 1, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    const dx = rayDir.x;
    const dy = rayDir.y;
    const dz = rayDir.z;

    let bestIdx = -1;
    let bestT = Number.POSITIVE_INFINITY;

    for (let i = 0; i < model.pieces.length; i++) {
      if (!st.pieceVisible[i]) continue;
      const p = model.pieces[i];
      const b3 = i * 3;
      const cx = p.restX + st.pieceOffset[b3];
      const y0 = p.restY + st.pieceOffset[b3 + 1];
      const cz = p.restZ + st.pieceOffset[b3 + 2];
      const hx = p.lx * 0.5;
      const hz = p.lz * 0.5;
      const y1 = y0 + p.height + (p.kind === "brick" ? STUD_HEIGHT * 0.85 : STUD_HEIGHT * 0.4);

      const minX = cx - hx;
      const maxX = cx + hx;
      const minZ = cz - hz;
      const maxZ = cz + hz;

      let t0 = 0;
      let t1 = Number.POSITIVE_INFINITY;

      if (Math.abs(dx) < 1e-8) {
        if (ox < minX || ox > maxX) continue;
      } else {
        let ta = (minX - ox) / dx;
        let tb = (maxX - ox) / dx;
        if (ta > tb) {
          const tmp = ta;
          ta = tb;
          tb = tmp;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) continue;
      }

      if (Math.abs(dy) < 1e-8) {
        if (oy < y0 || oy > y1) continue;
      } else {
        let ta = (y0 - oy) / dy;
        let tb = (y1 - oy) / dy;
        if (ta > tb) {
          const tmp = ta;
          ta = tb;
          tb = tmp;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) continue;
      }

      if (Math.abs(dz) < 1e-8) {
        if (oz < minZ || oz > maxZ) continue;
      } else {
        let ta = (minZ - oz) / dz;
        let tb = (maxZ - oz) / dz;
        if (ta > tb) {
          const tmp = ta;
          ta = tb;
          tb = tmp;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) continue;
      }

      if (t0 < bestT) {
        bestT = t0;
        bestIdx = i;
      }
    }

    return bestIdx;
  }

  function hitsPieceAtOffset(
    localX: number,
    localY: number,
    st: PhysicsState,
    pieceIndex: number,
    offX: number,
    offY: number,
    offZ: number,
    tapBottomInsetPx: number,
  ): boolean {
    if (vw <= 0 || vh <= 0) return false;
    const p = model.pieces[pieceIndex];
    if (!p || !st.pieceVisible[pieceIndex]) return false;
    const prevInset = lastViewOffset * 2;
    const needRestore = Math.abs(tapBottomInsetPx - prevInset) > 0.5;
    if (needRestore) updateCamera(st, tapBottomInsetPx);
    camera.updateMatrixWorld();
    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;
    rayDir
      .set((localX / vw) * 2 - 1, -(localY / vh) * 2 + 1, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    if (needRestore) {
      updateCamera(st, prevInset);
      camera.updateMatrixWorld();
    }
    const dx = rayDir.x;
    const dy = rayDir.y;
    const dz = rayDir.z;

    const cx = p.restX + offX;
    const y0 = p.restY + offY;
    const cz = p.restZ + offZ;
    const hx = p.lx * 0.5;
    const hz = p.lz * 0.5;
    const y1 = y0 + p.height + (p.kind === "brick" ? STUD_HEIGHT * 0.85 : STUD_HEIGHT * 0.4);

    let t0 = 0;
    let t1 = Number.POSITIVE_INFINITY;

    if (Math.abs(dx) < 1e-8) {
      if (ox < cx - hx || ox > cx + hx) return false;
    } else {
      let ta = (cx - hx - ox) / dx;
      let tb = (cx + hx - ox) / dx;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < y0 || oy > y1) return false;
    } else {
      let ta = (y0 - oy) / dy;
      let tb = (y1 - oy) / dy;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < cz - hz || oz > cz + hz) return false;
    } else {
      let ta = (cz - hz - oz) / dz;
      let tb = (cz + hz - oz) / dz;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }

    return t0 <= t1;
  }

  function projectPieceCenter(pieceIndex: number, st: PhysicsState): { x: number; y: number } | null {
    const p = model.pieces[pieceIndex];
    if (!p || !st.pieceVisible[pieceIndex]) return null;
    const b3 = pieceIndex * 3;
    projVec.set(
      p.restX + st.pieceOffset[b3],
      p.restY + p.height * 0.5 + st.pieceOffset[b3 + 1],
      p.restZ + st.pieceOffset[b3 + 2],
    );
    projVec.project(camera);
    return {
      x: (projVec.x * 0.5 + 0.5) * vw,
      y: (-projVec.y * 0.5 + 0.5) * vh,
    };
  }

  function destroy(): void {
    for (const d of disposables) {
      try {
        d.dispose();
      } catch {}
    }
    try {
      renderer.dispose();
    } catch {}
    try {
      renderer.forceContextLoss();
    } catch {}
    canvas.remove();
  }

  return {
    mode: "webgl",
    canvas,
    resize,
    render,
    pick,
    hitsPieceAtOffset,
    projectPieceCenter,
    repaintLabels: labelBatch.repaint,
    getMetrics: () => ({ drawCalls: lastCalls, triangles: lastTris, lineSegments: lastLines }),
    destroy,
  };
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
}
