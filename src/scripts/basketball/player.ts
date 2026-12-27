import {
  CapsuleGeometry,
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from 'three';

export type PlayerRole = 'offense' | 'defense';
export type PlayerAnim = 'idle' | 'dribble' | 'pass' | 'catch' | 'shoot' | 'closeout' | 'contest';

export type PlayerKit = {
  group: Group;
  hit: Mesh;
  ring: Mesh;
  shadow: Mesh;
  torso: Mesh;
  head: Mesh;
  leftArm: Group;
  rightArm: Group;
  leftLeg: Group;
  rightLeg: Group;
  role: PlayerRole;
  anim: PlayerAnim;
  animT: number;
  breath: number;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  openness: number;
};

const geoCache: BufferGeometry[] = [];
const matCache: Material[] = [];

function geo<T extends BufferGeometry>(g: T): T {
  geoCache.push(g);
  return g;
}

function mat<T extends Material>(m: T): T {
  matCache.push(m);
  return m;
}

export function playerResources() {
  return { geometries: geoCache, materials: matCache };
}

export function createPlayer(role: PlayerRole, x: number, z: number, hueShift = 0): PlayerKit {
  const group = new Group();
  const offense = role === 'offense';
  const body = new Color(offense ? 0x2a2d31 : 0x8a4a3a).offsetHSL(hueShift, 0, 0);
  const trim = new Color(offense ? 0xd8d2c6 : 0xe8d3c4);
  const skin = new Color(offense ? 0xc4a48a : 0xb88972);

  const bodyMat = mat(new MeshStandardMaterial({ color: body, roughness: 0.62, metalness: 0.05 }));
  const trimMat = mat(new MeshStandardMaterial({ color: trim, roughness: 0.55, metalness: 0.04 }));
  const skinMat = mat(new MeshStandardMaterial({ color: skin, roughness: 0.7, metalness: 0 }));

  const torso = new Mesh(geo(new CapsuleGeometry(0.18, 0.38, 4, 10)), bodyMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  group.add(torso);

  const shorts = new Mesh(geo(new CapsuleGeometry(0.17, 0.12, 3, 8)), trimMat);
  shorts.position.y = 0.86;
  shorts.castShadow = true;
  group.add(shorts);

  const head = new Mesh(geo(new SphereGeometry(0.13, 12, 10)), skinMat);
  head.position.y = 1.58;
  head.castShadow = true;
  group.add(head);

  const leftArm = limb(bodyMat, 0.055, 0.42);
  leftArm.position.set(-0.24, 1.38, 0);
  group.add(leftArm);

  const rightArm = limb(bodyMat, 0.055, 0.42);
  rightArm.position.set(0.24, 1.38, 0);
  group.add(rightArm);

  const leftLeg = limb(bodyMat, 0.065, 0.7);
  leftLeg.position.set(-0.1, 0.78, 0);
  group.add(leftLeg);

  const rightLeg = limb(bodyMat, 0.065, 0.7);
  rightLeg.position.set(0.1, 0.78, 0);
  group.add(rightLeg);

  const ringMat = mat(
    new MeshBasicMaterial({
      color: offense ? 0x6a6a6a : 0x8a4a3a,
      transparent: true,
      opacity: offense ? 0.28 : 0.12,
      depthWrite: false,
    }),
  );
  const ring = new Mesh(geo(new CircleGeometry(0.42, 24)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  group.add(ring);

  const shadowMat = mat(
    new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  const shadow = new Mesh(geo(new CircleGeometry(0.34, 18)), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  group.add(shadow);

  const hitMat = mat(new MeshBasicMaterial({ visible: false }));
  const hit = new Mesh(geo(new SphereGeometry(1.12, 10, 8)), hitMat);
  hit.position.y = 1.15;
  group.add(hit);

  group.position.set(x, 0, z);

  return {
    group,
    hit,
    ring,
    shadow,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    role,
    anim: 'idle',
    animT: 0,
    breath: Math.random() * Math.PI * 2,
    homeX: x,
    homeZ: z,
    x,
    z,
    yaw: 0,
    openness: 0,
  };
}

function limb(material: MeshStandardMaterial, radius: number, length: number): Group {
  const pivot = new Group();
  const mesh = new Mesh(geo(new CapsuleGeometry(radius, length, 3, 8)), material);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

export function setPlayerPose(player: PlayerKit, dt: number, time: number, hasBall: boolean) {
  player.animT += dt;
  player.breath += dt * 2.1;
  const breathe = Math.sin(player.breath) * 0.012;
  player.torso.position.y = 1.18 + breathe;
  player.head.position.y = 1.58 + breathe;

  const t = player.animT;
  let leftArmX = 0.18;
  let rightArmX = 0.18;
  let leftArmZ = 0.12;
  let rightArmZ = -0.12;
  let leftLegX = 0.08;
  let rightLegX = -0.06;
  let crouch = 0;
  let jump = 0;

  if (player.anim === 'dribble' || (hasBall && player.anim === 'idle')) {
    const bounce = Math.abs(Math.sin(time * 9.2));
    rightArmX = 0.55 + bounce * 0.55;
    leftArmX = 0.35;
    crouch = 0.04;
  } else if (player.anim === 'pass') {
    const k = Math.min(1, t / 0.28);
    rightArmX = -1.15 * Math.sin(k * Math.PI);
    leftArmX = -1.05 * Math.sin(k * Math.PI);
    if (t > 0.42) player.anim = 'idle';
  } else if (player.anim === 'catch') {
    const k = Math.min(1, t / 0.26);
    leftArmX = -0.9 * (1 - k) - 0.2;
    rightArmX = -0.9 * (1 - k) - 0.2;
    if (t > 0.34) player.anim = hasBall ? 'dribble' : 'idle';
  } else if (player.anim === 'shoot') {
    const k = Math.min(1, t / 0.46);
    jump = Math.sin(k * Math.PI) * 0.28;
    leftArmX = -2.35 * Math.min(1, k * 1.4);
    rightArmX = -2.45 * Math.min(1, k * 1.4);
    if (t > 0.7) player.anim = 'idle';
  } else if (player.anim === 'closeout') {
    leftArmX = -0.7;
    rightArmX = -0.85;
    leftArmZ = 0.55;
    rightArmZ = -0.55;
    crouch = 0.08;
    leftLegX = 0.28;
    rightLegX = -0.22;
  } else if (player.anim === 'contest') {
    const k = Math.min(1, t / 0.5);
    jump = Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.42;
    leftArmX = -2.5;
    rightArmX = -2.55;
    if (t > 0.72) player.anim = 'closeout';
  } else {
    leftArmX = 0.22 + Math.sin(time * 1.6 + player.breath) * 0.04;
    rightArmX = 0.2 + Math.cos(time * 1.5 + player.breath) * 0.04;
    leftLegX = 0.1;
    rightLegX = -0.08;
  }

  player.group.position.set(player.x, jump - crouch, player.z);
  player.group.rotation.y = player.yaw;
  player.leftArm.rotation.x = leftArmX;
  player.rightArm.rotation.x = rightArmX;
  player.leftArm.rotation.z = leftArmZ;
  player.rightArm.rotation.z = rightArmZ;
  player.leftLeg.rotation.x = leftLegX;
  player.rightLeg.rotation.x = rightLegX;
  player.shadow.scale.setScalar(1 - jump * 0.7);
  (player.shadow.material as MeshBasicMaterial).opacity = 0.16 * (1 - jump * 0.45);

  if (player.role === 'offense') {
    const ringMat = player.ring.material as MeshBasicMaterial;
    ringMat.opacity = 0.12 + player.openness * 0.38;
    ringMat.color.setHSL(0.08, 0.15 + player.openness * 0.35, 0.38 + player.openness * 0.12);
    player.ring.scale.setScalar(0.92 + player.openness * 0.28);
  }
}

export function playAnim(player: PlayerKit, anim: PlayerAnim) {
  player.anim = anim;
  player.animT = 0;
}
