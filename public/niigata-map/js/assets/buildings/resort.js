// Assets: the big buildings of the ski resorts, as the map's far landmarks show them (redesign 12-12: they were boxes
// laid straight into spotmodels.js, in colours written there, and could not be seen on the stage).
//   ski-hotel     a resort hotel: long joined slabs stepping up to one tower, window bands, brick-red parapet caps
//                 (Naeba's: the Prince hotel at the foot of the hill is what the place is known by from afar)
//   station-hall  a station hall under a barrel roof, its platform and a train alongside (GALA Yuzawa: the ski hill
//                 you step onto from the Shinkansen)
// In metres, on flat ground at y = 0, the long side along x, the front toward −z. Drawn plain on purpose: they are
// seen from a county away, so what has to read is the outline and the bands, nothing thinner than a storey. The sizes
// are the map's models' (one model unit 45 m), which are about the real ones [est, no plan measured].
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';

function finish(ctx, P, roughness = .8) {
  const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness }));
  m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(ctx.unit); return g;
}

// The slabs as shares of the tower's height: [x, z, height, width] (x, z, width in metres at a tower of 65 m; they
// scale with it). The front slab is the long low one, the tower stands at the back.
const SLABS = [[-9, -5.4, .48, 22.5], [12.6, -9, .66, 15.3], [27, -4.5, .38, 18.9], [.9, 9.9, 1, 13.5]];
defineAsset({ name: 'ski-hotel', label: '滑雪场酒店（苗场）', budget: { triangles: 2400 },
  params: { height: { label: '塔楼高（米）', min: 30, max: 90, step: 1, value: 65 }, depth: { label: '进深（米）', min: 10, max: 22, step: .5, value: 14.4 } },
  build({ height: H, depth: D }, ctx) { const A = ctx.look.albedo.spot, P = new Pieces(), F = IDENTITY, k = H / 65, floor = 6.3 * k, r = rng(ctx.seed), v = c => tone(c, .95 + .1 * r()); // (each slab and band a shade of its own)
    for (const [x, z, share, w] of SLABS) { const h = H * share, X = x * k, Z = z * k, W = w * k;
      P.box(at(F, X, h / 2, Z, r.jit(.01)), W + r.jit(.4), h, D, v(A.hotelWall));
      for (let y = floor; y < h - floor * .4; y += floor) P.box(at(F, X, y - .4 * k, Z), W + .5, 1.6 * k, D + .5, v(A.hotelBand)); // the window bands, standing proud of the wall
      P.box(at(F, X, h + 1.35 * k, Z), W + 1.4, 2.7 * k, D + 1.4, v(A.hotelCap)); }                                              // the parapet cap
    return finish(ctx, P); } });

defineAsset({ name: 'station-hall', label: '车站大厅（拱顶，GALA 汤泽）', budget: { triangles: 2400 },
  params: { length: { label: '长（米）', min: 20, max: 80, step: 1, value: 40.5 }, train: { label: '列车（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 } },
  build({ length: L, train }, ctx) { const A = ctx.look.albedo.spot, H = ctx.look.albedo.house, P = new Pieces(), F = IDENTITY, k = L / 40.5, r = rng(ctx.seed), v = c => tone(c, .95 + .1 * r());
    const W = 18.9 * k, h = 15.3 * k, R = W / 2;
    P.box(at(F, 0, h / 2, 0), L + r.jit(.3), h, W, H.plaster); P.box(at(F, 0, h * .5 + 2.25 * k, 0), L + .4, 4.5 * k, W + .4, A.glassBand); // the hall and its glass band
    // the barrel roof: a half drum along x, in staves (the stave's own width so the faces meet)
    const n = 12; for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI, y = h + Math.sin(a) * R, z = Math.cos(a) * R;
      P.box(at(F, 0, y, z, 0, Math.PI / 2 - a), L + 1, .5 * k, Math.PI * R / n + .1, v(A.roofBlue)); } // (each stave a shade of its own)
    for (const e of [-1, 1]) for (let j = 0; j < 6; j++) { const y0 = j / 6 * R, y1 = (j + 1) / 6 * R, w = 2 * Math.sqrt(R * R - y0 * y0); // its two ends, closed
      P.box(at(F, e * (L / 2 + .2), h + (y0 + y1) / 2, 0), .4, y1 - y0 + .05, w, A.roofBlue); }
    P.box(at(F, 0, .9 * k, 15.3 * k), L * 1.1, 1.8 * k, 7.2 * k, A.stone);                                                    // the platform
    if (train) { const tl = L * .97, r = 2.5 * k;                                                                              // the train: a long car and its band
      P.box(at(F, 0, 4.5 * k, 15.3 * k), tl, r * 2, r * 2, H.plaster); P.box(at(F, 0, 4.5 * k, 15.3 * k), tl * .9, 1 * k, r * 2 + .1, A.trainBand); }
    // the gondola's base station on the hall's uphill end (−x): a box under a flat blue roof
    P.box(at(F, -11.25 * k, h + 3.6 * k, -4.5 * k), 13.5 * k, 7.2 * k, 11.7 * k, H.plaster);
    P.box(at(F, -11.25 * k, h + 7.9 * k, -4.5 * k), 14.4 * k, 1.35 * k, 12.6 * k, A.roofBlue);
    return finish(ctx, P); } });
