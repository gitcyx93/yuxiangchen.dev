// Shukunegi, up close: the shipwrights' village packed into a narrow valley — dark wooden houses along stone lanes
// and a stream, the "triangle house" by the little port (the place's own model comes down to size here), Shokoji temple at
// the top of the valley, and cedar woods on the slopes either side. Roughly placed and sized for the eye.
import * as THREE from 'three';
import { rnd } from '../scene.js';
import { M, box, house } from '../spotmodels.js';
import { modelRiverMat } from '../world.js';
import { kit } from './kit.js';
import { hasFineSight } from '../sight-fine.js';

export const places = [
  { name: { zh: '三角家', en: 'Sankaku-ya House', ja: '三角家' }, lonlat: [138.2566, 37.8098], h: .22 },
  { name: { zh: '称光寺', en: 'Shokoji Temple', ja: '称光寺' }, lonlat: [138.2575, 37.8138], h: .25 },
  { name: { zh: '宿根木港', en: 'Shukunegi Port', ja: '宿根木港' }, lonlat: [138.2570, 37.8045], h: .15 }
];
const WOODD = 0x5b3e2b, ROOF = 0x3d4650, STONE = 0xa39d92;

export function build(a) {
  const { at, land, R, trees, finish } = kit(a, [138.2570, 37.8100], .9);
  const F = 1.45;
  // the stream down the middle of the valley, and stone lanes beside it
  for (let lat = 37.8052; lat < 37.8135; lat += .0008) {
    const [x, z] = at(138.2571 + Math.sin(lat * 3000) * .0002, lat); if (!land(x, z)) continue;
    box(R(x, z), .012, .004, .03, modelRiverMat, x, .002, z); box(R(x, z), .02, .003, .03, M(STONE), x + .022, .0015, z);
  }
  // The fine street already includes both sides of the fork. Keep the old infill only in the fallback.
  if (!hasFineSight('shukunegi')) for (let lat = 37.8058; lat < 37.8130; lat += .0007) for (let lon = 138.2548; lon < 138.2596; lon += .0008) {
    const [x, z] = at(lon + (rnd() - .5) * .0003, lat + (rnd() - .5) * .0002);
    const [sx] = at(138.2571, lat);
    if (!land(x, z) || Math.abs(x - sx) < .02 || Math.abs(x - sx) > .075 + (lat - 37.8058) * 6 || rnd() < .15) continue;
    house(R(x, z), { w: .032, d: .028, h: .03, wall: rnd() < .85 ? WOODD : 0x6b4a32, roof: rnd() < .8 ? ROOF : 0x4a3f3a, rh: .02, x, z, ry: (rnd() - .5) * .15 }).scale.setScalar(F);
  }
  // Shokoji temple at the head of the valley
  const [tx, tz] = at(138.2575, 37.8138), tp = new THREE.Group(); tp.position.set(tx, 0, tz); tp.scale.setScalar(F); R(tx, tz).add(tp);
  house(tp, { w: .07, d: .05, h: .03, wall: 0xe9dcc4, roof: ROOF, rh: .04 }); box(tp, .008, .03, .008, M(WOODD), 0, 0, .05);
  // the little port: a stone breakwater
  for (let i = 0; i < 5; i++) { const [x, z] = at(138.2560 + i * .0005, 37.8036 - i * .0001); box(R(x, z), .025, .02, .025, M(STONE), x, -.012, z); }
  // cedar and broadleaf woods on the valley sides
  for (let i = 0; i < 160; i++) {
    const lon = 138.250 + rnd() * .015, lat = 37.804 + rnd() * .014, [x, z] = at(lon, lat), [sx] = at(138.2571, lat);
    if (!land(x, z) || Math.abs(x - sx) < .085 + (lat - 37.8058) * 6) continue;
    trees.push([rnd() < .6 ? 'cedar' : 'broad', x, -.01, z, .55 + rnd() * .3]);
  }
  return finish(places);
}

