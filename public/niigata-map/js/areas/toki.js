// The Toki forest park, up close: the big aviary (the place's own model comes down to size here), the visitor centre and
// its pond, rice paddies all around where the ibises feed — with a few flying over — and farmhouses and woods at
// the edge of the Kuninaka plain. Roughly placed and sized for the eye.
import * as THREE from 'three';
import { rnd } from '../scene.js';
import { M, box, ball, house } from '../spotmodels.js';
import { riverMat, padMats } from '../world.js';
import { kit } from './kit.js';

export const places = [
  { name: { zh: '朱鹮资料展示馆', en: 'Crested Ibis Exhibition Hall', ja: 'トキ資料展示館' }, lonlat: [138.4163, 38.0396], h: .2 },
  { name: { zh: '新穗的稻田', en: 'Niibo Rice Fields', ja: '新穂の田んぼ' }, lonlat: [138.4250, 38.0340], h: .15 }
];
const ROOF = 0x3d4650;
export const flyers = []; // ibises circling over the paddies (see animate)

export function build(a) {
  const { at, land, R, trees, finish } = kit(a, [138.4213, 38.0371], 1.1);
  const F = 1.45;
  // the visitor centre and its pond, on the open ground beside the aviary
  const [vx, vz] = at(138.4163, 38.0396);
  house(R(vx, vz), { w: .12, d: .05, h: .035, wall: 0xf3efe6, roof: ROOF, rh: .025, x: vx, z: vz }).scale.setScalar(F);
  const [px, pz] = at(138.4140, 38.0384), pond = box(R(px, pz), .12, .004, .07, riverMat, px, .002, pz); pond.rotation.y = .4;
  // paddies: low fields with pale levees, in the season's paddy colours
  for (let lat = 38.0318; lat < 38.0405; lat += .0011) for (let lon = 138.4160; lon < 138.4290; lon += .0014) {
    const [x, z] = at(lon, lat); if (!land(x, z) || Math.hypot(x - at(138.4213, 38.0371)[0], z - at(138.4213, 38.0371)[1]) < .09 || lat > 38.0390 && lon < 138.4190) continue;
    box(R(x, z), .04, .006, .034, padMats[rnd() * 4 | 0], x, .003, z); box(R(x, z), .044, .004, .038, M(0xd9cba5), x, 0, z);
  }
  // farmhouses at the plain's edge
  [[138.4152, 38.0368], [138.4268, 38.0335], [138.4275, 38.0398], [138.4285, 38.0322], [138.4160, 38.0330]].forEach(([lo, la]) => {
    const [x, z] = at(lo, la); house(R(x, z), { w: .045, d: .035, h: .028, wall: 0xe9dcc4, roof: [ROOF, 0x8a3b2e][rnd() * 2 | 0], rh: .025, x, z, ry: rnd() }).scale.setScalar(F);
  });
  // woods behind the park
  for (let i = 0; i < 120; i++) {
    const lon = 138.412 + rnd() * .02, lat = 38.0390 + rnd() * .006, [x, z] = at(lon, lat); if (!land(x, z)) continue;
    trees.push([rnd() < .5 ? 'cedar' : 'broad', x, -.01, z, .55 + rnd() * .3]);
  }
  const g = finish(places);
  // three ibises, white with pink wings, circling over the paddies
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Group(); ball(b, .012, M(0xf7e6e0, { flatShading: false }), 0, 0, 0).scale.set(1, .8, 1.6);
    [-1, 1].forEach(sd => { const w = box(b, .03, .002, .014, M(0xf3a29a), sd * .016, 0, 0); w.userData.wing = sd; });
    const [cx, cz] = at(138.4235, 38.0350); b.scale.setScalar(.55); b.userData = { cx, cz, r: .08 + i * .04, ph: i * 2.1 }; // bird-sized beside the houses a.rings[2].g.add(b); flyers.push(b);
  }
  return g;
}
export function animate(t) {
  flyers.forEach(b => { const u = b.userData, a = t * .35 + u.ph; b.position.set(u.cx + Math.cos(a) * u.r, .18 + Math.sin(t * 1.3 + u.ph) * .02, u.cz + Math.sin(a) * u.r); b.rotation.y = -a;
    b.children.forEach(c => { if (c.userData.wing) c.rotation.z = c.userData.wing * Math.sin(t * 8 + u.ph) * .5; }); });
}
