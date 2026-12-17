// Trips (user 11-06): a little train button in the bottom-left; with it on, the pointer is a train head and you draw a
// trip across the map. Wherever the stroke passes a station or a place it snaps onto the real lines and lights up, so
// the ink becomes the route; time and fare ride along with the pointer. Places passed are stops (their stay time).
// Then the public transport between lights up: Shinkansen, railways, buses (only on real bus routes, user 11-05), the Sado ferries. The network is
// data/network.json (tools/build_network.py, from 国土数値情報). Each click walks to nearby stations and bus stops;
// you get on and off only there. The route is the quickest by rough speeds per kind, with a wait each time you get on
// something (a train of another line, a bus of another company). Times are estimates, not a timetable.
// Drawing: only the highlight is drawn here, as an overlay (Line2, constant width on screen, depthTest off,
// renderOrder 50+). The railways and roads themselves belong to the base map (js/transport.js, midfar); nothing here
// changes them. Colours never change with distance.
import { glyph, MODE_GLYPH } from './glyphs.js';
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { scene, camera, renderer, P, K, KX, C0, SURF } from './scene.js';
import { D, SPOTS, PLACES, placeById, placeViewById, loadNetwork } from './data.js';
import { stationDisplayName } from './station-names.js';
import { placeToStop, stationPlaceId } from './place-registry.js';
import { copyStops, editStops, createTripHistory } from './trip-state.js';
import { S, $, L, on, emit } from './state.js';
import { aim } from './camera.js';
import { heightAtXZ } from './relief.js';
import { dimTransport, glowTransport } from './transport.js';

const R = (key, values = {}) => L(D.ui.route[key]).replace(/\{(\w+)\}/g, (token, name) => values[name] ?? token);
// Keep the source station name as the route/fare key; translate only when drawing it.
const stationName = (name, full = false) => stationDisplayName(name, D.ui.stationNames, S.lang, full);
const stopName = stop => stop.station ? stationName(stop.name, true) : L(stop.name);

// kinds of leg: icon, colour, km per minute (with stops), minutes waiting when you get on
const LEG = {
  shin: { ic: '🚄', c: 0x2f7fe0, v: 2.6, wait: 10 },
  rail: { ic: '🚃', c: 0x22a35a, v: .85, wait: 12 },
  bus: { ic: '🚌', c: 0xf08a1c, v: .4, wait: 15 },
  ferry: { ic: '⛴️', c: 0x13a9c6, v: .6, wait: 30 },
  xfer: { ic: '🚶', c: 0x7d8794, v: .075, wait: 0 },
  car: { ic: '🚗', c: 0x8a6fd6, v: .7, wait: 0 },
};
const KXD = Math.cos(37.6 * Math.PI / 180);
const kmOf = (a, b) => Math.hypot((a[0] - b[0]) * KXD, a[1] - b[1]) * 111;

let N, adj, LINES, stationAt, stopIx, A = null, B = null, drawn = [], marks = [], panel;
let networkReady = null, graphReady = false, requestId = 0, tripTimer = null, pendingTrip = null, preparingTool = false, statusView = null;
const toLonLat = (x, z) => [x / KX + C0[0], C0[1] - z / K];
const groundY = (x, z) => SURF + Math.max(0, heightAtXZ(x, z)) + .04;

function build(G) {
  N = G.nodes; LINES = G.lines; adj = N.map(() => []);
  G.edges.forEach(([a, b, m, km, mid, li]) => {
    const pts = [N[a]]; for (let i = 0; i < mid.length; i += 2) pts.push([mid[i], mid[i + 1]]); pts.push(N[b]);
    adj[a].push({ to: b, m, km, li, pts }); adj[b].push({ to: a, m, km, li, pts: pts.slice().reverse() });
  });
  stationAt = new Map(); G.stations.forEach(([n, name, kind, li]) => { if (!stationAt.has(n)) stationAt.set(n, { name, kind, li }); });
  // stations and stops by 0.05° cell, for finding the ones near a click
  stopIx = new Map(); stationAt.forEach((s, n) => { const k = Math.floor(N[n][0] / .05) + ',' + Math.floor(N[n][1] / .05); if (!stopIx.has(k)) stopIx.set(k, []); stopIx.get(k).push(n); });
  D.network = G; graphReady = true;
}

// The first use of the trip tool prepares its shared graph; startup only needs the small hub metadata.
function prepareNetwork() {
  if (!networkReady) networkReady = loadNetwork().then(build).catch(error => { networkReady = null; throw error; });
  return networkReady;
}

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

// stations and stops to walk to from a clicked point: the nearest few bus stops and stations within 4 km; where there
// are none (deep in the mountains), the nearest ones further out
function access(p) {
  const found = [];
  for (let R = 1; R <= 6 && found.length < 3; R += R < 2 ? 1 : 2) {
    found.length = 0;
    const cx = Math.floor(p[0] / .05), cy = Math.floor(p[1] / .05);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) (stopIx.get((cx + i) + ',' + (cy + j)) || []).forEach(n => found.push([kmOf(p, N[n]), n]));
  }
  found.sort((a, b) => a[0] - b[0]);
  const bus = found.filter(([, n]) => stationAt.get(n).kind === 'b').slice(0, 12), other = found.filter(([, n]) => stationAt.get(n).kind !== 'b').slice(0, 6);
  return [...bus, ...other].filter(([d], i, arr) => d < Math.max(4, arr.reduce((m, [x]) => Math.min(m, x), 1e9) * 1.6)).map(([d, n]) => [n, d]);
}

// quickest route: state = (node, what you are riding: -1 walking, else line index), so each boarding costs a wait
function route(a, b) {
  const start = access(a), end = new Map(access(b));
  const dist = new Map(), prev = new Map(), h = new Heap(), key = (n, li) => n + '|' + li;
  start.forEach(([n, d]) => { const s = key(n, -1), t = d / LEG.xfer.v; if (!(dist.get(s) <= t)) { dist.set(s, t); prev.set(s, null); h.push(t, s); } });
  const direct = kmOf(a, b) / LEG.xfer.v; let goal = null, goalT = direct;
  while (h.size) {
    const [t, s] = h.pop(); if (t > dist.get(s)) continue; if (t >= goalT) break;
    const bar = s.indexOf('|'), n = +s.slice(0, bar), li = +s.slice(bar + 1);
    if (li === -1 && end.has(n)) { const tt = t + end.get(n) / LEG.xfer.v; if (tt < goalT) { goalT = tt; goal = s; } }
    for (const e of adj[n]) {
      const walking = e.m === 'xfer';
      if (walking && li !== -1 && !stationAt.has(n)) continue;   // off a train or bus only at a station or stop
      let c = e.km / LEG[e.m].v, l2 = walking ? -1 : e.li;
      if (!walking && l2 !== li) { if (li === -1 && !stationAt.has(n)) continue; c += LEG[e.m].wait; } // on only at a stop
      const s2 = key(e.to, l2), t2 = t + c;
      if (!(dist.get(s2) <= t2)) { dist.set(s2, t2); prev.set(s2, { s, e, n }); h.push(t2, s2); }
    }
    // getting off here: the walking state at the same node (only at a station or stop)
    if (li !== -1 && stationAt.has(n)) { const s2 = key(n, -1); if (!(dist.get(s2) <= t)) { dist.set(s2, t); prev.set(s2, { s, e: null, n }); h.push(t, s2); } }
  }
  if (!goal) return { legs: [{ m: 'xfer', pts: [a, b], km: kmOf(a, b), from: null, to: null }], minutes: direct };
  const es = []; for (let s = goal; prev.get(s); s = prev.get(s).s) if (prev.get(s).e) es.unshift({ ...prev.get(s).e, from: prev.get(s).n });
  const n0 = es.length ? es[0].from : +goal.split('|')[0], n1 = +goal.split('|')[0];
  const legs = [{ m: 'xfer', li: -1, pts: [a, N[n0]], km: kmOf(a, N[n0]), from: null, to: n0, via: [] }];
  es.forEach(e => {
    const L = legs[legs.length - 1];
    if (L.m === e.m && L.li === e.li) { L.pts.push(...e.pts.slice(1)); L.km += e.km; L.to = e.to; L.via.push(e.to); }
    else legs.push({ m: e.m, li: e.li, pts: e.pts.slice(), km: e.km, from: e.from, to: e.to, via: [e.to] });
  });
  const L = legs[legs.length - 1], dEnd = end.get(n1);
  if (L.m === 'xfer') { L.pts.push(b); L.km += dEnd; L.to = null; } else legs.push({ m: 'xfer', li: -1, pts: [N[n1], b], km: dEnd, from: n1, to: null });
  return { legs: legs.filter(l => l.m !== 'xfer' || l.km > .03), minutes: goalT };
}

const nameAt = n => (n != null && stationAt.has(n) ? stationAt.get(n).name : null);
function lineName(l) {
  if (l.m === 'xfer') return '';
  const [name, co] = LINES[l.li] || ['', ''];
  const raw = l.m === 'bus' ? name.replace(/（株）|\(株\)|株式会社/g, '') : name;
  const text = L(D.ui.lineNames?.[raw] || raw);
  const company = L(D.ui.companyNames?.[co] || co);
  return text + (company && l.m === 'rail' ? (S.lang === 'en' ? ` (${company})` : `（${company}）`) : '');
}

// the panel sits on the right (a place's card has the left side, user 11-06); on phones above the zoom buttons (.nav)
function placePanel() {
  const phone = innerWidth <= 820, nav = document.querySelector('.nav'), b = phone && nav ? innerHeight - nav.getBoundingClientRect().top + 12 : 16;
  panel.style.bottom = b + 'px'; panel.style.maxHeight = Math.max(160, innerHeight - b - (phone ? 170 : 80)) + 'px';
}
function clear() { dimTransport(false); drawn.forEach(o => { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }); drawn = []; marks.forEach(m => m.el.remove()); marks = []; }
// labels in the map's bubble style (like the place flags): white, rounded, a coloured rim, the rounded font, a hard
// drop shadow; where you get on and off carries the leg's colour and icon, start and end have the flags' little tail
function mark(lonlat, text, cls, c, ic) {
  // one label per station: a second one close by with the same name (getting off and on again) is left out, and so is a
  // passing-through dot where a station already has its label
  if (marks.some(m => kmOf(m.ll, lonlat) < .8 && (m.text === text || (cls === 'via' && !m.via)))) return;
  const el = document.createElement('div'); el.className = 'rmark ' + cls; if (c != null) el.style.setProperty('--c', '#' + c.toString(16).padStart(6, '0'));
  const b = document.createElement('span'); b.className = 'bb';
  if (ic) { const i = document.createElement('i'); i.innerHTML = ic; b.appendChild(i); }
  b.appendChild(document.createTextNode(text)); el.appendChild(b);
  if (/\bend\b|end-n|\bsta\b/.test(cls)) { const t = document.createElement('span'); t.className = 'tl'; el.appendChild(t); }
  $('labels').appendChild(el);
  const [x, z] = P(...lonlat); marks.push({ el, ll: lonlat, text, via: cls === 'via', pos: new THREE.Vector3(x, groundY(x, z), z) });
}
// Line2 inherits LineSegments2.onBeforeRender: each draw sets resolution from
// renderer.getViewport(), including passes where the viewport differs from getSize().
function lineOf(pts, color, width, dashed) { // dashed: true, or a dash length in map units
  const pos = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = P(...pts[i]), [bx, bz] = P(...pts[i + 1]), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / .08));
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; pos.push(x, groundY(x, z), z); }
  }
  const [lx, lz] = P(...pts[pts.length - 1]); pos.push(lx, groundY(lx, lz), lz);
  const g = new LineGeometry(); g.setPositions(pos);
  const m = new LineMaterial({ color, linewidth: width, worldUnits: false, depthTest: false, transparent: true, dashed: !!dashed, dashSize: typeof dashed === 'number' ? dashed : .12, gapSize: typeof dashed === 'number' ? dashed * .8 : .1 });
  const l = new Line2(g, m); l.computeLineDistances(); l.renderOrder = 50 + (width < 6 ? 1 : 0); l.frustumCulled = false; scene.add(l); drawn.push(l);
}

// the Shinkansen as the base map draws it (world.js: a Catmull-Rom curve through data/map.json routes), so the highlight
// lies on the drawn line instead of beside it (the real track in N02 runs a little off the drawn one)
let shinCurves = null;
function onDrawnShinkansen(l) {
  if (!shinCurves) shinCurves = D.map.routes.filter(r => r.kind === 'rail').map(r => {
    const c = new THREE.CatmullRomCurve3(r.points.map(([lo, la]) => new THREE.Vector3(lo, 0, la)), false, 'catmullrom', .3);
    return c.getSpacedPoints(2000).map(v => [v.x, v.z]);
  });
  const a = l.pts[0], b = l.pts[l.pts.length - 1];
  let best = null;
  shinCurves.forEach(c => {
    let ia = 0, ib = 0, da = 1e9, db = 1e9;
    c.forEach((p, i) => { const x = kmOf(p, a), y = kmOf(p, b); if (x < da) { da = x; ia = i; } if (y < db) { db = y; ib = i; } });
    if (!best || da + db < best.d) best = { d: da + db, c, ia, ib };
  });
  if (!best || best.d > 8) return;
  const { c, ia, ib } = best, seg = ia <= ib ? c.slice(ia, ib + 1) : c.slice(ib, ia + 1).reverse();
  if (seg.length > 1) { l.pts = seg; l.pA = seg[0]; l.pB = seg[seg.length - 1]; }
}

const hm = m => { m = Math.round(m); const h = Math.floor(m / 60); return [h ? R('hour', { n: h }) : '', m % 60 || !h ? R('minute', { n: m % 60 }) : ''].filter(Boolean).join(S.lang === 'ja' ? '' : ' '); };
const dist = km => km < 1 ? R('metre', { n: Math.round(km * 1000) }) : R('kilometre', { n: km.toFixed(km < 10 ? 1 : 0) });
const about = value => R('about', { value });
// ---------- fares (user 11-06; data/fares.json, looked up once, see data/README.md 票价) ----------
// JR: one ticket for a run of JR legs (walks between them included), by the distance table — 幹線, or 地方交通線 when the
// run is all on local lines (their km count 1.1× when mixed with trunk lines); the Shinkansen adds its express charge
// (non-reserved) by its own distance. Shinkansen km between its stops are the official ones; other km are measured on
// the line, so close to the official, hence "约". Other railways and buses: estimated by distance. Ferries: not yet.
const yen = n => '¥' + n.toLocaleString('en-US');
const byTable = (t, km) => { const k = Math.ceil(km - 1e-9); for (const [lim, y] of t) if (k <= lim) return y; return t[t.length - 1][1]; };
const round10 = n => Math.round(n / 10) * 10;
function fares(legs) {
  const F = D.fares; if (!F || legs.some(l => l.m === 'car')) return null;
  const out = new Map(); let total = 0, est = false, missing = false, run = null;
  const isJR = l => l.m === 'shin' || (l.m === 'rail' && /旅客鉄道$/.test((LINES[l.li] || [])[1] || ''));
  const shinKm = l => { const t = F.shinkansen.km[(LINES[l.li] || [])[0]], a = nameAt(l.from), b = nameAt(l.to); return t && a in t && b in t ? Math.abs(t[a] - t[b]) : null; };
  const close = () => {
    if (!run) return;
    const yenJR = run.main > 0 ? byTable(F.jr.main, run.main + run.local * F.jr.localFactor) : byTable(F.jr.local, run.local);
    out.set(run.first, { yen: yenJR, est: run.est, note: (run.lastTo ? R('jrTicketTo', { name: stationName(run.lastTo) }) : R('jrTicket')) + (run.n > 1 ? R('throughTicket') : '') });
    run.express.forEach(([l, e]) => { const o = out.get(l); if (o) { o.extra = e; } else out.set(l, { yen: 0, extra: e, note: '' }); });
    total += yenJR + run.express.reduce((s, [, e]) => s + e, 0); est = est || run.est; run = null;
  };
  legs.forEach(l => {
    if (l.m === 'xfer') return;
    if (l.m === 'stay') { close(); return; }
    if (isJR(l)) {
      if (!run) run = { first: l, main: 0, local: 0, express: [], est: false, n: 0 };
      run.n++; run.lastTo = nameAt(l.to);
      if (l.m === 'shin') { const k = shinKm(l); run.main += k ?? l.km; if (k == null) run.est = true; run.express.push([l, byTable(F.shinkansen.express, k ?? l.km)]); }
      else { const name = (LINES[l.li] || [])[0]; if (F.jr.localLines.includes(name)) run.local += l.km; else run.main += l.km; run.est = true; }
      return;
    }
    close();
    if (l.m === 'rail') { const y = round10(byTable(F.jr.main, l.km) * F.estimate.railFactor); out.set(l, { yen: y, est: true, note: R('distanceFare') }); total += y; est = true; }
    else if (l.m === 'bus') { const b = F.estimate.bus, y = Math.round((b.base + b.perKm * l.km) / b.round) * b.round; out.set(l, { yen: y, est: true, note: R('distanceFare') }); total += y; est = true; }
    else { out.set(l, { yen: null, note: R('ferryFare') }); missing = true; }
  });
  close();
  return { out, total, est, missing };
}
function fareText(o) {
  if (!o) return '';
  if (o.yen == null) return ' · ' + o.note;
  const parts = [];
  if (o.yen) parts.push(o.est ? about(yen(o.yen)) : yen(o.yen));
  if (o.extra) parts.push(R('expressFee', { fare: yen(o.extra) }));
  return parts.length ? ' · ' + parts.join(' + ') + (o.note ? `<small class="fn">${o.note}</small>` : '') : '';
}

// ---------- driving (user 11-06: chosen with the train / car switch on the trip button) ----------
// A rough road network, built the first time it is needed: the expressways and national roads of the base map
// (data/transport.json) and the roads the bus routes run on (data/network.json), points within ~150 m merged, the ends
// of each road tied to the nearest road close by. Speeds: expressway 80 km/h, national road 45, other roads 35; plus
// a few minutes to get to the car and park. Tolls and parking are not counted. Times are estimates.
const CAR = { x: 80 / 60, n: 45 / 60, b: 35 / 60 }, CAR_C = 0x8a6fd6;
let carG = null;
function carGraph() {
  if (carG) return carG;
  const G = .0015, key = p => Math.round(p[0] / G) + ',' + Math.round(p[1] / G), id = new Map(), pos = [], adj = [];
  const node = p => { const k = key(p); let n = id.get(k); if (n == null) { n = pos.length; id.set(k, n); pos.push(p); adj.push([]); } return n; };
  const link = (a, b, v) => { if (a === b) return; const km = kmOf(pos[a], pos[b]); adj[a].push([b, km / v, km]); adj[b].push([a, km / v, km]); };
  const ends = [];
  const line = (pts, v) => { let prev = node(pts[0]); ends.push(prev); for (let i = 1; i < pts.length; i++) { const n = node(pts[i]); link(prev, n, v); prev = n; } ends.push(prev); };
  (D.transport?.expressways || []).forEach(l => line(l, CAR.x));
  (D.transport?.roads || []).forEach(l => line(l, CAR.n));
  D.network.edges.forEach(([a, b, m, , mid]) => { if (m !== 'bus') return; const pts = [N[a]]; for (let i = 0; i < mid.length; i += 2) pts.push([mid[i], mid[i + 1]]); pts.push(N[b]); line(pts, CAR.b); });
  // the ends of roads tied to the nearest point of another road within 400 m (the data has no junctions)
  const cell = new Map(), C = .005, ck = (x, y) => x + ',' + y;
  pos.forEach((p, n) => { const k = ck(Math.floor(p[0] / C), Math.floor(p[1] / C)); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(n); });
  const near = (p, r, skip) => { let best = null; const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), R = Math.ceil(r / 111 / KXD / C);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) (cell.get(ck(cx + i, cy + j)) || []).forEach(n => { if (skip && skip(n)) return; const d = kmOf(p, pos[n]); if (d < r && (!best || d < best[0])) best = [d, n]; });
    return best; };
  ends.forEach(e => { const b = near(pos[e], .4, n => n === e || adj[e].some(x => x[0] === n)); if (b) link(e, b[1], CAR.b); });
  // Mainland and islands each have a real road component. Keep all components and choose a common
  // local one for both endpoints; never attach an island destination to the mainland across the sea.
  const piece = new Int32Array(pos.length).fill(-1), counts = [];
  for (let i = 0, k = 0; i < pos.length; i++) {
    if (piece[i] >= 0) continue;
    let count = 0; const stack = [i]; piece[i] = k;
    while (stack.length) { const u = stack.pop(); count++; for (const [w] of adj[u]) if (piece[w] < 0) { piece[w] = k; stack.push(w); } }
    counts.push(count); k++;
  }
  const candidates = (p, radius = 6) => {
    const found = new Map(), cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), reach = Math.ceil(radius / 111 / KXD / C);
    for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++)
      (cell.get(ck(cx + x, cy + y)) || []).forEach(n => {
        const d = kmOf(p, pos[n]), component = piece[n];
        if (d < radius && (!found.has(component) || d < found.get(component)[0])) found.set(component, [d, n]);
      });
    return found;
  };
  carG = { pos, adj, near, piece, counts, candidates };
  return carG;
}
function carRoute(a, b) {
  const g = carGraph(), starts = g.candidates(a), ends = g.candidates(b);
  const choices = [...starts].filter(([component]) => ends.has(component)).map(([component, s]) => {
    const t = ends.get(component);
    return { s, t, score: s[0] + t[0] + (g.counts[component] < 12 ? 3 : 0) };
  }).sort((a, b) => a.score - b.score);
  if (!choices.length) return null;
  const { s, t } = choices[0];
  const dist = new Float64Array(g.pos.length).fill(Infinity), prev = new Int32Array(g.pos.length).fill(-1), h = new Heap();
  dist[s[1]] = 0; h.push(0, s[1]);
  while (h.size) { const [d, n] = h.pop(); if (d > dist[n]) continue; if (n === t[1]) break; for (const [m, c] of g.adj[n]) if (d + c < dist[m]) { dist[m] = d + c; prev[m] = n; h.push(d + c, m); } }
  if (!isFinite(dist[t[1]])) return null;
  const pts = []; let km = 0; for (let n = t[1]; n !== -1; n = prev[n]) { if (pts.length) km += kmOf(pts[pts.length - 1], g.pos[n]); pts.push(g.pos[n]); }
  pts.reverse();
  const access = s[0] + t[0];
  // Inclusive point indices: the endpoints are estimated access, only the graph's own edges are roads.
  const roadRanges = pts.length > 1 ? [[1, pts.length]] : [];
  return { pts: [a, ...pts, b], roadRanges, km: km + access, minutes: dist[t[1]] + access / (25 / 60) + 6 };
}
// a drive between two points for other tools (trip-mode.js): the same estimate as the planner's car half, or null
export async function driveRoute(a, b) { await prepareNetwork(); return carRoute(a, b); }
// the whole trip by car, in the panel's shape: a drive for each stretch between stops, the same stays
function carTrip(stops) {
  const legs = []; let minutes = 0;
  for (let i = 1; i < stops.length; i++) {
    const r = carRoute(stops[i - 1].ll, stops[i].ll); if (!r) return null;
    legs.push({ m: 'car', pts: r.pts, km: r.km, min: r.minutes, label: (stopName(stops[i - 1]) || R('start')) + ' → ' + (stopName(stops[i]) || R('end')) }); minutes += r.minutes;
    if (stops[i].stay > 0 && i < stops.length - 1) { legs.push({ m: 'stay', name: stops[i].name, minutes: stops[i].stay, pts: [] }); minutes += stops[i].stay; }
  }
  return { legs, minutes };
}

function show(r) {
  r.legs.forEach(l => { if (l.m === 'shin') onDrawnShinkansen(l); });
  r.legs.forEach(l => { if (l.m !== 'stay') lineOf(l.pts, 0xffffff, l.m === 'xfer' ? 6 : 10); });
  r.legs.forEach(l => { if (l.m !== 'stay') lineOf(l.pts, LEG[l.m].c, l.m === 'xfer' ? 3.5 : 6, l.m === 'xfer'); });
  const rows = [], fr = fares(r.legs);
  r.legs.forEach((l, i) => {
    if (l.m === 'stay') { rows.push(`<div class="rrow stay"><i></i><span class="ic">📍</span><div><b>${typeof l.name === 'string' ? stationName(l.name) : L(l.name)}</b><small class="m">${R('stay', { time: hm(l.minutes) })}</small></div></div>`); return; }
    const f = stationName(nameAt(l.from)), t = stationName(nameAt(l.to)), min = Math.max(1, Math.round(l.min ?? l.km / LEG[l.m].v)), last = i === r.legs.length - 1;
    const named = q => named_.some(p => kmOf(p, q) < 1.2); // a start or end marker with a name already says it
    if (l.m !== 'xfer' && l.m !== 'car') { if (f && !named(l.pA || N[l.from])) mark(l.pA || N[l.from], f, 'sta', LEG[l.m].c, glyph(MODE_GLYPH[l.m])); if (t && !named(l.pB || N[l.to])) mark(l.pB || N[l.to], t, 'sta', LEG[l.m].c, glyph(MODE_GLYPH[l.m])); }
    if (l.m === 'rail') l.via.forEach(n => { if (n !== l.to && stationAt.has(n) && 'rs'.includes(stationAt.get(n).kind)) mark(N[n], stationName(stationAt.get(n).name), 'via', LEG.rail.c); });
    let where;
    if (l.label) where = l.label;
    else if (l.m !== 'xfer') where = (f || '') + (f || t ? ' → ' : '') + (t || '');
    else if (i === 0 && last) where = R('noTransit');
    else if (i === 0) where = R('to', { name: t || R('station') }) + (l.km > 3 ? R('noStation') : '');
    else if (last) where = R('toEnd') + (l.km > 3 ? R('noEndStation') : '');
    else where = R('transfer') + (f ? (S.lang === 'en' ? ': ' : '：') + f + (t && f !== t ? ' → ' + t : '') : '');
    const ln = lineName(l);
    rows.push(`<div class="rrow"><i style="background:#${LEG[l.m].c.toString(16).padStart(6, '0')}"></i><span class="ic">${glyph(MODE_GLYPH[l.m])}</span>
      <div><b>${R(l.m)}</b>${ln ? ' <span class="ln">' + ln + '</span>' : ''}<small>${where}</small><small class="m">${dist(l.km)} · ${about(R('minute', { n: min }))}${fr ? fareText(fr.out.get(l)) : ''}</small></div></div>`);
  });
  const tot = Math.round(r.minutes), driving = r.legs.some(l => l.m === 'car');
  const money = fr && fr.total ? `<span class="yen">${fr.est ? about(yen(fr.total)) : yen(fr.total)}${fr.missing ? R('excludesFerry') : ''}</span>` : '';
  const [year, month] = D.fares?.asOf?.split('-') || [];
  const date = year && month ? R('date', { year, month: Number(month) }) : R('dateUnknown');
  panel.innerHTML = `<div class="rhead"><div><b>${about(hm(tot))}</b>${money}</div><button class="x" aria-label="${R('clear')}">${glyph('close')}</button></div>${editorMarkup()}${rows.join('')}
    <div class="fine">${driving ? R('carNote') : R('transitNote', { date })}</div>`;
  panel.querySelector('.x').onclick = () => reset();
  bindEditor();
}

// How a trip starts (user 11-06): only from the train button (never a plain click, nothing on the place cards: the map
// should get simpler, not busier). × or Esc clears.
function reset({ forget = true, remember = true } = {}) {
  ++requestId; clearTimeout(tripTimer); tripTimer = null; pendingTrip = null; preparingTool = false; statusView = null;
  clear(); A = B = null; panel.hidden = true;
  if (forget) { if (remember && lastStops) history.push(lastStops, lastMode); lastStops = null; emit('trip'); }
}
function status(key, retry) {
  statusView = { key, retry };
  panel.innerHTML = `<div class="rhead"><span class="rhint" role="status"></span><button class="x" aria-label="${R('cancel')}">${glyph('close')}</button></div>`
    + (retry ? `<button class="tbtn retry" type="button">${R('retry')}</button>` : '');
  panel.querySelector('.rhint').textContent = R(key);
  panel.querySelector('.x').onclick = () => { if (tool && preparingTool) setTool(tool); reset(); };
  if (retry) panel.querySelector('.retry').onclick = retry;
  panel.hidden = false; placePanel();
}
async function prepareTool() {
  const id = ++requestId;
  preparingTool = true; status('loading');
  try {
    await prepareNetwork();
    if (id !== requestId || !tool) return;
    preparingTool = false; statusView = null; panel.hidden = true;
  } catch (error) {
    if (id !== requestId || !tool) return;
    console.warn('route unavailable:', error);
    status('loadFailed', prepareTool);
  }
}
let named_ = [];
// ---------- the trip tool (user 11-06) ----------
// The trip button is a train / car switch: press one half and draw a trip with it (public transport or driving); press
// the other half later and the same trip is worked out the other way. While drawing nothing is worked out: the stroke
// is only a smooth line of highlighter following the pointer (user 11-06: smooth, a curve, not straight bits). On
// release it snaps: the start is the place or station where you pressed (or that point), the end where you let go,
// and every place the line passed close to is a stop on the way, in the order you drew them, for its stay time. Then the line fades into the real route. The view stays put.
const SNAP = { spot: 26, sta: 16 }, END_SNAP = 40;
const history = createTripHistory();
let editorOpen = false;
let tool = null, btns = {}, chips = {}, tip, svg, stroke = null, lastDist = 60, lastStops = null, lastMode = 'rail', raf = 0;
function targets() {
  const out = [], seen = new Set();
  const add = (place, el) => { if (!place || seen.has(place.id)) return; seen.add(place.id); out.push({ ...placeToStop(place), ...(el ? { el } : {}) }); };
  PLACES.all.forEach(place => {
    const view = placeViewById(place.id), r = view?.el?.getBoundingClientRect();
    if (r?.width > 0 && !view.el.classList.contains('gone')) add(place, view.el);
  });
  (D.network.hubs || []).forEach(([name]) => add(placeById(stationPlaceId(name))));
  if (lastDist < 30) D.network.stations.forEach(([n, name, kind]) => {
    if (!'rs'.includes(kind)) return;
    const place = placeById(stationPlaceId(name));
    if (place) add(place);
    else if (!seen.has(name)) { seen.add(name); out.push({ ll: N[n], name, station: true, stay: 0 }); }
  });
  return out;
}
const toScreen = ll => { const [x, z] = P(...ll); v.set(x, groundY(x, z), z).project(camera); return v.z < 1 ? [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] : null; };
// a place is aimed at by its flag (the tip of its tail), a station by its spot on the ground
const screenOf = t => { if (t.el) { const r = t.el.getBoundingClientRect(); if (r.width > 0) return [r.left + r.width / 2, r.bottom]; } return toScreen(t.ll); };
const groundAtPx = (cx, cy) => { const p = aim(cx, cy).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -SURF), new THREE.Vector3()); return p && toLonLat(p.x, p.z); };
const reachable = ll => { if (tool === 'car') return carGraph().candidates(ll).size > 0; const a = access(ll); return a.length && a[0][1] < 6; };
// the stroke as a smooth curve: points thinned to every few pixels, then a Catmull-Rom spline drawn as Bézier pieces
function curve(p) {
  if (p.length < 2) return '';
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d;
}
// The stroke itself: perfect-freehand (the stroke library tldraw and Excalidraw use; user 11-06: use a proven good
// stroke), a filled outline with a natural swell and taper, white edge. Loaded from the CDN on its own, so if it cannot
// load the map still works and the line falls back to the plain smooth curve above.
let freehand = null;
import('https://cdn.jsdelivr.net/npm/perfect-freehand@1.2.2/dist/esm/index.mjs').then(m => { freehand = m.getStroke; }).catch(() => {});
const PF = { size: 11, thinning: .5, smoothing: .6, streamline: .5, simulatePressure: true, start: { taper: 14, cap: true }, end: { taper: 0, cap: true } };
function outline(o) {
  if (!o.length) return '';
  const f = n => n.toFixed(1); let d = `M${f(o[0][0])} ${f(o[0][1])} Q`;
  for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; d += ` ${f(a[0])} ${f(a[1])} ${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`; }
  return d + ' Z';
}
function drawInk() {
  raf = 0; if (!stroke) return;
  const p = stroke.raw.map(toScreen).filter(Boolean);
  if (freehand) { const d = outline(freehand(p, PF)); svg.innerHTML = d ? `<path d="${d}" class="pf"/>` : ''; return; }
  const d = curve(p);
  svg.innerHTML = d ? `<path d="${d}" class="hl0"/><path d="${d}" class="hl"/><path d="${d}" class="hl2"/>` : '';
}
const inkSoon = () => { if (!raf) raf = requestAnimationFrame(drawInk); };
// While drawing, what the line will snap to lights up (user 11-06: so you can see where it is going), by the same rules
// as on release but only by distances on screen, nothing worked out: the start's name as you press, each place the
// line passes (its flag grows with a yellow ring), and the station or place under the pointer that would be the end.
function chip(el, t, p, cls) {
  if (!t || !p) { el.hidden = true; return; }
  el.hidden = false; el.className = 'rchip ' + cls; el.textContent = stopName(t);
  // a place's name goes just under its flag's tail (the flag keeps its own name in view), a station's just above it
  el.style.transform = t.spot ? `translate(${p[0]}px,${p[1] + 6}px) translate(-50%,0)` : `translate(${p[0]}px,${p[1] - 10}px) translate(-50%,-100%)`;
}
function nearestTo(q, reach) {
  let b = null;
  stroke.T.forEach(x => { if (!x.p) return; const d = Math.hypot(x.p[0] - q[0], x.p[1] - q[1]), w = x.t.spot ? d * .7 : d; if (d < reach && (!b || w < b.w)) b = { w, x }; });
  return b && b.x;
}
const segDist = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0; return Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); };
function clearHints() { document.querySelectorAll('.pin.tripnear').forEach(e => e.classList.remove('tripnear')); chips.a.hidden = chips.b.hidden = true; }
function strokeDown(e) {
  if (e.isPrimary === false) { if (stroke) cancelStroke(); return; }
  if (!tool || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || S.spaceDown || stroke) return;
  if (!graphReady) return; // the loading/retry panel owns the tool until its graph is ready
  const ll = groundAtPx(e.clientX, e.clientY); if (!ll) return;
  const previous = { stops: lastStops ? copyStops(lastStops) : null, mode: lastMode };
  e.preventDefault(); reset({ forget: false }); svg.classList.remove('fade'); clearHints();
  renderer.domElement.setPointerCapture?.(e.pointerId);
  S.dragged = false;
  stroke = { pointerId: e.pointerId, previous, raw: [ll], last: [e.clientX, e.clientY], T: targets().map(t => ({ t, p: screenOf(t) })) };
  const s0 = nearestTo([e.clientX, e.clientY], END_SNAP); stroke.start = s0;
  chip(chips.a, s0 && s0.t, s0 && s0.p, 'a');
}
function strokeMove(e) {
  if (!stroke || e.pointerId !== stroke.pointerId) return;
  if (Math.hypot(e.clientX - stroke.last[0], e.clientY - stroke.last[1]) < 2) return;
  S.dragged = true;
  const prev = stroke.last, q = [e.clientX, e.clientY]; stroke.last = q;
  const ll = groundAtPx(e.clientX, e.clientY); if (ll) { stroke.raw.push(ll); inkSoon(); }
  // places the line has passed
  stroke.T.forEach(x => { if (x.t.spot && x.p && x !== stroke.start && !x.hit && segDist(x.p, prev, q) < SNAP.spot) { x.hit = true; x.t.el?.classList.add('tripnear'); } });
  // what would be the end if you let go here
  const end = nearestTo(q, END_SNAP); chip(chips.b, end && end !== stroke.start && end.t, end && end.p, 'b');
  // the route so far, live (user 11-06, like dragging a route in Google Maps): as soon as the pointer rests, and now
  // and then while it moves; dashed until you let go
  clearTimeout(stroke.idle); stroke.idle = setTimeout(preview, 140);
  if (performance.now() - (stroke.at || 0) > 650) preview();
  moveTip(q);
}
let previewObjs = [];
function dropPreview() { svg && svg.classList.remove('live'); previewObjs.forEach(o => { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }); previewObjs = []; }
function preview() {
  if (!stroke) return; stroke.at = performance.now();
  const stops = snapStops(stroke.raw);
  const key = stops.map(t => stopName(t) || t.ll.map(v => v.toFixed(3)).join()).join('>') + tool;
  if (key === stroke.key) return; stroke.key = key;
  dropPreview();
  if (stops.length < 2) { tip.hidden = true; return; }
  const r = plan(stops, tool || 'rail'); if (!r) { tip.textContent = R('noCarRouteShort'); tip.hidden = false; return; }
  const n0 = drawn.length, dash = Math.max(.08, lastDist * .012);
  r.legs.forEach(l => { if (l.m === 'stay') return; if (l.m === 'shin') onDrawnShinkansen(l); lineOf(l.pts, 0xffffff, l.m === 'xfer' ? 5 : 8); lineOf(l.pts, LEG[l.m].c, l.m === 'xfer' ? 3 : 5, l.m === 'xfer' ? true : dash); });
  previewObjs = drawn.splice(n0); svg.classList.add('live'); // the stroke steps back so the live route reads through it
  const fr = fares(r.legs);
  tip.textContent = about(hm(r.minutes)) + (fr && fr.total ? ' · ' + (fr.est ? about(yen(fr.total)) : yen(fr.total)) : ''); tip.hidden = false;
}
function moveTip(q) { tip.style.transform = `translate(${q[0] + 18}px,${q[1] + 14}px)`; }
// on release: which places and stations the line went by, in order along it
function snapStops(raw) {
  const pts = raw.map(toScreen).filter(Boolean); if (pts.length < 2) return [];
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const near = (q) => { let best = [1e9, 0]; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0, d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); if (d < best[0]) best = [d, cum[i] + t * Math.sqrt(L)]; } return best; };
  const T = targets().map(t => ({ t, p: screenOf(t) })).filter(x => x.p);
  const endAt = (q) => { let b = null; T.forEach(x => { const d = Math.hypot(x.p[0] - q[0], x.p[1] - q[1]), w = x.t.spot ? d * .7 : d; if (d < END_SNAP && (!b || w < b.w)) b = { w, t: x.t }; }); return b && b.t; };
  const first = endAt(pts[0]) || (reachable(raw[0]) ? { ll: raw[0] } : null), lastT = endAt(pts[pts.length - 1]) || (reachable(raw[raw.length - 1]) ? { ll: raw[raw.length - 1] } : null);
  const mid = [];
  // on the way only places count (a station on the way would cut the trip into pieces, each with its own wait)
  T.forEach(x => { if (x.t === first || x.t === lastT || !x.t.spot) return; const [d, at] = near(x.p); if (d < SNAP[x.t.spot ? 'spot' : 'sta']) mid.push({ t: x.t, at, d }); });
  mid.sort((a, b) => a.at - b.at);
  // two stops close along the line are one: keep the one the line came closest to
  const kept = []; mid.forEach(m => { const k = kept[kept.length - 1]; if (k && m.at - k.at < 14) { if (m.d < k.d) kept[kept.length - 1] = m; } else kept.push(m); });
  return [first, ...kept.map(m => m.t), lastT].filter(Boolean);
}
// the trip along those stops, by public transport or by car
function plan(stops, mode) {
  if (mode === 'car') return carTrip(stops);
  const legs = []; let minutes = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i], r = route(a.ll, b.ll), f = r.legs[0], l = r.legs[r.legs.length - 1];
    if (a.name && f && f.m === 'xfer') f.label = f.to != null && nameAt(f.to) ? R('fromTo', { from: stopName(a), to: stationName(nameAt(f.to)) }) : R('from', { name: stopName(a) });
    if (b.name && l && l.m === 'xfer') l.label = R('to', { name: stopName(b) });
    legs.push(...r.legs); minutes += r.minutes;
    if (b.stay > 0 && i < stops.length - 1) { legs.push({ m: 'stay', name: b.name, minutes: b.stay, pts: [] }); minutes += b.stay; }
  }
  return { legs, minutes };
}
function showTrip(stops, mode, remember = false) {
  if (!Array.isArray(stops) || stops.length < 2) return;
  if (remember) history.push(lastStops, lastMode);
  lastStops = copyStops(stops); lastMode = mode; statusView = null;
  clear();
  const a = lastStops[0], b = lastStops[lastStops.length - 1];
  named_ = lastStops.filter(s => s.name).map(s => s.ll); A = a.ll; B = b.ll;
  mark(a.ll, stopName(a) || R('start'), a.name ? 'end-n a' : 'end a'); mark(b.ll, stopName(b) || R('end'), b.name ? 'end-n b' : 'end b');
  const result = plan(lastStops, mode);
  if (result) { show(result); dimTransport(true); }
  else {
    panel.innerHTML = `<div class="rhead"><span class="rhint" role="status">${R('noCarRoute')}</span><button class="x" aria-label="${R('clear')}">${glyph('close')}</button></div>${editorMarkup()}<p class="fine">${R('noCarRouteHelp')}</p>`;
    panel.querySelector('.x').onclick = () => reset(); bindEditor(); dimTransport(false);
  }
  panel.hidden = false; placePanel(); emit('trip'); // retain endpoints and edits even when no route exists
}
function strokeUp(event) {
  if (!stroke || (event && event.pointerId !== stroke.pointerId)) return;
  const st = stroke; clearTimeout(st.idle); stroke = null; clearHints(); dropPreview(); tip.hidden = true;
  if (st.pointerId != null && renderer.domElement.hasPointerCapture?.(st.pointerId)) renderer.domElement.releasePointerCapture(st.pointerId);
  const stops = snapStops(st.raw).slice(0, 24);
  svg.classList.add('fade'); setTimeout(() => { if (!stroke) svg.innerHTML = ''; }, 600);
  if (stops.length < 2) { if (st.previous?.stops) showTrip(st.previous.stops, st.previous.mode); return; }
  const id = ++requestId, mode = tool || 'rail';
  pendingTrip = { stops, mode };
  tripTimer = setTimeout(() => {
    if (id !== requestId) return;
    tripTimer = null; pendingTrip = null; showTrip(stops, mode, true);
  }, 30);
}
function cancelStroke(event) {
  if (!stroke || (event?.pointerId != null && event.pointerId !== stroke.pointerId)) return;
  const st = stroke; clearTimeout(st.idle); stroke = null;
  if (st.pointerId != null && renderer.domElement.hasPointerCapture?.(st.pointerId)) renderer.domElement.releasePointerCapture(st.pointerId);
  svg.innerHTML = ''; clearHints(); dropPreview(); tip.hidden = true;
  S.dragged = true;
  if (st.previous?.stops) showTrip(st.previous.stops, st.previous.mode);
  else reset({ forget: false });
}

const escapeRouteText = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
function editorMarkup() {
  if (!lastStops) return '';
  const rows = lastStops.map((stop, index) => {
    const name = escapeRouteText(stopName(stop) || R(index === 0 ? 'start' : index === lastStops.length - 1 ? 'end' : 'point'));
    const button = (action, label, text, disabled) => `<button type="button" data-edit="${action}" data-index="${index}" aria-label="${escapeRouteText(R(label, { name }))}" title="${escapeRouteText(R(label, { name }))}"${disabled ? ' disabled' : ''}>${text}</button>`;
    return `<li><div class="stop-name"><span>${index + 1}</span><b>${name}</b></div><div class="stop-actions">`
      + button('up', 'moveUp', '↑', index === 0) + button('down', 'moveDown', '↓', index === lastStops.length - 1) + button('remove', 'removeStop', '×', lastStops.length <= 2)
      + (index > 0 && index < lastStops.length - 1 ? `<label class="stop-stay">${R('stayMinutes')}<input type="number" min="0" max="480" step="5" value="${stop.stay || 0}" data-stay="${index}" aria-label="${escapeRouteText(R('stayAt', { name }))}"></label>` : '') + '</div></li>';
  }).join('');
  return `<div class="trip-actions"><button type="button" data-undo${history.size ? '' : ' disabled'}>${R('undo')}</button></div><details class="stop-editor"${editorOpen ? ' open' : ''}><summary>${R('editStops', { n: lastStops.length })}</summary><ol>${rows}</ol></details>`;
}
function bindEditor() {
  const details = panel.querySelector('.stop-editor');
  if (details) details.ontoggle = () => { editorOpen = details.open; };
  const undo = panel.querySelector('[data-undo]'); if (undo) undo.onclick = undoTrip;
  panel.querySelectorAll('[data-edit]').forEach(button => button.onclick = () => {
    const action = button.dataset.edit, index = Number(button.dataset.index);
    if (!changeStop(action, index)) return;
    const next = Math.min(lastStops.length - 1, index + (action === 'up' ? -1 : action === 'down' ? 1 : 0));
    const target = panel.querySelector(`[data-edit="${action}"][data-index="${next}"]`);
    (target && !target.disabled ? target : panel.querySelector('.stop-editor summary'))?.focus();
  });
  panel.querySelectorAll('[data-stay]').forEach(input => input.onchange = () => {
    if (!input.checkValidity()) { input.reportValidity(); return; }
    const index = Number(input.dataset.stay);
    changeStop('stay', index, Number(input.value));
    panel.querySelector(`[data-stay="${index}"]`)?.focus();
  });
}
export function changeStop(action, index, value) {
  if (!lastStops) return false;
  const stops = editStops(lastStops, action, index, value); if (!stops) return false;
  editorOpen = true; showTrip(stops, lastMode, true); return true;
}
export function undoTrip() {
  const prior = history.pop(); if (!prior) return false;
  cancelStroke();
  if (prior.stops) showTrip(prior.stops, prior.mode);
  else reset({ remember: false });
  return true;
}
export function captureTrip() {
  if (!lastStops) return null;
  return { mode: lastMode, stops: lastStops.map(s => ({ ...(s.placeId ? { id: s.placeId } : {}), point: [...s.ll], stay: s.stay || 0 })) };
}
export async function restoreTrip(trip) {
  cancelStroke(); reset({ remember: false }); history.clear();
  if (!trip) return true;
  const id = ++requestId;
  status('loading');
  try {
    await prepareNetwork(); if (id !== requestId) return false;
    const stops = trip.stops.map(stop => {
      const place = placeById(stop.id);
      return place ? { ...placeToStop(place, stop.stay), ...(stop.point ? { ll: [...stop.point] } : {}) } : stop.point ? { ll: [...stop.point], stay: stop.stay || 0 } : null;
    });
    if (stops.some(stop => !stop) || stops.length < 2) { status('shareUnavailable'); return false; }
    showTrip(stops, trip.mode); return true;
  } catch (error) {
    if (id === requestId) status('loadFailed', () => restoreTrip(trip));
    return false;
  }
}
function setTool(mode) {
  // the same half again: put the tool away; the other half: switch, and an open trip is worked out the other way
  const hadTrip = A || tripTimer !== null, queued = pendingTrip;
  ++requestId; clearTimeout(tripTimer); tripTimer = null; pendingTrip = null;
  const was = tool; tool = was === mode ? null : mode; S.trainTool = !!tool;
  Object.entries(btns).forEach(([k, b]) => { b.classList.toggle('on', k === tool); b.setAttribute('aria-pressed', String(k === tool)); });
  document.body.classList.toggle('train-tool', !!tool);
  document.body.classList.remove('cur-train', 'cur-car'); if (tool) document.body.classList.add('cur-' + (tool === 'car' ? 'car' : 'train'));
  svg.classList.toggle('car', tool === 'car');
  glowTransport(tool === 'rail' ? .85 : 0);
  if (stroke) cancelStroke();
  if (!tool && preparingTool) reset();
  if (tool && !graphReady) return prepareTool();
  if (queued) {
    if (tool) showTrip(queued.stops, tool, true);
    else if (lastStops) showTrip(lastStops, lastMode);
    return;
  }
  if (tool && tool !== lastMode && lastStops && hadTrip) showTrip(lastStops, tool, true);
}
function renderToolText() {
  Object.entries(btns).forEach(([key, button]) => { const text = R(key + 'Tool'); button.setAttribute('aria-label', text); button.title = text; });
}
// the button: train / car, one switch (user 11-06)
const ICON = {
  rail: `<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect x="8" y="3" width="16" height="20" rx="5" fill="#f7f6f1" stroke="#24425a" stroke-width="1.9"/><rect x="10.5" y="6" width="11" height="7" rx="2" fill="#5a7fa0"/><rect x="8.9" y="15.2" width="14.2" height="2.2" fill="#22a35a"/><circle cx="12" cy="19.6" r="1.4" fill="#ffd23f" stroke="#24425a" stroke-width=".8"/><circle cx="20" cy="19.6" r="1.4" fill="#ffd23f" stroke="#24425a" stroke-width=".8"/><path d="M11 23 L8.5 28 M21 23 L23.5 28" stroke="#24425a" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  car: `<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M5 22 v-5 c0-1.6 .8-2.7 2.2-3.2 l2-5.3 c.5-1.3 1.6-2 3-2 h7.6 c1.4 0 2.5 .7 3 2 l2 5.3 c1.4 .5 2.2 1.6 2.2 3.2 v5 z" fill="#8a6fd6" stroke="#24425a" stroke-width="1.9" stroke-linejoin="round"/><path d="M10.6 13.5 l1.6-4.3 c.2-.5 .6-.8 1.1-.8 h7.4 c.5 0 .9 .3 1.1 .8 l1.6 4.3 z" fill="#e8f1f7"/><circle cx="9.5" cy="17.5" r="1.5" fill="#ffd23f"/><circle cx="22.5" cy="17.5" r="1.5" fill="#ffd23f"/><rect x="6.5" y="22" width="4" height="4" rx="1" fill="#24425a"/><rect x="21.5" y="22" width="4" height="4" rx="1" fill="#24425a"/></svg>`,
};

export function initRoute() {
  panel = document.createElement('div'); panel.className = 'rpanel'; panel.hidden = true; document.body.appendChild(panel);
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'rink'); document.body.appendChild(svg);
  tip = document.createElement('div'); tip.className = 'rtip'; tip.hidden = true; document.body.appendChild(tip);
  ['a', 'b'].forEach(k => { chips[k] = document.createElement('div'); chips[k].className = 'rchip'; chips[k].hidden = true; document.body.appendChild(chips[k]); });
  const sw = document.createElement('div'); sw.className = 'tripsw'; sw.id = 'nTrip';
  sw.innerHTML = `<button data-k="rail" aria-pressed="false">${ICON.rail}</button><span class="sl" aria-hidden="true"></span><button data-k="car" aria-pressed="false">${ICON.car}</button>`;
  sw.querySelectorAll('button').forEach(b => { btns[b.dataset.k] = b; b.onclick = () => setTool(b.dataset.k); });
  document.querySelector('.nav').appendChild(sw);
  renderToolText();
  on('lang', () => {
    renderToolText();
    if (statusView && !panel.hidden) { status(statusView.key, statusView.retry); return; }
    // Names on an open trip are derived from the retained source names, not the previous language.
    if (lastStops && A && !panel.hidden) showTrip(lastStops, lastMode);
  });
  // hovering the train lights the lines up for a moment: it is about them
  btns.rail.addEventListener('mouseenter', () => { if (tool !== 'rail') { glowTransport(.9); setTimeout(() => { if (tool !== 'rail') glowTransport(0); }, 700); } });
  renderer.domElement.addEventListener('pointerdown', strokeDown);
  addEventListener('pointermove', strokeMove); addEventListener('pointerup', strokeUp);
  addEventListener('pointercancel', cancelStroke);
  addEventListener('blur', () => { S.spaceDown = false; cancelStroke(); });
  document.addEventListener?.('visibilitychange', () => { if (document.hidden) { S.spaceDown = false; cancelStroke(); } });
  addEventListener('resize', () => panel.hidden || placePanel());
  addEventListener('keydown', e => {
    if (e.target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && history.size) { e.preventDefault(); undoTrip(); return; }
    if (e.code === 'Space') { S.spaceDown = true; if (tool) e.preventDefault(); }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (stroke) cancelStroke(); else if (tool) setTool(tool); else if (A && !S.current && !S.place) reset(); else return;
      e.preventDefault?.();
    }
  });
  addEventListener('keyup', e => { if (e.code === 'Space') S.spaceDown = false; });
}

const v = new THREE.Vector3();
export function updateRoute(dist) {
  lastDist = dist; if (stroke) inkSoon();
  if (!marks.length) return;
  const width = innerWidth, height = innerHeight, far = dist > 22;
  for (const m of marks) {
    v.copy(m.pos).project(camera);
    const vis = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    if (m.visible !== vis) {
      m.el.style.display = vis ? '' : 'none';
      m.visible = vis;
    }
    if (!vis) continue;
    if (m.via && m.far !== far) {
      m.el.classList.toggle('far', far);
      m.far = far;
    }
    const x = (v.x + 1) / 2 * width, y = (1 - v.y) / 2 * height;
    if (m.screenX === x && m.screenY === y) continue;
    m.el.style.transform = `translate(${x}px,${y}px) ${m.via ? 'translate(-5px,-50%)' : 'translate(-50%,-100%)'}`;
    m.screenX = x;
    m.screenY = y;
  }
}
