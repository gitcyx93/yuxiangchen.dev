// Assets: small things for a trip's places that the other prop files do not have.
//   boat     a small wooden fishing boat, a little cabin aft
//   chimney  a brewery's tall brick chimney, tapering, its name in a band near the top
//   pond     still water in a stone rim: a garden pond, a lagoon's edge, a moat's corner
// Our own shapes; in metres, on flat ground at y = 0.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';
import { Soft, place, V } from '../parts/soft.js';

function finish(ctx, ...parts) { const g = new THREE.Group();
  for (const [geo, o] of parts) { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); }
  g.scale.setScalar(ctx.unit); return g; }

defineAsset({ name: 'boat', label: '小渔船', params: { length: { label: '长（米）', min: 4, max: 12, step: .5, value: 7 } }, budget: { triangles: 3000 },
  build({ length: L }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), P = new Pieces(), F = IDENTITY;
    S.root = 1e3; S.ball(place(0, .45, 0, r.jit(.05)), L / 2, .55, L / 7, tone(C.plasterWhite, .9), (x, y) => y < 0 ? .7 : 1); // the hull, white
    P.box(at(F, 0, .95, 0), L * .9, .08, L / 4.2, tone(C.woodPale, .7)); P.box(at(F, -L * .22, 1.5, 0), L * .22, 1, L / 5, tone(C.noren, 2.5)); P.box(at(F, -L * .22, 2.05, 0), L * .26, .1, L / 4.5, tone(C.slate, 2));
    return finish(ctx, [S.geometry(), { roughness: .6 }], [P.geometry(), { roughness: .8 }]); } });

defineAsset({ name: 'chimney', label: '砖烟囱', params: { height: { label: '高（米）', min: 8, max: 30, step: 1, value: 18 } }, budget: { triangles: 2000 },
  build({ height: h }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, n = Math.round(h / .5);
    for (let i = 0; i < n; i++) { const t = i / n, w = 1.6 - .7 * t; P.box(at(F, 0, (i + .5) * h / n, 0, r.jit(.02)), w, h / n - .01, w, tone(C.persimmon, .35 + .12 * r())); } // brick, course by course, narrowing
    P.box(at(F, 0, h * .85, 0), 1.25, .9, 1.25, tone(C.plasterWhite, .9)); P.box(at(F, 0, h + .15, 0), 1.1, .3, 1.1, tone(C.dark, 3));
    return finish(ctx, [P.geometry(), { roughness: .9 }]); } });

defineAsset({ name: 'pond', label: '池塘（石边）', params: { radius: { label: '半径（米）', min: 2, max: 40, step: .5, value: 6 } }, budget: { triangles: 8000 },
  build({ radius: R }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, S = new Soft();
    S.root = 1e3; S.ball(place(0, .02, 0), R, .02, R * .8, tone(C.glass, 3.5)); // the water: a flat dark sheet, a little blue
    const n = Math.round(R * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r.jit(.05), s = .3 + .3 * r(); P.box(at(F, Math.cos(a) * R, .08, Math.sin(a) * R * .8, -a), s * 1.3, .25, s, tone(C.stone, .8 + .4 * r())); }
    return finish(ctx, [S.geometry(), { roughness: .15 }], [P.geometry(), { roughness: .95 }]); } });

// plinth  the little base a trip's place stands on, as a model on a table: a rounded slab, its top the place's ground
//         (0 grass, 1 gravel, 2 earth, 3 water's edge), its sides a shade darker. Not the ground of a place: a stand for it.
defineAsset({ name: 'plinth', label: '小底座', params: { radius: { label: '半径（米）', min: 4, max: 60, step: 1, value: 14 }, ground: { label: '地面（0 草 1 碎石 2 土 3 水边）', min: 0, max: 3, step: 1, value: 0 } }, budget: { triangles: 4000 },
  build({ radius: R, ground }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft();
    const top = [C.grassBlade, C.stone, C.earth, C.moss][ground], h = Math.max(.8, R * .06);
    S.root = 1e3; S.ball(place(0, -h * .55, 0, r.jit(.02)), R, h, R, top, (x, y) => y > .6 ? 1.05 : .55 + .2 * y); // (lit top, darker sides)
    return finish(ctx, [S.geometry(), { roughness: 1 }]); } });
