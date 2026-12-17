// Assets: a Buddhist temple's buildings (art3 sights 12-13: Myosenji, Untoan, Saifukuji and Hotokusan were toy halls
// of one kind; the library had shrines, no temple), each put together piece by piece like the castle (parts/castle.js
// for the tiled roofs, the 入母屋 included):
//   temple-hall  the main hall (本堂): a stone podium, a raised floor with a veranda round it, posts in bays, lattice doors
//                across the front, plaster and boards on the sides, a band of brackets under deep eaves, a great tiled
//                入母屋 roof turned up at its corners, and a porch (向拝) on two posts over the front steps
//   pagoda       a pagoda (塔) of three or five storeys: each storey a little smaller, a door in each face's middle bay, a
//                balcony rail from the second storey up, each roof a deep tiled skirt turned up at its corners, and the
//                bronze spire (相輪) on the top roof: its base, the nine rings and the finial
//   sanmon       a temple's gate (山門): three bays on two rows of posts, the middle bay the way through, the side bays
//                closed by lattice; one storey under a 入母屋 roof, or two (楼門) with a balcony round the upper storey
// In metres, standing on flat ground at y = 0, the front toward −z. The sizes are [est], after photographs as remembered
// (a bay about 2.4 m; Myosenji's five-storey pagoda about 24 m to the spire's top); nothing measured. Colours are
// LOOK.albedo's: grey tile, the temple's weathered wood (templeWood), white plaster, stone, the spire's bronze.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { Soft } from '../parts/soft.js';
import { tileRoof, irimoyaRoof, beam } from '../parts/castle.js';

const F = IDENTITY, UP = new THREE.Vector3(0, 1, 0);
function finish(ctx, P, S) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness: .82 }); if (S && S.pos.length) add(S.geometry(), { roughness: .9, side: THREE.DoubleSide });
  g.scale.setScalar(ctx.unit); return g;
}
// a stone podium in coursed blocks round ±a × ±b, h high (its top at y = h)
function podium(P, r, C, a, b, h) {
  P.box(at(F, 0, h / 2 - .05, 0, r.jit(.004)), 2 * a - .1, h - .1, 2 * b - .1, tone(C.stone, .8 + .1 * r()));
  for (const [sx, sz, len, ry] of [[0, -1, 2 * a, 0], [0, 1, 2 * a, 0], [-1, 0, 2 * b, Math.PI / 2], [1, 0, 2 * b, Math.PI / 2]]) {
    const n = Math.max(2, Math.round(len / 1.4)), w = len / n;
    for (let i = 0; i < n; i++) { const u = -len / 2 + w * (i + .5); P.box(at(F, sx ? sx * a : u, h / 2, sz ? sz * b : u, ry), w - .04, h, .2, tone(C.stone, .85 + .3 * r())); }
    P.box(at(F, sx * a, h - .04, sz * b, ry), len + .1, .12, .3, tone(C.stonePale, .9)); // the cap course
  }
}
// rafters (垂木) under an eave: from the wall's top out to the eave, every `pitch`, round ±a × ±b out to ±(a+o) × ±(b+o)
function rafters(P, C, a, b, o, yWall, yEave, col) {
  const sides = [[0, -1, a, b], [0, 1, a, b], [-1, 0, b, a], [1, 0, b, a]];
  for (const [sx, sz, half, depth] of sides) for (let u = -half - o * .6; u <= half + o * .6; u += .45) {
    const p0 = new THREE.Vector3(sx ? sx * depth : u, yWall, sz ? sz * depth : u), p1 = new THREE.Vector3(sx ? sx * (depth + o) : u, yEave, sz ? sz * (depth + o) : u);
    beam(P, p0, p1, sx ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), .13, .14, col, 0, null);
  }
}
// a lean-to roof (向拝の屋根, a gate's lower skirt) from the wall line z0 at y0 down to the eave z1 at y1, ±half wide:
// a deck in the tile's dark under round-tile ribs, a fascia board at the eave
function leanRoof(P, r, C, half, z0, y0, z1, y1, color, fascia) {
  const len = Math.hypot(z1 - z0, y1 - y0), tilt = Math.atan2(y0 - y1, Math.abs(z1 - z0)) * Math.sign(z1 - z0), zc = (z0 + z1) / 2, yc = (y0 + y1) / 2;
  P.box(at(F, 0, yc, zc, 0, tilt), 2 * half, .22, len, tone(color, .55));
  for (let x = -half + .17; x < half; x += .34) P.box(at(F, x, yc + .14, zc, 0, tilt), .15, .1, len, tone(color, .85 + .3 * r()));
  P.box(at(F, 0, y1 - .12, z1), 2 * half + .1, .3, .14, fascia);
  P.box(at(F, 0, y0 + .2, z0), 2 * half + .1, .3, .4, tone(color, .8));
}
// a balcony rail (高欄) round ±a × ±b at the floor y
function railRound(P, a, b, y, col) {
  for (const [sx, sz, len] of [[0, -1, 2 * a], [0, 1, 2 * a], [-1, 0, 2 * b], [1, 0, 2 * b]]) {
    const ry = sx ? Math.PI / 2 : 0, n = Math.max(2, Math.round(len / 1.2));
    P.box(at(F, sx * a, y + .85, sz * b, ry), len + .1, .1, .12, col); P.box(at(F, sx * a, y + .4, sz * b, ry), len, .07, .08, col);
    for (let i = 0; i <= n; i++) { const u = -len / 2 + len * i / n; P.box(at(F, sx ? sx * a : u, y + .45, sz ? sz * b : u), .12, .9, .12, col); }
  }
}
// one storey's walls round ±a × ±b from y0 to y1: posts every bay, a door of lattice in the front's (and, all round, each
// face's) middle bay, plaster above boards elsewhere; `front`: lattice doors across the whole front (a hall's 蔀戸)
function storey(P, r, C, a, b, y0, y1, { doorsAllRound = false, front = false, wood = C.templeWood } = {}) {
  const h = y1 - y0, sides = [[0, -1, a, 0], [0, 1, a, Math.PI], [-1, 0, b, -Math.PI / 2], [1, 0, b, Math.PI / 2]];
  sides.forEach(([sx, sz, half, ry], side) => { const n = Math.max(1, Math.round(2 * half / 2.4)), bay = 2 * half / n, depth = sx ? a : b;
    for (let i = 0; i <= n; i++) { const u = -half + bay * i; P.box(at(F, sx ? sx * depth : u, y0 + h / 2, sz ? sz * depth : u), .32, h, .32, tone(wood, .9 + .2 * r())); }
    for (let i = 0; i < n; i++) { const u = -half + bay * (i + .5), cx = sx ? sx * (depth - .04) : u, cz = sz ? sz * (depth - .04) : u, M = at(F, cx, 0, cz, ry);
      const door = (side === 0 && (front || i === (n - 1) / 2 || (n % 2 === 0 && Math.abs(i - (n - 1) / 2) < 1))) || (doorsAllRound && Math.abs(i - (n - 1) / 2) < .6);
      if (door) { P.box(at(M, 0, y0 + h * .45, 0), bay - .3, h * .82, .1, tone(C.templeWoodDark, 1.4)); // a lattice door: dark ground, a grid of pale bars
        for (let k = 1; k < 6; k++) P.box(at(M, -bay / 2 + .15 + (bay - .3) * k / 6, y0 + h * .45, -.06), .05, h * .8, .05, tone(wood, 1.15));
        for (let k = 1; k < 7; k++) P.box(at(M, 0, y0 + h * .05 + h * .8 * k / 7, -.06), bay - .3, .05, .05, tone(wood, 1.15)); }
      else { P.box(at(M, 0, y0 + h * .3, 0), bay - .3, h * .6, .12, tone(wood, .95 + .1 * r())); P.box(at(M, 0, y0 + h * .78, 0), bay - .3, h * .36, .12, tone(C.plasterWhite, .95 + .05 * r())); } }
    for (const y of [y0 + .1, y1 - .25]) P.box(at(F, sx * depth, y, sz * depth, sx ? Math.PI / 2 : 0), 2 * half + .4, .22, .36, tone(wood, .85)); });
  // the bracket band (組物): a block over each post and a run of small blocks between, under the eave
  for (const [sx, sz, half] of sides) { const depth = sx ? a : b; for (let u = -half; u <= half + .01; u += .6) P.box(at(F, sx ? sx * (depth + .15) : u, y1 + .12, sz ? sz * (depth + .15) : u), .34, .24, .34, tone(C.templeWoodDark, 1.2)); }
}

// the hall's front lit at night (lamplight through the lattice doors of its middle bays), [x, y, z, width, height] on
// its front (−z), from the builder's own floor and sizes
export function templeFront({ length: L, width: W, height: H }) { return [[0, 1.1 + H * .45, -W / 2 - .12, Math.min(L * .5, 7.2), H * .55]]; }
defineAsset({ name: 'temple-hall', label: '寺院本堂（入母屋、向拜）', budget: { triangles: 100000 },
  params: { length: { label: '面宽（米）', min: 8, max: 30, step: .5, value: 15 }, width: { label: '进深（米）', min: 6, max: 24, step: .5, value: 12.5 },
    height: { label: '檐高（米，从地板）', min: 3, max: 8, step: .1, value: 4.6 }, porch: { label: '向拜（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 } },
  build({ length: L, width: W, height: H, porch }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), a = L / 2, b = W / 2, FL = 1.1, wood = C.templeWood;
    podium(P, r, C, a + 2, b + 2, .6);
    for (let i = 0, n = Math.round((2 * a + 2.6) / .3); i < n; i++) P.box(at(F, -a - 1.3 + (i + .5) * (2 * a + 2.6) / n, FL - .05, 0), (2 * a + 2.6) / n - .02, .1, 2 * b + 2.6, tone(wood, .8 + .25 * r())); // the veranda's boards
    for (let x = -a; x <= a + .01; x += 2 * a / Math.max(1, Math.round(2 * a / 2.4))) for (const z of [-b - 1.1, b + 1.1]) P.box(at(F, x, (.6 + FL) / 2, z), .2, FL - .6, .2, tone(wood, .8)); // its stilts
    railRound(P, a + 1.2, b + 1.2, FL, tone(wood, 1.1));
    storey(P, r, C, a, b, FL, FL + H, { front: true });
    for (let i = 0; i < 5; i++) { const t = (i + .5) / 5; P.box(at(F, 0, FL * t, -b - 1.3 - 1.6 * t), 4.4, .14, .5, tone(C.stone, .95)); } // the steps up the front
    const eave = FL + H + .45, o = 2.4;
    rafters(P, C, a, b, o, FL + H + .25, eave - .2, tone(wood, .95));
    irimoyaRoof(S, P, r, C, { a, b, y: eave, o, pitch: .66, upper: 1.15, lift: .6, upperLift: .3, thick: .4, wall: false, gableEnd: wood, pendant: tone(wood, 1.3), fascia: wood });
    if (porch) { const z1 = -b - o - 2.6, yTop = eave + .4, y1 = eave - .5; // the porch: two posts before the steps, the roof run on over them
      for (const s of [-1, 1]) { P.box(at(F, s * 2.4, (y1 - .2) / 2, z1 + .8), .34, y1 - .2, .34, tone(wood, 1.05)); P.box(at(F, s * 2.4, .1, z1 + .8), .7, .2, .7, tone(C.stone, 1.1)); }
      P.box(at(F, 0, y1 - .35, z1 + .8), 5.4, .3, .3, tone(wood, 1)); for (const s of [-1, 1]) P.box(at(F, s * 2.4, y1 - .1, z1 + 1.6), .2, .2, 1.8, tone(wood, .9));
      leanRoof(P, r, C, 3.3, -b - o + .4, yTop, z1, y1, C.tile, tone(wood, .95)); }
    return finish(ctx, P, S);
  } });

defineAsset({ name: 'pagoda', label: '塔（三重／五重，相轮）', budget: { triangles: 90000 },
  params: { storeys: { label: '层数', min: 3, max: 5, step: 2, value: 5 }, base: { label: '底层面宽（米）', min: 4, max: 9, step: .1, value: 6 } },
  build({ storeys: N, base }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), wood = C.templeWood, shrink = N > 3 ? .075 : .1;
    podium(P, r, C, base / 2 + 1.4, base / 2 + 1.4, .7);
    const half = i => base / 2 * (1 - shrink * i), o = base * .36;
    let y = .7;
    for (let i = 0; i < N; i++) { const a = half(i), h = i ? 2.2 : 3, last = i === N - 1;
      if (i) railRound(P, a + .5, a + .5, y, tone(wood, 1.1));
      storey(P, r, C, a, a, y, y + h, { doorsAllRound: true });
      const eave = y + h + .5, next = last ? .35 : half(i + 1), rise = last ? (a + o) * .62 : 1.1;
      rafters(P, C, a, a, o, y + h + .3, eave - .15, tone(wood, .95));
      tileRoof(S, P, r, C, { a, b: a, o, y: eave, a2: next, b2: next, rise, lift: .75, thick: .32, color: C.tile, fascia: wood });
      y = last ? eave + rise : eave + rise * .55; }
    // the spire (相輪): its square base (露盤), the inverted bowl, the nine rings on the mast, the finial
    P.box(at(F, 0, y + .25, 0), 1.2, .5, 1.2, tone(C.bronze, 1.1));
    S.ball(new THREE.Matrix4().setPosition(0, y + .7, 0), .55, .35, .55, C.bronze);
    S.tube([new THREE.Vector3(0, y + .5, 0), new THREE.Vector3(0, y + 7.2, 0)], [.13, .09], () => C.bronze, 6);
    for (let k = 0; k < 9; k++) S.ball(new THREE.Matrix4().setPosition(0, y + 1.6 + k * .5, 0), .5 - k * .02, .08, .5 - k * .02, tone(C.bronze, 1.15));
    S.ball(new THREE.Matrix4().setPosition(0, y + 6.6, 0), .32, .5, .32, tone(C.bronze, 1.2)); S.ball(new THREE.Matrix4().setPosition(0, y + 7.35, 0), .18, .25, .18, tone(C.gold, .8));
    return finish(ctx, P, S);
  } });

defineAsset({ name: 'sanmon', label: '山门（一层或两层楼门）', budget: { triangles: 50000 },
  params: { width: { label: '面宽（米）', min: 6, max: 16, step: .5, value: 9.5 }, storeys: { label: '层数', min: 1, max: 2, step: 1, value: 2 }, paint: { label: '（0 素木 / 1 朱漆：赤门）', min: 0, max: 1, step: 1, value: 0 } },
  build({ width: Wd, storeys, paint }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), wood = paint ? C.lacquer : C.templeWood, a = Wd / 2, b = 2.4, bay = Wd / 3, h = 4.2;
    podium(P, r, C, a + .8, b + .8, .35);
    for (let i = 0; i < 4; i++) for (const z of [-b, 0, b]) if (z === 0 ? i % 3 !== 0 : true) P.box(at(F, -a + bay * i, .35 + h / 2, z), .38, h, .38, tone(wood, .9 + .2 * r())); // the posts: the outer rows, the two middle ones at the ends
    for (const s of [-1, 1]) { const x = s * bay; // the side bays closed by lattice, front and back; the guardian's dark bay inside
      for (const z of [-b, b]) { P.box(at(F, x, .35 + h * .45, z), bay - .4, h * .8, .1, tone(C.templeWoodDark, 1.3));
        for (let k = 1; k < 8; k++) P.box(at(F, x - bay / 2 + .2 + (bay - .4) * k / 8, .35 + h * .45, z - Math.sign(z) * .07), .06, h * .78, .06, tone(wood, 1.2)); }
      P.box(at(F, s * a, .35 + h / 2, 0), .12, h, 2 * b, tone(C.plasterWhite, .95)); }
    for (const z of [-b, b]) for (const y of [.35 + h - .3, .35 + h * .55]) P.box(at(F, 0, y, z), Wd + .4, .26, .3, tone(wood, .85));
    for (const s of [-1, 1]) P.box(at(F, s * a, .35 + h - .3, 0), .3, .26, 2 * b + .4, tone(wood, .85));
    let top = .35 + h;
    if (storeys > 1) { // the lower roof, a skirt up to the upper storey, its balcony and the upper storey
      const a2 = a - .4, b2 = b - .4;
      tileRoof(S, P, r, C, { a, b, o: 1.4, y: top + .4, a2: a2 + .3, b2: b2 + .3, rise: .9, lift: .45, thick: .3, color: C.tile, fascia: wood });
      rafters(P, C, a, b, 1.4, top + .2, top + .25, tone(wood, .95));
      top += 1.3; railRound(P, a2 + .5, b2 + .5, top, tone(wood, 1.1));
      storey(P, r, C, a2, b2, top, top + 3, { doorsAllRound: true }); top += 3; }
    const eave = top + .45;
    rafters(P, C, a - (storeys > 1 ? .4 : 0), b - (storeys > 1 ? .4 : 0), 1.9, top + .25, eave - .2, tone(wood, .95));
    irimoyaRoof(S, P, r, C, { a: a - (storeys > 1 ? .4 : 0), b: b - (storeys > 1 ? .4 : 0), y: eave, o: 1.9, pitch: .66, upper: 1.15, lift: .55, upperLift: .3, thick: .36, wall: false, gableEnd: wood, pendant: tone(wood, 1.3), fascia: wood });
    return finish(ctx, P, S);
  } });
