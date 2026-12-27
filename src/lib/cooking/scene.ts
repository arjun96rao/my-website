import {
  ACESFilmicToneMapping, Camera, Material, Mesh, Object3D, PCFSoftShadowMap,
  PerspectiveCamera, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { createLasagnaDish } from './lasagna';
import { createShakshukaDish } from './shakshuka';
import { createStudioRig } from './studio';
import { createLasagnaTextures, createShakshukaTextures, createSharedTextures, ShakshukaTextures } from './textures';
import { DishController, DishId, LayerInfo } from './types';

export interface CookingStageCallbacks {
  onExplodeChange: (value: number) => void;
  onCalloutChange: (layer: LayerInfo | null) => void;
  onActionStateChange: (dish: DishId, active: boolean, complete: boolean) => void;
  onAnnounce: (message: string) => void;
  onContextLost: () => void;
}

export interface CookingStageApi {
  setDish(dish: DishId): void;
  setExplode(value: number): void;
  triggerAction(): void;
  stepLayer(delta: number): void;
  rotateBy(deltaYaw: number): void;
  dispose(): void;
}

const yieldSlice = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

const waitIdle = (): Promise<void> =>
  new Promise((resolve) => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 24);
  });

/** Compile and optionally warm up one unique material per slice so no single task stalls the main thread */
async function compileIncrementally(
  roots: Object3D[],
  camera: Camera,
  scene: Scene,
  renderer: WebGLRenderer,
  isDisposed: () => boolean,
  idle = false,
  warmupDraw = false,
): Promise<void> {
  const seen = new Set<Material>();
  const targets: Object3D[] = [];
  const allMeshes: Object3D[] = [];
  for (const root of roots) {
    root.traverse((obj) => {
      const mat = (obj as Mesh).material as Material | undefined;
      if (mat) {
        allMeshes.push(obj);
        if (!seen.has(mat)) {
          seen.add(mat);
          targets.push(obj);
        }
      }
    });
  }
  const savedVis = warmupDraw ? allMeshes.map((o) => o.visible) : [];
  if (warmupDraw) {
    for (const o of allMeshes) o.visible = false;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
  }
  for (const obj of targets) {
    if (isDisposed()) break;
    await renderer.compileAsync(obj, camera, scene);
    if (warmupDraw) {
      obj.visible = true;
      renderer.render(scene, camera);
      obj.visible = false;
      renderer.clear();
    }
    await (idle ? waitIdle() : yieldSlice());
  }
  if (warmupDraw) {
    renderer.setScissorTest(false);
    allMeshes.forEach((o, i) => (o.visible = savedVis[i]));
    renderer.clear();
  }
}

export async function mountCookingScene(
  canvas: HTMLCanvasElement,
  callbacks: CookingStageCallbacks,
): Promise<CookingStageApi> {
  const glTest =
    canvas.getContext('webgl2', { alpha: true, antialias: true }) ||
    canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!glTest) throw new Error('WebGL unavailable');

  const renderer = new WebGLRenderer({
    canvas,
    context: glTest as WebGLRenderingContext,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1.5, 0.2, 40);

  await yieldSlice();
  const sharedTextures = createSharedTextures();
  const studio = createStudioRig(renderer, scene, sharedTextures.shadowMap);

  await yieldSlice();
  const lasagnaTextures = createLasagnaTextures();
  await yieldSlice();
  const lasagna = createLasagnaDish(lasagnaTextures, sharedTextures, studio.broilLight);
  scene.add(lasagna.root);

  let shakshukaTextures: ShakshukaTextures | null = null;
  let shakshuka: DishController | null = null;
  let shakshukaPromise: Promise<DishController | null> | null = null;
  const getDishController = (id: DishId) => (id === 'lasagna' ? lasagna : shakshuka);

  let activeDishId: DishId = 'lasagna';
  let explode = 0;
  let targetExplode = 0;
  let yaw = -0.44;
  let targetYaw = -0.44;
  let hoveredLayerId: string | null = null;
  let keyboardLayerIndex = -1;
  let lastReportedCalloutId: string | null = null;
  let lastActionActive = false;
  let lastActionComplete = false;
  let lastActionDish: DishId = 'lasagna';

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;
  const coarsePointerQuery = window.matchMedia('(pointer: coarse)');

  let isVisible = true;
  let isTabVisible = !document.hidden;
  let rafId = 0;
  let lastFrameTime = performance.now();
  let elapsed = 0;
  let disposed = false;
  let shadowDirty = true;
  let lastShadowExplode = -1;
  let lastShadowHover: string | null = null;

  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  const lookTarget = new Vector3(0, 0.34, 0);
  let viewWidth = 640;
  let viewHeight = 440;

  const updateSize = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    viewWidth = rect.width;
    viewHeight = rect.height;
    const dprCap = coarsePointerQuery.matches ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(viewWidth, viewHeight, false);
    camera.aspect = viewWidth / viewHeight;
    camera.updateProjectionMatrix();
  };

  const emitCallout = (layerId: string | null) => {
    if (layerId === lastReportedCalloutId) return;
    lastReportedCalloutId = layerId;
    callbacks.onCalloutChange(
      layerId ? getDishController(activeDishId)?.layers.find((l) => l.id === layerId) ?? null : null,
    );
  };

  const syncActionState = (force = false) => {
    const dish = getDishController(activeDishId);
    const act = dish?.isActionActive() ?? false;
    const comp = dish?.isActionComplete() ?? false;
    if (force || act !== lastActionActive || comp !== lastActionComplete || activeDishId !== lastActionDish) {
      lastActionActive = act;
      lastActionComplete = comp;
      lastActionDish = activeDishId;
      callbacks.onActionStateChange(activeDishId, act, comp);
    }
  };

  const updateCamera = () => {
    const aspect = viewWidth / Math.max(1, viewHeight);
    const narrowFactor = aspect < 1.48 ? 1.48 / Math.max(0.72, aspect) : 1.0;
    const isSkillet = activeDishId === 'shakshuka';
    const baseDist = isSkillet
      ? 7.9 * (0.52 + 0.48 * narrowFactor)
      : 7.2 * (0.55 + 0.45 * narrowFactor);
    const explodeAdd = (isSkillet ? 2.15 : 2.1) * (0.72 + 0.28 * narrowFactor);
    const dist = baseDist + explode * explodeAdd;
    const pitch = (isSkillet ? 0.56 : 0.45) + ((isSkillet ? 0.34 : 0.3) - (isSkillet ? 0.56 : 0.45)) * explode;
    const lookY = (isSkillet ? 0.46 : 0.34) + explode * (isSkillet ? 1.08 : 1.05);
    lookTarget.set(0, lookY, 0);
    const horiz = Math.cos(pitch) * dist;
    camera.position.set(Math.sin(yaw) * horiz, lookY + Math.sin(pitch) * dist, Math.cos(yaw) * horiz);
    camera.lookAt(lookTarget);
  };

  const renderFrame = (dt: number): boolean => {
    const lerpRate = reducedMotion ? 1 : Math.min(1, dt * 10);
    explode += (targetExplode - explode) * lerpRate;
    if (Math.abs(targetExplode - explode) < 0.0008) explode = targetExplode;
    yaw += (targetYaw - yaw) * lerpRate;
    if (Math.abs(targetYaw - yaw) < 0.0008) yaw = targetYaw;

    const dish = getDishController(activeDishId);
    const dishWantsLoop = dish ? dish.update(dt, elapsed, explode, hoveredLayerId, reducedMotion) : false;

    const shScale = (activeDishId === 'shakshuka' ? 1.12 : 0.96) * (1 + explode * 0.12);
    studio.contactShadow.scale.set(shScale, shScale, 1);
    studio.contactShadow.position.x = activeDishId === 'shakshuka' ? -0.22 : 0;
    (studio.contactShadow.material as { opacity: number }).opacity = 0.8 - explode * 0.28;

    updateCamera();
    syncActionState();

    if (shadowDirty || Math.abs(explode - lastShadowExplode) > 0.002 || hoveredLayerId !== lastShadowHover || dish?.isActionActive()) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
      lastShadowExplode = explode;
      lastShadowHover = hoveredLayerId;
    }
    renderer.render(scene, camera);

    return dishWantsLoop || Math.abs(targetExplode - explode) > 0.0005 || Math.abs(targetYaw - yaw) > 0.0005;
  };

  const tick = (now: number) => {
    if (disposed) return;
    rafId = 0;
    if (!isVisible || !isTabVisible) return;
    const dt = Math.min(0.12, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    if (!reducedMotion) elapsed += dt;
    if (renderFrame(dt) && !disposed && isVisible && isTabVisible) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const requestLoop = () => {
    if (disposed || !isVisible || !isTabVisible || rafId) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  };

  const ensureShakshuka = (urgent = false): Promise<DishController | null> => {
    if (shakshuka) return Promise.resolve(shakshuka);
    if (shakshukaPromise) return shakshukaPromise;
    shakshukaPromise = (async () => {
      if (!urgent) await waitIdle();
      if (disposed) return null;
      shakshukaTextures = createShakshukaTextures();
      await (urgent ? yieldSlice() : waitIdle());
      if (disposed) return null;
      const built = createShakshukaDish(shakshukaTextures, sharedTextures);
      built.root.position.set(-0.28, 0, 0);
      await (urgent ? yieldSlice() : waitIdle());
      if (disposed) {
        built.dispose();
        return null;
      }
      const restore = built.prepareForCompile();
      built.root.visible = true;
      await compileIncrementally([built.root], camera, scene, renderer, () => disposed, !urgent);
      restore();
      if (disposed) {
        built.dispose();
        return null;
      }
      built.root.visible = activeDishId === 'shakshuka';
      scene.add(built.root);
      shakshuka = built;
      if (activeDishId === 'shakshuka') {
        shadowDirty = true;
        syncActionState(true);
        requestLoop();
      }
      return built;
    })();
    return shakshukaPromise;
  };

  // --- Pointer Interaction with 8px Gesture Axis Lock ---
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let totalDist = 0;
  let dragAxis: 'none' | 'x' | 'y' = 'none';
  let lastPickTime = 0;

  const pickAt = (clientX: number, clientY: number) => {
    const dish = getDishController(activeDishId);
    if (!dish) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(dish.pickMeshes, false);
    let foundId: string | null = null;
    for (const hit of hits) {
      let p: Object3D | null = hit.object;
      let vis = true;
      while (p) {
        if (!p.visible) {
          vis = false;
          break;
        }
        p = p.parent;
      }
      if (vis && hit.object.userData.layerId) {
        foundId = hit.object.userData.layerId as string;
        break;
      }
    }
    if (foundId !== hoveredLayerId) {
      hoveredLayerId = foundId;
      keyboardLayerIndex = -1;
      emitCallout(foundId);
      requestLoop();
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    activePointerId = e.pointerId;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    totalDist = 0;
    dragAxis = 'none';
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointerId === e.pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      totalDist += Math.hypot(dx, dy);
      if (dragAxis === 'none' && Math.hypot(e.clientX - startX, e.clientY - startY) >= 8) {
        dragAxis = Math.abs(e.clientX - startX) >= Math.abs(e.clientY - startY) ? 'x' : 'y';
      }
      if (dragAxis === 'x') {
        targetYaw -= dx * 0.0085;
        requestLoop();
      } else if (dragAxis === 'y' && !getDishController(activeDishId)?.isActionActive()) {
        targetExplode = Math.max(0, Math.min(1, targetExplode - dy / Math.max(170, viewHeight * 0.45)));
        callbacks.onExplodeChange(targetExplode);
        requestLoop();
      }
      return;
    }
    if (e.pointerType === 'mouse' && performance.now() - lastPickTime > 28) {
      lastPickTime = performance.now();
      pickAt(e.clientX, e.clientY);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    activePointerId = null;
    dragAxis = 'none';
    canvas.style.cursor = 'grab';
    if (totalDist < 8) pickAt(e.clientX, e.clientY);
  };

  const onPointerLeave = () => {
    if (activePointerId !== null || keyboardLayerIndex !== -1 || hoveredLayerId === null) return;
    hoveredLayerId = null;
    emitCallout(null);
    requestLoop();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
    lasagna.dispose();
    shakshuka?.dispose();
    studio.dispose();
    lasagnaTextures.dispose();
    shakshukaTextures?.dispose();
    sharedTextures.dispose();
    renderer.dispose();
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    dispose();
    callbacks.onContextLost();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('webglcontextlost', onContextLost);

  const resizeObserver = new ResizeObserver(() => {
    updateSize();
    requestLoop();
  });
  resizeObserver.observe(canvas);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      isVisible = entries[0]?.isIntersecting ?? true;
      if (isVisible) requestLoop();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(canvas);

  const onVisibilityChange = () => {
    isTabVisible = !document.hidden;
    if (isTabVisible) requestLoop();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onReducedMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches;
    requestLoop();
  };
  reducedMotionQuery.addEventListener('change', onReducedMotionChange);

  // Incremental precompile + 1x1 shader warmup per material, then first frame + idle shakshuka build
  updateSize();
  updateCamera();
  const restoreLasagna = lasagna.prepareForCompile();
  await compileIncrementally([lasagna.root, studio.shadowPlane, studio.contactShadow], camera, scene, renderer, () => disposed, false, true);
  restoreLasagna();
  if (disposed) return { setDish() {}, setExplode() {}, triggerAction() {}, stepLayer() {}, rotateBy() {}, dispose };

  await yieldSlice();
  shadowDirty = true;
  renderFrame(0.016);
  void ensureShakshuka(false);

  return {
    setDish(dishId: DishId) {
      if (dishId === activeDishId || getDishController(activeDishId)?.isActionActive()) return;
      const prev = getDishController(activeDishId);
      if (prev) prev.root.visible = false;
      activeDishId = dishId;
      studio.broilLight.intensity = 0;
      hoveredLayerId = null;
      keyboardLayerIndex = -1;
      emitCallout(null);
      targetYaw = dishId === 'shakshuka' ? -0.34 : -0.44;
      shadowDirty = true;
      if (dishId === 'shakshuka' && !shakshuka) {
        syncActionState(true);
        void ensureShakshuka(true);
        return;
      }
      const next = getDishController(dishId);
      if (next) next.root.visible = true;
      syncActionState(true);
      requestLoop();
    },
    setExplode(value: number) {
      if (getDishController(activeDishId)?.isActionActive()) return;
      targetExplode = Math.max(0, Math.min(1, value));
      if (reducedMotion) explode = targetExplode;
      callbacks.onExplodeChange(targetExplode);
      requestLoop();
    },
    triggerAction() {
      const dish = getDishController(activeDishId);
      if (!dish || dish.isActionActive()) return;
      const wasComplete = dish.isActionComplete();
      if (activeDishId === 'shakshuka' && targetExplode > 0.15) {
        targetExplode = 0;
        if (reducedMotion) explode = 0;
        callbacks.onExplodeChange(0);
      }
      if (!dish.triggerAction(reducedMotion)) return;
      shadowDirty = true;
      syncActionState(true);
      if (activeDishId === 'lasagna') {
        callbacks.onAnnounce(
          reducedMotion
            ? dish.isActionComplete() ? 'Paneer broiled golden.' : 'Reset to fresh shredded paneer.'
            : 'Broiling shredded paneer.',
        );
      } else {
        callbacks.onAnnounce(
          reducedMotion
            ? dish.isActionComplete() ? 'Two poached eggs set in the rajma shakshuka.' : 'One poached egg set in the rajma shakshuka.'
            : wasComplete ? 'Cracking two fresh eggs into the rajma shakshuka.' : 'Cracking an egg into the rajma shakshuka.',
        );
      }
      requestLoop();
    },
    stepLayer(delta: number) {
      const dish = getDishController(activeDishId);
      if (!dish || dish.layers.length === 0) return;
      keyboardLayerIndex = keyboardLayerIndex === -1
        ? (delta > 0 ? 0 : dish.layers.length - 1)
        : (keyboardLayerIndex + delta + dish.layers.length) % dish.layers.length;
      const layer = dish.layers[keyboardLayerIndex];
      hoveredLayerId = layer.id;
      emitCallout(layer.id);
      callbacks.onAnnounce(`${layer.name}, ${layer.tradition}.`);
      requestLoop();
    },
    rotateBy(deltaYaw: number) {
      targetYaw += deltaYaw;
      requestLoop();
    },
    dispose,
  };
}
