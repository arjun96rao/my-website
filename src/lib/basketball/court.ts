import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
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
  BALL_RADIUS,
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

const MAX_NET_DISPLACEMENT = 0.18;

export class AnimatedNet {
  readonly group = new Group();
  private readonly lineSegments: LineSegments;
  private readonly geometry: BufferGeometry;
  private readonly rings = 6;
  private readonly segments = 12;
  private readonly restPositions: Float32Array;
  private readonly curPositions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly edgeIndices: number[] = [];
  private readonly linePositions: Float32Array;
  private sleeping = true;
  private swishDelay = -1;
  private readonly pendingSwishVel = new Vector3();

  constructor() {
    const count = this.rings * this.segments;
    this.restPositions = new Float32Array(count * 3);
    this.curPositions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);

    for (let r = 0; r < this.rings; r++) {
      const t = r / (this.rings - 1);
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

    for (let r = 0; r < this.rings - 1; r++) {
      for (let s = 0; s < this.segments; s++) {
        const a = r * this.segments + s;
        const other =
          r % 2 === 0
            ? (s - 1 + this.segments) % this.segments
            : (s + 1) % this.segments;
        this.edgeIndices.push(
          a,
          (r + 1) * this.segments + s,
          a,
          (r + 1) * this.segments + other
        );
      }
    }

    this.linePositions = new Float32Array(this.edgeIndices.length * 3);
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(this.linePositions, 3));
    this.syncLinePositions();

    const material = new LineBasicMaterial({
      color: PALETTE.net,
      transparent: true,
      opacity: 0.94,
    });
    this.lineSegments = new LineSegments(this.geometry, material);
    this.group.add(this.lineSegments);
  }

  /** Projects net vertices outside the ball surface and blends velocity cleanly. */
  projectBallContact(ballPos: Vector3, ballVel: Vector3): void {
    const minDist = BALL_RADIUS + 0.012;
    const minDistSq = minDist * minDist;

    for (let r = 1; r < this.rings; r++) {
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        const dx = this.curPositions[idx] - ballPos.x;
        const dy = this.curPositions[idx + 1] - ballPos.y;
        const dz = this.curPositions[idx + 2] - ballPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < minDistSq) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const inv = minDist / dist;
          let nx = ballPos.x + dx * inv;
          let ny = ballPos.y + dy * inv;
          let nz = ballPos.z + dz * inv;

          // Clamp displacement from rest so the mesh never flares unnaturally
          const rx = this.restPositions[idx];
          const ry = this.restPositions[idx + 1];
          const rz = this.restPositions[idx + 2];
          const ox = nx - rx;
          const oy = ny - ry;
          const oz = nz - rz;
          const disp = Math.hypot(ox, oy, oz);
          if (disp > MAX_NET_DISPLACEMENT) {
            const scale = MAX_NET_DISPLACEMENT / disp;
            nx = rx + ox * scale;
            ny = ry + oy * scale;
            nz = rz + oz * scale;
          }

          this.curPositions[idx] = nx;
          this.curPositions[idx + 1] = ny;
          this.curPositions[idx + 2] = nz;

          this.velocities[idx] = this.velocities[idx] * 0.5 + ballVel.x * 0.175;
          this.velocities[idx + 1] = this.velocities[idx + 1] * 0.5 + ballVel.y * 0.175;
          this.velocities[idx + 2] = this.velocities[idx + 2] * 0.5 + ballVel.z * 0.175;
          this.sleeping = false;
        }
      }
    }
  }

  /** Schedules a crisp swish snap 0.1s after a make. */
  scheduleSwish(ballVel: Vector3): void {
    this.swishDelay = 0.1;
    this.pendingSwishVel.copy(ballVel);
    this.sleeping = false;
  }

  private triggerSwish(ballVel: Vector3): void {
    for (let r = 1; r < this.rings; r++) {
      const t = r / (this.rings - 1);
      const t2 = t * t;
      const flare = 0.9 * t2;
      const vyKick = 1.6 * t2;
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        const rx = this.restPositions[idx];
        const rz = this.restPositions[idx + 2];
        const len = Math.hypot(rx, rz) || 1;
        this.velocities[idx] += (rx / len) * flare + ballVel.x * 0.12 * t;
        this.velocities[idx + 1] += vyKick;
        this.velocities[idx + 2] += (rz / len) * flare + ballVel.z * 0.12 * t;
      }
    }
  }

  update(dt: number): void {
    if (this.sleeping) return;

    const step = Math.min(dt, 0.033);
    if (this.swishDelay >= 0) {
      this.swishDelay -= step;
      if (this.swishDelay <= 0) {
        this.swishDelay = -1;
        this.triggerSwish(this.pendingSwishVel);
      }
    }

    const stiffness = 68;
    const damping = 5.4;
    let maxEnergy = 0;

    for (let r = 1; r < this.rings; r++) {
      for (let s = 0; s < this.segments; s++) {
        const idx = (r * this.segments + s) * 3;
        const rx = this.restPositions[idx];
        const ry = this.restPositions[idx + 1];
        const rz = this.restPositions[idx + 2];

        const dx = rx - this.curPositions[idx];
        const dy = ry - this.curPositions[idx + 1];
        const dz = rz - this.curPositions[idx + 2];

        this.velocities[idx] += (dx * stiffness - this.velocities[idx] * damping) * step;
        this.velocities[idx + 1] += (dy * stiffness - this.velocities[idx + 1] * damping) * step;
        this.velocities[idx + 2] += (dz * stiffness - this.velocities[idx + 2] * damping) * step;

        let nx = this.curPositions[idx] + this.velocities[idx] * step;
        let ny = this.curPositions[idx + 1] + this.velocities[idx + 1] * step;
        let nz = this.curPositions[idx + 2] + this.velocities[idx + 2] * step;

        const ox = nx - rx;
        const oy = ny - ry;
        const oz = nz - rz;
        const disp = Math.hypot(ox, oy, oz);
        if (disp > MAX_NET_DISPLACEMENT) {
          const scale = MAX_NET_DISPLACEMENT / disp;
          nx = rx + ox * scale;
          ny = ry + oy * scale;
          nz = rz + oz * scale;
        }

        this.curPositions[idx] = nx;
        this.curPositions[idx + 1] = ny;
        this.curPositions[idx + 2] = nz;

        const speed = Math.hypot(
          this.velocities[idx],
          this.velocities[idx + 1],
          this.velocities[idx + 2]
        );
        maxEnergy = Math.max(maxEnergy, disp, speed * 0.1);
      }
    }

    if (this.swishDelay < 0 && maxEnergy < 0.0008) {
      this.curPositions.set(this.restPositions);
      this.velocities.fill(0);
      this.sleeping = true;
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
  dispose: () => void;
}

export function buildCourt(maxAnisotropy: number): CourtBuildResult {
  const group = new Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shadow-catcher plane on pure white paper
  const paperShadowMesh = new Mesh(
    track(new PlaneGeometry(34, 34)),
    track(new ShadowMaterial({ opacity: 0.12 }))
  );
  paperShadowMesh.rotation.x = -Math.PI / 2;
  paperShadowMesh.position.set(0, -COURT_SLAB_HEIGHT - 0.002, COURT_CENTER_Z);
  paperShadowMesh.receiveShadow = true;
  group.add(paperShadowMesh);

  // Warm end-grain court plinth
  const slabMesh = new Mesh(
    track(new BoxGeometry(COURT_WIDTH, COURT_SLAB_HEIGHT, COURT_LENGTH)),
    track(new MeshStandardMaterial({ color: PALETTE.slabSide, roughness: 0.85, metalness: 0.04 }))
  );
  slabMesh.position.set(0, -COURT_SLAB_HEIGHT * 0.5 - 0.002, COURT_CENTER_Z);
  slabMesh.castShadow = true;
  slabMesh.receiveShadow = true;
  group.add(slabMesh);

  // Hardwood floor
  const courtTex = track(createCourtTexture(maxAnisotropy));
  const floorMesh = new Mesh(
    track(new PlaneGeometry(COURT_WIDTH, COURT_LENGTH)),
    track(new MeshStandardMaterial({ map: courtTex, roughness: 0.56, metalness: 0.03 }))
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, COURT_CENTER_Z);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Hoop stanchion
  const stanchionMat = track(
    new MeshStandardMaterial({ color: PALETTE.stanchion, roughness: 0.52, metalness: 0.25 })
  );

  const padMesh = new Mesh(track(new BoxGeometry(0.46, 0.14, 0.56)), stanchionMat);
  padMesh.position.set(0, 0.07, BASELINE_Z - 0.12);
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const postMesh = new Mesh(track(new BoxGeometry(0.14, 3.42, 0.14)), stanchionMat);
  postMesh.position.set(0, 1.71, BASELINE_Z - 0.14);
  postMesh.castShadow = true;
  group.add(postMesh);

  const armLen = Math.abs(BACKBOARD_Z - (BASELINE_Z - 0.14));
  const armMesh = new Mesh(track(new BoxGeometry(0.11, 0.11, armLen + 0.04)), stanchionMat);
  armMesh.position.set(0, BACKBOARD_CENTER_Y - 0.08, (BACKBOARD_Z + BASELINE_Z - 0.14) * 0.5 - 0.02);
  armMesh.castShadow = true;
  group.add(armMesh);

  const strutMesh = new Mesh(track(new CylinderGeometry(0.026, 0.026, 1.15, 8)), stanchionMat);
  strutMesh.position.set(0, BACKBOARD_CENTER_Y - 0.45, BASELINE_Z + 0.25);
  strutMesh.rotation.x = Math.PI * 0.26;
  group.add(strutMesh);

  // Tinted glass backboard (lightweight MeshStandardMaterial)
  const boardZ = BACKBOARD_Z - 0.018;
  const boardMesh = new Mesh(
    track(new BoxGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT, 0.036)),
    track(
      new MeshStandardMaterial({
        color: 0xdfe8ec,
        transparent: true,
        opacity: 0.3,
        roughness: 0.14,
        metalness: 0.05,
        depthWrite: false,
      })
    )
  );
  boardMesh.position.set(0, BACKBOARD_CENTER_Y, boardZ);
  group.add(boardMesh);

  // Crisp 3D box frame around backboard (0.035m bars)
  const frameT = 0.035;
  const frameD = 0.042;
  const frameMat = track(new MeshStandardMaterial({ color: 0x242424, roughness: 0.6 }));
  const hFrameGeo = track(new BoxGeometry(BACKBOARD_WIDTH + frameT, frameT, frameD));
  const vFrameGeo = track(new BoxGeometry(frameT, BACKBOARD_HEIGHT - frameT, frameD));

  for (const sign of [-1, 1]) {
    const hBar = new Mesh(hFrameGeo, frameMat);
    hBar.position.set(0, BACKBOARD_CENTER_Y + sign * (BACKBOARD_HEIGHT * 0.5), boardZ);
    group.add(hBar);

    const vBar = new Mesh(vFrameGeo, frameMat);
    vBar.position.set(sign * (BACKBOARD_WIDTH * 0.5), BACKBOARD_CENTER_Y, boardZ);
    group.add(vBar);
  }

  // Rim material shared with crisp 0.05m shooter's square boxes
  const rimMat = track(
    new MeshStandardMaterial({ color: PALETTE.rimOrange, roughness: 0.36, metalness: 0.32 })
  );

  const sqW = 0.61;
  const sqH = 0.46;
  const sqT = 0.05;
  const sqY = RIM_Y + 0.24;
  const sqZ = BACKBOARD_Z + 0.004;
  const hSqGeo = track(new BoxGeometry(sqW, sqT, 0.008));
  const vSqGeo = track(new BoxGeometry(sqT, sqH - sqT * 2, 0.008));

  for (const sign of [-1, 1]) {
    const hBar = new Mesh(hSqGeo, rimMat);
    hBar.position.set(0, sqY + sign * ((sqH - sqT) * 0.5), sqZ);
    group.add(hBar);

    const vBar = new Mesh(vSqGeo, rimMat);
    vBar.position.set(sign * ((sqW - sqT) * 0.5), sqY, sqZ);
    group.add(vBar);
  }

  // Rim mount bracket & torus
  const bracketMesh = new Mesh(
    track(new BoxGeometry(0.15, 0.09, Math.abs(BACKBOARD_Z) - RIM_RADIUS + 0.03)),
    rimMat
  );
  bracketMesh.position.set(0, RIM_Y - 0.02, (BACKBOARD_Z - RIM_RADIUS) * 0.5);
  group.add(bracketMesh);

  const rimMesh = new Mesh(
    track(new TorusGeometry(RIM_RADIUS, RIM_TUBE_RADIUS, 14, 36)),
    rimMat
  );
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.set(0, RIM_Y, 0);
  rimMesh.castShadow = true;
  group.add(rimMesh);

  const net = new AnimatedNet();
  group.add(net.group);

  return {
    group,
    net,
    dispose: () => {
      net.dispose();
      for (const item of disposables) item.dispose();
    },
  };
}
