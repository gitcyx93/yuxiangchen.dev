// From far away much of the map is too small to see, yet every part of it was still handed to the graphics card
// (user 11-12). main.js names each part as it is built (nameLayer); a part that does not show from a distance is
// then left out of both the picture and the shadow pass beyond that distance.
// The distances are not judged by eye: tools/layer-audit.cjs draws the map with and without each part and counts
// the pixels that differ. A part is dropped only where that count is nothing a viewer could see (FAR below, with
// the measured figures in docs/map-rules.md). Run the audit again after changing what a part looks like from afar.
// Dropping uses Three's render layers, not .visible: the parts keep managing their own visibility untouched.
// Own only the ordinary camera's channel. Other channels belong to tools such as only('tree').
const defaultLayers = new WeakMap();
const castShadows = new WeakMap(), registered = new WeakSet();
const parts = new Map(); // name → { objects, shown, shadows }
const drawn = o => o.isMesh || o.isLine || o.isPoints || o.isSprite;
const partOf = name => parts.get(name) || parts.set(name, { objects: [], shown: true, shadows: true }).get(name);
function showObject(o, on) {
  if (on) {
    const wasOn = defaultLayers.get(o);
    if (wasOn !== undefined) { o.layers[wasOn ? 'enable' : 'disable'](0); defaultLayers.delete(o); }
  } else {
    if (!defaultLayers.has(o)) defaultLayers.set(o, !!(o.layers.mask & 1));
    o.layers.disable(0);
  }
}
function shadowObject(o, on) {
  if (on) {
    if (castShadows.has(o)) { o.castShadow = castShadows.get(o); castShadows.delete(o); }
  } else {
    if (!castShadows.has(o)) castShadows.set(o, o.castShadow);
    o.castShadow = false;
  }
}
export function nameLayer(root, name) {
  partOf(name);
  root.traverse(o => {
    o.userData.layer ||= o === root || o.parent?.isScene ? name : o.parent?.userData.layer || name;
    if (!drawn(o) || registered.has(o)) return;
    const part = partOf(o.userData.layer);
    registered.add(o); part.objects.push(o);
    showObject(o, part.shown); shadowObject(o, part.shadows);
  });
}
export const layerNames = () => [...parts.keys()];
export function showLayer(name, on) {
  const part = parts.get(name); if (!part || part.shown === on) return;
  part.shown = on;
  for (const o of part.objects) showObject(o, on);
}
// Shadows only: the part is still drawn. Its own code may change castShadow meanwhile, so that value is put aside
// while this holds it off and is only used for parts listed in FAR_SHADOWS, whose code leaves it alone.
export function shadowLayer(name, on) {
  const part = parts.get(name); if (!part || part.shadows === on) return;
  part.shadows = on;
  for (const o of part.objects) shadowObject(o, on);
}
// [beyond this camera distance the part is not drawn, and it returns inside this one]. The standard (ours, 11-12):
// a part is left out where taking it away changes at most 0.15 % of the screen. Measured at 1920 × 1080, autumn:
//   houses  0.81 % at 60 · 0.11 % at 80 · 0.08 % at 86      (402 draw calls, 606 thousand triangles)
//   pines   0.09 % at 60 · 0.02 % at 80                      (17 calls, 127 thousand triangles)
//   traffic 0.21 % at 80 · 0.13 % at 120 · 0.06 % at 170     (246 calls)
//   forest  0.49 % at 86 · 0.21 % at 120 · 0.10 % at 170     (1226 calls, 1.8 million triangles)
export const FAR = Object.freeze({ houses: [80, 76], pines: [62, 58], traffic: [120, 112], forest: [150, 140] });
// The same standard for shadows alone. The forest's change 0.01 % at 40 · 0.03 % at 50 · 0.06 % at 60 · 0.08 % at
// 86 and 120 · 0.04 % at 170, for 613 draw calls in the shadow pass.
export const FAR_SHADOWS = Object.freeze({ forest: [40, 36] });
// Whole-layer culling is only for ordinary overviews, not arbitrary free-camera views.
// Low angles may have close foreground even when the target is far away; narrower lenses and taller windows
// enlarge things on screen. Keep the original per-object rules (and shadows) in those views and in tool isolation.
// The .8 limit includes the existing home view (about .786); the audit uses .75 or .3, at 32 degrees / 1080 high.
export function updateFarLayers(dist, { polarAngle, fov, viewportHeight, cameraMask } = {}) {
  if (!(polarAngle >= 0 && polarAngle <= .8 && fov >= 32 && fov <= 120 &&
    viewportHeight > 0 && viewportHeight <= 1080 && cameraMask === 1 && Number.isFinite(dist))) dist = 0;
  // The part's own state is the memory between frames, including a tool's manual changes.
  for (const name in FAR) {
    const part = parts.get(name); if (!part) continue;
    if (part.shown ? dist > FAR[name][0] : dist < FAR[name][1]) showLayer(name, !part.shown);
  }
  for (const name in FAR_SHADOWS) {
    const part = parts.get(name); if (!part) continue;
    if (part.shadows ? dist > FAR_SHADOWS[name][0] : dist < FAR_SHADOWS[name][1]) shadowLayer(name, !part.shadows);
  }
}
