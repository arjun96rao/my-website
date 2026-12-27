import {
  ACESFilmicToneMapping,
  type BufferGeometry,
  type CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
import {
  BALL_RADIUS,
  GRAVITY,
  HOOP_GROUND,
  OFFENSIVE_SPOTS,
  PALETTE,
} from './constants';
import { buildCourt, type CourtBuildResult } from './court';
import {
  computeShotFromGesture,
  stepBallPhysics,
  type BallFlightState,
  type MakeType,
} from './physics';
import {
  createPlayerSharedAssets,
  PlayerFigure,
  type PlayerAnimState,
  type PlayerSharedAssets,
} from './players';
import {
  createBasketballTexture,
  createContactShadowTexture,
} from './textures';

export interface WhisperUpdate {
  text: string;
}

export interface BasketballEngineOptions {
  container: HTMLElement;
  onWhisper?: (update: WhisperUpdate) => void;
}

type PlayPhase = 'held' | 'passing' | 'shooting' | 'returning';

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
  assignedOffenseIdx: number;
  targetPos: Vector3;
  velocity: Vector3;
  /** Reaction delay before sprinting after a pass changes the ball side */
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
  private readonly onWhisper?: (update: WhisperUpdate) => void;

  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly court: CourtBuildResult;
  private readonly playerAssets: PlayerSharedAssets;

  private readonly offense: PlayerFigure[] = [];
  private readonly defense: PlayerFigure[] = [];
  private readonly defenseAI: DefenderAI[] = [];

  private readonly ballMesh: Mesh;
  private readonly ballShadow: Mesh;
  private readonly ballGeo: BufferGeometry;
  private readonly ballMat: MeshStandardMaterial;
  private readonly ballTex: CanvasTexture;
  private readonly shadowTex: CanvasTexture;
  private readonly ballShadowGeo: BufferGeometry;
  private readonly ballShadowMat: MeshBasicMaterial;

  // Subtle fading 3D dotted trajectory cue while aiming a shot
  private readonly aimDots: Mesh[] = [];
  private readonly aimDotGeo: BufferGeometry;
  private readonly aimDotMats: MeshBasicMaterial[] = [];

  // Game & animation state
  private phase: PlayPhase = 'held';
  private handlerIdx = 1; // Start at Left Slot for immediate symmetrical read
  private queuedPassTarget: number | null = null;
  private passState: PassState | null = null;
  private passChainCount = 0;
  private lastShotWasAssisted = false;
  private lastShotOpenness = 0;

  private makesCount = 0;
  private assistedMakesCount = 0;
  private hasInteracted = false;
  private hoveredTeammateIdx: number | null = null;

  private readonly offenseShootTimer = [0, 0, 0, 0];
  private readonly offensePassTimer = [0, 0, 0, 0];
  private readonly offenseCatchTimer = [0, 0, 0, 0];
  private readonly offenseOpenness = [0.5, 0.25, 0.65, 0.85];
  private dribblePhase = 0;

  private readonly flight: BallFlightState = {
    pos: new Vector3(),
    vel: new Vector3(),
    angVel: new Vector3(),
    hitRim: false,
    hitBackboard: false,
    wasAboveRim: false,
    scored: false,
    makeType: null,
    bounces: 0,
    flightTime: 0,
    pendingDeflection: false,
    deflected: false,
    deflectionTime: 0.14,
  };

  private postShotTimer = 0;
  private returnStartPos = new Vector3();
  private returnTargetIdx = 1;
  private returnElapsed = 0;
  private returnDuration = 0.52;

  // Camera smoothing state
  private readonly camPos = new Vector3(-2.6, 4.1, 11.4);
  private readonly camLook = new Vector3(-0.35, 1.82, 1.35);
  private readonly camTargetPos = new Vector3();
  private readonly camTargetLook = new Vector3();
  private readonly prefersReducedMotion: boolean;

  // Pointer & aiming state
  private readonly raycaster = new Raycaster();
  private readonly pointerNDC = new Vector2();
  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerCurX = 0;
  private pointerCurY = 0;
  private pointerDownTime = 0;
  private isAiming = false;
  private aimPowerSignal = 0;
  private aimHorizontal = 0;
  private pointerSamples: PointerSample[] = [];

  // Lifecycle
  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private isPaused = false;
  private isDisposed = false;
  private width = 640;
  private height = 440;
  private readonly resizeObserver: ResizeObserver;

  // Scratch vectors
  private readonly tmpA = new Vector3();
  private readonly tmpB = new Vector3();
  private readonly tmpC = new Vector3();

  constructor(options: BasketballEngineOptions) {
    this.container = options.container;
    this.onWhisper = options.onWhisper;
    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(280, Math.round(rect.width || 640));
    this.height = Math.max(280, Math.round(rect.height || 440));

    // Renderer: crisp sunlit architectural finish on pure #ffffff paper
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.setClearColor(PALETTE.paper, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.webkitUserSelect = 'none';
    canvas.setAttribute('role', 'application');
    canvas.setAttribute(
      'aria-label',
      'Interactive 3D half-court basketball. Tap or press 1 to 4 to pass to teammates, drag upward or press Space to shoot.'
    );
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);

    // Scene & Camera
    this.scene = new Scene();
    this.scene.background = new Color(PALETTE.paper);

    this.camera = new PerspectiveCamera(
      this.computeFov(this.width / this.height),
      this.width / this.height,
      0.2,
      55
    );

    // Sunlit architectural lighting
    const hemiLight = new HemisphereLight(0xfffdf8, 0xe8d9c5, 1.15);
    this.scene.add(hemiLight);

    const sunLight = new DirectionalLight(0xfff6e8, 1.48);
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
    sunLight.shadow.radius = 3.2;
    this.scene.add(sunLight);

    // Subtle cool rim fill from opposite side for clean 3D silhouette separation
    const fillLight = new DirectionalLight(0xeef3fa, 0.35);
    fillLight.position.set(-7, 6, -4);
    this.scene.add(fillLight);

    // Build half-court
    this.court = buildCourt(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.court.group);

    // Shared textures & player rigs
    this.shadowTex = createContactShadowTexture();
    this.playerAssets = createPlayerSharedAssets();

    // Spawn 4 offensive players in 4-out spacing
    for (let i = 0; i < OFFENSIVE_SPOTS.length; i++) {
      const player = new PlayerFigure(
        i,
        'offense',
        OFFENSIVE_SPOTS[i].basePos,
        this.shadowTex,
        this.playerAssets
      );
      this.offense.push(player);
      this.scene.add(player.root);
    }

    // Spawn 4 shell-defense opposing players
    for (let i = 0; i < OFFENSIVE_SPOTS.length; i++) {
      const target = this.computeShellTarget(i, this.handlerIdx);
      const defender = new PlayerFigure(
        i,
        'defense',
        target,
        this.shadowTex,
        this.playerAssets
      );
      this.defense.push(defender);
      this.defenseAI.push({
        assignedOffenseIdx: i,
        targetPos: target.clone(),
        velocity: new Vector3(),
        reactionTimer: 0,
        contestTimer: 0,
      });
      this.scene.add(defender.root);
    }

    // Build basketball + dynamic contact shadow
    this.ballTex = createBasketballTexture();
    this.ballGeo = new SphereGeometry(BALL_RADIUS, 24, 18);
    this.ballMat = new MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.62,
      metalness: 0.02,
    });
    this.ballMesh = new Mesh(this.ballGeo, this.ballMat);
    this.ballMesh.castShadow = true;
    this.scene.add(this.ballMesh);

    this.ballShadowGeo = new PlaneGeometry(0.46, 0.46);
    this.ballShadowMat = new MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.ballShadow = new Mesh(this.ballShadowGeo, this.ballShadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.007;
    this.scene.add(this.ballShadow);

    // Build subtle 3D dotted trajectory cue (8 tiny dots fading cleanly over first ~45% of arc)
    this.aimDotGeo = new SphereGeometry(0.036, 10, 8);
    for (let i = 0; i < 8; i++) {
      const mat = new MeshBasicMaterial({
        color: PALETTE.ink,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const dot = new Mesh(this.aimDotGeo, mat);
      dot.visible = false;
      this.aimDots.push(dot);
      this.aimDotMats.push(mat);
      this.scene.add(dot);
    }

    // Initialize camera & ball position
    this.computeCameraGoal(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.syncHeldBall(0);

    // Event listeners
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private computeFov(aspect: number): number {
    // Adaptive FOV ensures all 4 perimeter teammates and the hoop remain clearly framed
    // on both desktop widescreen and 390px mobile portrait viewports.
    if (aspect < 1.0) {
      return MathUtils.clamp(58 + (1.0 - aspect) * 14, 54, 64);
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
    this.renderer.setSize(w, h);
  }

  private handleVisibilityChange = (): void => {
    this.isPaused = document.hidden;
    if (!this.isPaused) {
      this.lastFrameTime = performance.now();
    }
  };

  /**
   * Computes authentic shell-defense positioning:
   * - On-ball defender presses up tightly toward the shooter-to-hoop line (~1.18m).
   * - 1-pass-away defenders play gap help (~2.05m off, shading toward paint/ball).
   * - Weakside defenders sag deep into the paint (~3.1m off) to protect the lane,
   *   rewarding crisp ball movement with genuinely open weakside looks.
   */
  private computeShellTarget(defIdx: number, ballHolderIdx: number): Vector3 {
    const manPos = this.offense[defIdx].position;
    const toHoop = this.tmpA.subVectors(HOOP_GROUND, manPos);
    const distToHoop = toHoop.length() || 1;
    toHoop.divideScalar(distToHoop);

    const spotGap = Math.abs(defIdx - ballHolderIdx);

    if (defIdx === ballHolderIdx) {
      // Tight on-ball closeout directly on the shooting lane
      return new Vector3(
        manPos.x + toHoop.x * 1.12,
        0,
        manPos.z + toHoop.z * 1.12
      );
    }

    const ballPos = this.offense[ballHolderIdx].position;
    if (spotGap === 1) {
      // One pass away: gap help shading toward the paint and ball line (~2.2m off)
      const baseX = manPos.x + toHoop.x * 2.18;
      const baseZ = manPos.z + toHoop.z * 2.18;
      const shadeX = (ballPos.x - baseX) * 0.2;
      const shadeZ = (ballPos.z - baseZ) * 0.06;
      return new Vector3(baseX + shadeX, 0, Math.max(0.85, baseZ + shadeZ));
    }

    // Weakside help (2 or 3 spots away): one foot in the paint / nail help!
    // Swinging the ball across forces a genuine 2.8m-3.6m closeout sprint, opening the shot.
    const isWing = defIdx === 0 || defIdx === 3;
    if (isWing) {
      const paintX = Math.sign(manPos.x) * (spotGap >= 3 ? 0.35 : 0.62);
      const paintZ = spotGap >= 3 ? 1.75 : 1.95;
      return new Vector3(paintX, 0, paintZ);
    }
    // Weakside slot defender sags to the high-post nail
    return new Vector3(
      Math.sign(manPos.x) * 0.42,
      0,
      3.25
    );
  }

  /**
   * Computes how open offensive player `idx` currently is (0 = smothered, 1 = wide open).
   */
  private computeOpenness(idx: number): number {
    const pos = this.offense[idx].position;
    let minEffectiveDist = Infinity;

    const toHoopX = -pos.x;
    const toHoopZ = -pos.z;
    const toHoopLen = Math.hypot(toHoopX, toHoopZ) || 1;
    const dirX = toHoopX / toHoopLen;
    const dirZ = toHoopZ / toHoopLen;

    for (let d = 0; d < this.defense.length; d++) {
      const dp = this.defense[d].position;
      const dx = dp.x - pos.x;
      const dz = dp.z - pos.z;
      const dist = Math.hypot(dx, dz);
      // Defenders positioned directly between shooter and hoop contest more effectively
      const alignment = (dx * dirX + dz * dirZ) / (dist || 1);
      const effective = alignment > 0.25 ? dist : dist + 0.45;
      if (effective < minEffectiveDist) minEffectiveDist = effective;
    }

    // <= 1.28m is tightly contested (0.0); >= 2.55m is genuinely wide open (1.0)
    return MathUtils.clamp((minEffectiveDist - 1.28) / (2.55 - 1.28), 0, 1);
  }

  /**
   * Computes the target camera position & look-at point.
   * Swings smoothly behind the active ball-handler while keeping the entire half-court
   * formation and hoop clearly visible on both desktop and 390px mobile screens.
   */
  private computeCameraGoal(outPos: Vector3, outLook: Vector3): void {
    const aspect = this.width / this.height;
    const isNarrow = aspect < 1.05;

    // During a pass, smoothly lead the camera toward the receiving teammate
    let focusX = this.offense[this.handlerIdx].position.x;
    let focusZ = this.offense[this.handlerIdx].position.z;
    if (this.phase === 'passing' && this.passState) {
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
    const swingRatio = isNarrow ? 0.4 : 0.56;
    const camAz = shooterAz * swingRatio;
    const radius = isNarrow ? 12.1 : 10.65;
    const camY = isNarrow ? 4.45 : 3.92;

    outPos.set(
      Math.sin(camAz) * radius,
      camY,
      Math.cos(camAz) * radius
    );

    // Subtle lift when tracking a live shot arc
    let lookY = 1.85;
    let lookX = focusX * 0.22;
    let lookZ = 1.45;
    if (this.phase === 'shooting') {
      const arcLift = Math.max(0, (this.flight.pos.y - 2.0) * 0.16);
      lookY = 1.98 + Math.min(0.65, arcLift);
      lookX = MathUtils.lerp(lookX, this.flight.pos.x * 0.18, 0.5);
      lookZ = 1.1;
    }

    outLook.set(lookX, lookY, lookZ);
  }

  /**
   * Generous teammate hit-testing: combines 3D cylinder raycast with a forgiving
   * 2D screen-space torso proximity check so tapping teammates on mobile feels effortless.
   */
  private pickTeammateAt(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    this.pointerNDC.x = (localX / rect.width) * 2 - 1;
    this.pointerNDC.y = -(localY / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const candidates = this.offense
      .filter((_, i) => i !== this.handlerIdx)
      .map((p) => p.hitMesh);

    const hits = this.raycaster.intersectObjects(candidates, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.playerId as number;
      if (hitId !== this.handlerIdx) return hitId;
    }

    // Forgiving screen-space fallback (radius ~48px on mobile / desktop)
    let bestIdx: number | null = null;
    let bestDistPx = 48;
    for (let i = 0; i < this.offense.length; i++) {
      if (i === this.handlerIdx) continue;
      this.offense[i].getTorsoWorldPos(this.tmpA);
      this.tmpA.project(this.camera);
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

    // Allow snappy queued touch-pass if a pass is already mid-air
    if (this.phase === 'passing') {
      if (this.passState && toIdx !== this.passState.toIdx) {
        this.queuedPassTarget = toIdx;
      }
      return;
    }

    if (this.phase !== 'held') return;

    this.hasInteracted = true;
    this.isAiming = false;
    this.hideAimDots();

    const fromIdx = this.handlerIdx;
    const startPos = new Vector3();
    const endPos = new Vector3();
    this.offense[fromIdx].getHandAnchor(startPos, 'chest');
    this.offense[toIdx].getHandAnchor(endPos, 'chest');

    const passDist = startPos.distanceTo(endPos);
    const spotSpan = Math.abs(toIdx - fromIdx);
    // Crisp swing passes zip around the horn; cross-court skip passes arc higher slightly longer
    const speed = spotSpan >= 2 ? 12.6 : 14.2;
    const duration = MathUtils.clamp(passDist / speed, 0.24, 0.52);

    // Choose a snappy bounce pass occasionally on wing-to-slot passes when the lane is clean
    const isBounce = spotSpan === 1 && passDist > 3.2 && (this.passChainCount % 2 === 1);
    const arcHeight = isBounce ? 0 : spotSpan >= 2 ? 0.95 : 0.36;

    this.passState = {
      fromIdx,
      toIdx,
      startPos,
      endPos,
      elapsed: 0,
      duration,
      isBounce,
      arcHeight,
    };
    this.phase = 'passing';
    this.offensePassTimer[fromIdx] = 0.28;
    this.passChainCount += 1;

    // Defenders react with realistic human delay before sprinting to rotate
    for (let d = 0; d < this.defenseAI.length; d++) {
      this.defenseAI[d].reactionTimer =
        d === toIdx ? 0.22 + Math.random() * 0.07 : 0.15 + Math.random() * 0.08;
    }

    this.emitQuietStatus();
  }

  private launchShot(powerSignal: number, aimX: number): void {
    if (this.phase !== 'held') return;

    this.hasInteracted = true;
    this.isAiming = false;
    this.hideAimDots();

    const shooter = this.offense[this.handlerIdx];
    const openness = this.computeOpenness(this.handlerIdx);
    const contestLevel = 1 - openness;
    this.lastShotOpenness = openness;
    this.lastShotWasAssisted = this.passChainCount > 0;

    // Trigger jump shot animation on shooter
    this.offenseShootTimer[this.handlerIdx] = 0.68;

    // Trigger jump contest on nearby defender if guarding closely
    const primaryDefAI = this.defenseAI[this.handlerIdx];
    if (contestLevel > 0.35) {
      primaryDefAI.contestTimer = 0.56;
    }

    const releasePos = new Vector3();
    shooter.getHandAnchor(releasePos, 'shoot');
    // Slight elevation at jump-shot release
    releasePos.y = Math.max(releasePos.y, 2.08);

    const shot = computeShotFromGesture({
      from: releasePos,
      powerSignal,
      aimX,
      contestLevel,
      isPreview: false,
    });

    this.flight.pos.copy(releasePos);
    this.flight.vel.copy(shot.velocity);
    this.flight.angVel.copy(shot.angularVelocity);
    this.flight.hitRim = false;
    this.flight.hitBackboard = false;
    this.flight.wasAboveRim = false;
    this.flight.scored = false;
    this.flight.makeType = null;
    this.flight.bounces = 0;
    this.flight.flightTime = 0;
    this.flight.pendingDeflection = shot.willDeflect;
    this.flight.deflected = false;
    this.flight.deflectionTime = 0.12 + Math.random() * 0.05;

    this.phase = 'shooting';
    this.postShotTimer = 0;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.isDisposed || this.activePointerId !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.activePointerId = e.pointerId;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.pointerCurX = e.clientX;
    this.pointerCurY = e.clientY;
    this.pointerDownTime = performance.now();
    this.pointerSamples = [{ x: e.clientX, y: e.clientY, t: this.pointerDownTime }];
    this.isAiming = false;
    this.aimPowerSignal = 0;
    this.aimHorizontal = 0;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isDisposed) return;

    // Desktop hover feedback when idle
    if (this.activePointerId === null) {
      if (e.pointerType === 'mouse' && (this.phase === 'held' || this.phase === 'passing')) {
        const hit = this.pickTeammateAt(e.clientX, e.clientY);
        this.hoveredTeammateIdx = hit;
        this.renderer.domElement.style.cursor = hit !== null ? 'pointer' : 'grab';
      }
      return;
    }

    if (e.pointerId !== this.activePointerId) return;

    const now = performance.now();
    this.pointerCurX = e.clientX;
    this.pointerCurY = e.clientY;
    this.pointerSamples.push({ x: e.clientX, y: e.clientY, t: now });
    // Keep last 90ms of motion samples for responsive PaperToss flick speed
    while (this.pointerSamples.length > 2 && now - this.pointerSamples[0].t > 90) {
      this.pointerSamples.shift();
    }

    if (this.phase !== 'held') return;

    const dx = this.pointerCurX - this.pointerStartX;
    const dy = this.pointerCurY - this.pointerStartY;

    if (dy < -18) {
      this.isAiming = true;
      this.renderer.domElement.style.cursor = 'grabbing';
      const refH = MathUtils.clamp(this.height, 360, 620);
      const refW = MathUtils.clamp(this.width, 320, 720);
      this.aimPowerSignal = MathUtils.clamp(-dy / (refH * 0.34), 0.35, 1.65);
      this.aimHorizontal = MathUtils.clamp(dx / (refW * 0.36), -1, 1);
      this.updateAimDots();
    } else {
      // Dragging back down cancels the shot cleanly
      this.isAiming = false;
      this.aimPowerSignal = 0;
      this.hideAimDots();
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
    this.renderer.domElement.style.cursor = 'grab';

    // 1. Tap / click on teammate -> snappy pass!
    if (travel < 22 && duration < 550) {
      this.isAiming = false;
      this.hideAimDots();
      const target = this.pickTeammateAt(e.clientX, e.clientY);
      if (target !== null) {
        this.initiatePass(target);
      }
      return;
    }

    // 2. Upward drag / flick -> PaperToss-style 3D shot!
    if (this.phase === 'held' && dy < -20) {
      const refH = MathUtils.clamp(this.height, 360, 620);
      const refW = MathUtils.clamp(this.width, 320, 720);
      const dragPower = MathUtils.clamp(-dy / (refH * 0.34), 0.42, 1.65);

      // Compute release flick velocity from recent samples
      let flickPower = 0;
      if (this.pointerSamples.length >= 2) {
        const first = this.pointerSamples[0];
        const last = this.pointerSamples[this.pointerSamples.length - 1];
        const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
        const vy = (last.y - first.y) / dtSec; // negative when flicking up
        if (vy < -180) {
          flickPower = MathUtils.clamp(-vy / 1020, 0.45, 1.6);
        }
      }

      // Supports both deliberate pull-drag and snappy PaperToss upward flick seamlessly
      const powerSignal = Math.max(dragPower, flickPower * 0.94);
      const aimX = MathUtils.clamp(dx / (refW * 0.36), -1, 1);
      this.launchShot(powerSignal, aimX);
      return;
    }

    this.isAiming = false;
    this.hideAimDots();
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.isAiming = false;
    this.hideAimDots();
  };

  private handlePointerLeave = (): void => {
    this.hoveredTeammateIdx = null;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isDisposed) return;
    if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      if (idx !== this.handlerIdx) {
        e.preventDefault();
        this.initiatePass(idx);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.initiatePass((this.handlerIdx + this.offense.length - 1) % this.offense.length);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.initiatePass((this.handlerIdx + 1) % this.offense.length);
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (this.phase === 'held') {
        e.preventDefault();
        this.launchShot(1.0, 0);
      }
    }
  };

  private updateAimDots(): void {
    const shooter = this.offense[this.handlerIdx];
    const openness = this.computeOpenness(this.handlerIdx);
    const releasePos = this.tmpA;
    shooter.getHandAnchor(releasePos, 'shoot');
    releasePos.y = Math.max(releasePos.y, 2.08);

    const preview = computeShotFromGesture({
      from: releasePos,
      powerSignal: this.aimPowerSignal,
      aimX: this.aimHorizontal,
      contestLevel: 1 - openness,
      isPreview: true,
    });

    // Show only the first ~44% of the trajectory as delicate fading dots
    // (gives immediate PaperToss intuition without turning into a cheat laser)
    const dotColor = openness > 0.55 ? PALETTE.openRing : PALETTE.quiet;
    for (let i = 0; i < this.aimDots.length; i++) {
      const t = 0.065 + i * 0.055;
      const x = releasePos.x + preview.velocity.x * t;
      const y = releasePos.y + preview.velocity.y * t + 0.5 * GRAVITY * t * t;
      const z = releasePos.z + preview.velocity.z * t;

      const dot = this.aimDots[i];
      const mat = this.aimDotMats[i];
      dot.position.set(x, y, z);
      dot.scale.setScalar(1 - i * 0.07);
      dot.visible = true;
      mat.color.setHex(dotColor);
      mat.opacity = Math.max(0.06, 0.42 * (1 - i / this.aimDots.length));
    }
  }

  private hideAimDots(): void {
    for (let i = 0; i < this.aimDots.length; i++) {
      this.aimDots[i].visible = false;
    }
  }

  private emitWhisper(text: string): void {
    if (this.onWhisper) {
      this.onWhisper({ text });
    }
  }

  private emitQuietStatus(prefix?: string): void {
    if (!this.hasInteracted) return;
    if (this.makesCount === 0) {
      if (prefix) this.emitWhisper(prefix);
      else {
        const open = this.computeOpenness(this.handlerIdx);
        this.emitWhisper(open > 0.62 ? 'Open look.' : 'Move the ball to shift the defense.');
      }
      return;
    }

    const tally =
      this.assistedMakesCount > 0
        ? `${this.makesCount} made · ${this.assistedMakesCount} off the pass`
        : `${this.makesCount} made`;
    this.emitWhisper(prefix ? `${prefix} · ${tally}` : tally);
  }

  private syncHeldBall(dt: number): void {
    const holder = this.offense[this.handlerIdx];
    const hand: 1 | -1 = holder.position.x < 0 ? -1 : 1;

    if (this.isAiming) {
      // Ball held smoothly in shooting pocket during gather
      holder.getHandAnchor(this.tmpA, 'chest');
      this.tmpA.y += 0.25 + Math.min(0.28, this.aimPowerSignal * 0.18);
      this.ballMesh.position.lerp(this.tmpA, Math.min(1, dt * 18 + 0.25));
    } else if (this.offenseCatchTimer[this.handlerIdx] > 0) {
      holder.getHandAnchor(this.tmpA, 'chest');
      this.ballMesh.position.copy(this.tmpA);
    } else {
      // Crisp rhythmic dribble synced with ball-handler hand
      this.dribblePhase += dt * 7.2;
      const bounce = Math.abs(Math.sin(this.dribblePhase * 0.5));
      holder.getHandAnchor(this.tmpA, 'dribble', hand);
      const y = BALL_RADIUS + Math.pow(bounce, 0.72) * 0.86;
      this.ballMesh.position.set(this.tmpA.x, y, this.tmpA.z);
      this.ballMesh.rotation.x += dt * 2.2;
    }
  }

  private updateOffenseSpacing(dt: number): void {
    const ballX = this.offense[this.handlerIdx].position.x;

    for (let i = 0; i < this.offense.length; i++) {
      const spot = OFFENSIVE_SPOTS[i];
      // Weakside teammates subtly drift into better spacing lanes as the ball moves
      const oppositeSide = Math.sign(ballX) !== Math.sign(spot.basePos.x) ? 1 : 0;
      const targetX = spot.basePos.x + spot.driftOffset.x * oppositeSide;
      const targetZ = spot.basePos.z + spot.driftOffset.z * oppositeSide;

      const cur = this.offense[i].position;
      const dx = targetX - cur.x;
      const dz = targetZ - cur.z;
      const step = Math.min(1, dt * 2.6);
      cur.x += dx * step;
      cur.z += dz * step;

      this.offenseShootTimer[i] = Math.max(0, this.offenseShootTimer[i] - dt);
      this.offensePassTimer[i] = Math.max(0, this.offensePassTimer[i] - dt);
      this.offenseCatchTimer[i] = Math.max(0, this.offenseCatchTimer[i] - dt);
      this.offenseOpenness[i] = this.computeOpenness(i);
    }
  }

  private updateDefenseAI(dt: number): void {
    // Active ball target for shell defense rotation
    const focusIdx =
      this.phase === 'passing' && this.passState
        ? this.passState.toIdx
        : this.handlerIdx;

    for (let d = 0; d < this.defense.length; d++) {
      const ai = this.defenseAI[d];
      const def = this.defense[d];
      ai.contestTimer = Math.max(0, ai.contestTimer - dt);

      if (ai.reactionTimer > 0) {
        ai.reactionTimer = Math.max(0, ai.reactionTimer - dt);
      } else {
        ai.targetPos.copy(this.computeShellTarget(d, focusIdx));
      }

      const dx = ai.targetPos.x - def.position.x;
      const dz = ai.targetPos.z - def.position.z;
      const dist = Math.hypot(dx, dz);

      // Realistic defensive closeout speed: gives a rewarding ~1.1s open window on weakside swings
      const isClosingOut = d === focusIdx && dist > 0.65;
      const maxSpeed = isClosingOut ? 3.25 : 2.65;

      if (dist > 0.04) {
        const desiredSpeed = Math.min(maxSpeed, dist * 4.2);
        const vx = (dx / dist) * desiredSpeed;
        const vz = (dz / dist) * desiredSpeed;
        const accel = Math.min(1, dt * 8.5);
        ai.velocity.x += (vx - ai.velocity.x) * accel;
        ai.velocity.z += (vz - ai.velocity.z) * accel;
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
      if (this.isAiming) {
        this.updateAimDots();
      }
      return;
    }

    if (this.phase === 'passing' && this.passState) {
      const ps = this.passState;
      ps.elapsed += dt;
      const t = Math.min(1, ps.elapsed / ps.duration);

      // Update moving receiver catch point gently
      this.offense[ps.toIdx].getHandAnchor(ps.endPos, 'chest');

      const x = MathUtils.lerp(ps.startPos.x, ps.endPos.x, t);
      const z = MathUtils.lerp(ps.startPos.z, ps.endPos.z, t);
      let y: number;

      if (ps.isBounce) {
        // Crisp 2/3-distance bounce pass off the hardwood
        const bounceT = 0.62;
        if (t < bounceT) {
          const u = t / bounceT;
          y = MathUtils.lerp(ps.startPos.y, BALL_RADIUS, u * u);
        } else {
          const u = (t - bounceT) / (1 - bounceT);
          y = MathUtils.lerp(BALL_RADIUS, ps.endPos.y, 1 - (1 - u) * (1 - u));
        }
      } else {
        const baseY = MathUtils.lerp(ps.startPos.y, ps.endPos.y, t);
        y = baseY + Math.sin(t * Math.PI) * ps.arcHeight;
      }

      this.ballMesh.position.set(x, y, z);
      this.ballMesh.rotation.x -= dt * 11;
      this.ballMesh.rotation.z += dt * 4;

      if (t >= 1) {
        this.handlerIdx = ps.toIdx;
        this.offenseCatchTimer[this.handlerIdx] = 0.26;
        this.passState = null;
        this.phase = 'held';
        this.dribblePhase = 0;

        // Immediately execute queued swing pass ("one more!") if user tapped ahead
        if (this.queuedPassTarget !== null && this.queuedPassTarget !== this.handlerIdx) {
          const nextTarget = this.queuedPassTarget;
          this.queuedPassTarget = null;
          this.initiatePass(nextTarget);
          return;
        }
        this.queuedPassTarget = null;

        // Quietly note an open look created by moving the ball
        const open = this.computeOpenness(this.handlerIdx);
        if (open > 0.66) {
          this.emitQuietStatus('Open look');
        }
      }
      return;
    }

    if (this.phase === 'shooting') {
      const defHand = this.defense[this.handlerIdx].getContestHandPos(this.tmpC);
      const stepRes = stepBallPhysics(
        this.flight,
        dt,
        this.court.net,
        defHand
      );

      this.ballMesh.position.copy(this.flight.pos);
      this.ballMesh.rotation.x += this.flight.angVel.x * dt;
      this.ballMesh.rotation.y += this.flight.angVel.y * dt;
      this.ballMesh.rotation.z += this.flight.angVel.z * dt;

      if (stepRes.justDeflected) {
        this.emitQuietStatus('Tipped by the closeout');
      }

      if (stepRes.justScored) {
        this.makesCount += 1;
        if (this.lastShotWasAssisted) this.assistedMakesCount += 1;
        const label = this.describeMake(stepRes.justScored);
        this.emitQuietStatus(label);
      }

      // Transition smoothly back into rhythm after the shot resolves & bounces
      const resolved =
        this.flight.scored ||
        this.flight.bounces >= 2 ||
        this.flight.flightTime > 3.1 ||
        (this.flight.bounces >= 1 && this.flight.pos.y < 1.1 && this.flight.vel.y < 0);

      if (resolved) {
        this.postShotTimer += dt;
        const waitTime = this.flight.scored ? 0.92 : 0.72;
        if (this.postShotTimer >= waitTime) {
          if (!this.flight.scored && !this.flight.deflected && this.lastShotOpenness < 0.38) {
            this.emitQuietStatus('Contested look');
          }
          this.startBallReturn();
        }
      }
      return;
    }

    if (this.phase === 'returning') {
      this.returnElapsed += dt;
      const t = Math.min(1, this.returnElapsed / this.returnDuration);
      const smoothT = MathUtils.smoothstep(t, 0, 1);

      const targetPos = this.tmpA;
      this.offense[this.returnTargetIdx].getHandAnchor(targetPos, 'chest');

      const x = MathUtils.lerp(this.returnStartPos.x, targetPos.x, smoothT);
      const z = MathUtils.lerp(this.returnStartPos.z, targetPos.z, smoothT);
      const y =
        MathUtils.lerp(this.returnStartPos.y, targetPos.y, smoothT) +
        Math.sin(smoothT * Math.PI) * 1.15;

      this.ballMesh.position.set(x, y, z);
      this.ballMesh.rotation.x -= dt * 8;

      if (t >= 1) {
        this.handlerIdx = this.returnTargetIdx;
        this.offenseCatchTimer[this.handlerIdx] = 0.24;
        this.passChainCount = 0;
        this.phase = 'held';
        this.dribblePhase = 0;
      }
    }
  }

  private describeMake(makeType: MakeType): string {
    if (makeType === 'bank') return 'Off the glass';
    if (makeType === 'swish') return this.lastShotWasAssisted ? 'Clean swish' : 'Swish';
    return 'Soft roll';
  }

  private startBallReturn(): void {
    this.returnStartPos.copy(this.ballMesh.position);
    // Return to one of the top slots to restart the half-court set cleanly
    this.returnTargetIdx = this.ballMesh.position.x < 0 ? 1 : 2;
    this.returnElapsed = 0;
    this.returnDuration = 0.56;
    this.phase = 'returning';

    for (let d = 0; d < this.defenseAI.length; d++) {
      this.defenseAI[d].reactionTimer = 0.1;
    }
  }

  private updateBallShadow(): void {
    const pos = this.ballMesh.position;
    this.ballShadow.position.set(pos.x, 0.007, pos.z);
    const height = Math.max(0, pos.y - BALL_RADIUS);
    const scale = 1 + height * 0.26;
    this.ballShadow.scale.setScalar(scale);
    this.ballShadowMat.opacity = Math.max(0.08, 0.52 / (1 + height * 0.65));
  }

  private updateFigures(dt: number): void {
    // Update offensive figures
    for (let i = 0; i < this.offense.length; i++) {
      const isHandler = i === this.handlerIdx && this.phase !== 'returning';
      const lookTarget = this.tmpB;

      if (isHandler || this.phase === 'shooting') {
        lookTarget.copy(HOOP_GROUND);
      } else if (this.phase === 'passing' && this.passState?.toIdx === i) {
        lookTarget.copy(this.ballMesh.position);
      } else {
        // Off-ball teammates split vision between ball and hoop
        lookTarget
          .copy(this.offense[this.handlerIdx].position)
          .lerp(HOOP_GROUND, 0.48);
      }

      const anim: PlayerAnimState = {
        isBallHandler: isHandler && this.phase === 'held',
        openness: this.offenseOpenness[i],
        hoverAmount:
          this.hoveredTeammateIdx === i ||
          (this.phase === 'passing' && this.passState?.toIdx === i)
            ? 1
            : 0,
        gatherAmount:
          isHandler && this.isAiming
            ? MathUtils.clamp((this.aimPowerSignal - 0.2) * 0.9, 0, 1)
            : 0,
        shootTimer: this.offenseShootTimer[i],
        passTimer: this.offensePassTimer[i],
        catchTimer: this.offenseCatchTimer[i],
        contestTimer: 0,
        moveSpeed: 0.2,
        lookTarget,
        dribblePhase: this.dribblePhase,
        dribbleHand: this.offense[i].position.x < 0 ? -1 : 1,
      };
      this.offense[i].update(dt, this.elapsedTime, anim);
    }

    // Update defensive figures
    for (let d = 0; d < this.defense.length; d++) {
      const ai = this.defenseAI[d];
      const lookTarget = this.tmpB;
      if (d === this.handlerIdx) {
        lookTarget.copy(this.offense[d].position);
      } else {
        // Help defenders keep eyes split between ball and their assignment
        lookTarget
          .copy(this.offense[d].position)
          .lerp(this.ballMesh.position, 0.55);
      }

      const anim: PlayerAnimState = {
        isBallHandler: false,
        openness: 0,
        hoverAmount: 0,
        gatherAmount: 0,
        shootTimer: 0,
        passTimer: 0,
        catchTimer: 0,
        contestTimer: ai.contestTimer,
        moveSpeed: ai.velocity.length(),
        lookTarget,
        dribblePhase: 0,
        dribbleHand: 1,
      };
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

    if (this.isPaused) {
      this.lastFrameTime = now;
      return;
    }

    const dt = Math.min(0.035, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsedTime += dt;

    this.updateOffenseSpacing(dt);
    this.updateDefenseAI(dt);
    this.updateBallAndPlay(dt);
    this.updateBallShadow();
    this.updateFigures(dt);
    this.court.net.update(dt, this.elapsedTime);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    canvas.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver.disconnect();

    for (const p of this.offense) p.dispose();
    for (const d of this.defense) d.dispose();
    this.playerAssets.dispose();
    this.court.dispose();

    this.ballGeo.dispose();
    this.ballMat.dispose();
    this.ballTex.dispose();
    this.shadowTex.dispose();
    this.ballShadowGeo.dispose();
    this.ballShadowMat.dispose();
    this.aimDotGeo.dispose();
    for (const m of this.aimDotMats) m.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
