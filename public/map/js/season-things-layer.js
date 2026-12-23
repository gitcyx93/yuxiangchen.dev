// The season's things over the whole map (season-things.js: the table, the forms, the numbers). Placed once from the
// map's own data by the rules below; drawn as the asset library's model round where the camera looks (near) and one
// plain shape each typified with the distance (mid, details.js tiles); beyond, the ground's own season colours.
// Built after the houses (main.js), since the village rule reads settle.js's plan.
import * as THREE from 'three';
import { scene, controls, camera, renderer, P, SURF, invalidateShadows } from './scene.js';
import { houseInstanceMatrix } from './map-material-nodes.js';
import { LU, luAt } from './lu100.js';
import { W100, waterSD, CELL } from './water-map.js';
import { heightAtXZ } from './relief.js';
import { inField, fieldBakeData, FIELD_PLOT_SIZE } from './fields.js';
import { PADDY_BASIN } from './field-policy.js';
import { buildAsset, makeContext } from './assets/index.js';
import { rowsOf } from './assets/flora/sunflower.js';
import { HOUSES_DRAWN } from './houses.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { pilotScale } from './mountain.js';
import { VILLAGE_PLAN } from './settle.js';
import { instanceByTile, cleared, addTier } from './details.js';
import { spotPropBlocked } from './spot-clearance.js';
import { fineGrove, fineCrownColours } from './sight-fine.js';
import { TREE_GAIN } from './sight-fine.js';
import { MAP_GAIN } from './scenes/standalone-look.js';
import { LOOK } from './assets/core/look.js';
import { fineSightMetre, clamp, smooth } from './scale-law.js';
import { WIND, landWeights } from './season-blend.js';
import { ART } from './art.js';
import { requestTree } from './tree-ground.js';
import { setSeasonWeight } from './fade.js';
import { STAGE_CHANGE, riseHeight, nowMoving } from './motion-law.js';
import { S } from './state.js';
import { BEACH_PARASOLS } from './shore.js';
import { SEASON_THINGS, THING_SEASON } from './season-things.js';

const T = SEASON_THINGS;
// what was placed: things [{ x, y, z, h, a, lot, row }]; counts by row; near: the close form's squares; mids: the mid
// meshes with their row
// fields: the things that are a piece of ground (kind 'field'): [{ name, x, z, beds, row, … }]
export const SEASON_THINGS_PLACED = { things: [], fields: [], counts: {}, why: {}, cells: new Map(), mids: [], near: { built: 0, ms: 0 } };
// (why a place was turned down, by rule: for the console)
const no = (rule, k) => { const w = SEASON_THINGS_PLACED.why[rule] ||= {}; w[k] = (w[k] || 0) + 1; return false; };
const hash = (a, b, s = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
// a smooth noise on the map (one lattice point a unit), 0 … 1
const drift = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g);
  return (hash(i, j, 3) * (1 - a) + hash(i + 1, j, 3) * a) * (1 - b) + (hash(i, j + 1, 3) * (1 - a) + hash(i + 1, j + 1, 3) * a) * b; };

// One program for every batch of a kind (r2 12-12, the persimmon's hitch: autumn, Yahiko, 3.5, sixteen squares shown in
// one frame made 141 render pipelines and held it 0.6 … 1.9 s). A batch of a few instances keeps its matrices in a
// uniform buffer that three names by the buffer's own id and sizes by its count, so every batch's shader text was its
// own; held as the map's stored instance matrices (map-material-nodes.js: one binding, one name, a runtime array, as
// settle.js and shore.js hold theirs) every batch of a part compiles to the same text and shares its pipeline.
const steady = o => { if (!renderer.backend?.isWebGPUBackend) return o;
  o.traverse(m => { if (m.isInstancedMesh && !m.instanceMatrix.isStorageInstancedBufferAttribute) m.instanceMatrix = houseInstanceMatrix(renderer, m.instanceMatrix.array); });
  return o; };

// ---- where: one rule a kind of place. Each gets the row and `free` (may a thing of radius r stand at x, z?) and
// returns [{ x, z, … }] ----
const PLACES = {
  // along the big rivers' levees: the water map's cells a band out from the water's edge, beside running water at least
  // `wide` cells across (the riverside belt's own test), in stretches
  levee(row, free, u) { const C = row.place, out = [], r = row.height[1] * u * .3, px = W100.px;
    if (!px) return out;
    for (let j = 1; j < W100.rows - 1; j += C.step) for (let i = 1; i < W100.cols - 1; i += C.step) {
      const lon = W100.west + (i + .5) * W100.cellLon, lat = W100.north - (j + .5) * W100.cellLat, [x0, z0] = P(lon, lat);
      // a step along the levee, so the trees do not stand on the cells' grid
      const x = x0 + (hash(x0, z0, 11) - .5) * CELL * .5, z = z0 + (hash(x0, z0, 12) - .5) * CELL * .5, sd = waterSD(x, z);
      if (sd < C.band[0] || sd > C.band[1]) continue;
      // the river it stands by: the water map's texel that far in toward the water (its half-width is stored on the water;
      // on the land it fades out within a cell or two), a river and not a lake, at least `wide` cells half-wide
      const e = CELL * .5, gx = waterSD(x + e, z) - waterSD(x - e, z), gz = waterSD(x, z + e) - waterSD(x, z - e), l = Math.hypot(gx, gz); if (l < 1e-6) continue;
      const wi = Math.round(i - gx / l * (sd + 1)), wj = Math.round(j - gz / l * (sd + 1)), k = (wj * W100.cols + wi) * 4; // (rows run south, as +z does)
      if (wi < 0 || wj < 0 || wi >= W100.cols || wj >= W100.rows || px[k + 2] / 20 < C.wide || px[k + 1] >= 128) continue;
      if (drift(x / C.stretch, z / C.stretch) < C.cover) { no('levee', 'stretch'); continue; }
      if (inField(x, z)) { no('levee', 'field'); continue; }
      if (free(x, z, r, 'levee')) out.push({ x, z }); }
    return out; },
  // along the plain's small rivers and channels (r2 12-12): running water narrower than the big rivers (half-width in
  // `wide` cells), in farmland (the land `field` cells out beyond the edge is paddy or dry field: the small levee runs
  // between the water and the fields), the row on the levee's crown `band` cells out from the drawn edge; a field that
  // reaches the edge pushes the tree in toward the water as far as `band[0]`, never onto a field or the water. In short
  // stretches (`stretch`, `cover`), every `step`th cell, so a brook has its trees here and there and not all along.
  brook(row, free, u) { const C = row.place, out = [], r = row.height[1] * u * .3, px = W100.px;
    if (!px) return out;
    for (let j = 1; j < W100.rows - 1; j += C.step) for (let i = 1 + ((j - 1) / C.step) % C.step; i < W100.cols - 1; i += C.step) {
      const lon = W100.west + (i + .5) * W100.cellLon, lat = W100.north - (j + .5) * W100.cellLat, [x0, z0] = P(lon, lat);
      const sd0 = waterSD(x0, z0); if (sd0 < -.2 || sd0 > C.band[1] + 1.2) continue; // (cheap: only the cells along water)
      const e = CELL * .5, gx = waterSD(x0 + e, z0) - waterSD(x0 - e, z0), gz = waterSD(x0, z0 + e) - waterSD(x0, z0 - e), l = Math.hypot(gx, gz); if (l < 1e-6) continue;
      const nx = gx / l, nz = gz / l, wi = Math.round(i - nx * (sd0 + 1)), wj = Math.round(j - nz * (sd0 + 1)), k = (wj * W100.cols + wi) * 4;
      if (wi < 0 || wj < 0 || wi >= W100.cols || wj >= W100.rows || px[k + 1] >= 128) continue;
      const half = px[k + 2] / 20; if (half < C.wide[0] || half >= C.wide[1]) continue;
      if (drift(x0 / C.stretch, z0 / C.stretch) < C.cover) { no('brook', 'stretch'); continue; }
      // the levee's crown: along the water, `band[1]` out, pulled in toward the edge while it stands on a field
      const along = (hash(x0, z0, 13) - .5) * CELL * .8, tx = -nz * along, tz = nx * along;
      const far = luAt(x0 + nx * (C.field - sd0) * CELL, z0 + nz * (C.field - sd0) * CELL); if (far !== LU.PADDY && far !== LU.FARM) { no('brook', 'not farmland'); continue; }
      let x = 0, z = 0, ok = false;
      for (let b = C.band[1]; b >= C.band[0] - 1e-6; b -= .1) { x = x0 + tx + nx * (b - sd0) * CELL; z = z0 + tz + nz * (b - sd0) * CELL; if (!inField(x, z)) { ok = true; break; } }
      if (!ok) { no('brook', 'field'); continue; }
      if (free(x, z, r, 'brook')) out.push({ x, z }); }
    return out; },
  // at a village's edge: a corner of a village plot whose outside is not built land
  villageEdge(row, free, u) { const C = row.place, out = [], r = row.height[1] * u * .3;
    for (const plot of VILLAGE_PLAN.plots) { if (plot.fabric === 'town' || !plot.houses?.length) continue;
      const h = plot.houses.find(o => o.role === 'main') || plot.houses[0];
      if (hash(h.x, h.z, 21) >= C.share) continue;
      const f = HOUSE_FOOTPRINTS[h.type], k = (h.s || 1) * pilotScale(h.x, h.z, 'house'), c = Math.cos(h.a ?? 0), s = Math.sin(h.a ?? 0);
      const hw = (f?.halfWidth ?? .03) * k, hd = (f?.halfDepth ?? .03) * k, start = Math.floor(hash(h.x, h.z, 22) * 4);
      // beside the house, on one of its four sides (its local ±x, ±z), a crown and `inset` metres off its wall
      for (let n = 0; n < 4; n++) { const side = (start + n) % 4, lx = side === 0 ? 1 : side === 1 ? -1 : 0, lz = side === 2 ? 1 : side === 3 ? -1 : 0;
        const d = (lx ? hw : hd) + C.inset * u + r, dx = lx * c + lz * s, dz = -lx * s + lz * c, x = h.x + dx * d, z = h.z + dz * d;
        const lu = luAt(x + dx * C.out * u, z + dz * C.out * u);
        if (lu === LU.BUILT || lu === LU.ROAD || lu === LU.OUT) { no('villageEdge', 'inside'); continue; } // (inside the village: not its edge)
        if (inField(x, z)) { no('villageEdge', 'field'); continue; }
        if (free(x, z, r, 'villageEdge', plot.houses)) { out.push({ x, z }); break; } } }
    return out; },
  // the bathing beaches' parasols (shore.js), no two nearer than `apart`
  beach(row) { const out = [], A = row.place.apart, grid = new Map(), key = (x, z) => Math.floor(x / A) + ',' + Math.floor(z / A);
    for (const p of BEACH_PARASOLS) { const k = key(p.x, p.z); if (grid.has(k)) continue; grid.set(k, 1); out.push({ x: p.x, z: p.z, y: p.y, colour: p.colour }); }
    return out; },
  // a sightseeing field: at each named site the map's own dry field plots nearest the heart of the dry land by it (fields.js: the land-use map's
  // other farmland; the bake's flag), up to `plots` and `area` in all, each drawn `inset` in from its sides (its
  // tracks and banks). → [{ name, x, z (the middle of what was taken), beds: [four corners, map units] }]
  dryField(row) { const C = row.place, data = fieldBakeData(), N = FIELD_PLOT_SIZE, out = [];
    const quadArea = k => { const q = [0, 1, 2, 3].map(i => [data[k + 3 + 2 * i], data[k + 4 + 2 * i]]); return Math.abs(q.reduce((t, c, i) => t + c[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * c[1], 0)) / 2; };
    for (const site of C.sites) { const [sx, sz] = P(...site.at), dry = [], beds = []; let area = 0;
      for (let k = 0; k < data.length; k += N) { if (!data[k + 11]) continue; const d = Math.hypot(data[k] - sx, data[k + 1] - sz); if (d < C.reach) dry.push({ d, k, a: quadArea(k) }); }
      // (r2 12-12) the field's heart: of the dry plots within reach, the one with the most dry land within `cluster` of
      // it (the nearer to the site on a tie), so the field is one piece where the dry fields are and not the nearest
      // few scraps (a first try took twelve scraps of a few hundred square metres at 上堰潟)
      let heart = null, best = -1;
      for (const p of dry) { let sum = 0; for (const o of dry) if (Math.hypot(data[o.k] - data[p.k], data[o.k + 1] - data[p.k + 1]) < C.cluster) sum += o.a;
        const score = sum - p.d * 1e-3; if (score > best) { best = score; heart = p; } }
      const near = heart ? dry.map(o => ({ ...o, d: Math.hypot(data[o.k] - data[heart.k], data[o.k + 1] - data[heart.k + 1]) })).sort((a, b) => a.d - b.d) : [];
      for (const { k } of near) { if (beds.length >= C.plots) break;
        const q = [0, 1, 2, 3].map(i => [data[k + 3 + 2 * i], data[k + 4 + 2 * i]]), a = quadArea(k);
        if (beds.length && area + a > C.area) continue;
        const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cz = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
        beds.push(q.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1, m = Math.min(l * .4, C.inset * 1.41); return [x - (x - cx) / l * m, z - (z - cz) / l * m]; })); area += a; }
      if (!beds.length) { no('dryField', site.name); continue; }
      const all = beds.flat(); out.push({ name: site.name, x: all.reduce((t, c) => t + c[0], 0) / all.length, z: all.reduce((t, c) => t + c[1], 0) / all.length, beds }); }
    return out; },
};

// is (x, z) within pad of a house's own footprint (house-footprints.js, turned and scaled as it is drawn)? (a round
// test by h.r turned down nine in ten of the village plots' corners: the yard round a house is where its tree stands)
function inHouse(h, x, z, pad) {
  const f = HOUSE_FOOTPRINTS[h.type]; if (!f) return Math.hypot(h.x - x, h.z - z) < (h.r || .05) + pad;
  const k = (h.s || 1) * pilotScale(h.x, h.z, 'house'), ux = x - h.x, uz = z - h.z, c = Math.cos(h.a ?? 0), s = Math.sin(h.a ?? 0);
  return Math.abs(ux * c - uz * s) < f.halfWidth * k + pad && Math.abs(ux * s + uz * c) < f.halfDepth * k + pad;
}
function place() {
  const u = fineSightMetre(), G = .03, taken = new Map(), homes = new Map(), HG = .25;
  const cellOf = (x, z, s) => Math.floor(x / s) + ',' + Math.floor(z / s);
  for (const h of HOUSES_DRAWN) { const k = cellOf(h.x, h.z, HG); if (!homes.has(k)) homes.set(k, []); homes.get(k).push(h); }
  const around = (map, x, z, s, test) => { const i = Math.floor(x / s), j = Math.floor(z / s);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of map.get((i + a) + ',' + (j + b)) || []) if (test(o)) return true; return false; };
  const NO = new Set([LU.OUT, LU.ROAD, LU.RAIL, LU.WATER, LU.BEACH]);
  // not on water, a road, a model's ground, a house or another of these things (a crown's radius r)
  const free = (x, z, r, rule, own = null) => (waterSD(x, z) > .6 || no(rule, 'water')) && (!NO.has(luAt(x, z)) || no(rule, 'land ' + luAt(x, z)))
    && (!cleared(x, z, r) && !spotPropBlocked(x, z, r, '季节物件') || no(rule, 'spot'))
    && (!around(homes, x, z, HG, h => !own?.some(o => Math.abs(o.x - h.x) + Math.abs(o.z - h.z) < 1e-5) && inHouse(h, x, z, r * .6)) || no(rule, 'house'))
    && (!around(taken, x, z, G, t => Math.hypot(t.x - x, t.z - z) < r * 1.2) || no(rule, 'taken'));
  for (const row of T.things) {
    if (row.kind === 'field') { for (const f of PLACES[row.place.rule](row, free, u)) SEASON_THINGS_PLACED.fields.push({ ...f, row }); continue; }
    const list = PLACES[row.place.rule](row, free, u).slice(0, row.cap);
    for (const p of list) { const H = row.height || [1, 1];
      const t = { x: p.x, z: p.z, y: p.y ?? SURF + heightAtXZ(p.x, p.z), h: H[0] + (H[1] - H[0]) * hash(p.x, p.z, 5), a: hash(p.x, p.z, 6) * 6.283, lot: hash(p.x, p.z, 7), row, colour: p.colour };
      SEASON_THINGS_PLACED.things.push(t); const k = cellOf(t.x, t.z, G); if (!taken.has(k)) taken.set(k, []); taken.get(k).push(t); }
    SEASON_THINGS_PLACED.counts[row.id] = list.length; }
  return u;
}

// the colour a thing wears in its season, as the near model shows it (linear)
function seasonColour(row) {
  const key = row.season;
  if (row.kind === 'tree') { const c = fineCrownColours(row.grove)[key];
    const grey = (c[0] + c[1] + c[2]) / 3, k = row.mid.tone ?? 1, l = row.mid.light ?? 1; return c.map(v => Math.max(0, grey + (v - grey) * k) * l); }
  // a parasol: the mean of the beach's own
  const all = SEASON_THINGS_PLACED.things.filter(t => t.row === row && t.colour), m = [0, 0, 0];
  for (const t of all) { m[0] += t.colour.r / all.length; m[1] += t.colour.g / all.length; m[2] += t.colour.b / all.length; }
  return m;
}

// ---- mid: one plain shape a thing, typified ----
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let unit = .01;
// a thing's mid shape, a unit tall: a crown (a low round head on a stem's worth of air) or a parasol's dome on its pole
function midShape(row) {
  if (row.mid.shape === 'fruiting') return fruiting(row);
  if (row.mid.shape === 'crowned') return crowned(row);
  if (row.kind === 'tree') { const g = new THREE.IcosahedronGeometry(.44, 0).toNonIndexed(); g.scale(1, .8, 1); g.translate(0, .62, 0); g.computeVertexNormals(); return g; }
  const g = new THREE.ConeGeometry(.6, .3, 7); g.translate(0, .85, 0); return g;
}
// a tree in fruit after leaf fall (the persimmon; season-things.js): a dark stem and limbs, fruit on them, a tuft or two
// of leaves left. A unit tall, its colours in its corners: the library's own bark, fruit and turned leaf (linear, with
// the map's gain, as the near model is drawn).
function fruiting(row) { const M = row.mid, k = MAP_GAIN * TREE_GAIN, A = LOOK.albedo, wood = A.barkBrown.map(v => v * k * M.wood), leaf = fineCrownColours(row.grove)[row.season];
  const raw = A.broadleaf.persimmon.map(v => v * k), grey = (raw[0] + raw[1] + raw[2]) / 3, fruit = raw.map(v => Math.max(0, grey + (v - grey) * (M.tone ?? 1)));
  const pos = [], col = [], add = (g, c) => { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); for (let i = 0; i < n.attributes.position.count; i++) col.push(...c); };
  const limb = (a, b, r0, r1) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 4, 1, true), d = new THREE.Vector3().subVectors(b, a), l = d.length();
    g.translate(0, .5, 0); g.scale(1, l, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); add(g, wood); };
  const fork = new THREE.Vector3(0, .4, 0), tips = [new THREE.Vector3(.04, .9, -.02)];
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + .5; tips.push(new THREE.Vector3(Math.cos(a) * .34, .6 + .12 * (i % 2), Math.sin(a) * .34)); }
  limb(new THREE.Vector3(0, 0, 0), fork, .06, .045); for (const t of tips) limb(fork, t, .04, .022);
  // the fruit hang along the limbs' outer halves and at their tips, a little under the wood
  for (let j = 0; j < M.fruit.count; j++) { const t = tips[j % tips.length], at = .55 + .45 * hash(j, 3, 31), p = fork.clone().lerp(t, at), a = hash(j, 5, 32) * 6.283;
    const g = new THREE.IcosahedronGeometry(M.fruit.size / 2, 0); g.translate(p.x + Math.cos(a) * .05, p.y - .03, p.z + Math.sin(a) * .05); add(g, fruit); }
  for (let j = 0; j < M.leaves; j++) { const t = tips[(j * 2 + 1) % tips.length], g = new THREE.IcosahedronGeometry(.13, 0); g.scale(1, .7, 1); g.translate(t.x * .8, t.y + .06, t.z * .8); add(g, leaf); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; }
// a tree in leaf or in flower (the cherries, season-things.js; midview 12-13, the owner's 「樱花太难看了」 of the round
// before: a faceted pink ball with no stem, floating). A unit tall, its colours in its corners: a low crown of two or
// three round masses run together (row.mid.crown.lobes, each [x, y, z, half-width, half-height]: the library cherry's
// own outline, wider than tall and uneven; a tree is turned by its own angle, so no two in a row show the same side)
// on a short dark stem that stands on the ground (row.mid.stem; the bark is the library's, row.mid.wood of its
// lightness, as the persimmon's). Lit as one mass: a corner's normal is half its own lobe's and half the whole crown's,
// so no facet shows (map-rules §3.5 「单棵的树不显棱面」, the art baseline's 「树冠读成一整团」) and the lobes read by their
// outline and a soft shade between them. The first lobe 20 triangles, the others 8, the stem 6.
function crowned(row) { const M = row.mid, C = M.crown, St = M.stem, k = MAP_GAIN * TREE_GAIN, wood = LOOK.albedo.barkBrown.map(v => v * k * (M.wood ?? .5)), crown = seasonColour(row);
  const pos = [], nor = [], col = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  // a triangle with its corners' normals, turned to face `out`
  const tri = (p, n, colour, out) => { a.fromArray(p[0]); b.fromArray(p[1]); c.fromArray(p[2]);
    const order = e.subVectors(b, a).cross(f.subVectors(c, a)).dot(out) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const j of order) { pos.push(...p[j]); nor.push(...n[j]); col.push(...colour); } };
  const mid = C.lobes.reduce((m, l) => m + l[1] / C.lobes.length, 0);
  C.lobes.forEach(([lx, ly, lz, r, h], li) => { const solid = (li ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0)).attributes.position, unit3 = i => [solid.getX(i), solid.getY(i), solid.getZ(i)];
    for (let i = 0; i < solid.count; i += 3) { const q = [unit3(i), unit3(i + 1), unit3(i + 2)];
      const p = q.map(([x, y, z]) => [lx + x * r, ly + y * h, lz + z * r]);
      const n = q.map(([x, y, z], j) => new THREE.Vector3(x / r, y / h, z / r).normalize().add(new THREE.Vector3(p[j][0], (p[j][1] - mid) * 1.6, p[j][2]).normalize()).normalize().toArray());
      tri(p, n, crown, new THREE.Vector3(...q[0]).add(new THREE.Vector3(...q[1])).add(new THREE.Vector3(...q[2]))); } });
  for (let i = 0; i < 3; i++) { const a0 = i * 2.0944, a1 = a0 + 2.0944, out = new THREE.Vector3(Math.cos(a0 + 1.0472), 0, Math.sin(a0 + 1.0472)), n = out.toArray();
    const at = (t, s, y) => [Math.cos(t) * St.r * s, y, Math.sin(t) * St.r * s], p = [at(a0, 1, 0), at(a1, 1, 0), at(a1, .7, St.h), at(a0, .7, St.h)];
    tri([p[0], p[1], p[2]], [n, n, n], wood, out); tri([p[0], p[2], p[3]], [n, n, n], wood, out); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; }
// which of a row's things keep a mid shape (row.mid.apart, map units; midview 12-13): the levees' rows planted a tree a
// water cell (.036) apart and their mid crowns, wider than that, ran together into two pink bands along every river. Of
// a row, kept in order of their lot, each that has no kept one within `apart`: evenly spaced, the same ones at every
// distance (map-rules §3: 「又小又密的一大片，中间一档要留得更少……彼此分开」). The close form keeps them all.
function spaced(list, apart) { if (!apart) return list; const S2 = apart, grid = new Map(), kept = [];
  for (const t of [...list].sort((x, y) => x.lot - y.lot)) { const i = Math.floor(t.x / S2), j = Math.floor(t.z / S2); let near = false;
    for (let u = -1; u <= 1 && !near; u++) for (let v = -1; v <= 1 && !near; v++) for (const o of grid.get((i + u) + ',' + (j + v)) || []) if (Math.hypot(o.x - t.x, o.z - t.z) < apart) { near = true; break; }
    if (near) continue; kept.push(t); const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
  return kept; }
// one material for the mid shapes that carry their colours, by season (a season's weight is set on each mesh: fade.js
// setSeasonWeight) and by how they are lit: the two cherries' rows are one material (midview 12-13: they were two)
const MID_MATS = new Map();
const midMaterial = (row, smoothLit) => { const key = row.season + (smoothLit ? ':smooth' : ':flat');
  if (!MID_MATS.has(key)) MID_MATS.set(key, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: !smoothLit, vertexColors: true, color: 0xffffff }));
  return MID_MATS.get(key); };
// the mid size against the near thing's (a parasol's: shore.js draws its canopy .05 across, .08 up)
// (mid.vary: a tree's own share bigger or smaller than its row's, by its lot, so a row's crowns are not one size)
const baseSize = t => t.row.kind === 'tree' ? t.h * unit * t.row.mid.size * (1 + (t.row.mid.vary || 0) * (2 * hash(t.x, t.z, 8) - 1)) : .1 * t.row.mid.size;
function matrixOf(t, grow) {
  const M = t.row.mid, keep = Math.pow(grow, -M.thin), k = 1 - smooth(t.lot, keep * .85, keep * 1.15 + 1e-4), s = baseSize(t) * grow * k;
  // (midview 12-13) while its square turns to the close form the mid shape sinks into the ground, and rises out of it
  // when the square turns back: the same short move the close trees make (turnOf below)
  const h = t.cell ? turnOf(t.cell).mid : t.hidden ? 0 : 1;
  return M4.compose(V.set(t.x - t.im.position.x, t.y - t.im.position.y, t.z - t.im.position.z), Q.setFromAxisAngle(UP, t.a), Sc.set(s * Math.min(1, h * 4), s * h, s * Math.min(1, h * 4)));
}
function mid() {
  for (const row of T.things) {
    const levee=ART.model && row.id==='sakura';
    const list = spaced(SEASON_THINGS_PLACED.things.filter(t => t.row === row), levee ? .034 : row.mid.apart);
    if (!list.length) continue;
    if(ART.model && row.kind==='tree') {
      // Adjacent levee crowns should touch; preserve the breaks at bridges and
      // the more intermittent blossom on the small channels between fields.
      for(const t of list) requestTree(t.x,t.y,t.z,t.h*unit*(levee?1.19:1),row.grove==='sakura'?2:1,t.lot);
      continue;
    }
    SEASON_THINGS_PLACED.triangles ||= {}; SEASON_THINGS_PLACED.triangles[row.id] = midShape(row).attributes.position.count / 3; // (a mid shape's cost, for the report; non-indexed or not, an upper count)
    const tier = 'season-' + row.id; addTier(tier, [row.mid.within, row.mid.from ?? 0], true);
    const own = !!row.mid.shape, c = seasonColour(row), mat = own ? midMaterial(row, row.mid.shape === 'crowned') : new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true, color: row.kind === 'tree' ? new THREE.Color().setRGB(...c) : 0xffffff }); // (own: the shape carries its colours)
    // (sorted by lot: a mesh draws only its kept ones, `count`)
    const delays = new Map(list.map(t => [t, t.lot * .6]));
    instanceByTile(list, midShape(row), mat, (t, Mx, i, im) => { t.im = im; t.i = i;
      Mx.compose(V.set(t.x, t.y, t.z), Q.setFromAxisAngle(UP, t.a), Sc.setScalar(baseSize(t))); if (t.colour) im.setColorAt(i, t.colour);
      if (!im.userData.seasonRow) { im.userData.seasonRow = row; im.userData.things = []; SEASON_THINGS_PLACED.mids.push(im); steady(im); }
      im.userData.things[i] = t; }, tier, row.kind === 'tree', delays, false);
  }
}
let lastGrow = new Map();
function updateMid(dist) {
  const focal = innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  for (const im of SEASON_THINGS_PLACED.mids) { const row = im.userData.seasonRow, M = row.mid;
    setSeasonWeight(im, landWeights[THING_SEASON[row.season]]);
    // the size a thing keeps on screen: grown so it stays M.pixels tall (a typical one), up to M.grow times its own
    const typical = row.kind === 'tree' ? (row.height[0] + row.height[1]) / 2 * unit * M.size : .1 * M.size;
    const grow = clamp(M.pixels * Math.max(dist, M.full) / (typical * focal), 1, M.grow), was = lastGrow.get(im);
    if (was && Math.abs(grow - was) / grow < .015 && !im.userData.dirty) continue;
    lastGrow.set(im, grow); im.userData.dirty = false;
    const things = im.userData.things, keep = Math.pow(grow, -M.thin) * 1.15 + 1e-4; let n = 0;
    for (let i = 0; i < things.length; i++) { const t = things[i]; if (!t) continue; im.setMatrixAt(i, matrixOf(t, grow)); if (t.lot < keep) n = i + 1; }
    im.count = n; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
}

// ---- near: the asset library's model, square by square ----
function cells() {
  const C = T.near.cell;
  for (const t of SEASON_THINGS_PLACED.things) { if (t.row.kind !== 'tree') continue; const cx = Math.floor(t.x / C), cz = Math.floor(t.z / C), k = cx + ',' + cz;
    if (!SEASON_THINGS_PLACED.cells.has(k)) SEASON_THINGS_PLACED.cells.set(k, { x: (cx + .5) * C, z: (cz + .5) * C, things: [], near: null, season: null, pending: false, close: false });
    SEASON_THINGS_PLACED.cells.get(k).things.push(t); }
}
const drop = c => { if (!c.near) return; c.near.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } }); scene.remove(c.near); c.near = null; };
// A square's change of form is one short move, not a cut (midview 12-13; map-rules §3 「出现和消失也用一次设计好的短动作」,
// motion-law.js STAGE_CHANGE): the close trees rise out of the ground past their height and settle (riseHeight) while
// the mid shapes sink, and the other way when it turns back. Started once, run by the clock.
const TURNING = new Set();
function turnOf(c) { const p = c.turnAt == null ? 1 : Math.min(1, (performance.now() - c.turnAt) / 1000 / STAGE_CHANGE.seconds);
  return c.close ? { near: riseHeight(p), mid: 1 - smooth(p, 0, 1), p } : { near: 1 - smooth(p, 0, 1), mid: riseHeight(p), p }; }
const show = (c, close) => { if (c.close === close) return; c.close = close; c.turnAt = performance.now(); TURNING.add(c); if (c.near) c.near.visible = true;
  for (const t of c.things) { t.hidden = close; t.cell = c; if (t.im) t.im.userData.dirty = true; } invalidateShadows(); };
// each frame: the squares on the move
function turning() { for (const c of TURNING) { const m = turnOf(c);
    // (fix round 12-13: the first round set the close group's scale.y to the rise, 0 … 1.1; but the group's own scale
    // is the map's metre, some .0097 (measured on the page), so its trees stood a hundred times their height, pink
    // columns over Nagaoka with shadows across the plain, for as long as the square was close. The scale is the
    // library's and is left alone: the trees are lowered whole into the ground and come up out of it.)
    if (c.near) { c.near.position.y = SURF - (1 - Math.min(1, m.near)) * (c.tall ??= Math.max(...c.things.map(t => t.h)) * unit * 1.2); c.near.visible = c.close || m.p < 1; }
    for (const t of c.things) if (t.im) t.im.userData.dirty = true;
    if (m.p >= 1) TURNING.delete(c); else nowMoving('entry', m.p); }
  if (TURNING.size) invalidateShadows(); }
let building = false;
// where a square's things of this season change form: the nearest of their rows' own (season-things.js near.swap)
const swapOf = c => (c.swaps ||= {})[S.season] ??= c.things.reduce((m, t) => t.row.season === S.season ? Math.min(m, t.row.near?.swap ?? T.near.swap) : m, T.near.swap);
function updateNear(dist) {
  const tx = controls.target.x, tz = controls.target.z, N = T.near, reach = Math.max(1.2, dist * N.reach);
  let live = 0, want = null, farthest = null; const turning = [];
  for (const c of SEASON_THINGS_PLACED.cells.values()) { const d = Math.hypot(c.x - tx, c.z - tz), swap = swapOf(c), near = dist < swap * 1.25, inside = near && d < reach;
    const kinds = c.things.some(t => t.row.season === S.season);
    if (c.near) { live++; if ((!inside || !kinds) && (!farthest || d > farthest.d)) farthest = { c, d, near }; }
    if (inside && kinds && !c.pending && (!c.near || c.season !== S.season) && (!want || d < want.d)) want = { c, d };
    const close = !!c.near && c.season === S.season && inside && dist < swap;
    if (close && !c.close) turning.push({ c, d }); else show(c, close); }
  // the squares that turn to their close form show `N.reveal` a frame, the nearest first (each new batch is built for
  // the screen in the frame it first draws; a frame of all of them held the map, r2 12-12)
  turning.sort((a, b) => a.d - b.d); for (const { c } of turning.slice(0, N.reveal ?? turning.length)) show(c, true);
  if (farthest && (live > N.live || !farthest.near || farthest.c.season !== S.season)) { show(farthest.c, false); drop(farthest.c); }
  if (want && !building && (live < N.live || want.c.near)) { const c = want.c, season = S.season; building = c.pending = true;
    setTimeout(() => { const t0 = performance.now();
      try { const stems = c.things.filter(t => t.row.season === season).map(t => ({ x: (t.x - c.x) / unit, z: (t.z - c.z) / unit, h: t.h, kind: t.row.grove }));
        const g = steady(fineGrove(stems, unit, { season, wind: WIND, seed: 13, heightAt: (x, z) => heightAtXZ(c.x + x, c.z + z) }));
        g.position.set(c.x, SURF, c.z); g.name = 'season-things'; g.visible = false; drop(c); scene.add(g); c.near = g; c.season = season; c.close = false;
        SEASON_THINGS_PLACED.near.built++; SEASON_THINGS_PLACED.near.ms += performance.now() - t0;
      } catch (e) { console.error('season things', e); } building = c.pending = false; }, 0); }
}

// ---- a field (kind 'field'): the library's own field close up; from afar its rows as plain strips ----
// The strips stand on the rows the library's field is planted on (rowsOf), `cover` of a row's pitch wide and a plant
// tall: their tops the flowers' colour, their sides the leaves'. In spring and autumn they are `low` of that and the
// seedlings' and the stubble's colours; under snow they are gone. The colours are the library's own (look.js), with the
// map's gain, as the near model is drawn.
const FIELD_SEED = 17;
function fields() { const k = MAP_GAIN * TREE_GAIN, A = LOOK.albedo, lin = c => c.map(v => v * k), mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (const f of SEASON_THINGS_PLACED.fields) { const R = f.row, Pl = R.plant, M = R.mid, y0 = heightAtXZ(f.x, f.z), H = Pl.height * unit * .95, w = Pl.row * unit * M.cover / 2;
    f.metres = f.beds.map(q => q.map(([x, z]) => [(x - f.x) / unit, (z - f.z) / unit])); f.span = Math.max(...f.beds.flat().map(([x, z]) => Math.hypot(x - f.x, z - f.z))) * 2; f.plants = 0;
    // (r2 12-12) the field's own size: the side of a square of its beds' area (the span above is the scattered beds'
    // reach: at 上堰潟 twelve small plots .77 across hold .11 of ground, and grown by the span the field stayed some 20 px)
    f.size = Math.sqrt(f.beds.reduce((t, q) => t + Math.abs(q.reduce((a, c, i) => a + c[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * c[1], 0)) / 2, 0));
    const top = { at: [], up: [] }, side = { at: [], up: [] }, quad = (o, a, b, c, d) => { for (const v of [a, b, c, a, c, d]) { o.at.push(v[0], v[1], v[2]); o.up.push(v[3]); } };
    for (const q of f.metres) for (const { a, b } of rowsOf(q, Pl.row)) { const ax = a[0] * unit, az = a[1] * unit, bx = b[0] * unit, bz = b[1] * unit, l = Math.hypot(bx - ax, bz - az); if (l < 1e-6) continue;
      const n = Math.max(1, Math.ceil(l / (3 * unit))), nx = -(bz - az) / l * w, nz = (bx - ax) / l * w; f.plants += Math.max(1, Math.floor(l / unit / Pl.along));
      // (a strip follows the ground under it, a piece every three metres)
      const at = (i, s, up) => { const x = ax + (bx - ax) * i / n + nx * s, z = az + (bz - az) * i / n + nz * s; return [x, heightAtXZ(f.x + x, f.z + z) - y0 + PADDY_BASIN.floor, z, up]; };
      for (let i = 0; i < n; i++) { quad(top, at(i, -1, 1), at(i, 1, 1), at(i + 1, 1, 1), at(i + 1, -1, 1));
        quad(side, at(i, -1, 0), at(i, -1, 1), at(i + 1, -1, 1), at(i + 1, -1, 0)); quad(side, at(i + 1, 1, 0), at(i + 1, 1, 1), at(i, 1, 1), at(i, 1, 0)); }
      quad(side, at(0, 1, 0), at(0, 1, 1), at(0, -1, 1), at(0, -1, 0)); quad(side, at(n, -1, 0), at(n, -1, 1), at(n, 1, 1), at(n, 1, 0)); }
    const group = new THREE.Group(); group.name = 'season-field:' + R.id; group.position.set(f.x, SURF + y0, f.z); f.parts = [];
    for (const o of [top, side]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.at.slice(), 3));
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true, side: THREE.DoubleSide })); m.receiveShadow = true; m.userData.tier = 'always'; m.userData.shrink = false; group.add(m); f.parts.push({ mesh: m, at: o.at, up: o.up }); }
    // [spring, summer, autumn]: the tops (seedlings, the heads among their leaves, stubble) and the sides
    const leaf = lin(mixc(A.leaf, A.leafPale, .5).map(v => v * 1.35));
    f.colours = { top: [leaf, mixc(lin(A.sunflowerRay), leaf, M.leaf ?? .12).map(v => v * M.top), lin(A.stubble)], side: [leaf.map(v => v * .8), leaf.map(v => v * .75), lin(A.stubble).map(v => v * .7)] };
    f.H = H; f.tall = -1; f.group = group; group.visible = false; scene.add(group); SEASON_THINGS_PLACED.counts[R.id] = (SEASON_THINGS_PLACED.counts[R.id] || 0) + f.plants; }
}
// Keep the already-built flower field across a short zoom reversal. This
// margin is for retention only: it never builds or displays a distant field.
// At most one of the two widely separated sites is inside this envelope.
function retainField(f, season, dist, offset, swap, reach) {
  return f.season === season && season !== 'winter' && dist < swap * 1.5 &&
    offset < Math.max(1.2, swap * 1.25 * reach);
}

// First projection would otherwise walk hundreds of thousands of vertices
// via BufferAttribute accessors. Same AABB centre and farthest-point radius
// as Three, on the finished local positions, before the first visible frame.
function prepareFieldSphere(g) {
  const p = g.attributes.position;
  if (g.boundingSphere || !p?.count || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute ||
      !(p.array instanceof Float32Array) || g.morphAttributes.position?.length) return;
  const a = p.array;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    x0 = Math.min(x0,a[i]); y0 = Math.min(y0,a[i+1]); z0 = Math.min(z0,a[i+2]);
    x1 = Math.max(x1,a[i]); y1 = Math.max(y1,a[i+1]); z1 = Math.max(z1,a[i+2]);
  }
  const centre = new THREE.Vector3((x0+x1)*.5,(y0+y1)*.5,(z0+z1)*.5);
  let radiusSq = 0;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]-centre.x, y = a[i+1]-centre.y, z = a[i+2]-centre.z;
    radiusSq = Math.max(radiusSq,x*x+y*y+z*z);
  }
  g.boundingSphere = new THREE.Sphere(centre,Math.sqrt(radiusSq));
}
const dropField = f => { if (!f.near) return; f.near.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } }); scene.remove(f.near); f.near = null; };
function updateFields(dist) {
  const w = landWeights, live = w[0] + w[1] + w[2], tx = controls.target.x, tz = controls.target.z, N = T.near, focal = innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  for (const f of SEASON_THINGS_PLACED.fields) { const R = f.row, M = R.mid, swap = R.near?.swap ?? N.swap;
    // close up: the library's field, in this season's form (none under snow)
    const offset = Math.hypot(f.x - tx, f.z - tz);
    const inside = dist < swap * 1.25 && offset < Math.max(1.2, dist * N.reach) && S.season !== 'winter';
    if (f.near && !f.pending && !retainField(f, S.season, dist, offset, swap, N.reach)) dropField(f);
    if (inside && !f.near && !f.pending && !building) { const season = S.season; building = f.pending = true;
      setTimeout(() => { const t0 = performance.now();
        try { const o = steady(buildAsset(R.asset, { ...R.plant, beds: f.metres }, makeContext({ seed: FIELD_SEED, unit, wind: WIND, season, heightAt: (x, z) => heightAtXZ(f.x + x, f.z + z) + PADDY_BASIN.floor, gain: { value: MAP_GAIN * TREE_GAIN } })).object);
          prepareFieldSphere(o.geometry);
          o.position.set(f.x, SURF, f.z); o.name = 'season-things'; o.visible = false; scene.add(o); f.near = o; f.season = season; f.triangles = o.geometry.attributes.position.count / 3;
          SEASON_THINGS_PLACED.near.built++; SEASON_THINGS_PLACED.near.ms += performance.now() - t0;
        } catch (e) { console.error('season things', e); } building = f.pending = false; }, 0); }
    const close = !!f.near && f.season === S.season && inside && dist < swap, far = !close && live > .02 && dist < M.within;
    if (f.near && f.near.visible !== close) { f.near.visible = close; invalidateShadows(); }
    f.group.visible = far; if (!far) continue;
    // from afar: as tall as the season has it, in the season's colours, and grown so the field stays M.pixels across
    const tall = w[0] * M.low.spring + w[1] + w[2] * M.low.autumn;
    if (Math.abs(tall - f.tall) > .004) { f.tall = tall;
      for (const p of f.parts) { const a = p.mesh.geometry.attributes.position; for (let i = 0; i < p.up.length; i++) a.array[i * 3 + 1] = p.at[i * 3 + 1] + p.up[i] * f.H * tall; a.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); p.mesh.geometry.computeBoundingSphere(); } }
    for (const [p, table] of [[f.parts[0], f.colours.top], [f.parts[1], f.colours.side]]) p.mesh.material.color.setRGB(...[0, 1, 2].map(c => (table[0][c] * w[0] + table[1][c] * w[1] + table[2][c] * w[2]) / live));
    f.grow = clamp(M.pixels * dist / ((f.size ?? f.span) * focal), 1, M.grow); f.group.scale.setScalar(f.grow); }
}

export function buildSeasonThings() {
  if (!T.on) return;
  const t0 = performance.now();
  unit = place(); mid(); if(!ART.model) cells(); fields();
  console.info('season things:', JSON.stringify(SEASON_THINGS_PLACED.counts), SEASON_THINGS_PLACED.cells.size, 'squares,', Math.round(performance.now() - t0), 'ms; turned down:', JSON.stringify(SEASON_THINGS_PLACED.why));
}
export function updateSeasonThings(dist) {
  if (!SEASON_THINGS_PLACED.things.length && !SEASON_THINGS_PLACED.fields.length) return;
  updateNear(dist); turning(); updateMid(dist); updateFields(dist);
}
