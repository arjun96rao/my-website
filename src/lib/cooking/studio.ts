import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Texture,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

export interface StudioRig {
  envRenderTarget: WebGLRenderTarget;
  shadowPlane: Mesh;
  contactShadow: Mesh;
  keyLight: DirectionalLight;
  rimLight: DirectionalLight;
  broilLight: DirectionalLight;
  dispose(): void;
}

/**
 * Editorial food photography studio rig:
 * Uses dark negative-fill walls with focused bright softboxes so glossy sauces,
 * kidney beans, ghee pools, and egg yolks get jewel-like catchlights without milky washout.
 */
export function createStudioRig(
  renderer: WebGLRenderer,
  scene: Scene,
  shadowTexture: Texture,
): StudioRig {
  const pmrem = new PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new Scene();
  envScene.background = new Color(0x3a3530);

  // Dark negative-fill studio enclosure preserves deep saturated food tones
  const roomGeo = new BoxGeometry(18, 12, 18);
  const roomMat = new MeshBasicMaterial({ color: 0x45403b, side: BackSide });
  envScene.add(new Mesh(roomGeo, roomMat));

  const panelGeo = new PlaneGeometry(1, 1);
  const panels: Array<{
    pos: [number, number, number];
    rot: [number, number, number];
    scale: [number, number, number];
    color: number;
  }> = [
    // Focused overhead softbox for crisp glossy catchlights on yolks & sauce
    { pos: [-1.2, 5.7, 1.2], rot: [Math.PI / 2, 0, 0], scale: [6.2, 4.8, 1], color: 0xfffaf2 },
    // Sunlit side window (front-left)
    { pos: [-8.6, 2.5, 2.8], rot: [0, Math.PI / 2, 0], scale: [7.5, 5.2, 1], color: 0xfff1dc },
    // Gentle cool fill card (right)
    { pos: [8.6, 1.8, 1.4], rot: [0, -Math.PI / 2, 0], scale: [5.5, 4.2, 1], color: 0xdbe6f6 },
    // Warm kicker rim strip (back-right)
    { pos: [3.8, 3.8, -8.5], rot: [0, 0, 0], scale: [6.5, 2.8, 1], color: 0xffdfba },
    // Warm paper tabletop bounce below (bright enough to keep exploded undersides clean)
    { pos: [0, -5.6, 0], rot: [-Math.PI / 2, 0, 0], scale: [14, 14, 1], color: 0xd8d2ca },
  ];

  const panelMats: MeshBasicMaterial[] = [];
  for (const p of panels) {
    const mat = new MeshBasicMaterial({ color: p.color });
    panelMats.push(mat);
    const mesh = new Mesh(panelGeo, mat);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    mesh.scale.set(...p.scale);
    envScene.add(mesh);
  }

  const envRenderTarget = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.52;

  roomGeo.dispose();
  roomMat.dispose();
  panelGeo.dispose();
  for (const m of panelMats) m.dispose();
  pmrem.dispose();

  // Balanced editorial key + warm rim + subtle lift
  const hemi = new HemisphereLight(0xfffaf4, 0xd8cec2, 0.55);
  scene.add(hemi);

  const keyLight = new DirectionalLight(0xfff4e4, 2.25);
  keyLight.position.set(-4.5, 7.4, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 20;
  const d = 4.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 4.0;
  scene.add(keyLight);

  const rimLight = new DirectionalLight(0xffdfb8, 0.9);
  rimLight.position.set(4.8, 4.2, -4.4);
  scene.add(rimLight);

  // Overhead warm broiler glow (only active during Lasagna Broil moment)
  const broilLight = new DirectionalLight(0xff6b14, 0);
  broilLight.position.set(0.2, 6.2, 0.5);
  scene.add(broilLight);

  // Seamless invisible tabletop shadow catcher + soft editorial contact shadow
  const shadowPlaneGeo = new PlaneGeometry(16, 16);
  const shadowPlaneMat = new ShadowMaterial({ opacity: 0.16 });
  const shadowPlane = new Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.006;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const contactGeo = new PlaneGeometry(6.0, 5.3);
  const contactMat = new MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const contactShadow = new Mesh(contactGeo, contactMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -0.003;
  scene.add(contactShadow);

  return {
    envRenderTarget,
    shadowPlane,
    contactShadow,
    keyLight,
    rimLight,
    broilLight,
    dispose() {
      envRenderTarget.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
    },
  };
}
