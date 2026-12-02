// Names and two small models in the Aizu basin (user 11-13; data/beyond-aizu.json from tools/build_beyond_aizu.py).
// The basin itself is drawn like Niigata (world.js AIZU); this adds what the guests look for there: the town names, the
// castle, and the hot spring's name.
import * as THREE from 'three';
import { scene, P, SURF } from './scene.js';
import { heightAt } from './relief.js';
import { D } from './data.js';
import { M, box, cyl, add, disc, house } from './spotmodels.js';

const models = [];
export const LOCAL_LABELS = [];

// a small white keep with the red-tiled roofs Tsuruga Castle is known for, on its stone base inside the moat
function castle(g) {
  add(g, new THREE.RingGeometry(.9, 1.1, 32), M(0x4aa8dc), 0, .03, 0).rotation.x = -Math.PI / 2;
  box(g, .8, .2, .7, M(0x9a9488));
  let y = .2;
  [[.62, .54, .26], [.5, .42, .22], [.38, .32, .2], [.28, .24, .18]].forEach(([w, d, h]) => {
    box(g, w, h, d, M(0xf6f1e7), 0, y, 0); y += h;
    const r = add(g, new THREE.ConeGeometry(.72, .14, 4), M(0xa8483a), 0, y + .07, 0); r.rotation.y = Math.PI / 4; r.scale.set(w * 1.3, 1, d * 1.3); y += .08;
  });
  return y;
}
const BUILD = { castle }; // the hot spring is a name only: places to stay are shown as icons (user 11-13)

export function buildLocalBeyond() {
  const A = D['beyond-aizu']; if (!A?.places) return;
  for (const p of A.places) {
    const [x, z] = P(...p.lonlat), ground = SURF + Math.max(0, heightAt(...p.lonlat));
    let h = .3;
    if (BUILD[p.kind]) {
      const g = new THREE.Group(); g.position.set(x, ground, z); h = BUILD[p.kind](g);
      g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      scene.add(g); models.push({ g, h, id: p.id });
    }
    LOCAL_LABELS.push({ name: p.name, kind: p.kind, pos: new THREE.Vector3(x, ground + h * .6 + .3, z) });
  }
}
// far away the two models are drawn bigger, like the places on the map (spotmodels.js), and come down to size near
export function updateLocalBeyond(dist) {
  const k = Math.round(.6 * THREE.MathUtils.clamp(dist / 45, .3, 1.1) * 1000) / 1000; // small beside the trip's own models
  if (k === models.k) return; models.k = k; // only when the zoom has moved it
  models.forEach(m => m.g.scale.setScalar(k));
}
// the model drawn for a place of the basin, if any (trip-mode.js uses it for the place's picture)
export const localModelOf = id => models.find(m => m.id === id)?.g || null;
