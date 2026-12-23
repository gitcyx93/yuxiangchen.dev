// Assets: small things for a trip's places that the other prop files do not have.
//   boat     a small wooden fishing boat, a little cabin aft
//   chimney  a brewery's tall brick chimney, tapering, its name in a band near the top
//   pond     still water in a stone rim: a garden pond, a lagoon's edge, a moat's corner
//   brew-vat a brewer's great cedar vat (仕込み桶) set out in the yard: staves, bamboo hoops, the dark inside
// Our own shapes; in metres, on flat ground at y = 0.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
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
    for (let i = 0; i < n; i++) { const t = i / n, w = 1.6 - .7 * t; P.box(at(F, 0, (i + .5) * h / n, 0, r.jit(.02)), w, h / n - .01, w, tone(C.brick, .85 + .3 * r())); } // brick, course by course, narrowing
    P.box(at(F, 0, h * .85, 0), 1.25, .9, 1.25, tone(C.plasterWhite, .9)); P.box(at(F, 0, h + .15, 0), 1.1, .3, 1.1, tone(C.dark, 3));
    return finish(ctx, [P.geometry(), { roughness: .9 }]); } });

// A vat for sake, miso or soy sauce: tall cedar staves a little wider at the mouth, bound by plaited bamboo hoops (箍) in
// pairs, open at the top. Sizes [est]: a 20–30 koku vat is about 2 m across and 2 m tall. Each stave its own tone and tilt.
defineAsset({ name: 'brew-vat', label: '酿造大桶', params: { height: { label: '高（米）', min: 1.2, max: 2.6, step: .1, value: 2 }, width: { label: '口径（米）', min: 1.2, max: 2.8, step: .1, value: 2.1 } }, budget: { triangles: 2000 },
  build({ height: h, width: w }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, n = 22, R1 = w / 2, R0 = R1 * .88, lean = Math.atan2(R1 - R0, h);
    const ring = (y, k) => R0 + (R1 - R0) * y / h + k;
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, rm = ring(h / 2, 0), sw = 6.2832 * R1 / n; // staves
      P.box(at(at(F, Math.sin(a) * rm, h / 2 + .06, Math.cos(a) * rm, a), 0, 0, 0, r.jit(.012), lean, 0), sw * 1.02, h, .07, tone(C.woodPale, .75 + .5 * r())); }
    for (const [y, t] of [[.18, .09], [.3, .09], [h * .52, .08], [h - .34, .09], [h - .22, .09]]) for (let i = 0; i < n; i++) { const a = (i + .5) / n * 6.2832, rr = ring(y, .062); // hoops, standing proud of the staves
      P.box(at(F, Math.sin(a) * rr, y + .06, Math.cos(a) * rr, a), 6.2832 * rr / n * 1.06, t, .04, tone(C.straw, .55 + .25 * r())); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, rr = R1 * .42; P.box(at(F, Math.sin(a) * rr, h - .3, Math.cos(a) * rr, a), R1 * .8, .04, R1 * .9, C.dark); } // the dark inside, below the rim
    P.box(at(F, 0, .03, 0), R0 * 1.5, .06, R0 * 1.5, tone(C.wood, .9)); // the sleepers it stands on
    return finish(ctx, [P.geometry(), { roughness: .9 }]); } });

// A wisteria trellis (藤棚): posts and a grid of poles with the vine's canopy over it; in spring the purple racemes
// hang under it, the other seasons it is leaf (bare poles and the vine's wood in winter). Sizes [est].
defineAsset({ name: 'wisteria-trellis', label: '藤架', params: { length: { label: '长（米）', min: 3, max: 14, step: .5, value: 8 }, width: { label: '宽（米）', min: 2, max: 8, step: .5, value: 5 } }, budget: { triangles: 9000 },
  build({ length: L, width: W }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, H = 2.5, nx = Math.max(2, Math.round(L / 2.6)) + 1, nz = Math.max(2, Math.round(W / 2.4)) + 1, wis = [.42, .27, .6];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) P.box(at(F, -L / 2 + i * L / (nx - 1), H / 2, -W / 2 + j * W / (nz - 1), r.jit(.2)), .14, H, .14, tone(C.wood, .9 + .2 * r()));
    for (let j = 0; j < nz; j++) P.box(at(F, 0, H + .06, -W / 2 + j * W / (nz - 1)), L + .6, .1, .1, tone(C.woodPale, .9));
    for (let i = 0, n = Math.round(L / .7); i <= n; i++) P.box(at(F, -L / 2 + i * L / n, H + .15, 0), .06, .06, W + .5, tone(C.bamboo, .9 + .3 * r()));
    P.box(at(F, -L / 2 + .3, H / 2, W / 2 - .3, .4, 0, .12), .22, H, .2, tone(C.barkBrown ?? C.wood, .8)); // the vine's trunk, leaning up a post
    if (ctx.season !== 'winter') for (let i = 0, n = Math.round(L * W * 1.6); i < n; i++) { const x = r.range(-L / 2 - .2, L / 2 + .2), z = r.range(-W / 2 - .2, W / 2 + .2);
      P.box(at(F, x, H + .24 + r.jit(.05), z, r() * 3), r.range(.6, 1.1), .06, r.range(.5, .9), tone(C.leaf, .8 + .5 * r()));
      if (ctx.season === 'spring') for (let k = 0; k < 2; k++) { const len = r.range(.35, .8); P.box(at(F, x + r.jit(.3), H + .1 - len / 2, z + r.jit(.3)), .1, len, .1, tone(wis, .8 + .5 * r())); } }
    return finish(ctx, [P.geometry(), { roughness: .9 }]); } });

// firework-sign  what marks Nagaoka by day (art review 12-12): the launch rack on its gravel bed, and kind 0 (on the map
// since 12-12, spotmodels.js nagaokaFireworks): over it a firework made of paper on a pole, a festival decoration, round
// so it reads from every side (a flat wheel facing one way was a dark line from most of them). Matt, in the design
// language's three warm colours (look.js albedo.spot.paper), a step lighter than the paper itself so it reads in its own
// shadow (it stood for the map's glow of .3 on that colour; nothing like the night bursts' light). kind 1, not chosen:
// beside the rack three great shells on their stands, the sanjaku-dama as it is shown at the festival.
const PAPER_LIFT = 1.35, Yup = new THREE.Vector3(0, 1, 0), Qr = new THREE.Quaternion(), ONE3 = new THREE.Vector3(1, 1, 1);
defineAsset({ name: 'firework-sign', label: '烟花标志（长冈：发射架和纸烟花）', params: { kind: { label: '方案（0 纸烟花 / 1 三尺玉）', min: 0, max: 1, step: 1, value: 0 }, tubes: { label: '发射筒（根）', min: 3, max: 9, step: 1, value: 5 },
    height: { label: '纸烟花杆高（米）', min: 6, max: 24, step: .5, value: 18 }, radius: { label: '纸烟花半径（米）', min: 2, max: 9, step: .25, value: 6.75 } }, budget: { triangles: 8000 },
  build({ kind, tubes, height: H, radius: R }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, A = C.spot, P = new Pieces(), F = IDENTITY, S = new Soft(), L = tubes * 1.6 + 2;
    P.box(at(F, 0, .08, 0), L + r.jit(.3), .16, 4.2 + r.jit(.3), tone(A.concrete, 1));                                                   // the gravel bed
    for (const z of [-.75, .75]) for (const y of [.5, 1.3]) P.box(at(F, 0, y, z), L - 1, .16, .16, tone(A.woodAged, 1));                // the timber frame
    for (let i = 0; i <= tubes; i++) for (const z of [-.75, .75]) P.box(at(F, -L / 2 + .5 + i * (L - 1) / tubes, .85, z), .18, 1.7, .18, tone(A.woodAged, .9 + .2 * r()));
    for (let i = 0; i < tubes; i++) { const x = -L / 2 + 1.3 + i * 1.6, lean = (i - (tubes - 1) / 2) * .05 + r.jit(.03);              // the mortars, fanned a little
      P.box(at(F, x, 1.05, 0, 0, 0, -lean), .7, 2.1, .7, tone(A.mortar, .9 + .25 * r())); for (const y of [.6, 1.7]) P.box(at(F, x + lean * (y - 1), y, 0, 0, 0, -lean), .82, .12, .82, A.mortarHoop);
      P.box(at(F, x + lean * 1.1, 2.12, 0, 0, 0, -lean), .52, .06, .52, A.mortarMouth); }
    // (kind 0: the paper firework is its own meshes, named 'paper', so a place can show it by day only)
    const Pp = new Pieces();
    if (!kind) { const z = -.75, up = (d, k) => new THREE.Matrix4().compose(d.clone().multiplyScalar(R * k).add(new THREE.Vector3(0, H, z)), Qr.setFromUnitVectors(Yup, d), ONE3);
      Pp.box(at(F, 0, H / 2, z), .5, H, .5, A.paperPole);
      for (let i = 0; i < 14; i++) { const d = new THREE.Vector3(Math.cos(i * 2.4) * Math.sin(i * .7 + 1), Math.cos(i * .7 + 1) * .85, Math.sin(i * 2.4) * Math.sin(i * .7 + 1)).normalize(), c = tone(A.paper[i % 3], PAPER_LIFT);
        Pp.box(up(d, .5), 1.1, R * .8, 1.1, c); S.ball(up(d, 1), 1.1, 1.1, 1.1, c); }                                                      // a ray and the ball at its tip
      S.ball(place(0, H, z), 1.5, 1.5, 1.5, tone(A.paper[2], PAPER_LIFT)); }
    else [[-3.2, 1.5], [0, 1.15], [2.6, .85]].forEach(([x, R], i) => { const z = 3.6;
      P.box(at(F, x, .35, z), R * 1.5, .7, R * 1.5, tone(A.woodAged, .95)); S.ball(place(x, .7 + R, z), R, R, R, tone(A.paper[1], .7 + .05 * i));
      P.box(at(F, x, .7 + R, z + R * .86), R * .7, R * .9, .08, A.paper[2]); P.box(at(F, x, .7 + R * 1.5, z + R * .8), R * .5, .12, .1, A.paper[0]); });
    S.root = 1e3; const g = finish(ctx, [P.geometry(), { roughness: .9 }], [S.geometry(), { roughness: .95 }], ...(kind ? [] : [[Pp.geometry(), { roughness: .95 }]]));
    if (!kind) g.children.slice(1).forEach(m => { m.name = 'paper'; }); return g; } });

defineAsset({ name: 'pond', label: '池塘（石边）', params: { radius: { label: '半径（米）', min: 2, max: 40, step: .5, value: 6 } }, budget: { triangles: 8000 },
  build({ radius: R }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), F = IDENTITY, S = new Soft();
    S.root = 1e3; const up = new THREE.Vector3(0, 1, 0), seg = 40, share = [0, .55, .82, .95, 1.03], blue = mixc(C.water.body, C.totanBlue, .7), deep = [.55, .6, .75, 1].map(k => tone(blue, k)).concat([mixc(blue, C.paddyMud, .6)]);
    const p = (j, i) => new THREE.Vector3(Math.cos(i / seg * 6.2832) * R * share[j], .04, Math.sin(i / seg * 6.2832) * R * .8 * share[j]); // the water: level, shallower and paler toward its stones
    for (let j = 0; j < 4; j++) for (let i = 0; i < seg; i++) for (const [a, b] of j ? [[j, i], [j, i + 1], [j + 1, i + 1], [j, i], [j + 1, i + 1], [j + 1, i]] : [[0, i], [1, i + 1], [1, i]]) S.put(p(a, b), up, deep[a]);
    const n = Math.round(R * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r.jit(.05), s = .3 + .3 * r(); P.box(at(F, Math.cos(a) * R, .08, Math.sin(a) * R * .8, -a), s * 1.3, .25, s, tone(C.stone, .8 + .4 * r())); }
    return finish(ctx, [S.geometry(), { roughness: .3, snowHold: .3 }], [P.geometry(), { roughness: .95 }]); } });

// plinth  the little base a trip's place stands on, as a model on a table: a rounded slab, its top the place's ground
//         (0 grass, 1 gravel, 2 earth, 3 water's edge), its sides a shade darker. Not the ground of a place: a stand for it.
defineAsset({ name: 'plinth', label: '小底座', params: { radius: { label: '半径（米）', min: 4, max: 60, step: 1, value: 14 }, ground: { label: '地面（0 草 1 碎石 2 土 3 水边）', min: 0, max: 3, step: 1, value: 0 } }, budget: { triangles: 4000 },
  build({ radius: R, ground }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft();
    const top = [C.grassBlade, C.stone, C.earth, C.moss][ground], h = Math.max(.8, R * .06);
    S.root = 1e3; S.ball(place(0, -h * .55, 0, r.jit(.02)), R, h, R, top, (x, y) => y > .6 ? 1.05 : .55 + .2 * y); // (lit top, darker sides)
    return finish(ctx, [S.geometry(), { roughness: 1 }]); } });
