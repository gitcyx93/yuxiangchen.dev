// The bathing beaches' own looks (海水浴場): what stands on each, and how those things are built. Where they stand on the
// sand is shore.js buildBathingBeaches.
// How many beach huts (浜茶屋), whether there are showers, changing rooms or lifeguards: from each beach's own page
// (data/beaches.json `source`, read 2026-12-23): Sekiyahama 20 huts, no shower; Kakudahama 5; Teradomari 2, warm showers;
// Kujiranami 3, lifesavers; Kashiwazaki none, showers in the park; Senami 1, changing rooms, showers; Unohama shower rooms;
// Tanihama several. Sawata's page names no hut: its small kiosk is ours. The huts' shapes and colours are ours throughout,
// and a long row is a few huts, not twenty.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// a: along the shore from the beach's middle, e: up the sand from the water's edge (map units); turn: radians off square
// to the sea. sand: how wide the beach is drawn; middle: the bathers' middle, off the beach's, where a harbour or
// landmark takes one end; soft: over how much its bays are smoothed; reach: how far the wide sand runs from
// its middle (.95 where nothing is said; cover: that middle [lon, lat] where it is not the beach's own: Kujiranami's sand runs on
// west to the look-out's cape; Kakudahama's stops short of the cape's tunnel). parasols: colours, some of them striped with cream; gap: between two.
export const BATHING_KIT = {
  sekiyahama: { sand: .36, gap: .1, parasols: [0xc8503f, 0xe0b04a, 0x3f7f9c],
    huts: [
      { a: -.3, e: .36, turn: .1, w: .13, d: .085, h: .062, roof: 'gable', tin: 0x456b70, wall: 0xb99468, cloth: 0x3f7f9c },
      { a: -.12, e: .37, turn: -.06, w: .15, d: .08, h: .058, roof: 'lean', tin: 0x84452f, wall: 0xd8cbb0, cloth: 0xc8503f },
      { a: .07, e: .36, turn: .05, w: .12, d: .09, h: .07, roof: 'thatch', tin: 0xa98c58, wall: 0x9c7850, cloth: 0xe0b04a },
      { a: .25, e: .375, turn: -.12, w: .14, d: .08, h: .06, roof: 'gable', tin: 0x8a8d88, wall: 0x7d6248, cloth: 0x4f8a68 }],
    tower: { a: .16, e: .19 } },
  kakudahama: { sand: .34, reach: .75, gap: .13, parasols: [0xe8dcc0, 0x4f8a9c, 0xd9824a],
    huts: [
      { a: -.26, e: .35, turn: .16, w: .2, d: .1, h: .066, roof: 'gable', tin: 0x7e3b2c, wall: 0xa9845a, cloth: 0xe8dcc0, reed: true },
      { a: .0, e: .36, turn: -.05, w: .12, d: .08, h: .058, roof: 'lean', tin: 0x567f8a, wall: 0xcdbd9c, cloth: 0x4f8a9c },
      { a: .19, e: .34, turn: -.2, w: .13, d: .09, h: .06, roof: 'gable', tin: 0x8f8b7c, wall: 0x8a6a4a, cloth: 0xd9824a }],
    tower: { a: -.1, e: .2 } },
  'teradomari-chuo': { sand: .36, gap: .12, parasols: [0x3f6fa0, 0xe6c25a, 0xe8dcc0],
    huts: [
      { a: -.26, e: .35, turn: .04, w: .17, d: .1, h: .064, roof: 'hip', tin: 0x46688a, wall: 0xd9ccb2, cloth: 0x3f6fa0 },
      { a: .02, e: .36, turn: -.14, w: .12, d: .085, h: .058, roof: 'lean', tin: 0xb0915c, wall: 0x9a7650, cloth: 0xe6c25a, reed: true }],
    shower: { a: -.13, e: .34 }, walk: { a: -.08 } },
  'kashiwazaki-chuo': { sand: .3, soft: .3, middle: -.2, gap: .13, parasols: [0xd4654a, 0xe8dcc0, 0x5c94a4],
    huts: [], tower: { a: -.36, e: .19 }, shower: { a: -.5, e: .26 } },
  kujiranami: { sand: .32, cover: [138.5105, 37.3556], gap: .1, parasols: [0xb8483c, 0xe8dcc0, 0x3f7a8c],
    huts: [
      { a: -.36, e: .32, turn: .14, w: .12, d: .1, h: .1, roof: 'gable', tin: 0x5d5a55, wall: 0x7c5c40, cloth: 0xb8483c, stilts: true },
      { a: -.15, e: .335, turn: 0, w: .15, d: .09, h: .06, roof: 'thatch', tin: 0xa58a58, wall: 0xa9845a, cloth: 0xe8dcc0, reed: true },
      { a: .06, e: .32, turn: -.12, w: .11, d: .085, h: .058, roof: 'lean', tin: 0x6b8a70, wall: 0xd2c4a6, cloth: 0x3f7a8c }],
    tower: { a: -.26, e: .18 } },
  unohama: { sand: .38, gap: .14, parasols: [0x4f8a68, 0xe8dcc0, 0xe0a04a],
    huts: [{ a: -.2, e: .37, turn: .05, w: .25, d: .085, h: .056, roof: 'gable', tin: 0x5a7f64, wall: 0xc4a87c, cloth: 0x4f8a68 }],
    shower: { a: .08, e: .36 }, lockers: { a: .22, e: .37, turn: -.08, tin: 0x8f5a44 }, tower: { a: -.02, e: .2 }, walk: { a: .15 } },
  tanihama: { sand: .33, gap: .13, parasols: [0xe0b04a, 0xc8583f, 0xe8dcc0],
    huts: [
      { a: -.14, e: .33, turn: .1, w: .14, d: .09, h: .06, roof: 'thatch', tin: 0xb09660, wall: 0x94704a, cloth: 0xc8583f, stilts: true, reed: true },
      { a: .1, e: .34, turn: -.1, w: .16, d: .085, h: .058, roof: 'lean', tin: 0x7f4f3c, wall: 0xb8986c, cloth: 0xe0b04a, stilts: true }],
    tower: { a: .27, e: .2 } },
  'senami-onsen': { sand: .38, reach: 1.35, gap: .15, parasols: [0xd97a5a, 0xe8dcc0, 0x6a8fa8],
    huts: [{ a: -.13, e: .37, turn: .03, w: .22, d: .12, h: .066, roof: 'hip', tin: 0x6b4f42, wall: 0xb08a5c, cloth: 0xd97a5a, reed: true }],
    lockers: { a: .15, e: .37, turn: -.06, tin: 0x4f6f78 }, shower: { a: .29, e: .35 }, walk: { a: .04 }, tower: { a: -.3, e: .2 } },
  sawata: { sand: .3, gap: .16, parasols: [0x5c9cac, 0xe8dcc0, 0xd8b04c],
    huts: [{ a: -.18, e: .31, turn: .12, w: .1, d: .075, h: .056, roof: 'lean', tin: 0x5c8a94, wall: 0xe0d4ba, cloth: 0xd8b04c }],
    lockers: { a: .12, e: .32, turn: -.1, tin: 0x8a7a62 }, walk: { a: -.02 }, tower: { a: .24, e: .18 } },
};
export const BATHING_PLAIN = { sand: .3, gap: .14, parasols: [0xc8503f, 0xe8dcc0, 0x3f7f9c], huts: [], tower: { a: 0, e: .2 } };

// ---------- building: every part a plain solid with its own colour, merged into one geometry per thing ----------
const WOOD = 0x8d6a48, PALE = 0xc9ad80, REED = 0xc2a468, CREAM = 0xeadfc6, DARK = 0x4a3b30;
const tint = new THREE.Color();
function paint(geo, hex, k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new Float32Array(n * 3);
  tint.setHex(hex).multiplyScalar(k); for (let i = 0; i < n; i++) tint.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
}
const wobble = i => { const v = Math.sin(i * 91.7 + 4.1) * 43758.5; return v - Math.floor(v); }; // the same boards at every visit
function kit() {
  const parts = [];
  const box = (w, h, d, x, y, z, hex, k = 1, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); parts.push(paint(g, hex, k)); };
  const add = (g, hex, k) => parts.push(paint(g, hex, k));
  // boards side by side along x, each a shade of its own; sloped by rx
  const boards = (w, h, d, x, y, z, hex, n, rx = 0, vary = .16) => { for (let i = 0; i < n; i++) box(w / n * .94, h * (.85 + .3 * wobble(i + n)), d * (.98 + .04 * wobble(i)), x - w / 2 + w * (i + .5) / n, y, z, hex, 1 - vary / 2 + vary * wobble(i * 3 + n), rx); };
  return { parts, box, add, boards, done: () => { const g = mergeGeometries(parts); g.computeVertexNormals(); return g; } };
}
// a slope from (z0, y0) down to (z1, y1): its middle, length and tilt
const slope = (z0, y0, z1, y1) => ({ z: (z0 + z1) / 2, y: (y0 + y1) / 2, l: Math.hypot(z1 - z0, y1 - y0), rx: Math.atan2(y0 - y1, z1 - z0) });
function roofOf(K, s, y) {
  const w = s.w + .026, d = s.d + .03, rise = s.roof === 'lean' ? .022 : s.roof === 'thatch' ? .05 : .036, n = Math.round(w / .013);
  if (s.roof === 'lean') { // higher in front, open to the sea
    const r = slope(d / 2, y + rise, -d / 2, y - .004); K.boards(w, .005, r.l, 0, r.y, 0, s.tin, n, Math.atan2(-(rise + .004), d)); K.box(w * .985, .003, r.l * .98, 0, r.y - .0015, 0, s.tin, .7, Math.atan2(-(rise + .004), d));
    K.box(w, .006, .005, 0, y + rise - .002, d / 2, WOOD); return;
  }
  if (s.roof === 'gable') {
    for (const side of [1, -1]) { const r = slope(0, y + rise, side * d / 2, y - .004); K.boards(w, .005, r.l, 0, r.y, r.z, s.tin, n, side * Math.atan2(rise + .004, d / 2)); K.box(w * .985, .003, r.l * .98, 0, r.y - .0015, r.z, s.tin, .7, side * Math.atan2(rise + .004, d / 2)); }
    K.box(w + .006, .006, .01, 0, y + rise + .002, 0, s.tin, .8);
    for (const x of [-1, 1]) { // the gable's boards
      const t = new THREE.BufferGeometry(), X = x * s.w / 2, h = d / 2 - .012, q = [[X, y - .002, -h], [X, y - .002, h], [X, y + rise - .006, 0]]; if (x < 0) q.reverse();
      t.setAttribute('position', new THREE.Float32BufferAttribute([...q[2], ...q[1], ...q[0]], 3)); t.computeVertexNormals(); t.setAttribute('uv', new THREE.Float32BufferAttribute(6, 2)); K.add(t, s.wall, .9);
    }
    return;
  }
  // hip and thatch: courses stepping in to a short ridge, each a little proud of the next; thatch thick, hip thin and trim
  const thatch = s.roof === 'thatch', steps = thatch ? 4 : 6, ridge = w - d * .8, lip = thatch ? .006 : .0012, last = .014;
  const at = t => { const f = thatch ? Math.pow(t, 1.15) : t; return [w + (ridge - w) * f, d + (last - d) * f]; };
  for (let i = 0; i < steps; i++) {
    const [w0, d0] = at(i / steps), [w1, d1] = at((i + 1) / steps);
    K.add(frustum(w0 + lip, d0 + lip, w1, d1, rise / steps, y - .004 + rise * i / steps), s.tin, .9 + .2 * wobble(i + 7));
  }
  K.box(ridge + .01, .007, last, 0, y + rise + .001, 0, thatch ? DARK : s.tin, thatch ? 1.4 : .8);
}
// a flat-topped pyramid from w0 by d0 at height y up to w1 by d1
function frustum(w0, d0, w1, d1, h, y) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const up = p.getY(i) > 0; p.setXYZ(i, p.getX(i) * (up ? w1 : w0), y + (up ? h : 0), p.getZ(i) * (up ? d1 : d0)); }
  return g;
}
// a striped cloth over the front, sagging a little toward its edge
function awning(K, w, y, z, hex) {
  const n = Math.max(5, Math.round(w / .017) | 1), r = slope(z, y, z + .034, y - .014);
  for (let i = 0; i < n; i++) { const x = -w / 2 + w * (i + .5) / n, c = i % 2 ? CREAM : hex; K.box(w / n, .002, r.l, x, r.y, r.z, c, 1, r.rx); K.box(w / n * .96, .007, .0016, x, y - .0175, z + .034, c, .94); }
  for (const x of [-1, 1]) K.box(.003, y - .013, .003, x * (w / 2 - .004), (y - .013) / 2, z + .032, PALE);
}
// A beach hut (浜茶屋): a deck on posts, open to the sea, a counter and low tables in the shade. +z faces the sea,
// y = 0 is the sand; the posts go on below it, for the beach slopes.
export function hutGeometry(s) {
  const K = kit(), deck = s.stilts ? .03 : .011, top = deck + s.h, { w, d } = s, front = d / 2;
  K.boards(w + .012, .005, d + .034, 0, deck, .008, PALE, Math.round(w / .012));
  for (const x of [-1, -.33, .33, 1]) for (const z of [-1, 1]) {
    K.box(.006, deck + .05, .006, x * w / 2, (deck - .05) / 2, z * front, WOOD, .85);
    if (Math.abs(x) === 1 || z > 0) K.box(.0055, s.h, .0055, x * (w / 2 - .003), deck + s.h / 2, z * (front - .003), WOOD);
  }
  K.box(w, .006, .006, 0, top - .003, front - .003, WOOD); // the beam over the open front
  // back and one side boarded; the other side half open
  const n = Math.round(w / .014); for (let i = 0; i < n; i++) K.box(w / n * .95, s.h, .004, -w / 2 + w * (i + .5) / n, deck + s.h / 2, -front + .003, s.wall, .86 + .24 * wobble(i));
  K.box(.004, s.h, d * .92, -w / 2 + .003, deck + s.h / 2, 0, s.wall, .95); K.box(.004, s.h * .42, d * .92, w / 2 - .003, deck + s.h * .21, 0, s.wall, .9);
  // inside: a counter at the back, tables and mats toward the sea
  K.box(w * .4, .022, .012, -w * .22, deck + .012, -d * .16, s.wall, .7); K.box(w * .42, .003, .017, -w * .22, deck + .0245, -d * .16, PALE);
  for (const x of [.08, .32]) { K.box(.024, .002, .034, x * w, deck + .0035, d * .16, REED); K.box(.014, .002, .02, x * w, deck + .012, d * .16, WOOD, 1.1); K.box(.004, .01, .012, x * w, deck + .007, d * .16, WOOD, .8); }
  roofOf(K, s, top);
  awning(K, w * .62, top - .003, front - .002, s.cloth);
  // (the awning's poles are measured from the sand: the deck's front edge stands inside them)
  if (s.stilts) for (let i = 0; i < 3; i++) K.box(.034, .004, .011, w * .34, deck - .006 - i * .0095, front + .03 + i * .011, PALE, .95);
  else K.box(.036, .005, .012, w * .3, .003, front + .034, PALE, .95);
  if (s.reed) for (const [x, k] of [[w / 2 + .012, 1], [w / 2 + .012, .94]].slice(0, 1).concat([[-w * .4, 1]])) { // reed screens leaning on the front and the side
    if (x > 0) for (let i = 0; i < 9; i++) K.box(.0022, s.h * .95, d * .066, x - .003, deck + s.h * .43, -d * .3 + i * d * .07, REED, .82 + .3 * wobble(i), 0, 0, .14 * k);
    else for (let i = 0; i < 9; i++) K.box(w * .021, s.h * .95, .0022, x + (i - 4) * w * .0225, deck + s.h * .42, front + .008, REED, .82 + .3 * wobble(i + 9), -.16);
  }
  // rubber rings for hire, hung on the half-open side; a pair of boards standing by
  for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(.009, .0032, 5, 10); g.rotateY(Math.PI / 2); g.translate(w / 2 + .003, deck + s.h * .5, -d * .3 + i * .021); K.add(g, [s.cloth, CREAM, 0xe0a04a][i]); }
  if (!s.reed) for (let i = 0; i < 2; i++) { const g = new THREE.SphereGeometry(1, 8, 5); g.scale(.0065, .03, .0018); g.rotateX(-.14); g.translate(-w * .42 + i * .016, .03, front + .012); K.add(g, i ? CREAM : s.cloth, 1); }
  return K.done();
}
// changing rooms (更衣室): three cabins under one lean-to roof, a curtain in each doorway
export function lockersGeometry({ tin }) {
  const K = kit(), w = .11, d = .045, h = .05;
  K.boards(w + .012, .004, d + .026, 0, .007, .008, PALE, 9);
  for (const x of [-1, 1]) K.box(.006, .06, d, x * w * .47, -.02, 0, WOOD, .8);
  K.boards(w, h, .003, 0, .007 + h / 2, -d / 2, 0xd8ccb0, 9);
  for (let i = 0; i < 4; i++) K.box(.0035, h, d, -w / 2 + w * i / 3, .007 + h / 2, 0, 0xd8ccb0, .92);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) K.box(.0072, h * .68, .002, -w / 2 + w * (i + .5) / 3 + (j - 1.5) * .0076, .007 + h * .5, d / 2 + (j % 2) * .002, [0x5c8a94, 0xc8705a, 0xd8b45c][i], j % 2 ? 1 : .88);
  K.box(w, .007, .004, 0, .007 + h - .002, d / 2, WOOD);
  roofOf(K, { roof: 'lean', w, d, tin }, .007 + h); return K.done();
}
// open showers: a slatted floor, a screen of boards, three pipes
export function showerGeometry() {
  const K = kit(), w = .075;
  K.boards(w, .004, .042, 0, .006, 0, PALE, 10); K.box(w, .02, .036, 0, -.006, 0, 0x9a948a);
  K.boards(w, .036, .003, 0, .028, -.02, 0x9cb4b4, 8);
  for (const x of [-1, 1]) K.box(.005, .054, .005, x * w / 2, .026, -.02, WOOD);
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .024; K.box(.0028, .05, .0028, x, .031, -.015, 0xd8dcda); K.box(.0028, .0028, .014, x, .055, -.009, 0xd8dcda); K.box(.007, .002, .007, x, .053, -.002, 0xb8bebc); }
  return K.done();
}
// the lifeguards' chair: four splayed legs, a ladder, a seat under a small roof, the red and yellow flag
export function towerGeometry() {
  const K = kit(), white = 0xe9e4d6;
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(.0045, .076, .0045, x * .0165, .028, z * .0165, white, 1, -z * .13, 0, x * .13);
  for (const y of [.014, .034]) { K.box(.034, .003, .003, 0, y, -.018, white, .92); for (const x of [-1, 1]) K.box(.003, .003, .034, x * .018, y, 0, white, .92); }
  for (let i = 0; i < 5; i++) K.box(.015, .0025, .0035, 0, .008 + i * .011, .0215 - i * .0013, PALE);
  K.boards(.032, .003, .032, 0, .064, 0, PALE, 5);
  K.box(.018, .003, .014, 0, .073, -.002, 0xb8483c); K.box(.018, .017, .003, 0, .081, -.01, 0xb8483c);
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(.0025, .034, .0025, x * .014, .081, z * .014, white);
  const cap = new THREE.ConeGeometry(.0285, .012, 4); cap.rotateY(Math.PI / 4); cap.translate(0, .104, 0); K.add(cap, 0xb8483c);
  K.box(.002, .05, .002, .014, .117, -.014, white); K.box(.024, .0075, .0012, .027, .137, -.014, 0xc8402f); K.box(.024, .0075, .0012, .027, .1295, -.014, 0xe8bc3c);
  return K.done();
}
// a parasol's cloth: eight ribs, a soft dome; `half` keeps every other panel, for the striped ones
export function canopyGeometry(half = null) {
  const R = [[.0005, .0725], [.013, .0705], [.025, .0645], [.034, .0545]], pos = [];
  const p = (i, r) => { const a = i / 8 * Math.PI * 2; return [Math.cos(a) * R[r][0], R[r][1], Math.sin(a) * R[r][0]]; };
  for (let i = 0; i < 8; i++) { if (half !== null && i % 2 !== half) continue;
    for (let r = 0; r < 3; r++) { const a = p(i, r), b = p(i + 1, r), c = p(i, r + 1), d = p(i + 1, r + 1); pos.push(...a, ...b, ...c, ...b, ...d, ...c); }
    const a = p(i, 3), b = p(i + 1, 3), c = [a[0], a[1] - .004, a[2]], d = [b[0], b[1] - .004, b[2]]; pos.push(...a, ...b, ...c, ...b, ...d, ...c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
