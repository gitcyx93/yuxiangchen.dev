// The windows of the parts in part-houses.js, and what stands behind a shop's glass: the art lab's own materials
// (assets/core/pane.js) under the map's light (own-windows.js). The native house layer draws painted walls only (a
// vertex there has no window number, and it has one fixed shader), so these stay Three's own draws beside it; they
// change with their walls, house by house and pixel by pixel, by the same rule (mid-swap.js).
import { paneMaterial, shopInsideMaterial } from './assets/core/pane.js';
import { MAP_PANES } from './own-windows.js';
import { MID_SWAP, FINE_REACH, FINE_SPAN } from './mid-swap.js';
import { markKind } from './show-law.js';
import { renderer } from './scene.js';
import { NATIVE_MAP_REQUESTED } from './native-map/registry.js';
import { cameraPosition, distance, dot, floor, float, fract, sin, smoothstep, vec2 } from 'three/tsl';

// How much of a house's near form shows, from where it stands (houses.js MID_VERTEX, native-map/shaders.js: the same lot;
// pane-nodes.js leaves out the pixels, by the same grain)
function midShown(at) {
  const foot = at.element(3).xyz, lot = fract(sin(dot(floor(foot.xz.mul(997)), vec2(27.17, 61.43))).mul(43758.5453)).mul(.7).add(.15);
  return smoothstep(lot.sub(.1), lot.add(.1), float(1).sub(smoothstep(MID_SWAP[0], MID_SWAP[1], distance(cameraPosition, foot))));
}
// Between the two near levels of one part (mid-swap.js FINE_PIXELS). The finer one shows as much as fineShown says; the
// plainer one leaves out those same pixels, which pane-nodes.js is told by a number below nought.
function fineShown(at) {
  const reach = at.element(0).xyz.length().mul(FINE_REACH);
  return float(1).sub(smoothstep(FINE_SPAN[0], FINE_SPAN[1], distance(cameraPosition, at.element(3).xyz).div(reach)));
}
const plainShown = at => { const fine = fineShown(at); return fine.greaterThan(0).select(fine.negate(), midShown(at)); };
const SHOWN = { mid: midShown, plain: plainShown, fine: fineShown };
// whether the walls round the glass are the native layer's (details.js registerNativeHouse; fade.js nativeWalls)
export const glassRules = () => ({ nativeWalls: NATIVE_MAP_REQUESTED && !!renderer.isWebGPURenderer && !!renderer.backend?.isWebGPUBackend });
const made = {};
// midSwap: houses.js's own patch, for the WebGL renderer; level: mid (a part with one near level), plain, fine
export function partPaneMaterials(midSwap, level = 'mid') {
  if (made[level]) return made[level];
  const ready = m => {
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey, before = m.onBeforeRender, clone = m.clone;
    m.onBeforeCompile = (sh, renderer) => { sh.paneShown = SHOWN[level]; compile(sh, renderer); midSwap(sh, 1); };
    m.customProgramCacheKey = () => key() + '-' + level;
    // (fade.js draws a copy, and a copy leaves out what the pane reads before each draw: the picture's size)
    m.clone = function () { const c = clone.call(this); c.onBeforeRender = (...a) => { before(...a); c.uniformsNeedUpdate = true; }; return c; };
    m.userData.cityViewRole = 'house'; markKind(m, 'house'); return m;
  };
  return made[level] = { panes: ready(paneMaterial({ panes: MAP_PANES })), inside: ready(shopInsideMaterial({ panes: MAP_PANES })) };
}
