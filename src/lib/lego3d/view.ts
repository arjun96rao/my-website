/** Camera framing shared by the WebGL camera and the Canvas 2D projection. */
import { EXPLODE_GAP, EXPLODE_SPREAD, FOV_DEG, LIFT } from "./constants";
import type { Model } from "./model";
import type { ViewState } from "./types";

/** Room beside the base for a brick that slides out of the bottom layer. */
const SIDE_MARGIN = 0.55;

export interface Frame {
  /** Camera distance from the orbit target. */
  readonly dist: number;
  readonly targetY: number;
  /** World units per CSS pixel at the target depth. */
  readonly upp: number;
  /** Pixels the picture moves up so it sits in the free part of the stage. */
  readonly shift: number;
  readonly tanV: number;
}

/**
 * Fits the sculpture's silhouette (plus headroom for a lift and a slide-out) into the
 * free part of the stage. The fit depends on the pitch only, never on the yaw, so
 * nothing pumps while the visitor spins the model, and tilting re-frames smoothly.
 * An exploded view grows the silhouette with its own progress, so the camera backs
 * away in step with the pieces.
 */
export function frameFor(
  width: number,
  height: number,
  view: ViewState,
  model: Pick<Model, "height" | "profile" | "slabs">,
): Frame {
  const tanV = Math.tan((FOV_DEG * Math.PI) / 360);
  const tanH = tanV * (width / height);
  const free = Math.max(0.35, (height - view.insetTop - view.insetBottom) / height);
  const sp = Math.sin(view.pitch);
  const cp = Math.cos(view.pitch);
  const reach = tanV * free;
  const top = model.profile.length - 1;
  const wide = 1 + EXPLODE_SPREAD * view.spread;

  let targetY = (model.height + ((top >> 1) * EXPLODE_GAP * view.rise)) / 2;
  let fit = 0;
  for (let pass = 0; pass < 3; pass++) {
    let needTop = 0;
    let needBottom = 0;
    let needSide = 0;
    model.profile.forEach(([y, r0], i) => {
      // Two rings per slab; an exploded view lifts each slab by the gaps below it. The
      // topmost ring carries the headroom for the layers an inspection lifts.
      const slab = model.slabs[i >> 1];
      const grow = view.layerTier >= 0 && slab?.level === view.layerTier && slab.kind === "brick" ? view.layerGrow : 0;
      const r = r0 * wide + grow;
      const yy = y + (i >> 1) * EXPLODE_GAP * view.rise + (i === top ? LIFT * 1.25 : 0) - targetY;
      for (const h of [r, -r]) {
        // Screen-up offset and depth towards the camera of the ring's near / far point.
        const up = yy * cp - h * sp;
        const depth = yy * sp + h * cp;
        needTop = Math.max(needTop, up / reach + depth);
        needBottom = Math.max(needBottom, -up / reach + depth);
      }
      needSide = Math.max(needSide, (r + SIDE_MARGIN) / tanH + yy * sp);
    });
    fit = Math.max(needTop, needBottom, needSide);
    // Balance the room above and below by moving the orbit target.
    if (pass < 2) targetY += ((needTop - needBottom) * reach) / (2 * Math.max(cp, 0.3));
  }
  const dist = (fit * 1.02 + 0.3) / view.zoom;
  return {
    dist,
    targetY: targetY + view.pan,
    upp: (2 * dist * tanV) / height,
    shift: (view.insetBottom - view.insetTop) / 2,
    tanV,
  };
}

/** How far the orbit target may leave the centre at a given zoom. */
export function maxPan(zoom: number, modelHeight: number): number {
  return zoom <= 1 ? 0 : (modelHeight / 2) * (1 - 1 / zoom);
}
