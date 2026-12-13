// Piece-built houses, part 6: the yard. A plot's things laid piece by piece like its house and drawn with it, in the
// same tiers (piece-houses.js): a board fence 板塀 or a clipped hedge 生垣 or a concrete-block wall ブロック塀 along the
// plot's road side, turning the corners, open at the door and the car; a kei truck 軽トラ or a small car on the
// parking pad; a woodpile 薪棚, potted plants by the door, tools leaning under the eave, a laundry pole 物干し, a small
// vegetable patch with ridges. Each plot takes its own few by a number of its own (yardKey), so no two yards repeat.
// The ground itself (the plot, its lawn and gravel, the stepping stones) stays the close-up form's (near-models.js
// nearYard): only the furniture is here.
// Units: u, the house frame (+z the street), y = 0 the house's base, the plot's top at G. No scene or DOM state.
import * as THREE from 'three';
import { rng, vary, mix, V, ROLE, PieceRecorder, STONES, slopeFrame, templateTriangles } from './piece-kit.js';
import { G, PAL, layRoof, layRidge } from './piece-build.js';
import { placeOf } from './piece-types.js';

// a plot (near-models.js plot(): its rectangle in the house frame) and its parking pad (turn: the way a car on it
// points), by type
export const PLOTS = Object.freeze({
  home: { x0: -7.3, x1: 7.3, z0: -5.7, z1: 7.3, pad: { x: 5.2, z: 4.8, w: 3, d: 4, turn: Math.PI / 2 } },
  town: { x0: -6.2, x1: 6.2, z0: -5.6, z1: 6.8, pad: { x: -4.8, z: 4.4, w: 2.4, d: 3.6, turn: Math.PI / 2 } },
  kura: { x0: -5.5, x1: 5.5, z0: -4.6, z1: 5.4 },
  farm: { x0: -8.8, x1: 8.8, z0: -6.4, z1: 7.2, pad: { x: 5.6, z: 5.7, w: 3.6, d: 1.8, turn: .12 } },
  shed: { x0: -4, x1: 4, z0: -3.2, z1: 3.2 },
  garden: { x0: -4.5, x1: 4.5, z0: -4.5, z1: 4.5, walled: true }
});
// Which sides of a plot face a road: house items may carry `road`, a bit mask of the house's own sides (1 the
// front, +z; 2 the right, +x; 4 the back; 8 the left). Without it the front is the road (houses.js: every house
// faces its street with local +z).
export const ROAD = Object.freeze({ front: 1, right: 2, back: 4, left: 8 });
const roadOf = it => (Number.isInteger(it?.road) && it.road > 0 ? it.road : ROAD.front) & 15;

const C = { hedge: ['#4c7a45', '#5a8a4c', '#456f3e', '#62904f'], block: '#b9b5aa', blockDark: '#a29e94', post: '#4a382a', soil: '#6d5440',
  cars: ['#ecebe5', '#e4e5e1', '#c9cdcf', '#9aa9b4', '#d8cfb8', '#8e3a32', '#e9e3d0', '#53697a'], tyre: '#1f2021', hub: '#b5b6b2', pane: '#2b3338',
  pot: ['#a5643f', '#8a5537', '#6f7378', '#b07a52'], cloth: ['#f2f0ea', '#d8e2ea', '#e9d8c2', '#7c95b4', '#d1888a', '#f4f4f0'] };
const near = o => ({ ...o, tier: 'near' }), mid = o => ({ ...o, tier: 'mid' });
const T = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const at = (f, x, y, z, ry = 0) => f.clone().multiply(T(x, y, z, ry));
// a round thing (wheel, pot, log, pole): two half-rounds; axis along x of its frame
function round(P, f, pos, len, rad, col, stuff = 'log', rot = [0, 0, 0], o = {}) {
  for (const s of [0, Math.PI]) P.put(stuff, f, pos, [len, rad * 2, rad * 2], col, [rot[0] + s, rot[1], rot[2]], o);
}

// ---------- boundaries: f's x runs along the line, z toward the road, y = 0 the plot's top ----------
// gaps: [[a, b]] along x left open (a door, a car)
function spans(len, gaps) { let out = [[0, len]]; for (const [a, b] of gaps) out = out.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > .9)); return out; }
function boardFence(P, f, len, h, r, gaps, { tiled = false } = {}) {
  const post = () => vary(PAL.timberDark, r, .05);
  for (const [a, b] of spans(len, gaps)) {
    const n = Math.max(1, Math.round((b - a) / 1.8)), w = (b - a) / n;
    for (let i = 0; i <= n; i++) P.put('timber', f, [a + i * w, h / 2, -.04], [.13, h + .05, .13], post(), null, { role: ROLE.timber });
    for (let i = 0; i < Math.round((b - a) / .42); i++) P.put(r.pick(STONES), f, [a + (i + .5) * .42 + r.jit(.04), .06, 0], [.44, .18, .3], vary(PAL.stone, r, .1, .06), [0, r() * 6, 0], near());
    P.put('cut', f, [(a + b) / 2, .07, 0], [b - a, .16, .3], vary(PAL.stone, r, .04), null, mid());
    const k = Math.round((b - a) / .19), bw = (b - a) / k;                                                  // 大和張り: boards front and back in turn
    for (let i = 0; i < k; i++) P.put('board', f, [a + (i + .5) * bw, .16 + (h - .3) / 2, (i % 2 ? .035 : -.005)], [bw + (i % 2 ? .05 : -.02), h - .3 - r() * .03, .022],
      vary(mix(PAL.cedar, PAL.cedarGrey, .25 + r() * .3), r, .07, .05), [0, 0, r.jit(.006)], near({ role: ROLE.boards }));
    P.put('board', f, [(a + b) / 2, .16 + (h - .3) / 2, .015], [b - a, h - .3, .06], vary(mix(PAL.cedar, PAL.cedarGrey, .35), r, .03), null, mid({ role: ROLE.boards }));
    for (const y of [.35, h - .35]) P.put('timber', f, [(a + b) / 2, y, -.06], [b - a, .08, .06], post(), null, near({ role: ROLE.timber }));
    P.put('timber', f, [(a + b) / 2, h - .08, .015], [b - a + .12, .07, .2], post(), null, { role: ROLE.timber });  // 笠木
    if (tiled) { P.put('tileBox', f, [(a + b) / 2, h + .02, .015], [b - a + .2, .07, .34], vary(PAL.tile, r, .05), null, { role: ROLE.roof });
      P.put('cap', f, [(a + b) / 2, h + .05, .015], [b - a + .1, .12, .14], vary(PAL.tile, r, .05), null, { role: ROLE.roof }); }
  }
}
function hedgeRow(P, f, len, h, d, r, gaps) { // 生垣: a clipped core, small leaf clumps all over its faces, a few sprigs above the cut
  const g = () => vary(r.pick(C.hedge), r, .07, .08, .02);
  for (const [a, b] of spans(len, gaps)) {
    P.put('block', f, [(a + b) / 2, h * .5, 0], [b - a - .1, h - .06, d * .92], vary('#3f6a3a', r, .04), null, { aux: 0 });
    const n = Math.max(2, Math.round((b - a) / .32));
    for (let i = 0; i < n; i++) { const x = a + .08 + (i + .5) * (b - a - .16) / n;
      for (const z of [-1, 1]) for (let j = 0; j < 3; j++) P.put('leaf', f, [x + r.jit(.06), h * (.18 + j * .3) + r.jit(.05), z * d * .45], [.36, .34, .2], g(), [r() * 6, r() * 6, 0], near());
      P.put('leaf', f, [x + r.jit(.06), h - .04, r.jit(d * .25)], [.4, .16, d * .55], g(), [0, r() * 6, 0], near());
      if (r() < .25) P.put('leaf', f, [x, h + .06, r.jit(d * .3)], [.14, .16, .14], g(), [r() * 6, 0, 0], near()); }
  }
}
function blockWall(P, f, len, h, r, gaps) {
  const rows = Math.max(3, Math.round(h / .2)), bh = h / rows;
  for (const [a, b] of spans(len, gaps)) {
    P.put('cut', f, [(a + b) / 2, .05, 0], [b - a + .04, .14, .2], vary(C.blockDark, r, .03));               // the base
    for (let j = 0; j < rows; j++) { let x = a - (j % 2) * .2;
      while (x < b - .02) { const w = Math.min(.4, b - Math.max(x, a)), xa = Math.max(x, a); if (w > .05) {
        const fancy = j === rows - 2 && r() < .5 && w > .35; // 透かしブロック: a patterned block in the upper course now and then
        P.put('block', f, [xa + w / 2, .12 + (j + .5) * bh, 0], [w - .018, bh - .018, .15], fancy ? vary(C.blockDark, r, .03) : vary(C.block, r, .04, .03), [0, 0, r.jit(.004)], near());
        if (fancy) P.put('dark', f, [xa + w / 2, .12 + (j + .5) * bh, .02], [w * .55, bh * .5, .13], '#3c3a36', null, near()); }
        x += .4; } }
    P.put('block', f, [(a + b) / 2, .12 + h / 2, 0], [b - a, h, .15], vary(C.block, r, .02), null, { ...mid(), aux: bh });
    P.put('cut', f, [(a + b) / 2, .12 + h + .03, 0], [b - a + .04, .07, .2], vary(C.blockDark, r, .03));     // the coping
  }
}
// a roofed gate 棟門 (farm, a big old house), its leaves open into the yard
function gate(P, f, w, r) {
  const post = () => vary(PAL.timberDark, r, .05), top = 2.35;
  for (const s of [-1, 1]) { P.put('timber', f, [s * w / 2, top / 2, 0], [.22, top, .22], post(), null, { role: ROLE.timber });
    P.put('cut', f, [s * w / 2, .05, 0], [.42, .14, .42], vary(PAL.stone, r, .05));
    P.put('board', at(f, s * (w / 2 - .1), 0, -.1, s * -1.15), [-s * w / 4, 1.0, 0], [w / 2 - .15, 1.8, .06], vary(PAL.cedar, r, .06), null, { role: ROLE.boards }); }
  P.put('timber', f, [0, top - .2, 0], [w + .9, .2, .2], post(), null, { role: ROLE.timber });
  for (const d of [1, -1]) layRoof(P, f.clone().multiply(slopeFrame(V(-d * (w + 1.1) / 2, top + .6, 0), V(0, 0, d), .55)), () => [0, w + 1.1], .72, r,
    { rafters: false, barges: [{ side: -1, z0: 0, z1: .72 }, { side: 1, z0: 0, z1: .72 }] });
  layRidge(P, T(-(w + .9) / 2, top + .66, 0).premultiply(f), w + .9, r, { courses: 1, scale: .7 });
}

// ---------- things in the yard (f: x right, z forward, y = 0 the plot's top) ----------
function keiTruck(P, f, r) { // 軽トラ, nose toward +x; bodywork rounded by a large bevel, the bed's gates and the guard behind the cab
  const W = () => vary('#eceae4', r, .006, .01), D = '#2a2c2e', y = .02;
  for (const [fx, fz] of [[1.02, 1], [1.02, -1], [-.92, 1], [-.92, -1]]) { round(P, f, [fx, y + .27, fz * .6], .2, .27, C.tyre, 'rubber', [0, Math.PI / 2, 0]);
    round(P, f, [fx, y + .27, fz * .7], .02, .15, C.hub, 'log', [0, Math.PI / 2, 0], near()); P.put('dark', f, [fx, y + .45, fz * .62], [.7, .2, .28], '#232425', null, near()); }
  P.put('steel', f, [0, y + .42, 0], [3.1, .14, 1.02], D);
  P.put('paint', f, [1.36, y + 1.2, 0], [.42, .62, 1.4], W(), [0, 0, .32], mid()); // (a sloped cab front for the middle distance)
  P.put('paint', f, [1.06, y + .8, 0], [1.24, .6, 1.47], W()); P.put('paint', f, [.95, y + 1.38, 0], [1.0, .66, 1.42], W());
  P.put('pane', f, [1.43, y + 1.37, 0], [.04, .52, 1.3], C.pane, [0, 0, .24]); P.put('pane', f, [.96, y + 1.42, 0], [.72, .4, 1.44], C.pane); P.put('pane', f, [.45, y + 1.43, 0], [.02, .32, 1.05], C.pane, null, near());
  P.put('steel', f, [1.7, y + .56, 0], [.12, .16, 1.5], '#3a3c3e'); P.put('steel', f, [1.7, y + .86, 0], [.03, .14, .62], '#2a2c2e', null, near());
  for (const s of [-1, 1]) { P.put('pane', f, [1.69, y + .98, s * .55], [.03, .12, .2], '#e7e8e2', null, near()); P.put('steel', f, [1.36, y + 1.3, s * .8], [.1, .13, .05], D, null, near());
    P.put('paint', f, [-1.56, y + .66, s * .6], [.03, .14, .12], '#a6281e', null, near()); P.put('steel', f, [.62, y + .78, s * .74], [.006, .5, .012], '#9a9a94', null, near()); }
  P.put('paint', f, [-.55, y + .69, 0], [1.98, .06, 1.44], W());
  for (const s of [-1, 1]) P.put('paint', f, [-.55, y + .88, s * .7], [1.98, .34, .05], W()); P.put('paint', f, [-1.53, y + .88, 0], [.05, .34, 1.44], W());
  for (const s of [-1, 1]) P.put('steel', f, [.43, y + 1.2, s * .68], [.04, .95, .04], '#cfcfca', null, near());
  P.put('steel', f, [.43, y + 1.66, 0], [.04, .04, 1.4], '#cfcfca', null, near());
  if (r() < .6) { P.put('paint', f, [-.25, y + .9, .3], [.52, .32, .37], vary('#d98a2a', r, .05), [0, .05, 0], near()); P.put('paint', f, [-.25, y + .9, -.15], [.52, .32, .37], vary('#3d6fa8', r, .05), [0, -.03, 0], near()); }
}
function smallCar(P, f, r) { // a box-shaped 軽自動車, nose toward +x
  const body = r.pick(C.cars), c = () => vary(body, r, .01, .02), y = .02;
  for (const [fx, fz] of [[1.0, 1], [1.0, -1], [-.95, 1], [-.95, -1]]) { round(P, f, [fx, y + .27, fz * .6], .2, .27, C.tyre, 'rubber', [0, Math.PI / 2, 0]); round(P, f, [fx, y + .27, fz * .7], .02, .15, C.hub, 'log', [0, Math.PI / 2, 0], near()); }
  P.put('paint', f, [0, y + .7, 0], [3.25, .72, 1.44], c()); P.put('paint', f, [-.15, y + 1.32, 0], [2.65, .66, 1.36], c());
  P.put('pane', f, [1.12, y + 1.3, 0], [.05, .5, 1.24], C.pane, [0, 0, .5]); P.put('pane', f, [-.1, y + 1.34, 0], [2.3, .4, 1.38], C.pane);
  P.put('paint', f, [-.15, y + 1.68, 0], [2.55, .06, 1.3], c());
  for (const s of [-1, 1]) { P.put('pane', f, [1.63, y + .82, s * .5], [.03, .14, .28], '#ecebe3', null, near()); P.put('paint', f, [-1.63, y + .82, s * .55], [.03, .16, .14], '#b23028', null, near());
    P.put('steel', f, [.98, y + 1.12, s * .76], [.12, .1, .05], '#2c2d2e', null, near()); P.put('steel', f, [.25, y + .8, s * .73], [.005, .62, .01], '#7b7d7d', null, near()); }
  for (const s of [-1, 1]) P.put('steel', f, [s * 1.63, y + .42, 0], [.08, .16, 1.42], '#3b3d3f');
  // the middle distance's car has no bevels: a sloped nose and a darker window band keep it from reading as a block
  P.put('paint', f, [1.12, y + 1.16, 0], [.5, .62, 1.3], c(), [0, 0, .62], mid()); P.put('dark', f, [-.1, y + 1.34, 0], [2.32, .3, 1.4], '#2a3034', null, mid());
}
function woodpile(P, f, len, r) { // 薪棚: a rack of split logs under a board roof, against a wall
  const post = () => vary(PAL.timberDark, r, .05), h = 1.55;
  for (const x of [0, len]) for (const z of [-.25, .25]) P.put('timber', f, [x, h / 2, z], [.08, h, .08], post());
  // (the roof light weathered board, short of the logs' ends: from above a woodpile is its log ends, not a dark slab)
  for (let k = 0; k < Math.round(len / .3); k++) P.put('board', f, [(k + .5) * len / Math.round(len / .3), h + .05 + (k % 2) * .015, -.06], [len / Math.round(len / .3) + .02, .025, .5], vary('#a99d8b', r, .07), [.18, 0, r.jit(.01)], near());
  P.put('board', f, [len / 2, h + .06, -.06], [len + .1, .05, .5], vary('#a99d8b', r, .04), [.18, 0, 0], mid());
  let y = .06;
  for (let j = 0; j < 9; j++) { let x = .08 + (j % 2) * .06, top = 0;
    while (x < len - .1) { const d = r.range(.1, .16); round(P, f, [x + d / 2, y + d / 2, r.jit(.03)], .5 * r.range(.9, 1.05), d / 2, vary(r() < .55 ? '#c49a68' : '#8d6a4a', r, .1), 'log', [r() * 6, Math.PI / 2 + r.jit(.05), 0], near()); x += d * .96; top = Math.max(top, d); }
    y += top * .86; }
  P.put('board', f, [len / 2, y / 2, 0], [len - .1, y, .5], '#b08a62', null, mid());
}
function pots(P, f, n, r) { // potted plants in a row
  for (let i = 0; i < n; i++) { const x = i * .45 + r.jit(.05), s = r.range(.75, 1.25);
    round(P, f, [x, .14 * s, 0], .28 * s, .17 * s, vary(r.pick(C.pot), r, .06), 'log', [0, 0, Math.PI / 2], near());
    P.put('leaf', f, [x, .38 * s, 0], [.42 * s, .38 * s, .42 * s], vary(r.pick(C.hedge), r, .1, .1), [r() * 6, 0, 0], near());
    if (r() < .3) P.put('leaf', f, [x + .05, .55 * s, .03], [.12, .1, .12], vary(r.pick(['#d8405a', '#f0c84a', '#e9e3f2']), r, .05), null, near()); }
}
function tools(P, f, r) { // a hoe, a bamboo rake and a basket under the eave
  const wood = () => vary('#9a7a52', r, .05);
  P.put('timber', f, [0, .72, 0], [.035, 1.45, .035], wood(), [0, 0, -.3], near()); P.put('steel', f, [.24, .06, 0], [.04, .2, .16], '#55504a', [0, 0, .2], near());
  P.put('timber', f, [.45, .78, .2], [.03, 1.6, .03], vary('#c2a86a', r, .04), [0, 0, -.26], near());
  for (let k = 0; k < 7; k++) P.put('lath', f, [.68 + (k - 3) * .01, -.0, .2 + (k - 3) * .04], [.012, .4, .012], vary('#c7ad70', r, .05), [(k - 3) * .09, 0, -.32], near());
  round(P, f, [.95, .16, -.1], .32, .17, vary('#8a7148', r, .05), 'log', [0, 0, Math.PI / 2], near());
}
function laundry(P, f, r) { // 物干し: two T-posts, a pole, a few things drying
  const post = () => vary('#8d9396', r, .04), L = 2.6;
  for (const x of [0, L]) { P.put('steel', f, [x, .85, 0], [.06, 1.7, .06], post()); P.put('steel', f, [x, 1.66, 0], [.06, .05, .6], post(), null, near()); }
  for (const z of [-.25, .25]) round(P, f, [L / 2, 1.68, z], L + .3, .025, '#c9cfd2', 'log', [0, 0, 0], near());
  for (let i = 0; i < 2 + Math.floor(r() * 4); i++) { const x = .35 + i * .45 + r.jit(.05), h = r.range(.45, .8), z = r() < .5 ? -.25 : .25;
    P.put('board', f, [x, 1.68 - h / 2, z], [r.range(.3, .5), h, .02], vary(r.pick(C.cloth), r, .03, .05), [0, r.jit(.1), 0], near()); }
}
function vegPatch(P, f, w, d, r) { // a kitchen garden: ridges of soil, a row of greens on each, a few stakes
  const n = Math.max(2, Math.floor(d / .7));
  for (let i = 0; i < n; i++) { const z = (i + .5) * d / n;
    P.put('stone', f, [w / 2, .02, z], [w, .2, .45], vary(C.soil, r, .08), [0, r.jit(.02), 0]);
    const k = Math.round(w / .32), tone = r.pick(['#6fa35a', '#8cc063', '#5f8f55', '#cfd86a']);
    for (let j = 0; j < k; j++) P.put('leaf', f, [(j + .5) * w / k + r.jit(.04), .2, z + r.jit(.03)], [.24, .2, .24], vary(tone, r, .1, .1), [r() * 6, 0, 0], near());
    if (i % 2 && r() < .6) for (let j = 0; j < k; j += 2) P.put('lath', f, [(j + .5) * w / k, .55, z], [.02, .9, .02], vary('#b59a62', r, .05), [r.jit(.05), 0, r.jit(.05)], near()); }
}

// ---------- a town house's street front (町家: no front yard, the house on the street line) ----------
function bicycle(P, f, r) { // parked along a wall, front toward +x
  const c = r.pick(['#c9cfd2', '#2f6f8e', '#b8463c', '#e2ddd0']), y = .02;
  for (const x of [-.48, .48]) { round(P, f, [x, y + .33, 0], .035, .33, '#202122', 'rubber', [0, Math.PI / 2, 0], near()); round(P, f, [x, y + .33, 0], .05, .05, '#9a9c9c', 'log', [0, Math.PI / 2, 0], near()); }
  P.put('steel', f, [0, y + .62, 0], [.82, .035, .035], c, [0, 0, -.1], near()); P.put('steel', f, [.12, y + .45, 0], [.78, .035, .035], c, [0, 0, .55], near());
  P.put('steel', f, [-.2, y + .62, 0], [.035, .5, .035], c, [0, 0, .25], near()); P.put('steel', f, [.42, y + .68, 0], [.035, .55, .035], c, [0, 0, -.3], near());
  P.put('steel', f, [.5, y + .96, 0], [.04, .04, .5], '#3a3c3e', null, near()); P.put('rubber', f, [-.26, y + .9, 0], [.22, .08, .1], '#2a2a2a', null, near());
  P.put('steel', f, [.62, y + .86, 0], [.26, .18, .3], '#8e9496', null, near());                                                  // the basket
  P.put('steel', f, [0, y + .5, 0], [1.2, .7, .04], c, null, mid());
}
function bench(P, f, r) { // 縁台
  const w = vary('#a98a62', r, .05);
  P.put('board', f, [0, .42, 0], [1.4, .05, .42], w); for (const x of [-.6, .6]) for (const z of [-.15, .15]) P.put('timber', f, [x, .2, z], [.06, .4, .06], w, null, near());
}
function noren(P, f, w, y, r) { // a shop curtain over the door, three panels, and now and then a sign board above it
  const c = vary(r.pick(['#2f4a7a', '#3c5a46', '#7a2f2f', '#d9cfb8']), r, .03);
  P.put('timber', f, [0, y + .03, .02], [w + .1, .04, .04], '#3b2d21', null, near());
  for (let i = 0; i < 3; i++) P.put('board', f, [(i - 1) * w / 3, y - .32, .02 + (i % 2) * .006], [w / 3 - .025, .62, .015], c, [r.jit(.03), 0, 0], { aux: 0 });
}
function sign(P, f, w, y, r) {
  P.put('board', f, [0, y, .04], [w, .34, .05], vary('#3b2d21', r, .04), null);
  P.put('board', f, [0, y, .07], [w * .82, .22, .015], vary('#e3d8bf', r, .03), null, near());
}
function sideGate(P, f, w, r) { // a low gate closing the passage 路地 between two town houses
  if (w < .15) return; const post = vary(PAL.timberDark, r, .05);
  for (const x of [.035, w - .035]) P.put('timber', f, [x, .6, 0], [.07, 1.2, .07], post, null, near());
  P.put('board', f, [w / 2, .62, 0], [w - .06, 1.0, .03], vary(mix(PAL.cedar, PAL.cedarGrey, .4), r, .05), null, { role: ROLE.boards });
  P.put('timber', f, [w / 2, 1.18, 0], [w, .05, .1], post, null, near());
}
function storeShed(P, f, r) { // 物置: a small steel shed at the back
  const c = vary(r.pick(['#c9cbc4', '#b9c4bf', '#cfc6b2']), r, .02);
  P.put('paint', f, [0, .8, 0], [1.6, 1.6, 1.0], c); P.put('steel', f, [0, 1.66, .02], [1.72, .08, 1.14], vary('#8c9290', r, .03), [.08, 0, 0]);
  for (const x of [-.4, .4]) P.put('steel', f, [x, .78, .51], [.76, 1.4, .02], vary(c, r, .02), null, near());
  P.put('steel', f, [0, .78, .53], [.02, 1.4, .02], '#6f7474', null, near());
}
function dryingRack(P, f, r) { // a pole rack with radishes or persimmons drying (大根干し), on two A-frames
  const L = 2.6, wood = () => vary('#9a7a52', r, .05);
  for (const x of [0, L]) for (const s of [-1, 1]) P.put('timber', f, [x, .8, s * .2], [.05, 1.7, .05], wood(), [s * .24, 0, 0]);
  round(P, f, [L / 2, 1.5, 0], L + .2, .03, vary('#c2a86a', r, .04), 'log', [0, 0, 0], near());
  const radish = r() < .6;
  for (let i = 0; i < 9; i++) P.put(radish ? 'leaf' : 'leaf', f, [.25 + i * (L - .5) / 8 + r.jit(.03), radish ? 1.15 : 1.25, r.jit(.04)], radish ? [.12, .6, .12] : [.12, .4, .12],
    vary(radish ? '#efece2' : '#e07a2e', r, .05), [0, r() * 6, 0], near());
  P.put('board', f, [L / 2, 1.2, 0], [L - .3, .5, .08], radish ? '#d9d6cc' : '#c7743a', null, mid());
}

// ---------- the plot ----------
// what a plot has, by its number: the boundary, the car, and two or three of the rest
export function choose(type, n, plot) {
  const r = rng(n * 7919 + type.length);
  const boundary = plot.walled ? 'none' : type === 'farm' ? r.pick(['board', 'board', 'hedge', 'tiled']) : type === 'kura' ? r.pick(['block', 'board', 'none']) : type === 'town' ? r.pick(['board', 'block', 'block', 'none']) : r.pick(['board', 'hedge', 'hedge', 'block']);
  const car = !plot.pad ? null : r() < .2 ? null : type === 'farm' || r() < .3 ? 'truck' : 'car';
  const extras = ['pots', 'tools', 'woodpile', 'laundry', 'veg', 'rack'].filter(k => r() < { pots: .7, tools: type === 'farm' || type === 'shed' ? .9 : .4, woodpile: type === 'farm' || type === 'shed' ? .8 : .3, laundry: .45, veg: type === 'farm' || type === 'shed' ? .8 : .3, rack: type === 'farm' ? .7 : 0 }[k]);
  return { boundary, car, extras, seed: n };
}
export const YARD_VARIANTS = 16;
// The yard of one house: type, form (its house's: where the body and the door are), and its site:
//   { road (ROAD mask), n (0..YARD_VARIANTS-1), rect (the plot's rectangle in the house frame, u, from the layout's plot
//     record; else the type's PLOTS), back (a town street's narrow plot: no front yard), compound (a farm's compound
//     number, the same for the farm and its storehouse or shed), member (a storehouse or shed of a farm's compound) }
// Nothing is laid outside rect: a fence, a hedge or a car never reaches into a neighbour or onto the lane.
export function buildYard(P, type, form, site = {}) {
  const base = PLOTS[type]; if (!base) return;
  const road = site.road ?? ROAD.front, n = site.n ?? 0, rect = site.rect || base;
  const plot = { x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1, walled: base.walled };
  const inRect = b => b.x0 >= plot.x0 + .3 && b.x1 <= plot.x1 - .3 && b.z0 >= plot.z0 + .3 && b.z1 <= plot.z1 - .3;
  const padBox = base.pad && { x0: base.pad.x - base.pad.w / 2, x1: base.pad.x + base.pad.w / 2, z0: base.pad.z - base.pad.d / 2, z1: base.pad.z + base.pad.d / 2 };
  plot.pad = !site.back && !site.member && padBox && inRect(padBox) ? base.pad : null;
  const { body, door, eave } = placeOf(type, form), pick = choose(type, site.compound != null ? site.compound % YARD_VARIANTS : n, plot), r = rng(pick.seed * 131 + form * 17 + road + n * 7);
  const taken = [{ x0: body.x0 - eave * .5, x1: body.x1 + eave * .5, z0: body.z0 - .3, z1: body.z1 + .3 }];
  const pad = plot.pad, free = b => inRect(b) && !taken.some(t => b.x0 < t.x1 && b.x1 > t.x0 && b.z0 < t.z1 && b.z1 > t.z0);
  const place = (w, d, candidates, fn) => { for (const [x, z, ry] of candidates) { const c = Math.abs(Math.cos(ry || 0)) > .5, hw = (c ? w : d) / 2, hd = (c ? d : w) / 2, b = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
    if (free(b)) { taken.push(b); fn(T(x, G, z, ry || 0)); return true; } } return false; };
  if (site.back) { townFront(); return taken; }
  if (pad) taken.push(padBox);
  taken.push({ x0: door.x - .8, x1: door.x + .8, z0: door.z - .5, z1: plot.z1 }); // the way to the door
  // the boundary along each road side, its corners turned 2.5 u into the plot's other sides. A farm's compound shares
  // one boundary (its storehouse and shed take the farm's), and the farm's has a roofed gate at the way to its door.
  const farmGate = type === 'farm' && (site.compound != null || site.farmstead || pick.boundary === 'tiled');
  const kind = site.compound != null ? (pick.boundary === 'hedge' ? 'board' : pick.boundary) : pick.boundary;
  const g = G - .02, inset = .35, edges = {
    1: { o: V(plot.x0 + inset, g, plot.z1 - inset), dir: 0, len: plot.x1 - plot.x0 - 2 * inset },
    2: { o: V(plot.x1 - inset, g, plot.z1 - inset), dir: Math.PI / 2, len: plot.z1 - plot.z0 - 2 * inset },
    4: { o: V(plot.x1 - inset, g, plot.z0 + inset), dir: Math.PI, len: plot.x1 - plot.x0 - 2 * inset },
    8: { o: V(plot.x0 + inset, g, plot.z0 + inset), dir: -Math.PI / 2, len: plot.z1 - plot.z0 - 2 * inset } };
  if (kind !== 'none') for (const bit of [1, 2, 4, 8]) {
    const e = edges[bit], f = T(e.o.x, e.o.y, e.o.z, e.dir), along = (x, z) => { const c = Math.cos(e.dir), s = Math.sin(e.dir); return (x - e.o.x) * c - (z - e.o.z) * s; };
    const len = e.len;
    if (!(road & bit)) { // not a road: only the corners' returns next to a road side (a compound's member: none, its farm's run goes on)
      if (site.member) continue;
      const prev = bit === 1 ? 8 : bit / 2, next = bit === 8 ? 1 : bit * 2;
      if (road & prev) line(f, 0, Math.min(2.5, len), []);
      if (road & next) line(f, Math.max(0, len - 2.5), len, []);
      continue;
    }
    const gaps = [];
    if (bit === 1) { gaps.push([along(door.x, 0) - 1.3, along(door.x, 0) + 1.3]); if (pad) gaps.push([along(pad.x, 0) - pad.w / 2 - .2, along(pad.x, 0) + pad.w / 2 + .2]); }
    line(f, 0, len, gaps, bit === 1 && farmGate ? door : null);
  }
  function line(f, a, b, gaps, gateAt) {
    const fl = at(f, a, 0, 0), L = b - a, gp = gaps.map(([p, q]) => [p - a, q - a]);
    if (kind === 'hedge') hedgeRow(P, at(fl, 0, 0, -.42), L, 1.15, .7, r, gp); // (a hedge's leaves bulge: its middle a little further in)
    else if (kind === 'block') blockWall(P, fl, L, 1.0, r, gp);
    else boardFence(P, fl, L, kind === 'tiled' ? 1.75 : 1.5, r, gp, { tiled: kind === 'tiled' });
    if (gateAt) gate(P, T(gateAt.x, g, f.elements[14] - .45, 0), 2.2, r); // (set back a little: its roof stays over the plot)
  }
  // the car on its pad; the farm's truck always
  if (pad && (pick.car || type === 'farm')) { const f = T(pad.x, G + .01, pad.z, pad.turn + (r() < .5 ? Math.PI : 0) + r.jit(.06)); (pick.car === 'car' && type !== 'farm' ? smallCar : keiTruck)(P, f, r); }
  // the rest wherever there is room: by the door, under the eave, at the back (a compound's storehouse or shed: tools only)
  for (const k of site.member ? pick.extras.filter(k => k === 'tools' || k === 'woodpile') : pick.extras) {
    if (k === 'pots') place(1.6, .6, [[door.x - 1.6, door.z + .55], [door.x + 1.7, door.z + .55], [body.x0 + 1, body.z1 + .5]], f => pots(P, at(f, -.6, 0, 0), 2 + Math.floor(r() * 3), r));
    if (k === 'tools') place(1.3, .6, [[body.x1 + .45, body.z1 - 1.2, Math.PI / 2], [body.x0 - .45, body.z1 - 1.5, -Math.PI / 2], [body.x1 + .45, body.z0 + 1.5, Math.PI / 2]], f => tools(P, at(f, -.5, 0, 0), r));
    if (k === 'woodpile') place(2.4, .9, [[body.x0 - .7, (body.z0 + body.z1) / 2, -Math.PI / 2], [body.x1 + .7, (body.z0 + body.z1) / 2 - .5, Math.PI / 2], [(body.x0 + body.x1) / 2 - 1, body.z0 - .7, Math.PI]], f => woodpile(P, at(f, -1.1, 0, 0), 2.2, r));
    if (k === 'laundry') place(3, .8, [[(body.x0 + body.x1) / 2 + 1, body.z0 - 1.4], [body.x1 + 1.6, body.z0 + 1.6, Math.PI / 2], [body.x0 - 1.6, body.z0 + 1.6, Math.PI / 2], [(body.x0 + body.x1) / 2, plot.z1 - 1.3]], f => laundry(P, at(f, -1.3, 0, 0), r));
    if (k === 'veg') place(2.6, 2.4, [[plot.x0 + 1.7, plot.z0 + 1.6], [plot.x1 - 1.7, plot.z0 + 1.6], [plot.x0 + 1.7, (plot.z0 + plot.z1) / 2 + 1]], f => vegPatch(P, at(f, -1.2, 0, -1.1), 2.4, 2.2, r));
    if (k === 'rack') place(3, .8, [[body.x0 + 1.8, body.z1 + 2.2], [body.x1 - 2.2, body.z1 + 2.6], [plot.x0 + 2, body.z1 + 1.6]], f => dryingRack(P, at(f, -1.3, 0, 0), r));
  }
  return taken; // (what stands where, for the ground laid round it: piece-ground.js)
  // a narrow town plot: pots, a bicycle, a bench along the street front; a curtain and a sign over some doors; low gates
  // across the passages to the neighbours; behind, a small shed and a laundry pole if there is room
  function townFront() {
    const fz = body.z1, front = T(0, G, fz, 0);
    if (type === 'town' && r() < .6) noren(P, T(door.x, G, door.z + .08, 0), 1.25, 2.25, r);
    if (type === 'town' && r() < .35) sign(P, T(door.x, G, door.z + .04, 0), 1.5, 2.62, r);
    const spots = [[door.x - 1.4], [door.x + 1.5], [body.x0 + .8], [body.x1 - .8]].map(([x]) => x).filter(x => Math.abs(x - door.x) > 1.1 && x > plot.x0 + .3 && x < plot.x1 - .3);
    const strip = plot.z1 - fz; // (what of the street front is the house's: the pots stand on it, a bicycle or a bench only on a deep one)
    if (spots.length && strip > .45 && r() < .8) pots(P, T(spots[0] - .4, G, plot.z1 - .34, 0), 2 + Math.floor(r() * 2), r);
    if (spots.length > 1 && strip > .65 && r() < .45) bicycle(P, T(spots[1], G, plot.z1 - .32, r() < .5 ? 0 : Math.PI), r);
    else if (spots.length > 1 && strip > .6 && r() < .3) bench(P, T(spots[1], G, plot.z1 - .3, 0), r);
    for (const [a, b2] of [[body.x1, plot.x1 - .05], [plot.x0 + .05, body.x0]]) if (b2 - a > .15) sideGate(P, at(front, a, -.01, -.4), b2 - a, r);
    if (r() < .55) place(3, .8, [[(body.x0 + body.x1) / 2, body.z0 - 1.1], [(body.x0 + body.x1) / 2, (body.z0 + plot.z0) / 2]], f => laundry(P, at(f, -1.3, 0, 0), r));
    if (r() < .45) place(1.7, 1.1, [[body.x0 + 1.1, plot.z0 + .9], [body.x1 - 1.1, plot.z0 + .9]], f => storeShed(P, f, r));
    if (r() < .35) place(1.6, .6, [[body.x1 - 1.2, body.z0 - .5]], f => pots(P, at(f, -.6, 0, 0), 3, r));
  }
}
const cache = new Map();
// a yard's pieces, kept for a few hundred plots (each plot's rectangle is its own)
export function yardTemplate(type, form, site = {}) {
  const q = v => Math.round(v * 10) / 10, rc = site.rect, key = [type, form, site.road, site.n, site.back ? 1 : 0, site.farmstead ? 1 : 0, site.compound ?? '', site.member ? 1 : 0, rc ? [q(rc.x0), q(rc.x1), q(rc.z0), q(rc.z1)].join('/') : ''].join(':');
  if (!cache.has(key)) {
    const P = new PieceRecorder(), taken = buildYard(P, type, form, site) || [], t = P.finish(); t.taken = taken; if (t.pieces) t.triangles = templateTriangles(t);
    cache.set(key, t.pieces ? t : null); if (cache.size > 400) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}
// a house's yard site from its item: the layout's plot record when it has one (village-layout.js), else the type's plot
export function yardSite(it, spot) {
  const p = it?.plot, n = Math.min(YARD_VARIANTS - 1, Math.floor(spot(it, 14) * YARD_VARIANTS)), site = { road: roadOf(it), n };
  if (p?.rect && [p.rect.x0, p.rect.x1, p.rect.z0, p.rect.z1].every(Number.isFinite)) {
    site.rect = { ...p.rect }; site.back = p.yard === 'back'; site.farmstead = (p.fabric ?? it.fabric) === 'farmstead';
    const own = typeof p.id === 'number' ? p.id : null, comp = typeof p.compound === 'number' ? p.compound : p.compound?.id ?? null;
    if (comp != null) { site.compound = comp; site.member = comp !== own; }
  }
  return site;
}
export const yardKey = yardSite;
