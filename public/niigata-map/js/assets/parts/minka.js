// Part: what a Japanese farm building is put together from: field-stone footings, post-and-bay walls (clapboards under
// plaster, lattice windows, shoji, doorways with a noren), rafters, a tiled roof laid tile by tile, a board roof held
// down by stones, a thatched hip roof, a veranda, stacked firewood. First made in the art reference
// (docs/art-baseline/tiny-glade-replica/viewer/src/japan-village.js) and moved here unchanged in shape.
// What makes the look (docs/art-baseline/README.md): dark, grey materials; every piece its own turn and tone;
// nothing a flat sheet. Not an asset: no params, no budget; it takes the asset's rng and the look's albedo table.
import * as THREE from 'three';
import { at, tone, mixc } from './pieces.js';

export function minkaParts(C) {
  // ---- parts ---------------------------------------------------------------------------------------------------------------------
  // field stones under the sills, each its own size and turn; they go down far enough to meet sloping ground
  function foundation(P, F, hl, hw, r, drop) {
    const put = (x, z) => { const s = .34 + .22 * r(); P.box(at(F, x, .12 - (drop + .25) / 2, z, r() * 3, (r() - .5) * .12, (r() - .5) * .12), s * (1 + .3 * r()), .3 + drop + .25, s, tone(mixc(C.stone, C.moss, r() < .25 ? .35 : 0), .8 + .45 * r())); };
    for (let x = -hl; x <= hl + .01; x += .42) { put(x + (r() - .5) * .08, -hw); put(x + (r() - .5) * .08, hw); }
    for (let z = -hw + .4; z < hw - .2; z += .42) { put(-hl, z); put(hl, z); }
    P.box(at(F, 0, -.1 - drop / 2, 0), hl * 2 - .3, .5 + drop, hw * 2 - .3, tone(C.earth, .7)); // the earth floor inside
  }
  // one bay of wall between two posts, facing +z of the given matrix frame; kind: 'wall' boards under plaster, 'shoji', 'door', 'boards', 'glass'
  function bay(P, M, w, h, kind, r, opt = {}) {
    const m = (x, y, z, ry = 0, rx = 0, rz = 0) => at(M, x, y, z, ry, rx, rz), plaster = opt.plaster || C.plaster;
    if (kind === 'wall') {
      const low = opt.low ?? .95;
      for (let y = .1, i = 0; y < low; y += .19, i++) P.box(m((r() - .5) * .01, y + .095, .012, 0, -.1 + (r() - .5) * .03, (r() - .5) * .008), w, .2, .025, tone(C.wood, .85 + .5 * r())); // clapboards, each a little off
      P.box(m(0, low + .03, .03), w, .06, .05, tone(C.wood, 1.1));
      P.box(m(0, (low + h) / 2 + .03, -.01 + (r() - .5) * .006), w, h - low - .06, .03, tone(plaster, .9 + .16 * r()));
      if (opt.window) { const ww = Math.min(w - .5, .9), wy = low + (h - low) * .5; P.box(m(0, wy, .02), ww, .7, .03, tone(C.dark, 1)); for (let i = 0; i <= 5; i++) P.box(m(-ww / 2 + ww * i / 5, wy, .045), .035, .74, .03, tone(C.wood, .9 + .4 * r())); // a lattice window (koshi)
        P.box(m(0, wy + .39, .05), ww + .12, .06, .06, tone(C.wood, 1.1)); P.box(m(0, wy - .39, .05), ww + .12, .06, .08, tone(C.wood, 1.1)); }
    } else if (kind === 'boards') { // vertical boards with battens, as on sheds and annexes
      const n = Math.max(2, Math.round(w / .24)); for (let i = 0; i < n; i++) { const bw = w / n; P.box(m(-w / 2 + bw * (i + .5), h / 2 + .02 + (r() - .5) * .05, (r() - .5) * .012, 0, 0, (r() - .5) * .012), bw - .012, h - .06, .028, tone(mixc(C.wood, C.woodGrey, r() * .7), .8 + .6 * r()));
        if (i) P.box(m(-w / 2 + bw * i, h / 2, .025), .035, h - .1, .022, tone(C.wood, .8 + .4 * r())); }
    } else if (kind === 'shoji' || kind === 'glass') { // sliding screens: paper (or dark glass) behind a thin wooden lattice
      const n = w > 1.5 ? 2 : 1, pw = w / n;
      for (let k = 0; k < n; k++) { const x0 = -w / 2 + pw * (k + .5), z = k % 2 ? .0 : .03;
        P.box(m(x0, h / 2, z - .012), pw - .03, h - .12, .012, kind === 'shoji' ? tone(C.paper, .92 + .12 * r()) : C.glass);
        const cols = 3, rows = kind === 'shoji' ? 6 : 3;
        for (let i = 0; i <= cols; i++) P.box(m(x0 - pw / 2 + .02 + (pw - .04) * i / cols, h / 2, z), i % cols ? .018 : .045, h - .1, .022, tone(C.wood, 1 + .4 * r()));
        for (let j = 0; j <= rows; j++) P.box(m(x0, .07 + (h - .14) * j / rows, z), pw - .04, j % rows ? .018 : .05, .022, tone(C.wood, 1 + .4 * r()));
        if (kind === 'shoji') P.box(m(x0, .28, z + .004), pw - .08, .42, .012, tone(C.wood, 1.2 + .3 * r())); // the board at a screen's foot
      }
    } else if (kind === 'door') { // an open doorway into the dark earth-floored room, a short curtain (noren) across its top
      P.box(m(0, h / 2, -.25), w - .04, h - .06, .02, C.dark);
      P.box(m(w * .32, h / 2 - .02, .0), w * .34, h - .1, .04, tone(C.wood, 1.1)); for (let i = 0; i < 4; i++) P.box(m(w * .32 - w * .15 + w * .1 * i, h / 2 - .02, .03), .03, h - .16, .02, tone(C.wood, 1.4));
      if (opt.noren !== false) for (let i = 0; i < 3; i++) P.box(m(-w * .2 + (w * .5) * (i - 1) / 2.4, h - .42, .06 + .01 * i, 0, (r() - .5) * .12), w * .2, .62, .012, tone(opt.cloth || C.cloth, .9 + .3 * r()));
    }
  }
  // posts and bays round a rectangle; plan(side, i, n) says what each bay is. side: 0 front (-z), 1 back (+z), 2 left (-x), 3 right (+x)
  function walls(P, F, hl, hw, h, r, plan, opt = {}) {
    const post = opt.post ?? .16, ken = opt.ken ?? 1.82;
    const run = (side, len, place) => { const n = Math.max(1, Math.round(len / ken)), w = len / n;
      for (let i = 0; i <= n; i++) { const [x, z, ry] = place(-len / 2 + w * i); P.box(at(F, x, h / 2, z, ry, (r() - .5) * .006, (r() - .5) * .006), post * (.94 + .12 * r()), h + .02, post * (.94 + .12 * r()), tone(C.wood, .85 + .5 * r())); }
      for (let i = 0; i < n; i++) { const [x, z, ry] = place(-len / 2 + w * (i + .5)), spec = plan(side, i, n) || 'wall', kind = typeof spec === 'string' ? spec : spec.kind;
        bay(P, at(F, x, 0, z, ry), w - post * .9, h, kind, r, { ...opt, ...(typeof spec === 'object' ? spec : {}) }); }
      const [x, z, ry] = place(0); P.box(at(F, x, h + .06, z, ry), len + post, .2, post * 1.15, tone(C.wood, .9 + .3 * r())); // the beam over the posts
      P.box(at(F, x, .07, z, ry), len + post, .14, post * 1.1, tone(C.wood, .8 + .3 * r())); // the sill
    };
    run(0, hl * 2, s => [s, -hw, Math.PI]); run(1, hl * 2, s => [-s, hw, 0]); run(2, hw * 2, s => [-hl, -s, -Math.PI / 2]); run(3, hw * 2, s => [hl, s, Math.PI / 2]);
  }
  // rafters showing under the eaves of a gable roof
  function rafters(P, F, a, b, yEave, rise, wallHalf, r) {
    const ang = Math.atan2(rise, b), len = (b - wallHalf + .5) / Math.cos(ang);
    for (const s of [-1, 1]) for (let x = -a + .15; x <= a - .1; x += .42) { const zc = s * (b - (b - wallHalf + .5) / 2), yc = yEave + (b - Math.abs(zc)) * Math.tan(ang) - .09;
      P.box(at(F, x + (r() - .5) * .02, yc, zc, 0, s * ang), .07, .09, len, tone(C.woodPale, .55 + .3 * r())); }
  }
  // a tiled gable roof (sangawara): every tile is a piece of its own, with the roll along one edge that gives Japanese tile its ribs
  function tiledRoof(P, F, a, b, yEave, rise, r, opt = {}) {
    const ang = Math.atan2(rise, b), slope = Math.hypot(b, rise), tw = opt.tw ?? .3, th = opt.exposure ?? .27, base = opt.color || C.tile;
    for (const s of [-1, 1]) {
      const nx = Math.round(2 * a / tw), ny = Math.ceil(slope / th), w = 2 * a / nx;
      P.box(at(F, 0, yEave + rise / 2 - .07, s * b / 2, 0, s * ang), 2 * a - .06, .08, slope, tone(C.wood, .6)); // the deck under the tiles
      for (let j = 0; j < ny; j++) { const d = slope - (j + .5) * th, z = s * (b - d * Math.cos(ang) + b - b), y = yEave + (slope - d) * Math.sin(ang), zz = s * (b - (slope - d) * Math.cos(ang));
        for (let i = 0; i < nx; i++) { const k = (.9 + .4 * r()) * (r() < .06 ? 1.5 : 1), c = tone(r() < .12 ? mixc(base, C.moss, .25) : base, k), x = -a + w * (i + .5);
          const M = at(F, x + (r() - .5) * .012, y + .02 + (r() - .5) * .008, zz, (r() - .5) * .05, s * (ang - .09) + (r() - .5) * .03, (r() - .5) * .03);
          P.box(M, w - .012, .035, th + .09, c);
          P.box(at(F, x + w * .36, y + .045, zz, (r() - .5) * .04, s * (ang - .09)), w * .3, .05, th + .09, tone(c, 1.12)); } }
      // the bargeboards at the gable ends and the board along the eave
      for (const e of [-1, 1]) P.box(at(F, e * (a - .04), yEave + rise / 2 - .1, s * b / 2, 0, s * ang), .07, .2, slope + .1, tone(C.wood, 1.1));
      P.box(at(F, 0, yEave - .04, s * (b - .03)), 2 * a, .1, .06, tone(C.wood, 1.05));
    }
    // the ridge: courses of flat tiles under a round cap, a crest tile (onigawara) at each end
    const yr = yEave + rise;
    P.box(at(F, 0, yr + .05, 0), 2 * a - .1, .12, .46, tone(base, .85)); P.box(at(F, 0, yr + .15, 0), 2 * a - .16, .1, .34, tone(base, 1.05)); P.box(at(F, 0, yr + .24, 0), 2 * a - .2, .09, .22, tone(base, .9));
    for (let x = -a + .2; x < a - .15; x += .3) P.box(at(F, x, yr + .31, 0, 0, 0, (r() - .5) * .04), .29, .1, .17, tone(base, .95 + .4 * r()));
    for (const e of [-1, 1]) { P.box(at(F, e * (a - .02), yr + .2, 0), .12, .5, .5, tone(base, 1.1)); P.box(at(F, e * (a + .03), yr + .34, 0), .08, .3, .26, tone(base, 1.3)); }
  }
  // a board roof held down by stones (ishioki-yane), as on sheds and old snow-country houses
  function boardRoof(P, F, a, b, yEave, rise, r) {
    const ang = Math.atan2(rise, b), slope = Math.hypot(b, rise);
    for (const s of [-1, 1]) {
      for (let j = 0, d = 0; d < slope; j++, d += .42) { const zz = s * (b - (d + .28) * Math.cos(ang)), y = yEave + (d + .28) * Math.sin(ang);
        for (let x = -a; x < a - .05; x += .24) P.box(at(F, x + .12, y + .02 + (r() - .5) * .012, zz, (r() - .5) * .04, s * (ang - .06), (r() - .5) * .02), .22, .025, .62, tone(mixc(C.woodGrey, C.wood, r() * .6), .7 + .7 * r())); }
      for (const t of [.3, .68]) { const zz = s * (b - slope * t * Math.cos(ang)), y = yEave + slope * t * Math.sin(ang) + .07; P.box(at(F, 0, y, zz, 0, s * ang), 2 * a, .06, .08, tone(C.wood, 1)); // the poles across the boards, and the stones on them
        for (let x = -a + .4; x < a - .2; x += 1.0 + .9 * r()) P.box(at(F, x, y + .1, zz + s * .09, r() * 3, r() * .4, r() * .4), .15 + .1 * r(), .1 + .06 * r(), .15 + .08 * r(), tone(C.stone, .5 + .4 * r())); }
    }
    P.box(at(F, 0, yEave + rise + .04, 0), 2 * a, .1, .3, tone(C.wood, .9));
  }
  // A thatched hip roof: one thick soft body, its own mesh with smooth normals. Rings from the eave to the ridge follow a
  // rounded rectangle; the straw is cut square at the eave so its thickness shows; a bark-and-bamboo ridge sits on top.
  function thatchRoof(P, F, a, b, yEave, rise, r, seed, opt = {}) {
    const rings = Math.round(30 * (opt.detail ?? 1)), around = 8 * Math.round(21 * (opt.detail ?? 1)), pos = [], col = [], idx = [], noise = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453; return s - Math.floor(s); };
    const rr = (u, hx, hz, rad) => { // a point on a rounded rectangle, u in 0..1 round it
      rad = Math.min(rad, hx, hz); const sx = 2 * (hx - rad), sz = 2 * (hz - rad), arc = Math.PI / 2 * rad, per = 2 * sx + 2 * sz + 4 * arc; let d = u * per;
      const seg = [[sx, t => [-hx + rad + t, -hz]], [arc, t => [hx - rad + Math.sin(t / rad) * rad, -hz + rad - Math.cos(t / rad) * rad]], [sz, t => [hx, -hz + rad + t]], [arc, t => [hx - rad + Math.cos(t / rad) * rad, hz - rad + Math.sin(t / rad) * rad]],
        [sx, t => [hx - rad - t, hz]], [arc, t => [-hx + rad - Math.sin(t / rad) * rad, hz - rad + Math.cos(t / rad) * rad]], [sz, t => [-hx, hz - rad - t]], [arc, t => [-hx + rad - Math.cos(t / rad) * rad, -hz + rad - Math.sin(t / rad) * rad]]];
      for (let i = 0; i < 8; i++) { const [len, f] = seg[i]; if (d <= len || i === 7) return f(Math.min(d, len)); d -= len; }
    };
    const jit = opt.toy ? .25 : 1, v = new THREE.Vector3(), ring = (hx, hz, y, rad, shade, cut) => { for (let k = 0; k < around; k++) { const u = k / around, [x, z] = rr(u, hx, hz, rad), n = noise(k * .37, y * 3.1), n2 = noise(k * 1.7 + 5, y * 9.3);
      const lay = cut ? 0 : .05 * ((y * 1.9) % 1) + .03 * (noise(k * 7.13, 1.) - .5) * jit; v.set(x * (1 + (n - .5) * .012 * jit) + Math.sign(x) * lay * .5, y + (n2 - .5) * .04 * jit + lay, z * (1 + (n - .5) * .02 * jit) + Math.sign(z) * lay * .5).applyMatrix4(F); pos.push(v.x, v.y, v.z);
      const course = (y * 1.9) % 1, mossy = Math.max(0, z / Math.max(hz, .01)) * (opt.moss ?? .5) * (.3 + .7 * noise(Math.floor(k / 5) * .9, Math.floor(y * 2.3))), streak = (.72 + .5 * noise(k * 7.13, Math.floor(y * 1.9) * 3.7)) * (.86 + .22 * noise(Math.floor(k / 4) * 1.3, 2.)) * (cut ? 1 : .78 + .3 * course);
      // toy: a clean thatch for a bright, simple scene (user 11-26): no straw-by-straw mottling, only broad bands by course
      // and a slow drift between fresh and weathered straw (Haruhana on Link's Awakening: no detail beyond the toy's scale)
      const c = opt.toy ? (cut ? tone(C.thatchCut, (.92 + .1 * noise(Math.floor(k / 12), 3.)) * shade) : tone(mixc(C.thatch, C.thatchOld, .25 * noise(Math.floor(k / 20) * .7, Math.floor(y * .6))), (.9 + .14 * course) * shade))
        : cut ? tone(C.thatchCut, (.75 + .4 * n2) * shade) : tone(mixc(mixc(C.thatch, C.thatchOld, .55 * noise(k * .21, y * .8)), C.moss, mossy), streak * shade); col.push(c[0], c[1], c[2]); } };
    const thick = opt.thick ?? .48, over = .0;
    ring(a - .5, b - .5, yEave - thick * .2, .5, .35, true);            // under the eave, in shade
    ring(a - .12, b - .12, yEave - thick * .75, .75, .8, true);          // the cut face of the straw
    ring(a, b, yEave - thick * .1, .9, 1, true);
    for (let i = 0; i <= rings; i++) { const t = i / rings, inset = t * (b - .22), y = yEave + rise * (t + .07 * Math.sin(Math.PI * t)); ring(a - inset + over, b - inset + over, y, Math.max(.2, .9 * (1 - t) + .2), .9 + .16 * Math.sin(t * 40) * .5, false); }
    const R = rings + 4; for (let i = 0; i < R - 1; i++) for (let k = 0; k < around; k++) { const p = i * around + k, q = i * around + (k + 1) % around; idx.push(p, p + around, q, q, p + around, q + around); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    // the ridge: a bark cover, bamboo poles along it, and crossed timbers astride it
    const yr = yEave + rise * 1.0 + .08, rl = Math.max(.6, a - b + .5);
    if (opt.ridge === 'cap') { // Aizu's way (photos of Ouchi-juku): a small gabled cover of dark boards along the ridge, sitting
      // on the straw, its ends raised a little; no bamboo poles, no crossed timbers. One clear dark line on the roof.
      P.box(at(F, 0, yr - .05, 0), rl * 2 + .2, .3, .9, tone(C.thatchOld, 1.4));
      for (const sd of [-1, 1]) P.box(at(F, 0, yr + .17, sd * .27, 0, sd * .5), rl * 2 + .5, .08, .66, tone(C.bark, 1.25 + .1 * r()));
      for (const e of [-1, 1]) for (const sd of [-1, 1]) P.box(at(F, e * (rl + .2), yr + .3, sd * .22, 0, sd * .75), .14, .07, .5, tone(C.bark, 1.4));
      return g;
    }
    P.box(at(F, 0, yr + .1, 0), rl * 2, .34, .8, tone(C.bark, 1.1)); P.box(at(F, 0, yr + .3, 0), rl * 2 - .1, .2, .5, tone(C.thatchOld, 1.2));
    for (const z of [-.3, 0, .3]) P.box(at(F, 0, yr + .36 + (z ? 0 : .08), z), rl * 2 + .3, .07, .07, tone(C.bamboo, .7 + .3 * r()));
    const n = Math.max(3, Math.round(rl * 2 / 1.5)); for (let i = 0; i < n; i++) { const x = -rl + .35 + (2 * rl - .7) * i / (n - 1); for (const s of [-1, 1]) P.box(at(F, x + s * .06, yr + .34, 0, 0, 0, 0).multiply(new THREE.Matrix4().makeRotationX(s * .62)), .12, .12, 1.7, tone(C.wood, 1 + .4 * r())); }
    return g;
  }
  // a veranda (engawa) along the front with its own lean-to roof on slim posts
  function engawa(P, F, x0, x1, hw, h, r, side = -1, depth = 1.05) {
    const zc = side * (hw + depth / 2), len = x1 - x0, xc = (x0 + x1) / 2;
    for (let k = 0; k < 5; k++) for (let x = x0; x < x1 - .05; x += 1.82) { const w = Math.min(1.82, x1 - x); P.box(at(F, x + w / 2, .42 + (r() - .5) * .008, side * (hw + .1 + (depth - .1) * (k + .5) / 5)), w - .01, .04, depth / 5 - .012, tone(C.woodPale, .5 + .3 * r())); }
    for (let x = x0; x <= x1 + .01; x += 1.82) { P.box(at(F, x, .21, side * (hw + depth - .08)), .1, .42, .1, tone(C.wood, 1)); P.box(at(F, x, h / 2 + .2, side * (hw + depth - .08)), .11, h - .5, .11, tone(C.wood, .9 + .4 * r())); }
    P.box(at(F, xc, h - .08, side * (hw + depth - .08)), len + .2, .12, .12, tone(C.wood, 1));
    const run = depth + .55, ang = .36; // the lean-to roof: boards and battens
    for (let x = x0 - .3; x < x1 + .25; x += .26) P.box(at(F, x + .13, h + .2 + (r() - .5) * .01, side * (hw + run / 2 - .05), 0, -side * ang), .245, .03, run / Math.cos(ang), tone(mixc(C.woodGrey, C.wood, r() * .5), .75 + .6 * r()));
    for (const t of [.25, .75]) P.box(at(F, xc, h + .24 - (t - .5) * run * Math.tan(ang), side * (hw + run * t - .05), 0, -side * ang), len + .6, .04, .06, tone(C.wood, 1));
    P.box(at(F, xc, .16, side * (hw + depth + .3)), 1.3, .2, .5, tone(C.stone, 1.1)); // the stepping stone (kutsunugi-ishi)
  }
  function firewood(P, F, x, z, len, r) { // split logs stacked under the eaves, pale at their cut ends
    for (let j = 0; j < 5; j++) for (let k = 0; k * .17 < len; k++) { const c = tone(mixc(C.bark, C.woodPale, r() * .25), .9 + .5 * r()); P.box(at(F, x + k * .17 + (r() - .5) * .02, .46 + j * .15, z, 0, 0, r() * 1.5), .15, .14, .42 + r() * .06, c); P.box(at(F, x + k * .17, .46 + j * .15, z - .2, 0, 0, r() * 1.5), .12, .11, .06, tone(C.woodPale, .8 + .4 * r())); }
  }
  return { foundation, bay, walls, rafters, tiledRoof, boardRoof, thatchRoof, engawa, firewood };
}
