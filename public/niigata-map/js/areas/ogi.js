// Ogi port, up close: the tub-boat cove and pier in the inner harbour (the place's own model comes down to size here),
// the breakwater with fishing boats, the town on its little headland, the car-ferry terminal on the east side
// with the ferry from Naoetsu, and Kisaki shrine above the town. Real places, roughly placed and sized for the eye.
import * as THREE from 'three';
import { rnd } from '../scene.js';
import { M, box, cyl, house } from '../spotmodels.js';
import { kit } from './kit.js';

export const places = [
  { name: { zh: '小木港', en: 'Ogi Port', ja: '小木港' }, lonlat: [138.2895, 37.8162], h: .3 },
  { name: { zh: '木崎神社', en: 'Kizaki Shrine', ja: '木崎神社' }, lonlat: [138.2830, 37.8180], h: .25 },
  { name: { zh: '小木町', en: 'Ogi Town', ja: '小木町' }, lonlat: [138.2810, 37.8150], h: .2 }
];
const WOODD = 0x5b3e2b, ROOF = 0x3d4650, STONE = 0x9a948a, ROAD = 0xd9d2c3;

export function build(a) {
  const { at, land, R, trees, finish } = kit(a, [138.2755, 37.8128], 1.3);
  const F = 1.45, put = (lon, lat) => { const [x, z] = at(lon, lat); const h = new THREE.Group(); h.position.set(x, 0, z); h.scale.setScalar(F); R(x, z).add(h); return h; };
  // a ticket hut on the shore just past the tub-boat pier (the cove itself is the place's model)
  const [cx, cz] = at(...a.anchor.lonlat);
  if (land(cx - .2, cz)) house(R(cx - .2, cz), { w: .05, d: .04, h: .03, wall: 0xe9dcc4, roof: 0x8a3b2e, rh: .02, x: cx - .2, z: cz, ry: .6 }).scale.setScalar(F);
  // breakwater and moored fishing boats along the inner harbour
  for (let i = 0; i < 6; i++) { const p = put(138.2738 + i * .0005, 37.8105 - i * .0002); box(p, .05, .02, .02, M(STONE), 0, -.01, 0); }
  [[138.2745, 37.8117], [138.2758, 37.8112]].forEach(([lo, la], i) => { const b = put(lo, la); box(b, .022, .01, .06, M(0xffffff), 0, -.004, 0).rotation.y = .4 + i; box(b, .012, .012, .016, M(0x2b8fd6), 0, .006, 0); });
  // the car-ferry terminal and the ferry alongside
  const t = put(138.2878, 37.8170); box(t, .14, .05, .07, M(0xf4f6f7), 0, 0, 0); box(t, .145, .008, .075, M(0x2b8fd6), 0, .05, 0);
  const f = put(138.2905, 37.8160); f.rotation.y = .3;
  box(f, .05, .03, .2, M(0xffffff), 0, -.01, 0); box(f, .052, .012, .2, M(0x2b6cb0), 0, .012, 0); box(f, .04, .03, .08, M(0xffffff), 0, .024, -.03); cyl(f, .008, .01, .03, M(0xff5a5f), 0, .054, -.04, 6);
  // Kisaki shrine: a red torii and a small hall
  const s = put(138.2830, 37.8180); [-.015, .015].forEach(x => cyl(s, .003, .003, .035, M(0xe0383b), x, 0, .04, 5)); box(s, .042, .005, .006, M(0xe0383b), 0, .035, .04);
  house(s, { w: .05, d: .04, h: .025, wall: 0xf2ede4, roof: ROOF, rh: .03, z: -.01 });
  // the town: houses on the headland, a road along the shore
  for (let lat = 37.8105; lat < 37.8215; lat += .0012) for (let lon = 138.2770; lon < 138.2890; lon += .0014) {
    const [x, z] = at(lon + (rnd() - .5) * .0006, lat + (rnd() - .5) * .0005);
    if (!land(x, z) || !land(x + .03, z) || !land(x - .03, z) || rnd() < .25 || Math.hypot(...[x, z].map((v, i) => v - at(138.2830, 37.8180)[i])) < .06) continue;
    house(R(x, z), { w: .035 + rnd() * .012, d: .03 + rnd() * .01, h: .024 + rnd() * .01, wall: rnd() < .45 ? WOODD : [0xf3ead8, 0xe9dcc4][rnd() * 2 | 0], roof: [ROOF, 0x8a3b2e, 0x4a5a6a, 0x6b6f75][rnd() * 4 | 0], rh: .018, x, z, ry: (rnd() - .5) * .3 }).scale.setScalar(F);
  }
  for (let lon = 138.2765; lon < 138.2895; lon += .0012) { const [x, z] = at(lon, 37.8148 + Math.sin(lon * 900) * .0006); if (land(x, z)) box(R(x, z), .06, .004, .025, M(ROAD), x, .002, z); }
  // pines along the shore, mixed woods on the hills behind
  for (let i = 0; i < 140; i++) {
    const lon = 138.268 + rnd() * .03, lat = 37.808 + rnd() * .022, [x, z] = at(lon, lat); if (!land(x, z)) continue;
    const coast = !land(x - .04, z) || !land(x + .04, z) || !land(x, z + .04);
    if (lat < 37.8195 && lon > 138.2765 && !coast) continue; // the town is roofs
    trees.push([coast ? 'pine' : rnd() < .5 ? 'cedar' : 'broad', x, -.01, z, .55 + rnd() * .3]);
  }
  return finish(places);
}
