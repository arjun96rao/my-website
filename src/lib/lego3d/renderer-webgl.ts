/**
 * WebGL host: a three.js WebGLRenderer around the sculpture scene (`scene-webgl.ts`).
 * It takes the scene factory as an argument rather than importing it, so three's
 * renderer and the scene ship as two parallel chunks instead of one large one.
 */
import { WebGLRenderer } from "three/src/renderers/WebGLRenderer.js";
import { PITCH_MAX, PITCH_MIN } from "./constants";
import type { Model } from "./model";
import type { CoreState } from "./physics";
import type { SceneFactory } from "./scene-webgl";
import type { HeroRenderer, Palette, ViewState } from "./types";

export function createWebGLRenderer(
  model: Model,
  state: CoreState,
  palette: Palette,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  smallAtlas: boolean,
  createScene: SceneFactory,
): HeroRenderer {
  // No preserved drawing buffer: on tile-based mobile GPUs it costs a full copy of
  // every frame. The controller repaints one frame when the tab or page comes back.
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true, depth: false, stencil: false });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = false;
  // The scene lists its draws back to front itself (see `sort.ts`): keep that order.
  renderer.sortObjects = false;

  const stage = createScene(model, state, palette, {
    maxTextureSize: renderer.capabilities.maxTextureSize,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    smallAtlas,
  });
  const info = { calls: 0, triangles: 0 };

  return {
    kind: "webgl",
    pitchRange: [PITCH_MIN, PITCH_MAX],
    canvas,
    info,
    meta: stage.meta,
    resize(width: number, height: number, dpr: number) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      stage.setSize(width, height, dpr);
    },
    render(view: ViewState) {
      stage.update(view);
      renderer.render(stage.scene, stage.camera);
      info.calls = renderer.info.render.calls;
      info.triangles = renderer.info.render.triangles;
    },
    rayAt: stage.rayAt,
    project: stage.project,
    repaintLabels: stage.repaintLabels,
    destroy() {
      stage.dispose();
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // The context is already gone.
      }
      canvas.remove();
    },
  };
}
