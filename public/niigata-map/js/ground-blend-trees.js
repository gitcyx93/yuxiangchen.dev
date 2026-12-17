// The trees at the foot of the hills (feat/ground-blend-trees, 12-10): a sketch, on only with ?blend=1 (ground-blend.js).
// Before, the woods stop where the 100 m land-use map's FOREST class stops (mountain.js plantTrees: a tree is planted
// only on a FOREST cell), every one at the same density right up to that line, and there is not a tree past it. Here,
// at run time over the baked layout (data/forest-layout.json, so off and on compare on the same trees):
//   · past the line, a band where the woods thin out, then a few lone trees and small clumps on the open land;
//   · inside the line, the woods thin a little toward it, with holes the ground shows through;
//   · the band is wider on the spurs and the slopes and pulls back up the valleys (the fields run up them), and its
//     width wanders with a noise, so it follows neither the land-use line nor a contour;
//   · no tree on a paddy or a field plot, a house, a road, the water or a place's ground.
// Where each number comes from: 【原】/【测】 a rule read or measured in Tiny Glade (niigata-art-lab-seasons, README
// 「对地图有用的结论」§1 and study-vegetation/rules.json); 【编】 chosen here. Tiny Glade's scene is 130 m across and its
// plants are true size; the map's trees are symbols about ten times true size (mountain.js TREES). So a Tiny Glade
// length is carried over by the size of the plant, not by metres: its garden bush is 2.1 m wide (【测】 bush_body
// 2.1052 m), the map's tree .11 units (TREES.size, about 300 m drawn), so 1 m there is .11 / 2.1 = .052 units here.
// Lengths with no Tiny Glade counterpart (a hill's foot is kilometres long; its scene has none) are 【编】.
// Map units: 1 unit = 2.78 km across (scene.js KM_PER_UNIT); heights in the same units, exaggerated.
import { GROUND_BLEND } from './ground-blend.js';
import { heightAtXZ } from './relief.js';
import { G100, LU, luAt } from './lu100.js';
import { lonOf, latOf, P, K, KX } from './scene.js';
import { inPref, nearRiver, nearFixedSite } from './world.js';
import { forestRoadGap } from './forest-road.js';
import { inField } from './fields.js';
import { VILLAGE_PLAN } from './settle.js';
import { prefTexture } from './ground.js';

const TG_M = .11 / 2.1; // one Tiny Glade metre in map units, by plant size (above)
export const TREE_BLEND = Object.freeze({
  on: GROUND_BLEND.on,
  // the land-use line's own band: full woods this far inside it, none this far outside (before the terrain moves it)
  inside: .22,  // units (~390 m) 【编】
  rim: .55,     // the share of the woods' trees kept right at the line (holes apart): 「稍微变疏」 【编】
  outside: .26, // units (~720 m), times .6–1.4 by a noise 【编】
  wander: [.6, 1.4], // 【编】
  // how the terrain moves the line out (spurs, slopes) and back (valleys): the most it moves, in units
  spur: .2,     // ~550 m out along a spur 【编】
  slope: .12,   // ~330 m out on a steep foot 【编】
  valley: .22,  // ~600 m back up a valley 【编】
  jitter: .06,  // ± ~170 m of noise on top 【编】
  bend: [.1, .7], // plan curvature (height units per unit²) from nothing to a clear spur or valley 【编; at the line its 10–90% run −.39…1.02, measured with edgeTerrain()】
  probe: .2,    // units (~550 m): spur and valley are read this far round each point 【编】 (the bake's gully test is .14)
  // the band's trees, outside the line: this share of the candidates (which are as close as the bake's, so 1 would be
  // the bake's thickest woods) where the band is full, falling to none at its outer side 【编; the bake's low woods
  // among the fields are .55 of its thickest (mountain.js: d *= .55 where h < .25), but there the trees have no edge】
  fill: .8,
  // the woods' rim: Tiny Glade's leaf-hole map keeps about half its area at the base level (【测】 .51173), and its trees
  // are holed at the rim, not in the middle; here the woods' last ~300 m are holed by a noise that takes about half
  holes: { cell: 3 * TG_M, depth: .3, keep: [.38, .62] }, // cell ~.16 units 【编】, depth ~500 m 【编】, keep 【编, after 【测】 .51】
  // lone trees and clumps on the open land beyond the band. Tiny Glade's garden flowers come in clumps: a flower
  // grows where the bed's mask is over .425 and 2·valueNoise(pos/2 m) > .6 (【原】 园花团块开关). Here the mask is
  // how near the woods (falling over `reach`), the 2 m cell carried over by plant size, and the noise's bar raised,
  // since on the plain the clumps should stand apart, not fill it (the beds are filled)
  scatter: { reach: 1.2, mask: .425, cell: 2 * TG_M, bar: 1.4, chance: .8, lone: .012 }, // mask 【原】; cell 【原, ×TG_M】; reach ~3.3 km, bar, chance, lone 【编】
  // candidates: spread evenly, not at random (Tiny Glade's grass: Hammersley points, (j/N, reverseBits32(j)/2^32),
  // 【原】), a square tile of them, each tile shifted by its own random offset so the tiles do not repeat 【编】
  tile: .5, // units 【编】
  // the band's trees smaller toward the open, and some of them low bushes (Tiny Glade keeps edge trees and an edge
  // bush as models of their own, with fewer leaf cards than its branchy trees: 92–234 against 312 / 215, 【测】 林缘三–五,
  // 林缘矮灌 60; how much smaller is not measured there, so the numbers here are chosen)
  shrink: .55, bush: .3, // 【编】
  conifer: .15, // cedar share among the band's trees (satoyama: mostly konara and other broadleaves) 【编】
  // how much the new trees darken the ground under them (the ground's wood wash, map-surface-nodes.js, reads uWoods'
  // cover): the band's at half, so from afar the woods fade out over it; the lone trees and clumps not at all, so they
  // stand on the open ground's own colour, as Tiny Glade's trees stand on its grass 【编】
  wash: { band: .5, scatter: 0 },
  // the county's edge (round 2): `inside` in the border mask's units (r − .5: .45 is about .35 map units in, 1 km);
  // `thin` the most that is taken out right on the outline; `spill` the share that throw a tree out past it, up to
  // `reach` map units (the ground's band there runs out to about one), `shrink` how much smaller the farthest are;
  // `cell` the size of the patches both come in. 编
  edge: { inside: .45, thin: .5, spill: .85, tries: 7, reach: .9, shrink: .45, cell: .35 },
  alpine: 2.8, // above this height the bake's alpine scrub rules; the band leaves it alone (mountain.js) 【编, from the bake】
});

const B = TREE_BLEND;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash2 = (i, j, s = 0) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, z, s = 0) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash2(i, j, s) * (1 - a) + hash2(i + 1, j, s) * a) * (1 - b) + (hash2(i, j + 1, s) * (1 - a) + hash2(i + 1, j + 1, s) * a) * b; };
const posHash = (x, z, s) => hash2(Math.round(x * 1e4), Math.round(z * 1e4), s);
const reverseBits = n => { n = ((n >>> 1) & 0x55555555) | ((n & 0x55555555) << 1); n = ((n >>> 2) & 0x33333333) | ((n & 0x33333333) << 2);
  n = ((n >>> 4) & 0x0f0f0f0f) | ((n & 0x0f0f0f0f) << 4); n = ((n >>> 8) & 0x00ff00ff) | ((n & 0x00ff00ff) << 8); return ((n >>> 16) | (n << 16)) >>> 0; };

// ---------- how far each 100 m cell is from the woods' line: + outside, − inside (map units) ----------
// Two chamfer sweeps over the land-use grid (its cells are ~.040 units wide and ~.033 tall). Inside, the line counts only
// where the woods meet open land (fields, towns, waste, water): a road or railway through the woods is not their rim.
let field = null, last = null; // (last: the latest blend, kept for debugPatch only with ?treesdebug)
const DEBUG = new URLSearchParams(globalThis.location?.search).has('treesdebug');
function edgeField() {
  if (field) return field;
  const { cols: W, rows: H, cls } = G100, dx = G100.cellLon * KX, dz = G100.cellLat * K, dd = Math.hypot(dx, dz), CAP = 4;
  const open = c => c !== LU.FOREST && c !== LU.ROAD && c !== LU.RAIL && c !== LU.OUT;
  const sweep = seed => {
    const d = new Float32Array(W * H);
    for (let i = 0; i < d.length; i++) d[i] = seed(cls[i]) ? 0 : CAP;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const k = r * W + c; let v = d[k]; if (!v) continue;
      if (c) v = Math.min(v, d[k - 1] + dx); if (r) { v = Math.min(v, d[k - W] + dz); if (c) v = Math.min(v, d[k - W - 1] + dd); if (c < W - 1) v = Math.min(v, d[k - W + 1] + dd); } d[k] = v; }
    for (let r = H - 1; r >= 0; r--) for (let c = W - 1; c >= 0; c--) { const k = r * W + c; let v = d[k]; if (!v) continue;
      if (c < W - 1) v = Math.min(v, d[k + 1] + dx); if (r < H - 1) { v = Math.min(v, d[k + W] + dz); if (c < W - 1) v = Math.min(v, d[k + W + 1] + dd); if (c) v = Math.min(v, d[k + W - 1] + dd); } d[k] = v; }
    return d;
  };
  const out = sweep(c => c === LU.FOREST), inn = sweep(open), d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = cls[i] === LU.FOREST ? -inn[i] : out[i];
  return field = d;
}
const edgeAt = (x, z) => {
  const c = Math.floor((lonOf(x) - G100.west) / G100.cellLon), r = Math.floor((G100.north - latOf(z)) / G100.cellLat);
  return c < 0 || r < 0 || c >= G100.cols || r >= G100.rows ? 4 : field[r * G100.cols + c];
};

// how far the terrain moves the line here (+ out along spurs and steep feet, − back up valleys), and how high it is.
// Spur or valley is told by how the ground bends along the contour (plan curvature), not by whether the ground round
// is higher: the flat foot of a straight hillside has higher ground on one side, but it is neither.
function terrainAt(x, z) {
  const r = B.probe, h = heightAtXZ(x, z), e = heightAtXZ(x + r, z), w = heightAtXZ(x - r, z), s = heightAtXZ(x, z + r), n = heightAtXZ(x, z - r);
  const hx = (e - w) / (2 * r), hz = (s - n) / (2 * r), g = Math.hypot(hx, hz);
  const hxx = (e + w - 2 * h) / (r * r), hzz = (s + n - 2 * h) / (r * r);
  const hxz = (heightAtXZ(x + r, z + r) - heightAtXZ(x + r, z - r) - heightAtXZ(x - r, z + r) + heightAtXZ(x - r, z - r)) / (4 * r * r);
  // along the contour (−hz, hx)/g: > 0 the contour bends round a trough (a valley), < 0 round a nose (a spur)
  const along = g > 1e-4 ? (hz * hz * hxx - 2 * hx * hz * hxz + hx * hx * hzz) / (g * g) : 0;
  return { h, g, along, hollow: (e + w + s + n) / 4 - h };
}
function shiftAt(x, z) {
  const T = terrainAt(x, z), sure = sstep(.01, .06, T.g); // (on the flat plain, no spur or valley to speak of)
  const spur = sstep(B.bend[0], B.bend[1], -T.along) * sure, valley = sstep(B.bend[0], B.bend[1], T.along) * sure, steep = sstep(.03, .25, T.g);
  const shift = B.spur * spur + B.slope * steep * (1 - valley) - B.valley * valley + (vnoise(x * 4, z * 4, 7) - .5) * 2 * B.jitter;
  return { h: T.h, hollow: T.hollow, shift, along: T.along, g: T.g };
}
// how full the woods are at a signed distance t from the moved line (1 well inside, 0 past the band)
const fullness = (x, z, t) => 1 - sstep(-B.inside, B.outside * (B.wander[0] + (B.wander[1] - B.wander[0]) * vnoise(x * 2.3, z * 2.3, 3)), t);
// the rim's holes: 1 kept, 0 a hole; in the last `depth` inside a line (and past it: the band is holed the same way)
const holeAt = (x, z, t) => { const rim = 1 - sstep(B.holes.depth * .5, B.holes.depth, -t); if (rim <= 0) return 1;
  return 1 - rim * (1 - sstep(...B.holes.keep, vnoise(x / B.holes.cell, z / B.holes.cell, 11))); };

// houses, for keeping the trees off them (the plain's own yard trees are planted by the bake, mountain.js)
function houseGrid() {
  const C = .05, g = new Set();
  for (const h of VILLAGE_PLAN.houses) { const i = Math.floor(h.x / C), j = Math.floor(h.z / C); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) g.add((i + a) + ',' + (j + b)); }
  return (x, z) => g.has(Math.floor(x / C) + ',' + Math.floor(z / C));
}
// where a tree may stand outside the woods: open land, and paddy land where no plot is drawn (the drawn plots are kept
// clear by inField below); never a town, a road, the water
const OPEN_OK = new Set([LU.PADDY, LU.FARM, LU.WASTE, LU.OTHER, LU.GOLF]);

// The baked layout (11 numbers a tree: x y z size kind tone band nx ny nz low; forest-layout.json) in, the blended one
// out, with how the ground's view of the woods (uWoods: cover, conifer share, autumn band) should follow.
//   ctx: { T (tree size), step (the bake's spacing), SURF, normal(x, z) → Vector3, cleared(x, z) → bool }
export function blendForest(a, ctx) {
  const t0 = performance.now();
  edgeField();
  const { T, step, SURF } = ctx, n0 = a.length / 11;
  const keep = new Uint8Array(n0); let kept = 0;
  const removed = []; // x, z, weight of each tree taken out (for the cover)
  const weightOf = tone => tone >= 4 ? .6 : tone >= 2 ? .16 : 1; // as the bake counts cover (mountain.js plantTrees)
  // 1. inside: the woods thin toward the moved line, with holes at the rim
  for (let i = 0; i < n0; i++) {
    const o = i * 11, x = a[o], z = a[o + 2], tone = a[o + 5];
    let ok = true;
    if (tone < 4 && luAt(x, z) === LU.FOREST) {
      const d = edgeAt(x, z);
      if (d > -(B.inside + B.valley + B.jitter + B.holes.depth + .05)) {
        // the rim, by the land-use line itself: a little thinner and holed; then, where the terrain pulls the line
        // back (a valley), the woods give way up it
        const { shift } = shiftAt(x, z), t = d - shift;
        const rim = B.rim + (1 - B.rim) * sstep(0, B.inside, -d);
        const p = rim * holeAt(x, z, d) * (shift < 0 ? fullness(x, z, t) : 1);
        ok = posHash(x, z, 1) < p;
      }
    }
    if (ok) { keep[i] = 1; kept++; } else removed.push(x, z, weightOf(tone));
  }
  // 2. outside: the band and the scatter, on evenly spread candidates
  const added = [], lone = [], houses = houseGrid(), N = Math.round((B.tile / step) ** 2), far = B.outside * B.wander[1] + B.spur + B.slope + B.jitter + B.scatter.reach;
  let band = 0, scatter = 0; const cand = { near: 0, open: 0, band: 0, full: 0 }; const kept_off = { field: 0, house: 0, water: 0, road: 0, site: 0 };
  const [X0, Z0] = P(G100.west, G100.north), [X1, Z1] = P(G100.west + G100.cols * G100.cellLon, G100.north - G100.rows * G100.cellLat);
  for (let tz = Math.floor(Z0 / B.tile); tz * B.tile < Z1; tz++) for (let tx = Math.floor(X0 / B.tile); tx * B.tile < X1; tx++) {
    const bx = tx * B.tile, bz = tz * B.tile;
    // (skip a tile with no woods near: its centre and corners all far from the line)
    let near = false; for (const [u, v] of [[.5, .5], [0, 0], [1, 0], [0, 1], [1, 1]]) if (edgeAt(bx + u * B.tile, bz + v * B.tile) < far + B.tile) { near = true; break; }
    if (!near) continue;
    const ox = hash2(tx, tz, 21), oz = hash2(tx, tz, 22); // the tile's own shift (Cranley–Patterson)
    for (let j = 1; j <= N; j++) {
      const x = bx + ((j / N + ox) % 1) * B.tile, z = bz + ((reverseBits(j) / 4294967296 + oz) % 1) * B.tile;
      const d = edgeAt(x, z); if (d <= 0 || d > far) continue;
      cand.near++; const lu = luAt(x, z); if (!OPEN_OK.has(lu)) continue; cand.open++;
      const lon = lonOf(x), lat = latOf(z); if (!inPref(lon, lat)) continue;
      const { h, hollow, shift } = shiftAt(x, z); if (h > B.alpine) continue;
      const t = d - shift, full = fullness(x, z, t), r = posHash(x, z, 2);
      if (full > 0) { cand.band++; cand.full += full; }
      let inBand = r < full * B.fill * holeAt(x, z, t), isScatter = false;
      if (!inBand) { // beyond the band: clumps where near enough and the clump noise is high, and a rare lone tree
        const mask = 1 - sstep(0, B.scatter.reach, t - B.outside), sc = B.scatter;
        const clump = mask > sc.mask && 2 * vnoise(x / sc.cell, z / sc.cell, 31) > sc.bar && posHash(x, z, 3) < sc.chance;
        isScatter = clump || (mask > 0 && posHash(x, z, 4) < sc.lone);
        if (!isScatter) continue;
      }
      const why = inField(x, z) ? 'field' : houses(x, z) ? 'house' : nearRiver(x, z, .03) ? 'water' : forestRoadGap(x, z) < 0 ? 'road'
        : nearFixedSite(x, z, T * .55) || ctx.cleared(x, z) ? 'site' : null;
      if (why) { kept_off[why]++; continue; }
      // the tree: as the bake's (mountain.js), smaller toward the open, some of them bushes
      const r2 = posHash(x, z, 5), r3 = posHash(x, z, 6), r4 = posHash(x, z, 7), r5 = posHash(x, z, 8);
      const kind = r2 < B.conifer ? 0 : 1, bush = r3 < B.bush * (1 - full);
      const size = T * (.75 + r4 * .5) * (kind ? 1 : 1.15) * (1 - B.shrink * (1 - full)) * (bush ? .45 : 1);
      const autumn = Math.min(1, Math.max(0, (h - .6) / 3.6 + (vnoise(x * 1.3 + 5, z * 1.3, 41) - .5) * .35 + (vnoise(x * 6, z * 6 + 30, 42) - .5) * .25 + (r5 - .5) * .2));
      const nrm = ctx.normal(x, z).multiplyScalar(.72 + .28 * sstep(.06, -.06, hollow));
      added.push(x, SURF + h - size * .06, z, size, kind, r5 + (bush ? 2 : 0), autumn, nrm.x, nrm.y, nrm.z, 1 - sstep(.2, .7, h));
      lone.push(isScatter ? 1 : 0); if (isScatter) scatter++; else band++;
    }
  }
  // 3. (round 2) the county's edge: the woods do not stop dead on the outline. Within `edge.inside` of it they thin
  // toward it, and some of the trees there throw a smaller one out past it, nearer ones more often, so the woods run
  // out over the ground's frayed band (map-surface-nodes.js, GROUND_BLEND.edge) instead of ending as a wall. How far
  // from the outline is read from the border mask's own channel (ground.js prefTexture, r: .5 on the outline, 1 about
  // .4 units inside; the wide channel is no measure of distance in a bay).
  let edgeThinned = 0, edgeSpilled = 0;
  try {
    const E = B.edge, pm = prefTexture(), cv = pm.tex.image, PW = cv.width, PH = cv.height, px = cv.getContext('2d').getImageData(0, 0, PW, PH).data;
    const bAt = (x, z) => { const u = Math.min(PW - 1.001, Math.max(0, (x - pm.grid.x) / pm.grid.z * PW - .5)), v = Math.min(PH - 1.001, Math.max(0, (z - pm.grid.y) / pm.grid.w * PH - .5));
      const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, g = (ii, jj) => px[(jj * PW + ii) * 4] / 255;
      return (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv; };
    for (let i = 0; i < n0; i++) { if (!keep[i]) continue;
      const o = i * 11, x = a[o], z = a[o + 2], b = bAt(x, z); if (b > .5 + E.inside) continue;
      const near = 1 - Math.max(0, b - .5) / E.inside, patch = vnoise(x / E.cell, z / E.cell, 51);
      if (posHash(x, z, 61) < E.thin * near * (.4 + 1.2 * patch)) { keep[i] = 0; kept--; removed.push(x, z, weightOf(a[o + 5])); edgeThinned++; continue; }
      for (let q = 0; q < E.tries; q++) if (posHash(x, z, 62 + q * 7) < E.spill * near * (.3 + 1.4 * patch)) {
        const e = .15, gx = bAt(x + e, z) - bAt(x - e, z), gz = bAt(x, z + e) - bAt(x, z - e), gl = Math.hypot(gx, gz); if (gl < 1e-5) continue;
        const r = posHash(x, z, 63 + q * 7), dist = E.reach * (.08 + .92 * Math.pow(r, 1.3)) * (.5 + patch), nx = x - gx / gl * dist + (posHash(x, z, 64 + q * 7) - .5) * .08, nz = z - gz / gl * dist + (posHash(x, z, 65 + q * 7) - .5) * .08;
        if (inPref(lonOf(nx), latOf(nz)) || nearRiver(nx, nz, .03)) continue;
        if (posHash(nx, nz, 66) > 1 - .75 * dist / (E.reach * 1.5)) continue; // thinner the farther out
        const size = a[o + 3] * (1 - E.shrink * Math.min(1, dist / E.reach));
        added.push(nx, SURF + heightAtXZ(nx, nz) - size * .06, nz, size, a[o + 4], a[o + 5], a[o + 6], 0, 1, 0, a[o + 10]); lone.push(1); edgeSpilled++;
      }
    }
  } catch (err) { console.warn('ground-blend trees: county edge skipped', err); }
  const out = new Float32Array(kept * 11 + added.length);
  let w = 0; for (let i = 0; i < n0; i++) if (keep[i]) { out.set(a.subarray(i * 11, i * 11 + 11), w); w += 11; }
  out.set(added, w);
  const stats = { before: n0, removed: removed.length / 3, band, scatter, edgeThinned, edgeSpilled, after: out.length / 11, keptOff: kept_off, cand, ms: Math.round(performance.now() - t0) };
  console.log('ground-blend trees:', JSON.stringify(stats)); globalThis.__groundBlendTrees = stats; // (tools/map.cjs can read it)
  // the ground's view of the woods follows: cover less where trees went, more where they came (as the bake counts it),
  // and the new cells take the new trees' conifer share and autumn band
  function cover(data, { W, H, WG, X0: gx, Z0: gz }) {
    const full = (WG / step) ** 2 * .8, sum = new Float32Array(W * H), cnt = new Float32Array(W * H), lost = new Float32Array(W * H),
      con = new Float32Array(W * H), aut = new Float32Array(W * H), gain = new Float32Array(W * H);
    const cell = (x, z) => { const i = Math.floor((x - gx) / WG), j = Math.floor((z - gz) / WG); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
    for (let i = 0; i < n0; i++) { const o = i * 11, tone = a[o + 5]; if (tone >= 4) continue; const k = cell(a[o], a[o + 2]); if (k >= 0) sum[k] += weightOf(tone); }
    for (let i = 0; i < removed.length; i += 3) { const k = cell(removed[i], removed[i + 1]); if (k >= 0) lost[k] += removed[i + 2]; }
    for (let i = 0; i < added.length; i += 11) { const k = cell(added[i], added[i + 2]); if (k < 0) continue; const wgt = weightOf(added[i + 5]);
      gain[k] += wgt * (lone[i / 11] ? B.wash.scatter : B.wash.band); con[k] += added[i + 4] * wgt; aut[k] += added[i + 6] * wgt; cnt[k] += wgt; }
    for (let k = 0; k < W * H; k++) {
      if (!lost[k] && !gain[k]) continue;
      const r = data[k * 4] / 255, left = sum[k] ? Math.max(0, 1 - lost[k] / sum[k]) : 1;
      const next = Math.min(1, r * left + gain[k] / full);
      if (gain[k] && r * left < .02) { data[k * 4 + 1] = Math.round(con[k] / cnt[k] * 255); data[k * 4 + 2] = Math.round(aut[k] / cnt[k] * 255); }
      data[k * 4] = Math.round(next * 255);
    }
  }
  if (DEBUG) last = { a, keep, added, lone }; else field = null; // (the field is 20 MB: let it go)
  return { trees: out, stats, cover };
}
// (dev) which land lies just outside the woods' line, by class: tools/map.cjs … "import('/js/ground-blend-trees.js').then(m=>m.edgeClasses())"
export function edgeClasses(reach = .3) {
  edgeField(); const n = {}, cls = G100.cls;
  for (let i = 0; i < field.length; i++) if (field[i] > 0 && field[i] < reach) n[cls[i]] = (n[cls[i]] || 0) + 1;
  const inside = {}; for (let i = 0; i < field.length; i++) if (field[i] < 0) { const b = (-field[i]).toFixed(1); inside[b] = (inside[b] || 0) + 1; }
  return { outside: n, inside };
}
// (dev) the terrain at the line, to set `bend`: percentiles of plan curvature and slope just outside the woods
export function edgeTerrain() {
  edgeField(); const al = [], gs = [];
  for (let i = 0; i < field.length; i += 7) if (field[i] > 0 && field[i] < .2 && G100.cls[i] !== LU.OUT) {
    const c = i % G100.cols, r = Math.floor(i / G100.cols), [x, z] = P(G100.west + (c + .5) * G100.cellLon, G100.north - (r + .5) * G100.cellLat);
    const t = terrainAt(x, z); al.push(t.along); gs.push(t.g); }
  const pc = a => { a.sort((p, q) => p - q); return [.05, .1, .25, .5, .75, .9, .95].map(f => +a[Math.floor(f * (a.length - 1))].toFixed(4)); };
  return { n: al.length, along: pc(al), slope: pc(gs) };
}
// (dev) a patch of the blend from above, for a picture: the trees kept, taken out and added, the land-use class and
// the height on a grid, between two corners (lon, lat)
export function debugPatch(/* needs ?treesdebug */ lon0, lat0, lon1, lat1, cells = 200) {
  const [x0, z0] = P(lon0, lat1), [x1, z1] = P(lon1, lat0), inBox = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  const kept = [], gone = [], band = [], lone = [];
  if (last) {
    const { a, keep, added } = last;
    for (let i = 0; i < keep.length; i++) { const x = a[i * 11], z = a[i * 11 + 2]; if (inBox(x, z)) (keep[i] ? kept : gone).push(+x.toFixed(4), +z.toFixed(4), +a[i * 11 + 3].toFixed(3)); }
    for (let i = 0; i < added.length; i += 11) { const x = added[i], z = added[i + 2]; if (inBox(x, z)) (last.lone[i / 11] ? lone : band).push(+x.toFixed(4), +z.toFixed(4), +added[i + 3].toFixed(3)); }
  }
  const lu = [], h = [], plots = [], shift = [], nz = Math.round(cells * (z1 - z0) / (x1 - x0));
  for (let j = 0; j < nz; j++) for (let i = 0; i < cells; i++) { const x = x0 + (i + .5) / cells * (x1 - x0), z = z0 + (j + .5) / nz * (z1 - z0);
    lu.push(luAt(x, z)); h.push(+heightAtXZ(x, z).toFixed(3)); plots.push(inField(x, z) ? 1 : 0); shift.push(+shiftAt(x, z).shift.toFixed(3)); }
  return { box: [x0, z0, x1, z1], nx: cells, nz, kept, gone, band, lone, lu, h, plots, shift };
}
