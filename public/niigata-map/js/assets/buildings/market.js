// Assets: a fish market's street front, and two things of a garden (art3 sights 12-13):
//   market-row    a row of fishmongers' shops under one long low roof (寺泊魚の市場通り, 能生): each shop's front open
//                 under a striped awning tilted out over the street, the catch laid on ice on a stepped table in front,
//                 the roof's sheet metal; on the roof, if asked, the giant red crab of the street's signboards (the old
//                 models' own sign, so the place is told from afar by the same thing as before)
//   azumaya       a garden pavilion (東屋, 亭): four posts, a bench between two of them, a pyramid roof of thatch, tile or
//                 boards
//   taiko-bridge  an arched garden bridge (太鼓橋) of planks on a curved beam, its rails on posts with round caps (擬宝珠),
//                 in vermilion lacquer or plain wood
// In metres, on flat ground at y = 0, the front toward −z (a bridge spans x). Sizes [est]. Colours LOOK.albedo's
// (awningRed, awningBlue, awningWhite; the crab the lacquer red; the bridge's vermilion the castle bridge's lacquer).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { Soft } from '../parts/soft.js';
import { tileRoof } from '../parts/castle.js';

const F = IDENTITY, V = (x, y, z) => new THREE.Vector3(x, y, z);
function finish(ctx, P, S, roughness = .82) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness }); if (S && S.pos.length) add(S.geometry(), { roughness: .7, side: THREE.DoubleSide });
  g.scale.setScalar(ctx.unit); return g;
}
// a red crab, its shell `w` across, standing on its legs at (x, y, z), facing −z
function crab(S, C, x, y, z, w) {
  const red = C.lacquer, k = w / 2, M = new THREE.Matrix4();
  S.ball(M.makeTranslation(x, y + k * .55, z), k, k * .42, k * .82, red);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const zz = z + k * (-.45 + i * .35), knee = V(x + s * k * 1.45, y + k * .9, zz + k * .1 * (i - 1.5)), foot = V(x + s * k * 2.1, y, zz + k * .25 * (i - 1.5));
      S.tube([V(x + s * k * .7, y + k * .5, zz), knee, foot], [k * .14, k * .11, k * .05], () => tone(red, .9), 5); }
    const elbow = V(x + s * k * .9, y + k * .9, z - k * 1.1), claw = V(x + s * k * .5, y + k * 1.1, z - k * 1.7);
    S.tube([V(x + s * k * .5, y + k * .6, z - k * .6), elbow, claw], [k * .16, k * .14, k * .1], () => tone(red, 1.05), 5);
    S.ball(M.makeTranslation(claw.x, claw.y, claw.z), k * .26, k * .2, k * .36, tone(red, 1.1));
    S.ball(M.makeTranslation(x + s * k * .25, y + k * 1.02, z - k * .7), k * .08, k * .12, k * .08, C.dark); }
}

// the shops' fronts lit after dark, [x, y, z, width, height] on the front (−z): one pane in each open front
export const MARKET = Object.freeze({ shop: 5.4, height: 4.2 });
export function marketFronts({ shops: N, depth: D }) {
  const L = N * MARKET.shop, out = []; for (let i = 0; i < N; i++) out.push([-L / 2 + MARKET.shop * (i + .5), MARKET.height * .45, -D / 2 * .8 - .06, MARKET.shop - .6, MARKET.height * .6]);
  return out;
}
defineAsset({ name: 'market-row', label: '鱼市场摊棚（一排店、条纹遮阳篷、大螃蟹招牌）', budget: { triangles: 16000 },
  params: { shops: { label: '店数', min: 2, max: 12, step: 1, value: 6 }, depth: { label: '进深（米）', min: 5, max: 16, step: .5, value: 9 },
    colours: { label: '遮阳篷（0 红白 / 1 蓝白 / 2 红蓝相间）', min: 0, max: 2, step: 1, value: 2 }, crab: { label: '屋顶大螃蟹（米，0 无）', min: 0, max: 14, step: .5, value: 0 } },
  build({ shops: N, depth: D, colours, crab: crabW }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), w = 5.4, L = N * w, a = L / 2, b = D / 2, h = 4.2;
    P.box(at(F, 0, h / 2, b * .1, r.jit(.003)), L, h, D * .9, tone(C.plasterWhite, .95));
    P.box(at(F, 0, h + .25, 0, 0, .06), L + .6, .2, D + 1.2, tone(C.steel, .75)); // the long low roof of sheet metal
    for (let k = 0; k < Math.round(L / .5); k++) P.box(at(F, -a + .25 + k * .5, h + .37, 0, 0, .06), .06, .06, D + 1.2, tone(C.steel, .62));
    for (let i = 0; i < N; i++) { const x = -a + w * (i + .5), red = colours === 0 || (colours === 2 && i % 2 === 0), stripe = red ? C.awningRed : C.awningBlue;
      P.box(at(F, x, h * .45, -b * .8), w - .4, h * .8, .08, tone(C.dark, 2.2)); // the open front, dim inside
      P.box(at(F, x - w / 2, h / 2, -b - .3), .2, h, .2, tone(C.steel, .9));
      for (let k = 0; k < 8; k++) P.box(at(F, x - w / 2 + .3 + (w - .6) * (k + .5) / 8, h - .35, -b - 1.1, 0, .45), (w - .6) / 8 + .01, .06, 2, k % 2 ? C.awningWhite : stripe); // the awning, in stripes
      P.box(at(F, x, h - .95, -b - 1.95), w - .6, .35, .06, stripe); // its valance
      for (let s = 0; s < 3; s++) P.box(at(F, x, .5 + s * .3, -b - 1.4 + s * .4), w - 1.2, .1, .45, tone(C.awningWhite, 1.05)); // the stepped table, iced
      for (let k = 0; k < 10; k++) P.box(at(F, x - w / 2 + 1 + r() * (w - 2), .62 + Math.floor(k / 4) * .3, -b - 1.4 + Math.floor(k / 4) * .4, r() * 3), .5, .14, .2, k % 3 ? tone(C.lacquer, .8 + .3 * r()) : tone(C.steel, 1.1)); // crabs and fish
      P.box(at(F, x, h + .85, -b - .15), w * .7, .9, .12, tone(C.signBoard, 1.4)); P.box(at(F, x, h + .85, -b - .23), w * .5, .5, .04, C.banner); } // the shop's signboard on the roof's edge
    if (crabW > 0) { P.box(at(F, 0, h + .9, b * .2), crabW * .4, 1.2, 1.2, tone(C.steel, .7)); crab(S, C, 0, h + 1.4, b * .2 - .3, crabW); }
    return finish(ctx, P, S);
  } });

defineAsset({ name: 'azumaya', label: '亭（东屋：四柱、长凳、攒尖顶）', budget: { triangles: 12000 },
  params: { size: { label: '边长（米）', min: 2.4, max: 7, step: .1, value: 3.6 }, roof: { label: '屋顶（0 茅草 / 1 瓦 / 2 木板）', min: 0, max: 2, step: 1, value: 0 } },
  build({ size, roof }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), a = size / 2, h = 2.5, o = .7;
    P.box(at(F, 0, .1, 0, r.jit(.01)), size + .8, .2, size + .8, tone(C.stone, .95));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(at(F, sx * a, .2 + h / 2, sz * a), .18, h, .18, tone(C.woodPale, .9 + .2 * r()));
    for (const s of [-1, 1]) P.box(at(F, 0, .2 + h - .1, s * a), size + .2, .16, .14, tone(C.woodPale, .85)), P.box(at(F, s * a, .2 + h - .1, 0), .14, .16, size + .2, tone(C.woodPale, .85));
    P.box(at(F, 0, .65, a - .25), size - .3, .08, .45, tone(C.woodPale, 1.1)); for (const s of [-1, 1]) P.box(at(F, s * (a - .5), .4, a - .25), .1, .45, .4, tone(C.woodPale, .8)); // the bench
    const eave = .2 + h + .05, rise = (a + o) * (roof === 0 ? 1.05 : .75);
    if (roof === 1) tileRoof(S, P, r, C, { a, b: a, o, y: eave + .1, a2: .15, b2: .15, rise, lift: .3, thick: .18, color: C.tile, fascia: C.woodPale });
    else { const c = roof ? C.woodGrey : C.thatch, cut = roof ? tone(C.woodGrey, .8) : C.thatchCut, top = V(0, eave + rise, 0), t = roof ? .12 : .5;
      const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => V(sx * (a + o), eave, sz * (a + o))), under = corner.map(p => p.clone().setY(eave - t));
      for (let i = 0; i < 4; i++) { const p = corner[i], q = corner[(i + 1) % 4], n = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(top, p)).normalize(); if (n.y < 0) n.negate();
        for (const v of [p, q, top]) S.put(v, n, tone(c, .9 + .2 * r()));
        const out = n.clone().setY(0).normalize(); for (const v of [p, under[i], under[(i + 1) % 4], p, under[(i + 1) % 4], q]) S.put(v, out, cut); } // the thick cut edge
      S.ball(new THREE.Matrix4().makeTranslation(0, eave + rise, 0), .22, .2, .22, tone(c, .7)); }
    return finish(ctx, P, S);
  } });

defineAsset({ name: 'taiko-bridge', label: '拱桥（太鼓桥：朱漆或素木）', budget: { triangles: 8000 },
  params: { length: { label: '长（米）', min: 3, max: 24, step: .5, value: 9 }, width: { label: '宽（米）', min: 1.2, max: 4, step: .1, value: 2.2 },
    rise: { label: '拱高（占长度）', min: .08, max: .35, step: .01, value: .2 }, colour: { label: '（0 朱漆 / 1 素木）', min: 0, max: 1, step: 1, value: 0 } },
  build({ length: L, width: Wd, rise, colour }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), hw = Wd / 2, n = Math.max(8, Math.round(L / .35)), Hm = L * rise, lac = colour ? C.woodPale : C.lacquer;
    const yAt = x => Hm * (1 - (2 * x / L) ** 2), slope = x => -8 * Hm * x / (L * L);
    for (let i = 0; i < n; i++) { const x = -L / 2 + (i + .5) * L / n; P.box(at(F, x, yAt(x) + .05 + r.jit(.008), 0, 0, 0, Math.atan(slope(x))), L / n + .02, .1, Wd, tone(C.woodPale, .8 + .25 * r())); } // the planks
    for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const x = -L / 2 + (i + .5) * L / n, ry = Math.atan(slope(x));
        P.box(at(F, x, yAt(x) - .2, s * (hw - .1), 0, 0, ry), L / n + .04, .4, .2, tone(lac, .9)); // the curved side beam
        P.box(at(F, x, yAt(x) + .95, s * hw, 0, 0, ry), L / n + .03, .1, .12, lac); P.box(at(F, x, yAt(x) + .5, s * hw, 0, 0, ry), L / n + .03, .07, .08, lac); }
      const posts = Math.max(2, Math.round(L / 1.8)); for (let k = 0; k <= posts; k++) { const x = -L / 2 + L * k / posts;
        P.box(at(F, x, yAt(x) + .55, s * hw), .16, 1.1, .16, lac); if (k === 0 || k === posts || k === posts / 2) P.box(at(F, x, yAt(x) + 1.2, s * hw), .22, .22, .22, tone(C.bronze, 1.5)); } } // the round caps, bronze
    for (const e of [-1, 1]) P.box(at(F, e * (L / 2 + .3), .3, 0), .8, .6, Wd + .4, tone(C.stone, 1));
    return finish(ctx, P, null);
  } });
