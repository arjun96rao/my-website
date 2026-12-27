import {
  BoxGeometry,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three';
import { PALETTE } from './constants';

export type PlayerTeam = 'offense' | 'defense';

export interface PlayerAnimState {
  isBallHandler: boolean;
  openness: number;
  gatherAmount: number;
  shootTimer: number;
  passTimer: number;
  catchTimer: number;
  contestTimer: number;
  moveSpeed: number;
  lookTarget: Vector3;
  dribblePhase: number;
  dribbleHand: 1 | -1;
}

export class PlayerFigure {
  readonly id: number;
  readonly team: PlayerTeam;
  readonly root = new Group();
  readonly hitMesh: Mesh;
  readonly position = new Vector3();

  private readonly bodyGroup = new Group();
  private readonly torso = new Group();
  private readonly leftArmPivot: Group;
  private readonly rightArmPivot: Group;
  private readonly leftForearmPivot: Group;
  private readonly rightForearmPivot: Group;
  private readonly leftLegPivot: Group;
  private readonly rightLegPivot: Group;

  private readonly floorRing: Mesh | null = null;
  private readonly floorRingMat: MeshBasicMaterial | null = null;
  private readonly contactShadow: Mesh;

  private facingYaw = 0;
  private stridePhase = 0;
  private readonly breathSeed: number;

  private readonly openColor = new Color(PALETTE.openRing);
  private readonly guardedColor = new Color(PALETTE.guardedRing);

  constructor(
    id: number,
    team: PlayerTeam,
    initialPos: Vector3,
    shadowTexture: Texture,
    shared: PlayerSharedAssets
  ) {
    this.id = id;
    this.team = team;
    this.breathSeed = id * 1.73 + (team === 'defense' ? 3.1 : 0);
    this.position.copy(initialPos);
    this.root.position.copy(initialPos);

    const isOffense = team === 'offense';
    const jerseyMat = isOffense ? shared.offenseJerseyMat : shared.defenseJerseyMat;
    const trimMat = isOffense ? shared.offenseTrimMat : shared.defenseTrimMat;
    const shortsMat = isOffense ? shared.offenseShortsMat : shared.defenseShortsMat;
    const shoeMat = isOffense ? shared.offenseShoeMat : shared.defenseShoeMat;

    // Ground contact shadow
    const shadowMat = new MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.contactShadow = new Mesh(shared.shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.005;
    this.root.add(this.contactShadow);

    // Subtle openness ring for offensive players
    if (isOffense) {
      this.floorRingMat = new MeshBasicMaterial({
        color: PALETTE.guardedRing,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });
      this.floorRing = new Mesh(shared.ringGeo, this.floorRingMat);
      this.floorRing.rotation.x = -Math.PI / 2;
      this.floorRing.position.y = 0.008;
      this.root.add(this.floorRing);
    }

    this.root.add(this.bodyGroup);

    this.leftLegPivot = this.buildLeg(0.115, shared, shortsMat, shoeMat);
    this.rightLegPivot = this.buildLeg(-0.115, shared, shortsMat, shoeMat);
    this.bodyGroup.add(this.leftLegPivot, this.rightLegPivot);

    const shortsMesh = new Mesh(shared.shortsGeo, shortsMat);
    shortsMesh.position.y = 0.92;
    shortsMesh.castShadow = true;
    this.bodyGroup.add(shortsMesh);

    this.torso.position.y = 0.98;
    this.bodyGroup.add(this.torso);

    const chestMesh = new Mesh(shared.torsoGeo, jerseyMat);
    chestMesh.position.y = 0.28;
    chestMesh.castShadow = true;
    chestMesh.receiveShadow = true;
    this.torso.add(chestMesh);

    const bandMesh = new Mesh(shared.bandGeo, trimMat);
    bandMesh.position.y = 0.34;
    this.torso.add(bandMesh);

    const head = new Mesh(shared.headGeo, shared.skinMat);
    head.position.y = 0.69;
    this.torso.add(head);

    const leftArm = this.buildArm(0.23, shared);
    this.leftArmPivot = leftArm.shoulder;
    this.leftForearmPivot = leftArm.elbow;
    this.torso.add(this.leftArmPivot);

    const rightArm = this.buildArm(-0.23, shared);
    this.rightArmPivot = rightArm.shoulder;
    this.rightForearmPivot = rightArm.elbow;
    this.torso.add(this.rightArmPivot);

    // Invisible raycast cylinder (hitMat.visible = false skips GPU draw while raycasting still hits)
    this.hitMesh = new Mesh(shared.hitGeo, shared.hitMat);
    this.hitMesh.position.y = 1.05;
    this.hitMesh.userData = { playerId: id, team };
    this.root.add(this.hitMesh);
  }

  private buildLeg(
    xOffset: number,
    shared: PlayerSharedAssets,
    shortsMat: Material,
    shoeMat: Material
  ): Group {
    const hip = new Group();
    hip.position.set(xOffset, 0.9, 0);

    const thigh = new Mesh(shared.thighGeo, shortsMat);
    thigh.position.y = -0.17;
    thigh.castShadow = true;
    hip.add(thigh);

    const calf = new Mesh(shared.calfGeo, shared.skinMat);
    calf.position.y = -0.58;
    hip.add(calf);

    const shoe = new Mesh(shared.shoeGeo, shoeMat);
    shoe.position.set(0, -0.85, 0.045);
    hip.add(shoe);

    return hip;
  }

  private buildArm(
    xOffset: number,
    shared: PlayerSharedAssets
  ): { shoulder: Group; elbow: Group } {
    const shoulder = new Group();
    shoulder.position.set(xOffset, 0.49, 0);

    const upper = new Mesh(shared.upperArmGeo, shared.skinMat);
    upper.position.y = -0.14;
    shoulder.add(upper);

    const elbow = new Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);

    const lower = new Mesh(shared.forearmGeo, shared.skinMat);
    lower.position.y = -0.14;
    elbow.add(lower);

    return { shoulder, elbow };
  }

  getHandAnchor(out: Vector3, mode: 'chest' | 'shoot' | 'dribble', hand: 1 | -1 = 1): Vector3 {
    const sinY = Math.sin(this.facingYaw);
    const cosY = Math.cos(this.facingYaw);
    const rightX = -cosY;
    const rightZ = sinY;

    if (mode === 'shoot') {
      out.set(
        this.position.x + sinY * 0.24 + rightX * 0.08,
        this.bodyGroup.position.y + 1.98,
        this.position.z + cosY * 0.24 + rightZ * 0.08
      );
      return out;
    }

    if (mode === 'dribble') {
      const side = hand * 0.36;
      out.set(
        this.position.x + sinY * 0.34 + rightX * side,
        0.58,
        this.position.z + cosY * 0.34 + rightZ * side
      );
      return out;
    }

    out.set(
      this.position.x + sinY * 0.38,
      this.bodyGroup.position.y + 1.32,
      this.position.z + cosY * 0.38
    );
    return out;
  }

  getContestHandPos(out: Vector3): Vector3 {
    const sinY = Math.sin(this.facingYaw);
    const cosY = Math.cos(this.facingYaw);
    out.set(
      this.position.x + sinY * 0.28,
      this.bodyGroup.position.y + 2.34,
      this.position.z + cosY * 0.28
    );
    return out;
  }

  getTorsoWorldPos(out: Vector3): Vector3 {
    out.set(this.position.x, this.bodyGroup.position.y + 1.28, this.position.z);
    return out;
  }

  update(dt: number, elapsed: number, anim: PlayerAnimState): void {
    this.root.position.copy(this.position);

    const dx = anim.lookTarget.x - this.position.x;
    const dz = anim.lookTarget.z - this.position.z;
    if (dx * dx + dz * dz > 0.0001) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, dt * 11);
    }
    this.root.rotation.y = this.facingYaw;

    if (anim.moveSpeed > 0.15) {
      this.stridePhase += dt * (4.8 + anim.moveSpeed * 1.9);
    } else {
      const rest = Math.round(this.stridePhase / Math.PI) * Math.PI;
      this.stridePhase += (rest - this.stridePhase) * Math.min(1, dt * 8);
    }
    const strideAmp = anim.moveSpeed > 0.15 ? Math.min(0.46, anim.moveSpeed * 0.11) : 0;
    const breath = Math.sin(elapsed * 2.2 + this.breathSeed);

    let bodyY = breath * 0.014;
    let torsoLean = 0.06;
    let lArmX = -0.35;
    let rArmX = -0.35;
    let lArmZ = 0.12;
    let rArmZ = -0.12;
    let lForeX = -0.55;
    let rForeX = -0.55;
    let legSpread = 0.06;

    if (this.team === 'defense') {
      bodyY -= 0.085;
      torsoLean = 0.19 + Math.min(0.16, anim.moveSpeed * 0.035);
      legSpread = 0.16;
      const handWave = Math.sin(elapsed * 4.2 + this.breathSeed) * 0.12;
      lArmX = -0.95 + handWave;
      rArmX = -0.95 - handWave;
      lArmZ = 0.42;
      rArmZ = -0.42;
      lForeX = -0.45;
      rForeX = -0.45;

      if (anim.contestTimer > 0) {
        const t = 1 - anim.contestTimer / 0.56;
        bodyY = Math.sin(Math.min(1, t) * Math.PI) * 0.54;
        torsoLean = -0.04;
        rArmX = -2.85;
        rForeX = -0.08;
        rArmZ = -0.12;
        lArmX = -1.95;
        lForeX = -0.25;
        lArmZ = 0.25;
        legSpread = 0.04;
      }
    } else if (anim.shootTimer > 0) {
      const dur = 0.9;
      const p = Math.max(0, Math.min(1, 1 - anim.shootTimer / dur));
      const jumpPhase = p < 0.72 ? Math.sin((p / 0.72) * Math.PI) : 0;
      const lift = Math.min(1, p / 0.16);
      bodyY = jumpPhase * 0.44;
      torsoLean = -0.05 * jumpPhase;
      rArmX = -0.95 - lift * 1.6;
      lArmX = -0.95 - lift * 1.4;
      rForeX = p < 0.2 ? -1.1 : 0.12;
      lForeX = p < 0.2 ? -0.9 : -0.35;
      rArmZ = -0.05;
      lArmZ = 0.08;
    } else if (anim.gatherAmount > 0.02) {
      const g = anim.gatherAmount;
      bodyY -= g * 0.12;
      torsoLean = 0.14 * g;
      rArmX = -0.55 - g * 1.45;
      lArmX = -0.55 - g * 1.35;
      rForeX = -0.85 - g * 0.45;
      lForeX = -0.85 - g * 0.4;
      rArmZ = -0.08;
      lArmZ = 0.08;
    } else if (anim.passTimer > 0) {
      const p = Math.sin((anim.passTimer / 0.28) * Math.PI);
      torsoLean = 0.14 * p;
      lArmX = -0.4 - p * 1.15;
      rArmX = -0.4 - p * 1.15;
      lForeX = -0.5 + p * 0.35;
      rForeX = -0.5 + p * 0.35;
      lArmZ = 0.14 * p;
      rArmZ = -0.14 * p;
    } else if (anim.catchTimer > 0) {
      const c = Math.sin((anim.catchTimer / 0.26) * Math.PI);
      bodyY -= 0.05 * c;
      lArmX = -1.05;
      rArmX = -1.05;
      lForeX = -0.75;
      rForeX = -0.75;
    } else if (anim.isBallHandler) {
      const h = Math.pow(Math.abs(Math.sin(anim.dribblePhase * 0.5)), 0.72);
      bodyY -= 0.04 + (1 - h) * 0.03;
      torsoLean = 0.12;
      if (anim.dribbleHand === 1) {
        rArmX = -0.4 - h * 0.15;
        rForeX = -0.2 - h * 0.7;
        rArmZ = -0.18;
        lArmX = -0.55;
        lForeX = -0.75;
        lArmZ = 0.22;
      } else {
        lArmX = -0.4 - h * 0.15;
        lForeX = -0.2 - h * 0.7;
        lArmZ = 0.18;
        rArmX = -0.55;
        rForeX = -0.75;
        rArmZ = -0.22;
      }
    } else {
      const ready = 0.35 + anim.openness * 0.65;
      bodyY -= 0.025 * ready;
      lArmX = -0.45 - ready * 0.55;
      rArmX = -0.45 - ready * 0.55;
      lForeX = -0.55 - ready * 0.3;
      rForeX = -0.55 - ready * 0.3;
      lArmZ = 0.16;
      rArmZ = -0.16;
    }

    const lerpRate = Math.min(1, dt * 16);
    this.bodyGroup.position.y += (bodyY - this.bodyGroup.position.y) * lerpRate;
    this.torso.rotation.x += (torsoLean - this.torso.rotation.x) * lerpRate;

    this.leftArmPivot.rotation.x += (lArmX - this.leftArmPivot.rotation.x) * lerpRate;
    this.rightArmPivot.rotation.x += (rArmX - this.rightArmPivot.rotation.x) * lerpRate;
    this.leftArmPivot.rotation.z += (lArmZ - this.leftArmPivot.rotation.z) * lerpRate;
    this.rightArmPivot.rotation.z += (rArmZ - this.rightArmPivot.rotation.z) * lerpRate;
    this.leftForearmPivot.rotation.x += (lForeX - this.leftForearmPivot.rotation.x) * lerpRate;
    this.rightForearmPivot.rotation.x += (rForeX - this.rightForearmPivot.rotation.x) * lerpRate;

    const legSwing = Math.sin(this.stridePhase) * strideAmp;
    this.leftLegPivot.rotation.x = legSwing;
    this.rightLegPivot.rotation.x = -legSwing;
    this.leftLegPivot.rotation.z = legSpread;
    this.rightLegPivot.rotation.z = -legSpread;

    const jumpLift = Math.max(0, this.bodyGroup.position.y);
    this.contactShadow.scale.setScalar(Math.max(0.62, 1 - jumpLift * 0.52));
    (this.contactShadow.material as MeshBasicMaterial).opacity = Math.max(
      0.22,
      0.62 - jumpLift * 0.55
    );

    if (this.floorRing && this.floorRingMat) {
      if (anim.isBallHandler) {
        const open = Math.max(0, Math.min(1, anim.openness));
        this.floorRingMat.color.copy(this.guardedColor).lerp(this.openColor, open);
        const pulse = 1 + Math.sin(elapsed * 3.1) * 0.025 * open;
        this.floorRing.scale.setScalar(1.04 * pulse);
        this.floorRingMat.opacity = 0.22 + open * 0.36;
      } else {
        const openCue = Math.max(0, Math.min(1, (anim.openness - 0.32) / 0.68));
        this.floorRingMat.color.copy(this.guardedColor).lerp(this.openColor, openCue);
        const pulse = 1 + Math.sin(elapsed * 3.2 + this.breathSeed) * 0.03 * openCue;
        this.floorRing.scale.setScalar((0.94 + openCue * 0.12) * pulse);
        this.floorRingMat.opacity = 0.14 + openCue * 0.38;
      }
    }
  }

  dispose(): void {
    (this.contactShadow.material as Material).dispose();
    if (this.floorRingMat) this.floorRingMat.dispose();
  }
}

export interface PlayerSharedAssets {
  torsoGeo: BufferGeometry;
  bandGeo: BufferGeometry;
  shortsGeo: BufferGeometry;
  headGeo: BufferGeometry;
  upperArmGeo: BufferGeometry;
  forearmGeo: BufferGeometry;
  thighGeo: BufferGeometry;
  calfGeo: BufferGeometry;
  shoeGeo: BufferGeometry;
  shadowGeo: BufferGeometry;
  ringGeo: BufferGeometry;
  hitGeo: BufferGeometry;
  offenseJerseyMat: MeshStandardMaterial;
  offenseTrimMat: MeshStandardMaterial;
  offenseShortsMat: MeshStandardMaterial;
  offenseShoeMat: MeshStandardMaterial;
  defenseJerseyMat: MeshStandardMaterial;
  defenseTrimMat: MeshStandardMaterial;
  defenseShortsMat: MeshStandardMaterial;
  defenseShoeMat: MeshStandardMaterial;
  skinMat: MeshStandardMaterial;
  hitMat: MeshBasicMaterial;
  dispose: () => void;
}

export function createPlayerSharedAssets(): PlayerSharedAssets {
  const torsoGeo = new CylinderGeometry(0.19, 0.155, 0.54, 14);
  const bandGeo = new CylinderGeometry(0.188, 0.176, 0.13, 14);
  const shortsGeo = new CylinderGeometry(0.162, 0.175, 0.22, 12);
  const headGeo = new SphereGeometry(0.125, 16, 14);
  const upperArmGeo = new CapsuleGeometry(0.048, 0.19, 6, 10);
  const forearmGeo = new CapsuleGeometry(0.042, 0.19, 6, 10);
  const thighGeo = new CylinderGeometry(0.078, 0.068, 0.34, 10);
  const calfGeo = new CapsuleGeometry(0.048, 0.34, 6, 10);
  const shoeGeo = new BoxGeometry(0.1, 0.07, 0.21);
  const shadowGeo = new PlaneGeometry(0.95, 0.95);
  const ringGeo = new RingGeometry(0.44, 0.56, 36);
  const hitGeo = new CylinderGeometry(0.78, 0.78, 2.25, 10);

  const offenseJerseyMat = new MeshStandardMaterial({
    color: PALETTE.offenseJersey,
    roughness: 0.74,
    metalness: 0.02,
  });
  const offenseTrimMat = new MeshStandardMaterial({
    color: PALETTE.offenseTrim,
    roughness: 0.62,
    metalness: 0.04,
  });
  const offenseShortsMat = new MeshStandardMaterial({
    color: PALETTE.offenseShorts,
    roughness: 0.8,
  });
  const offenseShoeMat = new MeshStandardMaterial({
    color: PALETTE.shoeOffense,
    roughness: 0.68,
  });

  const defenseJerseyMat = new MeshStandardMaterial({
    color: PALETTE.defenseJersey,
    roughness: 0.72,
    metalness: 0.05,
  });
  const defenseTrimMat = new MeshStandardMaterial({
    color: PALETTE.defenseTrim,
    roughness: 0.65,
  });
  const defenseShortsMat = new MeshStandardMaterial({
    color: PALETTE.defenseShorts,
    roughness: 0.82,
  });
  const defenseShoeMat = new MeshStandardMaterial({
    color: PALETTE.shoeDefense,
    roughness: 0.68,
  });

  const skinMat = new MeshStandardMaterial({
    color: PALETTE.skinTone,
    roughness: 0.66,
    metalness: 0.02,
  });
  const hitMat = new MeshBasicMaterial({ visible: false });

  const all = [
    torsoGeo,
    bandGeo,
    shortsGeo,
    headGeo,
    upperArmGeo,
    forearmGeo,
    thighGeo,
    calfGeo,
    shoeGeo,
    shadowGeo,
    ringGeo,
    hitGeo,
    offenseJerseyMat,
    offenseTrimMat,
    offenseShortsMat,
    offenseShoeMat,
    defenseJerseyMat,
    defenseTrimMat,
    defenseShortsMat,
    defenseShoeMat,
    skinMat,
    hitMat,
  ];

  return {
    torsoGeo,
    bandGeo,
    shortsGeo,
    headGeo,
    upperArmGeo,
    forearmGeo,
    thighGeo,
    calfGeo,
    shoeGeo,
    shadowGeo,
    ringGeo,
    hitGeo,
    offenseJerseyMat,
    offenseTrimMat,
    offenseShortsMat,
    offenseShoeMat,
    defenseJerseyMat,
    defenseTrimMat,
    defenseShortsMat,
    defenseShoeMat,
    skinMat,
    hitMat,
    dispose: () => {
      for (const item of all) item.dispose();
    },
  };
}
