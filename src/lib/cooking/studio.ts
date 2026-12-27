import {
  BackSide, BoxGeometry, Color, DirectionalLight, HemisphereLight, Mesh,
  MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial,
  Texture, WebGLRenderer, WebGLRenderTarget,
} from 'three';

export interface StudioRig {
  envRenderTarget: WebGLRenderTarget;
  shadowPlane: Mesh;
  contactShadow: Mesh;
  keyLight: DirectionalLight;
  broilLight: DirectionalLight;
  dispose(): void;
}

export function createStudioRig(renderer: WebGLRenderer, scene: Scene, shadowTexture: Texture): StudioRig {
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  envScene.background = new Color(0x36312c);

  const roomGeo = new BoxGeometry(18, 12, 18);
  const roomMat = new MeshBasicMaterial({ color: 0x3f3a35, side: BackSide });
  envScene.add(new Mesh(roomGeo, roomMat));

  const panelGeo = new PlaneGeometry(1, 1);
  const panels: Array<[[number, number, number], [number, number, number], [number, number, number], number]> = [
    // Compact overhead softbox so sauce tops keep rich color without milky washout
    [[-1.2, 5.7, 1.2], [Math.PI / 2, 0, 0], [3.2, 2.4, 1], 0xfffaf2],
    [[-8.6, 2.5, 2.8], [0, Math.PI / 2, 0], [6.8, 4.6, 1], 0xfff1dc],
    [[8.6, 1.8, 1.4], [0, -Math.PI / 2, 0], [5.0, 3.8, 1], 0xdbe6f6],
    [[3.8, 3.8, -8.5], [0, 0, 0], [5.8, 2.6, 1], 0xffdfba],
    [[0, -5.6, 0], [-Math.PI / 2, 0, 0], [14, 14, 1], 0xd8d2ca],
  ];

  const panelMats: MeshBasicMaterial[] = [];
  for (const [pos, rot, scale, color] of panels) {
    const mat = new MeshBasicMaterial({ color });
    panelMats.push(mat);
    const mesh = new Mesh(panelGeo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    envScene.add(mesh);
  }

  const envRenderTarget = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.48;

  roomGeo.dispose();
  roomMat.dispose();
  panelGeo.dispose();
  for (const m of panelMats) m.dispose();
  pmrem.dispose();

  scene.add(new HemisphereLight(0xfffaf4, 0xd8cec2, 0.56));

  const keyLight = new DirectionalLight(0xfff4e4, 2.3);
  keyLight.position.set(-4.5, 7.4, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 20;
  keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -4.2;
  keyLight.shadow.camera.right = keyLight.shadow.camera.top = 4.2;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 3.5;
  scene.add(keyLight);

  const rimLight = new DirectionalLight(0xffdfb8, 0.85);
  rimLight.position.set(4.8, 4.2, -4.4);
  scene.add(rimLight);

  const broilLight = new DirectionalLight(0xff6b14, 0);
  broilLight.position.set(0.2, 6.2, 0.5);
  scene.add(broilLight);

  const shadowPlaneGeo = new PlaneGeometry(12, 12);
  const shadowPlaneMat = new ShadowMaterial({ opacity: 0.14 });
  const shadowPlane = new Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.006;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const contactGeo = new PlaneGeometry(4.6, 4.0);
  const contactMat = new MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.82,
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
    broilLight,
    dispose() {
      envRenderTarget.dispose();
      keyLight.shadow.map?.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
    },
  };
}
