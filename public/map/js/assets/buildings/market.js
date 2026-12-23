// Assets: two things of a garden (art3 sights 12-13; the fish market that was here is in sight-fronts.js):
//   azumaya       a garden pavilion (東屋, 亭): four posts, a bench between two of them, a pyramid roof of thatch, tile or
//                 boards
//   taiko-bridge  an arched garden bridge (太鼓橋) of planks on a curved beam, its rails on posts with round caps (擬宝珠),
//                 in vermilion lacquer or plain wood
// In metres, on flat ground at y = 0, the front toward −z (a bridge spans x). Sizes [est]. Colours LOOK.albedo's
// (the bridge's vermilion the castle bridge's lacquer).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';
import { Soft } from '../parts/soft.js';
import { tileRoof } from '../parts/castle.js';

const F = IDENTITY, V = (x, y, z) => new THREE.Vector3(x, y, z);
function finish(ctx, P, S, roughness = .82) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness }); if (S && S.pos.length) add(S.geometry(), { roughness: .7, side: THREE.DoubleSide });
  g.scale.setScalar(ctx.unit); return g;
}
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
