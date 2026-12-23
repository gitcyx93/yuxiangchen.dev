import { ShadowNode } from 'three/webgpu';
import { CloudShadowCache, cloudDepth } from './cloud-shadow-cache.js';
import { CELL, SUN_COARSE, buildCoarse, coarseReach, coarseTexture } from './sun-coarse.js';
import { SUN_SOFT, buildSoftSun } from './sun-soft.js';
import { positionWorld } from 'three/tsl';
import { cloudSunlightAt } from './cloud-shade-node.js';

// The clouds' drifting shade (cloud-shade.js): the one WGSL function the native land and houses read, multiplied into
// what this node gives the sun, so it takes the sunlight and not the sky's. WebGL is frozen (docs/art-baseline) and
// cannot compile WGSL: there the shade is left out.

// Three r186's native ShadowNode consumes (camera, frameId) on the first
// update. Renderer.shadowMap.autoUpdate=false only suppresses the WebGL
// renderer. The deliberately *unshadowed* map backdrop must not replace the
// shared depth or claim this frame before the illuminated street draws.
let backdropDepth=0;
export function withStreetBackdrop(renderer, draw) {
  if(!renderer.backend?.isWebGPUBackend)return draw();
  backdropDepth++;
  try{return draw();}finally{backdropDepth--;}
}
const overlaps = (a, b) => !a || (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]);
export class MapSunShadow extends ShadowNode {
  // (after the material's own receivedShadowNode: the land lets the hills' cast shadows go from afar, map-surface-nodes.js,
  // and the clouds' shade must not go with them)
  setup(builder) {
    const shadow = super.setup(builder);
    return shadow && builder.renderer?.backend?.isWebGPUBackend ? shadow.mul(cloudSunlightAt(positionWorld.xz)) : shadow;
  }
  updateBefore(frame) {
    if(backdropDepth && this.shadow.intensity===0)return; // RENDER-scoped; next view gets its own update opportunity
    const sh = this.shadow;
    if (!this.spotOverlay || frame.scene !== this.overlayScene || frame.camera !== this.overlayView ||
        frame.renderer._isPreCompiling || this._cameraFrameId.get(frame.camera) === frame.frameId) {
      return super.updateBefore(frame);
    }
    // None of the landmarks changed, nor the static map: the depth composed last time stands.
    if (!this.spotsMoved && !sh.needsUpdate && !sh.autoUpdate) return;
    // Landmarks alone, each change placed (scene.js updateSpotShadows): only that part of the saved map is put back.
    this.restoreRect = !this.spotRectFull ? this.spotRect : null;
    this.spotsMoved = false; this.spotRect = null; this.spotRectFull = false;
    // Only request the overlay here, after scene.onBeforeRender has audited
    // all static invalidations. Use Three's usual frame guard and state setup.
    this.restoreCloudDepth = !sh.autoUpdate && !sh.needsUpdate;
    sh.needsUpdate = true;
    this.overlay = true;
    try { return super.updateBefore(frame); }
    finally { this.overlay = null; }
  }
  // Whatever was drawn into the depth map (all of it, or the part put back round a landmark), the coarse map
  // (sun-coarse.js) follows at once, after the overlay, before the frame's main pass reads either.
  renderShadow(frame) {
    const part = this.drawShadow(frame), sh = this.shadow, r = frame.renderer;
    const depth = sh.map?.depthTexture;
    // the averaged depth the sky's share is read from (sun-soft.js), in the same way
    this.softOf = buildSoftSun(r, depth, part && this.softOf === depth ? part : null, 2 * sh.camera.right) ? depth : null;
    // (built whatever the look: the native map's receivers read it too)
    if (!SUN_COARSE.on) return;
    coarseTexture(sh.mapSize.x);
    // (a part only onto a coarse map already built for this very depth texture, else all of it)
    const whole = part === undefined || part === null || this.coarseOf !== depth;
    const k = coarseReach(2 * sh.camera.right, sh.mapSize.x);
    this.coarseOf = buildCoarse(r, depth, whole ? null : part, k) ? depth : null;
    SUN_COARSE.built = !!this.coarseOf; SUN_COARSE.k = k;
    SUN_COARSE.cell.value = this.coarseOf ? CELL : 0; SUN_COARSE.side.value = Math.ceil(sh.mapSize.x / CELL);
  }
  // (returns the depth texels redrawn: [x0, y0, x1, y1), or null for the whole map)
  drawShadow(frame) {
    const sh = this.shadow, r = frame.renderer;
    if (!this.overlay || !cloudDepth(r, sh)) {
      this.cloudCache?.release();
      super.renderShadow(frame);
      return null;
    }
    const cache = this.cloudCache ??= new CloudShadowCache();
    const spots = [];
    this.spotRoots?.forEach(root => {
      if (root.visible && root.parent === frame.scene) spots.push(root);
    });
    // Only the part around what moved when that is known and can be drawn back, else the whole saved map.
    const part = this.restoreCloudDepth && this.restoreRect && cache.restoreRect(r.backend.device, sh, cloudDepth(r, sh), this.restoreRect)
      ? this.restoreRect : null;
    let drawn = spots, whole = !part;
    if (!part && (!this.restoreCloudDepth || !cache.copy(r.backend.device, sh, cloudDepth(r, sh), true))) {
      // A group's own castShadow flag does not suppress its children.
      for (const root of spots) root.visible = false;
      try { super.renderShadow(frame); }
      finally {
        for (const root of spots) root.visible = true;
      }
      const depth = cloudDepth(r, sh);
      if (!depth) { super.renderShadow(frame); return null; }
      cache.copy(r.backend.device, sh, depth, false);
    } else if (part) {
      // Outside the part every landmark is still drawn where it was; only what reaches into it is drawn again.
      drawn = spots.filter(root => !this.spotLightRect || overlaps(this.spotLightRect(root), part));
    }
    if (drawn.length) cache.draw(frame, sh, drawn);
    this.spotsDrawn?.(whole ? null : new Set(drawn));
    return part;
  }
}
