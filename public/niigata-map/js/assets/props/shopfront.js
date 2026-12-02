// Assets: what stands in front of a shop on an old post-town street (photos of Ouchi-juku, Commons: Ouchijuku
// 2006-11-12, 秋の大内宿20201031-IMG 0428 / 0512, Ouchi-juku, Fukushima 01): the yards are full of it, and it is what
// makes a row of houses read as a street people come to. In metres, facing −z (the street), standing at the origin.
//   nobori        a tall narrow banner on a pole (幟), cloth in one colour with a white band, lettering in black
//   shop-sign     a standing sign (立て看板): a white or dark board on legs, a few black strokes for its writing
//   goods-table   a low table of goods (店頭の台): baskets and boxes of produce, sweets, crafts
//   potted-plant  a glazed pot with a round clump of leaves
//   shrub         a round garden shrub (ドウダンツツジ: red in autumn), a few lobes
// Toy-sized on purpose: the lettering is strokes, not text; the shapes are few and round (docs/art-baseline, "微缩感").
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place } from '../parts/soft.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';

function finish(ctx, P, S = null, sway = false) {
  const g = new THREE.Group();
  if (P) { const m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .85 })); m.castShadow = m.receiveShadow = true; g.add(m); }
  if (S) { const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, roughness: .9, sway })); m.castShadow = m.receiveShadow = true; g.add(m); }
  g.scale.setScalar(ctx.unit); return g;
}
const strokes = (P, F, C, r, x0, y0, z, w, h, n) => { // a column or two of black strokes: writing, seen from a few metres
  for (let c = 0; c < n; c++) { const x = x0 + (c - (n - 1) / 2) * w / n; let y = y0 + h / 2 - .04;
    while (y > y0 - h / 2 + .06) { const l = .05 + r() * .09; P.box(at(F, x + r.jit(.012), y - l / 2, z), w / n * (.35 + .3 * r()), l, .006, C.ink); y -= l + .03 + r() * .03; } } };

defineAsset({
  name: 'nobori', label: '竖幡（幟）',
  params: { height: { label: '高（米）', min: 2, max: 4.5, step: .1, value: 3.2 }, colour: { label: '颜色（红、蓝、黄）', min: 0, max: 2, step: 1, value: 0 } },
  budget: { triangles: 1200 },
  build({ height: H, colour }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, cloth = [C.noboriRed, C.noboriBlue, C.noboriYellow][colour];
    P.box(at(F, 0, H / 2, 0, 0, r.jit(.02)), .045, H, .045, tone(C.bamboo, .95 + .2 * r())); P.box(at(F, .26, H - .05, 0), .56, .03, .03, tone(C.bamboo, 1.1));
    const top = H - .07, bot = .9, w = .5; P.box(at(F, .27, (top + bot) / 2, 0, r.jit(.05)), w, top - bot, .012, tone(cloth, .9 + .2 * r()));
    P.box(at(F, .27, top - .13, -.008), w, .12, .006, C.banner); strokes(P, F, C, r, .27, (top + bot) / 2 - .1, -.009, w * .45, top - bot - .5, 1);
    return finish(ctx, P);
  },
});

defineAsset({
  name: 'shop-sign', label: '立看板',
  params: { height: { label: '高（米）', min: .8, max: 2, step: .05, value: 1.3 }, dark: { label: '深色板', min: 0, max: 1, step: 1, value: 0 } },
  budget: { triangles: 1500 },
  build({ height: H, dark }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, w = .42;
    for (const x of [-w / 2 - .03, w / 2 + .03]) P.box(at(F, x + r.jit(.01), H / 2, 0, 0, r.jit(.02)), .05, H, .05, tone(C.wood, .95 + .2 * r()));
    P.box(at(F, 0, H * .58, 0), w, H * .78, .03, dark ? tone(C.signBoard, 1) : tone(C.banner, 1.05));
    P.box(at(F, 0, H * .97 + .03, 0, 0, 0, 0), w + .2, .05, .12, tone(C.wood, .9));
    if (dark) { const y = H * .58, h = H * .7; for (let c = 0; c < 2; c++) { let yy = y + h / 2 - .05; while (yy > y - h / 2 + .06) { const l = .05 + r() * .08; P.box(at(F, (c - .5) * .16, yy - l / 2, -.02), .07, l, .006, C.banner); yy -= l + .04; } } }
    else strokes(P, F, C, r, 0, H * .58, -.02, w * .8, H * .7, 2);
    return finish(ctx, P);
  },
});

defineAsset({
  name: 'goods-table', label: '店头货台',
  params: { length: { label: '长（米）', min: .8, max: 2.4, step: .1, value: 1.5 } },
  budget: { triangles: 6000 },
  build({ length: L }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY, d = .6, y = .62;
    P.box(at(F, 0, y, 0), L, .05, d, tone(C.woodPale, .7 + .2 * r()));
    for (const x of [-L / 2 + .05, L / 2 - .05]) for (const z of [-d / 2 + .05, d / 2 - .05]) P.box(at(F, x, y / 2, z), .05, y, .05, tone(C.wood, 1));
    const n = Math.max(2, Math.round(L / .38));
    for (let i = 0; i < n; i++) { const x = -L / 2 + L * (i + .5) / n, kind = r(), goods = r.pick([C.persimmon, C.jacketGreen, C.woodPale, C.fish, C.straw, C.noboriRed]);
      if (kind < .5) { S.ball(place(x, y + .07, r.jit(.06)), .15, .06, .13, tone(C.straw, .8 + .25 * r())); for (let j = 0; j < 5; j++) S.ball(place(x + r.jit(.09), y + .13, r.jit(.08)), .05, .045, .05, tone(goods, .8 + .4 * r())); }
      else { P.box(at(F, x, y + .07, r.jit(.05), r.jit(.2)), .28, .1, .22, tone(kind < .8 ? C.woodPale : C.banner, .8 + .3 * r())); P.box(at(F, x, y + .13, 0), .24, .02, .18, tone(goods, .9 + .2 * r())); } }
    P.box(at(F, 0, y + .26, -d / 2 - .02), .3, .14, .012, C.banner); // a price card
    return finish(ctx, P, S);
  },
});

defineAsset({
  name: 'potted-plant', label: '盆栽',
  params: { size: { label: '大小（米）', min: .3, max: 1, step: .05, value: .55 } },
  budget: { triangles: 2500 },
  build({ size: k }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), autumn = ctx.season === 'autumn';
    S.root = 1e3; S.ball(place(r.jit(.005), k * .2, r.jit(.005)), k * (.3 + .04 * r()), k * .2, k * .32, tone(C.pot, .9 + .3 * r()));
    const leaf = ctx.season === 'winter' ? C.shrubGreen : autumn && r() < .5 ? C.shrubOrange : C.leaf;
    S.root = k * .35; for (let i = 0; i < 5; i++) S.ball(place(r.jit(k * .15), k * (.55 + .15 * r()), r.jit(k * .15)), k * .24, k * .22, k * .24, tone(leaf, .75 + .45 * r()));
    return finish(ctx, null, S, true);
  },
});

defineAsset({
  name: 'shrub', label: '灌木（满天星杜鹃）',
  params: { size: { label: '大小（米）', min: .5, max: 2.2, step: .05, value: 1.1 } },
  budget: { triangles: 4000 },
  build({ size: k }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft();
    const c = { spring: C.leafPale, summer: C.leaf, autumn: r() < .7 ? C.shrubRed : C.shrubOrange, winter: C.bark }[ctx.season] ?? C.leaf;
    S.root = 0; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + r(), d = i ? k * .25 : 0;
      S.ball(place(Math.cos(a) * d, k * (.38 + .12 * r()), Math.sin(a) * d), k * (.32 + .1 * r()), k * (.3 + .08 * r()), k * (.32 + .1 * r()), tone(c, .75 + .45 * r())); }
    return finish(ctx, null, S, true);
  },
});
