// A village's plan, by rule (settle.js lays it on the map): its lanes and the plots along them.
// After the plain's own villages: a Japanese settlement is not houses dropped one by one on a lawn, it is lanes and the
// plots that front onto them. Three fabrics, chosen from how built-over the land is (settle.js says which, here only
// their rules):
//   · town street (町並み): along the through road where it runs through built land, town houses side by side on the
//     street line, eaves almost touching, a narrow back garden behind each;
//   · hamlet (集落): narrow lanes one car wide, bending a little, off the through road and off each other; farm
//     compounds (the house set back behind its yard, a storehouse or shed beside it) and homes fronting onto them;
//   · scattered farmsteads (散居): one compound at a time out on its own, its yard to the south, a windbreak to the
//     north and west — the Echigo plain's way.
// Extent is real, the houses are illustrated: every plot stands on ground the caller calls built (`area`), and every
// house keeps off roads, lanes, rivers and rails. Pure: no scene, no browser; the caller hands in the land.
//
// Each placed house carries `road`, a bit mask of its own sides that face a street (1 front +z, 2 right +x, 4 back,
// 8 left; piece-yard.js ROAD), and its plot (one per house, yards abutting, never overlapping):
//   it.plot = { id, fabric: 'town' | 'hamlet' | 'farmstead', street: the lane or road it fronts ('lane:<key>', 'road:<key>',
//     null for a farmstead), front: [x, z] unit vector from the house toward its street (= its local +z), road: as the
//     house's, frontage: [[x, z], [x, z]] the plot's street edge (front-left, front-right), poly: [[x, z] × 4] its
//     boundary (front-left, front-right, back-right, back-left; the house's yard rectangle YARD, with the strip of
//     setback before it), width, depth, setback: that strip's depth, compound: the plot id of the farm whose storehouse or
//     shed this is (its own id on the farm), behind: true for a plot behind the front row, reached by a path }
export const VILLAGE = Object.freeze({
  lane: { half: .0075, step: .022, reach: [.22, .55], branch: [.26, .36], keep: .15, min: .08, loop: .28, joinAt: .035 }, // keep: how far a lane stays from another street it runs beside (two plots' depth)
  // the gap kept between neighbouring houses' walls, setback from the street's edge, and the garden behind
  town: { scale: [.68, .8], gap: [0, .002], setback: [.003, .003], back: .026, side: .0012, front: .0035, alley: [.022, .045] }, // side: half the gap between two town houses; front: the eave's strip before the house
  hamlet: { gap: [0, .03], setback: [.012, .022], farmSetback: [.04, .058], back: .045 },
  farmstead: { gap: [.08, .2], setback: [.05, .07], back: .07 },
  // a village house's size against the map's usual one: the yards are fixed (piece-yard.js), and at full size a hamlet
  // of them between the real roads had room for half the houses it had before
  scale: [.68, .8],
  margin: .003 // a house's walls keep this far off a road's or lane's edge
});
const TAU = Math.PI * 2;

// ---------- geometry ----------
function segDistance(x, z, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
  const px = ax + ex * t, pz = az + ez * t; return { d: Math.hypot(x - px, z - pz), t, px, pz };
}
// rect: { x, z, a, hw, hd } — the house's frame: local +z is world (sin a, cos a), local +x is (cos a, -sin a)
export function rectCorners(r, pad = 0) {
  const c = Math.cos(r.a), s = Math.sin(r.a), w = r.hw + pad, d = r.hd + pad;
  return [[-w, d], [w, d], [w, -d], [-w, -d]].map(([u, v]) => [r.x + u * c + v * s, r.z - u * s + v * c]);
}
export function rectsOverlap(a, b, pad = 0) {
  const axes = r => [[Math.cos(r.a), -Math.sin(r.a)], [Math.sin(r.a), Math.cos(r.a)]];
  const aa = axes(a), bb = axes(b), dx = b.x - a.x, dz = b.z - a.z;
  const radius = (r, basis, axis) => (r.hw + pad) * Math.abs(basis[0][0] * axis[0] + basis[0][1] * axis[1]) + (r.hd + pad) * Math.abs(basis[1][0] * axis[0] + basis[1][1] * axis[1]);
  return [...aa, ...bb].every(axis => Math.abs(dx * axis[0] + dz * axis[1]) < radius(a, aa, axis) + radius(b, bb, axis));
}

// ---------- a spatial index of street segments (roads and lanes) ----------
export function streetIndex(cell = .1) {
  const cells = new Map(), all = [];
  const key = (i, j) => i + ',' + j;
  function add(seg) { // { ax, az, bx, bz, h (half width), street }
    all.push(seg);
    const pad = seg.h + .001;
    for (let i = Math.floor((Math.min(seg.ax, seg.bx) - pad) / cell); i <= Math.floor((Math.max(seg.ax, seg.bx) + pad) / cell); i++)
      for (let j = Math.floor((Math.min(seg.az, seg.bz) - pad) / cell); j <= Math.floor((Math.max(seg.az, seg.bz) + pad) / cell); j++) {
        const k = key(i, j); (cells.get(k) || cells.set(k, []).get(k)).push(seg);
      }
  }
  // the nearest street edge within `reach` (distance from its edge; below 0 on it), skipping `skip(seg)`
  function nearest(x, z, reach = .1, skip = null) {
    let best = null;
    for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++)
      for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++)
        for (const seg of cells.get(key(i, j)) || []) {
          if (skip && skip(seg)) continue;
          const r = segDistance(x, z, seg.ax, seg.az, seg.bx, seg.bz), d = r.d - seg.h;
          if (d < reach && (!best || d < best.d)) best = { d, seg, px: r.px, pz: r.pz };
        }
    return best;
  }
  return { add, nearest, all };
}

// Only the village planner divides a route: a missed turn or a rejected plot must not
// change the spacing along kilometres of the same road. The road mesh stays continuous.
const pointKey = (x, z) => `${x.toFixed(6)},${z.toFixed(6)}`;
const plotId = (x, z) => 'plot:' + pointKey(x, z);
// Fill non-adjacent cells first, then the gaps. A straight sweep lets one rejected
// junction move the next one, then the next, all the way down a continuous town.
const BLOCK = .75;
const phase = (x, z) => (Math.floor(x / BLOCK) & 1) + 2 * (Math.floor(z / BLOCK) & 1);
const localOrder = ([x, z], [u, v]) => phase(x, z) - phase(u, v) || z - v || x - u;
export function villageStreets(routes) {
  const roads = [];
  for (const route of routes) {
    if (route.kind === 'expressway') continue;
    let run = [], length = 0;
    const flush = () => {
      if (run.length > 1) {
        const start = run[0], id = route.id + ':' + pointKey(start.x, start.z);
        roads.push({ id, halfWidth: route.halfWidth, points: run });
      }
      run = []; length = 0;
    };
    for (const p of route.points) {
      if (p.structure === 'tunnel') { flush(); continue; }
      const prev = run.at(-1);
      if (prev) length += Math.hypot(p.x - prev.x, p.z - prev.z);
      const point = { x: p.x, z: p.z, y: p.y, halfWidth: p.halfWidth ?? route.halfWidth, bridge: p.structure === 'bridge' };
      run.push(point);
      if (length >= BLOCK) { flush(); run.push(point); }
    }
    flush();
  }
  return roads.sort((a, b) => {
    const p = a.points[0], q = b.points[0];
    return phase(p.x, p.z) - phase(q.x, q.z) || p.z - q.z || p.x - q.x || a.id.localeCompare(b.id);
  });
}

// ---------- lanes ----------
// opts: { area(x, z) → bool, free(x, z) → bool, rand(...key) → () => [0, 1), streets: streetIndex with the real roads,
//   roads: [{ id, halfWidth, points: [{ x, z, halfWidth }] }], seeds: [[x, z, grain]] built places no road reaches }
export function layLanes({ area, free, rand, streets, roads, seeds = [], spacing = () => 1 }) {
  const L = VILLAGE.lane, lanes = [], why = layLanes.why = {}, no = k => { why[k] = (why[k] || 0) + 1; };
  function grow(x, z, heading, depth, from, source) {
    // A crossroads and a free-standing seed both send two lanes from the same point.
    const id = `lane:${pointKey(x, z)}:${wrap(heading).toFixed(6)}:${source}`, r = rand('lane', id);
    const pts = [[x, z]], reach = L.reach[0] + (L.reach[1] - L.reach[0]) * r(); let curve = (r() - .5) * .06, len = 0, outside = 0, joined = null;
    const own = seg => seg.street === id || (len < L.keep + .03 && (seg.street === from || seg.street.startsWith('road:'))); // (a road comes in pieces: near its start a lane ignores all of them)
    while (len < reach) {
      curve = curve * .8 + (r() - .5) * .07; if (len > .06) heading += curve; // (straight out from the road first)
      const nx = x + Math.sin(heading) * L.step, nz = z + Math.cos(heading) * L.step;
      if (!free(nx, nz)) { no('free'); break; }
      if (!area(nx, nz)) { if (++outside > (len < .07 ? 3 : 1)) break; } else outside = 0; // (leaving a road, its own strip is not built land)
      if (len > .03 && streets.nearest(nx, nz, .004, seg => seg.street === id)) { no('onstreet'); break; } // (never along a road)
      const hit = streets.nearest(nx, nz, L.keep, own);
      // another street ahead: run on into it (a junction); one beside: stop, the plots between need the room
      if (hit) { const dx = hit.px - nx, dz = hit.pz - nz, d = Math.hypot(dx, dz) || 1, ahead = (dx * Math.sin(heading) + dz * Math.cos(heading)) / d;
        if (ahead > .55 && len > .04) { pts.push([nx, nz], [hit.px, hit.pz]); joined = hit.seg.street; len += L.step + d; break; }
        if (hit.d < L.keep * .8 || len > .04) { no("near"); break; } }
      pts.push([nx, nz]); x = nx; z = nz; len += L.step;
    }
    while (outside-- > 0 && pts.length > 2 && !joined) pts.pop(); // (a lane does not run on out of the built land)
    if (len < L.min || pts.length < 3) { no('short'); return null; }
    // gently rounded: the corners of the steps cut twice (Chaikin), the ends kept where they join
    for (let k = 0; k < 2; k++) { const out = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      if (i) out.push([ax * .75 + bx * .25, az * .75 + bz * .25]); if (i < pts.length - 2) out.push([ax * .25 + bx * .75, az * .25 + bz * .75]); } out.push(pts.at(-1)); pts.splice(0, pts.length, ...out); }
    const lane = { id, depth, from, joined, half: L.half, points: pts.map(([px, pz]) => ({ x: px, z: pz })) };
    lanes.push(lane);
    for (let i = 1; i < pts.length; i++) streets.add({ ax: pts[i - 1][0], az: pts[i - 1][1], bx: pts[i][0], bz: pts[i][1], h: L.half, street: id, lane });
    return lane;
  }
  // lanes off each real road wherever it runs through built land, one every few plots, on each side
  for (const road of roads) {
    const P = road.points, count = { 1: .5, '-1': .5 };
    const next = { 1: .12 + rand('lane-start', road.id, 1)() * .1, '-1': .12 + rand('lane-start', road.id, -1)() * .1 };
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 1e-6) continue;
      const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
      for (let s = 0; s < l; s += .02) {
        const x = a.x + tx * s, z = a.z + tz * s, h = (a.halfWidth ?? road.halfWidth);
        for (const side of [1, -1]) {
          const nx = -tz * side, nz = tx * side, qx = x + nx * (h + .06), qz = z + nz * (h + .06);
          if (!area(qx, qz) || !area(x + nx * (h + .12), z + nz * (h + .12))) { count[side] = 0; continue; }
          count[side] += .02; if (count[side] < next[side]) continue;
          const r = rand('lane-road', road.id, pointKey(x, z), side), heading = Math.atan2(nx, nz) + (r() - .5) * .5;
          if (grow(x + nx * h * .7, z + nz * h * .7, heading, 0, 'road:' + road.id, road.id)) {
            count[side] = 0; next[side] = (L.branch[0] + (L.branch[1] - L.branch[0]) * r() + .04) * spacing(x, z); // (a town street keeps its runs of houses: fewer lanes off it)
          } else count[side] -= .03;
        }
      }
    }
  }
  // built places no road reaches: a lane from the nearest street toward them, or one of their own along their grain
  for (const [x, z, grain] of seeds.slice().sort(localOrder)) {
    if (streets.nearest(x, z, .16)) continue;
    const source = 'seed:' + pointKey(x, z), hit = streets.nearest(x, z, .45);
    if (hit && hit.d > .05) grow(hit.px, hit.pz, Math.atan2(x - hit.px, z - hit.pz), 0, hit.seg.street, source);
    else {
      const first = grow(x, z, grain, 0, null, source);
      if (first) grow(x, z, grain + Math.PI, 0, first.id, source);
    }
  }
  // branches: off each lane now and then, across it
  const roots = lanes.slice();
  for (const lane of roots) {
    let along = .1 + rand('lane-branch-start', lane.id)() * .08;
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], b = lane.points[i], l = Math.hypot(b.x - a.x, b.z - a.z);
      along -= l; if (along > 0) continue;
      const r = rand('lane-branch', lane.id, pointKey(b.x, b.z));
      along = L.branch[0] + (L.branch[1] - L.branch[0]) * r();
      if (r() < .4) continue;
      const side = r() < .5 ? 1 : -1, heading = Math.atan2(b.x - a.x, b.z - a.z) + side * (Math.PI / 2 + (r() - .5) * .5);
      grow(b.x, b.z, heading, 1, lane.id, lane.id);
      // a crossroads now and then: the other way too, from the same point
      if (r() < .4) grow(b.x, b.z, heading + Math.PI, 1, lane.id, lane.id);
    }
  }
  // loops: a lane that ends short of everything runs on to the nearest street ahead of it, if the way there is open
  for (const lane of lanes) {
    if (lane.joined) continue;
    const P = lane.points, e = P.at(-1), d = P[Math.max(0, P.length - 4)], l = Math.hypot(e.x - d.x, e.z - d.z) || 1, tx = (e.x - d.x) / l, tz = (e.z - d.z) / l;
    let best = null;
    for (let k = -3; k <= 3; k++) { const ang = Math.atan2(tx, tz) + k * .25, ox = e.x + Math.sin(ang) * .2, oz = e.z + Math.cos(ang) * .2, hit = streets.nearest(ox, oz, .14, seg => seg.street === lane.id);
      if (!hit) continue; const dist = Math.hypot(hit.px - e.x, hit.pz - e.z); if (dist < .04 || dist > L.loop) continue;
      if ((hit.px - e.x) * tx + (hit.pz - e.z) * tz < dist * .3) continue; // (ahead, not behind)
      if (!best || dist < best.dist) best = { hit, dist }; }
    if (!best) continue;
    const n = Math.ceil(best.dist / L.step), pts = [];
    let open = true;
    for (let i = 1; i <= n; i++) { const t = i / n, bend = Math.sin(t * Math.PI) * .012, x = e.x + (best.hit.px - e.x) * t + tz * bend, z = e.z + (best.hit.pz - e.z) * t - tx * bend;
      if (!free(x, z) || (i < n - 1 && streets.nearest(x, z, .02, seg => seg.street === lane.id || seg.street === best.hit.seg.street))) { open = false; break; } pts.push({ x, z }); }
    if (!open) continue;
    for (let i = 0; i < pts.length; i++) { const a = i ? pts[i - 1] : e, b = pts[i]; streets.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, h: lane.half, street: lane.id, lane }); }
    lane.points.push(...pts); lane.joined = best.hit.seg.street; lane.looped = true;
  }
  return lanes;
}

// ---------- plots along the streets ----------
// Each house's yard is a fixed rectangle in its own frame (the close-up yard, piece-yard.js PLOTS, 1 u = .01 map units),
// +z toward the street. Neighbouring yards abut and never overlap, so the fences along them meet (houses/yard worker,
// round 5): a plot's front lies on the street's edge (or set back from it, a farm behind its yard), the next plot starts
// where this one ends.
export const YARD = Object.freeze({
  home: { x: .073, z0: -.057, z1: .073 }, town: { x: .062, z0: -.056, z1: .068 }, kura: { x: .055, z0: -.046, z1: .054 },
  farm: { x: .088, z0: -.064, z1: .072 }, shed: { x: .04, z0: -.032, z1: .032 }
});
export const ROAD_SIDE = Object.freeze({ front: 1, right: 2, back: 4, left: 8 }); // (piece-yard.js ROAD: house item `road`)
// opts: { streets, lanes, roads, fabricAt(x, z, onRoad) → 'town' | 'hamlet' | 'farmstead' | null, pickType(fabric, r, x, z)
//   → type, footprint(type) → { hw, hd } (the house's walls), fits(house, plot) → bool (the house on built land, level, clear of
//   the map's other houses), yardOk(x, z) → bool (a yard's corner: not in a paddy or the water), rand }
// Returns the houses, each { type, x, z, a, s, fabric, plot, road, role: 'main' | 'store' | 'shed', hw, hd }.
export function layPlots({ streets, lanes, roads, fabricAt, pickType, footprint, fits, yardOk = () => true, rand, fill = [], smallStores = false }) {
  const houses = [], plots = [], cells = new Map(), CELL = .2, stats = layPlots.stats = { clear: 0, street: 0, nofabric: 0, fits: 0 };
  const near = (x, z) => { const out = []; for (let i = Math.floor(x / CELL) - 1; i <= Math.floor(x / CELL) + 1; i++) for (let j = Math.floor(z / CELL) - 1; j <= Math.floor(z / CELL) + 1; j++) out.push(...(cells.get(i + ',' + j) || [])); return out; };
  const keep = rect => { const k = Math.floor(rect.x / CELL) + ',' + Math.floor(rect.z / CELL); (cells.get(k) || cells.set(k, []).get(k)).push(rect); };
  const clearOf = rect => !near(rect.x, rect.z).some(o => rectsOverlap(rect, o, -.0008)); // (touching is fine: yards abut)
  // off every street but its own front edge: the corners and the middle of each side
  const offStreets = (rect, house) => {
    // A diagonal lane can pass between yard samples. The house is off centre
    // in a deep plot, so also keep its inscribed circle clear of every street.
    if (streets.nearest(house.x, house.z, Math.min(house.hw, house.hd))) return false;
    const c = rectCorners(rect);
    for (let i = 0; i < 4; i++) { const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4];
      for (const t of [0, .5]) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (streets.nearest(x, z, .0008)) return false; } }
    return !streets.nearest(rect.x, rect.z, .001);
  };
  // the plot of a house of `type` at scale k, in its own frame (map units): a town street's is narrow and deep, the
  // house on the street line and its garden behind (yard 'back': the fixed yard furniture does not fit it); a hamlet's
  // and a farm's is the house's full yard (YARD, yard 'full')
  function dims(type, k, fabric) {
    if (fabric === 'town' && type !== 'farm') { const f = footprint(type);
      return { W: f.hw * k + VILLAGE.town.side, z1: f.hd * k + VILLAGE.town.front, z0: -(f.hd * k + VILLAGE.town.back), yard: 'back' }; }
    const Y = YARD[type]; return { W: Y.x * k, z1: Y.z1 * k, z0: Y.z0 * k, yard: 'full' };
  }
  // the yard of a house of `type` at scale k whose plot front lies `front` from the street's middle, `along` the street
  function lay(type, k, at, along, extra, fabric, sideSign, street) {
    const D = dims(type, k, fabric), W = D.W, p = at(along + W), z1 = D.z1, z0 = D.z0, a = Math.atan2(-p.nx, -p.nz);
    let hx, hz, yard, whole;
    for (let pass = 0; pass < 2; pass++) {
      const front = p.h + .0018 + extra; hx = p.x + p.nx * (front + z1); hz = p.z + p.nz * (front + z1); // the house's middle
      const mid = (z1 + z0) / 2; yard = { x: hx + Math.sin(a) * mid, z: hz + Math.cos(a) * mid, a, hw: W, hd: (z1 - z0) / 2 };
      whole = { ...yard, x: hx + Math.sin(a) * (mid + extra / 2), z: hz + Math.cos(a) * (mid + extra / 2), hd: yard.hd + extra / 2 }; // with the strip before it
      // a street bends: where its edge comes nearer the plot's straight front than it does at the middle, the plot steps back
      const c = rectCorners(whole); let worst = 1;
      for (const t of [0, .25, .5, .75, 1]) { const x = c[0][0] + (c[1][0] - c[0][0]) * t, z = c[0][1] + (c[1][1] - c[0][1]) * t, hit = streets.nearest(x, z, .03, seg => seg.street !== street); if (hit) worst = Math.min(worst, hit.d); }
      if (worst >= .0012 || pass) break;
      if (.0016 - worst > .03) return null;
      extra += .0016 - worst;
    }
    const f = footprint(type), house = { x: hx, z: hz, a, hw: f.hw * k, hd: f.hd * k, type };
    if (!clearOf(whole)) { stats.clear++; return null; }
    if (!offStreets(whole, house)) { stats.street++; return null; }
    if (!fits(house, whole)) { stats.fits++; return null; }
    if (!rectCorners(yard).every(([x, z]) => yardOk(x, z))) { stats.fits++; return null; }
    return { type, k, a, hx, hz, W, whole, yard, house, extra, p, D };
  }
  function commit(l, fabric, street, role, compound) {
    keep(l.whole);
    const c = Math.cos(l.a), sn = Math.sin(l.a), frame = (u, v) => [l.hx + u * c + v * sn, l.hz - u * sn + v * c], D = l.D;
    const front = D.z1 + l.extra, back = D.z0, U = .01 * l.k; // (U: the yard furniture's unit, piece-yard.js: .01 map units at the house's scale)
    const plot = { id: plotId(l.hx, l.hz), fabric, street, front: [Math.sin(l.a), Math.cos(l.a)], setback: l.extra, compound: compound ?? null, // (compound: the main house's plot, when this one is part of a farm's)
      poly: [frame(-l.W, front), frame(l.W, front), frame(l.W, back), frame(-l.W, back)], width: 2 * l.W, depth: front - back, road: ROAD_SIDE.front,
      yard: D.yard, rect: { x0: -l.W / U, x1: l.W / U, z0: back / U, z1: front / U } };
    plot.frontage = [plot.poly[0], plot.poly[1]]; plots.push(plot);
    const it = { type: l.type, x: l.hx, z: l.hz, a: l.a, s: l.k, fabric, plot, road: ROAD_SIDE.front, role, hw: l.house.hw, hd: l.house.hd };
    houses.push(it); plot.houses = [it]; return it;
  }
  // one side of one street
  function side(street, pts, half, sideSign, onRoad, mainStreet = onRoad) {
    const start = rand('plot-start', street, sideSign);
    const seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); if (l > 1e-6) { seg.push({ a: pts[i - 1], b: pts[i], s0: total, l }); total += l; } }
    if (!seg.length) return;
    let k0 = 0;
    const at = s => { while (k0 > 0 && s < seg[k0].s0) k0--; while (k0 < seg.length - 1 && s > seg[k0].s0 + seg[k0].l) k0++;
      const q = seg[k0], t = Math.max(0, Math.min(1, (s - q.s0) / q.l)), tx = (q.b.x - q.a.x) / q.l, tz = (q.b.z - q.a.z) / q.l, h = (q.a.halfWidth ?? half) * (1 - t) + (q.b.halfWidth ?? half) * t;
      return { x: q.a.x + (q.b.x - q.a.x) * t, z: q.a.z + (q.b.z - q.a.z) * t, tx, tz, nx: -tz * sideSign, nz: tx * sideSign, h }; };
    let s = onRoad ? start() * .03 : .015 + start() * .02; // (a lane's first plot keeps clear of the road it leaves)
    let run = 0, runOf = 5 + Math.floor(start() * 4); // a town street's houses side by side, a run of five to eight, then an alley
    // a stretch of road that runs inside another, wider one (the data's slip roads and loops beside a through road) is
    // that road's, not a street of its own: its plots are the wider road's
    const shadowed = p => { const hit = streets.nearest(p.x, p.z, .002, seg => seg.street === street); return hit && (hit.seg.h > half * 1.05 || (hit.seg.h >= half * .95 && hit.seg.street < street)); };
    while (s < total - .04) {
      if (onRoad && shadowed(at(s))) { s += .02; run = 0; continue; }
      const p0 = at(s), fabric = fabricAt(p0.x + p0.nx * (p0.h + .06), p0.z + p0.nz * (p0.h + .06), onRoad, mainStreet);
      if (!fabric) { stats.nofabric++; s += .03; continue; }
      const r = rand('plots', street, sideSign, pointKey(p0.x, p0.z));
      const F = VILLAGE[fabric], type = pickType(fabric, r, p0.x, p0.z), S = F.scale || VILLAGE.scale, k = S[0] + r() * (S[1] - S[0]), farm = type === 'farm';
      const extra = farm ? (fabric === 'farmstead' ? .03 + r() * .03 : fabric === 'hamlet' ? .012 + r() * .022 : 0) : fabric === 'hamlet' ? r() * .008 : 0;
      // a plot that does not fit whole is tried smaller (a smaller house on a smaller plot), then given up here
      let main = null; for (const kk of [k, k * .9, k * .8]) if ((main = lay(type, kk, at, s, extra, fabric, sideSign, street))) break;
      // Search at half steps on a narrow town frontage so the extra clearance
      // doesn't skip a usable plot between two junctions.
      if (!main) { s += fabric === 'town' ? .006 : .012; run = 0; continue; }
      const it = commit(main, fabric, street, 'main'); let end = s + 2 * main.W;
      // a farm compound: its storehouse (and now and then a shed) in the next plots along, set as far back
      if (farm && fabric !== 'town') for (const [kind, want] of [['kura', r() < .7], ['shed', r() < .35]]) {
        if (!want) continue; const extraK = main.extra + (YARD.farm.z1 - YARD[kind].z1) * k * r(), next = lay(kind, main.k, at, end, extraK, fabric, sideSign, street);
        if (!next) break; commit(next, fabric, street, kind === 'kura' ? 'store' : 'shed', it.plot); it.plot.compound = it.plot; end += 2 * next.W;
      }
      if (fabric === 'town') { if (++run >= runOf) { run = 0; runOf = 5 + Math.floor(r() * 4); s = end + VILLAGE.town.alley[0] + (VILLAGE.town.alley[1] - VILLAGE.town.alley[0]) * r(); } else s = end + F.gap[0] + (F.gap[1] - F.gap[0]) * r(); continue; }
      s = end + F.gap[0] + (F.gap[1] - F.gap[0]) * r() * r();
    }
  }
  for (const road of roads) for (const sd of [1, -1]) side('road:' + road.id, road.points, road.halfWidth, sd, true);
  for (const lane of lanes) for (const sd of [1, -1]) side(lane.id, lane.points, lane.half, sd, false, lane.depth === 0);
  // the land between the streets' plots: a plot behind the front ones, facing the nearest street, reached by a path
  // between its neighbours (as a hamlet's back houses are)
  for (const [x0, z0] of fill.slice().sort(localOrder)) {
    if (near(x0, z0).some(o => Math.abs((x0 - o.x) * Math.sin(o.a) + (z0 - o.z) * Math.cos(o.a)) < o.hd && Math.abs((x0 - o.x) * Math.cos(o.a) - (z0 - o.z) * Math.sin(o.a)) < o.hw)) continue;
    const hit = streets.nearest(x0, z0, .3); if (!hit || hit.d < 0) continue;
    const fabric = fabricAt(x0, z0, false); if (!fabric) continue;
    const r = rand('plot-fill', x0.toFixed(4), z0.toFixed(4)), type = pickType(fabric, r, x0, z0);
    const L = Math.hypot(x0 - hit.px, z0 - hit.pz) || 1, nx = (x0 - hit.px) / L, nz = (z0 - hit.pz) / L, a = Math.atan2(-nx, -nz), h = L - hit.d;
    // (and in a wedge too small for a house's yard, a shed on its own small plot)
    // The last sliver behind a courtyard can house a small implement shed.
    // Try the same range of sizes as a street plot; never shrink the lane.
    const stores = smallStores ? [['shed', .9], ['shed', .84]] : [['shed', .9]];
    for (const [ty, kk] of [...[.9, .8, .72].map(v => [type, v * (VILLAGE.scale[1] + .02)]), ...stores]) {
      const D = dims(ty, kk, fabric);
      // its front on the street's edge if it can reach, else where it is, behind the plots in front
      const front = Math.max(h + .0018 + D.z1, L), x = hit.px + nx * front, z = hit.pz + nz * front;
      const mid = (D.z1 + D.z0) / 2, whole = { x: x + Math.sin(a) * mid, z: z + Math.cos(a) * mid, a, hw: D.W, hd: (D.z1 - D.z0) / 2 };
      const f = footprint(ty), house = { x, z, a, hw: f.hw * kk, hd: f.hd * kk, type: ty };
      if (!clearOf(whole) || !offStreets(whole, house) || !fits(house, whole) || !rectCorners(whole).every(([px, pz]) => yardOk(px, pz))) continue;
      commit({ type: ty, k: kk, a, hx: x, hz: z, W: D.W, whole, yard: whole, house, extra: 0, D }, fabric, hit.seg.street, ty === 'shed' ? 'shed' : 'main');
      plots.at(-1).behind = front > h + .0018 + D.z1 + .01; break;
    }
  }
  // corner plots: a side or the back that runs along another street gets its bit too
  for (const h of houses) {
    const c = Math.cos(h.a), sn = Math.sin(h.a), U = .01 * h.s, W = h.plot.rect.x1 * U, frame = (u, v) => [h.x + u * c + v * sn, h.z - u * sn + v * c];
    const other = seg => seg.street === h.plot.street;
    for (const [bit, u, v] of [[ROAD_SIDE.right, W + .012, 0], [ROAD_SIDE.left, -W - .012, 0], [ROAD_SIDE.back, 0, h.plot.rect.z0 * U - .012]]) {
      const [x, z] = frame(u, v); if (streets.nearest(x, z, .006, other)) { h.road |= bit; h.plot.road |= bit; }
    }
  }
  return { houses, plots };
}

// ---------- one farmstead on its own (散居) ----------
// a compound facing south (+z, the map's south) with a little turn, its storehouse's yard abutting the house's
export function farmstead(x, z, r, footprint, fits, clear = () => true) {
  const a = (r() - .5) * .5, f = footprint('farm'), s = .92 + r() * .1, rect = { x, z, a, hw: f.hw * s, hd: f.hd * s, type: 'farm' };
  const c = Math.cos(a), sn = Math.sin(a), frame = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
  const fitsPlot = (house, scale) => {
    const y = YARD[house.type], mid = (y.z0 + y.z1) * scale / 2;
    return fits(house, { x: house.x + mid * sn, z: house.z + mid * c, a, hw: y.x * scale, hd: (y.z1 - y.z0) * scale / 2 });
  };
  if (!fitsPlot(rect, s) || !clear(rect)) return null;
  const plotFor = (type, k, hx, hz, compound) => { const Y = YARD[type], W = Y.x * k, cc = Math.cos(a), ss = Math.sin(a), fr = (u, v) => [hx + u * cc + v * ss, hz - u * ss + v * cc];
    const poly = [fr(-W, Y.z1 * k), fr(W, Y.z1 * k), fr(W, Y.z0 * k), fr(-W, Y.z0 * k)];
    return { id: plotId(hx, hz), road: ROAD_SIDE.front, fabric: 'farmstead', street: null, front: [Math.sin(a), Math.cos(a)], setback: 0, compound, poly, frontage: [poly[0], poly[1]], width: 2 * W, depth: (Y.z1 - Y.z0) * k,
      yard: 'full', rect: { x0: -Y.x / .01, x1: Y.x / .01, z0: Y.z0 / .01, z1: Y.z1 / .01 } }; };
  const plot = plotFor('farm', s, x, z, null); plot.compound = plot;
  const main = { type: 'farm', x, z, a, s, fabric: 'farmstead', plot, road: ROAD_SIDE.front, role: 'main', hw: rect.hw, hd: rect.hd }; plot.houses = [main];
  const out = [main];
  if (r() < .75) { const g = footprint('kura'), side = r() < .5 ? -1 : 1, u = side * (YARD.farm.x * s + YARD.kura.x), v = YARD.farm.z1 * s - YARD.kura.z1, [kx, kz] = frame(u, v), k = { x: kx, z: kz, a, hw: g.hw, hd: g.hd, type: 'kura' };
    if (fitsPlot(k, 1) && clear(k)) { const kp = plotFor('kura', 1, kx, kz, plot), it = { type: 'kura', x: kx, z: kz, a, s: 1, fabric: 'farmstead', plot: kp, road: ROAD_SIDE.front, role: 'store', hw: g.hw, hd: g.hd }; kp.houses = [it]; out.push(it); } }
  if (out.length === 1) plot.compound = null;
  return out;
}
// Where the farmsteads stand among the paddies, decided before the fields are laid (fields.js leaves each one its
// ground) and the houses after (settle.js): a site in some squares of a .3 grid, on paddy or field, out of the villages
// (no built land within .2) but near enough to them (some within .8). code: the land-use code at a point; BUILT, FARM:
// the codes for built land and for fields of either kind.
export const FARMSTEAD = Object.freeze({ grid: .3, share: .15, keep: .2, reach: .8, room: .15 });
export function farmsteadSite(i, j, rand, code, { BUILT, PADDY, FARM }) {
  const G = FARMSTEAD.grid, r = rand('farmstead-site', i, j), x = (i + .15 + .7 * r()) * G, z = (j + .15 + .7 * r()) * G;
  if (r() > FARMSTEAD.share) return null;
  const c = code(x, z); if (c !== PADDY && c !== FARM) return null;
  const ring = d => Array.from({ length: 8 }, (_, k) => code(x + Math.cos(k * Math.PI / 4) * d, z + Math.sin(k * Math.PI / 4) * d));
  if ([...ring(.1), ...ring(.2)].includes(BUILT)) return null;
  return [...ring(.45), ...ring(.8)].includes(BUILT) ? [x, z] : null;
}
// any site within (x0, z0)–(x1, z1) grown by the farmstead's own room
export function farmsteadSiteIn(x0, z0, x1, z1, rand, code, lu) {
  const G = FARMSTEAD.grid, R = FARMSTEAD.room;
  for (let i = Math.floor((x0 - R) / G); i <= Math.floor((x1 + R) / G); i++) for (let j = Math.floor((z0 - R) / G); j <= Math.floor((z1 + R) / G); j++) {
    const p = farmsteadSite(i, j, rand, code, lu); if (p && p[0] > x0 - R && p[0] < x1 + R && p[1] > z0 - R && p[1] < z1 + R) return p;
  }
  return null;
}
export const angleTo = (dx, dz) => Math.atan2(dx, dz);
export const wrap = a => ((a % TAU) + TAU) % TAU;
