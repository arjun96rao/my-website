import {
  Color,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { BALL_RADIUS, HOOP_GROUND, OFFENSIVE_SPOTS, PALETTE } from './constants';
import { buildCourt, type CourtBuildResult } from './court';
import {
  computeShotFromGesture,
  stepBallPhysics,
  type BallFlightState,
  type ShotSolution,
  type StepResult,
} from './physics';
import {
  createPlayerSharedAssets,
  PlayerFigure,
  type PlayerAnimState,
  type PlayerSharedAssets,
} from './players';
import { createBasketballTexture, createContactShadowTexture } from './textures';

export class WebGLUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('WebGL is unavailable');
    this.name = 'WebGLUnavailableError';
    if (cause !== undefined) this.cause = cause;
  }
}

export interface BasketballEngineOptions {
  container: HTMLElement;
}

type PlayPhase = 'held' | 'passing' | 'rising' | 'shooting' | 'returning';

interface PassState {
  fromIdx: number;
  toIdx: number;
  startPos: Vector3;
  endPos: Vector3;
  elapsed: number;
  duration: number;
  isBounce: boolean;
  arcHeight: number;
}

interface DefenderAI {
  targetPos: Vector3;
  velocity: Vector3;
  reactionTimer: number;
  contestTimer: number;
}

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

export class BasketballGizmo {
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly court: CourtBuildResult;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly offense: PlayerFigure[] = [];
  private readonly defense: PlayerFigure[] = [];
  private readonly defenseAI: DefenderAI[] = [];
  private readonly raycastMeshes: Mesh[] = [];

  private readonly ballMesh: Mesh;
  private readonly ballShadow: Mesh;
  private readonly ballShadowMat: MeshBasicMaterial;

  // Game & animation state
  private phase: PlayPhase = 'held';
  private handlerIdx = 1;
  private queuedPassTarget: number | null = null;
  private bufferedShot: { powerSignal: number; aimX: number } | null = null;
  private passToggle = 0;

  private readonly passState: PassState = {
    fromIdx: 0,
    toIdx: 1,
    startPos: new Vector3(),
    endPos: new Vector3(),
    elapsed: 0,
    duration: 0.3,
    isBounce: false,
    arcHeight: 0.36,
  };

  private readonly offenseShootTimer = [0, 0, 0, 0];
  private readonly offensePassTimer = [0, 0, 0, 0];
  private readonly offenseCatchTimer = [0, 0, 0, 0];
  private readonly offenseOpenness = [0.5, 0.25, 0.65, 0.85];
  private readonly offenseMoveSpeed = [0, 0, 0, 0];

  private dribblePhase = Math.PI;
  private catchEaseTimer = 0;
  private readonly catchEaseStartPos = new Vector3();

  private shotRiseTimer = 0;
  private pendingShotPower = 1;
  private pendingShotAimX = 0;
  private contestingDefIdx: number | null = null;

  private readonly flight: BallFlightState = {
    pos: new Vector3(),
    vel: new Vector3(),
    angVel: new Vector3(),
    wasAboveRim: false,
    scored: false,
    bounces: 0,
    flightTime: 0,
    deflected: false,
    rimStallTime: 0,
  };

  private postShotTimer = 0;
  private readonly returnStartPos = new Vector3();
  private returnTargetIdx = 1;
  private returnElapsed = 0;
  private readonly returnDuration = 0.56;

  // Camera state
  private readonly camPos = new Vector3(-2.6, 4.1, 11.4);
  private readonly camLook = new Vector3(-0.35, 1.82, 1.35);
  private readonly camTargetPos = new Vector3();
  private readonly camTargetLook = new Vector3();
  private readonly prefersReducedMotion: boolean;

  // Pointer state
  private readonly raycaster = new Raycaster();
  private readonly pointerNDC = new Vector2();
  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerDownTime = 0;
  private isAiming = false;
  private aimPowerSignal = 0;
  private readonly pointerSamples: PointerSample[] = [];

  // Lifecycle
  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private isDisposed = false;
  private width = 640;
  private height = 440;
  private readonly resizeObserver: ResizeObserver;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpA = new Vector3();
  private readonly tmpC = new Vector3();
  private readonly rotAxis = new Vector3();
  private readonly stepResult: StepResult = { justScored: false, floorBounce: false };
  private readonly shotSolution: ShotSolution = {
    velocity: new Vector3(),
    angularVelocity: new Vector3(),
  };
  private readonly animState: PlayerAnimState = {
    isBallHandler: false,
    openness: 0,
    gatherAmount: 0,
    shootTimer: 0,
    passTimer: 0,
    catchTimer: 0,
    contestTimer: 0,
    moveSpeed: 0,
    lookTarget: new Vector3(),
    dribblePhase: 0,
    dribbleHand: 1,
  };

  constructor(options: BasketballEngineOptions) {
    this.container = options.container;
    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(280, Math.round(rect.width || 640));
    this.height = Math.max(280, Math.round(rect.height || 440));

    try {
      this.renderer = new WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      throw new WebGLUnavailableError(err);
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.setClearColor(PALETTE.paper, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = NoToneMapping;

    const canvas = this.renderer.domElement;
    canvas.setAttribute(
      'aria-label',
      'Interactive 3D half-court basketball. Tap a teammate to pass, flick up to shoot.'
    );
    this.container.appendChild(canvas);

    this.scene = new Scene();
    this.scene.background = new Color(PALETTE.paper);

    this.camera = new PerspectiveCamera(
      this.computeFov(this.width / this.height),
      this.width / this.height,
      0.2,
      55
    );

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    const hemiLight = track(new HemisphereLight(0xf2f6ff, 0xe8d9c5, 1.0));
    this.scene.add(hemiLight);

    const sunLight = track(new DirectionalLight(0xfff6e8, 2.3));
    sunLight.position.set(6.5, 13.5, 7.5);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 30;
    sunLight.shadow.camera.left = -8.5;
    sunLight.shadow.camera.right = 8.5;
    sunLight.shadow.camera.top = 8.5;
    sunLight.shadow.camera.bottom = -8.5;
    sunLight.shadow.bias = -0.0006;
    sunLight.shadow.radius = 3.0;
    this.scene.add(sunLight);

    this.court = track(buildCourt(this.renderer.capabilities.getMaxAnisotropy()));
    this.scene.add(this.court.group);

    const shadowTex = track(createContactShadowTexture());
    const playerAssets: PlayerSharedAssets = track(createPlayerSharedAssets());

    for (let i = 0; i < OFFENSIVE_SPOTS.length; i++) {
      const player = new PlayerFigure(
        i,
        'offense',
        OFFENSIVE_SPOTS[i].basePos,
        shadowTex,
        playerAssets
      );
      this.offense.push(player);
      this.scene.add(player.root);
    }

    for (let i = 0; i < OFFENSIVE_SPOTS.length; i++) {
      const targetPos = new Vector3();
      this.computeShellTarget(i, this.handlerIdx, targetPos);
      const defender = new PlayerFigure(
        i,
        'defense',
        targetPos,
        shadowTex,
        playerAssets
      );
      this.defense.push(defender);
      this.defenseAI.push({
        targetPos,
        velocity: new Vector3(),
        reactionTimer: 0,
        contestTimer: 0,
      });
      this.scene.add(defender.root);
    }

    const ballTex = track(createBasketballTexture());
    const ballGeo = track(new SphereGeometry(BALL_RADIUS, 24, 18));
    const ballMat = track(new MeshStandardMaterial({ map: ballTex, roughness: 0.62, metalness: 0.02 }));
    this.ballMesh = new Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = false;
    this.scene.add(this.ballMesh);

    const ballShadowGeo = track(new PlaneGeometry(0.46, 0.46));
    this.ballShadowMat = track(
      new MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false })
    );
    this.ballShadow = new Mesh(ballShadowGeo, this.ballShadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.007;
    this.scene.add(this.ballShadow);

    this.computeCameraGoal(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.syncHeldBall(0);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private computeFov(aspect: number): number {
    if (aspect < 1.0) {
      return MathUtils.clamp(60 + (1.0 - aspect) * 16, 56, 64);
    }
    return MathUtils.clamp(47 - (aspect - 1.35) * 4, 42, 49);
  }

  private handleResize(): void {
    if (this.isDisposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(260, Math.round(rect.height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    const aspect = w / h;
    this.camera.fov = this.computeFov(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.activePointerId = null;
      this.isAiming = false;
      this.bufferedShot = null;
    } else if (!this.isDisposed && !this.rafId) {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private computeShellTarget(defIdx: number, ballHolderIdx: number, out: Vector3): void {
    const man = this.offense[defIdx].position;
    const dx = -man.x;
    const dz = -man.z;
    const len = Math.hypot(dx, dz) || 1;
    const toHoopX = dx / len;
    const toHoopZ = dz / len;

    if (defIdx === ballHolderIdx) {
      out.set(man.x + toHoopX * 1.12, 0, man.z + toHoopZ * 1.12);
      return;
    }

    const spotGap = Math.abs(defIdx - ballHolderIdx);
    if (spotGap === 1) {
      const ball = this.offense[ballHolderIdx].position;
      const bx = man.x + toHoopX * 2.15;
      const bz = man.z + toHoopZ * 2.15;
      out.set(bx + (ball.x - bx) * 0.2, 0, Math.max(0.85, bz + (ball.z - bz) * 0.06));
      return;
    }

    // Weakside help sag toward paint / high-post nail
    const isWing = defIdx === 0 || defIdx === 3;
    if (isWing) {
      out.set(Math.sign(man.x) * (spotGap >= 3 ? 0.38 : 0.62), 0, spotGap >= 3 ? 1.75 : 1.95);
    } else {
      out.set(Math.sign(man.x) * 0.42, 0, 3.25);
    }
  }

  private computeOpenness(idx: number): number {
    const pos = this.offense[idx].position;
    let minEffective = Infinity;
    const len = Math.hypot(pos.x, pos.z) || 1;
    const dirX = -pos.x / len;
    const dirZ = -pos.z / len;

    for (let d = 0; d < this.defense.length; d++) {
      const dp = this.defense[d].position;
      const dx = dp.x - pos.x;
      const dz = dp.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const alignment = (dx * dirX + dz * dirZ) / (dist || 1);
      const effective = alignment > 0.25 ? dist : dist + 0.45;
      if (effective < minEffective) minEffective = effective;
    }

    return MathUtils.clamp((minEffective - 1.28) / (2.55 - 1.28), 0, 1);
  }

  private computeCameraGoal(outPos: Vector3, outLook: Vector3): void {
    const aspect = this.width / this.height;
    const isNarrow = aspect < 1.05;

    let focusX = this.offense[this.handlerIdx].position.x;
    let focusZ = this.offense[this.handlerIdx].position.z;
    if (this.phase === 'passing') {
      const p = MathUtils.smoothstep(
        this.passState.elapsed / this.passState.duration,
        0,
        1
      );
      const toPos = this.offense[this.passState.toIdx].position;
      focusX = MathUtils.lerp(focusX, toPos.x, p);
      focusZ = MathUtils.lerp(focusZ, toPos.z, p);
    }

    const shooterAz = Math.atan2(focusX, focusZ);
    const swingRatio = isNarrow ? 0.25 : 0.56;
    const camAz = shooterAz * swingRatio;
    const radius = isNarrow ? 13.0 : 10.65;
    const camY = isNarrow ? 4.6 : 3.92;

    outPos.set(Math.sin(camAz) * radius, camY, Math.cos(camAz) * radius);

    let lookY = 1.85;
    let lookX = focusX * (isNarrow ? 0.14 : 0.22);
    let lookZ = 1.45;
    if (this.phase === 'shooting') {
      const arcLift = Math.max(0, (this.flight.pos.y - 2.0) * 0.16);
      lookY = 1.98 + Math.min(0.65, arcLift);
      lookX = MathUtils.lerp(lookX, this.flight.pos.x * 0.18, 0.5);
      lookZ = 1.1;
    }

    outLook.set(lookX, lookY, lookZ);
  }

  private pickTeammateAt(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    this.pointerNDC.set(
      (localX / rect.width) * 2 - 1,
      -(localY / rect.height) * 2 + 1
    );

    this.raycastMeshes.length = 0;
    for (let i = 0; i < this.offense.length; i++) {
      if (i !== this.handlerIdx) this.raycastMeshes.push(this.offense[i].hitMesh);
    }

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.raycastMeshes, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.playerId as number;
      if (hitId !== this.handlerIdx) return hitId;
    }

    let bestIdx: number | null = null;
    let bestDistPx = 38;
    for (let i = 0; i < this.offense.length; i++) {
      if (i === this.handlerIdx) continue;
      this.offense[i].getTorsoWorldPos(this.tmpA).project(this.camera);
      if (this.tmpA.z > 1) continue;
      const sx = (this.tmpA.x * 0.5 + 0.5) * rect.width;
      const sy = (-this.tmpA.y * 0.5 + 0.5) * rect.height;
      const distPx = Math.hypot(localX - sx, localY - sy);
      if (distPx < bestDistPx) {
        bestDistPx = distPx;
        bestIdx = i;
      }
    }

    return bestIdx;
  }

  private initiatePass(toIdx: number): void {
    if (toIdx === this.handlerIdx) return;

    if (this.phase === 'passing') {
      if (toIdx !== this.passState.toIdx) {
        this.queuedPassTarget = toIdx;
      }
      return;
    }

    if (this.phase !== 'held') return;

    this.isAiming = false;
    this.bufferedShot = null;

    const fromIdx = this.handlerIdx;
    const ps = this.passState;
    ps.fromIdx = fromIdx;
    ps.toIdx = toIdx;
    this.offense[fromIdx].getHandAnchor(ps.startPos, 'chest');
    this.offense[toIdx].getHandAnchor(ps.endPos, 'chest');

    const passDist = ps.startPos.distanceTo(ps.endPos);
    const spotSpan = Math.abs(toIdx - fromIdx);
    const speed = spotSpan >= 2 ? 12.6 : 14.2;

    ps.elapsed = 0;
    ps.duration = MathUtils.clamp(passDist / speed, 0.24, 0.52);
    ps.isBounce = spotSpan === 1 && passDist > 3.2 && (this.passToggle++ % 2 === 1);
    ps.arcHeight = ps.isBounce ? 0 : spotSpan >= 2 ? 0.95 : 0.36;

    this.phase = 'passing';
    this.offensePassTimer[fromIdx] = 0.28;

    for (let d = 0; d < this.defenseAI.length; d++) {
      this.defenseAI[d].reactionTimer =
        d === toIdx ? 0.22 + Math.random() * 0.07 : 0.15 + Math.random() * 0.08;
    }
  }

  private launchShot(powerSignal: number, aimX: number): void {
    if (this.phase !== 'held') return;

    this.isAiming = false;
    this.bufferedShot = null;
    this.pendingShotPower = powerSignal;
    this.pendingShotAimX = aimX;
    this.shotRiseTimer = 0.14;
    this.offenseShootTimer[this.handlerIdx] = 0.9;

    // Animate nearest defender jumping to contest if close enough
    const shooterPos = this.offense[this.handlerIdx].position;
    let closestDef = 0;
    let minDefDistSq = Infinity;
    for (let d = 0; d < this.defense.length; d++) {
      const distSq = this.defense[d].position.distanceToSquared(shooterPos);
      if (distSq < minDefDistSq) {
        minDefDistSq = distSq;
        closestDef = d;
      }
    }

    if (minDefDistSq < 2.25 * 2.25) {
      this.defenseAI[closestDef].contestTimer = 0.56;
      this.contestingDefIdx = closestDef;
    } else {
      this.contestingDefIdx = null;
    }

    this.phase = 'rising';
  }

  private releaseRisingShot(): void {
    const shooter = this.offense[this.handlerIdx];
    const openness = this.computeOpenness(this.handlerIdx);
    const releasePos = shooter.getHandAnchor(this.tmpA, 'shoot');
    releasePos.y = Math.max(releasePos.y, 2.08);

    computeShotFromGesture(
      {
        from: releasePos,
        powerSignal: this.pendingShotPower,
        aimX: this.pendingShotAimX,
        contestLevel: 1 - openness,
      },
      this.shotSolution
    );

    this.flight.pos.copy(releasePos);
    this.flight.vel.copy(this.shotSolution.velocity);
    this.flight.angVel.copy(this.shotSolution.angularVelocity);
    this.flight.wasAboveRim = false;
    this.flight.scored = false;
    this.flight.bounces = 0;
    this.flight.flightTime = 0;
    this.flight.deflected = false;
    this.flight.rimStallTime = 0;

    this.phase = 'shooting';
    this.postShotTimer = 0;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.isDisposed || this.activePointerId !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.activePointerId = e.pointerId;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without an active pointer
    }

    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.pointerDownTime = performance.now();
    this.pointerSamples.length = 0;
    this.pointerSamples.push({ x: e.clientX, y: e.clientY, t: this.pointerDownTime });
    this.isAiming = false;
    this.aimPowerSignal = 0;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isDisposed || e.pointerId !== this.activePointerId) return;

    const now = performance.now();
    this.pointerSamples.push({ x: e.clientX, y: e.clientY, t: now });
    while (this.pointerSamples.length > 2 && now - this.pointerSamples[0].t > 90) {
      this.pointerSamples.shift();
    }

    if (this.phase !== 'held') return;

    const dy = e.clientY - this.pointerStartY;
    if (dy <= -22) {
      this.isAiming = true;
      const refH = MathUtils.clamp(this.height, 360, 620);
      this.aimPowerSignal = MathUtils.clamp(-dy / (refH * 0.34), 0.35, 1.65);
    } else {
      this.isAiming = false;
      this.aimPowerSignal = 0;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isDisposed || e.pointerId !== this.activePointerId) return;

    const now = performance.now();
    const dx = e.clientX - this.pointerStartX;
    const dy = e.clientY - this.pointerStartY;
    const travel = Math.hypot(dx, dy);
    const duration = now - this.pointerDownTime;

    this.activePointerId = null;

    if (travel < 22 && duration < 550) {
      this.isAiming = false;
      const target = this.pickTeammateAt(e.clientX, e.clientY);
      if (target !== null) this.initiatePass(target);
      return;
    }

    if ((this.phase === 'held' || this.phase === 'passing') && dy <= -22) {
      const refH = MathUtils.clamp(this.height, 360, 620);
      const refW = MathUtils.clamp(this.width, 320, 720);
      const dragPower = MathUtils.clamp(-dy / (refH * 0.34), 0.42, 1.65);

      let flickPower = 0;
      if (duration < 220 && this.pointerSamples.length >= 2) {
        const first = this.pointerSamples[0];
        const last = this.pointerSamples[this.pointerSamples.length - 1];
        const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
        const vy = (last.y - first.y) / dtSec;
        if (vy < -180) {
          flickPower = MathUtils.clamp(-vy / 1020, 0.45, 1.6);
        }
      }

      const powerSignal =
        duration < 220 && flickPower > 0
          ? Math.max(dragPower, flickPower * 0.94)
          : dragPower;
      const aimX = MathUtils.clamp(dx / (refW * 0.36), -1, 1);

      if (this.phase === 'held') {
        this.launchShot(powerSignal, aimX);
      } else {
        this.bufferedShot = { powerSignal, aimX };
      }
      return;
    }

    this.isAiming = false;
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.isAiming = false;
    this.bufferedShot = null;
  };

  private beginCatchEase(): void {
    this.dribblePhase = Math.PI;
    this.catchEaseTimer = 0.18;
    this.catchEaseStartPos.copy(this.ballMesh.position);
  }

  private syncHeldBall(dt: number): void {
    const holder = this.offense[this.handlerIdx];
    const hand: 1 | -1 = holder.position.x < 0 ? -1 : 1;

    if (this.isAiming) {
      holder.getHandAnchor(this.tmpA, 'chest');
      this.tmpA.y += 0.25 + Math.min(0.28, this.aimPowerSignal * 0.18);
      this.ballMesh.position.lerp(this.tmpA, Math.min(1, dt * 18 + 0.25));
      return;
    }

    if (this.offenseCatchTimer[this.handlerIdx] > 0) {
      holder.getHandAnchor(this.tmpA, 'chest');
      this.ballMesh.position.copy(this.tmpA);
      this.catchEaseStartPos.copy(this.tmpA);
      return;
    }

    this.dribblePhase += dt * 10.5;
    const h = Math.pow(Math.abs(Math.sin(this.dribblePhase * 0.5)), 0.72);
    holder.getHandAnchor(this.tmpA, 'dribble', hand);
    this.tmpA.y = BALL_RADIUS + h * 0.86;

    if (this.catchEaseTimer > 0) {
      this.catchEaseTimer = Math.max(0, this.catchEaseTimer - dt);
      const t = 1 - this.catchEaseTimer / 0.18;
      this.ballMesh.position.lerpVectors(this.catchEaseStartPos, this.tmpA, t);
    } else {
      this.ballMesh.position.copy(this.tmpA);
    }

    this.rotAxis.set(1, 0, 0);
    this.ballMesh.rotateOnWorldAxis(this.rotAxis, dt * 2.4);
  }

  private updateOffenseSpacing(dt: number): void {
    const ballX = this.offense[this.handlerIdx].position.x;
    const driftXScale = this.width / this.height < 1.05 ? 0 : 1;

    for (let i = 0; i < this.offense.length; i++) {
      const spot = OFFENSIVE_SPOTS[i];
      const oppositeSide = Math.sign(ballX) !== Math.sign(spot.basePos.x) ? 1 : 0;
      const targetX = spot.basePos.x + spot.driftOffset.x * oppositeSide * driftXScale;
      const targetZ = spot.basePos.z + spot.driftOffset.z * oppositeSide;

      const cur = this.offense[i].position;
      const prevX = cur.x;
      const prevZ = cur.z;
      const step = Math.min(1, dt * 2.6);
      cur.x += (targetX - cur.x) * step;
      cur.z += (targetZ - cur.z) * step;

      const moved = Math.hypot(cur.x - prevX, cur.z - prevZ);
      this.offenseMoveSpeed[i] = dt > 0 && moved > 0.0005 ? moved / dt : 0;

      this.offenseShootTimer[i] = Math.max(0, this.offenseShootTimer[i] - dt);
      this.offensePassTimer[i] = Math.max(0, this.offensePassTimer[i] - dt);
      this.offenseCatchTimer[i] = Math.max(0, this.offenseCatchTimer[i] - dt);
      this.offenseOpenness[i] = this.computeOpenness(i);
    }
  }

  private updateDefenseAI(dt: number): void {
    const focusIdx = this.phase === 'passing' ? this.passState.toIdx : this.handlerIdx;

    for (let d = 0; d < this.defense.length; d++) {
      const ai = this.defenseAI[d];
      const def = this.defense[d];
      ai.contestTimer = Math.max(0, ai.contestTimer - dt);

      if (ai.reactionTimer > 0) {
        ai.reactionTimer = Math.max(0, ai.reactionTimer - dt);
      } else {
        this.computeShellTarget(d, focusIdx, ai.targetPos);
      }

      const dx = ai.targetPos.x - def.position.x;
      const dz = ai.targetPos.z - def.position.z;
      const dist = Math.hypot(dx, dz);
      const maxSpeed = d === focusIdx && dist > 0.65 ? 3.25 : 2.65;

      if (dist > 0.04) {
        const desiredSpeed = Math.min(maxSpeed, dist * 4.2);
        const accel = Math.min(1, dt * 8.5);
        ai.velocity.x += ((dx / dist) * desiredSpeed - ai.velocity.x) * accel;
        ai.velocity.z += ((dz / dist) * desiredSpeed - ai.velocity.z) * accel;
      } else {
        ai.velocity.multiplyScalar(Math.max(0, 1 - dt * 10));
      }

      def.position.x += ai.velocity.x * dt;
      def.position.z += ai.velocity.z * dt;
    }
  }

  private updateBallAndPlay(dt: number): void {
    if (this.phase === 'held') {
      this.syncHeldBall(dt);
      return;
    }

    if (this.phase === 'passing') {
      const ps = this.passState;
      ps.elapsed += dt;
      const t = Math.min(1, ps.elapsed / ps.duration);
      this.offense[ps.toIdx].getHandAnchor(ps.endPos, 'chest');

      const x = MathUtils.lerp(ps.startPos.x, ps.endPos.x, t);
      const z = MathUtils.lerp(ps.startPos.z, ps.endPos.z, t);
      let y: number;

      if (ps.isBounce) {
        const bounceT = 0.62;
        if (t < bounceT) {
          const u = t / bounceT;
          y = MathUtils.lerp(ps.startPos.y, BALL_RADIUS, u * u);
        } else {
          const u = (t - bounceT) / (1 - bounceT);
          y = MathUtils.lerp(BALL_RADIUS, ps.endPos.y, 1 - (1 - u) * (1 - u));
        }
      } else {
        y = MathUtils.lerp(ps.startPos.y, ps.endPos.y, t) + Math.sin(t * Math.PI) * ps.arcHeight;
      }

      this.ballMesh.position.set(x, y, z);
      this.rotAxis.set(-1, 0, 0.35).normalize();
      this.ballMesh.rotateOnWorldAxis(this.rotAxis, dt * 11);

      if (t >= 1) {
        this.handlerIdx = ps.toIdx;
        this.phase = 'held';

        if (this.bufferedShot) {
          const shot = this.bufferedShot;
          this.bufferedShot = null;
          this.queuedPassTarget = null;
          this.launchShot(shot.powerSignal, shot.aimX);
          return;
        }

        if (this.queuedPassTarget !== null && this.queuedPassTarget !== this.handlerIdx) {
          const next = this.queuedPassTarget;
          this.queuedPassTarget = null;
          this.initiatePass(next);
          return;
        }
        this.queuedPassTarget = null;
        this.offenseCatchTimer[this.handlerIdx] = 0.22;
        this.beginCatchEase();
      }
      return;
    }

    if (this.phase === 'rising') {
      this.shotRiseTimer -= dt;
      const shooter = this.offense[this.handlerIdx];
      shooter.getHandAnchor(this.tmpA, 'shoot');
      this.ballMesh.position.lerp(this.tmpA, Math.min(1, dt * 24 + 0.2));
      if (this.shotRiseTimer <= 0) {
        this.releaseRisingShot();
      }
      return;
    }

    if (this.phase === 'shooting') {
      const defHand =
        this.contestingDefIdx !== null
          ? this.defense[this.contestingDefIdx].getContestHandPos(this.tmpC)
          : undefined;

      stepBallPhysics(this.flight, dt, this.court.net, this.stepResult, defHand);
      this.ballMesh.position.copy(this.flight.pos);

      const w = this.flight.angVel.length();
      if (w > 1e-4) {
        this.rotAxis.copy(this.flight.angVel).divideScalar(w);
        this.ballMesh.rotateOnWorldAxis(this.rotAxis, w * dt);
      }

      const settledBounce =
        this.flight.bounces >= 1 &&
        this.flight.pos.y <= BALL_RADIUS + 0.05 &&
        Math.abs(this.flight.vel.y) < 0.6;
      const resolved =
        this.flight.scored ||
        this.flight.bounces >= 2 ||
        this.flight.flightTime > 3.2 ||
        settledBounce;

      if (resolved) {
        this.postShotTimer += dt;
        const waitTime = this.flight.scored ? 0.92 : 0.72;
        if (this.postShotTimer >= waitTime) {
          this.startBallReturn();
        }
      }
      return;
    }

    if (this.phase === 'returning') {
      this.returnElapsed += dt;
      const t = Math.min(1, this.returnElapsed / this.returnDuration);
      const smoothT = MathUtils.smoothstep(t, 0, 1);

      const targetPos = this.offense[this.returnTargetIdx].getHandAnchor(this.tmpA, 'chest');
      this.ballMesh.position.set(
        MathUtils.lerp(this.returnStartPos.x, targetPos.x, smoothT),
        MathUtils.lerp(this.returnStartPos.y, targetPos.y, smoothT) +
          Math.sin(smoothT * Math.PI) * 1.15,
        MathUtils.lerp(this.returnStartPos.z, targetPos.z, smoothT)
      );
      this.rotAxis.set(-1, 0, 0);
      this.ballMesh.rotateOnWorldAxis(this.rotAxis, dt * 8);

      if (t >= 1) {
        this.handlerIdx = this.returnTargetIdx;
        this.offenseCatchTimer[this.handlerIdx] = 0.22;
        this.phase = 'held';
        this.beginCatchEase();
      }
    }
  }

  private startBallReturn(): void {
    this.returnStartPos.copy(this.ballMesh.position);
    this.returnTargetIdx = this.ballMesh.position.x < 0 ? 1 : 2;
    this.returnElapsed = 0;
    this.phase = 'returning';

    for (let d = 0; d < this.defenseAI.length; d++) {
      this.defenseAI[d].reactionTimer = 0.1;
    }
  }

  private updateBallShadow(): void {
    const pos = this.ballMesh.position;
    this.ballShadow.position.set(pos.x, 0.007, pos.z);
    const height = Math.max(0, pos.y - BALL_RADIUS);
    this.ballShadow.scale.setScalar(1 + height * 0.26);
    this.ballShadowMat.opacity = Math.max(0.08, 0.52 / (1 + height * 0.65));
  }

  private updateFigures(dt: number): void {
    const anim = this.animState;

    for (let i = 0; i < this.offense.length; i++) {
      const isHandler = i === this.handlerIdx && this.phase !== 'returning';
      if (isHandler || this.phase === 'shooting' || this.phase === 'rising') {
        anim.lookTarget.copy(HOOP_GROUND);
      } else if (this.phase === 'passing' && this.passState.toIdx === i) {
        anim.lookTarget.copy(this.ballMesh.position);
      } else {
        anim.lookTarget.copy(this.offense[this.handlerIdx].position).lerp(HOOP_GROUND, 0.48);
      }

      anim.isBallHandler = isHandler && this.phase === 'held';
      anim.openness = this.offenseOpenness[i];
      anim.gatherAmount =
        isHandler && this.isAiming
          ? MathUtils.clamp((this.aimPowerSignal - 0.2) * 0.9, 0, 1)
          : 0;
      anim.shootTimer = this.offenseShootTimer[i];
      anim.passTimer = this.offensePassTimer[i];
      anim.catchTimer = this.offenseCatchTimer[i];
      anim.contestTimer = 0;
      anim.moveSpeed = this.offenseMoveSpeed[i];
      anim.dribblePhase = this.dribblePhase;
      anim.dribbleHand = this.offense[i].position.x < 0 ? -1 : 1;

      this.offense[i].update(dt, this.elapsedTime, anim);
    }

    for (let d = 0; d < this.defense.length; d++) {
      const ai = this.defenseAI[d];
      if (d === this.handlerIdx) {
        anim.lookTarget.copy(this.offense[d].position);
      } else {
        anim.lookTarget.copy(this.offense[d].position).lerp(this.ballMesh.position, 0.55);
      }

      anim.isBallHandler = false;
      anim.openness = 0;
      anim.gatherAmount = 0;
      anim.shootTimer = 0;
      anim.passTimer = 0;
      anim.catchTimer = 0;
      anim.contestTimer = ai.contestTimer;
      anim.moveSpeed = ai.velocity.length();
      anim.dribblePhase = 0;
      anim.dribbleHand = 1;

      this.defense[d].update(dt, this.elapsedTime, anim);
    }
  }

  private updateCamera(dt: number): void {
    this.computeCameraGoal(this.camTargetPos, this.camTargetLook);
    const smooth = this.prefersReducedMotion ? 2.4 : 4.6;
    const alpha = 1 - Math.exp(-smooth * dt);
    this.camPos.lerp(this.camTargetPos, alpha);
    this.camLook.lerp(this.camTargetLook, alpha);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private loop = (now: number): void => {
    if (this.isDisposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.035, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsedTime += dt;

    this.updateOffenseSpacing(dt);
    this.updateDefenseAI(dt);
    this.updateBallAndPlay(dt);
    this.updateBallShadow();
    this.updateFigures(dt);
    this.court.net.update(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver.disconnect();

    for (const p of this.offense) p.dispose();
    for (const d of this.defense) d.dispose();
    for (const item of this.disposables) item.dispose();

    this.renderer.forceContextLoss();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
