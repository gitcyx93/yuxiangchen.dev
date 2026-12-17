// Assets: a hot-spring town's buildings (art3 sights 12-13: Tsukioka, Iwamuro, Akakura, Tsubame, Matsunoyama and
// Senami were one toy model of a pool and a puff of steam; the library had no inn):
//   ryokan      a Japanese inn of two to seven storeys: a stone plinth, a ground storey with a gabled porch and its
//               dark curtain (暖簾), the guest floors above in bays of plaster between dark posts, each room's window a
//               band of lit shoji behind a wooden rail, a strip of tiled pent roof (庇) along the front at each floor,
//               and over it a great tiled 入母屋 roof, or (a later, larger inn) a flat roof behind a parapet
//   rotenburo   an open-air bath (露天風呂): a pool in a ring of rough stones, its milky green water, and a small roof of
//               boards on four posts over one side
// In metres, on flat ground at y = 0, the front (the porch, the rooms' windows) toward −z. Sizes [est], after
// photographs of the towns as remembered: a guest floor about 3 m, a room's bay about 3.6 m. Colours LOOK.albedo's.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { Soft } from '../parts/soft.js';
import { irimoyaRoof } from '../parts/castle.js';

const F = IDENTITY;
function finish(ctx, P, S) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness: .82 }); if (S && S.pos.length) add(S.geometry(), { roughness: .9, side: THREE.DoubleSide });
  g.scale.setScalar(ctx.unit); return g;
}
// an inn's floors, shared with the lamps the map lights at night (sight-fine.js): the ground storey's height, a guest
// floor's, and a room's bay
export const INN = Object.freeze({ ground: 3.6, floor: 3.0, bay: 3.6 });
// the lit windows of an inn, [x, y, z, width, height] in its own metres on its front (−z): every room's shoji
export function innWindows({ length: L, width: W, storeys }) {
  const n = Math.max(2, Math.round(L / INN.bay)), bay = L / n, out = [];
  for (let s = 1; s < storeys; s++) for (let i = 0; i < n; i++) out.push([-L / 2 + bay * (i + .5), INN.ground + (s - 1) * INN.floor + 1.45 + .4, -W / 2 - .12, bay * .7, 1.3]);
  return out;
}

defineAsset({ name: 'ryokan', label: '温泉旅馆（多层和风）', budget: { triangles: 160000 },
  params: { length: { label: '面宽（米）', min: 10, max: 70, step: .5, value: 28 }, width: { label: '进深（米）', min: 7, max: 22, step: .5, value: 11 },
    storeys: { label: '层数', min: 2, max: 7, step: 1, value: 4 }, roof: { label: '屋顶（0 平顶女儿墙 / 1 入母屋瓦顶）', min: 0, max: 1, step: 1, value: 1 } },
  build({ length: L, width: W, storeys: N, roof }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), a = L / 2, b = W / 2, wood = C.innWood;
    const H = INN.ground + (N - 1) * INN.floor, n = Math.max(2, Math.round(L / INN.bay)), bay = L / n, nz = Math.max(2, Math.round(W / INN.bay));
    P.box(at(F, 0, .3, 0, r.jit(.004)), L + .6, .6, W + .6, tone(C.stone, .9));
    P.box(at(F, 0, .6 + H / 2, 0), L - .1, H, W - .1, tone(C.plasterWhite, .97)); // the body, plastered
    // posts at each bay and the beams at each floor, round all four sides
    for (const [sx, sz, half, cnt] of [[0, -1, a, n], [0, 1, a, n], [-1, 0, b, nz], [1, 0, b, nz]]) { const depth = sx ? a : b, ry = sx ? Math.PI / 2 : 0;
      for (let i = 0; i <= cnt; i++) { const u = -half + 2 * half * i / cnt; P.box(at(F, sx ? sx * depth : u, .6 + H / 2, sz ? sz * depth : u), .3, H, .3, tone(wood, .9 + .2 * r())); }
      for (let s = 0; s <= N; s++) { const y = .6 + (s ? INN.ground + (s - 1) * INN.floor : 0); P.box(at(F, sx * depth, y, sz * depth, ry), 2 * half + .3, .28, .32, tone(wood, .85)); } }
    // the guest floors' windows: lit shoji behind a rail, front and back; a strip of pent roof along the front at each floor
    for (let s = 1; s < N; s++) { const y = .6 + INN.ground + (s - 1) * INN.floor;
      for (const sz of [-1, 1]) for (let i = 0; i < n; i++) { const x = -a + bay * (i + .5);
        P.box(at(F, x, y + 1.85, sz * (b + .02)), bay * .72, 1.3, .06, tone(C.shoji, .9 + .1 * r()));
        for (let k = 1; k < 4; k++) P.box(at(F, x - bay * .36 + bay * .72 * k / 4, y + 1.85, sz * (b + .06)), .05, 1.3, .04, tone(wood, 1.1));
        P.box(at(F, x, y + .95, sz * (b + .35)), bay * .8, .1, .1, tone(wood, 1.2)); for (let k = 0; k < 6; k++) P.box(at(F, x - bay * .38 + bay * .76 * k / 5, y + .7, sz * (b + .35)), .06, .5, .06, tone(wood, 1.1)); }
      P.box(at(F, 0, y + 2.75, -b - .6, 0, -.35), L + .4, .14, 1.3, tone(C.tile, .9)); }
    // the ground storey's front: glass doors and wood, the gabled porch in the middle with its curtain
    for (let i = 0; i < n; i++) { const x = -a + bay * (i + .5); P.box(at(F, x, .6 + 1.4, -b - .03), bay * .8, 2.2, .06, i % 2 ? tone(C.glass, 3) : tone(wood, 1.3)); }
    const pw = Math.min(6, bay * 1.6), pz = -b - 2.4;
    for (const s of [-1, 1]) P.box(at(F, s * pw / 2, .6 + 1.6, pz), .3, 3.2, .3, tone(wood, 1.1));
    P.box(at(F, 0, .6 + 3.3, pz + 1.1), pw + .6, .3, 2.8, tone(wood, .9));
    for (const s of [-1, 1]) P.box(at(F, s * (pw / 4 + .2), .6 + 4.1, pz + 1.1, 0, 0, s * -.55), pw / 2 + 1.1, .22, 3.4, tone(C.tile, .85));
    P.box(at(F, 0, .6 + 2.5, -b - .1), pw * .7, 1.2, .05, C.noren); P.box(at(F, 0, .45, pz - .4), pw + 1, .3, 1.4, tone(C.stone, 1.1));
    // the roof
    const top = .6 + H;
    if (roof) irimoyaRoof(S, P, r, C, { a, b, y: top + .2, o: 1.3, pitch: .55, upper: 1.05, lift: .3, upperLift: .15, thick: .32 });
    else { P.box(at(F, 0, top + .5, 0), L + .3, 1, W + .3, tone(C.plasterWhite, .9)); P.box(at(F, 0, top + .2, 0), L - .6, .1, W - .6, tone(C.concrete, 1.1));
      P.box(at(F, a * .5, top + 1.6, b * .3), 3, 2.2, 3, tone(C.panel, 1)); } // the parapet, the roof's deck, the stair head
    return finish(ctx, P, S);
  } });

defineAsset({ name: 'rotenburo', label: '露天风呂（石边汤池、小屋顶）', budget: { triangles: 4000 },
  params: { radius: { label: '半径（米）', min: 1.5, max: 9, step: .1, value: 4 }, shelter: { label: '小屋顶（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 },
    tint: { label: '汤色（0 乳白绿 / 1 翠绿：月冈 / 2 清澈）', min: 0, max: 2, step: 1, value: 0 } },
  build({ radius: R, shelter, tint }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), n = Math.max(10, Math.round(R * 4.5)), water = [mixc(C.water.body, C.shoji, .35), C.onsenEmerald, C.water.body][tint];
    const rad = i => R * (.85 + .25 * Math.sin(i / n * Math.PI * 2 * 2 + 1) + .05 * Math.sin(i * 1.7));
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = .7 + .5 * r(), rr = rad(i);
      P.box(at(F, Math.cos(a) * rr, s * .3, Math.sin(a) * rr, r() * 3, r.jit(.2), r.jit(.2)), s * 1.3, s * .7, s, tone(mixc(C.stone, C.mineRockDark, .3), .7 + .4 * r())); }
    const c0 = new THREE.Vector3(0, .25, 0); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, ra = rad(i) - .3, rb = rad(i + 1) - .3;
      P.tri(c0, new THREE.Vector3(Math.cos(b) * rb, .25, Math.sin(b) * rb), new THREE.Vector3(Math.cos(a) * ra, .25, Math.sin(a) * ra), tone(water, .95 + .1 * r())); }
    if (shelter) { const x0 = R * .55, z0 = R * .2, w = R * .9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(at(F, x0 + sx * w / 2, 1.3, z0 + sz * w * .4), .2, 2.6, .2, tone(C.innWood, 1.2));
      for (const s of [-1, 1]) P.box(at(F, x0, 2.85, z0 + s * w * .25, 0, s * .45), w + .8, .14, w * .6, tone(C.woodGrey, .9 + .2 * r())); }
    return finish(ctx, P, null);
  } });
