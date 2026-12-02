// Area packs: a few places worth a closer look get a hand-made, finer neighbourhood (js/areas/<id>.js).
// Zooming toward one is a single continuous movement, nothing switches:
//   · one value z (0 far … 1 close) follows the camera's distance to each fixed area
//   · the place's model is the close-up's landmark: it stands on its real spot (data/areas.json `anchor`) and
//     coming closer only brings it down in place toward real size (spotmodels.js) — on screen it keeps growing,
//     nothing slides or turns — so the landmark you saw from afar is the very thing you arrive at
//   · the rest of the neighbourhood is sorted into rings around it; each ring appears when z reaches it,
//     nearest first, and fades in over a moment (fade.js) — so stopping halfway never leaves anything half-drawn
// A pack is fetched and built only when you come near. Which packs exist: data/areas.json
//   id · spot (the place it belongs to) · lonlat (middle) · radius (map units) · loadWithin (camera distance)
//   far / near: camera distances where z starts and reaches 1
//   unit: the place's model's scale once it is down to size (at the closest zoom); anchor: where it stands, and its turn
//   finished: the close-up is polished enough to be looked at closely; only inside a finished one may the camera come
//     nearer than ZOOM_FLOOR — elsewhere the map stops where it still looks good (zoomFloor)
import * as THREE from 'three';
import { cozyZoomFloor } from './cozy-pilot-policy.js';
import { nearZoomFloor } from './near-site.js';
import { P, SURF, camera, controls } from './scene.js';
import { D } from './data.js';
import { addAreaPlaces } from './labels.js';
import { setFade, riseFromGround } from './fade.js';
import { S } from './state.js';
import { FADE, toward, stagedEntry, stageStep } from './motion-law.js';
import { heightAt, heightAtXZ } from './relief.js';
import { areaDistance, areaProgress, areaRingOpacity } from './areas/visibility.js';

const AREAS = [], smooth = THREE.MathUtils.smoothstep;
export function initAreas() {
  (D.areas || []).forEach(a => {
    const [x, z] = P(...a.lonlat), y = SURF + heightAt(...a.lonlat);
    AREAS.push({ far: 20, near: 9, ...a, x, y, z, zoom: 0, distance: Infinity, state: 'idle', g: null });
  });
}

// Read-only diagnostics for rendering checks; no scene objects escape the pack.
export const areaStates = () => AREAS.map(a => ({ id: a.id, state: a.state, zoom: a.zoom,
  distance: a.distance, rings: (a.rings || []).map(r => ({ index: r.i, opacity: r.k, target: r.to })) }));

// The closest the camera may come where it is looking: ZOOM_FLOOR on the open map (as near as the map is still
// fine to look at), CLOSE_FLOOR inside a finished close-up (it eases between the two at the close-up's edge).
// ZOOM_FLOOR is as near as the middle-distance house (mid-houses.js) holds: where, inside a close-up scene, it has
// wholly given way to the piece-built house (near-site.js NEAR.swap[0]). There a two-storey house stands about 45
// pixels tall in a window 900 high, a window of it 6, a roof tile's roll 2 and a post 1: all it draws still shows,
// and no flat face is yet large enough to look flat.
const ZOOM_FLOOR = 2.2, CLOSE_FLOOR = 1.2;
// dense places where the map itself may come closer than ZOOM_FLOOR (no close-up: the same map drawing; none is
// nearer than ZOOM_FLOOR now),
// [lon, lat, radius in map units, closest]. Niigata's centre: station, Bandai, Furumachi (models-v2 trial, user 11-05)
const ZOOM_ZONES = [[139.05, 37.918, 1.4, 6]];
export function zoomFloor() {
  const cx = controls.target.x, cz = controls.target.z;
  let f = ZOOM_FLOOR;
  ZOOM_ZONES.forEach(([lon, lat, r, c]) => { const [x, z] = P(lon, lat); f = Math.min(f, THREE.MathUtils.lerp(c, ZOOM_FLOOR, smooth(Math.hypot(x - cx, z - cz), r, r + 1.5))); });
  AREAS.forEach(a => { if (a.finished) f = Math.min(f, THREE.MathUtils.lerp(a.closest ?? CLOSE_FLOOR, ZOOM_FLOOR, smooth(Math.hypot(a.x - cx, a.z - cz), a.radius, a.radius + 1.5))); });
  // (and at a house that has a close-up form the camera may come right up to it: near-site.js)
  return nearZoomFloor(cx, cz, cozyZoomFloor(cx, cz, f));
}

export function updateAreas(dt, zoom = 0) {
  AREAS.forEach(a => {
    // near enough and zoomed in enough: the place's own model follows the zoom level (spotmodels.js)
    a.distance = Math.max(areaDistance(a, camera.position), zoom - a.radius);
    if (a.state === 'idle' && a.distance < Math.min(a.loadWithin, a.far + 12)) {
      a.state = 'loading';
      import(`./areas/${a.id}.js`).then(mod => {
        a.anim = mod.animate; a.places = mod.places; a.g = mod.build(a); a.l3 = -1;
        // (each ring rises out of the ground once and stands; motion-law.js STAGE_ENTRY)
        a.staged = stagedEntry(a.spot); if (a.staged) a.rings.forEach(r => { r.entry = {}; riseFromGround(r.g, (x, z) => SURF + heightAtXZ(x, z)); });
        a.rings.forEach(r => setFade(r.g, 0));
        addAreaPlaces(a); a.state = 'ready';
      })
        .catch(e => { console.error('area pack', a.id, e); a.state = 'failed'; });
    }
    if (a.state !== 'ready') return;
    const z = a.zoom = areaProgress(a, a.distance, a.finished ? a.closest ?? CLOSE_FLOOR : ZOOM_FLOOR);
    // Independent, overlapping fades keep two nearby packs coherent while panning.
    a.g.visible = a.rings.some(r => r.k > 0) || z > .17;
    if (a.anim && a.g.visible) a.anim(S.lastT ?? 0);
    // the hole the place's own model cuts while it is still bigger than life (kit.js, fade.js)
    if (a.hole && a.g.visible) { const m = a.landmark.m; a.hole.uHoleInv.value.copy(m.matrixWorld).invert(); a.hole.uHoleK.value = m.scale.x; }
    a.rings.forEach(r => {
      r.to = areaRingOpacity(z, r.i, a.rings.length);
      if (a.staged) { const k = stageStep(r.entry, r.to, dt); if (k !== r.k) setFade(r.g, r.k = k); return; }
      if (r.k === r.to) return;
      r.k = toward(r.k, r.to, dt, FADE);
      setFade(r.g, r.k);
    });
  });
}
