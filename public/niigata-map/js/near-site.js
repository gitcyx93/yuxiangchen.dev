// Close-up houses: the numbers. Farmhouses, temples, shrines and apartment blocks have a close-up form
// (near-models.js); each one changes to it as the camera comes near that house (near-houses.js, fade.js), but only
// inside a registered close-up scene (near-scenes.js): elsewhere the map keeps its middle-distance drawing. ?near=off leaves the map as it was. ?review=near adds a panel that carries the camera to each kind, and a
// temple in Nagaoka (the map has none there) so all four stand together.
// No scene or DOM state: houses.js, areas.js and near-houses.js read from here.
import { PLACE_SCENES, SWITCH_SCENES, SWITCH_STATE, sceneDistance } from './near-scenes.js';
import { streetModeEnabled } from './street-mode.js';
const query = new URLSearchParams(globalThis.location?.search || '');
export const NEAR_ENABLED = query.get('near') !== 'off';
export const NEAR_REVIEW = NEAR_ENABLED && query.get('review') === 'near';
export const NEAR = Object.freeze({
  swap: [2.2, 4],        // camera to house, map units: the close-up form is all there nearer than the first, gone beyond the second
  closest: .3,           // the camera's distance floor at such a house (the open map stops at 2.2, areas.js ZOOM_FLOOR)
  reach: [0, 1.2],       // looking this far beyond a close-up scene's edge (near-scenes.js): the floor is `closest`, then eases back to the map's own
  lens: [.9, 2.2],       // the close-view lens (cozy-lens.js) comes on between these camera distances, only where the floor is lowered
  bloomThreshold: 1.5    // (the map's white roads and walls must not glow by day)
});
// the review's temple: free ground this far from every house, as near this shrine as it gets
export const NEAR_SITE = Object.freeze({ x: 3.7, z: 7.38, radius: 1.0, temple: { clear: .21, from: [3.548, 7.42] } });
const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// (where the houses with a close-up form stand: near-houses.js reports them; kept for reviews)
const spots = [];
export const addNearSpot = (x, z) => { spots.push(x, z); };
// 1 inside a close-up scene, easing to 0 by NEAR.reach beyond its edge (the camera's floor, the lens)
// (a switch scene, scene-switch.js, counts only inside its own edge and feather: outside it the map has no close-up form)
const placeWeight = (x, z) => { let w = 0; for (const s of PLACE_SCENES) if (s.enabled) w = Math.max(w, 1 - smooth(sceneDistance(s, x, z), NEAR.reach[0], NEAR.reach[1])); return w; };
export const switchWeight = (x, z) => { if (!streetModeEnabled()) return 0; let w = 0; for (const s of SWITCH_SCENES) w = Math.max(w, 1 - smooth(sceneDistance(s, x, z), 0, s.feather)); return w; };
export function nearWeight(x, z) { return NEAR_ENABLED ? Math.max(placeWeight(x, z), switchWeight(x, z)) : placeWeight(x, z); }
// in a switch scene the floor is the one scene-switch.js asks for: just nearer than where the scene takes over while
// the map is shown, the scene's own nearest once inside it
export function nearZoomFloor(x, z, baseline, enabled = NEAR_ENABLED) {
  if (!enabled) return baseline;
  const f = Math.min(baseline, baseline + (NEAR.closest - baseline) * placeWeight(x, z)), w = switchWeight(x, z);
  return w > 0 ? Math.min(f, f + (SWITCH_STATE.floor - f) * w) : f;
}
// The free camera (camera.js: nearest FREE_CAMERA_LIMITS.minDistance everywhere) at a switch scene. Without this it went
// straight down to the map's bare ground there, a dark blank picture at night (user 11-19): the scene was not built yet,
// or the street mode was off. So over a switch scene it comes no nearer than where the scene takes over, until the scene
// is shown (then the scene's own nearest); with the street mode off it stays at that distance.
export function sceneGate(x, z, floor) {
  let w = 0, enter = 0; for (const s of SWITCH_SCENES) { const k = 1 - smooth(sceneDistance(s, x, z), 0, s.feather); if (k > w) { w = k; enter = s.enter; } }
  if (w <= 0) return floor;
  const to = streetModeEnabled() ? SWITCH_STATE.floor : enter * 1.02;
  return floor + (to - floor) * w;
}
export function nearTemple(items) {
  const { clear, from } = NEAR_SITE.temple, near = items.filter(it => Math.hypot(it.x - NEAR_SITE.x, it.z - NEAR_SITE.z) < NEAR_SITE.radius + .5);
  let best = null;
  for (let x = NEAR_SITE.x - .7; x <= NEAR_SITE.x + .7; x += .02) for (let z = NEAR_SITE.z - .7; z <= NEAR_SITE.z + .7; z += .02) {
    let room = 9, next = null; for (const it of near) { const d = Math.hypot(it.x - x, it.z - z); if (d < room) { room = d; next = it; } }
    if (room < clear || !next) continue;
    const d = Math.hypot(x - from[0], z - from[1]); if (!best || d < best.d) best = { d, x, z, next };
  }
  return best && { type: 'temple', x: best.x, z: best.z, y: best.next.y, a: best.next.a, roof: 'slate', r: .12, trial: true };
}
