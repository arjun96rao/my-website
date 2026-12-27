import {
  CapsuleGeometry,
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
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
  leftArmX: number;
  rightArmX: number;
  leftArmZ: number;
  rightArmZ: number;
  leftLegX: number;
  rightLegX: number;
  crouch: number;
  jump: number;
};

export type PlayerResources = {
  geometries: BufferGeometry[];
  materials: Material[];
  torsoGeo: CapsuleGeometry;
  shortsGeo: CapsuleGeometry;
  headGeo: SphereGeometry;
  armGeo: CapsuleGeometry;
  legGeo: CapsuleGeometry;
  ringGeo: RingGeometry;
  shadowGeo: CircleGeometry;
  hitGeo: SphereGeometry;
  offenseJersey: MeshStandardMaterial;
  offenseShorts: MeshStandardMaterial;
  defenseJersey: MeshStandardMaterial;
  defenseShorts: MeshStandardMaterial;
  skin: MeshStandardMaterial;
  ringMat: MeshBasicMaterial;
  shadowMat: MeshBasicMaterial;
  hitMat: MeshBasicMaterial;
};

function damp(current: number, target: number, lambda: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function createPlayerResources(): PlayerResources {
  const torsoGeo = new CapsuleGeometry(0.18, 0.38, 4, 10);
  const shortsGeo = new CapsuleGeometry(0.17, 0.12, 3, 8);
  const headGeo = new SphereGeometry(0.13, 12, 10);
  const armGeo = new CapsuleGeometry(0.055, 0.42, 3, 8);
  const legGeo = new CapsuleGeometry(0.065, 0.7, 3, 8);
  const ringGeo = new RingGeometry(0.46, 0.53, 40);
  const shadowGeo = new CircleGeometry(0.34, 18);
  const hitGeo = new SphereGeometry(0.75, 10, 8);

  const offenseJersey = new MeshStandardMaterial({ color: 0x111111, roughness: 0.62, metalness: 0.05 });
  const offenseShorts = new MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.55, metalness: 0.04 });
  const defenseJersey = new MeshStandardMaterial({ color: 0x6f8a9b, roughness: 0.62, metalness: 0.05 });
  const defenseShorts = new MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.55, metalness: 0.04 });
  const skin = new MeshStandardMaterial({ color: 0xc4a484, roughness: 0.7, metalness: 0 });
  const ringMat = new MeshBasicMaterial({
    color: 0xfffdf8,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const shadowMat = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const hitMat = new MeshBasicMaterial({ visible: false });

  return {
    geometries: [torsoGeo, shortsGeo, headGeo, armGeo, legGeo, ringGeo, shadowGeo, hitGeo],
    materials: [
      offenseJersey,
      offenseShorts,
      defenseJersey,
      defenseShorts,
      skin,
      ringMat,
      shadowMat,
      hitMat,
    ],
    torsoGeo,
    shortsGeo,
    headGeo,
    armGeo,
    legGeo,
    ringGeo,
    shadowGeo,
    hitGeo,
    offenseJersey,
    offenseShorts,
    defenseJersey,
    defenseShorts,
    skin,
    ringMat,
    shadowMat,
    hitMat,
  };
}

export function createPlayer(
  role: PlayerRole,
  x: number,
  z: number,
  resources: PlayerResources,
): PlayerKit {
  const group = new Group();
  const offense = role === 'offense';
  const jersey = offense ? resources.offenseJersey : resources.defenseJersey;
  const shortsMat = offense ? resources.offenseShorts : resources.defenseShorts;

  const torso = new Mesh(resources.torsoGeo, jersey);
  torso.position.y = 1.18;
  torso.castShadow = true;
  group.add(torso);

  const shorts = new Mesh(resources.shortsGeo, shortsMat);
  shorts.position.y = 0.86;
  shorts.castShadow = true;
  group.add(shorts);

  const head = new Mesh(resources.headGeo, resources.skin);
  head.position.y = 1.58;
  head.castShadow = true;
  group.add(head);

  const leftArm = limb(resources.armGeo, resources.skin, 0.42);
  leftArm.position.set(-0.24, 1.38, 0);
  group.add(leftArm);

  const rightArm = limb(resources.armGeo, resources.skin, 0.42);
  rightArm.position.set(0.24, 1.38, 0);
  group.add(rightArm);

  const leftLeg = limb(resources.legGeo, resources.skin, 0.7);
  leftLeg.position.set(-0.1, 0.78, 0);
  group.add(leftLeg);

  const rightLeg = limb(resources.legGeo, resources.skin, 0.7);
  rightLeg.position.set(0.1, 0.78, 0);
  group.add(rightLeg);

  const ring = new Mesh(resources.ringGeo, resources.ringMat.clone());
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  ring.visible = offense;
  group.add(ring);

  const shadow = new Mesh(resources.shadowGeo, resources.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  group.add(shadow);

  const hit = new Mesh(resources.hitGeo, resources.hitMat);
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
    leftArmX: 0.18,
    rightArmX: 0.18,
    leftArmZ: 0.12,
    rightArmZ: -0.12,
    leftLegX: 0.08,
    rightLegX: -0.06,
    crouch: 0,
    jump: 0,
  };
}

function limb(geometry: CapsuleGeometry, material: MeshStandardMaterial, length: number): Group {
  const pivot = new Group();
  const mesh = new Mesh(geometry, material);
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
    rightArmX = -(0.55 + bounce * 0.45);
    leftArmX = 0.35;
    crouch = 0.04;
  } else if (player.anim === 'pass') {
    const k = Math.min(1, t / 0.28);
    rightArmX = -1.15 * Math.sin(k * Math.PI);
    leftArmX = -1.05 * Math.sin(k * Math.PI);
    if (t > 0.42) player.anim = 'idle';
  } else if (player.anim === 'catch') {
    const k = Math.min(1, t / 0.2);
    leftArmX = -0.9 * (1 - k) - 0.2;
    rightArmX = -0.9 * (1 - k) - 0.2;
    if (t > 0.2) player.anim = hasBall ? 'dribble' : 'idle';
  } else if (player.anim === 'shoot') {
    if (t < 0.15) {
      const g = t / 0.15;
      crouch = 0.08 * g;
      leftArmX = -0.4 - 0.7 * g;
      rightArmX = -0.45 - 0.75 * g;
    } else {
      const k = Math.min(1, (t - 0.15) / 0.35);
      jump = Math.sin(Math.min(1, k) * Math.PI) * 0.22;
      leftArmX = -2.35;
      rightArmX = -2.45;
      if (t > 0.5) player.anim = 'idle';
    }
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

  player.leftArmX = damp(player.leftArmX, leftArmX, 14, dt);
  player.rightArmX = damp(player.rightArmX, rightArmX, 14, dt);
  player.leftArmZ = damp(player.leftArmZ, leftArmZ, 14, dt);
  player.rightArmZ = damp(player.rightArmZ, rightArmZ, 14, dt);
  player.leftLegX = damp(player.leftLegX, leftLegX, 14, dt);
  player.rightLegX = damp(player.rightLegX, rightLegX, 14, dt);
  player.crouch = damp(player.crouch, crouch, 14, dt);
  player.jump = damp(player.jump, jump, 14, dt);

  player.group.position.set(player.x, player.jump - player.crouch, player.z);
  player.group.rotation.y = player.yaw;
  player.leftArm.rotation.x = player.leftArmX;
  player.rightArm.rotation.x = player.rightArmX;
  player.leftArm.rotation.z = player.leftArmZ;
  player.rightArm.rotation.z = player.rightArmZ;
  player.leftLeg.rotation.x = player.leftLegX;
  player.rightLeg.rotation.x = player.rightLegX;
  player.shadow.scale.setScalar(1 - player.jump * 0.7);
  (player.shadow.material as MeshBasicMaterial).opacity = 0.16 * (1 - player.jump * 0.45);

  if (player.role === 'offense') {
    const ringMat = player.ring.material as MeshBasicMaterial;
    ringMat.opacity = 0.08 + player.openness * 0.34;
    ringMat.color.setHex(0xfffdf8);
    player.ring.scale.setScalar(0.96 + player.openness * 0.12);
  }
}

export function playAnim(player: PlayerKit, anim: PlayerAnim) {
  player.anim = anim;
  player.animT = 0;
}

export function disposePlayerResources(resources: PlayerResources, extras: Material[] = []) {
  for (const g of resources.geometries) g.dispose();
  for (const m of resources.materials) m.dispose();
  for (const m of extras) m.dispose();
}
