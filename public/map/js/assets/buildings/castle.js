// Assets: Tsuruga Castle in Aizu-Wakamatsu (鶴ヶ城). The keep (天守) on its stone base with the long turret (走長屋) and
// the Hoshii turret (干飯櫓) joined to it, and the Rōka bridge (廊下橋). Shapes after the real castle; where the
// sources give numbers they are used, where they do not the number is an estimate and says so (KEEP below).
// Built from the castle parts (parts/castle.js): rounded stones, plastered storeys, ribbed red-tile roofs. In metres,
// y up, the foot of the stone base at y = 0, the keep's main face (south) toward −z.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, tone } from '../parts/pieces.js';
import { Soft } from '../parts/soft.js';
import { stoneFace, plasterStorey, tileRoof, gable, shachi, beam } from '../parts/castle.js';

// The keep. Five storeys seen from outside (層塔型五重五階), each smaller than the one below.
//   base: the stone base (天守台), 11 m of rough fieldstone (野面積み); `setback` how far its face steps back from foot to top
//   storeys: half widths (x, z), floor-to-floor height, the eave's overhang, a window in so many bays, gables (千鳥破風)
// Sourced: 5 roofs, 11 m base, a building of about 25 m above it (36 m in all), red glazed tile, white plaster, gables on
// the 2nd and 3rd storeys. Estimated (no survey found): the first storey about 22 × 20 m, how fast the storeys narrow,
// each storey's height, the overhangs, the base's setback, how many windows. js/scenes/tsurugajo.js lists the sources.
export const KEEP = Object.freeze({
  base: { h: 11, setback: 2.6 },
  storeys: [
    { a: 11.0, b: 10.0, h: 4.6, o: 1.9, every: 2 },
    { a: 9.6, b: 8.6, h: 4.0, o: 1.8, every: 2, gables: 1 },
    { a: 8.1, b: 7.1, h: 3.8, o: 1.7, every: 2, gables: 2 },
    { a: 6.6, b: 5.6, h: 3.6, o: 1.6, every: 1 },
    { a: 5.2, b: 4.3, h: 3.8, o: 1.6, every: 1 },
  ],
});

function finish(ctx, P, S) {
  const g = new THREE.Group(), add = (geo, o) => { const m = new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(P.geometry(), { roughness: .8, flat: false }); add(S.geometry(), { roughness: .9, side: THREE.DoubleSide });
  g.scale.setScalar(ctx.unit); return g;
}
// a rectangle of stone wall: four faces round ±a × ±b at its foot, `h` high, stepping back `setback`
function stoneBlock(S, r, C, cx, cz, a, b, h, setback, y = 0, size = 1) {
  const c = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]) => new THREE.Vector3(cx + x, y, cz + z));
  // faces turned outward (parts/castle.js stoneFace: the left of A → B)
  const ring = [c[0], c[3], c[2], c[1]];
  let n = 0; for (let i = 0; i < 4; i++) n += stoneFace(S, r, C, ring[i], ring[(i + 1) % 4], h, setback, { index: i, size });
  // the top, a little below the storey's floor
  const top = tone(C.stone, .7); const t = [[-a + setback, -b + setback], [a - setback, -b + setback], [a - setback, b - setback], [-a + setback, b - setback]].map(([x, z]) => new THREE.Vector3(cx + x, y + h - .05, cz + z));
  for (const i of [0, 2, 1, 0, 3, 2]) S.put(t[i], new THREE.Vector3(0, 1, 0), top);
  return n;
}

// A storey and its roof. `next` is the storey above (its walls are where this roof meets), or null at the top.
function storey(S, P, r, C, s, next, y0, last, color = null) {
  const yEave = y0 + s.h - .2, wallTop = yEave - .55;
  plasterStorey(P, r, C, s.a, s.b, y0, wallTop + .1, { every: s.every, win: [s.h * .32, s.h * .32 + 1.05] });
  if (!last) {
    const run = s.b + s.o - next.b, rise = run * .46;
    const roof = tileRoof(S, P, r, C, { a: s.a, b: s.b, o: s.o, y: yEave, a2: next.a, b2: next.b, rise, wall: [s.a, s.b], color });
    if (s.gables) for (const side of [0, 2]) {
      const span = s.gables === 1 ? [0] : [-s.a * .45, s.a * .45];
      for (const u of span) gable(S, P, r, C, roof.surf, side, u, s.gables === 1 ? 2.6 : 1.9, s.gables === 1 ? 2.6 : 2.0, { color });
    }
    if (s.gables === 2) for (const side of [1, 3]) gable(S, P, r, C, roof.surf, side, 0, 2.2, 2.2, { color });
    return yEave + rise * .62; // the next floor stands a little below where this roof meets its wall
  }
  // the top: a hip-and-gable roof (入母屋). A hipped skirt up to an inner rectangle, a gable roof over that.
  const skirt = (s.b + s.o) * .5, rise1 = skirt * .55, a2 = s.a * .82, b2 = s.b * .52;
  tileRoof(S, P, r, C, { a: s.a, b: s.b, o: s.o, y: yEave, a2, b2, rise: rise1, wall: [s.a, s.b], lift: .9, color });
  const y1 = yEave + rise1, ridgeRise = b2 * .95;
  const top = tileRoof(S, P, r, C, { a: a2 - .6, b: b2 - .1, o: .6, y: y1 - .1, a2: a2 - .3, b2: 0, rise: ridgeRise + .1, lift: .25, thick: .25, ridge: true, color });
  // the gable ends: white plaster triangles at ±x, a dark ornament under the apex
  for (const e of [-1, 1]) { const x = e * (a2 - .6), tri = [new THREE.Vector3(x, y1, -b2 + .2), new THREE.Vector3(x, y1, b2 - .2), new THREE.Vector3(x, top.top - .1, 0)], n = new THREE.Vector3(e, 0, 0);
    for (const p of e > 0 ? [tri[0], tri[2], tri[1]] : tri) S.put(p, n, tone(C.plasterWhite, .95));
    P.box(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x + e * .05, top.top - ridgeRise * .4, 0), .7, .8, .08, tone(C.wood, 1.4)); }
  for (const e of [-1, 1]) shachi(S, C, e * (a2 - .4), top.top + .5, 0, 1.35, e);
  return top.top;
}

// storeys: 5 is Aizu's keep as above. Fewer keeps the upper storeys (3: the top three, a first storey of about
// 16 × 14 m) on a base lower in proportion: the small concrete keeps built as museums in the Shōwa years (長岡の
// 悠久山・郷土史料館 is one: three roofs, white walls, grey tile). tile: 0 Aizu's red, 1 the ordinary grey (いぶし瓦), 2 vermilion
// lacquer (宝徳山稲荷大社: the shrine's great hall rising in tiers like a keep, white walls under vermilion roofs).
defineAsset({
  name: 'tenshu', label: '天守（鹤之城；层数和瓦色可改）',
  params: { scale: { label: '比例', min: .5, max: 1.2, step: .05, value: 1 },
    storeys: { label: '层数（5 是鹤之城）', min: 3, max: 5, step: 1, value: 5 },
    tile: { label: '瓦色（0 红瓦，1 灰瓦，2 朱漆：城一样的神社殿）', min: 0, max: 2, step: 1, value: 0 } },
  budget: { triangles: 260000 },
  build({ scale, storeys = 5, tile = 0 }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), K = KEEP;
    const n = Math.round(storeys), list = K.storeys.slice(K.storeys.length - n), s0 = list[0], color = [null, C.tile, C.lacquer][Math.round(tile)];
    // the stone base: its top carries the first storey with a narrow walk round it
    const k = n / K.storeys.length, baseH = K.base.h * k, setback = K.base.setback * k;
    const ba = s0.a + setback + .5, bb = s0.b + setback + .5;
    stoneBlock(S, r, C, 0, 0, ba, bb, baseH, setback);
    let y = baseH;
    for (let i = 0; i < n; i++) y = storey(S, P, r, C, list[i], list[i + 1], y, i === n - 1, color);
    const g = finish(ctx, P, S); g.scale.multiplyScalar(scale); g.userData.top = y * scale; g.userData.base = [ba, bb]; return g;
  },
});

// A turret or a long turret (櫓, 長屋) of the castle: one to three storeys of plaster under tile, on a stone footing
// `footing` high. The joined turrets of Aizu's keep (続櫓, 南走長屋) are one storey; the Hoshii turret (干飯櫓) two
// (5 × 4 ken below, 4 × 3 above; Aizu-Wakamatsu city). gate: an opening through the footing (the Kurogane gate, 鉄門).
// Three storeys is the turret that stood for a keep (御三階櫓: 新発田城, 高田城の三重櫓): each storey steps in by the
// same amount on every side, dolphins on the ridge. tile: 0 Aizu's red, 1 the ordinary grey. tee: the top ridge is a T
// (丁字形), a second ridge running out to the front with a third dolphin on it, as on Shibata's turret alone.
// [est: the three-storey storeys' heights and how far they step in]
defineAsset({
  name: 'yagura', label: '橹 / 长屋（一到三层）',
  params: { length: { label: '长（米）', min: 6, max: 40, step: .5, value: 33 }, width: { label: '宽（米）', min: 4, max: 14, step: .1, value: 5.6 },
    storeys: { label: '层数', min: 1, max: 3, step: 1, value: 1 }, footing: { label: '石垣高（米）', min: 0, max: 6, step: .1, value: 1.6 }, gate: { label: '城门', min: 0, max: 1, step: 1, value: 0 },
    tile: { label: '瓦色（0 红瓦，1 灰瓦）', min: 0, max: 1, step: 1, value: 0 }, tee: { label: '丁字脊三鯱（只对三层）', min: 0, max: 1, step: 1, value: 0 } },
  budget: { triangles: 90000 },
  build({ length, width, storeys, footing, gate, tile = 0, tee = 0 }, ctx) {
    // (three storeys: a turret, not a long house; no longer than 16 m)
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), hl = storeys > 2 ? Math.min(length / 2, 8) : length / 2, hw = width / 2, color = Math.round(tile) ? C.tile : null;
    if (footing > .2) stoneBlock(S, r, C, 0, 0, hl + .6, hw + .6, footing, Math.min(.8, footing * .2), 0, .8);
    if (gate) { const gw = Math.min(5, length * .35); P.box(new THREE.Matrix4().setPosition(0, footing / 2 + .3, 0), gw, footing + .2, width + 1.4, C.dark);
      for (const e of [-1, 1]) { P.box(new THREE.Matrix4().setPosition(e * gw * .3, footing * .45 + .3, -hw - .75), gw * .56, footing * .9, .25, tone(C.slate, 1.4));
        for (let k = 0; k < 6; k++) P.box(new THREE.Matrix4().setPosition(e * gw * .3, .7 + k * footing * .15, -hw - .9), gw * .56, .06, .06, tone(C.slate, 2.2)); } } // iron-clad gate leaves
    const y0 = footing, h1 = storeys > 1 ? 4.2 : 3.6;
    if (storeys > 2) {
      const step = Math.min(hl, hw) * .2, extra = [];
      let a = hl, b = hw, y = y0;
      for (let i = 0; i < 3; i++) { const h = [4.2, 3.6, 3.4][i];
        plasterStorey(P, r, C, a, b, y, y + h - .5, { every: i ? 1 : 2, win: [h * .3, h * .3 + 1] });
        if (i < 2) { tileRoof(S, P, r, C, { a, b, o: 1.4, y: y + h - .1, a2: a - step, b2: b - step, rise: 1.4, wall: [a, b], color }); a -= step; b -= step; y += h + .85; }
        else { const rise = (b + 1.3) * .62, a2 = Math.max(.5, a - b * .5), top = tileRoof(S, P, r, C, { a, b, o: 1.3, y: y + h - .1, a2, b2: 0, rise, wall: [a, b], ridge: true, color }).top;
          for (const e of [-1, 1]) shachi(S, C, e * (a2 - .2), top + .3, 0, 1.0, e);
          if (tee) { // the second ridge, to the front: a small ridged roof built along x and turned a quarter
            const P2 = new Pieces(), S2 = new Soft(), run = b + 1.3, half = Math.min(a * .55, 2.6), rise2 = rise - .25;
            tileRoof(S2, P2, r, C, { a: run / 2, b: half, o: .3, y: 0, a2: run / 2 - .2, b2: 0, rise: rise2, lift: .15, thick: .25, ridge: true, color });
            shachi(S2, C, run / 2 - .3, rise2 + .3, 0, 1.0, 1);
            const g2 = finish({ ...ctx, unit: 1 }, P2, S2); g2.rotation.y = Math.PI / 2; g2.position.set(0, y + h - .1 + (rise - rise2), -run / 2); extra.push(g2); } } }
      const g = finish(ctx, P, S); extra.forEach(e => g.add(e)); return g;
    }
    plasterStorey(P, r, C, hl, hw, y0, y0 + h1 - .5, { every: 2, win: [1.3, 2.3] });
    if (storeys > 1) {
      const a2 = hl * .8, b2 = hw * .75;
      tileRoof(S, P, r, C, { a: hl, b: hw, o: 1.5, y: y0 + h1 - .1, a2, b2, rise: 1.5, wall: [hl, hw], color });
      const y2 = y0 + h1 + .9; plasterStorey(P, r, C, a2, b2, y2, y2 + 3.2, { every: 2, win: [.9, 1.9] });
      tileRoof(S, P, r, C, { a: a2, b: b2, o: 1.4, y: y2 + 3.6, a2: Math.max(.5, a2 - b2 * .6), b2: 0, rise: (b2 + 1.4) * .62, wall: [a2, b2], ridge: true, color });
    } else tileRoof(S, P, r, C, { a: hl, b: hw, o: 1.1, y: y0 + h1, a2: Math.max(.5, hl - hw * .4), b2: 0, rise: (hw + 1.1) * .6, wall: [hl, hw], lift: .4, ridge: true, color });
    return finish(ctx, P, S);
  },
});

// The Rōka bridge (廊下橋): a wooden bridge across the inner moat on stone piers, its rails lacquered red, a fat
// round post-cap (擬宝珠) on every post. 19.1 m long, 5.5 m wide, all hinoki, rebuilt 2018 (the builder's record); the
// piers and the posts' spacing are estimates. length: from bank to bank; height: the deck above the water.
defineAsset({
  name: 'rokabashi', label: '廊下桥',
  params: { length: { label: '长（米）', min: 12, max: 50, step: 1, value: 19 }, width: { label: '宽（米）', min: 2, max: 7, step: .1, value: 5.5 }, height: { label: '桥面高（米）', min: 1, max: 20, step: .1, value: 14 } },
  budget: { triangles: 40000 },
  build({ length: L, width: W, height: H }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), hl = L / 2, hw = W / 2, X = new THREE.Vector3(1, 0, 0);
    const arch = x => H + .35 * (1 - (x / hl) ** 2); // the deck rises a little to the middle
    // the piers: wooden legs in pairs every few metres, braced, standing in the water
    const spans = Math.max(3, Math.round(L / 5.5));
    for (let i = 1; i < spans; i++) { const x = -hl + L * i / spans;
      for (const e of [-1, 1]) P.box(new THREE.Matrix4().makeRotationZ(r.jit(.012)).setPosition(x + r.jit(.03), (arch(x) - 3) / 2, e * (hw - .3)), .34, arch(x) + 3, .34, tone(C.wood, .9 + .3 * r()));
      P.box(new THREE.Matrix4().setPosition(x, arch(x) - .9, 0), .2, .2, W - .4, tone(C.wood, 1.1));
      beam(P, new THREE.Vector3(x, .5, -hw + .3), new THREE.Vector3(x, arch(x) - 1, hw - .3), X, .14, .14, tone(C.wood, .9), 0, X); }
    // beams and the deck of boards across
    for (const e of [-1, -.35, .35, 1]) for (let i = 0; i < 12; i++) { const xa = -hl + L * i / 12, xb = -hl + L * (i + 1) / 12;
      beam(P, new THREE.Vector3(xa, arch(xa) - .35, e * (hw - .35)), new THREE.Vector3(xb, arch(xb) - .35, e * (hw - .35)), new THREE.Vector3(0, 0, 1), .3, .4, tone(C.wood, .85 + .2 * r()), 0); }
    for (let x = -hl; x < hl; x += .3) P.box(new THREE.Matrix4().setPosition(x + .15, arch(x + .15) - .08, 0), .28, .1, W, tone(C.woodPale, .55 + .25 * r()));
    // the rails, lacquered red: posts with round caps, a top rail and a lower one
    const posts = Math.round(L / 1.8);
    for (const e of [-1, 1]) {
      for (let i = 0; i <= posts; i++) { const x = -hl + L * i / posts, y = arch(x), end = i === 0 || i === posts, ph = end ? 1.3 : 1.05;
        P.box(new THREE.Matrix4().setPosition(x, y + ph / 2, e * hw), end ? .22 : .16, ph, end ? .22 : .16, tone(C.lacquer, .9 + .15 * r()));
        if (end || i % 2 === 0) S.ball(new THREE.Matrix4().setPosition(x, y + ph + .08, e * hw), end ? .15 : .1, end ? .2 : .13, end ? .15 : .1, tone(C.gold, .7)); }
      for (const [k, h] of [[0, 1.0], [1, .45]]) for (let i = 0; i < posts; i++) { const xa = -hl + L * i / posts, xb = -hl + L * (i + 1) / posts;
        beam(P, new THREE.Vector3(xa, arch(xa) + h, e * hw), new THREE.Vector3(xb, arch(xb) + h, e * hw), new THREE.Vector3(0, 0, 1), k ? .08 : .12, k ? .08 : .12, tone(C.lacquer, k ? .85 : 1), 0); }
    }
    return finish(ctx, P, S);
  },
});

// One straight face of a castle's stone wall (石垣), from its foot at the origin along +x for `length`, turned toward
// +z, `height` high and stepping back `setback` at the top in the fan-shaped batter (扇の勾配). A scene lays one per side
// of a wall's outline; `index` alternates the long and short corner stones between neighbouring faces, `corners`
// says which ends are corners (1 start, 2 end, 3 both). Stones' scale: `size` (1 near, larger where the wall is far).
defineAsset({
  name: 'ishigaki', label: '石垣（一面）',
  params: { length: { label: '长（米）', min: 4, max: 260, step: 1, value: 30 }, height: { label: '高（米）', min: 2, max: 22, step: .5, value: 12 }, setback: { label: '倾退（米）', min: 0, max: 6, step: .1, value: 3 },
    size: { label: '石块大小', min: 1, max: 2, step: .05, value: 1 }, corners: { label: '转角（1 起点 2 终点 3 两端）', min: 0, max: 3, step: 1, value: 3 }, index: { label: '序号', min: 0, max: 40, step: 1, value: 0 } },
  budget: { triangles: 140000 },
  build({ length, height, setback, size, corners, index }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft();
    stoneFace(S, r, C, new THREE.Vector3(0, 0, 0), new THREE.Vector3(length, 0, 0), height, setback, { index, size, cornerA: !!(corners & 1), cornerB: !!(corners & 2) });
    const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, roughness: .95, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true;
    m.scale.setScalar(ctx.unit); return m;
  },
});
