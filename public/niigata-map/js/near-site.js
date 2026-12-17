// Parameters retained for the retired in-place detail modules. The map no longer mounts them;
// neither a URL nor a saved preference can activate the old scene or review.
export const NEAR_ENABLED = false;
export const NEAR_REVIEW = false;
export const NEAR = Object.freeze({
  swap: [2.2, 4],        // camera to house, map units: the close-up form is all there nearer than the first, gone beyond the second
  closest: .3,           // the camera's distance floor at such a house (the open map stops at 2.2, areas.js ZOOM_FLOOR)
  reach: [0, 1.2],       // looking this far beyond a close-up scene's edge (near-scenes.js): the floor is `closest`, then eases back to the map's own
  lens: [.9, 2.2],       // the close-view lens (cozy-lens.js) comes on between these camera distances, only where the floor is lowered
  bloomThreshold: 1.5    // (the map's white roads and walls must not glow by day)
});
// the review's temple: free ground this far from every house, as near this shrine as it gets
export const NEAR_SITE = Object.freeze({ x: 3.7, z: 7.38, radius: 1.0, temple: { clear: .21, from: [3.548, 7.42] } });
// Legacy research callers may still report a spot or ask for the old lens weight.
// No spot registration or weighting affects the map.
export const addNearSpot = () => {};
export const nearWeight = () => 0;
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
