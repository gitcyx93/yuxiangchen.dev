import { nearSurfaceNodes } from './map-surface-nodes.js';
// The ground's own surface close up, one square of near-ground.js at a time. From afar a town is plots on one flat
// colour; close up that reads as every house on its own coaster with nothing between. Here the ground between is made:
//   · lots: the ground rises to each plot's top and falls away over a few metres, so the plot's step is buried and
//     neighbouring plots stand on one piece of ground, in the yard's colour (gravel, packed earth, moss);
//   · roads: a worn verge of earth and gravel of uneven width beside every road, kerb stones along it where houses
//     stand, with a gap at each house's way in;
//   · ways in: from each plot's street side to the nearest road a trodden path, with stepping stones (飛び石) to a home;
//   · open ground: patches of bare earth, of shade and of dry grass a few metres across, pebbles on the bare ground
//     and small flowers in the grass.
// It is drawn over the map's ground (ground.js stays as it is) and fades in with the close-up grass. `survey` answers
// what is where (near-ground.js asks it where grass may stand and how high the ground is); `meshes` draws it.
import * as THREE from 'three';
import { SURF, lonOf, latOf } from './scene.js';
import { heightAtXZ } from './relief.js';
import { HOUSES_DRAWN, HOUSE_FOOTPRINTS } from './houses.js';
import { HOUSE_MODELS } from './house-models.js';
import { PARCELS } from './fields.js';
import { getRoadPaths, getLanePaths } from './roads.js';
import { VILLAGE_PLAN } from './settle.js';
import { nearRiver, railDistance, onLand, landAt } from './world.js';
import { seasonUniforms, SEASON_GLSL } from './season-blend.js';
import { NIGHT_POOL_UNIFORMS } from './ground.js';
import { smooth } from './scale-law.js';
import { FURUMACHI_ON, inFurumachi } from './furumachi.js';

const query = new URLSearchParams(globalThis.location?.search || '');
export const NEAR_SURFACE = Object.freeze({
  on: query.get('surface') !== 'off',   // ?surface=off: the close-up ground as it was (grass only)
  props: query.get('surface') !== 'plain', // ?surface=plain: no kerbs, stones, pebbles or flowers
  step: .005,                            // the surface's mesh, map units
  lift: .0012,                           // above the map's ground
  lot: { flat: .003, reach: .03, under: .0012 }, // the ground is at the plot's top (less `under`) this near its edge, back down at `reach`
  verge: [.006, .018],                   // the worn verge beside a road: its width wanders between these
  path: { reach: .13, half: .0045, soft: .011, stone: .0085 }, // a way in: how far a road may be, its half width, where it ends, a stone every …
  kerb: { near: .08, block: .013, gap: .0012, wide: .003, high: .002, out: 1.12 }, // kerb stones where a plot is this near the road's edge
  water: .012, rail: .03
});
const N = NEAR_SURFACE;
// where the surface lies (world.js landAt): villages, towns, farmland and the cities' middles; grass only outside the last
const SURFACED = new Set(['h', 'v', 'r', 'a', 'o', 'H']), GRASSY = new Set(['h', 'v', 'r', 'a', 'o']);
// broad soft patches, the same everywhere on the map (near-ground.js: where the grass is thick, tall, a little yellow)
export const wave = (x, z) => .5 + .25 * (Math.sin(x * 37 + 2 * Math.sin(z * 23)) + Math.sin(z * 41 - 1.7 * Math.sin(x * 19 + 1)));
// smooth noise, 0 … 1, the same everywhere on the map
const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, z) { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; }
const patches = (x, z, f, o) => .65 * noise(x * f + o, z * f - o) + .35 * noise(x * f * 2.7 - o, z * f * 2.7 + o);

// ---------- a house's plot, from its model: the low step it stands on (house-models.js ground()) ----------
const SKIRT_TOP = .0067, SKIRT = .008; // the shaded step under a plot: its top above the house's base, how far it stands out
const plots = new Map();
function plotOf(type) {
  if (plots.has(type)) return plots.get(type);
  const g = HOUSE_MODELS[type]?.body, f = HOUSE_FOOTPRINTS[type]; let plot = null;
  if (g && f) {
    const p = g.attributes.position, index = g.index, n = index ? index.count : p.count, at = i => index ? index.getX(i) : i;
    // the box that goes down under the ground is the plot and its skirt; the widest level face above the skirt is the plot's top
    let x0 = 9, x1 = -9, z0 = 9, z1 = -9; const levels = new Map();
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -.004) { x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)); }
    for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2), y = p.getY(a);
      if (y < SKIRT_TOP + .0005 || y > .014 || Math.abs(p.getY(b) - y) > 1e-5 || Math.abs(p.getY(c) - y) > 1e-5) continue;
      const area = Math.abs((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))) / 2, k = Math.round(y * 1e4);
      levels.set(k, (levels.get(k) || 0) + area); }
    let top = 0, most = 0; for (const [k, area] of levels) if (area > most) { most = area; top = k / 1e4; }
    if (x1 > x0 && most > f.halfWidth * f.halfDepth * 2) plot = { w: (x1 - x0) / 2 - SKIRT, d: (z1 - z0) / 2 - SKIRT, ox: (x0 + x1) / 2, oz: (z0 + z1) / 2, top };
    else plot = { w: f.halfWidth, d: f.halfDepth, ox: 0, oz: 0, top: .003 }; // no plot of its own: a low apron round the walls
  }
  plots.set(type, plot); return plot;
}
// the yard round a plot: gravel, packed earth, or moss and weeds
const col = hex => new THREE.Color(hex);
// (a Japanese yard is packed earth and gravel, not lawn: user review, round 5)
const YARDS = [col(0xd0cab6), col(0xbfae8c), col(0xb5a07e), col(0xc6c1b3), col(0xc9b892)], YARD_BARE = [.85, .75, .7, .85, .7];
// a village plot (settle.js VILLAGE_PLAN): its whole ground, and a vegetable patch at the back of some, ridged rows
const SOIL = col(0x8a6a4c), SOIL_DARK = col(0x6e5440), CROP = col(0x6f9a4a);
const GREEN = col(0xa3c076), EARTH = col(0xa98f68), SHADE = col(0x4a5a2c), LIGHT = col(0xe6dc98), VERGE = col(0xb5a88c), PATH = col(0xcdbf9f), DRIVE = col(0xbdb6a6);
const HOMES = new Set(['rural', 'residential', 'mixed', 'storage']); // (house-footprints.js roles) stepping stones lead to these; a drive to the rest

const dSeg = (x, z, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - ax - ex * t, z - az - ez * t); };
const side = (a, b, x, z) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);

// What is where in one square (x0, z0, size) of the map.
export function survey(x0, z0, size, r) {
  const HASH = .1, cells = new Map(), key = (x, z) => Math.floor(x / HASH) + ',' + Math.floor(z / HASH);
  const add = (xa, za, xb, zb, thing) => { for (let i = Math.floor(xa / HASH); i <= Math.floor(xb / HASH); i++) for (let j = Math.floor(za / HASH); j <= Math.floor(zb / HASH); j++) { const k = i + ',' + j; (cells.get(k) || cells.set(k, []).get(k)).push(thing); } };
  const cx = x0 + size / 2, cz = z0 + size / 2, inSite = (x, z, pad = 0) => Math.abs(x - cx) < size / 2 + pad && Math.abs(z - cz) < size / 2 + pad;
  const lots = [], roads = [], paths = [];
  for (const it of HOUSES_DRAWN) { if (!inSite(it.x, it.z, .3)) continue; const p = plotOf(it.type); if (!p) continue;
    const k = it.s || 1, f = HOUSE_FOOTPRINTS[it.type], lot = { lot: true, x: it.x, z: it.z, c: Math.cos(it.a || 0), s: Math.sin(it.a || 0), w: p.w * k, d: p.d * k, ox: p.ox * k, oz: p.oz * k,
      top: SURF + (it.y ?? 0) + p.top * k - N.lot.under, tone: Math.floor(hash(Math.round(it.x * 1e4), Math.round(it.z * 1e4)) * YARDS.length), home: HOMES.has(f.role) && it.type !== 'plot' && it.type !== 'yard' };
    const reach = Math.hypot(lot.w, lot.d) + Math.hypot(lot.ox, lot.oz) + N.lot.reach + .01; lots.push(lot); add(it.x - reach, it.z - reach, it.x + reach, it.z + reach, lot); }
  let routeId = 0;
  for (const route of [...getRoadPaths(), ...getLanePaths()]) { routeId++; for (let i = 1; i < route.points.length; i++) { const a = route.points[i - 1], b = route.points[i]; if (a.structure === 'tunnel' || (!inSite(a.x, a.z, .35) && !inSite(b.x, b.z, .35))) continue;
    const h = Math.max(a.halfWidth ?? route.halfWidth, b.halfWidth ?? route.halfWidth), pad = h + N.verge[1] + .005, seg = { road: true, a, b, ax: a.x, az: a.z, bx: b.x, bz: b.z, h, route: routeId, kind: route.kind, bridge: a.structure === 'bridge' };
    roads.push(seg); add(Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad, seg); } }
  for (const plot of VILLAGE_PLAN.plots) { const [a, , c] = plot.poly, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2; if (!inSite(mx, mz, .3)) continue;
    const xs = plot.poly.map(p => p[0]), zs = plot.poly.map(p => p[1]), h = hash(Math.round(mx * 1e4), Math.round(mz * 1e4));
    add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), { yardOf: plot, tone: Math.floor(h * YARDS.length), veg: h * 7 % 1 < .55 ? (h * 13 % 1 < .5 ? -1 : 1) : 0 }); }
  for (const { q } of PARCELS) { if (!inSite(q[0][0], q[0][1], .6)) continue; add(Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1])), { q }); }
  const lotAt = (o, x, z) => { const dx = x - o.x, dz = z - o.z, qx = Math.abs(dx * o.c - dz * o.s - o.ox) - o.w, qz = Math.abs(dx * o.s + dz * o.c - o.oz) - o.d; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); };
  // at (x, z): road — how far from the nearest road's edge; plot — from the nearest plot's edge (below 0 on it);
  // field — in a block of paddies; path — from the middle of the nearest way in; and, when the ground's height there is
  // given, rise — how far the lots lift it, yard / bare — the yard's colour and how bare it is
  const out = { road: 9, plot: 9, field: false, path: 9, drive: false, rise: 0, yard: new THREE.Color(), bare: 0, own: 0, inPlot: null, veg: 0 };
  function at(x, z, ground, skipRoute = 0) {
    out.road = out.plot = out.path = 9; out.field = out.drive = false; out.rise = out.bare = 0; out.own = 9; out.inPlot = null; out.veg = 0; let weight = 0, yr = 0, yg = 0, yb = 0;
    for (const o of cells.get(key(x, z)) || []) {
      if (o.yardOf) { if (!out.inPlot) { const P = o.yardOf.poly, s4 = [0, 1, 2, 3].map(i => side(P[i], P[(i + 1) % 4], x, z));
          if (s4.every(v => v >= 0) || s4.every(v => v <= 0)) { out.inPlot = o;
            // where in the plot: u across (0 … 1 from the front-left corner), v from the front (0) to the back (1)
            if (o.veg) { const [a, b, , d] = P, ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - a[0], vz = d[1] - a[1], lu = ux * ux + uz * uz, lv = vx * vx + vz * vz;
              const u = ((x - a[0]) * ux + (z - a[1]) * uz) / lu, v = ((x - a[0]) * vx + (z - a[1]) * vz) / lv, uu = o.veg > 0 ? u : 1 - u;
              if (v > .72 && v < .97 && uu > .04 && uu < .42) out.veg = .5 + .5 * Math.sin(v * Math.sqrt(lv) * 2 * Math.PI / .0065); } } }
        continue; }
      if (o.q) { if (!out.field) { const s = [0, 1, 2, 3].map(i => side(o.q[i], o.q[(i + 1) % 4], x, z)); out.field = s.every(v => v >= 0) || s.every(v => v <= 0); } continue; }
      if (o.lot) { const d = lotAt(o, x, z); if (d < out.plot) out.plot = d;
        if (ground !== undefined && d < N.lot.reach) { const fall = 1 - smooth(d, N.lot.flat, N.lot.reach - .002), c = YARDS[o.tone]; out.rise = Math.max(out.rise, (o.top - ground) * fall); weight += fall; yr += c.r * fall; yg += c.g * fall; yb += c.b * fall; out.bare += YARD_BARE[o.tone] * fall; }
        continue; }
      if (o.road) { const d = dSeg(x, z, o.ax, o.az, o.bx, o.bz) - o.h; if (o.route === skipRoute) { if (d < out.own) out.own = d; } else if (d < out.road) out.road = d; continue; }
      if (o.path) { for (let i = 1; i < o.points.length; i++) { const d = dSeg(x, z, o.points[i - 1][0], o.points[i - 1][1], o.points[i][0], o.points[i][1]); if (d < out.path) { out.path = d; out.drive = o.drive; } } }
    }
    if (weight) { out.yard.setRGB(yr / weight, yg / weight, yb / weight); out.bare /= weight; }
    return out;
  }
  // each plot's way in: from the middle of the side nearest a road (its street side when that will do) to that road's edge
  for (const lot of lots) { if (!inSite(lot.x, lot.z, .2)) continue; let best = null;
    for (const [lx, lz, front] of [[0, 1, 1], [1, 0, 0], [-1, 0, 0], [0, -1, 0]]) {
      const px = lot.ox + lx * lot.w, pz = lot.oz + lz * lot.d, fx = lot.x + px * lot.c + pz * lot.s, fz = lot.z - px * lot.s + pz * lot.c, ox = lx * lot.c + lz * lot.s, oz = -lx * lot.s + lz * lot.c;
      for (let i = Math.floor((fx - N.path.reach) / HASH); i <= Math.floor((fx + N.path.reach) / HASH); i++) for (let j = Math.floor((fz - N.path.reach) / HASH); j <= Math.floor((fz + N.path.reach) / HASH); j++) for (const o of cells.get(i + ',' + j) || []) {
        if (!o.road || o.bridge || o.kind === 'expressway') continue;
        const ex = o.bx - o.ax, ez = o.bz - o.az, t = Math.max(0, Math.min(1, ((fx - o.ax) * ex + (fz - o.az) * ez) / (ex * ex + ez * ez || 1))), qx = o.ax + ex * t, qz = o.az + ez * t, L = Math.hypot(qx - fx, qz - fz), d = L - o.h;
        if (d > N.path.reach || d < .001 || (qx - fx) * ox + (qz - fz) * oz < L * .35) continue; // (the road must lie out from that side)
        const cost = d + (front ? 0 : .035); if (!best || cost < best.cost) best = { cost, fx, fz, ox, oz, ex: qx - (qx - fx) / L * o.h * .98, ez: qz - (qz - fz) / L * o.h * .98, d };
      } }
    if (!best) continue;
    // a slight bend: out from the plot first, then to the road
    const { fx, fz, ex, ez, ox, oz, d } = best, mx = fx + ox * d * .5, mz = fz + oz * d * .5, points = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; points.push([a * fx + b * mx + c * ex, a * fz + b * mz + c * ez]); }
    // (not across another plot or a paddy)
    if (points.some(([x, z], i) => { if (!i) return false; const o = at(x, z); return o.field || o.plot < -.002; })) continue;
    paths.push({ path: true, points, drive: !lot.home, lot });
  }
  for (const p of paths) add(Math.min(...p.points.map(q => q[0])) - N.path.soft, Math.min(...p.points.map(q => q[1])) - N.path.soft, Math.max(...p.points.map(q => q[0])) + N.path.soft, Math.max(...p.points.map(q => q[1])) + N.path.soft, p);

  // ---------- the surface's mesh: a grid over the square, its height, colour and how much of it there is ----------
  const n = Math.round(size / N.step), n1 = n + 1, count = n1 * n1, height = new Float32Array(count), colour = new Float32Array(count * 4), bare = new Float32Array(count), flag = new Uint8Array(count), tint = new Float32Array(count);
  const c = new THREE.Color(); let alpha = 0;
  const over = (b, t) => { if (t <= 0) return; const a = t + alpha * (1 - t); c.setRGB((b.r * t + c.r * alpha * (1 - t)) / a, (b.g * t + c.g * alpha * (1 - t)) / a, (b.b * t + c.b * alpha * (1 - t)) / a); alpha = a; };
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
    const x = x0 + i * N.step, z = z0 + j * N.step, k = j * n1 + i, ground = SURF + heightAtXZ(x, z); height[k] = ground + N.lift;
    // (the land-use grid is 1 km squares: the edge wanders a little, so it is not a staircase)
    const wx = x + .16 * (wave(z * 2.3, x * 1.7) - .5), wz = z + .16 * (wave(x * 2.1 + 3, z * 1.9) - .5), lon = lonOf(wx), lat = latOf(wz), land = onLand(lon, lat) ? landAt(lon, lat) : '.';
    if (!SURFACED.has(land) || nearRiver(x, z, N.water) || railDistance(x, z) < N.rail) continue;
    if (FURUMACHI_ON && inFurumachi(x, z, -.008)) continue; // (古町: the piece-built scene lays its own ground, city-block.js)
    const o = at(x, z, ground); if (o.field) continue;
    flag[k] = GRASSY.has(land) ? 3 : 1; // (3: the lawn's land; 1: a city's middle, grass only in the yards and here and there) if (!N.on) continue;
    alpha = 0; c.setRGB(0, 0, 0); let b = 0;
    // open ground: bare earth, shade, dry grass, each a few metres across
    const earth = smooth(patches(x, z, 55, 3.1), .64, .8), shade = smooth(patches(x, z, 38, 17.7), .58, .8), light = smooth(patches(x, z, 31, 41.3), .6, .82);
    over(GREEN, smooth(patches(x, z, 24, 77.7), .34, .6) * (land === 'H' ? .6 : .3)); over(SHADE, shade * .26); over(LIGHT, light * .2); over(EARTH, earth * .6); b = earth * .85; tint[k] = light - shade;
    // beside a road: a worn verge whose width wanders
    if (o.road < N.verge[1]) { const w = N.verge[0] + (N.verge[1] - N.verge[0]) * noise(x * 140, z * 140), t = 1 - smooth(o.road, w * .35, w); over(VERGE, t * .9); b = Math.max(b, t); }
    // round a plot: the yard, up to the plot's top; a little darker against the plot's edge
    if (o.rise > 0 || o.plot < N.lot.reach) { const t = Math.min(1, (1 - smooth(o.plot, .006, N.lot.reach)) * 1.6), edge = 1 - .16 * (1 - smooth(o.plot, 0, .007));
      c.setRGB(c.r, c.g, c.b); const yard = o.yard; over({ r: yard.r * edge, g: yard.g * edge, b: yard.b * edge }, t); b = b * (1 - t) + o.bare * t;
      height[k] += Math.max(0, o.rise) * smooth(o.road, .0005, .012); }
    // a village plot: its yard over all of it, earth and gravel; the vegetable patch's ridged rows at the back
    if (o.inPlot) { const yard = YARDS[o.inPlot.tone]; over(yard, .93); b = Math.max(b, .92);
      if (o.veg > 0) { const ridge = o.veg; c.copy(SOIL_DARK).lerp(SOIL, ridge); if (ridge > .72) c.lerp(CROP, .75); alpha = 1; b = 1; } }
    // a way in
    if (o.path < N.path.soft) { const half = N.path.half * (o.drive ? 1.8 : 1), t = 1 - smooth(o.path, half * .7, half + (N.path.soft - N.path.half)); over(o.drive ? DRIVE : PATH, t * .92); b = Math.max(b, t); }
    colour[k * 4] = c.r; colour[k * 4 + 1] = c.g; colour[k * 4 + 2] = c.b; colour[k * 4 + 3] = alpha; bare[k] = b;
  }
  const idx = (x, z) => Math.max(0, Math.min(n, Math.round((z - z0) / N.step))) * n1 + Math.max(0, Math.min(n, Math.round((x - x0) / N.step)));
  // the surface's height at any place in the square
  const heightOn = (x, z) => { const u = Math.max(0, Math.min(n - 1e-6, (x - x0) / N.step)), v = Math.max(0, Math.min(n - 1e-6, (z - z0) / N.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n1 + i;
    return (height[k] * (1 - a) + height[k + 1] * a) * (1 - b) + (height[k + n1] * (1 - a) + height[k + n1 + 1] * a) * b; };

  function meshes() {
    const made = []; if (!N.on) return made;
    // the surface
    const index = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * n1 + i, b = a + 1, d = a + n1, e = d + 1;
      if (colour[a * 4 + 3] + colour[b * 4 + 3] + colour[d * 4 + 3] + colour[e * 4 + 3] <= 0) continue; index.push(a, d, b, b, d, e); }
    if (index.length) { const g = new THREE.BufferGeometry(), position = new Float32Array(count * 3);
      for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) { const k = j * n1 + i; position[k * 3] = x0 + i * N.step; position[k * 3 + 1] = height[k]; position[k * 3 + 2] = z0 + j * N.step; }
      g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('color', new THREE.BufferAttribute(colour, 4)); g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, MATERIALS.surface); mesh.name = 'near-surface'; mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = 1.5; made.push(mesh); }
    if (!N.props) return made;
    // kerb stones along a road where a plot stands near it, left open at the ways in and where another road joins
    const kerbs = [], K = N.kerb;
    for (const seg of roads) { if (seg.bridge || seg.kind === 'expressway' || seg.kind === 'lane') continue; const { a, b } = seg, L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 1e-6) continue; const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L;
      for (let s = a.s === undefined ? 0 : Math.ceil(a.s / K.block) * K.block - a.s; s < L; s += K.block) { const t = s / L, mx = a.x + (b.x - a.x) * t, mz = a.z + (b.z - a.z) * t, h = (a.halfWidth ?? seg.h) + ((b.halfWidth ?? seg.h) - (a.halfWidth ?? seg.h)) * t;
        if (!inSite(mx, mz)) continue;
        for (const sd of [-1, 1]) { const nx = -tz * sd, nz = tx * sd, off = h * K.out + K.wide / 2, x = mx + nx * off, z = mz + nz * off;
          const o = at(x, z, undefined, seg.route); if (o.road < .004 || o.own < -.001 || o.path < N.path.half * (o.drive ? 2.2 : 1.5) || o.field) continue;
          if (at(x + nx * K.near * .5, z + nz * K.near * .5).plot > K.near * .5) continue;
          const y = a.y + (b.y - a.y) * t + ((a.crossSlope || 0) + ((b.crossSlope || 0) - (a.crossSlope || 0)) * t) * off * sd;
          kerbs.push({ x, y: Math.max(y, heightOn(x, z)), z, turn: Math.atan2(tx, tz), tone: .9 + .16 * r() }); } } }
    if (kerbs.length) { const g = new THREE.BoxGeometry(K.wide, K.high + .006, K.block - K.gap).translate(0, (K.high - .006) / 2, 0); made.push(instances('near-kerb', g, MATERIALS.stone, kerbs, t => [1, 1, 1], t => [t.tone, t.tone, t.tone * .97])); }
    // stepping stones to a home's plot
    const stones = [];
    for (const p of paths) { if (p.drive) continue; let carry = N.path.stone * .6, flip = 1;
      for (let i = 1; i < p.points.length; i++) { const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i], L = Math.hypot(bx - ax, bz - az);
        while (carry < L) { const t = carry / L, wob = .0011 * (flip = -flip) + .0006 * (r() - .5), x = ax + (bx - ax) * t - (bz - az) / L * wob, z = az + (bz - az) * t + (bx - ax) / L * wob; carry += N.path.stone * (.85 + .3 * r());
          if (inSite(x, z) && at(x, z).plot > .001) stones.push({ x, y: heightOn(x, z), z, turn: r() * 6.283, s: .85 + .4 * r(), tone: .82 + .2 * r() }); }
        carry -= L; } }
    if (stones.length) made.push(instances('near-stepping-stone', STONE, MATERIALS.stone, stones, t => [t.s, 1, t.s * (.8 + .3 * t.tone)], t => [t.tone, t.tone, t.tone * .96]));
    // pebbles on the bare ground, small flowers in the grass
    const pebbles = [], flowers = [], FLOWERS = [[1, 1, 1], [1, .86, .3], [.98, .7, .82], [.8, .76, 1]];
    for (let e = 0; e < 420; e++) { const x = x0 + r() * size, z = z0 + r() * size, k = idx(x, z), lot = r(); if (!flag[k]) continue;
      if (bare[k] > .45) { if (lot < .55) { const o = at(x, z); if (o.plot > .002 && o.road > .003 && o.path > N.path.half) pebbles.push({ x, y: heightOn(x, z), z, turn: r() * 6.283, s: .5 + 1.1 * r() * r(), tone: .7 + .3 * r() }); } continue; }
      if (flag[k] !== 3 || bare[k] > .15 || tint[k] < .1 || lot > .5) continue;
      const kind = FLOWERS[Math.floor(noise(x * 9, z * 9) * FLOWERS.length) % FLOWERS.length], m = 3 + Math.floor(r() * 5);
      for (let f = 0; f < m; f++) { const fx = x + (r() - .5) * .016, fz = z + (r() - .5) * .016, o = at(fx, fz); if (!inSite(fx, fz) || o.plot < .003 || o.road < .006 || o.path < N.path.soft) continue;
        flowers.push({ x: fx, y: heightOn(fx, fz) + .0028 + .0016 * r(), z: fz, turn: r() * 6.283, s: .8 + .5 * r(), tone: kind }); } }
    if (pebbles.length) made.push(instances('near-pebble', PEBBLE, MATERIALS.stone, pebbles, t => [t.s, t.s * .55, t.s * (.7 + .5 * t.tone)], t => [t.tone, t.tone * .98, t.tone * .93]));
    if (flowers.length) made.push(instances('near-flower', FLOWER, MATERIALS.flower, flowers, t => [t.s, t.s, t.s], t => t.tone));
    return made;
  }
  return { at, heightOn, flagAt: (x, z) => flag[idx(x, z)], bareAt: (x, z) => bare[idx(x, z)], meshes, lots: lots.length, paths: paths.length };
}

// ---------- what it is drawn with ----------
const STONE = new THREE.CylinderGeometry(.0027, .003, .0012, 7).translate(0, .0003, 0), PEBBLE = new THREE.IcosahedronGeometry(.0013, 0).translate(0, .0003, 0), FLOWER = new THREE.OctahedronGeometry(.0011, 0).scale(1, .55, 1);
function instances(name, geometry, material, list, scale, tone) {
  const g = new THREE.BufferGeometry(); for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]); if (geometry.index) g.setIndex(geometry.index);
  const im = new THREE.InstancedMesh(g, material, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), delay = new Float32Array(list.length);
  list.forEach((t, i) => { im.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), s.set(...scale(t)))); im.setColorAt(i, c.setRGB(...tone(t))); });
  g.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delay, 1)); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  im.name = name; im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); return im;
}
// In winter the snow lies over all of it: what stands up turns white, flowers are gone, and of the surface only the
// lots' raised ground stays (white), the rest is the map's own snow.
function seasoned(material, name, { surface = false, flower = false } = {}) {
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, seasonUniforms, surface ? NIGHT_POOL_UNIFORMS : {}); // (the lamps' light: map-surface-nodes.js lampPool)
    nearSurfaceNodes(sh,{surface,flower});
    sh.vertexShader = `varying vec3 vSurfaceAt;\n${flower ? SEASON_GLSL : ''}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 surfaceAt = vec4( position, 1. );
    #ifdef USE_INSTANCING
      surfaceAt = instanceMatrix * surfaceAt;
    #endif
    vSurfaceAt = ( modelMatrix * surfaceAt ).xyz;
    ${flower ? '#ifdef USE_INSTANCING\n transformed *= 1. - seasonAt( ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz ).w;\n#endif\n' : ''} }`);
    sh.fragmentShader = `varying vec3 vSurfaceAt;\n${SEASON_GLSL}
float surfaceHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float surfaceNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( surfaceHash( i ), surfaceHash( i + vec2( 1., 0. ) ), f.x ), mix( surfaceHash( i + vec2( 0., 1. ) ), surfaceHash( i + vec2( 1., 1. ) ), f.x ), f.y ); }
// the nearest grain of a scatter: how far its middle is, how far the next one's, a number of its own
vec3 surfaceGrain( vec2 p ) { vec2 i = floor( p ), f = fract( p ); float d1 = 9., d2 = 9., id = 0.;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), c = i + g; float d = length( g + vec2( surfaceHash( c ), surfaceHash( c + 19.19 ) ) - f );
    if ( d < d1 ) { d2 = d1; d1 = d; id = surfaceHash( c + 7.7 ); } else if ( d < d2 ) d2 = d; }
  return vec3( d1, d2 - d1, id ); }\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  { float snow = seasonAt( vSurfaceAt ).w;
    ${surface ? `float coarse = surfaceNoise( vSurfaceAt.xz * 170. ), fine = surfaceNoise( vSurfaceAt.xz * 620. ), there = vColor.a;
    // a ragged edge, and the grain of earth and gravel
    diffuseColor.a = clamp( there * 1.7 - .7 * ( 1. - coarse ), 0., 1. );
    diffuseColor.rgb *= .9 + .12 * coarse + .1 * ( fine - .5 );
    // what the ground is made of, read off its colour: grey is loose gravel (every pebble its own grey, dark between),
    // tan is trodden earth (damp patches, a stone trodden flush here and there), green is turf (blades' speckle).
    // Each grain fades out as it gets smaller than a pixel, so from far off the ground is as it was.
    { vec2 gp = vSurfaceAt.xz; vec3 gc = diffuseColor.rgb; float hi = max( gc.r, max( gc.g, gc.b ) ), lo = min( gc.r, min( gc.g, gc.b ) );
      float px = max( fwidth( gp.x ), fwidth( gp.y ) ), turf = smoothstep( .0, .05, gc.g - gc.r ), patchy = surfaceNoise( gp * 55. + 3. );
      float gravel = ( 1. - smoothstep( .2, .34, ( hi - lo ) / max( hi, .001 ) + ( patchy - .5 ) * .16 + ( coarse - .5 ) * .1 ) ) * ( 1. - turf );
      float seen = 1. - smoothstep( .22, .6, px * 1150. ), seenBig = 1. - smoothstep( .22, .6, px * 430. );
      vec3 peb = surfaceGrain( gp * 1150. ), big = surfaceGrain( gp * 430. + 5. );
      vec3 pebbled = gc * mix( .6, 1.22, peb.z ) * mix( vec3( 1. ), vec3( 1.08, 1., .9 ), step( .8, surfaceHash( vec2( peb.z * 91., 3. ) ) ) ) * mix( .52, 1.06, smoothstep( 0., .16, peb.y ) );
      // (from a little further off the same gravel in coarser stones: the map draws things large)
      vec3 cob = surfaceGrain( gp * 440. + 9. ); float seenCob = 1. - smoothstep( .22, .6, px * 440. );
      vec3 cobbled = gc * mix( .74, 1.16, cob.z ) * mix( .7, 1.04, smoothstep( 0., .13, cob.y ) );
      gc = mix( gc, mix( mix( gc * .95, cobbled, seenCob ), pebbled, seen ), gravel );
      float earth = ( 1. - gravel ) * ( 1. - turf );
      gc *= 1. - earth * ( .2 * smoothstep( .45, .8, surfaceNoise( gp * 95. - 7. ) ) * ( 1. - smoothstep( .3, .8, px * 95. ) ) + ( surfaceNoise( gp * 1700. ) - .5 ) * .14 * seen );                 // damp patches
      float flush = step( .88, big.z ) * ( 1. - smoothstep( .14, .22, big.x ) ) * seenBig * ( earth * .85 + gravel * .5 );
      gc = mix( gc, mix( gc, vec3( .5, .49, .46 ), .55 ) * mix( .72, 1.12, surfaceHash( vec2( big.z * 37., 1. ) ) ), flush * .85 );     // a stone trodden flush
      gc *= 1. - earth * .1 * ( 1. - smoothstep( .0, .05, big.y ) ) * step( big.z, .25 ) * seenBig;              // a scuff, a crack
      gc *= 1. + turf * ( surfaceNoise( gp * 1500. ) - .5 ) * .3 * seen;
      diffuseColor.rgb = mix( gc, diffuseColor.rgb, snow ); }
    diffuseColor.a *= mix( 1., smoothstep( .8, 1., there ), snow );` : ''}
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), snow * ${flower ? '0.' : '.96'} ); }`);
  };
  material.customProgramCacheKey = () => 'near-surface:' + name;
  return material;
}
const MATERIALS = {
  surface: seasoned(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, depthWrite: false }), 'surface', { surface: true }),
  stone: seasoned(new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: .95, flatShading: true }), 'stone'),
  flower: seasoned(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, flatShading: true }), 'flower', { flower: true })
};
