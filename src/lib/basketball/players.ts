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
  /** 0 = idle/guarded, 1 = wide open */
  openness: number;
  /** 0 = neutral, 1 = hovered teammate */
  hoverAmount: number;
  /** 0..1 aiming/gather crouch */
  gatherAmount: number;
  /** >0 counts down during jump shot release */
  shootTimer: number;
  /** >0 counts down during pass push */
  passTimer: number;
  /** >0 counts down during catch absorb */
  catchTimer: number;
  /** >0 counts down during defensive jump contest */
  contestTimer: number;
  /** Movement speed in m/s for stride & defensive slide animation */
  moveSpeed: number;
  /** World-space point the player should face (e.g. hoop or ball) */
  lookTarget: Vector3;
  /** Dribble cycle phase in radians (only relevant for ball handler) */
  dribblePhase: number;
  /** +1 = right hand dribble, -1 = left hand dribble */
  dribbleHand: 1 | -1;
}

/**
 * Articulated minimalist architectural 3D basketball player.
 * Uses clean geometric capsules/cylinders and shared materials for low draw calls
 * and crisp sunlit silhouettes on the white paper canvas.
 */
export class PlayerFigure {
  readonly id: number;
  readonly team: PlayerTeam;
  readonly root: Group;
  readonly hitMesh: Mesh;

  private readonly bodyGroup: Group;
  private readonly torso: Group;
  private readonly head: Mesh;
  private readonly leftArmPivot: Group;
  private readonly rightArmPivot: Group;
  private readonly leftForearmPivot: Group;
  private readonly rightForearmPivot: Group;
  private readonly leftLegPivot: Group;
  private readonly rightLegPivot: Group;

  private readonly floorRing: Mesh | null = null;
  private readonly floorRingMat: MeshBasicMaterial | null = null;
  private readonly contactShadow: Mesh;

  readonly position = new Vector3();
  private facingYaw = 0;
  private stridePhase = 0;
  private readonly breathSeed: number;

  // Scratch colors to avoid per-frame allocations
  private readonly openColor = new Color(PALETTE.openRing);
  private readonly guardedColor = new Color(PALETTE.guardedRing);
  private readonly inkColor = new Color(PALETTE.ink);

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

    this.root = new Group();
    this.root.position.copy(initialPos);

    const jerseyMat =
      team === 'offense' ? shared.offenseJerseyMat : shared.defenseJerseyMat;
    const trimMat =
      team === 'offense' ? shared.offenseTrimMat : shared.defenseTrimMat;
    const shortsMat =
      team === 'offense' ? shared.offenseShortsMat : shared.defenseShortsMat;
    const shoeMat =
      team === 'offense' ? shared.offenseShoeMat : shared.defenseShoeMat;

    // Soft ground contact shadow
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

    // Whisper-quiet floor spacing/openness ring for offensive players
    if (team === 'offense') {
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

    // Articulated body container (moves vertically during jumps / crouch)
    this.bodyGroup = new Group();
    this.root.add(this.bodyGroup);

    // Legs (hip pivot at y = 0.90; player faces +Z, so +X is left and -X is right)
    this.leftLegPivot = this.buildLeg(0.115, shared, shortsMat, shoeMat);
    this.rightLegPivot = this.buildLeg(-0.115, shared, shortsMat, shoeMat);
    this.bodyGroup.add(this.leftLegPivot, this.rightLegPivot);

    // Pelvis / shorts waist
    const shortsMesh = new Mesh(shared.shortsGeo, shortsMat);
    shortsMesh.position.y = 0.92;
    shortsMesh.castShadow = true;
    this.bodyGroup.add(shortsMesh);

    // Torso pivot at waist (y = 0.98)
    this.torso = new Group();
    this.torso.position.y = 0.98;
    this.bodyGroup.add(this.torso);

    const chestMesh = new Mesh(shared.torsoGeo, jerseyMat);
    chestMesh.position.y = 0.28;
    chestMesh.castShadow = true;
    chestMesh.receiveShadow = true;
    this.torso.add(chestMesh);

    // Minimalist architectural chest stripe
    const bandMesh = new Mesh(shared.bandGeo, trimMat);
    bandMesh.position.y = 0.34;
    this.torso.add(bandMesh);

    // Head
    this.head = new Mesh(shared.headGeo, shared.skinMat);
    this.head.position.y = 0.69;
    this.head.castShadow = true;
    this.torso.add(this.head);

    // Arms attached at shoulders (y = 0.49 in torso space; +X = left, -X = right)
    const leftArm = this.buildArm(0.23, shared);
    this.leftArmPivot = leftArm.shoulder;
    this.leftForearmPivot = leftArm.elbow;
    this.torso.add(this.leftArmPivot);

    const rightArm = this.buildArm(-0.23, shared);
    this.rightArmPivot = rightArm.shoulder;
    this.rightForearmPivot = rightArm.elbow;
    this.torso.add(this.rightArmPivot);

    // Generous invisible hit cylinder for effortless tap-to-pass on desktop & mobile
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
    calf.castShadow = true;
    hip.add(calf);

    const shoe = new Mesh(shared.shoeGeo, shoeMat);
    shoe.position.set(0, -0.85, 0.045);
    shoe.castShadow = true;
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
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);

    const lower = new Mesh(shared.forearmGeo, shared.skinMat);
    lower.position.y = -0.14;
    lower.castShadow = true;
    elbow.add(lower);

    return { shoulder, elbow };
  }

  /** Returns the world-space position of the player's hands for shooting/passing/catching */
  getHandAnchor(out: Vector3, mode: 'chest' | 'shoot' | 'dribble', hand: 1 | -1 = 1): Vector3 {
    const sinY = Math.sin(this.facingYaw);
    const cosY = Math.cos(this.facingYaw);
    // Local +Z is forward, +X is player's left, -X is player's right in Three.js standard right-handed facing +Z
    // Wait: rotation.y = atan2(dx, dz) aligns local +Z with (dx, dz).
    // Local +X maps to (cosY, 0, -sinY). So player's right side is local -X = (-cosY, 0, sinY).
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

    // Chest catch/pass anchor
    out.set(
      this.position.x + sinY * 0.38,
      this.bodyGroup.position.y + 1.32,
      this.position.z + cosY * 0.38
    );
    return out;
  }

  /** Returns the approximate world position of the defender's raised contesting hand */
  getContestHandPos(out: Vector3): Vector3 {
    const sinY = Math.sin(this.facingYaw);
    const cosY = Math.cos(this.facingYaw);
    out.set(
      this.position.x + sinY * 0.26,
      this.bodyGroup.position.y + 2.28,
      this.position.z + cosY * 0.26
    );
    return out;
  }

  /** Returns the player's torso world center for screen-space hit-testing */
  getTorsoWorldPos(out: Vector3): Vector3 {
    out.set(this.position.x, this.bodyGroup.position.y + 1.28, this.position.z);
    return out;
  }

  update(dt: number, elapsed: number, anim: PlayerAnimState): void {
    this.root.position.copy(this.position);

    // Smooth yaw toward lookTarget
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

    // Stride animation while moving
    if (anim.moveSpeed > 0.15) {
      this.stridePhase += dt * (4.8 + anim.moveSpeed * 1.9);
    } else {
      // Gently relax stride toward neutral stance
      this.stridePhase += (Math.round(this.stridePhase / Math.PI) * Math.PI - this.stridePhase) * Math.min(1, dt * 8);
    }
    const strideAmp = Math.min(0.46, anim.moveSpeed * 0.11);
    const breath = Math.sin(elapsed * 2.2 + this.breathSeed);

    // Default athletic stance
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
      // Defensive low stance + active hands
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

      // Athletic jump-contest animation
      if (anim.contestTimer > 0) {
        const t = 1 - anim.contestTimer / 0.56; // 0 -> 1 over 0.56s
        const jumpArc = Math.sin(Math.min(1, t) * Math.PI);
        bodyY = jumpArc * 0.54;
        torsoLean = -0.04;
        // High outstretched contesting arm + balance arm
        rArmX = -2.85;
        rForeX = -0.08;
        rArmZ = -0.12;
        lArmX = -1.95;
        lForeX = -0.25;
        lArmZ = 0.25;
        legSpread = 0.04;
      }
    } else {
      // Offensive animations
      if (anim.shootTimer > 0) {
        const dur = 0.68;
        const p = Math.max(0, Math.min(1, 1 - anim.shootTimer / dur));
        // Rise cleanly in first 45%, land softly by 80%, hold goose-neck follow-through
        const jumpPhase = p < 0.78 ? Math.sin((p / 0.78) * Math.PI) : 0;
        bodyY = jumpPhase * 0.42;
        torsoLean = -0.05 * jumpPhase;
        // Classic crisp jump-shot follow-through
        rArmX = -2.55;
        rForeX = -0.22;
        rArmZ = -0.05;
        lArmX = -2.35;
        lForeX = -0.35;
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
        // Live rhythmic dribble bob
        const dWave = Math.sin(anim.dribblePhase);
        bodyY -= 0.05 + Math.max(0, -dWave) * 0.035;
        torsoLean = 0.12;
        if (anim.dribbleHand === 1) {
          rArmX = -0.55 - dWave * 0.28;
          rForeX = -0.65 + dWave * 0.38;
          rArmZ = -0.18;
          lArmX = -0.55;
          lForeX = -0.75;
          lArmZ = 0.22;
        } else {
          lArmX = -0.55 - dWave * 0.28;
          lForeX = -0.65 + dWave * 0.38;
          lArmZ = 0.18;
          rArmX = -0.55;
          rForeX = -0.75;
          rArmZ = -0.22;
        }
      } else {
        // Off-ball teammate: hands ready to catch when open!
        const ready = 0.35 + anim.openness * 0.65 + anim.hoverAmount * 0.25;
        bodyY -= 0.025 * ready;
        lArmX = -0.45 - ready * 0.55;
        rArmX = -0.45 - ready * 0.55;
        lForeX = -0.55 - ready * 0.3;
        rForeX = -0.55 - ready * 0.3;
        lArmZ = 0.16;
        rArmZ = -0.16;
      }
    }

    // Apply smooth pose
    const lerpRate = Math.min(1, dt * 16);
    this.bodyGroup.position.y += (bodyY - this.bodyGroup.position.y) * lerpRate;
    this.torso.rotation.x += (torsoLean - this.torso.rotation.x) * lerpRate;

    this.leftArmPivot.rotation.x += (lArmX - this.leftArmPivot.rotation.x) * lerpRate;
    this.rightArmPivot.rotation.x += (rArmX - this.rightArmPivot.rotation.x) * lerpRate;
    this.leftArmPivot.rotation.z += (lArmZ - this.leftArmPivot.rotation.z) * lerpRate;
    this.rightArmPivot.rotation.z += (rArmZ - this.rightArmPivot.rotation.z) * lerpRate;
    this.leftForearmPivot.rotation.x += (lForeX - this.leftForearmPivot.rotation.x) * lerpRate;
    this.rightForearmPivot.rotation.x += (rForeX - this.rightForearmPivot.rotation.x) * lerpRate;

    // Legs stride + athletic spread (+X left leg abducts with +Z, -X right leg with -Z)
    const legSwing = Math.sin(this.stridePhase) * strideAmp;
    this.leftLegPivot.rotation.x = legSwing;
    this.rightLegPivot.rotation.x = -legSwing;
    this.leftLegPivot.rotation.z = legSpread;
    this.rightLegPivot.rotation.z = -legSpread;

    // Ground contact shadow softly shrinks & fades as player jumps
    const jumpLift = Math.max(0, this.bodyGroup.position.y);
    const shadowScale = Math.max(0.62, 1 - jumpLift * 0.52);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as MeshBasicMaterial).opacity = Math.max(
      0.22,
      0.62 - jumpLift * 0.55
    );

    // Subtle spatial openness floor ring for offensive players
    if (this.floorRing && this.floorRingMat) {
      if (anim.isBallHandler) {
        // Subtle indicator of your own space: warm terracotta when open, cool quiet grey when crowded
        this.floorRingMat.color
          .copy(this.guardedColor)
          .lerp(this.openColor, Math.max(0, Math.min(1, anim.openness)));
        const pulse = 1 + Math.sin(elapsed * 3.1) * 0.025 * anim.openness;
        this.floorRing.scale.setScalar(1.06 * pulse);
        this.floorRingMat.opacity = 0.24 + anim.openness * 0.34;
      } else {
        // Off-ball teammate ring: quiet cue when open or hovered
        const openCue = Math.max(0, (anim.openness - 0.38) / 0.62);
        this.floorRingMat.color
          .copy(this.guardedColor)
          .lerp(this.openColor, openCue);
        if (anim.hoverAmount > 0.05) {
          this.floorRingMat.color.lerp(this.inkColor, anim.hoverAmount * 0.45);
        }
        const breathRing = 1 + Math.sin(elapsed * 3.4 + this.breathSeed) * 0.04 * openCue;
        this.floorRing.scale.setScalar((0.92 + openCue * 0.14 + anim.hoverAmount * 0.12) * breathRing);
        this.floorRingMat.opacity = Math.min(
          0.72,
          0.14 + openCue * 0.36 + anim.hoverAmount * 0.32
        );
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
  const bandGeo = new CylinderGeometry(0.184, 0.178, 0.085, 14);
  const shortsGeo = new CylinderGeometry(0.162, 0.175, 0.22, 12);
  const headGeo = new SphereGeometry(0.125, 16, 14);
  const upperArmGeo = new CapsuleGeometry(0.048, 0.19, 6, 10);
  const forearmGeo = new CapsuleGeometry(0.042, 0.19, 6, 10);
  const thighGeo = new CylinderGeometry(0.078, 0.068, 0.34, 10);
  const calfGeo = new CapsuleGeometry(0.048, 0.34, 6, 10);
  const shoeGeo = new BoxGeometry(0.1, 0.07, 0.21);
  const shadowGeo = new PlaneGeometry(0.95, 0.95);
  const ringGeo = new RingGeometry(0.45, 0.52, 36);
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
  const hitMat = new MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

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
