// Assets: the large buildings of the older sights, with fronts as finely made as the town's (part-houses.js), after the
// first ones (onsen.js, modern.js and the market row) stood as painted boxes beside them:
//   onsen-inn     a wooden hot-spring inn of two to five storeys: rooms behind shoji in real openings, a gallery with a
//                 railing and a tiled lean-to at each floor, a boarded foot, latticed bays and a gabled porch with its
//                 split curtain and lanterns, under a great 入母屋 roof
//   onsen-hotel   the later concrete hotel: a balcony to every room with its rail and party walls, a glazed lobby behind
//                 columns, a drive-in canopy, a stair tower with the hot-spring mark, a flat roof with its plant
//   visitor-hall  a public hall (an aquarium, a roadside station): windows in reveals, a glazed entrance in mullions, a thin
//                 canopy, a coped roof; four-sided, or eight-sided under a ribbed dome
//   fish-market   a row of fishmongers open to the street: each a real room with lamps, shelves and crates, a sloping
//                 striped awning, ice tables, a board of its own over it; on the roof, if asked, the red crab
// In metres, on flat ground at y = 0, the front toward −z. Sizes and arrangement [est]. Colours LOOK.albedo's, taken down
// for the map's gain of two: a wall at .3 is drawn at .6, as the town's concrete is.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { irimoyaRoof } from '../parts/castle.js';
import { Front, facesOf, flatRoof, ROOM, SKIN } from '../parts/front.js';

const F = IDENTITY, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const STOREY = Object.freeze({ ground: 3.6, floor: 3, bay: 3.6, foot: .6 });
const topOf = N => STOREY.foot + STOREY.ground + (N - 1) * STOREY.floor, floorAt = s => STOREY.foot + (s ? STOREY.ground + (s - 1) * STOREY.floor : 0);

defineAsset({ name: 'onsen-inn', label: '木造温泉旅馆（窗格、栏杆、披檐、唐门）', budget: { triangles: 120000 },
  params: { length: { label: '面宽（米）', min: 10, max: 30, step: .5, value: 20 }, width: { label: '进深（米）', min: 7, max: 14, step: .5, value: 10 }, storeys: { label: '层数', min: 2, max: 5, step: 1, value: 3 } },
  build({ length: L, width: W, storeys: N }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, B = new Front(ctx), a = L / 2, b = W / 2, n = Math.max(3, Math.round(L / STOREY.bay)), bay = L / n, nz = Math.max(2, Math.round(W / STOREY.bay)), top = topOf(N);
    const wood = tone(C.innWood, .8), pale = tone(C.innWood, 1.25), wall = tone(C.plaster, .8), rail = tone(C.innWood, 1.05), mid = Math.floor(n / 2), door = -a + bay * (mid + .5);
    B.box(F, 0, .3, 0, L + .6, .6, W + .6, tone(C.stone, .8), r.jit(.004)); B.box(F, 0, .56, 0, L + .7, .1, W + .7, tone(C.stone, 1));
    B.box(F, 0, STOREY.foot + (top - STOREY.foot) / 2, 0, L - 2 * SKIN, top - STOREY.foot, W - 2 * SKIN, tone(C.dark, 2));
    facesOf(F, a, b).forEach(([M, w], side) => { const cnt = side < 2 ? n : nz, cell = w / cnt, front = side === 0;
      for (let s = 0; s < N; s++) { const y = floorAt(s), h = s ? STOREY.floor : STOREY.ground;
        B.storey(M, w, y, h, cnt, wall, k => {
          if (front && !s) return k === mid ? { w: bay * .82, h: 2.5, y: .05, room: ROOM.shop, panes: 4, rail: .34, frame: wood } : { w: bay * .78, h: 1.9, y: .75, room: k % 2 ? ROOM.mats : ROOM.door, panes: 4, rail: .72, frame: wood, under: pale };
          if (front) return { w: bay * .82, h: 1.75, y: .5, room: ROOM.mats, panes: 4, rail: .78, frame: wood };
          if (side === 1) return { w: cell * .5, h: 1.2, y: 1, room: k % 3 ? ROOM.mats : ROOM.frosted, panes: 2, frame: wood, sill: wood };
          return (k + s) % 2 ? { w: cell * .42, h: 1.15, y: 1, room: ROOM.mats, panes: 2, frame: wood, sill: wood } : null; });
        B.box(M, 0, y + h - .1, -.04, w + .1, .26, .22, wood); } // the floor beam
      for (let i = 0; i <= cnt; i++) B.box(M, -w / 2 + cell * i, (STOREY.foot + top) / 2, -.03, .24, top - STOREY.foot, .24, tone(wood, .9 + .25 * r()));
      if (!front) { B.box(M, 0, STOREY.foot + .5, -.03, w - .1, 1, .08, tone(pale, .85)); for (let x = -w / 2 + .3; x < w / 2; x += .45) B.box(M, x, STOREY.foot + .5, -.08, .05, 1, .05, wood); } // the boarded foot
    });
    const M = at(F, 0, 0, -b);
    // the ground floor's lattice, bay by bay beside the door
    for (let k = 0; k < n; k++) if (k !== mid && k % 2) { const x = -a + bay * (k + .5); for (let i = 0; i <= 14; i++) B.box(M, x + bay * .78 * (i / 14 - .5), STOREY.foot + 1.7, -.1, .06, 2, .07, wood); for (const y of [.75, 2.65]) B.box(M, x, STOREY.foot + y, -.11, bay * .8, .1, .1, wood); }
    for (let s = 1; s < N; s++) { const y = floorAt(s);
      B.box(M, 0, y + .06, -.42, L + .3, .14, .84, pale); B.railing(M, -a - .1, a + .1, y + .12, -.8, .72, rail, { step: .32 });
      for (let i = 0; i <= n; i++) B.box(M, -a + bay * i, y + 1.3, -.8, .11, 2.4, .11, rail); }
    for (let s = 0; s < N - 1; s++) B.pent(M, -a - .25, a + .25, floorAt(s + 1) - .02 + (s ? .02 : 0), s ? .95 : 1.35, s ? .32 : .5, C.tile, wood);
    // the porch: a gable to the street on four posts, ridge and tile rolls, the split curtain, lanterns, a stone step
    const pw = Math.min(5.6, bay * 1.5), px = door, z0 = -2.9, half = pw / 2 + .55, slope = .5, len = half / Math.cos(slope), eave = STOREY.foot + 2.95;
    for (const s of [-1, 1]) { for (const z of [z0 + .3, -.35]) { B.box(M, px + s * pw / 2, STOREY.foot + 1.35, z, .26, 2.9, .26, pale); B.box(M, px + s * pw / 2, .52, z, .46, .22, .46, tone(C.stone, 1)); }
      B.box(M, px + s * half / 2, eave + Math.sin(slope) * len / 2, z0 / 2 - .15, len, .14, -z0 + .5, tone(C.tile, .7), 0, 0, -s * slope);
      for (let k = 0; k < 8; k++) B.box(M, px + s * half / 2, eave + .1 + Math.sin(slope) * len / 2, z0 + .1 + k * (-z0 - .1) / 7.5, len, .1, .14, tone(C.tile, .85 + .3 * r()), 0, 0, -s * slope);
      B.box(M, px + s * half / 2, eave - .06 + Math.sin(slope) * len / 2, z0 - .34, len, .28, .08, pale, 0, 0, -s * slope);
      B.S.ball(at(M, px + s * (pw / 2 - .45), eave - .55, z0 + .3), .2, .3, .2, tone(C.shoji, .75)); }
    B.box(M, px, eave + Math.sin(slope) * len + .08, z0 / 2 - .15, .34, .3, -z0 + .6, tone(C.tile, .95));
    B.box(M, px, eave - .1, z0 + .3, pw + .4, .28, .24, pale); B.box(M, px, eave + .55, z0 - .2, .16, .9, .1, pale);
    for (let k = 0; k < 4; k++) B.box(M, px + (k - 1.5) * bay * .2, STOREY.foot + 2.15, -.12, bay * .19, .85, .04, tone(C.noren, .9 + .2 * r()));
    B.box(M, px, .42, z0 / 2 - .1, pw + .7, .3, -z0 + .2, tone(C.stone, .95)); B.box(M, px, .16, z0 - .25, pw * .7, .3, .7, tone(C.stone, .85));
    irimoyaRoof(B.S, B.P, r, C, { a, b, y: top + .2, o: 1.3, pitch: .55, upper: 1.05, lift: .3, upperLift: .15, thick: .32 });
    return B.finish();
  } });

// the hot-spring mark (♨) in boards: a dish and three wisps of steam, its middle at (x, y) on the face M
function springMark(B, M, x, y, z, k, c) {
  for (let i = 0; i < 9; i++) { const t = (200 + 140 * i / 8) * Math.PI / 180; B.box(M, x + Math.cos(t) * k, y + Math.sin(t) * k * .72, z, k * .34, k * .17, .07, c, 0, 0, t + Math.PI / 2); }
  for (const s of [-1, 0, 1]) for (let j = 0; j < 4; j++) B.box(M, x + s * k * .42 + (j % 2 ? .05 : -.05) * k, y - k * .2 + j * k * (s ? .27 : .33), z, k * .13, k * .36, .07, c, 0, 0, (j % 2 ? -1 : 1) * .28);
}
defineAsset({ name: 'onsen-hotel', label: '温泉大酒店（逐间阳台、玻璃大堂、车寄）', budget: { triangles: 90000 },
  params: { length: { label: '面宽（米）', min: 18, max: 44, step: .5, value: 28 }, width: { label: '进深（米）', min: 9, max: 18, step: .5, value: 12 }, storeys: { label: '层数', min: 3, max: 9, step: 1, value: 6 } },
  build({ length: L, width: W, storeys: N }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, B = new Front(ctx), a = L / 2, b = W / 2, top = topOf(N), tw = 4, wing = L - tw, n = Math.max(3, Math.round(wing / 3.7)), bay = wing / n;
    const wall = tone(C.panelWarm, .68), band = tone(mixc(C.innWood, C.panelWarm, .22), 1.05), trim = tone(C.concrete, .62), frame = tone(C.mullion, .4), rail = tone(C.mullion, .5), stone = tone(C.stone, .8);
    const M = at(F, 0, 0, -b), x0 = -a, xt = a - tw / 2, wingM = at(F, -tw / 2, 0, -b); // the rooms' wing on the left, the stair tower at the right end
    B.box(F, 0, .3, 0, L + .5, .6, W + .5, stone, r.jit(.004));
    B.box(F, 0, STOREY.foot + (top - STOREY.foot) / 2, 0, L - 2 * SKIN, top - STOREY.foot, W - 2 * SKIN, tone(C.dark, 2));
    const [, back, left, right] = facesOf(F, a, b);
    // the lobby: glass from floor to ceiling between stone-faced piers
    B.storey(wingM, wing, STOREY.foot, STOREY.ground, n, stone, k => ({ w: bay * .86, h: 2.8, y: .1, room: ROOM.shop, panes: 3, rail: .76, frame }));
    B.box(wingM, 0, STOREY.foot + STOREY.ground - .22, -.3, wing + .2, .46, .75, band);
    for (let s = 1; s < N; s++) { const y = floorAt(s), last = s === N - 1, c = last ? band : wall;
      B.storey(wingM, wing, y, STOREY.floor, n, c, k => ({ w: last ? bay * .86 : bay * .74, h: 2.12, y: .16, room: (k + s) % 3 ? ROOM.matsDoor : ROOM.door, panes: 2, frame }));
      B.box(wingM, 0, y + .05, -.55, wing, .2, 1.1, trim); // the balcony's slab, its panel and rail, the party walls, an air unit on some
      B.box(wingM, 0, y + .4, -1.05, wing, .42, .07, tone(wall, 1.12)); B.railing(wingM, -wing / 2, wing / 2, y + .55, -1.05, .5, rail, { step: .6, returns: 1 });
      for (let k = 0; k <= n; k++) B.box(wingM, -wing / 2 + bay * k, y + 1.5, -.52, .13, 2.8, 1.04, tone(wall, .92));
      for (let k = 0; k < n; k++) if (r() < .45) B.box(wingM, -wing / 2 + bay * (k + .5) + bay * .34, y + .5, -.4, .75, .62, .34, tone(C.steel, .6)); }
    B.box(wingM, 0, top - .02, -.65, wing + .1, .24, 1.3, trim);
    // the stair tower: a stone-dark shaft a step in front of the wing, a tall strip of frosted glass, the mark
    const T = at(F, xt, 0, -b - .5), tall = top + 1.5;
    for (let s = 0; s < N; s++) B.storey(T, tw, floorAt(s), s ? STOREY.floor : STOREY.ground, 2, band, k => k ? null : { w: 1, h: (s ? STOREY.floor : STOREY.ground) - .7, y: .35, room: ROOM.frosted, panes: 1, rail: .5, frame });
    for (const s of [-1, 1]) B.box(T, s * (tw / 2 - .1), (STOREY.foot + tall) / 2, 1.8, .2, tall - STOREY.foot, 3.55, band); B.box(T, 0, (top + tall) / 2, 1.8, tw, tall - top, 3.6, band); B.box(T, 0, tall + .06, 1.78, tw + .3, .14, 3.9, trim); B.box(T, 0, .3, .4, tw + .2, .6, 1.2, stone);
    B.box(T, .85, top - 1.4, -.09, 1.75, 2.3, .12, tone(C.banner, .75)); springMark(B, T, .85, top - 1.55, -.18, .62, tone(C.lacquer, .75));
    // the back and the ends: a corridor's windows floor by floor, downpipes
    for (const [Q, w] of [back, left, right]) { const cnt = Math.max(3, Math.round(w / 3.4)), end = w < L - .1;
      for (let s = 0; s < N; s++) B.storey(Q, w, floorAt(s), s ? STOREY.floor : STOREY.ground, cnt, s === N - 1 ? band : wall, k => end && k !== Math.floor(cnt / 2) ? null : { w: end ? 1.5 : 1.7, h: 1.25, y: 1, room: (k + s) % 4 ? ROOM.room : ROOM.frosted, panes: 2, frame, sill: trim });
      for (let s = 1; s < N; s++) B.box(Q, 0, floorAt(s), -.03, w + .06, .14, .1, trim);
      for (const s of [-1, 1]) B.box(Q, s * (w / 2 - .5), (STOREY.foot + top) / 2, -.1, .14, top - STOREY.foot, .14, trim); }
    // the drive-in canopy: a thin roof with a wooden soffit on two stone piers, its lamps, a step
    const cx = -tw / 2 + r.jit(1), cw = 7.4;
    B.box(M, cx, 4.05, -1.9, cw, .34, 3.7, trim); B.box(M, cx, 4.26, -1.9, cw + .16, .1, 3.86, tone(C.concrete, .5)); B.box(M, cx, 3.85, -1.9, cw - .3, .08, 3.4, tone(C.innWood, 1.6));
    for (const s of [-1, 1]) { B.box(M, cx + s * (cw / 2 - .6), 2, -3.2, .7, 3.7, .6, stone); for (const z of [-1, -2.4]) B.box(M, cx + s * 1.6, 3.79, z, .4, .05, .4, tone(C.shoji, 1)); }
    for (let k = 0; k < 4; k++) B.box(M, cx + (k - 1.5) * .8, 3.2, -.12, .76, .8, .05, tone(C.noren, .9 + .2 * r()));
    B.box(M, cx, .16, -1.9, cw + .5, .3, 3.6, tone(C.stone, .95));
    flatRoof(B, F, r, { a, b, y: top, wall, trim, units: 4 });
    return B.finish();
  } });

const HALL = 4;
defineAsset({ name: 'visitor-hall', label: '公共馆舍（窗洞、玻璃门厅、雨棚；可八角带穹顶）', budget: { triangles: 40000 },
  params: { length: { label: '面宽（米）', min: 14, max: 48, step: 1, value: 24 }, width: { label: '进深（米）', min: 10, max: 30, step: 1, value: 16 }, height: { label: '檐高（米）', min: 4, max: 16, step: .5, value: 8 },
    dome: { label: '穹顶半径（米，0 无；有则平面八角）', min: 0, max: 14, step: .5, value: 0 } },
  build({ length: L, width: W, height: H, dome }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, B = new Front(ctx), a = L / 2, b = W / 2, floors = Math.max(1, Math.round(H / HALL)), fh = (H - .5) / floors;
    const wall = tone(dome ? C.panel : C.panelWarm, dome ? .72 : .68), low = tone(mixc(C.stone, C.panelWarm, .25), .8), trim = tone(C.concrete, .62), frame = tone(C.mullion, .4), white = tone(C.panel, .85);
    // eight equal sides about a circle that touches the front, or the four sides of a block
    const R = b, side = 2 * R * Math.tan(Math.PI / 8), sides = dome ? Array.from({ length: 8 }, (_, i) => { const t = i * Math.PI / 4; return [at(F, -Math.sin(t) * R, 0, -Math.cos(t) * R, t), side]; }) : facesOf(F, a, b);
    if (dome) for (const t of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) { B.box(F, 0, .25, 0, side + .4, .5, 2 * R + .4, low, t); B.box(F, 0, H / 2, 0, side - .3, H, 2 * R - 2 * SKIN - .02, tone(C.dark, 2), t); }
    else { B.box(F, 0, .25, 0, L + .4, .5, W + .4, low, r.jit(.004)); B.box(F, 0, H / 2, 0, L - 2 * SKIN, H, W - 2 * SKIN, tone(C.dark, 2)); }
    sides.forEach(([M, w], i) => { const front = i === 0, gw = front ? Math.min(w - (dome ? .8 : 5), dome ? w : L * .5) : 0, wingW = (w - gw) / 2;
      const strips = gw ? [[-(gw + wingW) / 2, wingW], [(gw + wingW) / 2, wingW]] : [[0, w]];
      for (const [x, sw] of strips) { const Q = at(M, x, 0, 0), cnt = Math.max(1, Math.round(sw / 2.9)), cell = sw / cnt;
        for (let f = 0; f < floors; f++) B.storey(Q, sw, .5 + f * fh, fh, cnt, f ? wall : low, k => cell < 1.6 || (dome && !f && k % 3 === 1) ? null : { w: Math.min(2.2, cell * .74), h: f ? 1.75 : 1.5, y: f ? 1 : 1.2, room: ROOM.office, panes: 2, frame, sill: trim }); }
      for (let f = 1; f < floors; f++) B.box(M, 0, .5 + f * fh, -.07, w + .12, .22, .2, trim); // the string course
      if (gw) { // the entrance: glass from floor to parapet, a door in the middle, fins
        const cols = Math.max(4, Math.round(gw / 1.7)), pw = gw / cols, hall = H - .9, rows = floors + 1;
        B.storey(M, gw, .5, H - .5, 1, wall, () => null); B.box(M, 0, .5 + hall / 2, -.2, gw + .3, hall + .2, .2, trim);
        for (let c = 0; c < cols; c++) for (let j = 0; j < rows; j++) B.glass(M, -gw / 2 + pw * (c + .5), .5 + hall * j / rows, -.32, pw, hall / rows, j ? ROOM.office : ROOM.shop, c, 1000 + j * 131 + ctx.seed);
        for (let c = 0; c <= cols; c++) B.box(M, -gw / 2 + pw * c, .5 + hall / 2, -.42, .09, hall, .2, frame);
        for (let j = 0; j <= rows; j++) B.box(M, 0, .5 + hall * j / rows, -.4, gw + .1, .1, .14, frame);
        for (const s of [-1, 0, 1]) B.box(M, s * .95, 1.65, -.45, .1, 2.3, .12, tone(C.steel, .9)); B.box(M, 0, 2.8, -.45, 2, .12, .12, tone(C.steel, .9));
        const cw = Math.min(gw * .9, 12), cd = 4.1;
        B.box(M, 0, 4.2, -cd / 2 - .3, cw, .26, cd, white); B.box(M, 0, 4.37, -cd / 2 - .3, cw + .14, .1, cd + .14, tone(C.concrete, .5)); B.box(M, 0, 4.04, -cd / 2 - .3, cw - .4, .06, cd - .4, tone(C.woodPale, 1.1));
        for (const s of [-1, 1]) for (const t of [.42, .16]) B.box(M, s * cw * t, 2.1, -cd + .3, .24, 4, .24, white);
        B.box(M, 0, .2, -cd / 2 - .3, cw + .6, .4, cd + .3, tone(C.stone, 1)); B.box(M, 0, .08, -cd - .4, cw * .8, .2, .6, tone(C.stone, .85));
        B.box(M, 0, H + .15, -.25, Math.min(8, gw * .7), 1.05, .16, frame); for (let k = 0; k < 6; k++) B.box(M, (k - 2.5) * Math.min(8, gw * .7) * .145, H + .15, -.36, .55, .55, .06, white); } // the name over the door: six blank blocks
      B.box(M, 0, H + .35, .15, w + .06, .9, .3, wall); B.box(M, 0, H + .85, .12, w + .2, .14, .5, trim); });
    if (!dome) { flatRoof(B, F, r, { a, b, y: H, wall, trim, units: 3 }); return B.finish(); }
    // the deck, a low drum with its ring of windows, the dome in metal sheets between ribs, a lantern on top
    const D = Math.min(dome, R - 2), ring = 24, y0 = H + 1.5, segs = 8, rise = .5;
    for (const t of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) B.box(F, 0, H + .02 + Math.abs(t) * .004, 0, side, .1, 2 * R - .4, tone(C.concrete, .42), t);
    for (let i = 0; i < ring; i++) { const t = i / ring * Math.PI * 2, w = 2 * D * Math.tan(Math.PI / ring) + .02, M = at(F, -Math.sin(t) * D, 0, -Math.cos(t) * D, t);
      B.box(M, 0, H + .8, .15, w, 1.5, .3, white); B.glass(M, 0, H + .55, -.02, w * .8, .7, ROOM.office, i, 77); B.box(M, 0, y0 + .04, -.02, w + .06, .16, .5, trim); }
    const p = (j, i) => { const e = j / segs * Math.PI / 2, t = i / ring * Math.PI * 2; return V(Math.cos(e) * Math.sin(t) * D, y0 + .1 + Math.sin(e) * D * rise, Math.cos(e) * Math.cos(t) * D); };
    const n = q => V(q.x * rise, (q.y - y0) / rise, q.z * rise).normalize();
    for (let i = 0; i < ring; i++) for (let j = 0; j < segs; j++) { const q = [p(j, i), p(j, i + 1), p(j + 1, i + 1), p(j + 1, i)], c = tone(mixc(C.shrineCopper, C.panel, j === 2 || j === 3 ? .12 : .42), .82 + .1 * r());
      for (const k of j < segs - 1 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) B.S.put(q[k], n(q[k]), c); }
    for (let i = 0; i < ring; i += 2) for (let j = 0; j < segs - 1; j++) { const u = p(j, i), v = p(j + 1, i), m = u.clone().lerp(v, .5), t = i / ring * Math.PI * 2; B.box(F, m.x, m.y + .04, m.z, .14, .14, u.distanceTo(v) + .05, white, t, Math.atan2(v.y - u.y, Math.hypot(u.x, u.z) - Math.hypot(v.x, v.z))); }
    B.box(F, 0, y0 + D * rise + .15, 0, 1.6, .5, 1.6, white); B.box(F, 0, y0 + D * rise + .45, 0, 1.9, .12, 1.9, trim);
    return B.finish({ roughness: .75 });
  } });

// a red crab on its feet at (x, y, z), its shell w across, facing −z: a spined shell, eyes on stalks, jointed legs, two
// open claws
function crab(S, C, x, y, z, w) {
  const red = tone(C.lacquer, .85), pale = mixc(C.lacquer, C.awningWhite, .35), k = w / 2, put = (X, Y, Z) => new THREE.Matrix4().makeTranslation(X, Y, Z);
  S.ball(put(x, y + k * .56, z), k * .94, k * .36, k * .74, red, (nx, ny) => ny < -.2 ? 1.5 : .85 + .25 * ny); S.ball(put(x, y + k * .48, z), k * .84, k * .3, k * .66, pale);
  for (let i = 0; i < 9; i++) { const t = (i / 8 - .5) * 2.5; S.ball(put(x + Math.sin(t) * k * .5, y + k * .84 - Math.abs(t) * k * .06, z + (Math.cos(t * 1.3) - .5) * k * .4), k * .07, k * .06, k * .07, tone(red, 1.2)); }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const zz = z + k * (-.32 + i * .28), fan = (i - 1.2) * .2, knee = V(x + s * k * 1.32, y + k * (.98 - i * .05), zz + k * fan), shin = V(x + s * k * 1.8, y + k * .46, zz + k * fan * 1.7), foot = V(x + s * k * 2.02, y, zz + k * fan * 2);
      S.tube([V(x + s * k * .72, y + k * .5, zz), knee], [k * .11, k * .1], () => red, 6); S.tube([knee, shin, foot], [k * .1, k * .07, k * .025], t => tone(red, 1.05 - .35 * t), 6); S.ball(put(knee.x, knee.y, knee.z), k * .115, k * .115, k * .115, tone(red, 1.15)); }
    const elbow = V(x + s * k * 1.06, y + k * .78, z - k * .86), wrist = V(x + s * k * .72, y + k * .95, z - k * 1.18);
    S.tube([V(x + s * k * .62, y + k * .55, z - k * .4), elbow, wrist], [k * .13, k * .14, k * .1], () => tone(red, 1.05), 6);
    S.ball(put(wrist.x - s * k * .06, wrist.y + k * .1, wrist.z - k * .14), k * .2, k * .2, k * .26, tone(red, 1.1));
    for (const e of [-1, 1]) S.tube([V(wrist.x - s * k * .08, wrist.y + k * .12, wrist.z - k * .28), V(wrist.x - s * k * .1 + e * k * .17, wrist.y + k * .22, wrist.z - k * .5), V(wrist.x - s * k * .1 + e * k * .04, wrist.y + k * .3, wrist.z - k * .68)], [k * .11, k * .08, k * .02], t => tone(t > .5 ? pale : red, 1.1), 6);
    S.tube([V(x + s * k * .2, y + k * .76, z - k * .55), V(x + s * k * .23, y + k * .98, z - k * .66)], [k * .045, k * .04], () => red, 5); S.ball(put(x + s * k * .23, y + k * 1.02, z - k * .68), k * .085, k * .085, k * .085, C.dark); }
}
export const FISH = Object.freeze({ shop: 5.4, height: 4.2, sign: 1.5, crabFoot: 1.05 });
// lit after dark (its rooms are open, with no glass to glow), [x, y, z, width, height] on the front: in each shop the
// light on its back wall, and the row of lamps under its board
export function marketLamps({ shops: N, depth: D }) {
  return Array.from({ length: N }, (_, i) => (i + .5 - N / 2) * FISH.shop).flatMap(x => [[x, 2, -D / 2 + 2.3, FISH.shop - .6, 2.8], [x, FISH.height + .12, -D / 2 - .2, FISH.shop - .7, .2]]);
}
defineAsset({ name: 'fish-market', label: '鱼市场（一排敞开的店、斜条纹篷、冰台、招牌、大螃蟹）', budget: { triangles: 70000 },
  params: { shops: { label: '店数', min: 2, max: 12, step: 1, value: 6 }, depth: { label: '进深（米）', min: 7, max: 14, step: .5, value: 9 },
    colours: { label: '遮阳篷（0 红白 / 1 蓝白 / 2 红蓝相间）', min: 0, max: 2, step: 1, value: 2 }, crab: { label: '屋顶大螃蟹（壳宽，米，0 无）', min: 0, max: 10, step: .5, value: 0 } },
  build({ shops: N, depth: D, colours, crab: cw }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, B = new Front(ctx), w = FISH.shop, L = N * w, a = L / 2, b = D / 2, h = FISH.height, room = 3.4, ice = tone(C.awningWhite, .85);
    const wall = tone(C.panelWarm, .68), frame = tone(C.mullion, .4), trim = tone(C.concrete, .62), roof = tone(mixc(C.totanBlue, C.steel, .3), .8), M = at(F, 0, 0, -b), wood = tone(C.innWood, 1.3);
    const [, back, left, right] = facesOf(F, a, b), shut = D - room; // the shops' rooms in front, the stores behind them
    B.box(F, 0, .08, 0, L + .5, .16, D + .4, tone(C.concrete, .5), r.jit(.003)); B.box(F, 0, h / 2, b - shut / 2, L - .4, h, shut - .4, tone(C.panel, .6));
    B.storey(back[0], L, .1, h - .1, N * 2, wall, k => k % 2 ? { w: 1.5, h: .9, y: 2, room: ROOM.office, panes: 2, frame, sill: trim } : null);
    for (let i = 0; i < N; i++) { B.box(back[0], -a + w * (i + .25), 1.2, -.03, 1, 2.1, .08, tone(C.steel, .5)); B.box(back[0], -a + w * (i + .52), .55, -.35, .9, .75, .4, tone(C.steel, .65)); }
    for (const [Q, sw] of [left, right]) { B.storey(Q, sw, .1, h - .1, 3, wall, k => k === 1 ? { w: 1.8, h: 1.2, y: 1.5, room: ROOM.shop, panes: 2, frame, sill: trim } : null); B.box(Q, 0, .55, -.03, sw, .9, .08, tone(C.stone, .75)); B.box(Q, sw * .4, h / 2, -.1, .13, h, .13, trim); }
    // the roof: sheet metal falling to the back, its seams, a verge, the gutter; the front stands up as a board for signs
    const fall = .09, ry = h + .32; B.box(F, 0, ry, .3, L + .6, .16, D + .4, tone(roof, .85), 0, fall);
    for (let x = -a; x <= a + .01; x += .6) B.box(F, x, ry + .11, .3, .07, .09, D + .4, roof, 0, fall); B.box(F, 0, h - .1, b + .5, L + .6, .16, .18, trim);
    for (const s of [-1, 1]) B.box(F, s * (a + .3), ry, .3, .12, .34, D + .4, trim, 0, fall);
    for (let x = -a + w * 1.5, i = 0; x < a - 2; x += w * 2, i++) { B.box(F, x, ry + .35, b * .55, 1, .6, 1, tone(C.steel, .5)); B.box(F, x, ry + .7, b * .55, 1.25, .1, 1.25, tone(C.steel, .65)); } // the extractors
    B.box(M, 0, h + .7, .14, L + .3, FISH.sign + .1, .22, wall); B.box(M, 0, h + FISH.sign + .02, .12, L + .45, .12, .4, trim); for (let x = -a + w; x < a - 1; x += w) B.box(M, x, h + .5, .85, .1, 1, 1.3, trim, 0, .5);
    for (let i = 0; i < N; i++) { const x = -a + w * (i + .5), red = colours === 0 || (colours === 2 && i % 2 === 0), dye = tone(red ? C.awningRed : C.awningBlue, .8), white = tone(C.awningWhite, .75), Q = at(M, x, 0, 0);
      // the shop as a room: party walls, a lit ceiling with its tubes, shelves of boxes at the back, hanging price cards
      for (const s of i ? [1] : [-1, 1]) B.box(Q, s * w / 2, h / 2, room / 2, .22, h, room, wall); B.box(Q, 0, h - .3, room / 2, w, .12, room, tone(C.panel, .6)); B.box(Q, 0, h - .35, -.02, w, .5, .24, trim);
      for (const s of [-1, 1]) B.box(Q, s * 1.25, h - .5, 1.1, 1.5, .08, .16, C.shoji);
      for (let j = 0; j < 3; j++) { B.box(Q, 0, .75 + j * .72, room - .45, w - .6, .07, .6, wood); for (let k = 0; k < 7; k++) if (r() < .85) B.box(Q, -w / 2 + .65 + k * .68, 1 + j * .72, room - .45 + r.jit(.05), .5, .3 + .12 * r(), .42, r() < .5 ? ice : tone(r() < .5 ? C.noboriBlue : C.noboriYellow, .7 + .3 * r())); }
      for (let k = 0; k < 6; k++) B.box(Q, -w / 2 + .7 + k * .8 + r.jit(.1), h - .95 - .1 * (k % 2), .4, .42, .5, .03, k % 3 ? ice : tone(C.noboriYellow, .8));
      // the awning: a sheet falling to the street in stripes, its scalloped edge, arms
      const out = 2.3, drop = 1, len = Math.hypot(out, drop), tilt = -Math.atan2(drop, out), y = h - .1, stripes = 12, sw = (w - .5) / stripes;
      for (let k = 0; k < stripes; k++) { const X = -w / 2 + .25 + sw * (k + .5), c = k % 2 ? white : dye; B.dry.box(at(Q, X, y - drop / 2, -out / 2, 0, tilt), sw + .01, .06, len, c); B.box(Q, X, y - drop - .17 - (k % 2) * .05, -out - .02, sw - .02, .34 + (k % 2) * .1, .05, c); }
      for (const s of [-1, 1]) B.box(Q, s * (w / 2 - .3), y - drop - .1, -out / 2, .06, .06, out, frame);
      // the ice tables in two steps, foam boxes with the catch, crates and a tank on the ground
      B.box(Q, 0, .45, -.55, w - 1.1, .75, .9, tone(C.steel, .55)); B.box(Q, 0, .32, -1.4, w - 1.1, .5, .8, tone(C.steel, .55)); B.box(Q, 0, .86, -.55, w - 1, .08, 1, ice); B.box(Q, 0, .6, -1.4, w - 1, .08, .9, ice);
      for (let j = 0; j < 2; j++) for (let k = 0; k < 5; k++) { const X = -w / 2 + 1 + k * .85, yy = j ? .94 : .68, z = j ? -.55 : -1.4, kind = Math.floor(r() * 4), c = kind === 0 ? tone(C.steel, .7) : kind === 1 ? tone(C.noboriBlue, 1.4) : tone(C.lacquer, .75 + .2 * r());
        B.box(Q, X, yy, z, .72, .12, .62, tone(ice, 1.05)); for (let m = 0; m < 3; m++) B.box(Q, X + r.jit(.12), yy + .1, z + (m - 1) * .18, .46, .09, .12, c, r.jit(.3)); }
      for (let k = 0; k < 2; k++) B.box(Q, w / 2 - .55, .35 + k * .36, -1.2 + r.jit(.15), .62, .34, .46, tone(k ? C.noboriYellow : C.noboriBlue, .8), r.jit(.2));
      // the shop's own board, a lamp over it
      const board = [tone(C.signBoard, 1.2), tone(C.noboriBlue, .9), tone(C.awningRed, .8), tone(C.banner, .7)][(i * 3 + ctx.seed) % 4], ink = (i * 3 + ctx.seed) % 4 === 3 ? tone(C.ink, 1.5) : tone(C.banner, .85);
      B.box(Q, 0, h + .8, -.06, w - .5, 1.15, .14, frame); B.box(Q, 0, h + .8, -.14, w - .62, 1.02, .08, board);
      // (no lettering: the shop's trade as a picture, a fish between two brush strokes)
      const disc = Array.from({ length: 10 }, (_, k) => V(Math.cos(k / 10 * 6.2832) * .72, h + .8 + Math.sin(k / 10 * 6.2832) * .3, -.2).applyMatrix4(Q)), heart = V(0, h + .8, -.22).applyMatrix4(Q), tail = [[-.6, 0], [-1.12, .32], [-1.12, -.32]].map(([X, Y]) => V(X, h + .8 + Y, -.2).applyMatrix4(Q));
      for (let k = 0; k < 10; k++) B.P.tri(heart, disc[(k + 1) % 10], disc[k], ink); B.P.tri(tail[0], tail[2], tail[1], ink); B.box(Q, .42, h + .88, -.23, .1, .1, .04, board);
      for (const s of [-1, 1]) { B.box(Q, s * 1.75, h + .95, -.2, .7, .12, .04, ink); B.box(Q, s * 1.75, h + .65, -.2, .5, .12, .04, ink); }
      for (const s of [-1, 1]) B.box(Q, s * 1.3, h + 1.52, -.3, .3, .12, .4, frame); }
    if (cw > 0) { // the crab on a steel frame bolted to the roof
      for (const s of [-1, 1]) for (const z of [-1, 1]) B.box(F, s * cw * .55, h + .6, b * .15 + z * cw * .22, .16, 1, .16, frame); B.box(F, 0, h + FISH.crabFoot - .02, b * .15, cw * 1.95, .14, .16, frame); for (const z of [-1, 1]) B.box(F, 0, h + FISH.crabFoot - .02, b * .15 + z * cw * .22, cw * 1.95, .14, .16, frame); B.box(F, 0, h + 1.2, b * .15, cw * .35, .5, cw * .3, frame);
      crab(B.drySoft, C, 0, h + FISH.crabFoot, b * .15, cw); }
    return B.finish();
  } });
