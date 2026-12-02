// The models of a guest trip's places (user 11-13: a trip's places are models on the map, not just markers; places to
// stay are shown as icons for now, so they have none). Built only
// in trip mode (trip-mode.js) from each stop's `model` (data/trips/*.json), so places that are still to be confirmed do
// not appear on the ordinary map. Drawn with the place models' own pieces (spotmodels.js) and sized the same way: bigger
// from afar, coming down toward their own size up close (scale-law.js spotGrow).
// Sizes in model units; y = 0 is the ground.
import * as THREE from 'three';
import { scene, P, SURF, controls, lonOf, latOf } from './scene.js';
import { heightAt } from './relief.js';
import { spotGrow, SPOT_GROW_MIN, SPOT_GROW_MAX } from './scale-law.js';
import { M, add, box, cyl, ball, disc, house } from './spotmodels.js';
import { CLEAR } from './details.js';
import { STAGE_CHANGE, hopProgress, TRIP_MOTION } from './motion-law.js';
import { buildVignette, hasVignette, VIGNETTE_LIGHT } from './trip-vignettes.js';
import { localModelOf } from './beyond-local.js';
import { tripToy } from './sound.js';
import { W100, WATER100_GLSL } from './water-map.js';
import { SITE_GROUND_ENABLED } from './site-ground.js';

const WOOD = 0x8a5a3b, DARK = 0x5b3e2b, TILE = 0x46525e, WHITE = 0xf6f1e7, STONE = 0x9a9488, WATER = 0x4aa8dc;
const COPPER = 0xc8743f, PLASTER = 0xece6da, NOREN = 0x2f4a6b, RED = 0xd8402f;
const glow = (c, i = .9) => M(c, { emissive: c, emissiveIntensity: i });
const lantern = (g, x, y, z) => { const l = ball(g, .045, glow(0xffd27a, .7), x, y, z, 6); l.scale.y = 1.35; return l; };
const lattice = (g, w, x, y, z, ry = 0) => { // a front of thin wooden bars (machiya koshi)
  const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f);
  for (let i = 0; i < 9; i++) box(f, .012, .2, .012, M(DARK), -w / 2 + (i + .5) * w / 9, 0, 0);
  return f;
};

const BUILD = {

  // a craftsman's shop and workshop in an old wooden house: hammered copper kettles and vases at the front, the hearth's
  // glow inside
  copper_workshop(g) {
    house(g, { w: .72, d: .5, h: .38, wall: WOOD, roof: TILE, rh: .22 });
    lattice(g, .6, 0, .06, .255);
    box(g, .2, .14, .02, glow(0xff8a3a, .8), .2, .04, .252);
    box(g, .56, .05, .16, M(DARK), 0, 0, .38);
    [[-.2, .085], [-.06, .07], [.08, .09], [.22, .075]].forEach(([x, r], i) => {
      const pot = ball(g, r, M(COPPER, { metalness: .6, roughness: .35 }), x, .05 + r, .38, 10); pot.scale.y = i % 2 ? 1.5 : .9;
    });
    return .62;
  },
  // a post town of the Edo period: thatched farmhouses either side of the old road (Ouchi-juku)
  thatched_village(g) {
    box(g, .22, .01, 1.5, M(0xb9a98c), 0, 0, 0); // the road
    [-.55, -.18, .2, .58].forEach((z, i) => [-1, 1].forEach(side => {
      const hs = new THREE.Group(); hs.position.set(side * .34, 0, z); hs.rotation.y = side * Math.PI / 2; g.add(hs);
      box(hs, .36, .16, .26, M(i % 2 ? 0xd9cdb6 : 0xcfc2a6));
      const roof = add(hs, new THREE.ConeGeometry(.3, .3, 4), M(0x8a7350), 0, .31, 0); roof.rotation.y = Math.PI / 4; roof.scale.set(1.25, 1, .95);
    }));
    return .5;
  },
  // a temple hall on a wooded hill: Sazaedo's hexagonal hall rising in a spiral, a red gate before it
  temple_hall(g) {
    add(g, new THREE.CylinderGeometry(.62, .7, .14, 18), M(0x6f8f5a), 0, .07, 0);
    let y = .14; [[.2, .16], [.16, .14], [.12, .12]].forEach(([r, h]) => { add(g, new THREE.CylinderGeometry(r, r, h, 6), M(WOOD), 0, y + h / 2, 0); y += h; });
    add(g, new THREE.ConeGeometry(.16, .14, 6), M(TILE), 0, y + .07, 0);
    box(g, .2, .02, .02, M(RED), 0, .32, .5); [-.08, .08].forEach(x => box(g, .02, .18, .02, M(RED), x, .14, .5));
    return .7;
  },
  // an old merchants' street: townhouses with lattice fronts and deep eaves, lanterns
  machiya_row(g) {
    [-.48, -.16, .16, .48].forEach((x, i) => {
      house(g, { w: .3, d: .5, h: .3 + (i % 2) * .08, wall: i % 2 ? WOOD : DARK, roof: TILE, rh: .16, x });
      lattice(g, .24, x, .05, .255);
    });
    lantern(g, -.32, .26, .3); lantern(g, .32, .26, .3);
    return .55;
  },
  // an old storehouse (kura) turned workshop: thick white walls, a dark plinth, the heavy tiled roof
  storehouse(g) {
    house(g, { w: .5, d: .38, h: .38, wall: PLASTER, roof: TILE, rh: .18 });
    box(g, .5, .1, .385, M(DARK), 0, 0, 0); box(g, .14, .2, .01, M(DARK), 0, .02, .195);
    return .6;
  },
  // the smithy: an open-sided forge with the fire glowing, the anvil, the quench trough
  sword_forge(g) {
    box(g, .76, .03, .6, M(STONE));
    [[-.34, -.26], [.34, -.26], [-.34, .26], [.34, .26]].forEach(([x, z]) => cyl(g, .025, .025, .4, M(DARK), x, .03, z, 6));
    const roof = add(g, new THREE.ConeGeometry(.66, .22, 4), M(TILE), 0, .54, 0); roof.rotation.y = Math.PI / 4; roof.scale.set(1.25, 1, 1);
    box(g, .24, .18, .2, M(0x6b6158), -.18, .03, -.12); box(g, .14, .06, .1, glow(0xff6a1a, 1.2), -.18, .21, -.12);
    cyl(g, .05, .07, .12, M(0x3a3a3a), .12, .03, .02, 8); box(g, .16, .04, .07, M(0x2c2c2c), .12, .15, .02);
    box(g, .3, .08, .1, M(WOOD), .14, .03, .2); box(g, .26, .02, .07, M(WATER), .14, .1, .2);
    return .65;
  },

  // the port town: a white-walled old customs house with its little tower, a quay and a moored boat
  port_town(g) {
    box(g, .9, .26, .42, M(PLASTER), 0, 0, -.1); box(g, .94, .04, .46, M(TILE), 0, .26, -.1);
    box(g, .18, .2, .18, M(PLASTER), 0, .3, -.1); const top = add(g, new THREE.ConeGeometry(.16, .14, 4), M(TILE), 0, .57, -.1); top.rotation.y = Math.PI / 4;
    [-.3, -.1, .1, .3].forEach(x => box(g, .08, .12, .01, M(DARK), x, .06, .115));
    const sea = add(g, new THREE.PlaneGeometry(1.4, .4), M(WATER, { roughness: .3 }), 0, .015, .48); sea.rotation.x = -Math.PI / 2;
    box(g, 1.2, .05, .06, M(STONE), 0, 0, .27);
    const hull = box(g, .36, .07, .12, M(0xf2f2f2), .25, .0, .5); hull.rotation.y = .1; box(g, .12, .07, .08, M(NOREN), .22, .07, .5);
    return .7;
  },
  // the brewery: white storehouses, the brick chimney, the cedar ball over the door and a great wooden vat
  sake_brewery(g) {
    house(g, { w: .62, d: .42, h: .36, wall: PLASTER, roof: TILE, rh: .2, x: -.12, z: -.08 });
    box(g, .62, .08, .425, M(DARK), -.12, 0, -.08); // the dark plinth of a storehouse
    house(g, { w: .36, d: .32, h: .3, wall: PLASTER, roof: TILE, rh: .16, x: .38, z: .02, ry: Math.PI / 2 });
    cyl(g, .05, .065, .9, M(0x9c5a3c), -.36, 0, -.2, 8);
    ball(g, .06, M(0x6f7d3a), -.12, .3, .15, 8); // sugidama, the ball of cedar that says new sake is ready
    cyl(g, .12, .12, .22, M(WOOD), .32, 0, .3, 12); disc(g, .12, M(DARK), .32, .225, .3);
    return .95;
  },
  // a small Japanese restaurant: a low wooden front with its indigo noren curtain and a lantern
  restaurant(g) {
    house(g, { w: .5, d: .4, h: .3, wall: WOOD, roof: TILE, rh: .16 });
    [-.12, 0, .12].forEach(x => box(g, .1, .12, .01, M(NOREN), x, .16, .205));
    lantern(g, .2, .2, .23);
    return .48;
  },
  // a Furumachi teahouse (ryotei): two wooden floors behind a black wall, red paper lanterns along the eaves
  ryotei(g) {
    box(g, .9, .14, .02, M(0x2b2b2b), 0, 0, .3);
    house(g, { w: .74, d: .48, h: .5, wall: WOOD, roof: TILE, rh: .2, z: -.05 });
    box(g, .78, .02, .52, M(DARK), 0, .25, -.05);
    lattice(g, .6, 0, .3, .2);
    [-.3, -.1, .1, .3].forEach(x => { const l = ball(g, .045, glow(RED, .6), x, .2, .26, 6); l.scale.y = 1.4; });
    return .72;
  }
};
export const TRIP_MODEL_KINDS = Object.keys(BUILD);

// ---- moving apart the places that lie on one another (user 11-26; docs/map-rules.md 3, the trip's exception) ----
// A day's stops are often a few hundred metres to a few kilometres apart (Ouchi-juku and Misawaya 204 m, Furumachi's
// five 170–730 m), and even at the trip's close stop distance their fine models, each standing on its own ground, lie
// on one another. So every place takes a disc of its own (its ground's width, SPREAD.room of a fine model) and the
// discs push each other apart while each is drawn back toward its true point, until none lies on another (a few
// hundred small steps, once, when the trip is built): the places keep their places on the map as nearly as they can,
// a neighbour that was not in the way is not moved, and one that moves has a thread down to a dot on its true point.
// The layout is made for the trip's stop distance and scales with the models' size about the true points. Coming
// nearer than SPREAD.back they go home; going out past SPREAD.at they move apart again: each time one short hop along
// an arc (motion-law.js STAGE_CHANGE), never sliding with the zoom. Only the trip's overlay moves: the map, the routes
// and the true points stay.
// at / back: the view's distance (map units) beyond which they move apart, within which they go home; room: the disc a
// place takes, in fine-model widths; pull: how hard a place is drawn back to its point at each step; moved: the least
// move (map units) that gets a thread
const TRAY = Object.freeze({ thick: .16, over: 1.27, colour: 0x8a7457 }); // of the disc's radius; the disc's rim reaches 1.25 of it
const SPREAD = Object.freeze({ at: 3.0, back: 2.2, room: SITE_GROUND_ENABLED ? TRAY.over : 1.12, pull: .04, steps: 400, moved: .03 });
const FINE = Object.freeze({ size: .95, near: 40 }); // the fine model's footprint in model units; built when the view is this near (map units)
const K0 = SPOT_GROW_MIN; // the models' scale at the trip's stop distance: the layout is made for it
const spread = { want: 0, t: 1, from: 0 };
const threads = new THREE.Group(); threads.name = 'trip-model threads';
const threadMat = new THREE.LineBasicMaterial({ color: 0x3a3026, transparent: true, opacity: 0 }), dotMat = new THREE.MeshBasicMaterial({ color: 0x3a3026, transparent: true, opacity: 0 });
function layOut(list) {
  const diameter = SPREAD.room * FINE.size * K0;
  const anchors = list.map(m => new THREE.Vector2(m.p0.x, m.p0.z));
  const p = anchors.map(q => q.clone()), delta = new THREE.Vector2();
  // Finish without the pull so the last pass leaves the discs separated.
  for (let step = 0; step < SPREAD.steps + 60; step++) {
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      delta.subVectors(p[j], p[i]);
      const distance = delta.length();
      if (distance >= diameter) continue;
      if (distance > 0) delta.divideScalar(distance);
      else delta.set(Math.cos(i * 2.4 + j), Math.sin(i * 2.4 + j));
      delta.multiplyScalar((diameter - distance) / 2);
      p[i].sub(delta); p[j].add(delta);
    }
    if (step < SPREAD.steps) p.forEach((q, i) => q.lerp(anchors[i], SPREAD.pull));
  }
  const moved = list.filter((m, i) => { m.off = new THREE.Vector3(p[i].x - m.p0.x, 0, p[i].y - m.p0.z); return m.off.length() > SPREAD.moved; });
  moved.sort((a, b) => a.order - b.order).forEach((m, i) => { m.ring = { i, n: moved.length };
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), threadMat); line.frustumCulled = false;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(.05, 12).rotateX(-Math.PI / 2), dotMat); dot.position.copy(m.p0); dot.position.y += .02;
    m.thread = line; threads.add(line, dot); });
}
const placeOf = (m, k, out) => out.copy(m.p0).addScaledVector(m.off, k / K0);
// where a stop's model stands now (out), or, given the view's distance `at`, where it will stand seen from there
export function tripModelSpot(id, out = new THREE.Vector3(), at = null) {
  const m = built.find(b => b.stop.id === id); if (!m) return null;
  if (at === null || !m.ring) return out.copy(m.g.position);
  const k = Math.round(BASE * THREE.MathUtils.clamp(spotGrow(at), SPOT_GROW_MIN, SPOT_GROW_MAX) * 1000) / 1000;
  if (at <= SPREAD.back) return out.copy(m.p0);
  placeOf(m, k, out); return out.setY(SURF + Math.max(0, heightAt(lonOf(out.x), latOf(out.z))));
}

// ---- a fine model's ground: the land's at home, a tray when lifted out (user 11-26; docs/map-rules.md 3, the trip) ----
// A place's ground belongs to the land (site-ground.js). At home, on its true point, the fine model's ground disc
// (assets/ground/patch.js) gives way to the map's own water pixel by pixel, as the map's place models' lawns do, so it
// never lies over a real lake or river. Spread round a ring it is away from its place, a piece lifted off the map: it
// then stands on a tray with a thickness and a shadow, so it reads as a thing carried there, not as ground pasted on
// someone else's land. (The user means to remake this ground later: treat the disc and the tray as a stopgap.)
function groundOrTray(m, v) {
  const R = v.size / 2, patch = v.ground;
  m.home = { value: 1 };
  // (its ground and its own water both: where the map has water the map's is the one drawn, Fukushimagata's lagoon)
  if (W100.tex) patch?.traverse(o => { if (!o.isMesh) return;
    const mat = o.material, before = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => { before?.call(mat, sh, r);
      Object.assign(sh.uniforms, { uWater100: { value: W100.tex }, uWater100Flow: { value: W100.flow }, uWater100Along: { value: W100.along }, uWater100Grid: { value: W100.grid }, uTripHome: m.home });
      sh.vertexShader = 'varying vec2 vTripGround;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vTripGround = ( modelMatrix * vec4( transformed, 1. ) ).xz;');
      sh.fragmentShader = 'varying vec2 vTripGround; uniform float uTripHome;\n' + WATER100_GLSL + sh.fragmentShader.replace('void main() {', 'void main() {\n  if ( uTripHome > .5 && water100( vTripGround ).x < 0. ) discard;');
    };
    mat.customProgramCacheKey = () => 'trip-ground-home'; mat.needsUpdate = true;
  });
  // the tray: its top just under the disc's sunk rim (patch.js: the rim sinks R · .18 at 1.25 R)
  const t = R * TRAY.thick, tray = new THREE.Mesh(new THREE.CylinderGeometry(R * TRAY.over, R * (TRAY.over - .05), t, 64), M(TRAY.colour, { flatShading: false }));
  tray.position.y = -R * .17 - t / 2; tray.castShadow = tray.receiveShadow = true; tray.visible = false; tray.name = 'tray';
  v.group.add(tray); m.tray = tray;
  m.trayLift = (R * .17 + t) * v.group.scale.x; // (lifted out, the whole piece stands on its tray, the tray on the land)
}

// ---- the fine models (trip-vignettes.js), built one at a time as the view comes near, in place of the simple ones ----
let fineBusy = false;
function buildFineNear() {
  if (fineBusy) return; const t = controls.target;
  const next = built.filter(m => !m.fine && !m.noFine && Math.hypot(m.p0.x - t.x, m.p0.z - t.z) < FINE.near).sort((a, b) => Math.hypot(a.p0.x - t.x, a.p0.z - t.z) - Math.hypot(b.p0.x - t.x, b.p0.z - t.z))[0];
  if (!next) return; fineBusy = true;
  setTimeout(() => { // (off the frame: a fine model takes a few to a couple of hundred milliseconds)
    try { const v = buildVignette(next.stop.id, season); if (!v) { next.noFine = true; return; }
      const k = FINE.size / v.size; v.group.scale.setScalar(k); next.g.add(v.group); next.fine = v.group; next.h = Math.max(.3, v.height * k);
      if (next.toy) next.toy.visible = false;
      if (SITE_GROUND_ENABLED) groundOrTray(next, v);
      if (Math.hypot(next.p0.x - controls.target.x, next.p0.z - controls.target.z) < 8) tripToy('pop'); }
    catch (error) { next.noFine = true; console.error('trip model', next.stop.id, error); }
    finally { fineBusy = false; }
  }, 0);
}
let season = 'autumn';
export function setTripModelSeason(s) { season = s || season; }



const built = [];
let lastK = 1;
const BASE = 1, CLEAR_R = .25; // model scale at the middle zoom; ground kept free of houses round each (map units)
// before the houses are placed (main.js order): keep their ground free
export function reserveTripModels(trip) {
  for (const s of trip?.stops || []) if (BUILD[s.model]) CLEAR.push([...P(...s.lonlat), CLEAR_R]);
}
export function buildTripModels(trip) {
  season = trip.season || season;
  trip.stops.forEach((s, order) => {
    if (built.some(b => b.stop.id === s.id)) return; // (a place visited twice, as an inn: one model)
    const fine = hasVignette(s.id); if (!BUILD[s.model] && !fine) return;
    const g = new THREE.Group(), [x, z] = P(...s.lonlat);
    g.position.set(x, SURF + Math.max(0, heightAt(...s.lonlat)) + .01, z);
    let h = .3, toy = null;
    if (BUILD[s.model]) { toy = new THREE.Group(); toy.name = 'simple'; g.add(toy); h = BUILD[s.model](toy); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    g.name = 'trip-model:' + s.id; scene.add(g); built.push({ g, h, stop: s, toy, order, p0: g.position.clone() });
    const local = fine && localModelOf(s.id); if (local) local.visible = false; // (the castle on the map: its fine model stands in for it)
  });
  layOut(built); scene.add(threads);
  return built;
}
// the height of a stop's model at the current zoom, for its marker to stand on top
export const tripModelTop = id => { const m = built.find(b => b.stop.id === id); return m ? m.h * m.g.scale.x : 0; };
// The place the guests have arrived at stands out (user 11-19: arriving, the place itself could hardly be made out, at
// the closest view its model is some twenty pixels wide): its model grows to FOCUS times the others' size, easing
// there and back, so what the introduction is about is the thing in the middle of the picture.
const FOCUS = 1.35, FOCUS_TIME = .6; // seconds to grow or shrink (the camera comes close enough now: a little bigger is enough, user 11-26)
let focused = null;
export function focusTripModel(id = null) { if (id && id !== focused && built.some(m => m.stop.id === id)) tripToy('arrive'); focused = id; }
export function updateTripModels(dist, dt = 0) {
  const k = Math.round(BASE * THREE.MathUtils.clamp(spotGrow(dist), SPOT_GROW_MIN, SPOT_GROW_MAX) * 1000) / 1000;
  lastK = k;
  // spread or home: a change of side starts one hop (with a little give between, so a zoom about the edge does not flicker)
  const want = dist > SPREAD.at ? 1 : dist < SPREAD.back ? 0 : spread.want;
  if (want !== spread.want) { spread.from = spread.want; spread.want = want; spread.t = 0; if (built.some(m => m.ring && m.g.visible)) tripToy(want ? 'spread' : 'gather'); }
  spread.t = Math.min(1, spread.t + (dt > 0 ? dt / (STAGE_CHANGE.seconds + STAGE_CHANGE.stagger * 4) : 1));
  VIGNETTE_LIGHT.wind.time.value += dt;
  let shown = 0;
  for (const m of built) {
    const to = m.stop.id === focused ? 1 : 0, f = m.focus ?? 0;
    if (f !== to) m.focus = dt > 0 ? THREE.MathUtils.clamp(f + Math.sign(to - f) * dt / FOCUS_TIME, 0, 1) : f;
    const e = m.focus ?? 0;
    m.g.scale.setScalar(k * (1 + (FOCUS - 1) * e * e * (3 - 2 * e)));
    if (!m.ring) continue;
    // along the hop: from home to its place apart from the others (or back), lifted on an arc
    const hp = hopProgress(spread.t, m.ring.i, m.ring.n), u = spread.from + (spread.want - spread.from) * hp;
    if (m.home) {
      m.home.value = u < .02 ? 1 : 0;
      m.tray.visible = u > .5;
      m.fine.position.y = m.tray.visible ? m.trayLift : 0;
    }
    const out = placeOf(m, k, new THREE.Vector3());
    m.g.position.lerpVectors(m.p0, out.setY(m.p0.y), u);
    // standing on the ground where it is now (its place may be up a hillside), lifted along the hop's arc
    m.g.position.y = SURF + Math.max(0, heightAt(lonOf(m.g.position.x), latOf(m.g.position.z))) + .01 + Math.sin(Math.PI * hp) * STAGE_CHANGE.lift * k * (spread.from !== spread.want ? 1 : 0);
    const a = m.thread.geometry.attributes.position; a.setXYZ(0, m.p0.x, m.p0.y + .02, m.p0.z); a.setXYZ(1, m.g.position.x, m.g.position.y + .02, m.g.position.z); a.needsUpdate = true;
    shown = Math.max(shown, u);
  }
  threadMat.opacity = dotMat.opacity = .55 * shown; threads.visible = shown > .02;
  buildFineNear();
}
// the model drawn for a stop, if any (trip-mode.js: the stop's picture)
export const tripModelOf = id => built.find(b => b.stop.id === id)?.g || null;
