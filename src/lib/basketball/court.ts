import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShadowMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import {
  BACKBOARD_CENTER_Y,
  BACKBOARD_HEIGHT,
  BACKBOARD_WIDTH,
  BACKBOARD_Z,
  BASELINE_Z,
  COURT_CENTER_Z,
  COURT_LENGTH,
  COURT_SLAB_HEIGHT,
  COURT_WIDTH,
  NET_HEIGHT,
  PALETTE,
  RIM_RADIUS,
  RIM_TUBE_RADIUS,
  RIM_Y,
} from './constants';
import { createCourtTexture } from './textures';

/**
 * Spring-simulated 3D woven basketball net.
 * Deforms radially and downward when the ball passes through, creating a crisp swish whip.
 */
export class AnimatedNet {
  readonly group: Group;
  private readonly lineSegments: LineSegments;
  private readonly geometry: BufferGeometry;
  private readonly rings = 6;
  private readonly segments = 12;
  private readonly restPositions: Float32Array;
  private readonly curPositions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly edgeIndices: number[] = [];
  private readonly linePositions: Float32Array;

  constructor() {
    this.group = new Group();
    const count = this.rings * this.segments;
    this.restPositions = new Float32Array(count * 3);
    this.curPositions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);

    // Build tapered net cylinder vertices
    for (let r = 0; r < this.rings; r++) {
      const t = r / (this.rings - 1);
      // Taper gently inward, slight flare at bottom edge
      const radius = RIM_RADIUS * (1 - 0.36 * t + 0.05 * t * t);
      const y = RIM_Y - t * NET_HEIGHT;
      const twist = (r % 2) * (Math.PI / this.segments);

      for (let s = 0; s < this.segments; s++) {
        const angle = (s / this.segments) * Math.PI * 2 + twist;
        const idx = (r * this.segments + s) * 3;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        this.restPositions[idx] = x;
        this.restPositions[idx + 1] = y;
        this.restPositions[idx + 2] = z;
        this.curPositions[idx] = x;
        this.curPositions[idx + 1] = y;
        this.curPositions[idx + 2] = z;
      }
    }

    // Build diamond weave line indices
    for (let r = 0; r < this.rings - 1; r++) {
      for (let s = 0; s < this.segments; s++) {
        const a = r * this.segments + s;
        const nextS = (s + 1) % this.segments;
        const prevS = (s - 1 + this.segments) % this.segments;
        if (r % 2 === 0) {
          const b1 = (r + 1) * this.segments + s;
          const b2 = (r + 1) * this.segments + prevS;
          this.edgeIndices.push(a, b1, a, b2);
        } else {
          const b1 = (r + 1) * this.segments + s;
          const b2 = (r + 1) * this.segments + nextS;
          this.edgeIndices.push(a, b1, a, b2);
        }
      }
    }

    this.linePositions = new Float32Array(this.edgeIndices.length * 3);
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new BufferAttribute(this.linePositions, 3)
    );
    this.syncLinePositions();

    const material = new LineBasicMaterial({
      color: PALETTE.netIvory,
      transparent: true,
      opacity: 0.92,
    });
    this.lineSegments = new LineSegments(this.geometry, material);
    this.group.add(this.lineSegments);
  }

  /**
   * Injects a tactile swish ripple impulse as the ball travels through the net zone.
   */
  applyBallImpulse(ballPos: Vector3, ballVel: Vector3, intensity = 1): void {
    const speed = ballVel.length();
    for (let r = 1; r < this.rings; r++) {
      const t = r / (this.rings - 1);
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        const vx = this.curPositions[idx];
        const vy = this.curPositions[idx + 1];
        const vz = this.curPositions[idx + 2];

        const dx = vx - ballPos.x;
        const dy = vy - ballPos.y;
        const dz = vz - ballPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < 0.24) {
          const falloff = 1 - Math.sqrt(distSq) / 0.49;
          const radialLen = Math.hypot(vx, vz) || 1;
          const push = (1.6 + speed * 0.25) * falloff * intensity * (0.45 + t * 0.85);
          this.velocities[idx] += (vx / radialLen) * push + ballVel.x * 0.22 * falloff;
          this.velocities[idx + 1] += Math.min(-0.4, ballVel.y * 0.18) * falloff + t * 0.35 * falloff;
          this.velocities[idx + 2] += (vz / radialLen) * push + ballVel.z * 0.22 * falloff;
        }
      }
    }
  }

  /** Triggers a clean celebratory swish whip across all lower rings */
  triggerSwish(ballVel: Vector3): void {
    for (let r = 1; r < this.rings; r++) {
      const t = r / (this.rings - 1);
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        const rx = this.restPositions[idx];
        const rz = this.restPositions[idx + 2];
        const len = Math.hypot(rx, rz) || 1;
        // Bottom rings flare upward and outward like a classic crisp swish snap
        const flare = (1.4 + t * 2.4) * (r === this.rings - 1 ? 1.25 : 0.9);
        this.velocities[idx] += (rx / len) * flare + ballVel.x * 0.28;
        this.velocities[idx + 1] += (t > 0.55 ? 1.55 : -0.75);
        this.velocities[idx + 2] += (rz / len) * flare + ballVel.z * 0.28;
      }
    }
  }

  update(dt: number, elapsed: number): void {
    const step = Math.min(dt, 0.033);
    const stiffness = 68;
    const damping = 5.4;

    for (let r = 1; r < this.rings; r++) {
      const t = r / (this.rings - 1);
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        // Whisper-light ambient air sway on the bottom rings
        const swayX = Math.sin(elapsed * 1.6 + s * 0.6) * 0.004 * t;
        const swayZ = Math.cos(elapsed * 1.3 + s * 0.5) * 0.004 * t;

        const targetX = this.restPositions[idx] + swayX;
        const targetY = this.restPositions[idx + 1];
        const targetZ = this.restPositions[idx + 2] + swayZ;

        const ax = (targetX - this.curPositions[idx]) * stiffness - this.velocities[idx] * damping;
        const ay = (targetY - this.curPositions[idx + 1]) * stiffness - this.velocities[idx + 1] * damping;
        const az = (targetZ - this.curPositions[idx + 2]) * stiffness - this.velocities[idx + 2] * damping;

        this.velocities[idx] += ax * step;
        this.velocities[idx + 1] += ay * step;
        this.velocities[idx + 2] += az * step;

        this.curPositions[idx] += this.velocities[idx] * step;
        this.curPositions[idx + 1] += this.velocities[idx + 1] * step;
        this.curPositions[idx + 2] += this.velocities[idx + 2] * step;
      }
    }

    this.syncLinePositions();
    (this.geometry.attributes.position as BufferAttribute).needsUpdate = true;
  }

  private syncLinePositions(): void {
    for (let i = 0; i < this.edgeIndices.length; i++) {
      const vIdx = this.edgeIndices[i] * 3;
      const outIdx = i * 3;
      this.linePositions[outIdx] = this.curPositions[vIdx];
      this.linePositions[outIdx + 1] = this.curPositions[vIdx + 1];
      this.linePositions[outIdx + 2] = this.curPositions[vIdx + 2];
    }
  }

  dispose(): void {
    this.geometry.dispose();
    (this.lineSegments.material as Material).dispose();
  }
}

export interface CourtBuildResult {
  group: Group;
  net: AnimatedNet;
  floorMesh: Mesh;
  dispose: () => void;
}

/**
 * Constructs the sunlit architectural 3D half-court resting on the pure white paper plane.
 */
export function buildCourt(maxAnisotropy: number): CourtBuildResult {
  const group = new Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // White shadow-catcher floor beneath the court slab so the architectural model
  // casts a gentle ambient shadow directly onto the #ffffff page.
  const paperShadowGeo = new PlaneGeometry(34, 34);
  const paperShadowMat = new ShadowMaterial({ opacity: 0.08 });
  const paperShadowMesh = new Mesh(paperShadowGeo, paperShadowMat);
  paperShadowMesh.rotation.x = -Math.PI / 2;
  paperShadowMesh.position.set(0, -COURT_SLAB_HEIGHT - 0.002, COURT_CENTER_Z);
  paperShadowMesh.receiveShadow = true;
  group.add(paperShadowMesh);
  disposables.push(paperShadowGeo, paperShadowMat);

  // Hardwood slab base (architectural plinth)
  const slabGeo = new BoxGeometry(COURT_WIDTH, COURT_SLAB_HEIGHT, COURT_LENGTH);
  const slabMat = new MeshStandardMaterial({
    color: PALETTE.slabSide,
    roughness: 0.85,
    metalness: 0.05,
  });
  const slabMesh = new Mesh(slabGeo, slabMat);
  slabMesh.position.set(0, -COURT_SLAB_HEIGHT * 0.5 - 0.002, COURT_CENTER_Z);
  slabMesh.castShadow = true;
  slabMesh.receiveShadow = true;
  group.add(slabMesh);
  disposables.push(slabGeo, slabMat);

  // Maple hardwood surface plane
  const courtTex = createCourtTexture(maxAnisotropy);
  const floorGeo = new PlaneGeometry(COURT_WIDTH, COURT_LENGTH);
  const floorMat = new MeshStandardMaterial({
    map: courtTex,
    roughness: 0.54,
    metalness: 0.04,
  });
  const floorMesh = new Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, COURT_CENTER_Z);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  disposables.push(courtTex, floorGeo, floorMat);

  // Hoop stanchion assembly behind baseline
  const stanchionMat = new MeshStandardMaterial({
    color: PALETTE.stanchion,
    roughness: 0.52,
    metalness: 0.25,
  });
  disposables.push(stanchionMat);

  // Base pad
  const padGeo = new BoxGeometry(0.46, 0.14, 0.56);
  const padMesh = new Mesh(padGeo, stanchionMat);
  padMesh.position.set(0, 0.07, BASELINE_Z - 0.12);
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);
  disposables.push(padGeo);

  // Vertical main post
  const postGeo = new BoxGeometry(0.14, 3.42, 0.14);
  const postMesh = new Mesh(postGeo, stanchionMat);
  postMesh.position.set(0, 1.71, BASELINE_Z - 0.14);
  postMesh.castShadow = true;
  group.add(postMesh);
  disposables.push(postGeo);

  // Angled extension boom reaching backboard
  const armLen = Math.abs(BACKBOARD_Z - (BASELINE_Z - 0.14));
  const armGeo = new BoxGeometry(0.11, 0.11, armLen + 0.04);
  const armMesh = new Mesh(armGeo, stanchionMat);
  armMesh.position.set(0, BACKBOARD_CENTER_Y - 0.08, (BACKBOARD_Z + BASELINE_Z - 0.14) * 0.5 - 0.02);
  armMesh.castShadow = true;
  group.add(armMesh);
  disposables.push(armGeo);

  // Diagonal support strut under boom
  const strutGeo = new CylinderGeometry(0.026, 0.026, 1.15, 8);
  const strutMesh = new Mesh(strutGeo, stanchionMat);
  strutMesh.position.set(0, BACKBOARD_CENTER_Y - 0.45, BASELINE_Z + 0.25);
  strutMesh.rotation.x = Math.PI * 0.26;
  group.add(strutMesh);
  disposables.push(strutGeo);

  // Clear architectural glass backboard
  const boardGeo = new BoxGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT, 0.036);
  const boardMat = new MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.44,
    roughness: 0.08,
    metalness: 0.05,
    reflectivity: 0.6,
    depthWrite: false,
  });
  const boardMesh = new Mesh(boardGeo, boardMat);
  boardMesh.position.set(0, BACKBOARD_CENTER_Y, BACKBOARD_Z - 0.018);
  group.add(boardMesh);
  disposables.push(boardGeo, boardMat);

  // Crisp backboard perimeter frame + shooter's square
  const frameColor = 0x242424;
  const frameMat = new LineBasicMaterial({ color: frameColor });
  const outerEdges = new EdgesGeometry(boardGeo);
  const outerFrame = new LineSegments(outerEdges, frameMat);
  outerFrame.position.copy(boardMesh.position);
  group.add(outerFrame);
  disposables.push(outerEdges, frameMat);

  // Shooter's square drawn cleanly on front face of backboard
  const sqW = 0.61;
  const sqH = 0.46;
  const sqY = RIM_Y + 0.24;
  const sqZ = BACKBOARD_Z + 0.004;
  const sqPoints = [
    new Vector3(-sqW / 2, sqY - sqH / 2, sqZ),
    new Vector3(sqW / 2, sqY - sqH / 2, sqZ),
    new Vector3(sqW / 2, sqY + sqH / 2, sqZ),
    new Vector3(-sqW / 2, sqY + sqH / 2, sqZ),
    new Vector3(-sqW / 2, sqY - sqH / 2, sqZ),
  ];
  const sqGeo = new BufferGeometry().setFromPoints(sqPoints);
  const sqMat = new LineBasicMaterial({ color: PALETTE.rimOrange });
  const sqLine = new Line(sqGeo, sqMat);
  group.add(sqLine);
  disposables.push(sqGeo, sqMat);

  // Rim mount bracket
  const rimMat = new MeshStandardMaterial({
    color: PALETTE.rimOrange,
    roughness: 0.36,
    metalness: 0.32,
  });
  const bracketGeo = new BoxGeometry(0.15, 0.09, Math.abs(BACKBOARD_Z) - RIM_RADIUS + 0.03);
  const bracketMesh = new Mesh(bracketGeo, rimMat);
  bracketMesh.position.set(
    0,
    RIM_Y - 0.02,
    (BACKBOARD_Z + (-RIM_RADIUS)) * 0.5
  );
  group.add(bracketMesh);
  disposables.push(rimMat, bracketGeo);

  // Orange rim torus centered at (0, RIM_Y, 0)
  const rimGeo = new TorusGeometry(RIM_RADIUS, RIM_TUBE_RADIUS, 14, 36);
  const rimMesh = new Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.set(0, RIM_Y, 0);
  rimMesh.castShadow = true;
  group.add(rimMesh);
  disposables.push(rimGeo);

  // Animated woven net
  const net = new AnimatedNet();
  group.add(net.group);

  return {
    group,
    net,
    floorMesh,
    dispose: () => {
      net.dispose();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
