// Piece-built houses, part 7: the ground at a house's foot, to the same grain as the house. A house whose walls are
// boards and whose roof is tiles cannot stand on one flat colour. Laid piece by piece like the yard and drawn with it
// in the same tiers (piece-houses.js):
//   · 雨落ち: under each eave's drip line a trench of loose cobbles on a dark bed, a row of edging stones along it,
//     cobbles kicked out past the stones so its edge is a scatter, not a line; open at the door;
//   · wall feet nobody walks along (the flanks, the back): tufts of weeds, moss cushions at the back where it stays damp;
//   · the trodden yard: stones trodden flush, plantain-like low tufts, taller weeds in the back corners and along the
//     plot's back edge;
//   · the parking pad: two wheel ruts of darker earth with a strip of weeds between, a puddle at one end of some;
//   · a farm's, a storehouse's and a shed's back corner: what waits there — lumber on sleepers, a heap of sand, a heap
//     of crushed stone, a stack of blocks.
// Nothing is laid outside the plot's rectangle or on the yard's things (piece-yard.js `taken`).
// Units: u, the house frame (+z the street), the plot's top at G. No scene or DOM state.
import * as THREE from 'three';
import { rng, vary, mix, PieceRecorder, templateTriangles } from './piece-kit.js';
import { G, PAL } from './piece-build.js';
import { placeOf } from './piece-types.js';
import { PLOTS, yardTemplate } from './piece-yard.js';

const near = o => ({ ...o, tier: 'near' }), mid = o => ({ ...o, tier: 'mid' });
const T = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const GRAVEL = ['#8f8a80', '#a39c8e', '#77726a', '#b3ab9e', '#9a9388', '#7d7870', '#beb7aa', '#9a8468', '#676360', '#838a8e'];
const WEED = ['#7f9a58', '#8fa862', '#6f8c4e', '#9aa862', '#86a05a'], MOSS = ['#66783c', '#788a46', '#5c6e3a', '#8a9650'];
export const GROUND = Object.freeze({ trench: .36, cobble: 15, edging: .34, weeds: .55 }); // the trench's width (u); cobbles per metre of it; an edging stone's length; weeds per metre of quiet wall

export function buildGround(P, type, form, site = {}, taken = []) {
  const base = PLOTS[type]; if (!base || base.walled) return;
  const rect = site.rect || base, plot = { x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1 };
  const { body, door, eave } = placeOf(type, form), r = rng(((site.n ?? 0) + 1) * 7477 + form * 131 + type.length * 17 + (site.road ?? 1));
  const inPlot = (x, z, pad = .25) => x > plot.x0 + pad && x < plot.x1 - pad && z > plot.z0 + pad && z < plot.z1 - pad;
  const onThing = (x, z, pad = .12) => taken.slice(1).some(b => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
  const inBody = (x, z, pad = 0) => x > body.x0 - pad && x < body.x1 + pad && z > body.z0 - pad && z < body.z1 + pad;
  const doorWay = (x, z) => Math.abs((x - door.x) * door.out[1] - (z - door.z) * door.out[0]) < .95 && (x - door.x) * door.out[0] + (z - door.z) * door.out[1] > -.3;
  const stone = () => r() < .25 ? mix(PAL.stone, PAL.stoneMoss, r.range(.3, .7)) : vary(PAL.stone, r, .08);
  const O = T(0, G, 0);
  const cobble = (x, z, s, o = near()) => P.put('stone', O, [x, s * .22, z], [s * r.range(.9, 1.5), s * r.range(.5, .8), s * r.range(.8, 1.1)], vary(r.pick(GRAVEL), r, .07, .03), [r.jit(.3), r() * 6.28, r.jit(.3)], o);
  // a tuft: a handful of blades (thin prisms) leaning out of one root; from the middle distance, two crossed
  const tuft = (x, z, h, w = 1) => { const c = vary(r.pick(WEED), r, .08, .05), f = T(x, G, z, r() * 6.28), n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r.jit(.4), lean = r.range(.25, .7), hh = h * r.range(.6, 1);
      P.put('prism', f, [Math.cos(a) * .03, 0, Math.sin(a) * .03], [.085 * w * r.range(.8, 1.3), hh, .012], vary(c, r, .06), [lean, a, 0], near()); }
    for (const a of [0, Math.PI / 2]) P.put('prism', f, [0, 0, 0], [.3 * w, h * .8, .02], c, [r.jit(.15), a, 0], mid()); };
  // a rosette: broad low leaves flat on trodden ground (車前草)
  const rosette = (x, z, s) => { const c = vary(r.pick(WEED), r, .07, .05), f = T(x, G, z, r() * 6.28);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r.jit(.3); P.put('prism', f, [Math.cos(a) * .02, .012, Math.sin(a) * .02], [s * .5, s * r.range(.9, 1.2), .012], vary(c, r, .06), [1.35 + r.jit(.12), a, 0], near()); } };
  const moss = (x, z, s, o = near()) => P.put('leaf', O, [x, s * .04, z], [s * r.range(.8, 1.4), s * r.range(.22, .34), s * r.range(.8, 1.3)], vary(r.pick(MOSS), r, .08, .04), [0, r() * 6.28, 0], o);

  // ---------- the drip line: body + eave, each side that lies inside the plot ----------
  const e = Math.min(eave, 1.1), W = GROUND.trench, back = site.back; // (a town plot on its street: no trench on the street side)
  const sides = [
    { ax: body.x0 - e, az: body.z1 + e, bx: body.x1 + e, bz: body.z1 + e, nx: 0, nz: 1, front: true },
    { ax: body.x1 + e, az: body.z1 + e, bx: body.x1 + e, bz: body.z0 - e, nx: 1, nz: 0 },
    { ax: body.x1 + e, az: body.z0 - e, bx: body.x0 - e, bz: body.z0 - e, nx: -0, nz: -1, rear: true },
    { ax: body.x0 - e, az: body.z0 - e, bx: body.x0 - e, bz: body.z1 + e, nx: -1, nz: 0 } ];
  for (const s of sides) {
    if (back && s.front) continue;
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az), ux = (s.bx - s.ax) / L, uz = (s.bz - s.az) / L, ry = Math.atan2(-uz, ux);
    if (!inPlot(s.ax + ux * L / 2 + s.nx * (W / 2 + .2), s.az + uz * L / 2 + s.nz * (W / 2 + .2), .1)) continue; // no room on this side
    const ok = t => { const x = s.ax + ux * t, z = s.az + uz * t; return inPlot(x, z, .15) && !doorWay(x, z) && !onThing(x, z, .05); };
    // runs of the trench between what interrupts it
    const runs = []; let a = null; for (let t = 0; t <= L + 1e-6; t += .2) { if (ok(t)) { if (a === null) a = t; } else if (a !== null) { if (t - .2 - a > .5) runs.push([a, t - .2]); a = null; } } if (a !== null && L - a > .5) runs.push([a, L]);
    for (const [p, q] of runs) {
      const len = q - p, mx = s.ax + ux * (p + q) / 2, mz = s.az + uz * (p + q) / 2;
      P.put('cut', T(mx, G, mz, ry), [0, .0, 0], [len, .05, W], vary('#6f6b63', r, .04), null, near());                 // the dark bed between the cobbles
      P.put('cut', T(mx, G, mz, ry), [0, .005, 0], [len, .06, W + .1], vary('#8d887e', r, .04), null, mid());           // from the middle distance: one grey band
      for (let i = 0; i < len * GROUND.cobble; i++) { const t = p + r() * len, o = r.jit(W / 2 - .03); cobble(s.ax + ux * t + s.nx * o, s.az + uz * t + s.nz * o, r.range(.1, .17) * (r() < .05 ? 1.5 : 1)); }
      for (let i = 0; i < len * 1.6; i++) { const t = p + r() * len, o = W / 2 + .1 + Math.abs(r.jit(.5)) * r(), x = s.ax + ux * t + s.nx * o, z = s.az + uz * t + s.nz * o; if (inPlot(x, z) && !onThing(x, z)) cobble(x, z, r.range(.07, .12)); }
      let t = p; while (t < q - .12) { const w = Math.min(q - t, GROUND.edging * r.range(.7, 1.25)), x = s.ax + ux * (t + w / 2) + s.nx * (W / 2 + .07), z = s.az + uz * (t + w / 2) + s.nz * (W / 2 + .07);            // 縁石
        P.put('stone', T(x, G, z, ry), [0, .03, 0], [w, r.range(.13, .18), r.range(.16, .22)], stone(), [r.jit(.05), r.jit(.12) + (r() < .5 ? Math.PI : 0), r.jit(.05)], near()); t += w * .97; }
      // weeds outside the stones, the odd one up through the cobbles; moss on the back trench
      for (let i = 0; i < len * (s.front ? .25 : GROUND.weeds); i++) { const t2 = p + r() * len, o = r() < .15 ? r.jit(W / 3) : W / 2 + r.range(.2, .5), x = s.ax + ux * t2 + s.nx * o, z = s.az + uz * t2 + s.nz * o;
        if (!inPlot(x, z) || onThing(x, z, .2)) continue; if (r() < .3) rosette(x, z, r.range(.2, .32)); else tuft(x, z, r.range(.25, .55)); }
      if (s.rear || (!s.front && r() < .4)) { for (let i = 0; i < len * 1.1; i++) { const t2 = p + r() * len, o = r.jit(W / 2 + .25); moss(s.ax + ux * t2 + s.nx * o, s.az + uz * t2 + s.nz * o, r.range(.18, .4)); }
        P.put('leaf', O, [mx + r.jit(len / 3) * Math.abs(ux), .0, mz + r.jit(len / 3) * Math.abs(uz)], [r.range(.7, 1.2), .07, r.range(.5, .8)], vary(r.pick(MOSS), r, .06, .04), [0, ry + r.jit(.3), 0], mid()); } // (from the middle distance: one low patch)
    }
  }
  // ---------- wall feet under the eaves: the flanks and the back ----------
  for (const [x0, z0, x1, z1, nx, nz, rear] of [[body.x1, body.z1, body.x1, body.z0, 1, 0, 0], [body.x1, body.z0, body.x0, body.z0, 0, -1, 1], [body.x0, body.z0, body.x0, body.z1, -1, 0, 0]]) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    for (let i = 0; i < L * (rear ? 1.3 : .8); i++) { const t = r(), o = r.range(.12, Math.max(.2, e - W / 2 - .12)), x = x0 + (x1 - x0) * t + nx * o, z = z0 + (z1 - z0) * t + nz * o;
      if (!inPlot(x, z) || onThing(x, z, .2) || doorWay(x, z)) continue;
      if (rear && r() < .45) moss(x, z, r.range(.2, .45)); else if (r() < .35) rosette(x, z, r.range(.18, .3)); else tuft(x, z, r.range(.2, .5) * (rear ? 1.2 : 1)); }
  }
  // ---------- the yard: trodden-in stones, low weeds; tall weeds where nobody goes ----------
  const area = (plot.x1 - plot.x0) * (plot.z1 - plot.z0);
  for (let i = 0; i < area * .3; i++) { const x = r.range(plot.x0 + .3, plot.x1 - .3), z = r.range(plot.z0 + .3, plot.z1 - .3); if (inBody(x, z, e + W) || onThing(x, z) || doorWay(x, z)) continue;
    const k = r(); if (k < .3) P.put('stone', O, [x, -.02, z], [r.range(.14, .3), .08, r.range(.12, .24)], vary(PAL.stone, r, .1, .04), [0, r() * 6.28, 0], near()); else if (k < .75) rosette(x, z, r.range(.16, .28)); else tuft(x, z, r.range(.15, .3), .8); }
  if (!back) for (const cx of [plot.x0 + .5, plot.x1 - .5]) for (let i = 0; i < 6; i++) { const x = cx + r.jit(.45), z = plot.z0 + .5 + Math.abs(r.jit(1.6)); if (inPlot(x, z, .15) && !inBody(x, z, .3) && !onThing(x, z, .2)) tuft(x, z, r.range(.45, .95), 1.3); }
  for (let i = 0; i < (plot.x1 - plot.x0) * .7; i++) { const x = r.range(plot.x0 + .3, plot.x1 - .3), z = plot.z0 + r.range(.2, .55); if (!inBody(x, z, .2) && !onThing(x, z, .2)) tuft(x, z, r.range(.3, .7)); }
  // ---------- the parking pad: ruts, the strip between them, a puddle ----------
  const pad = base.pad, padBox = pad && { x0: pad.x - pad.w / 2, x1: pad.x + pad.w / 2, z0: pad.z - pad.d / 2, z1: pad.z + pad.d / 2 };
  if (pad && !back && !site.member && padBox.x0 >= plot.x0 + .3 && padBox.x1 <= plot.x1 - .3 && padBox.z0 >= plot.z0 + .3 && padBox.z1 <= plot.z1 - .3) {
    const along = Math.abs(Math.sin(pad.turn)) > .5, len = (along ? pad.d : pad.w) - .1, f = T(pad.x, G, pad.z, along ? 0 : Math.PI / 2); // the car's way: z of f
    for (const sx of [-.62, .62]) { P.put('earth', f, [sx, .0, 0], [.34, .03, len], vary('#7d6c56', r, .05), [0, r.jit(.02), 0]);
      for (let i = 0; i < 9; i++) cobble(...xz(f, sx + r.jit(.2), r.jit(len / 2 - .1)), r.range(.06, .1)); }
    for (let i = 0; i < 7; i++) { const [x, z] = xz(f, r.jit(.2), r.jit(len / 2 - .2)); if (r() < .6) rosette(x, z, r.range(.18, .28)); else tuft(x, z, r.range(.12, .22), .8); }
    if (r() < .6) { const [x, z] = xz(f, r() < .5 ? -.62 : .62, (r() < .5 ? -1 : 1) * (len / 2 - .9)); P.put('water', O, [x, -.035, z], [r.range(.5, .8), .1, r.range(.9, 1.4)], vary('#56646e', r, .04, .03), [0, (along ? 0 : Math.PI / 2) + r.jit(.2), 0]);
      P.put('earth', O, [x, .0, z], [1.0, .025, 1.6], vary('#665846', r, .04), [0, (along ? 0 : Math.PI / 2) + r.jit(.2), 0], near()); }
  }
  // ---------- what waits in the back corner of a working plot ----------
  if ((type === 'farm' || type === 'shed' || (type === 'kura' && r() < .5)) && !back) {
    const free = (x, z, hw, hd) => inPlot(x - hw, z - hd, .2) && inPlot(x + hw, z + hd, .2) && !inBody(x - hw, z - hd, e + W) && !inBody(x + hw, z + hd, e + W) && !inBody(x + hw, z - hd, e + W) && !inBody(x - hw, z + hd, e + W) && ![[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].some(([a, b]) => onThing(x + a * hw, z + b * hd, .1));
    const spots = [[plot.x1 - 2.1, plot.z0 + 1.3], [plot.x0 + 2.1, plot.z0 + 1.3], [plot.x1 - 1.6, (plot.z0 + body.z0) / 2], [plot.x0 + 1.6, (plot.z0 + body.z0) / 2], [plot.x0 + 1.6, body.z1 + 2.4], [plot.x1 - 1.6, body.z1 + 2.4]];
    const all = [lumber, heap, blocks, heap], first = Math.floor(r() * 4), piles = [0, 1, 2].map(i => all[(first + i) % 4]).slice(0, type === 'farm' ? 3 : 2); let hue = r() < .5;
    for (const pile of piles) { const hw = pile === lumber ? 1.9 : pile === heap ? 1.0 : .8, hd = pile === lumber ? .6 : pile === heap ? .9 : .5;
      const at = spots.findIndex(([x, z]) => free(x, z, hw, hd)); if (at < 0) continue; const [x, z] = spots.splice(at, 1)[0]; taken.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });
      pile(T(x, G, z, r.jit(.08)), hue = !hue); for (let i = 0; i < 6; i++) { const a = r() * 6.28; tuft(x + Math.cos(a) * (hw + .2), z + Math.sin(a) * (hd + .2), r.range(.3, .7)); } }
  }
  function xz(f, x, z) { const el = f.elements; return [el[12] + x * el[0] + z * el[8], el[14] + x * el[2] + z * el[10]]; }
  function lumber(f) { // 材木: boards on sleepers, a stone on top against the wind
    const grey = () => vary(mix(PAL.cedar, PAL.cedarGrey, r.range(.3, .9)), r, .09);
    for (const x of [-1.2, 0, 1.2]) P.put('timber', f, [x, .06, 0], [.12, .12, 1.0], vary(PAL.timber, r, .07), [0, r.jit(.04), 0]);
    for (let j = 0; j < 4; j++) for (let i = 0; i < (j === 3 ? 3 : 5); i++) P.put('board', f, [r.jit(.06), .15 + j * .05, -.42 + i * .21 + (j === 3 ? .1 : 0)], [r.range(3.1, 3.6), .04, .19], j === 3 || r() < .3 ? grey() : vary(PAL.pale, r, .07), [0, r.jit(.012), 0], near());
    P.put('board', f, [0, .23, 0], [3.4, .2, 1.0], vary(mix(PAL.pale, PAL.cedarGrey, .4), r, .04), null, mid());
    P.put('stone', f, [.8, .4, .05], [.3, .16, .24], stone(), [0, r() * 6, 0], near());
  }
  function heap(f, sand) { // 砂 or 砕石: a low dome, loose grains round its foot
    const c = sand ? vary('#c0aa80', r, .04) : vary('#8b877f', r, .05), rx = r.range(.85, 1.05), rz = r.range(.75, .9), h = sand ? .5 : .4;
    P.put('stone', f, [0, 0, 0], [rx * 2, h * 2, rz * 2], c, [0, r() * 6.28, 0]);
    for (let i = 0; i < (sand ? 14 : 70); i++) { const a = r() * 6.28, d = sand ? r.range(.95, 1.4) : Math.sqrt(r()) * 1.3, q = 1 - d * d, y = q > 0 ? h * Math.sqrt(q) * .9 : 0, [x, z] = xz(f, Math.cos(a) * rx * d, Math.sin(a) * rz * d), s = sand ? r.range(.05, .09) : r.range(.09, .15);
      P.put('stone', O, [x, y + s * .2, z], [s * r.range(.9, 1.4), s * .7, s], sand ? vary(c, r, .06) : vary(r.pick(GRAVEL), r, .07, .03), [r.jit(.4), r() * 6.28, r.jit(.4)], near()); }
    if (sand) P.put('board', f, [-.3, .5, .45], [.035, 1.2, .035], vary(PAL.timber, r, .06), [.5, .6, 0], near());   // a shovel left standing in it
  }
  function blocks(f) { // ブロック: a stack, one fallen beside it
    for (let j = 0; j < 3; j++) for (let i = 0; i < (j === 2 ? 2 : 3); i++) for (let k = 0; k < 2; k++) P.put('block', f, [-.4 + i * .4 + (j % 2) * .1, .095 + j * .19, -.1 + k * .2], [.39, .19, .19], vary('#a8a69d', r, .05), [0, r.jit(.02), 0], near());
    P.put('block', f, [0, .28, 0], [1.2, .56, .4], vary('#a8a69d', r, .03), null, mid());
    P.put('block', f, [.75, .075, .35], [.39, .15, .19], vary('#a8a69d', r, .05), [0, .7, 0], near());
  }
}

const cache = new Map();
// the ground of one house's plot, as a template beside its house's and its yard's (piece-houses.js)
export function groundTemplate(type, form, site = {}) {
  const q = v => Math.round(v * 10) / 10, rc = site.rect, key = [type, form, site.road, site.n, site.back ? 1 : 0, site.compound ?? '', site.member ? 1 : 0, rc ? [q(rc.x0), q(rc.x1), q(rc.z0), q(rc.z1)].join('/') : ''].join(':');
  if (!cache.has(key)) {
    const P = new PieceRecorder(); buildGround(P, type, form, site, [...(yardTemplate(type, form, site)?.taken || [])]); const t = P.finish(); if (t.pieces) t.triangles = templateTriangles(t);
    cache.set(key, t.pieces ? t : null); if (cache.size > 400) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}
