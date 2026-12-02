// Assets: the town buildings a guest trip stops at, beyond the farmhouses and the castle.
//   machiya   a two-storey townhouse (町屋): a lattice front (格子), a noren at the door, plaster above, a grey-tiled roof
//             with its ridge along the street; red paper lanterns and a black board fence for a teahouse (料亭)
//   sazaedo   Aizu's Sazaedo (さざえ堂, 1796): a hexagonal hall three storeys high whose inside is one double spiral
//             ramp; here its outside: the six-sided tiers of boards, each under its own roof, a small spire on top
//   station   a modern station building: a long low block, a band of glass, a deep canopy over the entrance
// Roofs are the castle parts' ribbed tile roofs (parts/castle.js tileRoof) in grey, walls the farmhouse parts' bays
// (parts/minka.js). Our own shapes; in metres, the front toward −z, on flat ground at y = 0.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';
import { Soft, place, V } from '../parts/soft.js';
import { minkaParts } from '../parts/minka.js';
import { tileRoof, plasterStorey } from '../parts/castle.js';

function finish(ctx, P, S, glow = null) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  add(P.geometry(), { roughness: .85 }); if (S.triangles) add(S.geometry(), { roughness: .9, side: THREE.DoubleSide });
  if (glow?.triangles) { const m = add(glow.geometry(), { roughness: .8 }); m.material.emissive = new THREE.Color(...ctx.look.albedo.glow).multiplyScalar(.45); m.name = 'lanterns'; }
  g.scale.setScalar(ctx.unit); return g;
}

defineAsset({
  name: 'machiya', label: '町屋（两层）',
  params: { width: { label: '门面宽（米）', min: 4, max: 12, step: .1, value: 7.3 }, depth: { label: '进深（米）', min: 5, max: 14, step: .1, value: 9 },
    lanterns: { label: '红灯笼', min: 0, max: 4, step: 1, value: 0 }, fence: { label: '黑板墙（料亭）', min: 0, max: 1, step: 1, value: 0 } },
  budget: { triangles: 60000 },
  build({ width, depth, lanterns, fence }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, K = minkaParts(C), P = new Pieces(), S = new Soft(), F = IDENTITY, hl = width / 2, hw = depth / 2, h1 = 3, h2 = 2.5;
    K.walls(P, F, hl, hw, h1, r, (side, i, n) => side === 0 ? (i === Math.floor(n / 2) ? 'door' : { kind: 'wall', window: true, low: .3 }) : 'wall', { low: .9 });
    // the lattice (koshi) over the whole front of the ground floor, the town's look
    for (let x = -hl + .2; x < hl - .1; x += .11) P.box(at(F, x, 1.25, -hw - .1), .045, 1.9, .05, tone(C.wood, .8 + .4 * r()));
    P.box(at(F, 0, 2.25, -hw - .1), width - .2, .08, .08, tone(C.wood, 1)); P.box(at(F, 0, .3, -hw - .1), width - .2, .08, .08, tone(C.wood, 1));
    // a lean-to roof over the ground floor's front (下屋), then the upper floor, set back, plaster with a low window
    tileRoof(S, P, r, C, { a: hl + .3, b: .9, o: .2, y: h1 + .15, a2: hl + .3, b2: .9, rise: .01, lift: .05, thick: .2, color: C.tile, fascia: C.wood });
    plasterStorey(P, r, C, hl - .1, hw - .3, h1 + .2, h1 + h2, { every: 2, win: [.5, 1.3], wh: .7, ww: 1.3 });
    tileRoof(S, P, r, C, { a: hl - .1, b: hw - .3, o: .9, y: h1 + h2, a2: Math.max(.5, hl - hw * .4), b2: 0, rise: (hw + .6) * .5, lift: .15, thick: .3, wall: [hl - .1, hw - .3], ridge: true, color: C.tile, fascia: C.wood });
    if (fence) for (const e of [-1, 1]) { P.box(at(F, e * (hl + 1.8), 1.1, -hw - .6), 3, 2.2, .1, tone(C.dark, 2.5)); P.box(at(F, e * (hl + 1.8), 2.25, -hw - .6), 3.2, .12, .3, tone(C.tile, 1.1)); }
    const L = new Soft(); L.root = 1e3;
    for (let i = 0; i < lanterns; i++) { const x = -hl + .6 + i * (width - 1.2) / Math.max(1, lanterns - 1); L.ball(place(x, 2.6, -hw - 1.05), .2, .3, .2, C.lantern); }
    return finish(ctx, P, S, L);
  },
});

defineAsset({
  name: 'sazaedo', label: '荣螺堂（六角三层）',
  params: { height: { label: '高（米）', min: 10, max: 20, step: .5, value: 16.5 } },
  budget: { triangles: 40000 },
  build({ height }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), tiers = 3, th = height * .25;
    // [est] the hall is about 16.5 m to the top of its spire (Aizu-Wakamatsu city); the tier widths are estimates
    let y = 0;
    for (let k = 0; k < tiers; k++) {
      const R = 3.6 - k * .7, h = th;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, a2 = (i + 1) / 6 * Math.PI * 2, mx = (Math.cos(a) + Math.cos(a2)) / 2 * R, mz = (Math.sin(a) + Math.sin(a2)) / 2 * R, len = R, ry = -Math.atan2(mz, mx) + Math.PI / 2;
        for (let j = 0; j < 7; j++) P.box(at(IDENTITY, mx, y + h / 2 + r.jit(.02), mz, ry, 0, r.jit(.01)).multiply(new THREE.Matrix4().makeTranslation(-len / 2 + len * (j + .5) / 7, 0, 0)), len / 7 - .02, h, .12, tone(C.woodGrey, .8 + .4 * r())); // boards, weathered grey
        P.box(at(IDENTITY, Math.cos(a) * R, y + h / 2, Math.sin(a) * R), .22, h + .1, .22, tone(C.wood, 1)); // the posts at the corners
        if (k === 0 && i === 4) P.box(at(IDENTITY, mx * 1.02, 1.1, mz * 1.02, ry), 1.2, 2.1, .06, C.dark); }
      // its roof: six sloping boards, shingled (copper-grey), out past the wall
      const Ro = R + 1.1, yr = y + h;
      for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * Math.PI * 2; for (let j = 0; j < 4; j++) { const d = Ro - j * (Ro - R * .45) / 4;
        P.box(at(IDENTITY, Math.cos(a) * d * .87, yr + j * .28, Math.sin(a) * d * .87, -a + Math.PI / 2, -.5, 0), Ro * 1.02 - j * .45, .08, .9, tone(C.slate, 1.6 + .5 * r())); } }
      y += h + .9;
    }
    S.root = 1e3; S.tube([V(0, y - .4, 0), V(0, y + 1.6, 0)], [.35, .05], () => tone(C.gold, .6), 6); S.ball(place(0, y + .2, 0), .55, .35, .55, tone(C.slate, 1.5));
    return finish(ctx, P, S);
  },
});

defineAsset({
  name: 'station', label: '车站（现代）',
  params: { length: { label: '长（米）', min: 20, max: 80, step: 1, value: 48 } },
  budget: { triangles: 6000 },
  build({ length: L }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY, hl = L / 2;
    P.box(at(F, 0, 3, 0, r.jit(.002)), L, 6, 14, tone(C.plasterWhite, .95)); P.box(at(F, 0, 6.2, 0), L + .6, .4, 14.6, tone(C.slate, 2));
    P.box(at(F, 0, 3.3, -7.02), L - 4, 2.2, .05, C.glass); for (let x = -hl + 3; x < hl - 2; x += 3) P.box(at(F, x, 3.3, -7.06), .12, 2.3, .06, tone(C.slate, 2.5)); // the band of glass
    P.box(at(F, 0, 4.6, -10), 16, .35, 6, tone(C.slate, 2.2)); for (const x of [-7, 7]) P.box(at(F, x, 2.3, -12.6), .3, 4.6, .3, tone(C.slate, 2)); // the canopy
    P.box(at(F, 0, 5.3, -7.1), 8, 1, .1, tone(C.jacketRed, 1)); // its name board
    return finish(ctx, P, S);
  },
});
