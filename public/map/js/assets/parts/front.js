// Part: the front of a large building, with real openings in it. A wall is a skin .34 m thick laid round its windows, so
// every pane stands back in its reveal with a frame, a sill and a shadow of its own, as the art lab's shops and houses
// have (js/part-houses.js). The glass itself is theirs: core/pane.js, a room, curtains and a lamp behind each pane.
// Not an asset: no params, no budget.
//
// A face is a matrix M (parts/pieces.js at): x along the wall, y up, its outside toward −z, z = 0 the wall's outer plane.
import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
import { houseKey } from '../core/part-pack.js';
import { paneMaterial } from '../core/pane.js';
import { Pieces, at, tone } from './pieces.js';
import { Soft } from './soft.js';

export const SKIN = .34;
// what is behind a pane (core/lab-windows.js): a carpeted room, a room with a glass door, a matted room with shoji, the
// same with a door, frosted glass, an office, a shop
export const ROOM = Object.freeze({ room: 0, door: 1, mats: 2, matsDoor: 3, frosted: 4, office: 6, shop: 9 });
const CM = 100, MAX_PANE = 5.1; // (a pane's size is packed in 9 bits of centimetres)

const paneMaterials = new WeakMap();
function glassMaterial(ctx) {
  if (!ctx.panes) return assetMaterial(ctx, { albedo: true, roughness: .3 });
  if (!paneMaterials.has(ctx.panes)) {
    const m = paneMaterial({ panes: ctx.panes }), before = m.onBeforeRender, clone = m.clone;
    // (a fading copy leaves out what the pane reads before each draw: js/part-house-panes.js)
    m.clone = function () { const c = clone.call(this); c.onBeforeRender = (...a) => { before(...a); c.uniformsNeedUpdate = true; }; return c; };
    paneMaterials.set(ctx.panes, m);
  }
  return paneMaterials.get(ctx.panes);
}

// The four faces of a block 2a × 2b: front, back, left, right, each [M, width]
export const facesOf = (F, a, b) => [[at(F, 0, 0, -b), 2 * a], [at(F, 0, 0, b, Math.PI), 2 * a], [at(F, -a, 0, 0, Math.PI / 2), 2 * b], [at(F, a, 0, 0, -Math.PI / 2), 2 * b]];

export class Front {
  // dry, drySoft: what no snow lies on (swept, or the thing the place is known by), as sights-hall.js has it
  constructor(ctx) { this.ctx = ctx; this.P = new Pieces(); this.S = new Soft(); this.dry = new Pieces(); this.drySoft = new Soft(); this.g = { pos: [], nor: [], col: [], uv: [], key: [] }; this.rows = 0; }
  box(M, x, y, z, sx, sy, sz, c, ry = 0, rx = 0, rz = 0) { this.P.box(at(M, x, y, z, ry, rx, rz), sx, sy, sz, c); }
  // one sheet of glass, its lower middle at (x, y, z)
  glass(M, x, y, z, w, h, room, index, key) {
    const G = this.g, n = new THREE.Vector3(0, 0, -1).transformDirection(M), W = Math.round(Math.min(MAX_PANE, w) * CM), H = Math.round(Math.min(MAX_PANE, h) * CM), c = tone(this.ctx.look.albedo.glass, 3);
    const u = 2 * (W + 512 * (index % 32)), v = 2 * (H + 512 * room), corner = [[1, 0], [0, 0], [0, 1], [1, 0], [0, 1], [1, 1]];
    for (const [i, j] of corner) { const p = new THREE.Vector3(x + (i - .5) * w, y + j * h, z).applyMatrix4(M); G.pos.push(p.x, p.y, p.z); G.nor.push(n.x, n.y, n.z); G.col.push(...c); G.uv.push(u + i, v + j); G.key.push(key); }
  }
  // glass in its opening: panes side by side, a frame round them and between them, `rail` a cross bar (share of the height)
  window(M, x, y, w, h, { room = ROOM.room, panes = 2, frame, sill = null, rail = 0, z = .22, bar = .07, index = 0, key = 0 }) {
    const n = Math.max(1, Math.ceil(w / MAX_PANE)), each = w / n;
    for (let i = 0; i < n; i++) this.glass(M, x - w / 2 + each * (i + .5), y, z, each, h, room, index + i, key);
    for (const s of [-1, 1]) this.box(M, x + s * (w - bar) / 2, y + h / 2, z - .05, bar, h, .1, frame);
    this.box(M, x, y + bar / 2, z - .05, w, bar, .1, frame); this.box(M, x, y + h - bar / 2, z - .05, w, bar, .1, frame);
    for (let i = 1; i < panes; i++) this.box(M, x - w / 2 + w * i / panes, y + h / 2, z - .04, bar * .85, h, .08, frame);
    if (rail) this.box(M, x, y + h * rail, z - .04, w, bar * .8, .08, frame);
    if (sill) this.box(M, x, y - .04, -.03, w + .16, .09, .3, sill);
  }
  // A storey of wall: `width` in `n` bays from y up `h`; win(k) → a window's { w, h, y (above the storey's foot), … as
  // window() } or null for blank wall
  storey(M, width, y, h, n, c, win) {
    const cell = width / n, z = SKIN / 2, key = houseKey([this.ctx.seed, this.rows++], 3);
    for (let k = 0; k < n; k++) { const x = -width / 2 + cell * (k + .5), q = win?.(k);
      if (!q) { this.box(M, x, y + h / 2, z, cell, h, SKIN, c); continue; }
      const side = (cell - q.w) / 2, over = h - q.y - q.h;
      if (q.y > .01) this.box(M, x, y + q.y / 2, z, cell, q.y, SKIN, q.under || c);
      if (over > .01) this.box(M, x, y + h - over / 2, z, cell, over, SKIN, c);
      if (side > .01) for (const s of [-1, 1]) this.box(M, x + s * (q.w + side) / 2, y + q.y + q.h / 2, z, side, q.h, SKIN, c);
      this.window(M, x, y + q.y, q.w, q.h, { index: k, key, ...q }); }
  }
  // a railing from x0 to x1, its foot at y, standing z out from the wall
  railing(M, x0, x1, y, z, h, c, { step = .3, thick = .05, returns = 0 } = {}) {
    const L = x1 - x0, m = (x0 + x1) / 2, n = Math.max(2, Math.round(L / step));
    this.box(M, m, y + h, z, L, .09, .09, c); this.box(M, m, y + .1, z, L, .06, .06, c);
    for (let i = 0; i <= n; i++) this.box(M, x0 + L * i / n, y + h / 2, z, thick, h, thick, c);
    if (returns) for (const x of [x0, x1]) this.box(M, x, y + h, z + returns / 2, .09, .09, returns, c);
  }
  // a strip of tiled lean-to roof along the wall: `out` from the wall, its top at y, falling by `fall`
  pent(M, x0, x1, y, out, fall, c, wood) {
    const L = x1 - x0, m = (x0 + x1) / 2, len = Math.hypot(out, fall), a = -Math.atan2(fall, out);
    this.box(M, m, y - fall / 2, -out / 2, L, .1, len, tone(c, .7), 0, a);
    for (let x = x0 + .15; x < x1; x += .42) this.box(M, x, y - fall / 2 + .08, -out / 2, .15, .1, len, tone(c, .85 + .3 * ((x * 7.13) % 1 + 1) % 1), 0, a);
    this.box(M, m, y + .06, -.08, L, .16, .2, tone(c, .9)); this.box(M, m, y - fall - .06, -out + .04, L, .12, .08, wood);
  }
  finish({ roughness = .82 } = {}) {
    const g = new THREE.Group(), add = (geo, material, cast = true) => { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
    add(this.P.geometry(), assetMaterial(this.ctx, { albedo: true, roughness }));
    if (this.S.pos.length) add(this.S.geometry(), assetMaterial(this.ctx, { albedo: true, roughness: .8, side: THREE.DoubleSide }));
    if (this.dry.pos.length) add(this.dry.geometry(), assetMaterial(this.ctx, { albedo: true, roughness, snowHold: 0 }));
    if (this.drySoft.pos.length) add(this.drySoft.geometry(), assetMaterial(this.ctx, { albedo: true, roughness: .8, side: THREE.DoubleSide, snowHold: 0 }));
    if (this.g.key.length) { const q = this.g, geo = new THREE.BufferGeometry(), f = (n, a, s) => geo.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
      f('position', q.pos, 3); f('normal', q.nor, 3); f('color', q.col, 3); f('aPane', q.uv, 2); f('aPaneKey', q.key, 1); add(geo, glassMaterial(this.ctx), false).name = 'panes'; }
    g.scale.setScalar(this.ctx.unit); return g;
  }
}

// What stands on a flat roof: its deck inside a coped parapet, a lift house with a door, cooling units on their feet, a
// run of duct. a, b: the roof's half sizes; y: its deck.
export function flatRoof(B, F, r, { a, b, y, wall, trim, parapet = .9, units = 3, lift = true }) {
  const C = B.ctx.look.albedo, deck = tone(C.concrete, .42), steel = tone(C.steel, .62);
  B.box(F, 0, y + .04, 0, 2 * a - .3, .12, 2 * b - .3, deck);
  for (let x = -a + 3; x < a - 1; x += 3) B.box(F, x, y + .11, 0, .06, .03, 2 * b - .7, tone(deck, .75)); // the sheets' seams
  for (const [M, w] of facesOf(F, a, b)) { B.box(M, 0, y + parapet / 2, .15, w, parapet, .3, wall); B.box(M, 0, y + parapet + .05, .13, w + .1, .12, .46, trim); }
  if (lift) { const x = a * .5, z = b * .28; // the lift house
    B.box(F, x, y + 1.35, z, 3.6, 2.6, 3, wall); B.box(F, x, y + 2.7, z, 3.9, .16, 3.3, trim); B.box(F, x - .7, y + 1.05, z - 1.53, .95, 1.95, .08, tone(C.steel, .4));
    for (let k = 0; k < 5; k++) B.box(F, x + .9, y + 1.1 + k * .2, z - 1.53, 1, .06, .1, steel); }
  for (let i = 0; i < units; i++) { const x = -a * .78 + i * Math.min(2.7, a * 1.1 / units), z = b * .3 + r.jit(.15); // cooling units: a box on feet, its grille and its fan
    B.box(F, x, y + .22, z, 1.5, .12, 1, tone(steel, .5)); B.box(F, x, y + .88, z, 1.7, 1.2, 1.15, tone(steel, .9 + .2 * r()));
    for (let k = 0; k < 4; k++) B.box(F, x, y + .5 + k * .24, z - .59, 1.45, .08, .05, tone(steel, .55)); B.box(F, x, y + 1.51, z, .95, .07, .8, tone(steel, .4)); }
  if (units > 1) { B.box(F, -a * .4, y + .5, -b * .25, a * .8, .45, .55, tone(steel, .85)); for (const s of [-1, 1]) B.box(F, -a * .4 + s * a * .3, y + .2, -b * .25, .15, .4, .6, tone(steel, .5)); }
}
