// Trip mode (user 11-13): a planned trip for guests, opened by a link (?trip=<id>, data/trips/<id>.json). A panel lists
// the trip day by day; a click on a day flies the camera there, lights that day's places and the way between them, and
// fades the rest. Text follows the trip's own language (the first trip is in English for guests).
// Places outside Niigata: the Aizu basin is drawn (beyond-local.js), so its stops stand where they really are; for a
// place further out a stop of kind "entry" can stand where the trip crosses the border, with a marker saying where it
// comes from. Legs follow the roads (the planner's drive estimate, route.js) once the road graph is ready, with a
// rough distance and time; a leg's `via` is a known way the graph does not have (the expressway out of Aizu).
// The camera (user 11-13: it must not bob): every view looks the same way and from the same tilt as the map's home
// view, and the distance stays inside the map's limits, so a flight is one smooth glide and nothing settles after it.
// Drawing: only overlays (Line2 at constant screen width, DOM labels in the place-flag style of js/route.js); the base
// map is not touched. Stops left uncertain carry a "TBC" note in the data and the panel shows it.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { scene, camera, controls, renderer, P, SURF, HOME_POS, HOME_TGT } from './scene.js';
import { showLayer } from './far-layers.js';
import { cloudControls } from './cloud-cards.js';
import { SEASON_SNOW_LINES, SNOW_LINE } from './ground.js';
import { SEASON_KEYS } from './season-transition.js';
import { VIEW } from './render-policy.js';
import { TRIP_MOTION, tripClockRun, reducedMotion, flightEase } from './motion-law.js';
import { driveRoute } from './route.js';
import { reserveTripModels, buildTripModels, updateTripModels, focusTripModel, tripModelTop, tripModelOf, tripModelSpot } from './trip-models.js';
import { localModelOf } from './beyond-local.js';
import { pictureOf } from './icons.js';
import { glyph } from './glyphs.js';
import { heightAtXZ } from './relief.js';
import { stopCameraMotion, onCameraInteraction } from './camera.js';
import { setPeriod, setPresentationHour, setSunDeclination, DAY, DAY_STATE } from './daytime.js';
import { fetchResource } from './resource-loader.js';
import { D, SPOTS } from './data.js';
import { S, $, L, on } from './state.js';

import { KIND, checkTrip, tripPath, dayStops, dayLabel } from './trip-plan.js';
import { splitRoutePath } from './trip-route-path.js';
import { useTripSounds, tripLoop, tripPlay, tripStop, tripPace } from './sound.js';
import { tripShareURL } from './share-state.js';
export { tripIdFrom, chosenTrip } from './trip-plan.js';
const hex = c => '#' + c.toString(16).padStart(6, '0');

export async function loadTrip(id) {
  return fetchResource(new URL(`../data/trips/${id}.json`, import.meta.url), { optional: true, fallback: () => null });
}

// ---------- on the map ----------
let trip = null, panel = null, current = -1, marks = [], lines = [], mats = [];
const T = (key, values = {}) => L(D.ui.trip?.[key] ?? key).replace(/\{(\w+)\}/g, (t, n) => values[n] ?? t);
const stopById = id => trip.stops.find(s => s.id === id);
const groundAt = ([lon, lat], lift = .06) => { const [x, z] = P(lon, lat); return new THREE.Vector3(x, SURF + Math.max(0, heightAtXZ(x, z)) + lift, z); };

// along a real way (a road, or a leg's `via`): on the ground, point by point, close enough to follow the hills
function along(pts, out = [], lift = ROAD_LIFT) {
  for (let k = 1; k < pts.length; k++) {
    const pa = groundAt(pts[k - 1], lift), pb = groundAt(pts[k], lift), n = Math.max(1, Math.ceil(pa.distanceTo(pb) / .08));
    for (let i = out.length ? 1 : 0; i <= n; i++) {
      const p = pa.clone().lerp(pb, i / n); p.y = SURF + Math.max(0, heightAtXZ(p.x, p.z)) + lift; out.push(p.x, p.y, p.z);
    }
  }
  return out;
}
// The route is a trail on a travel map, not a navigation line (user 11-19: it looked like a sat-nav): a white ribbon
// with warm dashes along it for a drive and small teal dots for a walk, always the same size on screen; where a hill
// hides it a faint copy still shows through, so the way never breaks off; while it is travelled the dashes run the way
// the guests go, and what is behind them turns grey. Bits outside the road graph (across a square, the way out of
// Aizu) have no ribbon. The way still to come today is thinner; the next one is full width.
const ROAD_LIFT = .03;
const ROUTE = { car: { casing: 0xffffff, fill: 0xff6b4a }, walk: { casing: 0xffffff, fill: 0x12a59b }, done: { casing: 0xf3f0e8, fill: 0xa9b3bd },
  // at night the light grey read as the brightest line on the map (and the night's glow, night-grade.js, lit it up):
  // the way behind the guests darkens with the night, so the way ahead stays the one that stands out
  doneNight: { casing: 0x2f3742, fill: 0x5f6b78 } };
// dashes in screen pixels (the materials' dashScale follows the view's distance, updateTripMode)
const DASH = { car: { dash: 15, gap: 10, run: 42 }, walk: { dash: 5, gap: 8, run: 18 } };
const dashOf = by => DASH[by === 'walk' ? 'walk' : 'car'];
const doneMats = []; let doneNight = -1;
function darkenDone() {
  const k = Math.round(DAY_STATE.night * 50) / 50; if (k === doneNight) return; doneNight = k;
  for (const [m, part] of doneMats) m.color.setHex(ROUTE.done[part]).lerp(new THREE.Color(ROUTE.doneNight[part]), k);
}
const WIDE = { casing: 12, fill: 6, xray: 5, thinCasing: 8, thinFill: 4 };
function addLine() {
  const group = new THREE.Group(); group.visible = false; group.userData.state = 'off'; scene.add(group); return group;
}
function lineOf(geometry, color, width, { opacity = 1, dashed = false, depthTest = true, order = 5, dash = 6, gap = 8 } = {}, Line = Line2) {
  const material = new LineMaterial({ color, linewidth: width, worldUnits: false, depthTest, depthWrite: false, transparent: true, opacity, dashed, dashSize: dash, gapSize: gap });
  const line = new Line(geometry, material); line.renderOrder = order; line.frustumCulled = false;
  if (dashed) line.computeLineDistances();
  mats.push(material); return line;
}
function drawLeg(group, route, by) {
  const st = ROUTE[by] || ROUTE.car, path = [], parts = [], dots = { dashed: true, ...dashOf(by) }, off = { dashed: true, dash: 4, gap: 7 };
  let total = 0, last = null;
  for (const section of splitRoutePath(route)) {
    const pts = along(section.pts); if (pts.length < 6) continue;
    for (let i = path.length ? 3 : 0; i < pts.length; i++) path.push(pts[i]);
    const cum = []; // distance along the ground from the leg's start, as the drive measures it
    for (let i = 0; i < pts.length; i += 3) { if (last) total += Math.hypot(pts[i] - last[0], pts[i + 2] - last[1]); cum.push(total); last = [pts[i], pts[i + 2]]; }
    const road = section.kind === 'road', geometry = new LineGeometry(); geometry.setPositions(pts);
    const done = new LineGeometry(); done.setPositions(pts); done.instanceCount = 0;
    const lines = road ? {
      xray: lineOf(geometry, st.fill, WIDE.xray, { opacity: .35, depthTest: false, order: 4 }),
      casing: lineOf(geometry, st.casing, WIDE.casing, { order: 5 }),
      fill: lineOf(geometry, st.fill, WIDE.fill, { order: 6, ...dots }),
      doneXray: lineOf(done, ROUTE.done.fill, WIDE.xray, { opacity: .35, depthTest: false, order: 4 }),
      doneCasing: lineOf(done, ROUTE.done.casing, WIDE.casing, { order: 7 }),
      doneFill: lineOf(done, ROUTE.done.fill, WIDE.fill, { order: 8, ...dots })
    } : {
      xray: lineOf(geometry, st.fill, WIDE.xray, { opacity: .3, depthTest: false, order: 4, ...off }),
      fill: lineOf(geometry, st.fill, WIDE.fill * .8, { order: 6, ...off }),
      doneXray: lineOf(done, ROUTE.done.fill, WIDE.xray, { opacity: .3, depthTest: false, order: 4, ...off }),
      doneFill: lineOf(done, ROUTE.done.fill, WIDE.fill * .8, { order: 8, ...off })
    };
    Object.values(lines).forEach(l => group.add(l));
    for (const k of DONE) if (lines[k]) doneMats.push([lines[k].material, lines[k].material.color.getHex() === ROUTE.done.fill ? 'fill' : 'casing']);
    doneNight = -1;
    parts.push({ road, cum, pts, geometry, done, lines });
  }
  parts.forEach(p => { p.total = total; });
  Object.assign(group.userData, { path, parts, by, ready: path.length >= 6 });
  setLegState(group, group.userData.state); materialsDirty = true;
}
// off, todo (today, still ahead: thin), next (the way on from here: full), active (being driven), done (grey)
function setLegState(group, state) {
  const u = group.userData; u.state = state; group.visible = state !== 'off' && state !== 'todo' && !!u.ready; // (todo: drawn together, drawAhead)
  ahead.dirty = true;
  const thin = state === 'todo' || state === 'done';
  for (const p of u.parts || []) {
    const { casing, fill, doneCasing, doneFill } = p.lines;
    if (casing) { casing.visible = state !== 'done'; casing.material.linewidth = thin ? WIDE.thinCasing : WIDE.casing; }
    fill.visible = state !== 'done'; fill.material.linewidth = (thin ? WIDE.thinFill : WIDE.fill) * (p.road ? 1 : .8);
    if (doneCasing) doneCasing.material.linewidth = thin ? WIDE.thinCasing : WIDE.casing;
    doneFill.material.linewidth = (thin ? WIDE.thinFill : WIDE.fill) * (p.road ? 1 : .8);
    p.state = state; setDone(p, state === 'done' ? Infinity : 0);
  }
}
// The ways still to come today (thin, nothing travelled on them) are many and all look alike: the whole trip shows
// every leg that way, and each part of a leg drew two or three lines of its own (measured on the whole trip: 172 lines
// of the picture's 1026 draws). They are drawn together instead: one set of lines per look (a drive or a walk, on the
// road or off it), put together again only when which legs lie ahead changes (a day or a step chosen), never in a drive.
const ahead = { group: null, looks: new Map(), key: null, dirty: true };
function drawAhead() {
  ahead.dirty = false;
  const legs = lines.filter(l => l.line.userData.state === 'todo' && l.line.userData.ready), key = legs.map(l => lines.indexOf(l)).join();
  if (key === ahead.key) return; ahead.key = key;
  const sets = new Map(); // look -> the parts' points as separate segments (a, b, b, c ...)
  for (const l of legs) for (const p of l.line.userData.parts) {
    const k = l.line.userData.by + (p.road ? '|road' : '|off'); let seg = sets.get(k); if (!seg) sets.set(k, seg = []);
    for (let i = 3; i < p.pts.length; i += 3) seg.push(p.pts[i - 3], p.pts[i - 2], p.pts[i - 1], p.pts[i], p.pts[i + 1], p.pts[i + 2]);
  }
  if (!ahead.group) { ahead.group = new THREE.Group(); ahead.group.name = 'trip-ways-ahead'; scene.add(ahead.group); }
  for (const [k, look] of ahead.looks) if (!sets.has(k)) look.forEach(l => { l.visible = false; });
  for (const [k, seg] of sets) {
    const geometry = new LineSegmentsGeometry(); geometry.setPositions(seg);
    let look = ahead.looks.get(k);
    if (!look) { // the same looks as a leg's own lines in its thin state (drawLeg, setLegState)
      const [by, where] = k.split('|'), st = ROUTE[by] || ROUTE.car, dots = { dashed: true, ...dashOf(by) }, off = { dashed: true, dash: 4, gap: 7 };
      look = where === 'road' ? [
        lineOf(geometry, st.fill, WIDE.xray, { opacity: .35, depthTest: false, order: 4 }, LineSegments2),
        lineOf(geometry, st.casing, WIDE.thinCasing, { order: 5 }, LineSegments2),
        lineOf(geometry, st.fill, WIDE.thinFill, { order: 6, ...dots }, LineSegments2)
      ] : [
        lineOf(geometry, st.fill, WIDE.xray, { opacity: .3, depthTest: false, order: 4, ...off }, LineSegments2),
        lineOf(geometry, st.fill, WIDE.thinFill * .8, { order: 6, ...off }, LineSegments2)
      ];
      ahead.looks.set(k, look); look.forEach(l => ahead.group.add(l)); materialsDirty = true;
    } else {
      look[0].geometry.dispose();
      look.forEach(l => { l.geometry = geometry; if (l.material.dashed) l.computeLineDistances(); });
    }
    look.forEach(l => { l.visible = true; });
  }
}
// at: how far along the leg the guests have come, from its start (back: from its end, a leg driven the other way)
const DONE = ['doneXray', 'doneCasing', 'doneFill'];
function useGeometry(line, geometry) {
  if (line && line.geometry !== geometry) { line.geometry = geometry; if (line.material.dashed) line.computeLineDistances(); }
}
function setDone(p, at, back = false) {
  const last = p.cum.length - 1; let n = 0;
  if (at === Infinity) n = last;
  else if (!back) while (n < last && p.cum[n + 1] <= at) n++;
  else while (n < last && p.total - p.cum[last - n - 1] <= at) n++;
  // A copy is drawn from its first point on (instanceCount: that many segments). The grey is the travelled part: a
  // copy from the leg's start, or from its end for a leg driven the other way. The see-through copy shows only the way
  // still ahead while it is driven (where it was blue under the grey, trees and hills mixed the two into a blue-grey
  // speckle): the other copy, the way the guests go, for the segments left.
  const driving = at !== Infinity && p.state === 'active', geometry = back && driving ? backOf(p) : p.done;
  for (const k of DONE) useGeometry(p.lines[k], geometry);
  const ahead = !driving ? p.geometry : back ? p.done : backOf(p);
  useGeometry(p.lines.xray, ahead);
  if (driving) ahead.instanceCount = last - n;
  p.lines.xray.visible = p.state !== 'done' && (!driving || n < last);
  if (geometry.instanceCount === n && p.shown === n > 0) return;
  geometry.instanceCount = n; p.shown = n > 0; for (const k of DONE) if (p.lines[k]) p.lines[k].visible = n > 0;
}
function backOf(p) {
  if (!p.back) {
    const r = []; for (let i = p.pts.length - 3; i >= 0; i -= 3) r.push(p.pts[i], p.pts[i + 1], p.pts[i + 2]);
    p.back = new LineGeometry(); p.back.setPositions(r);
  }
  return p.back;
}
// the grey grows behind the car, either way along the leg
function legProgress(group, at, back = false) { for (const p of group.userData.parts || []) setDone(p, at, back); }
// A place's marker is the map's own flag (labels.js .pin): a white pill with a round picture of the place's model
// (icons.js, as the map's places have) and its name, a tail down to it. A place without a model (the inns, for now)
// shows the map's line icon for its kind. A click opens the place's introduction.
function addMark(stop) {
  const k = KIND[stop.kind], el = document.createElement('div');
  el.className = 'rmark tmark ' + stop.kind; el.style.setProperty('--c', hex(k.c));
  const b = document.createElement('span'); b.className = 'bb';
  const i = document.createElement('span'); i.className = 'em'; i.innerHTML = glyph(k.glyph || 'pin'); b.appendChild(i);
  const no = document.createElement('b'); no.className = 'no'; b.appendChild(no); // its place in the day or the trip (an overview)
  const label = document.createElement('span'); label.className = 'nm'; b.appendChild(label);
  const t = document.createElement('span'); t.className = 'tl';
  const z = document.createElement('span'); z.className = 'tz'; z.textContent = '💤'; z.setAttribute('aria-hidden', 'true'); // asleep (css)
  el.append(z, b, t); $('labels').appendChild(el);
  if (el.addEventListener) el.addEventListener('click', () => showIntro(stop.id, true));
  return { el, label, no, em: i, stop, base: groundAt(stop.lonlat, .1), pos: groundAt(stop.lonlat, .1), pic: false };
}
// the picture is taken once, ahead of time (while the cover or the opening flight is up), one a frame
function modelOf(stop) {
  const [kind, id] = (stop.place || '').split(':');
  return tripModelOf(stop.id) || (kind === 'aizu' ? localModelOf(id) : kind === 'spot' ? SPOTS.find(s => s.id === id)?.model : null) || null;
}
function picture(m) {
  m.pic = true; const model = modelOf(m.stop); if (!model) return;
  try { m.src = pictureOf(model); if (!m.src) return; m.em.innerHTML = `<img src="${m.src}" alt="">`; m.el.classList.add('pictured'); m.w = 0; } catch { /* the glyph stays */ }
}

function buildOverlay() {
  const path = tripPath(trip);
  for (let i = 1; i < path.length; i++) {
    const a = stopById(path[i - 1]), b = stopById(path[i]);
    const leg = (trip.legs || []).find(l => l.from === a.id && l.to === b.id);
    lines.push({ from: a.id, to: b.id, leg, line: addLine() });
  }
  marks = trip.stops.map(addMark);
  routeLegs();
}
const KXD = Math.cos(37.6 * Math.PI / 180), kmOf = (a, b) => Math.hypot((a[0] - b[0]) * KXD, a[1] - b[1]) * 111;
// A leg's way on the roads: the drive estimate's points ([lon, lat]), km and minutes, a `via` (a way the graph lacks,
// the expressway out of Aizu) driven at expressway speed and the roads taking over where it ends.
export async function legRoute(a, b, via = []) {
  // a few hundred metres apart (the restaurant in the village, the hall by the lagoon): walked straight, no detour
  const near = kmOf(a, b); if (!via.length && near < .6) return { pts: [a, b], km: near * 1.25, min: near * 1.25 / 4.5 * 60, roadRanges: [] };
  const r = await driveRoute(via.length ? via[via.length - 1] : a, b); if (!r) return null;
  let km = r.km, min = r.minutes;
  if (via.length) { const v = [a, ...via]; for (let k = 1; k < v.length; k++) { const d = kmOf(v[k - 1], v[k]) * 1.1; km += d; min += d / (80 / 60); } }
  return { pts: [a, ...via, ...r.pts.slice(1)], km, min, roadRanges: (r.roadRanges || []).map(([start, end]) => [start + via.length, end + via.length]) };
}
// The legs on the roads. A trip's route never changes, so its legs are baked (tools/bake-trip.cjs ->
// data/trips/<id>.routes.json) and the 2 MB road network is not loaded at all; without that file they are worked out here.
async function routeLegs() {
  const baked = await fetchResource(new URL(`../data/trips/${trip.id}.routes.json`, import.meta.url), { optional: true, fallback: () => null });
  for (const l of lines) {
    const a = stopById(l.from).lonlat, b = stopById(l.to).lonlat, via = l.leg?.via || [];
    let r = null;
    try {
      r = baked?.legs?.[`${l.from}>${l.to}`] || await legRoute(a, b, via);
    } catch { /* the graph is unavailable: a schematic connection, without a travel estimate */ }
    // a short way is walked (Niigata City, user 11-13), unless the trip says how; walking ~4.5 km an hour
    const by = l.leg?.by || ((r?.km ?? kmOf(a, b)) < 3 ? 'walk' : 'car'); l.by = by;
    if (r) Object.assign(l, { km: r.km, min: by === 'walk' ? r.km / 4.5 * 60 : r.min });
    drawLeg(l.line, r || { pts: [a, ...via, b], roadRanges: [] }, by);
  }
  paintLegs(); render();
}

// ---------- the camera ----------
// One camera for the whole trip (user 11-13/14: steady, about 45°, a middle distance, never top-down, never bobbing).
// Every move goes through one rig: each frame its target, distance, heading and tilt ease toward where they are wanted
// (a critically damped spring, so a new wish never makes a jolt: speed carries over). Driving, it follows a point a
// little ahead of the car, averaged, so the corners of the road do not shake the view; walking it comes lower and
// closer. Arrived, it settles nearer and turns slowly round the place while its introduction is read. A hand on the
// map lets the rig go until the next step. It runs before the map's own camera (main.js), which still keeps the view
// clear of the ground.
const HOME = new THREE.Spherical().setFromVector3(HOME_POS.clone().sub(HOME_TGT)), TILT = Math.PI / 4;
const STOP_DIST = 13, DAY_MAX = 30, WHOLE_NEAR = 50;
// (stop: 3.6, user 11-26: close enough that a day's places stand apart, each a fine model; was 9.2)
const VIEWS = { stop: { d: 3.6, ph: 1.02 }, car: { d: 19, ph: .78 }, walk: { d: 5, ph: .95 }, night: { d: 15, ph: .8 } };
const rig = { on: false, t: new THREE.Vector3(), d: STOP_DIST, th: HOME.theta, ph: TILT, v: { x: 0, y: 0, z: 0, d: 0, th: 0, ph: 0 },
  base: new THREE.Vector3(), want: { d: STOP_DIST, th: HOME.theta, ph: TILT }, smooth: .9, spin: 0, orbit: 0, home: HOME.theta, reach: .55 };
const ORBIT_MAX = .55; // radians either side of the home heading
function damp(cur, to, key, smooth, dt) { // Game Programming Gems 4, 1.10: critically damped, never overshooting much
  const o = 2 / Math.max(.05, smooth), x = o * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), c = cur - to, t = (rig.v[key] + o * c) * dt;
  rig.v[key] = (rig.v[key] - o * t) * e; return to + (c + t) * e;
}
function engage() {
  if (!rig.on) {
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    rig.t.copy(controls.target); rig.d = s.radius; rig.th = s.theta; rig.ph = s.phi; for (const k in rig.v) rig.v[k] = 0; rig.on = true;
  }
  stopCameraMotion();
}
// where the view should rest: on `base` (or beside it, clear of the panel and the card), from `d` away at tilt `ph`
function aim(base, d, { ph = TILT, th = HOME.theta, reach = ORBIT_MAX, smooth = .9, spin = 0, keepOrbit = false, snap = false, fly = false } = {}) {
  engage(); rig.base.copy(base); Object.assign(rig.want, { d, ph }); rig.smooth = smooth; rig.spin = spin; rig.home = th; rig.reach = reach;
  // a move further than the view shows goes as van Wijk & Nuij's optimal path (out in proportion, across, back in)
  rig.fly = null;
  if (fly && !snap) {
    const to = shifted(base, d), wide = 2 * Math.tan(camera.fov * Math.PI / 360), path = zoomPath(rig.t, rig.d * wide, to, d * wide);
    if ((startingInkFlight || Math.hypot(to.x - rig.t.x, to.z - rig.t.z) > rig.d * TRIP_MOTION.zoom.flyBeyond) && path.S > 0) {
      rig.fly = { path, from: rig.t.clone(), to, wide, t: 0, dur: THREE.MathUtils.clamp(path.S / TRIP_MOTION.zoom.flySpeed, TRIP_MOTION.zoom.flyLeast, TRIP_MOTION.zoom.flyMost) };
    }
  }
  if (!keepOrbit) rig.orbit = 0;
  if (snap) { rig.t.copy(shifted(base, d)); rig.d = d; rig.ph = ph; rig.th = HOME.theta; for (const k in rig.v) rig.v[k] = 0; }
}
function shifted(base, dist) {
  const t = besidePanel(base, dist); t.y = SURF + Math.max(0, heightAtXZ(t.x, t.z)); return t;
}
// Arrived, the place's own building must be seen (user 11-14): the view comes lower and closer, and turns until the
// line from the camera to the model passes over the hills and the woods round it (nothing is cleared away for it).
// The slow turn round the place stays inside the clear part.
const WOODS = .09; // map units: the trees' height, roughly, near the line's end
function seen(base, d, ph, th, h) {
  const eye = base.clone().add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(d, ph, th))), aimAt = base.clone(); aimAt.y += h;
  for (let i = 1; i < 40; i++) {
    const k = i / 40, x = aimAt.x + (eye.x - aimAt.x) * k, z = aimAt.z + (eye.z - aimAt.z) * k, y = aimAt.y + (eye.y - aimAt.y) * k;
    const ground = SURF + Math.max(0, heightAtXZ(x, z)) + (k < .25 ? 0 : WOODS);
    if (y < ground) return false;
  }
  return true;
}
// Seeing it is not enough (user 11-19: the first thing on the screen was a mountain): a ridge just under the line of
// sight still fills the foreground. So among the views that see the place, the one whose foreground is open wins:
// `rise` is how high the ground between the camera and the place stands, as an angle seen from the place, and the
// view should clear it by OPEN. A place in a valley is then looked at along the valley, not over its wall. Turning
// away from the usual heading and looking down more steeply each cost a little, so open country keeps the usual view.
const TURNS = [0, .3, -.3, .6, -.6, .9, -.9, 1.3, -1.3, 1.7, -1.7, 2.2, -2.2, 2.7, -2.7, Math.PI];
const OPEN = .4, TURN_COST = .05, TILT_COST = .3;
function rise(base, d, ph, th) {
  const reach = d * Math.sin(ph), sx = Math.sin(th), sz = Math.cos(th); let most = 0;
  for (let i = 1; i <= 16; i++) { const r = reach * i / 16; most = Math.max(most, Math.atan2(SURF + Math.max(0, heightAtXZ(base.x + sx * r, base.z + sz * r)) - base.y, r)); }
  return most;
}
function viewOf(base, d, ph, h, turn = 0) { // turn: the place's own usual heading (data `view.turn`), radians from the map's
  // The whole trip is seen from one heading and one tilt (user 11-19: a view that turned at every stop made the guests
  // dizzy): the usual view is kept wherever it sees the place, and another is looked for only where it does not.
  if (seen(base, d, ph, HOME.theta + turn, h)) return { ph, th: HOME.theta + turn, reach: 0 };
  let best = null;
  for (const tilt of [ph, ph - .12, ph - .24]) for (const t of TURNS) {
    const th = HOME.theta + turn + t; if (!seen(base, d, tilt, th, h)) continue;
    const cost = Math.max(0, OPEN - (Math.PI / 2 - tilt - rise(base, d, tilt, th))) + Math.abs(t) * TURN_COST + (ph - tilt) * TILT_COST;
    if (!best || cost < best.cost - 1e-9) best = { ph: tilt, th, cost };
  }
  if (!best) return { ph: ph - .24, th: HOME.theta + turn, reach: 0 };
  let lo = 0, hi = 0; // how far the slow turn may go either way and still see it
  while (hi < ORBIT_MAX && seen(base, d, best.ph, best.th + hi + .1, h)) hi += .1;
  while (lo < ORBIT_MAX && seen(base, d, best.ph, best.th - lo - .1, h)) lo += .1;
  return { ph: best.ph, th: best.th, reach: Math.min(lo, hi) };
}
// a place's own view on arriving (its heading is also where the view turns to on the way there)
function stopView(at) {
  const base = tripModelSpot(at.id, new THREE.Vector3(), VIEWS.stop.d) || groundAt(at.lonlat, 0); // (where its model will stand: spread out from its neighbours at this distance)
  return { base, v: viewOf(base, VIEWS.stop.d, VIEWS.stop.ph, Math.max(.05, tripModelTop(at.id) * .5), Number.isFinite(at.view?.turn) ? at.view.turn : 0) };
}
// Smooth and efficient zooming and panning (van Wijk & Nuij 2003; as d3.interpolateZoom): w is the width seen, the
// path rises as far as the way across needs, rho √2 (the value their users found best). k: the share of the way across.
function zoomPath(p0, w0, p1, w1, rho = Math.SQRT2) {
  const dx = p1.x - p0.x, dz = p1.z - p0.z, d2 = dx * dx + dz * dz, d1 = Math.sqrt(d2), r2 = rho * rho, r4 = r2 * r2;
  if (d1 < 1e-6) { const S = Math.log(w1 / w0) / rho; return { S: Math.abs(S), at: s => ({ k: 1, w: w0 * Math.exp(rho * s * Math.sign(S)) }) }; }
  const b0 = (w1 * w1 - w0 * w0 + r4 * d2) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r4 * d2) / (2 * w1 * r2 * d1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / rho, c0 = Math.cosh(r0);
  return { S, at: s => ({ k: w0 / (r2 * d1) * (c0 * Math.tanh(rho * s + r0) - Math.sinh(r0)), w: w0 * c0 / Math.cosh(rho * s + r0) }) };
}
function rigStep(dt) {
  if (!rig.on || !(dt > 0)) return;
  if (rig.fly) { // along the path, eased in and out; the heading and tilt still ease as usual
    const f = rig.fly; f.t = Math.min(1, f.t + dt / f.dur);
    const e = flightEase(f.t), q = f.path.at(e * f.path.S); // (motion-law.js: the camera's own slow out, slow in)
    rig.t.lerpVectors(f.from, f.to, q.k); rig.t.y = SURF + Math.max(0, heightAtXZ(rig.t.x, rig.t.z)); rig.d = q.w / f.wide;
    if (f.t >= 1) { rig.fly = null; for (const k of ['x', 'y', 'z', 'd']) rig.v[k] = 0; }
    rig.ph = damp(rig.ph, rig.want.ph, 'ph', rig.smooth * 1.2, dt);
    let th = rig.home + rig.orbit; while (th - rig.th > Math.PI) th -= 2 * Math.PI; while (th - rig.th < -Math.PI) th += 2 * Math.PI;
    rig.th = damp(rig.th, th, 'th', Math.max(rig.smooth, .8) * 1.3, dt);
    controls.target.copy(rig.t); camera.position.copy(rig.t).add(off.setFromSpherical(sph.set(rig.d, rig.ph, rig.th))); controls.update();
    return;
  }
  rig.orbit += rig.spin * dt * Math.max(0, 1 - Math.abs(rig.orbit) / Math.max(1e-3, rig.reach));
  const goal = shifted(rig.base, rig.want.d), sm = rig.smooth;
  rig.t.set(damp(rig.t.x, goal.x, 'x', sm, dt), damp(rig.t.y, goal.y, 'y', sm, dt), damp(rig.t.z, goal.z, 'z', sm, dt));
  rig.d = damp(rig.d, rig.want.d, 'd', sm * 1.2, dt); rig.ph = damp(rig.ph, rig.want.ph, 'ph', sm * 1.2, dt);
  let th = rig.home + rig.orbit; while (th - rig.th > Math.PI) th -= 2 * Math.PI; while (th - rig.th < -Math.PI) th += 2 * Math.PI;
  rig.th = damp(rig.th, th, 'th', Math.max(sm, .8) * 1.3, dt);
  controls.target.copy(rig.t); camera.position.copy(rig.t).add(off.setFromSpherical(sph.set(rig.d, rig.ph, rig.th))); controls.update();
}
const off = new THREE.Vector3(), sph = new THREE.Spherical();
// The cards take the screen's sides: the Now / Next card (or the open itinerary) the left and the place's card the
// right, so the view's middle moves to the free part between them. The sizes are measured when a card changes (box()),
// never in the frame; the rig eases the change, so opening or closing either never jerks the view. A narrow screen (a
// phone opening the page) only gets a simple fallback layout: the view is not moved there.
const toLeft = new THREE.Vector3();
function besidePanel(target, dist) {
  const t = target.clone(); if (!panel || narrow()) return t;
  // along the screen as the view now turns (it orbits slowly round a place), so the place stays in the free middle
  toLeft.set(-Math.cos(rig.th), 0, Math.sin(rig.th));
  const left = panelOpen() ? panelBox.r : nowBox.r, right = introOpen() && introBox.w ? innerWidth - introBox.l : 0;
  const px = (left - right) / 2; // the free middle, right of the screen's by this much
  return px ? t.addScaledVector(toLeft, 2 * dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect * px / innerWidth) : t;
}
// a card's place on the screen, measured once when it changes ({l, r, t, b, w, h}; nothing for a hidden one)
const NOBOX = { l: 0, r: 0, t: 0, b: 0, w: 0, h: 0 };
function box(el) {
  const r = el && !el.hidden && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
  return r && r.width ? { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height } : NOBOX;
}
let nowBox = NOBOX, introBox = NOBOX, panelBox = NOBOX;
function measure() { nowBox = box(nowEl); introBox = box(introEl); panelBox = box(panel); }
function look(target, dist, opts = {}) {
  drive = null; car.hidden = true; aim(target, dist, { ph: TILT, ...opts });
}
function frame(stops, extra = [], whole = false) {
  const pts = [...stops.map(s => s.lonlat), ...extra].map(ll => groundAt(ll, 0)), box = new THREE.Box3().setFromPoints(pts);
  const target = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), span = Math.max(size.x, size.z * 1.4);
  const dist = whole ? THREE.MathUtils.clamp(span * 1.3 + 10, WHOLE_NEAR, VIEW.maxDistance - 1)
    : pts.length < 2 ? STOP_DIST : THREE.MathUtils.clamp(span * 1.2 + 8, STOP_DIST, DAY_MAX);
  look(target, dist, { smooth: pts.length < 2 ? .8 : 1, fly: true });
}
// The drive: the car runs along the line's own points, speeding up and slowing down at the ends and steady between
// (a navigation-app pace, not a swing that rushes through the middle); ~1 map unit (2.8 km) a third of a second.
let drive = null;
const NEXT_DOOR = .35; // map units (about a kilometre)
const car = Object.assign(document.createElement('div'), { className: 'tcar', hidden: true });
// the travel curve's slope (speed as a share of the whole leg per unit of t)
const travelRate = (t, a) => t < a ? t / (a * (1 - a)) : t > 1 - a ? (1 - t) / (a * (1 - a)) : 1 / (1 - a);
const travel = (t, a) => t < a ? t * t / (2 * a * (1 - a)) : t > 1 - a ? 1 - (1 - t) ** 2 / (2 * a * (1 - a)) : (t - a / 2) / (1 - a);
function driveAlong(path, reverse, leg = null, start = null, end = null) {
  atStop = null;
  const pts = []; for (let i = 0; i < path.length; i += 3) pts.push(new THREE.Vector3(path[i], 0, path[i + 2]));
  if (reverse) pts.reverse();
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const length = cum[cum.length - 1]; if (length < .004) return false;
  // as long as the trip's minutes take at one pace for every drive and walk (user 11-14: a 5-minute walk took longer
  // than a two-hour visit), with a least time for the view to travel
  const walk = leg?.by === 'walk', mins = Number.isFinite(leg?.min) ? leg.min : 30;
  const dur = THREE.MathUtils.clamp(mins / 60 * TRIP_MOTION.travel, walk ? TRIP_MOTION.walkLeast : TRIP_MOTION.driveLeast, TRIP_MOTION.driveMost);
  drive = { pts, cum, length, index: 1, near: 1, far: 1, t: 0, dur, ease: THREE.MathUtils.clamp(TRIP_MOTION.speedUp / dur, .1, .4), start, end, leg, reverse, walk };
  // a way too short to see on the map (next door, across the street): the figure hops on the spot, so something is seen to happen
  setPuck(walk ? '🚶' : '🚗', (walk ? 'walking' : 'driving') + (length < NEXT_DOOR ? ' near' : ''));
  const v = walk ? VIEWS.walk : VIEWS.car; // the view keeps the heading it had at the place it leaves (user 11-19), and turns to the next place's on the way (nextPhase)
  aim(pts[0].clone().setY(SURF + Math.max(0, heightAtXZ(pts[0].x, pts[0].z))), v.d, { ph: v.ph, th: rig.home, smooth: TRIP_MOTION.follow });
  drive.th0 = rig.home;
  if (leg?.line) { setLegState(leg.line, 'active'); legProgress(leg.line, 0, reverse); }
  return true;
}
const pointAt = (d, at, from = 1) => { // the point `at` along, searching on from a segment
  let i = from; while (i < d.cum.length - 1 && d.cum[i] < at) i++;
  return { i, p: d.pts[i - 1].clone().lerp(d.pts[i], THREE.MathUtils.clamp((at - d.cum[i - 1]) / Math.max(1e-6, d.cum[i] - d.cum[i - 1]), 0, 1)) };
};
function driveStep(dt) {
  if (!drive) return;
  const d = drive;
  d.t = Math.min(1, d.t + dt / d.dur);
  const e = travel(d.t, d.ease), at = e * d.length;
  const here = pointAt(d, at, d.index); d.index = here.i;
  const p = here.p; p.y = SURF + Math.max(0, heightAtXZ(p.x, p.z)); carAt.copy(p);
  // the view looks a little ahead of the car, the average of the way just ahead, so it turns with the road gently
  const lead = d.walk ? .25 : .7, a1 = pointAt(d, Math.min(d.length, at + lead * .5), Math.max(d.near, d.index)), a2 = pointAt(d, Math.min(d.length, at + lead), Math.max(d.far, a1.i));
  d.near = a1.i; d.far = a2.i;
  const goal = p.clone().add(a1.p).add(a2.p).multiplyScalar(1 / 3); goal.y = SURF + Math.max(0, heightAtXZ(goal.x, goal.z));
  rig.base.copy(goal);
  if (Number.isFinite(d.th1)) { const k = d.t * d.t * (3 - 2 * d.t); rig.home = d.th0 + (((d.th1 - d.th0 + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * k; }
  // Speed-dependent zoom (Igarashi & Hinckley 2000): the faster the guests go, the further out the view, so the road
  // passes the screen at about the same speed; leaving it pulls back as the car gets going, arriving it comes in as
  // the car slows, and stopped it stands at the place's own distance. Never further than shows the whole leg.
  d.pace = travelRate(d.t, d.ease) * (1 - d.ease); // 0 standing .. 1 cruising, for the engine's sound
  const speed = d.length * travelRate(d.t, d.ease) / d.dur, near = d.walk ? VIEWS.walk : VIEWS.stop, z = TRIP_MOTION.zoom;
  const far = Math.min(VIEW.maxDistance - 5, near.d + z.leg * d.length), want = THREE.MathUtils.clamp(near.d + z.perSpeed * speed, near.d, far);
  rig.want.d = want; rig.want.ph = THREE.MathUtils.lerp(near.ph, VIEWS.car.ph, THREE.MathUtils.clamp((want - near.d) / 15, 0, 1));
  if (d.leg?.line) legProgress(d.leg.line, at, d.reverse);
  // the dashes of the way being travelled run the way the guests go (a leg's line is drawn from its start)
  for (const part of d.leg?.line?.userData.parts || []) part.lines.fill.material.dashOffset -= dt * dashOf(d.walk ? 'walk' : 'car').run * (d.reverse ? -1 : 1);
  carAhead.copy(a2.p).setY(p.y);
  if (d.start !== null) {
    const h = d.t >= 1 ? d.end : d.start + (d.end - d.start) * e; setTripHour(h);
    const to = esc(L(stopById(steps[step].stop).name));
    const how = `${Number.isFinite(d.leg.min) ? hm(d.leg.min) : ''}${d.leg.km ? ` · ${d.leg.km < 20 ? Math.round(d.leg.km * 10) / 10 : Math.round(d.leg.km)} km` : ''}`;
    clockCard(clock(h), `${d.walk ? '🚶' : '🚗'} ${T(d.walk ? 'walking' : 'driving', { to })}`, `${how}${how ? ' · ' : ''}${T('arrive', { time: clock(d.end) })}`, dateAt(h));
  }
  renderNow();
  if (d.t >= 1) { drive = null; if (d.leg?.line) setLegState(d.leg.line, 'done'); }
}
const carAt = new THREE.Vector3(), carAhead = new THREE.Vector3();
// "Where we are" (user 11-14): one round marker that is always where the guests are, showing what they are doing with
// a small animation: the car or the walker on the way, a bed at night, at a place its own sign (data `act`: a hammer
// swinging at the forge, steam over the soba, a cup tipping at the brewery...). At a place it stands beside the
// building, so the building stays in sight.
function setPuck(icon, cls) {
  const left = car.classList.contains('left');
  car.className = 'tcar ' + cls + (left ? ' left' : '');
  car.innerHTML = cls.startsWith('driving') ? `<b class="tfig">${CAR}</b>` : cls.startsWith('walking') ? `<b class="tfig">${WALKER}</b>`
    : cls.includes('sleep') ? `<b class="tfig">${SLEEPER}</b>`
    : `<b class="tfig">${WALKER}</b><button type="button" class="tact" aria-label="${T('tap')}"><span>${icon}</span><i></i></button><em class="thint">${T('tap')}</em>`;
  car.hidden = false;
}
// The guests on the map are little cartoon figures (user 11-19: an emoji in a ring looked like a navigation pin): a
// car with turning wheels that bobs along and puffs behind, a walker with a hat and a rucksack swinging arms and legs;
// at a place the walker stands beside a bubble with what they are doing there. Drawn facing right; css turns them
// (.tcar.left) and moves the parts (css/map.css "trip figures").
const CAR = `<svg viewBox="0 0 72 48" aria-hidden="true"><g class="puff"><circle cx="7" cy="36" r="4"/><circle cx="2" cy="30" r="2.6"/></g>
  <g class="body"><path class="shell" d="M12 34V25q0-4 4-4h5l6-10q1-2 4-2h16q3 0 5 2l8 10h3q6 0 6 6v7z"/>
  <path class="glass" d="M25 21l4.6-8h7.4v8zM40 13h7.6l6.2 8H40z"/><circle class="lamp" cx="67" cy="27" r="2"/><path class="trim" d="M12 31h57"/>
  <circle class="face" cx="46" cy="18" r="3.2"/></g>
  <g class="wheel" style="--x:24px"><circle cx="24" cy="36" r="6.5"/><path d="M24 31v10M19 36h10"/></g><g class="wheel" style="--x:54px"><circle cx="54" cy="36" r="6.5"/><path d="M54 31v10M49 36h10"/></g></svg>`;
// asleep: tucked into a futon, the quilt rising and falling, z's drifting up
const SLEEPER = `<svg viewBox="0 0 76 46" aria-hidden="true"><ellipse class="shade" cx="38" cy="42" rx="32" ry="3"/>
  <rect class="mat" x="5" y="30" width="66" height="10" rx="5"/><rect class="pillow" x="7" y="22" width="19" height="11" rx="5"/>
  <circle class="head" cx="19" cy="22" r="7"/><path class="lid" d="M19 23q2.5 2 5 0"/><path class="hair" d="M12.5 20q2-7 9-5"/>
  <path class="quilt" d="M25 38V27q0-7 9-7h28q9 0 9 8v10z"/><path class="fold" d="M25 29h46"/>
  <g class="zz"><text x="30" y="13">z</text><text x="39" y="8" font-size="12">z</text></g></svg>`;
const WALKER = `<svg viewBox="0 0 40 56" aria-hidden="true"><ellipse class="shade" cx="20" cy="53" rx="10" ry="2.4"/>
  <path class="leg b" d="M19 34v15"/><path class="arm b" d="M19 24l-1 11"/><rect class="pack" x="9" y="20" width="9" height="13" rx="3"/>
  <path class="torso" d="M14 22q0-4 6-4t6 4v10q0 4-6 4t-6-4z"/><path class="leg f" d="M21 34v15"/><path class="arm f" d="M21 24l1 11"/>
  <circle class="head" cx="20" cy="11.5" r="6.5"/><path class="hat" d="M11 10q9-11 18 0zM9 10.4h22"/><circle class="eye" cx="23.5" cy="12.5" r="1"/></svg>`;

// What the guests do at a place is a button (user 11-19: the trip feels like a game; it must look like something to
// press): raised, with a "Tap" tag and a calling ring. A press plays the place's little scene (css .tcar.go.act-*).
let actTimer = 0;
function playAct() {
  if (!steps[step] || show || drive) return;
  car.classList.remove('go'); void car.offsetWidth; car.classList.add('go', 'tapped');
  clearTimeout(actTimer); actTimer = setTimeout(() => car.classList.remove('go'), 2600);
  const act = stopById(steps[step].stop)?.act; if (act) tripPlay(act.sound || ACT_SOUND[act.anim]);
}
// what a press sounds like, by the action's animation (assets/sound/SOURCES.md "行程音效列表"); a stop's own
// `act.sound` comes first (the coffee stop's steam). The others (paint, bounce, tilt, fan, slide) have no sound yet.
const ACT_SOUND = { snap: 'snap', hammer: 'hammer', sway: 'deck', fly: 'swans', stir: 'stir' };
// walking sounds like snow in a winter trip and like a boardwalk otherwise
const walkSound = () => trip?.season === 'winter' ? 'snow' : 'deck';
// The sun-and-moon dial: flat while the trip's clock runs; once it stands still the dial turns, in a quick fade, into
// the raised round piece the map's own time dial is (css .wdial), and like that one it can be pressed: a press shows
// the place by night (or, in the evening, by day), another brings the trip's own hour back. The sky turns, never jumps.
let peek = false, peekHome = null, afterPeek = null;
const hereHour = () => step >= 0 ? stepAt(steps[step]) : Math.max(0, current) * 24 + 12;
function peekSky() {
  if (show || drive || afterPeek) return;
  const base = hereHour(), h = ((base % 24) + 24) % 24, dark = h < RISE + .5 || h > SET - .5;
  peek = !peek; turnSkyTo(peek ? Math.floor(base / 24) * 24 + (dark ? 12 : 21) : base);
  peekHome = peek || skyRun ? base : null;
  clockEl.classList.toggle('peek', peek);
}
// Return from a day/night preview before continuing the itinerary. Keep the actual sky hour until it has turned
// back, and retain only the latest navigation requested during that short return.
function endPeek(next) {
  if (peekHome === null) return false;
  afterPeek = next;
  if (peek) { peek = false; clockEl.classList.remove('peek'); turnSkyTo(peekHome); }
  if (skyRun) return true;
  peekHome = afterPeek = null;
  return false;
}
const PARTS = ['morning', 'afternoon', 'evening'];
// the address names the day (#day-3), so a link can open one day; plain #name is what passes through a shared page
const dayHash = i => i >= 0 ? '#day-' + (i + 1) : '';
export const dayFromHash = (hash = '') => { const m = /^#day-(\d{1,2})$/.exec(hash); return m ? +m[1] - 1 : null; };
function setHash(i) { S.tripDay = i; try { history.replaceState(null, '', dayHash(i) || location.pathname + location.search); } catch { /* sandboxed */ } }
function dayLink(i) {
  return tripShareURL(globalThis.NIIGATA_SHARE_BASE_URL || location.href, trip.id, i);
}
// The trip's own clock (user 11-13): every step has its estimated time, and the map's sun and moon follow it
// (daytime.js). Times are Japan time; the map's hours are sun time here, about 16 minutes ahead at Niigata's longitude.
const hours = t => { const m = /^(\d{1,2}):(\d\d)$/.exec(t || ''); return m ? +m[1] + m[2] / 60 : null; };
// trip hours are counted from the first day's midnight (day 2, 10:00 is 34), so the clock can run on through the night
const clock = H => { const h = ((H % 24) + 24) % 24, m = Math.round(h % 1 * 60); return `${String(Math.floor(h) + (m === 60 ? 1 : 0)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const dateAt = H => { const d = trip.days[Math.floor(H / 24)]; return d ? dayLabel(d.date, S.lang) : ''; };
const SUN_AHEAD = (139 - 135) / 15;
let nowH = 12, skyRun = null;
function setTripHour(H) { nowH = H ?? 12; setPresentationHour((((nowH % 24) + 24) % 24) + SUN_AHEAD); paintSky(nowH); }
// the short way round from one hour of the day to another (-12 … 12 hours)
const nearWay = (from, to) => ((to - from + 12) % 24 + 24) % 24 - 12;
// how long a run of the trip's clock takes to get going and to settle, as a share of it (travel's `a`)
const rampOf = dur => THREE.MathUtils.clamp(TRIP_MOTION.clock.ramp / dur, .05, .4);
// Where the clock goes without a run between two steps (Back, a place or a day picked in the panel, a hand on the map
// in the middle of a run): it never jumps (user 11-14: the day turning into night must always be seen, never a sudden
// change). It runs there the short way round (onward: forward), at the trip clock's pace made quicker (dusk and dawn
// still take their share of it); the view and the card do not wait. card: the clock card's words, whose time follows.
function turnSkyTo(H, card = null, onward = false) {
  const d = onward && H >= nowH ? H - nowH : nearWay(nowH, H), j = TRIP_MOTION.jump;
  skyRun = null;
  if (Math.abs(d) < 1e-6) { setTripHour(H); if (card) clockCard(card.big ?? clock(H), card.line, card.note, card.date); return; }
  const run = tripClockRun(nowH, nowH + d), dur = THREE.MathUtils.clamp(run.seconds * j.scale, j.least, j.most);
  skyRun = { run, to: H, card, t: 0, dur, ease: rampOf(dur) };
  if (card) clockCard(card.big ?? clock(nowH), card.line, card.note, card.date);
}
function skyStep(dt) {
  const r = skyRun; if (!r) return;
  r.t = Math.min(1, r.t + dt / r.dur);
  const H = r.t >= 1 ? r.to : r.run.hourAt(travel(r.t, r.ease) * r.run.seconds);
  setTripHour(H); if (r.card) clockCard(r.card.big ?? clock(H), r.card.line, r.card.note, r.card.date);
  if (r.t >= 1) {
    skyRun = null;
    if (!peek) { peekHome = null; const next = afterPeek; afterPeek = null; next?.(); }
  }
}
function lightFor(day = 0, card = null) { turnSkyTo(Math.max(0, day) * 24 + 12, card); } // a day or the whole trip: midday
// one place of the day: go to it, in the same steady view
function focusStop(id, part) {
  const i = steps.findIndex(x => x.day === current && x.stop === id && x.part === part);
  goStep(i >= 0 ? i : steps.findIndex(x => x.stop === id));
}
// the trip as a row of steps (every planned place, day by day), for the next / previous buttons and the arrow keys
let steps = [], step = -1;
function buildSteps() {
  steps = [];
  trip.days.forEach((d, day) => {
    const plan = d.plan?.length ? d.plan.filter(p => p.stop) : d.stops.map(stop => ({ stop, part: 'afternoon' }));
    // the same place twice in a row is one step, but not across a night: the evening and the next morning are two
    plan.forEach(p => { const last = steps.at(-1); if (last?.stop !== p.stop || last.day !== day) steps.push({ day, stop: p.stop, part: p.part, time: hours(p.time), text: p.text }); });
  });
}
function advanceStep(direction) {
  if (step < 0) { if (direction > 0) goStep(current >= 0 ? steps.findIndex(s => s.day === current) : 0); }
  else goStep(step + direction);
}
const legOf = (a, b) => lines.findIndex(x => (x.from === a && x.to === b) || (x.to === a && x.from === b));
// Going on to a step plays what happens in between, in order (user 11-13: on the trip's clock, with the map's day and
// night moving): time passing where the guests are, a night's sleep where they stay, a drive or a walk. Each piece is a
// phase; the frame plays them one after another. Going back, or a jump, goes there at once (the sky turns there).
let show = null;
const stepAt = s => s.day * 24 + (s.time ?? 12); // absolute trip hours
const BEDTIME = 22, NIGHT = 9; // asleep from 22:00 to 07:00
function goStep(i) {
  if (i < 0 || i >= steps.length) return;
  if (endPeek(() => goStep(i))) return;
  const from = steps[step], to = steps[i], forward = from && i === step + 1; step = i;
  endShow(false); hideIntro(); focusTripModel();
  if (current !== to.day) { current = to.day; setHash(current); dimFor(trip.days[current], false); }
  // at a step only that place is marked (user 11-13: the inns were always there, too big); it appears on arriving
  marks.forEach(m => { m.el.classList.remove('focus', 'compact', 'numbered', 'dest'); m.hidden = true; m.w = 0; });
  render(); renderBar();
  if (!forward) { paintLegs(i); frame([stopById(to.stop)]); arrive(to); return; }
  // Between two places the map says where the guests are and where they go (user 11-19: on a short walk, or waiting,
  // nothing moved and nothing said where they had gone): the place they are at keeps its flag while the time passes
  // there, and the place they are going to shows its flag, marked as the destination, from the moment they set off.
  const fromMark = marks.find(m => m.stop.id === from.stop); if (fromMark) fromMark.hidden = false;
  const k = legOf(from.stop, to.stop), l = lines[k];
  paintLegs(i - 1);
  // the clock goes on from where it stands (a sky still turning, a run cut short), never from a jump
  skyRun = null;
  const at0 = stepAt(from), A = Math.abs(nowH - at0) <= 12 ? nowH : at0 + nearWay(at0, nowH);
  const B = Math.max(stepAt(to), A), phases = [], away = to.day > from.day;
  const stayOf = day => trip.days[day]?.stay;
  if (l && l.line.userData.path) {
    const m = (l.min ?? 30) / 60, reverse = l.from !== from.stop;
    if (away && from.stop !== stayOf(from.day)) {
      // the evening goes on: back to where the guests sleep, then the night there
      const leave = Math.min(A + .75, B - m), at = leave + m;
      phases.push({ kind: 'time', from: A, to: leave }, { kind: 'move', l, reverse, from: leave, to: at });
      phases.push({ kind: 'time', from: at, to: B, sleep: to.stop });
    } else {
      // the time here (a night's sleep if this is where they stay and the day changes), then off in time to arrive
      phases.push({ kind: 'time', from: A, to: B - m, sleep: away ? from.stop : null }, { kind: 'move', l, reverse, from: B - m, to: B });
    }
  } else {
    frame([stopById(to.stop)]);
    phases.push({ kind: 'time', from: A, to: B, sleep: away ? to.stop : null });
  }
  // a night where they stay is one quick run of the clock: asleep (💤) only between bedtime and waking
  show = { phases: phases.filter(p => p.kind === 'move' || p.to - p.from > .01), i: -1, to };
  nextPhase();
}
function nextPhase() {
  const sh = show; if (!sh) return;
  marks.forEach(m => m.el.classList.remove('asleep'));
  const p = sh.phases[++sh.i];
  if (!p) { show = null; arrive(sh.to); return; }
  p.t = 0;
  if (p.kind === 'time') {
    // fast through the plain day and the deep night, slow round sunset and sunrise (motion-law.js tripClockPace); it
    // starts where the clock stands, so a drive that could not be played leaves no jump
    const planned = p.from; p.from = nowH; p.to = Math.max(p.to, p.from);
    p.run = tripClockRun(p.from, p.to); p.dur = Math.max(TRIP_MOTION.clock.least, p.run.seconds);
    // by day the time at a place is skipped quickly but visibly, and said so ("1 h 30 min later")
    if (!p.sleep) p.dur = Math.min(Math.max(p.dur, (p.to - p.from) * TRIP_MOTION.skip), Math.max(p.run.seconds, TRIP_MOTION.skipMost));
    p.ease = rampOf(p.dur);
    if (p.sleep) {
      p.bed = Math.floor(planned / 24) * 24 + BEDTIME; p.wake = p.bed + NIGHT; p.mark = marks.find(m => m.stop.id === p.sleep);
      const at = stopById(p.sleep); if (at) { carAt.copy(groundAt(at.lonlat, 0)); setPuck('🛏️', 'sleep atstop'); }
      if (at) aim(groundAt(at.lonlat, 0), VIEWS.night.d, { ph: VIEWS.night.ph, th: rig.home, smooth: 1.1, spin: TRIP_MOTION.orbit * .6, keepOrbit: true });
    }
  } else if (!driveAlong(p.l.line.userData.path, p.reverse, p.l, nowH, Math.max(p.to, nowH))) return nextPhase();
  else {
    const to = stopById(sh.to.stop); if (to) drive.th1 = stopView(to).v.th;
    const dest = marks.find(m => m.stop.id === sh.to.stop); if (dest) { dest.hidden = false; dest.w = 0; dest.el.classList.add('dest'); }
  }
}
// a hand on the map, Back, or another step: what was playing is over; with a hand on the map the clock runs on to
// where it was going (quickly), otherwise the next step takes it from where it stands
function endShow(arriveNow = true) {
  const sh = show; show = null;
  if (drive?.leg?.line) setLegState(drive.leg.line, 'done');
  drive = null; tripStop('snore');
  marks.forEach(m => m.el.classList.remove('asleep'));
  if (sh && arriveNow) arrive(sh.to, true);
}
function playShow(dt) {
  darkenDone(); skyStep(dt);
  const sh = show; if (!sh) return;
  const p = sh.phases[sh.i]; if (!p) return;
  if (p.kind === 'move') { if (!drive) nextPhase(); return; }
  p.t = Math.min(1, p.t + dt / p.dur);
  const H = p.t >= 1 ? p.to : p.run.hourAt(travel(p.t, p.ease) * p.run.seconds);
  setTripHour(H);
  const asleep = !!p.sleep && H >= p.bed && H < p.wake;
  if (p.mark && asleep !== p.mark.el.classList.contains('asleep')) {
    p.mark.el.classList.toggle('asleep', asleep); p.mark.hidden = false;
    if (asleep) tripPlay('snore'); else { tripStop('snore'); tripPlay(trip?.wake === 'rooster' ? 'rooster' : 'alarm'); }
  }
  const name = esc(L(stopById(p.sleep || steps[step - 1]?.stop || sh.to.stop).name));
  clockCard(clock(H), asleep ? `💤 ${T('sleeping')} · ${name}` : p.sleep ? T('at', { place: name }) : `⏩ ${T('later', { time: hm((p.to - p.from) * 60) })}`, '', dateAt(H));
  if (p.t >= 1) nextPhase();
  renderNow();
}
// at a step: the clock shows when the guests are there, the sun stands at that hour, the view comes in and turns slowly
// round the place, and its introduction comes up (user 11-14)
let tripClock = 0, introDue = -1, atStop = null; // atStop: the place the guests stand at (their figure follows its model, trip-models.js)
function arrive(s, onward = false) {
  marks.forEach(m => { const here = m.stop.id === s.stop; m.hidden = !here; m.el.classList.toggle('focus', here); if (m.el.classList.contains('dest')) { m.el.classList.remove('dest'); m.w = 0; } });
  focusTripModel(s.stop); // (trip-models.js: the place arrived at stands out)
  paintLegs(step);
  // after a run the clock is already there; after a jump the sky turns there while the view comes in
  turnSkyTo(stepAt(s), { big: s.time !== null ? null : T('tbc'), line: `${T('day', { n: s.day + 1 })} · ${esc(L(stopById(s.stop).name))}`,
    note: s.time !== null ? T('est') : '', date: dateAt(stepAt(s)) }, onward);
  const here = stopById(s.stop); atStop = here?.id ?? null; if (here) { carAt.copy(tripModelSpot(here.id, new THREE.Vector3(), VIEWS.stop.d) || groundAt(here.lonlat, 0)); setPuck(here.act?.icon || KIND[here.kind].ic, 'act-' + (here.act?.anim || 'bounce') + ' atstop'); }
  const m = marks.find(x => x.stop.id === s.stop);
  if (m) { m.el.classList.remove('arrived'); void m.el.offsetWidth; m.el.classList.add('arrived'); }
  const at = stopById(s.stop);
  if (at) {
    const { base, v } = stopView(at);
    aim(base, VIEWS.stop.d, { ph: v.ph, th: v.th, reach: v.reach, smooth: 1, spin: v.reach > .05 ? TRIP_MOTION.orbit : 0, fly: true });
  }
  introDue = tripClock + TRIP_MOTION.intro;
  renderNow();
}
// The sun-and-moon clock (user 11-14: the map's sun and moon tell the time passing): a dial with the day's sky, the
// sun riding over the horizon by day and the moon by night, round it the 24 hours with the daylight lit and a pointer
// at the hour; beside it the time, the date and what is happening. December in Niigata: up about 6:45, down about
// 16:30, so the day takes less than half the ring.
const RISE = 6.75, SET = 16.5;
const dialAngle = h => { h = ((h % 24) + 24) % 24; return h >= RISE && h <= SET ? -90 + 180 * (h - RISE) / (SET - RISE) : 90 + 180 * (((h - SET + 24) % 24) / (24 - SET + RISE)); };
const SKY = [[-1, '#18224a', '#2c3a72'], [-.25, '#2d3a78', '#5b5a9a'], [0, '#7b78c0', '#f6a878'], [.3, '#79bfe9', '#ffe2b8'], [1, '#5fb2e8', '#cfeaf8']];
const mixHex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
function skyAt(alt) {
  for (let i = 1; i < SKY.length; i++) if (alt <= SKY[i][0]) { const t = (alt - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]); return [mixHex(SKY[i - 1][1], SKY[i][1], t), mixHex(SKY[i - 1][2], SKY[i][2], t)]; }
  return [SKY.at(-1)[1], SKY.at(-1)[2]];
}
const polar = (cx, cy, r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
function skySVG() {
  const ticks = Array.from({ length: 24 }, (_, h) => { const a = dialAngle(h), big = h % 6 === 0, [x1, y1] = polar(50, 50, big ? 40 : 42, a), [x2, y2] = polar(50, 50, 46, a);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${big ? 'big' : ''}"/>`; }).join('');
  const nums = [0, 6, 12, 18].map(h => { const [x, y] = polar(50, 50, 34.5, dialAngle(h)); return `<text x="${x.toFixed(1)}" y="${(y + 2.4).toFixed(1)}">${h}</text>`; }).join('');
  const [dx1, dy1] = polar(50, 50, 44, -90), [dx2, dy2] = polar(50, 50, 44, 90);
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="tsface"><circle cx="50" cy="50" r="31"/></clipPath>
    <linearGradient id="tssky" x1="0" y1="0" x2="0" y2="1"><stop class="t" offset="0"/><stop class="l" offset=".62"/></linearGradient></defs>
    <circle cx="50" cy="50" r="44" class="ring"/><path d="M${dx1.toFixed(1)} ${dy1.toFixed(1)}A44 44 0 0 1 ${dx2.toFixed(1)} ${dy2.toFixed(1)}" class="dayarc"/>
    <g class="ticks">${ticks}</g>
    <g clip-path="url(#tsface)"><rect x="19" y="19" width="62" height="62" fill="url(#tssky)"/>
      <g class="stars"><circle cx="34" cy="34" r="1"/><circle cx="62" cy="31" r=".9"/><circle cx="44" cy="27" r=".8"/><circle cx="68" cy="44" r=".7"/><circle cx="30" cy="46" r=".7"/></g>
      <g class="sun"><circle r="7.5" class="halo"/><circle r="5.2"/></g><g class="moon"><circle r="4.6"/><circle r="4.6" cx="2.2" cy="-1.2" class="bite"/></g>
      <path class="land" d="M19 56q10-5 19-1.5t17-1.5 26 .5V81H19z"/></g>
    <circle cx="50" cy="50" r="31" class="rim"/><g class="nums">${nums}</g><circle r="3.2" class="hand"/></svg>`;
}
let skyParts = null, skyLast = NaN;
function paintSky(H) {
  if (!skyParts || Math.abs(H - skyLast) < 1 / 240) return; skyLast = H;
  const a = dialAngle(H), alt = Math.cos(a * Math.PI / 180), [top, low] = skyAt(alt);
  skyParts.t.setAttribute('stop-color', top); skyParts.l.setAttribute('stop-color', low);
  const [sx, sy] = polar(50, 58, 22, a), [mx, my] = polar(50, 58, 22, a + 180), [hx, hy] = polar(50, 50, 44, a);
  skyParts.sun.setAttribute('transform', `translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
  skyParts.moon.setAttribute('transform', `translate(${mx.toFixed(2)} ${my.toFixed(2)})`);
  skyParts.hand.setAttribute('cx', hx.toFixed(2)); skyParts.hand.setAttribute('cy', hy.toFixed(2));
  skyParts.stars.setAttribute('opacity', Math.max(0, Math.min(1, -alt * 2.5)).toFixed(2));
  skyParts.land.setAttribute('fill', mixHex('#1f2b4f', '#7fae6c', Math.max(0, Math.min(1, alt * 1.6 + .5))));
}
// The clock is compact (user 11-14): the dial, the time with the date beside it, and one line of what is happening;
// the note (how long the drive is, when it arrives) is in the Now / Next card, so here it is only the line's tooltip.
let cardKey = '';
function clockCard(big, line, note = '', date = '') {
  clockEl.hidden = false;
  const key = line + '|' + note + '|' + date;
  if (key !== cardKey) { // new words fade in; only the time changes while the clock runs
    cardKey = key;
    const tip = String(note).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;');
    clockText.innerHTML = `<p class="tc-top"><b></b>${date ? `<small class="tc-date" title="${date}">${String(date).split(' · ')[0]}</small>` : ''}</p><span${tip ? ` title="${tip}"` : ''}>${line}</span>`;
    clockText.classList.remove('fresh'); void clockText.offsetWidth; clockText.classList.add('fresh');
  }
  clockText.querySelector('b').textContent = big;
}
// The Now / Next card (user 11-14: the schedule shows what is on and what comes after at the same time). At a place:
// now that place, next the one after and how the guests get there. On the way: now the drive or the walk with its
// arrival, next what they do on arriving. Waiting or asleep before leaving: now where they are, next where they go.
// A day or the whole trip: its title, and its first place.
const howTo = (a, b) => {
  const l = a && b && a.stop !== b.stop ? lines[legOf(a.stop, b.stop)] : null;
  return l && Number.isFinite(l.min) ? `${l.by === 'walk' ? '🚶' : '🚗'} ${hm(l.min)}` : '';
};
function stepRow(s, sub, other = false) {
  const st = stopById(s.stop), t = s.time !== null ? clock(s.time) : T('tbc');
  return { time: other ? `${T('day', { n: s.day + 1 })} · ${t}` : t, title: esc(L(st.name)), sub: sub ?? esc(L(st.what || s.text)) };
}
function nowNext() {
  const s = steps[step];
  if (!s) {
    const day = trip.days[current], first = steps.find(x => x.day === Math.max(0, current));
    return { now: { time: day ? T('day', { n: current + 1 }) : '', title: esc(L(day ? day.title : trip.title)), sub: day ? dayLabel(day.date, S.lang) : esc(L(trip.dates)) },
      nextTag: T('firstTag'), next: first && stepRow(first, null, !day) };
  }
  if (drive && show && drive.start !== null) {
    const ic = drive.walk ? '🚶' : '🚗', min = drive.leg?.min;
    return { moving: true, now: { time: ic, title: T(drive.walk ? 'walking' : 'driving', { to: esc(L(stopById(s.stop).name)) }),
      sub: `${T('arrive', { time: clock(drive.end) })}${Number.isFinite(min) ? ` · ${hm(min)}` : ''}` }, next: stepRow(s) };
  }
  const here = show ? steps[step - 1] : s, after = show ? s : steps[step + 1];
  return { now: here ? stepRow(here) : stepRow(s), next: after ? stepRow(after, [howTo(here, after), esc(L(stopById(after.stop).what || after.text))].filter(Boolean).join(' · ') || null, after.day !== here?.day) : null };
}
const rowHTML = (tag, r, cls) => `<div class="tn-row ${cls}"><b class="tn-tag">${tag}</b><div class="tn-main"><p class="tn-head">${r.time ? `<span class="tn-time">${r.time}</span> ` : ''}<strong>${r.title}</strong></p>${r.sub ? `<p class="tn-sub">${r.sub}</p>` : ''}</div></div>`;
let nowKey = '', placeId = null;
function renderNow(force = false) {
  if (!nowEl) return;
  const key = [step, current, !!drive, show?.i, S.lang].join('|');
  if (key === nowKey && !force) return; nowKey = key;
  const n = nowNext();
  nowEl.classList.toggle('moving', !!n.moving);
  nowEl.innerHTML = `${rowHTML(T('nowTag'), n.now, 'now')}${n.next ? rowHTML(n.nextTag || T('nextTag'), { ...n.next, sub: n.next.how ?? n.next.sub }, 'next') : `<p class="tn-end">${T('tripEnd')}</p>`}
    <button type="button" class="tn-all" aria-controls="trip-panel" aria-expanded="false" title="${T('fullPlan')}">☰</button>`;
  nowEl.querySelector('.tn-all').onclick = () => openPanel(true);
  measure();
}
function renderBar() {
  // Round buttons in the corner (user 11-19: a bar across the foot of the picture took a whole row for two buttons; the
  // day, the time and "8 / 33" in it repeated the clock): Back and Next;
  // where the guests are is still said to a screen reader.
  const s = steps[step], here = s ? `${T('day', { n: s.day + 1 })} · ${s.time !== null ? clock(s.time) : T(s.part)}`
    : current >= 0 ? `${T('day', { n: current + 1 })}` : esc(L(trip.title));
  bar.innerHTML = `<button type="button" data-go="-1" aria-label="${T('prev')}" title="${T('prev')}"${step <= 0 ? ' disabled' : ''}>‹</button>
    <span class="sr">${here}</span><button type="button" data-go="1" aria-label="${T('next')}" title="${T('next')}"${step >= steps.length - 1 ? ' disabled' : ''}>›</button>`;
  bar.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => advanceStep(+b.dataset.go); });
  renderNow();
}
// which ways show, and how: a day's legs (the whole trip: all), greyed up to where the guests are, the next one full
let legsShown = new Set();
function dimFor(day, overview = true) {
  const stops = day ? dayStops(trip, trip.days.indexOf(day)) : trip.stops.map(s => s.id), on = new Set(stops);
  marks.forEach(m => { m.el.classList.toggle('dim', !on.has(m.stop.id)); if (overview) m.hidden = !day && !['stay', 'entry', 'depart'].includes(m.stop.kind) && m.stop.id !== steps[0]?.stop; });
  legsShown = new Set(); lines.forEach((l, k) => { if (!day || (on.has(l.from) && on.has(l.to) && stops.indexOf(l.to) === stops.indexOf(l.from) + 1)) legsShown.add(k); });
  paintLegs(overview ? null : step);
}
// at step i (null: an overview, nothing travelled yet)
function paintLegs(i = step) {
  const s = i === null || i < 0 ? null : steps[i], here = s && i > 0 ? legOf(steps[i - 1].stop, s.stop) : -1;
  let reached = here; // the first step of a day: everything before the way on from here
  if (s && here < 0) { const on = lines.findIndex((l, k) => legsShown.has(k) && l.from === s.stop); reached = on >= 0 ? on - 1 : -1; }
  lines.forEach((l, k) => {
    if (drive?.leg === l) return;
    setLegState(l.line, !legsShown.has(k) ? 'off' : !s ? 'todo' : k <= reached ? 'done' : k === reached + 1 ? 'next' : 'todo');
  });
}
function showDay(i) {
  if (endPeek(() => showDay(i))) return;
  endShow(false); hideIntro(); focusTripModel(); current = i; setHash(i);
  step = -1; // an overview is not a stop: Next enters this day's first place without replaying yesterday
  // A day or the whole trip (user 11-19: icons alone did not say what the trip is): every place shown has its name and
  // a number, its turn in the day; on the whole trip the places to stay show their days ("1", "2-3") and the others
  // their day. Where the day starts (last night's inn) has none.
  const order = i >= 0 ? trip.days[i].stops : null;
  const daysOf = id => { const n = []; trip.days.forEach((d, k) => { if (stopById(id).kind === 'stay' ? d.stay === id : d.stops.includes(id)) n.push(k + 1); }); return n.length > 1 ? `${n[0]}–${n.at(-1)}` : `${n[0] ?? ''}`; };
  marks.forEach(m => {
    const n = order ? order.indexOf(m.stop.id) + 1 : 0, text = order ? (n ? String(n) : '') : daysOf(m.stop.id);
    m.el.classList.remove('focus', 'compact'); m.el.classList.toggle('numbered', !!text); m.no.textContent = text; m.w = 0;
  });
  const day = trip.days[i];
  dimFor(day); // the whole trip names only where it sleeps, enters and ends; a day names everything it visits
  lightFor(i, { line: day ? esc(L(day.title)) : esc(L(trip.title)), note: '', date: day ? dayLabel(day.date, S.lang) : esc(L(trip.dates)) });
  frame(day ? dayStops(trip, i).map(stopById) : trip.stops, day?.frame, !day); // frame: more points the day's view should take in
  render(); renderBar();
}
// The place's introduction (user 11-14): on arriving, once the view has come in, a compact card at the right, in
// the middle of the screen's height: the place's picture, kind and area, its name in English and Japanese, and a few
// lines about it that "More" opens in full (with what the room has, and anything still to be confirmed). Closed by its
// button, gone on the next step; a click on the place's marker brings it back.
const KIND_NAME = k => T('kind_' + k);
const jaName = s => S.lang !== 'ja' && s.name.ja && s.name.ja !== L(s.name) ? `<span class="ti-ja" lang="ja">${esc(s.name.ja)}</span>` : '';
const extraHTML = s => `${s.kind === 'stay' && s.amenities?.length ? `<p class="ti-amen">${s.amenities.map(a => `<span>${esc(L(a))}</span>`).join('')}</p>` : ''}${s.note ? `<p><em class="tp-tbc">${esc(L(s.note))}</em></p>` : ''}`;
let introMore = false;
function showIntro(id, now = false) {
  const s = stopById(id); if (!s || !introEl) return;
  if (placeId !== id) introMore = false;
  const m = marks.find(x => x.stop.id === id), extra = extraHTML(s);
  const pic = m?.src ? `<img src="${m.src}" alt="">` : `<span class="ti-glyph">${glyph(KIND[s.kind].glyph || 'pin')}</span>`;
  introEl.style.setProperty('--c', hex(KIND[s.kind].c));
  introEl.classList.toggle('more', introMore);
  introEl.innerHTML = `<button type="button" class="ti-close" aria-label="${T('close')}">×</button>
    <header><span class="ti-pic">${pic}</span><div><small class="ti-kind">${KIND_NAME(s.kind)}${s.area ? ` · ${esc(L(s.area))}` : ''}</small>
    <h3>${esc(L(s.name))}</h3>${jaName(s)}</div></header>
    <div class="ti-text"><p class="ti-what">${esc(L(s.what))}</p>${introMore ? `${s.intro ? `<p class="ti-about">${esc(L(s.intro))}</p>` : ''}${extra}` : ''}</div>
    ${s.intro || extra ? `<button type="button" class="ti-more" aria-expanded="${introMore}">${T(introMore ? 'less' : 'more')}</button>` : ''}`;
  introEl.querySelector('.ti-close').onclick = () => hideIntro();
  const more = introEl.querySelector('.ti-more');
  if (more) more.onclick = () => { introMore = !introMore; showIntro(id); };
  const fresh = introEl.hidden || placeId !== id;
  introEl.hidden = false; if (fresh) { introEl.classList.remove('in'); void introEl.offsetWidth; introEl.classList.add('in'); }
  // "More" only when there is more: lines cut off by the clamp, or the room's things and notes (read once, on showing)
  placeId = id; renderNow(); measure();
  introDue = -1; if (now) rig.smooth = Math.max(rig.smooth, .9);
}
function hideIntro() {
  introDue = -1; placeId = null;
  if (introEl && !introEl.hidden) { introEl.hidden = true; introEl.classList.remove('in'); }
  renderNow(); measure();
}
const introOpen = () => !!introEl && !introEl.hidden;

function stopHTML(s, isStay) {
  const amen = s.amenities?.length && isStay ? `<p class="tp-amen"><b>${T('amenities')}</b> ${s.amenities.map(a => `<span>${esc(L(a))}</span>`).join('')}</p>` : '';
  const note = s.note ? `<em class="tp-tbc">${esc(L(s.note))}</em>` : '';
  // the Japanese name, to show a driver or at the door
  const ja = S.lang !== 'ja' && s.name.ja && s.name.ja !== L(s.name) ? `<span class="tp-ja" lang="ja">${esc(s.name.ja)}</span>` : '';
  const times = isStay ? `<p class="tp-times">${T('checkTimes')} <em class="tp-tbc">${T('tbc')}</em></p>` : '';
  return `<li class="tp-stop ${s.kind}" style="--c:${hex(KIND[s.kind].c)}"><span class="tp-ic">${KIND[s.kind].ic}</span><div>
    <b>${esc(L(s.name))}</b>${ja}${s.area ? ` <small>${esc(L(s.area))}</small>` : ''}${note}
    <p>${esc(L(s.what))}</p>${times}${amen}</div></li>`;
}
const hm = min => { const m = Math.max(5, Math.round(min / 5) * 5), h = Math.floor(m / 60); return h ? T('hm', { h, m: String(m % 60).padStart(2, '0') }) : T('min', { m }); };
// a drive on the day: from where to where, about how far and how long
function legHTML(from, to) {
  const l = lines.find(x => x.from === from && x.to === to); if (!l) return '';
  const time = !l.km ? '' : ` · ${T(l.by === 'walk' ? 'aboutWalk' : 'about', { km: l.km < 20 ? Math.round(l.km * 10) / 10 : Math.round(l.km / 5) * 5, time: hm(l.min) })}`;
  return `<li class="tp-leg">${T(l.by === 'walk' ? 'walk' : 'drive', { from: esc(L(stopById(from).name)), to: esc(L(stopById(to).name)) })}${time}</li>`;
}
// what is good to know where the guests sleep: the food to try and the weather to expect
function areaHTML(d) {
  const a = (trip.areas || []).find(x => x.stops.includes(d.stay || d.stops[d.stops.length - 1])); if (!a) return '';
  return `<div class="tp-area"><b>${esc(L(a.name))}</b>${a.food ? `<p><span>${T('eat')}</span> ${esc(L(a.food))}</p>` : ''}${a.weather ? `<p><span>${T('weather')}</span> ${esc(L(a.weather))}</p>` : ''}</div>`;
}
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function render() {
  const lang = S.lang;
  marks.forEach(m => { m.label.textContent = L(m.stop.kind === 'entry' && m.stop.marker ? m.stop.marker : m.stop.name); m.w = 0; });
  const days = trip.days.map((d, i) => {
    const open = i === current, stay = d.stay && stopById(d.stay);
    const prev = trip.days[i - 1]?.stay;
    const stops = dayStops(trip, i);
    const items = stops.map((id, k) => (k ? legHTML(stops[k - 1], id) : '') + (k === 0 && id === prev
      ? `<li class="tp-from">${T('from', { place: esc(L(stopById(id).name)) })}</li>` : stopHTML(stopById(id), id === d.stay))).join('');
    const meals = d.meals ? `<p class="tp-meals"><span>${T('meals')}</span> ${esc(L(d.meals))}</p>` : '';
    const list = d.plan?.length ? planHTML(d, prev) : `<ol class="tp-stops">${items}</ol>`;
    const link = `<p class="tp-link"><button type="button" data-copy="${i}">${T('copyLink')}</button><input readonly value="${esc(dayLink(i))}" aria-label="${T('copyLink')}" hidden></p>`;
    const body = open ? `${list}${meals}${d.note ? `<p class="tp-note">${esc(L(d.note))}</p>` : ''}${areaHTML(d)}${link}` : '';
    return `<li class="tp-day${open ? ' on' : ''}"><button type="button" data-day="${i}" aria-expanded="${open}">
      <span class="tp-n">${T('day', { n: i + 1 })}</span><span class="tp-t">${esc(L(d.title))}</span>
      <span class="tp-d">${dayLabel(d.date, lang)}${stay ? ` · ${esc(L(stay.name))}` : ''}</span></button>${body}</li>`;
  }).join('');
  body.innerHTML = `<header><button type="button" class="tp-close" aria-label="${T('closePlan')}">×</button><h2>${esc(L(trip.title))}</h2><p class="tp-dates">${esc(L(trip.dates))}</p>
    ${trip.intro ? `<p class="tp-intro">${esc(L(trip.intro))}</p>` : ''}
    <button type="button" class="tp-all${current < 0 ? ' on' : ''}" data-day="-1">${T('whole')}</button></header><ol class="tp-days">${days}</ol>${goodToKnow()}${legend()}`;
  const close = body.querySelector('.tp-close'); if (close) close.onclick = () => openPanel(false);
  panel.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => { const i = +b.dataset.day; showDay(i === current && i >= 0 ? -1 : i); }; });
  panel.querySelectorAll('[data-stop]').forEach(b => { b.onclick = () => focusStop(b.dataset.stop, b.dataset.part); });
  panel.querySelectorAll('[data-copy]').forEach(b => { b.onclick = async () => {
    const input = b.nextElementSibling;
    try { await navigator.clipboard.writeText(input.value); b.textContent = T('copied'); }
    catch { input.hidden = false; input.select(); } // no clipboard here: the link, selected, to copy by hand
  }; });
  renderNow(true);
}

// a day as morning, afternoon and evening; each entry flies to its place (and an evening one to the evening light)
function planHTML(d, prev) {
  let last = prev, departed = false;
  const groups = PARTS.map(part => {
    const rows = d.plan.filter(p => p.part === part).map(p => {
      const s = p.stop && stopById(p.stop), leg = s && last && last !== s.id ? legHTML(last, s.id) : '';
      const from = s && !departed && prev && s.id !== prev ? `<li class="tp-from">${T('from', { place: esc(L(stopById(prev).name)) })}</li>` : '';
      if (s) { last = s.id; departed = true; }
      const time = `<span class="tp-time">${esc(p.time === 'TBC' || !p.time ? T('tbc') : p.time)}</span>`;
      const what = s ? (s.id === prev && s.id !== d.stay ? `<li class="tp-from">${T('from', { place: esc(L(s.name)) })}</li>` : stopHTML(s, s.id === d.stay)) : '';
      const text = p.text ? `<p class="tp-plantext">${esc(L(p.text))}</p>` : '';
      return `${from}${leg}<li class="tp-plan"${s ? ` data-stop="${s.id}" data-part="${part}" tabindex="0"` : ''}>${time}${text}<ol class="tp-stops">${what}</ol></li>`;
    }).join('');
    return rows ? `<li class="tp-part ${part}"><b>${T(part)}</b><ol>${rows}</ol></li>` : '';
  }).join('');
  return `<ol class="tp-parts">${groups}</ol>${d.planNote ? `<p class="tp-note">${esc(L(d.planNote))}</p>` : ''}`;
}
function goodToKnow() {
  if (!trip.tips?.length && !trip.info?.length) return '';
  const tips = (trip.tips || []).map(t => `<li><b>${esc(L(t.title))}</b> ${esc(L(t.text))}${t.tbc ? ` <em class="tp-tbc">${esc(L(t.tbc))}</em>` : ''}</li>`).join('');
  // the company's own details (contacts, emergency, packing): filled in by hand in the trip's file
  const info = (trip.info || []).map(x => `<li><b>${esc(L(x.title))}</b> ${x.items?.length ? x.items.map(t => esc(L(t))).join(' · ') : `<em class="tp-tbc">${T('tbc')}</em>`}</li>`).join('');
  return `<details class="tp-tips"><summary>${T('goodToKnow')}</summary><ul>${info}${tips}</ul></details>`;
}
function legend() {
  const k = id => `<span><i style="--c:${hex(KIND[id].c)}">${KIND[id].ic}</i>${T('kind_' + id)}</span>`;
  return `<footer class="tp-legend">${['stay', 'experience', 'food', 'depart'].map(k).join('')}<span><i class="tp-dash"></i>${T('way')}</span><small>${T('estimates')}</small></footer>`;
}
// before the UI starts: the trip's language and season (main.js)
export function tripStart(t) {
  if (t?.lang && ['zh', 'en', 'ja'].includes(t.lang)) S.lang = t.lang;
  if (t?.time) setPeriod(t.time, undefined, { immediate: true }); // guests see the map by day, whatever their clock says
  reserveTripModels(t); // before the houses go down: the models' ground stays free
  setSunDeclination(t?.sunDeclination); // the sun of the trip's dates (December's short day), whatever the colours
  return t?.season || null;
}
export function initTripMode(t) {
  const problems = checkTrip(t); if (problems.length) { console.warn('trip:', problems); return false; }
  trip = t; useTripSounds(); document.body.classList.add('trip-mode'); S.tripMode = true; S.tripId = t.id; S.tripDay = -1;
  // the itinerary opens from a button and closes with it again (user 11-13/14): nothing covers the map until asked
  panel = document.createElement('aside'); panel.className = 'trip-panel'; panel.id = 'trip-panel'; panel.setAttribute('aria-label', 'trip'); panel.hidden = true;
  body = document.createElement('div'); body.className = 'tp-body';
  panel.append(body);
  bar = document.createElement('nav'); bar.className = 'trip-bar'; bar.setAttribute('aria-label', 'trip steps');
  // the sun-and-moon clock, top left; under it the Now / Next card with the itinerary's button
  clockEl = document.createElement('div'); clockEl.className = 'trip-clock'; clockEl.setAttribute('aria-live', 'polite');
  clockEl.innerHTML = `<button type="button" class="ts-dial" aria-label="${T('peekNight')}" title="${T('peekNight')}">${skySVG()}</button><div class="ts-text"></div>`;
  clockEl.querySelector('.ts-dial').onclick = peekSky;
  car.addEventListener('click', e => { if (e.target.closest?.('.tact')) playAct(); });
  clockText = clockEl.querySelector('.ts-text');
  const q = c => clockEl.querySelector(c);
  skyParts = { t: q('stop.t'), l: q('stop.l'), sun: q('.sun'), moon: q('.moon'), hand: q('.hand'), stars: q('.stars'), land: q('.land') };
  introEl = document.createElement('article'); introEl.className = 'trip-intro'; introEl.hidden = true; introEl.setAttribute('aria-live', 'polite');
  nowEl = document.createElement('section'); nowEl.className = 'trip-now'; nowEl.setAttribute('aria-label', 'now and next'); nowEl.setAttribute('aria-live', 'polite');
  cornerEl = document.createElement('div'); cornerEl.className = 'trip-corner'; cornerEl.append(clockEl);
  cornerEl.append(nowEl); // under the clock, whatever its height (css .trip-corner)
  document.body.append(panel, cornerEl, bar, introEl); $('labels').appendChild(car);
  const backURL = new URL(location.href); backURL.searchParams.set('trip', 'none'); backURL.hash = '';
  const back = document.querySelector('a.trip-entry') || document.createElement('a');
  back.href = backURL.href; back.textContent = T('backToMap'); back.title = `${back.textContent} (Alt+M)`; back.setAttribute('aria-keyshortcuts','Alt+M');
  quiet(t);
  buildTripModels(trip); buildOverlay(); buildSteps(); render(); renderBar(); openPanel(false);
  setTripHour(12); clockCard(clock(12), esc(L(trip.title)), '', esc(L(trip.dates)));
  addEventListener('keydown', e => { // (capture: before the map's own arrow keys, which would pan the view)
    if (e.defaultPrevented || e.isComposing || e.target.isContentEditable || e.target.closest?.('input,textarea,select,[role="textbox"]')) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyM') { e.preventDefault(); if (!e.repeat) location.assign(back.href); return; }
    if (document.querySelector('.trip-cover')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); advanceStep(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); advanceStep(-1); }
    else if (e.key === 'Escape') { if (introOpen()) hideIntro(); else if (panelOpen()) openPanel(false); }
  }, true);
  // a hand on the map takes the view: the rig lets go, and what was playing is over
  onCameraInteraction(({ type }) => { if (type === 'navigation') return; rig.on = false; if (drive || show) endShow(true); });
  on('lang', render);
  addEventListener('resize', measure); // the cards' sizes, for the view's free middle
  addEventListener('hashchange', () => { const i = dayFromHash(location.hash); if (i !== null && i < trip.days.length && i !== current) showDay(i); });
  // a link to one day opens on that day; otherwise a cover with the trip's name and a start button
  const linked = dayFromHash(location.hash), start = linked !== null && linked < trip.days.length ? linked : -1;
  if (start < 0) cover(back);
  // once the opening flight has landed: the linked day, or (after the cover) the whole trip
  const opening = setInterval(() => {
    if (document.body.classList.contains('camera-show')) return;
    clearInterval(opening); if (start >= 0) showDay(start); // (after the cover, its Start button has already gone to the first place)
  }, 400);
  return true;
}
let bar, clockEl, clockText, introEl, nowEl, cornerEl, clockLive = null;
const panelOpen = () => panel && !panel.hidden;
// A narrow screen (a phone opening the page) gets only a simple fallback layout (css/map.css): narrower cards, smaller type.
const narrow = () => innerWidth <= 700;
let body;
function openPanel(open) {
  // the itinerary takes the Now / Next card's place; closing brings the card back
  panel.hidden = !open; document.body.classList.toggle('trip-panel-open', open);
  if (nowEl) nowEl.hidden = open;
  measure();
}
// what does not belong to the trip is put away while it is shown (user 11-13): the moving traffic, the clouds, the
// season and time pickers, the trip-drawing tool and the other places' flags (css/map.css .trip-mode). The season is the
// trip's own; `snowLine` puts early snow on the high peaks over that season's colours (ground.js snow line, map units).
function quiet(t) {
  showLayer('traffic', false); cloudControls.enabled = false;
  const k = SEASON_KEYS.indexOf(t.season);
  if (k >= 0 && Number.isFinite(t.snowLine)) { SEASON_SNOW_LINES.value.setComponent(k, t.snowLine); SNOW_LINE.value = t.snowLine; }
}
let inkFlight = null, startingInkFlight = false;
function cover(back) {
  const c = document.createElement('div'); c.className = 'trip-cover'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', L(trip.title));
  c.innerHTML = `<div><p class="tc-dates">${esc(L(trip.dates))}</p><h1>${esc(L(trip.title))}</h1>${trip.intro ? `<p>${esc(L(trip.intro))}</p>` : ''}
    <button type="button">${T('start')}</button></div>`;
  if (trip.id === 'craft-cuisine-culture') {
    document.body.classList.add('ink-trip');
    c.querySelector('button').insertAdjacentHTML('beforebegin', `<div class="tc-route"><span>${esc(L({en:'Aizu',zh:'会津'}))}</span><span>${esc(L({en:'Tsubame-Sanjō',zh:'燕三条'}))}</span><span>${esc(L({en:'Niigata',zh:'新潟'}))}</span></div>`);
  }
  const backLink = back.cloneNode(true); backLink.className = 'trip-entry'; c.firstElementChild.append(' ', backLink);
  document.body.appendChild(c); document.body.classList.add('trip-covered');
  globalThis.NIIGATA_TRIP_OPENING?.release(); // (trip-opening.js: the trip's own opening may leave once it has played)
  c.querySelector('button').onclick = () => {
    c.remove(); document.body.classList.remove('trip-covered'); showDay(-1);
    startingInkFlight = trip.id === 'craft-cuisine-culture' && !reducedMotion();
    goStep(0);
    if (startingInkFlight && rig.fly) {
      inkFlight = rig.fly; inkFlight.dur = Math.max(TRIP_MOTION.zoom.inkFlyLeast, inkFlight.dur);
      document.getElementById('stage').classList.add('ink-landing');
    }
    startingInkFlight = false;
  }; // straight to where the trip begins (user 11-14: after Start the guests could not find themselves)
}
const v = new THREE.Vector3(), size = new THREE.Vector2(), lastSize = new THREE.Vector2(-1, -1);
let materialsDirty = true, lastDash = 0, puckX = 0, puckY = 0;
// a style is written only when it changes: the labels sit still most of the time, and each write costs a style pass
const written = new WeakMap();
function setStyle(el, key, value) {
  let w = written.get(el); if (!w) written.set(el, w = {});
  if (w[key] !== value) { w[key] = value; el.style[key] = value; }
}
// The trip's motion, before the map's own camera step (main.js): the drive, the clock and the rig. Everything here
// runs on the map's frame time, so a paused or slowed map pauses or slows the trip too.
let moved = false;
export function tripCamera(elapsed = 0) {
  if (!trip) return;
  const dt = Number.isFinite(elapsed) ? Math.max(0, Math.min(.1, elapsed)) : 0;
  moved = true; tripClock += dt;
  driveStep(dt); playShow(dt); rigStep(dt);
  if (inkFlight) {
    const stage = document.getElementById('stage');
    if (rig.on && rig.fly === inkFlight) {
      const t = inkFlight.t; stage.style.setProperty('--wash', (1 - t*t*(3 - 2*t)).toFixed(3));
    } else { // landed, interrupted by hand, or another stop was selected
      stage.classList.remove('ink-landing'); stage.style.removeProperty('--wash'); inkFlight = null;
    }
  }
  // the dial can be pressed only while the trip's own clock stands still (css .trip-clock.live)
  const live = !show && !drive && !afterPeek; if (live !== clockLive && clockEl) { clockLive = live; clockEl.classList.toggle('live', live); clockEl.querySelector('.ts-dial').disabled = !live; }
  if (introDue >= 0 && tripClock >= introDue && steps[step] && !show && !drive) showIntro(steps[step].stop);
}
export function updateTripMode(dist = 30, elapsed = 0) {
  if (!trip) return;
  if (!moved) tripCamera(elapsed); moved = false;
  tripLoop(drive ? (drive.walk ? walkSound() : 'drive') : null); tripPace(drive?.pace); // the way's sound, after this frame's drive step
  updateTripModels(dist, Number.isFinite(elapsed) ? Math.max(0, Math.min(.1, elapsed)) : 0);
  if (ahead.dirty) drawAhead();
  if (!car.hidden) {
    if (drive) { const x0 = v.copy(carAt).project(camera).x, dx = v.copy(carAhead).project(camera).x - x0; if (Math.abs(dx) > 1e-4 && (dx < 0) !== car.classList.contains('left')) car.classList.toggle('left', dx < 0); }
    if (!drive && atStop) tripModelSpot(atStop, carAt);
    v.copy(carAt).project(camera); puckX = (v.x + 1) / 2 * innerWidth; puckY = (1 - v.y) / 2 * innerHeight;
    setStyle(car, 'transform', `translate(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - v.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-80%)`); }
  renderer.getSize(size);
  // dashes keep about their size on screen: pixels per map unit at the view's distance, in steps (a smooth follow
  // would make every dash crawl along its line while the view zooms)
  const perUnit = size.y / (2 * Math.max(1, dist) * Math.tan(camera.fov * Math.PI / 360)), dashScale = 1.5 ** Math.round(Math.log(perUnit) / Math.log(1.5));
  if (materialsDirty || !size.equals(lastSize) || dashScale !== lastDash) {
    mats.forEach(m => { m.resolution.copy(size); if (m.dashed) m.dashScale = dashScale; }); lastSize.copy(size); lastDash = dashScale; materialsDirty = false;
  }
  // the places' pictures are taken ahead, one a frame, so arriving never waits for one (a first one compiles shaders)
  const unpictured = marks.find(m => !m.pic); if (unpictured) picture(unpictured);
  // labels close together (the Niigata City stops) are stacked upward instead of drawn over each other: the lit and
  // the staying places keep their spot, the others move up
  const shown = [];
  for (const m of marks) {
    if (m.hidden) { m.vis = false; setStyle(m.el, 'display', 'none'); continue; }
    if (!tripModelSpot(m.stop.id, m.pos)) m.pos.copy(m.base); m.pos.y += tripModelTop(m.stop.id) + .1; // the marker stands on its model (where it stands now: trip-models.js may have spread it out)
    v.copy(m.pos).project(camera);
    m.vis = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    if (!m.vis) { setStyle(m.el, 'display', 'none'); continue; }
    m.x = (v.x + 1) / 2 * innerWidth; m.y = (1 - v.y) / 2 * innerHeight;
    if (!m.w) { setStyle(m.el, 'display', ''); m.w = m.el.offsetWidth; m.h = m.el.offsetHeight; } // measured again only after a change
    shown.push(m);
  }
  const rank = m => (m.el.classList.contains('dim') ? 2 : 0) + (m.stop.kind === 'stay' || m.stop.kind === 'entry' ? 0 : 1);
  shown.sort((a, b) => rank(a) - rank(b));
  // the guests' own figure keeps its room (user 11-19: a flag lay over the car or the walker): flags that would cover
  // it move up, as they do for each other. Its box, roughly: on the way round its middle; at a place the walker and the
  // bubble, left of and below the place's point (css .tcar.atstop).
  const placed = [];
  if (!car.hidden) placed.push(car.classList.contains('atstop') ? { l: puckX - 112, r: puckX - 4, t: puckY - 34, b: puckY + 50 } : { l: puckX - 54, r: puckX + 54, t: puckY - 58, b: puckY + 18 });
  for (const m of shown) {
    let top = m.y - m.h, lift = 0;
    const hits = t => placed.some(r => m.x - m.w / 2 < r.r && m.x + m.w / 2 > r.l && t < r.b && t + m.h - 6 > r.t);
    while (lift < 6 && hits(top)) { top -= m.h - 4; lift++; }
    placed.push({ l: m.x - m.w / 2 - 2, r: m.x + m.w / 2 + 2, t: top, b: top + m.h - 6 });
    setStyle(m.el, 'display', ''); if ((lift > 0) !== m.lifted) { m.lifted = lift > 0; m.el.classList.toggle('lifted', m.lifted); }
    setStyle(m.el, 'transform', `translate(${m.x.toFixed(1)}px,${top.toFixed(1)}px) translate(-50%,0)`);
  }
}
