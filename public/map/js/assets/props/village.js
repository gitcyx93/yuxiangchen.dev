// Assets: the small things of a farm hamlet, each built piece by piece (parts/pieces.js), in metres round the origin.
//   torii          a vermilion gate with a dark cap
//   hokora         a small wayside shrine on a stone base
//   stone-lantern  a stone lantern (toro)
//   hasa           a rack of poles with sheaves of rice hung over it to dry
//   firewood       split logs stacked against a wall
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY as F } from '../parts/pieces.js';
import { minkaParts } from '../parts/minka.js';

function finish(ctx, P) { const m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .85 })); m.castShadow = m.receiveShadow = true; m.scale.setScalar(ctx.unit); return m; }

defineAsset({ name: 'torii', label: '鸟居', params: { width: { label: '柱距（米）', min: 1.6, max: 5, step: .1, value: 3 }, height: { label: '高（米）', min: 2, max: 6, step: .1, value: 3.1 } }, budget: { triangles: 400 },
  build({ width, height: h }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), w = width / 2;
    for (const s of [-1, 1]) { P.box(at(F, s * w, h / 2, 0, (r() - .5) * .06, 0, -s * (.045 + (r() - .5) * .012)), .26, h, .26, tone(C.red, .9 + .2 * r())); P.box(at(F, s * w * 1.03, .2, 0), .42, .4, .42, tone(C.stone, .9)); P.box(at(F, s * w * .99, h * .5, 0, 0, 0, -s * .045), .29, .1, .29, tone(C.dark, 3)); }
    P.box(at(F, 0, h * .78, 0), w * 2 + .5, .2, .16, C.red); P.box(at(F, 0, h * .89, 0), .16, .34, .1, tone(C.red, .9));
    for (const [x0, rz, y] of [[0, 0, 0], [-1, .07, .04], [1, -.07, .04]]) { P.box(at(F, x0 * (w + .1), h + y, 0, 0, 0, rz), x0 ? w : w * 1.34, .24, .24, tone(C.red, 1.05)); P.box(at(F, x0 * (w + .14), h + .17 + y * 1.3, 0, 0, 0, rz), x0 ? w * 1.07 : w * 1.34, .11, .34, tone(C.dark, 2.5)); }
    return finish(ctx, P); } });

defineAsset({ name: 'hokora', label: '小祠', params: {}, budget: { triangles: 300 },
  build(_, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces();
    P.box(at(F, 0, .25, 0, (r() - .5) * .12), 1.2 + (r() - .5) * .1, .5, 1.0, tone(C.stone, .9 + .2 * r())); P.box(at(F, 0, .56, 0), .95, .14, .8, tone(C.stone, 1.2));
    P.box(at(F, 0, 1.0, .05), .62, .75, .5, tone(C.wood, 1.3)); P.box(at(F, 0, 1.0, -.21), .36, .5, .03, C.dark); for (let i = 0; i < 4; i++) P.box(at(F, -.15 + .1 * i, 1.0, -.23), .02, .5, .02, tone(C.woodPale, .8));
    for (const s of [-1, 1]) P.box(at(F, 0, 1.52, s * .2 - .03, 0, s * .6), .95, .05, .62, tone(C.tile, 1.1 + .3 * r())); P.box(at(F, 0, 1.72, -.03), 1.0, .08, .12, tone(C.tile, 1.3));
    P.box(at(F, 0, .72, -.5), .5, .16, .22, tone(C.woodPale, .7)); // the offering box
    return finish(ctx, P); } });

defineAsset({ name: 'stone-lantern', label: '石灯笼', params: {}, budget: { triangles: 200 },
  build(_, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), st = k => tone(mixc(C.stone, C.moss, .2 * r()), k);
    P.box(at(F, 0, .1, 0, r() * 1.5), .6, .2, .6, st(.9)); P.box(at(F, 0, .65, 0), .2, .9, .2, st(1)); P.box(at(F, 0, 1.15, 0), .5, .12, .5, st(1.1));
    P.box(at(F, 0, 1.38, 0), .34, .34, .34, st(1.05)); P.box(at(F, 0, 1.38, 0), .36, .2, .16, C.lamp); P.box(at(F, 0, 1.6, 0), .66, .1, .66, st(.95)); P.box(at(F, 0, 1.7, 0), .44, .1, .44, st(1)); P.box(at(F, 0, 1.82, 0), .16, .16, .16, st(1.1));
    return finish(ctx, P); } });

defineAsset({ name: 'hasa', label: '稻架', params: { length: { label: '长（米）', min: 3, max: 14, step: .5, value: 9 }, sheaves: { label: '挂稻', min: 0, max: 1, step: 1, value: 1 } }, budget: { triangles: 12000 },
  build({ length: len, sheaves }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), n = Math.round(len / 2.2);
    for (let i = 0; i <= n; i++) { const px = -len / 2 + i * len / n; for (const s of [-1, 1]) P.box(at(F, px, 1.45, s * .32, 0, s * .2, (r() - .5) * .04), .09, 3.0, .09, tone(C.woodGrey, .8 + .5 * r())); }
    for (let j = 0; j < 4; j++) { const y = .75 + j * .62; P.box(at(F, 0, y, 0, 0, 0, (r() - .5) * .01), len + .4, .07, .07, tone(C.bamboo, .7 + .4 * r()));
      if (sheaves) for (let px = -len / 2 + .15; px < len / 2 - .1; px += .2) { const c = tone(mixc(C.straw, C.thatch, r() * .5), .85 + .4 * r()); for (const s of [-1, 1]) P.box(at(F, px + (r() - .5) * .03, y - .22, s * .08, 0, s * (.16 + .1 * r()), (r() - .5) * .1), .17, .48, .07, c); P.box(at(F, px, y + .03, 0), .17, .07, .2, tone(c, .8)); } }
    return finish(ctx, P); } });

defineAsset({ name: 'firewood', label: '柴堆', params: { length: { label: '长（米）', min: 1, max: 8, step: .2, value: 3.4 } }, budget: { triangles: 6000 },
  build({ length }, ctx) { const P = new Pieces(); minkaParts(ctx.look.albedo).firewood(P, F, -length / 2, 0, length, rng(ctx.seed)); const m = finish(ctx, P); m.position.y = -.39 * ctx.unit; return m; } });
