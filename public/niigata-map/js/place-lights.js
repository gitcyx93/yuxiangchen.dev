// Lamps where people are at night besides the houses (the model's night, art.js MODEL_NIGHT.places). Each is one warm
// point that glows, as the fishing fleets' lights do (sea-lights.js, the same points); they come on with the town
// lights (daytime.js uLights) and are not drawn by day. Every light belongs to something:
//   · the big railway stations (the hubs of network-meta.json) and the ferry ports (transit.json): a short row, lifted
//     above the roofs (`lift`) — at the ground they were hidden behind the station's own building;
//   · the road bridges (transport.json roadFeatures, structure 'bridge') longer than `bridgeLong`: a lamp every
//     `bridgeStep` along the deck;
//   · the harbours' gantry cranes and the lighthouses on the breakwater heads (shore.js HARBOUR_LAMPS);
//   · the Shinkansen stations' platforms (a row along each canopy's eave), the tower at Toki Messe (its storeys), the
//     ferry terminals (a row along the hall's eave and down the pier) and the ferries themselves (their portholes):
//     these ride on the models themselves (traffic.js), which move and shrink with the zoom, so their points are kept
//     in the model's own space and follow its matrix.
import { MODEL_NIGHT } from './art.js';
import { createSeaLightParticles } from './particle-nodes.js';
import { scene, P, SURF, SEA } from './scene.js';
import { D } from './data.js';
import { heightAtXZ } from './relief.js';
import { HARBOUR_LAMPS } from './shore.js';

let fixed = null, riders = null, failed = false;
let seed = 977; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const L = MODEL_NIGHT.places;
function cloud(p, look, name) {
  const mesh = createSeaLightParticles({ positions: p, looks: look, colour: L.colour });
  mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; scene.add(mesh);
  return mesh;
}
function buildFixed() {
  const hubs = new Set((D['network-meta']?.hubs || []).map(h => h[0])), p = [], look = [];
  const lamp = (x, z, y, size) => { p.push(x, y, z); look.push(size, rnd() * 6.283, .2 + .3 * rnd()); };
  const ground = (x, z) => SURF + Math.max(0, heightAtXZ(x, z));
  for (const st of D.transport?.stations || []) {
    if (!hubs.has(st.n)) continue;
    const [x, z] = P(...st.at), n = 4, y = ground(x, z) + L.lift;
    const [x2, z2] = P(st.at[0] + Math.cos(st.a) / .79 * 1e-3, st.at[1] + Math.sin(st.a) * 1e-3), d = Math.hypot(x2 - x, z2 - z) || 1;
    for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) * .11; lamp(x + (x2 - x) / d * k, z + (z2 - z) / d * k, y, L.hub); }
  }
  for (const at of Object.values(D.transit?.ports || {})) {
    const [x, z] = P(...at);
    for (let i = 0; i < 10; i++) { const a = x + ((i >> 1) - 2) * .09, b = z + (i % 2 ? .07 : -.07); lamp(a, b, Math.max(SEA, ground(a, b)) + L.lift, L.port); } // two rows along the quay
  }
  for (const f of D.transport?.roadFeatures || []) {
    if (f.structure !== 'bridge') continue;
    const pts = f.points.map(q => P(...q)); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (len < L.bridgeLong) continue;
    let next = L.bridgeStep / 2, run = 0;
    for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], seg = Math.hypot(bx - ax, bz - az);
      while (next <= run + seg) { const t = (next - run) / (seg || 1), x = ax + (bx - ax) * t, z = az + (bz - az) * t; lamp(x, z, ground(x, z) + .1, L.bridge); next += L.bridgeStep; }
      run += seg; }
  }
  for (const [x, y, z, kind] of HARBOUR_LAMPS) lamp(x, z, y, kind === 'crane' ? L.quay : L.beacon); // the harbours' cranes and lighthouses (shore.js)
  return p.length ? cloud(p, look, 'place-lights') : null;
}
// points in a model's own space: [x, y, z, size]
const PLATFORM = (len, x, y, n) => Array.from({ length: n * 2 }, (_, i) => [i < n ? -x : x, y, (((i % n) + .5) / n - .5) * len, L.platform]);
const ON_MODEL = {
  niigataStation: PLATFORM(1.4, .45, .5, 6), shinkansenStation: PLATFORM(.85, .3, .47, 3),
  cranes: [-.16, 0, .16].flatMap(x => [[x, .56, 0, L.quay], [x, .5, .5, L.quay]]),
  terminal: [-.24, -.08, .08, .24].map(x => [x, .26, .12, L.quay]).concat([.08, .26, .44, .62].map(z => [.26, .1, z, L.quay]), [.26, .44, .62].map(z => [.04, .1, z, L.quay])),
  ferry: [-1, 1].flatMap(sd => [-.55, -.33, -.11, .11, .33].flatMap(z => [[sd * .2, .3, z, L.porthole], [sd * .18, .42, z + .05, L.porthole]])),
  nikkoTower: [.32, .58, .84, 1.10].flatMap(y => [[0, y, .085], [0, y, -.085], [.11, y, 0], [-.11, y, 0]].map(q => [...q, L.tower])).concat([[0, 1.4, 0, L.tower * 1.3]]),
};
function buildRiders() {
  const list = [];
  scene.traverse(o => { const ferry = o.parent?.userData?.ferry && o.parent.children[0] === o && o.isGroup, pts = ferry ? ON_MODEL.ferry : ON_MODEL[o.name] || ON_MODEL[o.name.split(' ')[0]]; if (!pts) return;
    const mesh = cloud(pts.flatMap(q => q.slice(0, 3)), pts.flatMap(q => [q[3], rnd() * 6.283, .2 + .3 * rnd()]), 'place-lights:' + o.name);
    mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; list.push({ mesh, on: o }); });
  return list;
}
const shown = o => { for (let a = o; a; a = a.parent) if (!a.visible) return false; return true; };

// on: 0 by day … 1 at night; time in seconds; scale: the renderer's pixel ratio
export function updatePlaceLights(on, time, scale = 1) {
  if (on <= .01) { if (fixed) fixed.visible = false; riders?.forEach(r => { r.mesh.visible = false; }); return; }
  if (!fixed && !failed) { if (!D.transport) return; try { fixed = buildFixed(); riders = buildRiders(); failed = !fixed; } catch (error) { failed = true; console.error(error); } }
  const set = mesh => { const u = mesh.material.uniforms; mesh.visible = true; u.uOn.value = on; u.uT.value = time; u.uScale.value = scale; };
  if (fixed) set(fixed);
  riders?.forEach(r => { if (!shown(r.on)) { r.mesh.visible = false; return; } r.on.updateWorldMatrix(true, false); r.mesh.matrix.copy(r.on.matrixWorld); r.mesh.matrixWorld.copy(r.on.matrixWorld); set(r.mesh); });
}
