import {
  ACESFilmicToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { createLasagnaDish } from './lasagna';
import { createShakshukaDish } from './shakshuka';
import { createStudioRig } from './studio';
import { createTextureBundle } from './textures';
import { DishController, DishId, LayerInfo } from './types';

export interface CookingStageCallbacks {
  onExplodeChange: (value: number) => void;
  onCalloutChange: (layer: LayerInfo | null) => void;
  onActionStateChange: (dish: DishId, active: boolean, complete: boolean) => void;
  onAnnounce: (message: string) => void;
}

export interface CookingStageApi {
  setDish(dish: DishId): void;
  setExplode(value: number, immediate?: boolean): void;
  triggerAction(): void;
  stepLayer(delta: number): void;
  rotateBy(deltaYaw: number): void;
  getDish(): DishId;
  getExplode(): number;
  dispose(): void;
}

export function mountCookingScene(
  canvas: HTMLCanvasElement,
  callbacks: CookingStageCallbacks,
): CookingStageApi {
  // Verify WebGL availability gracefully before constructing renderer
  const glTest =
    canvas.getContext('webgl2', { alpha: true, antialias: true }) ||
    canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!glTest) {
    throw new Error('WebGL unavailable');
  }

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

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1.5, 0.2, 40);

  const textures = createTextureBundle();
  const studio = createStudioRig(renderer, scene, textures.shadowMap);

  const dishes: Record<DishId, DishController> = {
    lasagna: createLasagnaDish(textures, studio.broilLight),
    shakshuka: createShakshukaDish(textures),
  };

  // Balance skillet handle visually so skillet + long handle + helper tab center cleanly
  dishes.shakshuka.root.position.set(-0.28, 0, 0);

  scene.add(dishes.lasagna.root);
  scene.add(dishes.shakshuka.root);
  dishes.shakshuka.root.visible = false;

  // --- Interaction & Animation State ---
  let activeDishId: DishId = 'lasagna';
  let explode = 0;
  let targetExplode = 0;
  let yaw = -0.44;
  let targetYaw = -0.44;
  let pitchOffset = 0;
  let targetPitchOffset = 0;
  let hoveredLayerId: string | null = null;
  let keyboardLayerIndex = -1;
  let lastReportedCalloutId: string | null = null;
  let lastActionActive = false;
  let lastActionComplete = false;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;

  let isVisible = true;
  let isTabVisible = !document.hidden;
  let rafId = 0;
  let lastFrameTime = performance.now();
  let elapsed = 0;
  let needsSingleRender = true;
  let disposed = false;

  // Pre-allocated vectors & raycaster (zero per-frame allocations)
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  const lookTarget = new Vector3(0, 0.65, 0);

  // Canvas dimensions
  let viewWidth = 640;
  let viewHeight = 440;

  const updateSize = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    viewWidth = rect.width;
    viewHeight = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(viewWidth, viewHeight, false);
    camera.aspect = viewWidth / viewHeight;
    camera.updateProjectionMatrix();
    needsSingleRender = true;
  };

  const getActiveLayers = (): LayerInfo[] => {
    const d = dishes[activeDishId];
    return d.layers.filter((l) => !l.isActive || l.isActive());
  };

  const emitCallout = (layerId: string | null) => {
    if (layerId === lastReportedCalloutId) return;
    lastReportedCalloutId = layerId;
    if (!layerId) {
      callbacks.onCalloutChange(null);
      return;
    }
    const found = dishes[activeDishId].layers.find((l) => l.id === layerId) ?? null;
    callbacks.onCalloutChange(found);
  };

  const syncActionState = () => {
    const d = dishes[activeDishId];
    const act = d.isActionActive();
    const comp = d.isActionComplete();
    if (act !== lastActionActive || comp !== lastActionComplete) {
      lastActionActive = act;
      lastActionComplete = comp;
      callbacks.onActionStateChange(activeDishId, act, comp);
    }
  };

  const updateCamera = () => {
    const aspect = viewWidth / Math.max(1, viewHeight);
    // Responsive framing: ensure zero clipping at 390px mobile and 1440px desktop (including skillet handle & egg drop)
    const narrowFactor = aspect < 1.48 ? 1.48 / Math.max(0.72, aspect) : 1.0;

    const isSkillet = activeDishId === 'shakshuka';
    const baseDist = (isSkillet ? 7.6 : 6.35) * (0.62 + 0.38 * narrowFactor);
    const explodeDistAdd = (isSkillet ? 2.15 : 2.35) * (0.72 + 0.28 * narrowFactor);
    const dist = baseDist + explode * explodeDistAdd;

    // Gentle flatter camera elevation when exploded to showcase every interleaved layer
    const basePitch = isSkillet ? 0.56 : 0.45;
    const explodedPitch = isSkillet ? 0.34 : 0.3;
    const pitch = Math.max(
      0.18,
      Math.min(0.88, basePitch + (explodedPitch - basePitch) * explode + pitchOffset),
    );

    const lookY = (isSkillet ? 0.5 : 0.54) + explode * (isSkillet ? 1.08 : 1.12);
    lookTarget.set(0, lookY, 0);

    const horiz = Math.cos(pitch) * dist;
    const camY = lookY + Math.sin(pitch) * dist;
    camera.position.set(Math.sin(yaw) * horiz, camY, Math.cos(yaw) * horiz);
    camera.lookAt(lookTarget);
  };

  const renderFrame = (dt: number) => {
    const lerpRate = reducedMotion ? 1 : Math.min(1, dt * 10);
    explode += (targetExplode - explode) * lerpRate;
    if (Math.abs(targetExplode - explode) < 0.0008) explode = targetExplode;

    yaw += (targetYaw - yaw) * lerpRate;
    pitchOffset += (targetPitchOffset - pitchOffset) * lerpRate;

    const dish = dishes[activeDishId];
    dish.update(dt, elapsed, explode, hoveredLayerId, reducedMotion);

    // Soften and subtly widen tabletop contact shadow as dish floats apart
    const shScale = (activeDishId === 'shakshuka' ? 1.16 : 1.0) * (1 + explode * 0.14);
    studio.contactShadow.scale.set(shScale, shScale, 1);
    studio.contactShadow.position.x = activeDishId === 'shakshuka' ? -0.22 : 0;
    const contactMat = studio.contactShadow.material as { opacity: number };
    contactMat.opacity = 0.84 - explode * 0.26;

    updateCamera();
    syncActionState();
    renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    if (disposed) return;
    rafId = 0;

    const dt = Math.min(0.12, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (!isVisible || !isTabVisible) {
      return;
    }

    if (!reducedMotion) {
      elapsed += dt;
      renderFrame(dt);
      rafId = requestAnimationFrame(tick);
    } else if (needsSingleRender) {
      needsSingleRender = false;
      renderFrame(0.016);
    }
  };

  const requestLoop = () => {
    if (disposed || !isVisible || !isTabVisible) return;
    needsSingleRender = true;
    if (!rafId) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  // --- Pointer Drag (vertical = explode scrub, horizontal = orbit) & Hover Raycast ---
  let activePointerId: number | null = null;
  let lastClientX = 0;
  let lastClientY = 0;
  let totalDragDist = 0;
  let lastPickTime = 0;

  const pickAt = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const hits = raycaster.intersectObjects(dishes[activeDishId].pickMeshes, false);
    let foundId: string | null = null;
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (!obj.visible) continue;
      // Check parent visibility chain
      let p = obj.parent;
      let vis = true;
      while (p) {
        if (!p.visible) {
          vis = false;
          break;
        }
        p = p.parent;
      }
      if (!vis) continue;
      if (obj.userData.layerId) {
        foundId = obj.userData.layerId as string;
        break;
      }
    }
    hoveredLayerId = foundId;
    keyboardLayerIndex = -1;
    emitCallout(foundId);
    canvas.style.cursor = activePointerId !== null ? 'grabbing' : foundId ? 'grab' : 'grab';
    if (reducedMotion) requestLoop();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    activePointerId = e.pointerId;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    totalDragDist = 0;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointerId === e.pointerId) {
      const dx = e.clientX - lastClientX;
      const dy = e.clientY - lastClientY;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      totalDragDist += Math.hypot(dx, dy);

      // Horizontal drag smoothly orbits; vertical drag smoothly scrubs explode <-> plate!
      targetYaw -= dx * 0.0085;
      const explodeDelta = -dy / Math.max(170, viewHeight * 0.45);
      targetExplode = Math.max(0, Math.min(1, targetExplode + explodeDelta));
      callbacks.onExplodeChange(targetExplode);
      requestLoop();
      return;
    }

    if (e.pointerType === 'mouse') {
      const now = performance.now();
      if (now - lastPickTime > 24) {
        lastPickTime = now;
        pickAt(e.clientX, e.clientY);
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    activePointerId = null;
    canvas.style.cursor = 'grab';
    // Tapping a layer on touch highlights its quiet callout!
    if (totalDragDist < 8) {
      pickAt(e.clientX, e.clientY);
    }
  };

  const onPointerLeave = () => {
    if (activePointerId !== null) return;
    if (keyboardLayerIndex === -1) {
      hoveredLayerId = null;
      emitCallout(null);
      if (reducedMotion) requestLoop();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  // --- Visibility, Resize & Reduced Motion Observers ---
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

  // Initial sizing & first frame
  updateSize();
  renderFrame(0.016);
  requestLoop();

  return {
    setDish(dishId: DishId) {
      if (dishId === activeDishId) return;
      dishes[activeDishId].root.visible = false;
      activeDishId = dishId;
      dishes[activeDishId].root.visible = true;
      studio.broilLight.intensity = 0;
      hoveredLayerId = null;
      keyboardLayerIndex = -1;
      emitCallout(null);
      // Flattering starting hero angle for each dish
      targetYaw = dishId === 'shakshuka' ? -0.34 : -0.44;
      targetPitchOffset = 0;
      lastActionActive = !dishes[activeDishId].isActionActive();
      syncActionState();
      requestLoop();
    },
    setExplode(value: number, immediate = false) {
      targetExplode = Math.max(0, Math.min(1, value));
      if (immediate || reducedMotion) {
        explode = targetExplode;
      }
      callbacks.onExplodeChange(targetExplode);
      requestLoop();
    },
    triggerAction() {
      const dish = dishes[activeDishId];
      // Cracking eggs into the skillet naturally brings layers together into the pan
      if (activeDishId === 'shakshuka' && targetExplode > 0.15) {
        targetExplode = 0;
        if (reducedMotion) explode = 0;
        callbacks.onExplodeChange(0);
      }
      dish.triggerAction(reducedMotion);
      syncActionState();
      if (activeDishId === 'lasagna') {
        callbacks.onAnnounce(
          reducedMotion
            ? dish.isActionComplete()
              ? 'Paneer broiled golden.'
              : 'Reset to fresh shredded paneer.'
            : 'Broiling shredded paneer until blistered and golden.',
        );
      } else {
        callbacks.onAnnounce(
          reducedMotion
            ? dish.isActionComplete()
              ? 'Two poached eggs set in the rajma shakshuka.'
              : 'Reset to simmering rajma shakshuka.'
            : 'Cracking two eggs into the simmering rajma shakshuka.',
        );
      }
      requestLoop();
    },
    stepLayer(delta: number) {
      const active = getActiveLayers();
      if (active.length === 0) return;
      if (keyboardLayerIndex === -1) {
        keyboardLayerIndex = delta > 0 ? 0 : active.length - 1;
      } else {
        keyboardLayerIndex = (keyboardLayerIndex + delta + active.length) % active.length;
      }
      const layer = active[keyboardLayerIndex];
      hoveredLayerId = layer.id;
      emitCallout(layer.id);
      callbacks.onAnnounce(`${layer.name}, ${layer.tradition}.`);
      requestLoop();
    },
    rotateBy(deltaYaw: number) {
      targetYaw += deltaYaw;
      requestLoop();
    },
    getDish() {
      return activeDishId;
    },
    getExplode() {
      return targetExplode;
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
      dishes.lasagna.dispose();
      dishes.shakshuka.dispose();
      studio.dispose();
      textures.dispose();
      renderer.dispose();
    },
  };
}
