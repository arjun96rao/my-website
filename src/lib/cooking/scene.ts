import {
  ACESFilmicToneMapping, Object3D, PCFSoftShadowMap, PerspectiveCamera,
  Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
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

export async function mountCookingScene(
  canvas: HTMLCanvasElement,
  callbacks: CookingStageCallbacks,
): Promise<CookingStageApi> {
  const glTest =
    canvas.getContext('webgl2', { alpha: true, antialias: true }) ||
    canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!glTest) throw new Error('WebGL unavailable');
  await yieldSlice();

  const renderer = new WebGLRenderer({
    canvas,
    context: glTest as WebGLRenderingContext,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.debug.checkShaderErrors = false;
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
  let desiredDishId: DishId = 'lasagna';
  let explode = 0;
  let targetExplode = 0;
  let yaw = -0.44;
  let targetYaw = -0.44;
  let actionZoom = 0;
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
    const uiDish = desiredDishId;
    const dish = getDishController(uiDish);
    const act = dish?.isActionActive() ?? false;
    const comp = dish?.isActionComplete() ?? false;
    if (force || act !== lastActionActive || comp !== lastActionComplete || uiDish !== lastActionDish) {
      lastActionActive = act;
      lastActionComplete = comp;
      lastActionDish = uiDish;
      callbacks.onActionStateChange(uiDish, act, comp);
    }
  };

  const updateCamera = () => {
    const aspect = viewWidth / Math.max(1, viewHeight);
    const isSkillet = activeDishId === 'shakshuka';
    const yawPad = isSkillet ? Math.abs(Math.sin(yaw)) * 1.4 : Math.abs(Math.sin(yaw * 2)) * 0.24;
    const platedDist = isSkillet
      ? Math.max(6.15 + yawPad, 11.4 / Math.max(0.65, aspect))
      : Math.max(4.65 + yawPad, 8.2 / Math.max(0.65, aspect));
    const explodedDist = isSkillet
      ? Math.max(9.05, 11.9 / Math.max(0.65, aspect))
      : Math.max(8.25, 8.6 / Math.max(0.65, aspect));
    const dist = platedDist + (explodedDist - platedDist) * explode + actionZoom * 1.9;
    const pitch = (isSkillet ? 0.56 : 0.45) + ((isSkillet ? 0.34 : 0.29) - (isSkillet ? 0.56 : 0.45)) * explode;
    const lookY = (isSkillet ? 0.16 : 0.12) + explode * (isSkillet ? 1.38 : 1.28) + actionZoom * 0.54;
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

    const targetZoom = activeDishId === 'shakshuka' && dish?.isActionActive() && !reducedMotion ? 1 : 0;
    actionZoom += (targetZoom - actionZoom) * (reducedMotion ? 1 : Math.min(1, dt * 7.5));
    if (Math.abs(targetZoom - actionZoom) < 0.001) actionZoom = targetZoom;

    const isSkillet = activeDishId === 'shakshuka';
    studio.contactShadow.scale.set((isSkillet ? 1.06 : 1.02) + explode * 0.04, (isSkillet ? 1.24 : 1.02) + explode * 0.04, 1);
    studio.contactShadow.position.set(isSkillet ? -0.48 : 0.06, -0.002, 0.06);
    (studio.contactShadow.material as { opacity: number }).opacity = 0.96 - explode * 0.2;

    updateCamera();
    syncActionState();

    if (shadowDirty || Math.abs(explode - lastShadowExplode) > 0.002 || hoveredLayerId !== lastShadowHover || dish?.isActionActive()) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
      lastShadowExplode = explode;
      lastShadowHover = hoveredLayerId;
    }
    renderer.render(scene, camera);

    return (
      dishWantsLoop ||
      Math.abs(targetExplode - explode) > 0.0005 ||
      Math.abs(targetYaw - yaw) > 0.0005 ||
      Math.abs(targetZoom - actionZoom) > 0.001
    );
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

  const applyDishSwap = (dishId: DishId) => {
    const next = getDishController(dishId);
    if (!next || dishId === activeDishId) return;
    const prev = getDishController(activeDishId);
    if (prev) prev.root.visible = false;
    activeDishId = dishId;
    next.root.visible = true;
    studio.broilLight.intensity = 0;
    hoveredLayerId = null;
    keyboardLayerIndex = -1;
    actionZoom = 0;
    emitCallout(null);
    targetYaw = dishId === 'shakshuka' ? -0.34 : -0.44;
    shadowDirty = true;
    syncActionState(true);
    requestLoop();
  };

  let shakshukaUrgent = false;
  let wakeShakshuka: (() => void) | null = null;
  const waitShakshukaSlice = (): Promise<void> =>
    shakshukaUrgent
      ? yieldSlice()
      : new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            wakeShakshuka = null;
            resolve();
          };
          wakeShakshuka = finish;
          const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
          if (ric) ric(finish, { timeout: 500 });
          else setTimeout(finish, 24);
        });

  const ensureShakshuka = (urgent = false): Promise<DishController | null> => {
    if (urgent) {
      shakshukaUrgent = true;
      wakeShakshuka?.();
    }
    if (shakshuka) return Promise.resolve(shakshuka);
    if (shakshukaPromise) return shakshukaPromise;
    shakshukaPromise = (async () => {
      await waitShakshukaSlice();
      if (disposed) return null;
      shakshukaTextures = createShakshukaTextures();
      await waitShakshukaSlice();
      if (disposed) return null;
      const built = createShakshukaDish(shakshukaTextures, sharedTextures);
      built.root.position.set(-0.52, 0, 0);
      await waitShakshukaSlice();
      if (disposed) {
        built.dispose();
        return null;
      }
      const restore = built.prepareForCompile();
      built.root.visible = true;
      await renderer.compileAsync(built.root, camera, scene);
      restore();
      if (disposed) {
        built.dispose();
        return null;
      }
      built.root.visible = false;
      scene.add(built.root);
      shakshuka = built;
      if (desiredDishId === 'shakshuka') applyDishSwap('shakshuka');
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

  // Render first full frame immediately (2 shared PBR shaders), then compileAsync hidden lasagna meshes and shakshuka
  updateSize();
  updateCamera();
  if (disposed) return { setDish() {}, setExplode() {}, triggerAction() {}, stepLayer() {}, rotateBy() {}, dispose };

  await yieldSlice();
  shadowDirty = true;
  renderFrame(0.016);
  void (async () => {
    await waitIdle();
    if (disposed) return;
    const restoreLasagna = lasagna.prepareForCompile();
    await renderer.compileAsync(lasagna.root, camera, scene);
    restoreLasagna();
    if (!disposed) void ensureShakshuka(false);
  })();

  return {
    setDish(dishId: DishId) {
      if (getDishController(activeDishId)?.isActionActive()) return;
      desiredDishId = dishId;
      if (dishId === activeDishId) {
        syncActionState(true);
        return;
      }
      if (dishId === 'shakshuka' && !shakshuka) {
        syncActionState(true);
        void ensureShakshuka(true);
        return;
      }
      applyDishSwap(dishId);
    },
    setExplode(value: number) {
      if (getDishController(activeDishId)?.isActionActive()) return;
      targetExplode = Math.max(0, Math.min(1, value));
      if (reducedMotion) explode = targetExplode;
      callbacks.onExplodeChange(targetExplode);
      requestLoop();
    },
    triggerAction() {
      if (desiredDishId !== activeDishId) return;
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
