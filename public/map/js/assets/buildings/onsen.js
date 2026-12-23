// Assets: a hot-spring town's bath (art3 sights 12-13; the inns are sight-fronts.js):
//   rotenburo   an open-air bath (露天風呂): a pool in a ring of rough stones, its milky green water, and a small roof of
//               boards on four posts over one side
// In metres, on flat ground at y = 0. Sizes [est]. Colours LOOK.albedo's.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';

const F = IDENTITY;
function finish(ctx, P) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness: .82 });
  g.scale.setScalar(ctx.unit); return g;
}
defineAsset({ name: 'rotenburo', label: '露天风呂（石边汤池、小屋顶）', budget: { triangles: 4000 },
  params: { radius: { label: '半径（米）', min: 1.5, max: 9, step: .1, value: 4 }, shelter: { label: '小屋顶（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 },
    tint: { label: '汤色（0 乳白绿 / 1 翠绿：月冈 / 2 清澈）', min: 0, max: 2, step: 1, value: 0 } },
  build({ radius: R, shelter, tint }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), hot = new Pieces(), n = Math.max(10, Math.round(R * 4.5)), water = [mixc(C.water.body, C.shoji, .35), C.onsenEmerald, C.water.body][tint];
    const rad = i => R * (.85 + .25 * Math.sin(i / n * Math.PI * 2 * 2 + 1) + .05 * Math.sin(i * 1.7));
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = .7 + .5 * r(), rr = rad(i);
      P.box(at(F, Math.cos(a) * rr, s * .3, Math.sin(a) * rr, r() * 3, r.jit(.2), r.jit(.2)), s * 1.3, s * .7, s, tone(mixc(C.stone, C.mineRockDark, .3), .7 + .4 * r())); }
    const c0 = new THREE.Vector3(0, .25, 0); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, ra = rad(i) - .3, rb = rad(i + 1) - .3;
      hot.tri(c0, new THREE.Vector3(Math.cos(b) * rb, .25, Math.sin(b) * rb), new THREE.Vector3(Math.cos(a) * ra, .25, Math.sin(a) * ra), tone(water, .95 + .1 * r())); }
    if (shelter) { const x0 = R * .55, z0 = R * .2, w = R * .9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(at(F, x0 + sx * w / 2, 1.3, z0 + sz * w * .4), .2, 2.6, .2, tone(C.innWood, 1.2));
      for (const s of [-1, 1]) P.box(at(F, x0, 2.85, z0 + s * w * .25, 0, s * .45), w + .8, .14, w * .6, tone(C.woodGrey, .9 + .2 * r())); }
    const g = finish(ctx, P), pool = new THREE.Mesh(hot.geometry(), assetMaterial(ctx, { albedo: true, roughness: .82, snowHold: 0 })); // (no snow lies on hot water)
    pool.castShadow = pool.receiveShadow = true; g.add(pool); return g;
  } });
