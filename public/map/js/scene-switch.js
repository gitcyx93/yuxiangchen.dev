import { HEIGHT_CAPTURE_LAYER, drawHeightBatches } from './street-height-batches.js';
import { StreetTreeSight, streetEyeLift, streetSolid } from './street-camera.js';
import { readMapPixels } from './render-readback.js';
// Scenes the picture changes over to (user 11-18). The map draws a house some ten times too long, so a street at its
// true proportions does not fit between the map's houses. A finished place is therefore a small world of its own,
// built in metres as on the study pages, and the map changes over to it without a click: scroll in over the place
// and, nearer than the scene's `enter`, the scene fades in where the map was; scroll out past `exit` and the map is back.
//
// ── What a scene's content module exports (the default export, or `scene`) ──────────────────────────────────────────
//   id        the id of the explicit ArtLab visit and its loader in artLabSceneRegistry
//   anchor    [lon, lat] of the scene's origin
//   heading   degrees clockwise from north that the scene's −Z points to (0: −Z is north, +X is east, as on the map)
//   bounds    where the point in view may go, metres from the origin in the scene's own axes:
//             { radius } or { x0, x1, z0, z1 }, and near: the nearest the camera may come to that point (default 14),
//             apron: metres beyond the bounds over which the scene's ground gives way to the map's (default 60),
//             edge: optional { radius }, { x0, x1, z0, z1 } or { points: [[x, z], …] } (star-shaped about the origin): where that starts, if the scene's ground and woods reach
//             further than the point in view may go (default: the bounds themselves)
//   build()   → { group, update(t, env), dispose() }, or a promise of it. Called once, the first time the camera comes
//             near. group: a THREE.Object3D in metres, y up, the ground at y = 0, with its own ground under everything
//             inside `bounds` and a little beyond. update: every frame while the scene shows; t in seconds,
//             env = { dt, season ('spring' … 'winter'), roofSnow and snowLies (the map's own snow on roofs and ground, 0 … as the
//             season turns), night (0 day … 1 night), hour, sunDir (in the scene's axes), distance (metres from the
//             camera to the point in view) }. update may return a newly replaced subtree to prepare for this frame.
//             dispose: free what build made.
//             It may also have heightAt(x, z): the ground's height, if the ground is not flat (the edge follows it).
//             staticTransforms: true for scenes whose mounted children don't move after being built (shader animation is fine).
//             occlude(camera, renderer, blocks, scene) may temporarily skip confirmed hidden colour batches; it can
//             return a cleanup callback. It must leave shadow casters and unsettled query results alone.
//   backdrop  optional, build() → the same shape: a ring of simplified town to stand between the scene and the far view
//
// ── Blocks: parts built as the view needs them ─────────────────────────────────────────────────────────────────────
// A scene is as fine as a study page where the view is, and that is built as the camera goes, not all at once. What
// build() returns may have `blocks`:
//   blocks = {
//     wanted(view) → [key, …]   the blocks this view needs, the most needed first (keys: strings of the content's own).
//                               Called every frame while the scene shows, and already while the map still shows and
//                               the camera is coming in, so the first blocks are there at the change.
//                               view = { eye: [x, y, z], target: [x, y, z] (metres, the scene's axes), distance (eye to
//                               target), focalPx (vertical focal length in drawing-buffer pixels), sees(x0, z0, x1, z1,
//                               y0 = 0, y1 = 40) → whether that box is in the picture,
//                               inside (false while the map still shows) }
//     load(key) → { group, update?(t, env), setFade?(k), dispose?() } or a promise of it. group: in the scene's axes,
//                               put under the scene's group by this file. Built one at a time (atOnce); a long build
//                               should be async and give way (await) between its parts, or the picture stops meanwhile.
//     onFade?(key, k)           k 0 → 1 as the block comes in (1 → 0 as it goes): fade the coarse stand-in the other way
//     fade = .5, keep = 6, atOnce = 1   seconds to fade; seconds a block stays after wanted() last named it; builds at once
//   }
// A block with setFade(k) is faded in and out by it (0 not there … 1 all there); without, it appears at once.
// The arithmetic is scene-switch-law.js Blocks. window.niigataMap.sceneSwitch() reports how many are in and being built.
//
// What the content must leave to this file: lights, sky, fog, shadows, the tone curve and the lens are the map's own,
// the same objects, so the hour, the season's light and the haze are the same on both sides of the change. Do not add
// a sun, a sky dome or a tone curve; lamps of the scene's own (point lights) are fine. Materials are ordinary three
// materials that take lights and fog; shaders should work in the object's own space (the group is drawn scaled).
// Everything in the group is put on a render layer of its own, also what is added later (once a second).
// Code that a material adds to three's shaders may measure in world space: it is given the scene's metres there (see
// inSceneSpace below); a ShaderMaterial of the scene's own is not, and must measure in the object's space.
//
// ── How it is shown ────────────────────────────────────────────────────────────────────────────────────────────────
// One camera. The scene's group stands in the map's own scene, scaled by magnify / (metres per map unit) about the
// point in view, so the place under the point in view is the true place, and its houses are as large on screen as
// the map's were. Because it is the same camera, direction, tilt and the point in view agree by construction, and
// because it is the same lights, so do the hour and the season. Gestures move the point in view by 1 / magnify of
// what they move on the map (camera.js CAMERA_NAV.gain), so the spot that was grabbed stays under the pointer, and the
// camera never leaves the true place: scrolling out, the map is where the scene was.
// A frame inside a scene: the map's far side as it is (the hills, the sea, the town's skyline, in their true
// directions, alive, moving rightly as the camera turns); on the near side only the map's ground, water and roads, its
// houses and trees left out; and over them the scene (its own render layer, through the same lens and film passes).
// So the coast, the river and the roads round the place stay where they were when the picture changes: only what
// stands on the ground changes. During the change (about half a second, eased) the whole map fades out over that and
// the scene fades in.
// The other way considered for the far view was to picture the map once on entering, as a ring round the scene. It
// costs one drawing instead of two or three a frame, but stands still (no trains, no clouds' shadows, a wrong hour
// after the time is changed) and does not shift as the camera moves; cost was not the concern, so the map is drawn.
// What does not agree: the scene is shown `magnify` times larger than the ground it stands on, so it covers more of
// the map's ground than its true plot (as the map's own houses do), and its edge meets the map's ground with nothing
// between: a scene should reach past what the view shows at `enter`, or bring a `backdrop` ring of roofs.
import { createStreetApronMaterial, createStreetPicturePass, createStreetHeightMaterial } from './street-composite-nodes.js';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, screenUV, smoothstep, texture, vec4 } from 'three/tsl';
import { renderer, scene, camera, controls, P, NEAR_LIGHT, SURF } from './scene.js';
import { heightAtXZ } from './relief.js';
import { renderMap } from './night-grade.js';
import { artLabSceneRegistry, sceneDistance } from './near-scenes.js';
import { SWITCH_STATE, YAHIKO_VISIT } from './art-scene-state.js';
import { CAMERA_NAV, stopCameraMotion } from './camera.js';
import { zoomFloor } from './areas.js';
import { DAY, DAY_STATE } from './daytime.js';
import { GROUND, SCENE_DRAW } from './near-light.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
import { S } from './state.js';
import { ROOF_SNOW } from './kit.js';
import { SNOW_LIES, seasonTransition } from './season-blend.js';
import { checkContent, clampToBounds, scenePlacement, M_PER_UNIT, Blocks } from './scene-switch-law.js';
import { StreetMapHouseMask } from './street-map-houses.js';
import { StreetFarCache } from './street-far-cache.js';
import { StreetShadowCache } from './street-shadow-cache.js';
import { withStreetBackdrop } from './map-sun-shadow.js';
import { rotateShadowDisk } from './street-shadow-sampling.js';
import { StreetCardDepth } from './street-card-depth.js';
import { streetMapWindow } from './street-cover.js';
import { cloudControls } from './cloud-cards.js';
import { reducedMotion } from './motion-law.js';
export { checkContent, clampToBounds, scenePlacement };

export const SWITCH = Object.freeze({
  layer: 7,             // the scenes' render layer (0: the map; 1: devtools.js only())
  seconds: .55,         // the change, eased
  preload: 14,          // camera distance at which a scene's module is fetched, and
  build: 6,             // … at which it is built (it takes a few seconds, and the picture stops meanwhile: not while only passing by from afar)
  note: 3.2,            // … nearer than which a note says so while it is not ready
  farNear: 2.6,         // inside a scene the map is drawn only beyond this distance from the camera (map units)
  near: 14,             // metres: a scene's default nearest
  corner: 1.1, contact: 2.2, ao: .8, contactDark: .75, // the scene's grounding: metres that corners darken over, metres the short shadow toward the sun reaches, and how dark
  leap: 150,            // metres: the point in view this far outside the bounds was carried there (a flight): back to the map at once
  hidden: ['forest', 'pines', 'places', 'details', 'traffic'], // far-layers.js parts that stand up from the ground: not drawn near the camera inside a scene
  apron: 60             // metres beyond a scene's bounds over which its ground gives way to the map's; the map's houses stand from the middle of it outward
});
// id → the content module.
const SWITCH_SCENES = [YAHIKO_VISIT];
const AVAILABLE = true;
let active = false;
const enabled = () => active;
export function openYahikoVisit() {
  if (active) return;
  if (!artLabSceneRegistry.get('yahiko')) artLabSceneRegistry.register('yahiko', () => import('./scenes/yahiko.js'));
  active = true;
  SWITCH_STATE.floorAt = (x, z, fallback) => sceneDistance(YAHIKO_VISIT, x, z) <= 0 ? Math.min(fallback, SWITCH_STATE.floor) : fallback;
}

const SEEN = new Map(); // a content module → what checkContent made of it
const entries = new Map(); // id → { def, state: 'idle' | 'loading' | 'building' | 'ready' | 'failed', content, built, root, pivot }
const st = { now: null, id: null, inside: false, k: 0, time: 0, laid: 0 };
let generation = 0;
const smooth = t => t * t * (3 - 2 * t);
const entryOf = def => entries.get(def.id) || entries.set(def.id, { def, state: 'idle', version: generation, controller: new AbortController() }).get(def.id);
const current = e => enabled() && !e.released && !e.controller.signal.aborted && e.version === generation && entries.get(e.def.id) === e;

function prepare(e, dist) {
  if (!current(e)) return;
  if (e.state === 'idle' && artLabSceneRegistry.get(e.def.id)) {
    e.state = 'loading';
    Promise.resolve().then(() => current(e) ? artLabSceneRegistry.get(e.def.id)({ signal: e.controller.signal }) : null).then(m => {
      if (!m || !current(e)) return;
      e.content = SEEN.get(m.default || m.scene) || SEEN.set(m.default || m.scene, checkContent(m.default || m.scene, e.def)).get(m.default || m.scene); e.state = 'loaded';
    }).catch(error => { if (!current(e)) return; e.state = 'failed'; console.error(`scene ${e.def.id}: not loaded`, error); });
  }
  if (e.state === 'loaded') { // the same content under another id: one build, one mount
    const o = [...entries.values()].find(o => o !== e && o.content === e.content && ['building', 'ready'].includes(o.state));
    // Both entrances use the same live record, including the block scheduler, apron and height measurements.
    if (o) { entries.set(e.def.id, o); e.controller.abort(); return; }
  }
  if (e.state === 'loaded' && dist < SWITCH.build) {
    e.state = 'building';
    Promise.resolve().then(() => current(e) ? e.content.build({ signal: e.controller.signal, renderer, season: S.season }) : null).then(built => {
      if (!built) return;
      if (!current(e)) { built.dispose?.(); return; }
      mount(e, built); e.state = 'ready';
    }).catch(error => {
      if (!current(e)) return;
      releaseEntry(e); e.state = 'failed'; console.error(`scene ${e.def.id}: not built`, error);
    });
  }
}
function mount(e, built) {
  const c = e.content, [ax, az] = P(...c.anchor);
  e.anchor = [ax, az]; e.turn = -(c.heading || 0) * Math.PI / 180; e.built = built;
  e.root = new THREE.Group(); e.root.name = `scene:${e.def.id}`; e.root.visible = false;
  e.pivot = new THREE.Group(); e.pivot.rotation.y = e.turn; e.pivot.add(built.group); e.root.add(e.pivot);
  if (c.backdrop) Promise.resolve().then(() => current(e) ? (c.backdrop.build ? c.backdrop.build({ signal: e.controller.signal }) : c.backdrop({ signal: e.controller.signal })) : null).then(b => {
    if (!b) return;
    if (!current(e)) { b.dispose?.(); return; }
    e.backdrop = b; e.pivot.add(b.group); onLayer(e.root);
  }).catch(error => { if (current(e)) console.error(`scene ${e.def.id}: backdrop`, error); });
  e.toScene = { value: new THREE.Matrix4() }; inSceneSpace(e.root, e.toScene);
  onLayer(e.root); scene.add(e.root);
  e.apron = makeApron(e); e.pivot.add(e.apron); onLayer(e.apron);
  if (built.blocks) e.blocks = new Blocks(built.blocks, { add: g => { e.pivot.add(g); if (STATIC_TREE && built.staticTransforms) g.updateWorldMatrix(true, true); onLayer(g); inSceneSpace(g, e.toScene); }, remove: g => e.pivot.remove(g),
    error: (key, error) => { if (current(e)) console.error(`scene ${e.def.id}: block ${key} not built`, error); } });
}
function releaseEntry(e) {
  if (e.released) return; e.released = true;
  e.treeSight?.clear();
  if (e.root) { e.root.visible = false; e.root.removeFromParent(); }
  e.blocks?.dispose(); e.controller.abort();
  e.backdrop?.dispose?.(); e.built?.dispose?.();
  e.apron?.geometry.dispose(); e.apron?.userData.take.dispose();
  e.heights = null;
}
// ---------- the scene's edge ----------
// The scene's ground gives way to the map's: a band on the ground, from the scene's edge outward, takes the scene's
// picture away (more and more over `apron` metres, all of it beyond), so the map shows there under whatever of the scene
// still stands on it. It is tested against depth, so buildings in front of it are kept. The edge is bounds.edge if the
// scene gives one ({ radius } or { x0, x1, z0, z1 }: its ground and woods may reach further than the point in view may
// go), else the bounds. And the map's own houses are drawn again from the middle of that band outward (fade.js leaves
// them out of the circles given in uPlaceHoles): round the scene the town goes on as the map draws it.
// (b4-yahiko 12-09: the band lay on the ground only at three rings and was flat beyond, so wherever the scene's ground
// rose above the straight line between them it came through as jagged pieces; and drawn fully inside a scene, where the
// map and the scene share one picture (renderLayered), taking the picture away took the map's away too, so round the
// scene there was only the sky's colour: a disc. Now the band follows the ground every few metres out to where the
// scene's ground ends, and inside a scene it puts back the map's own picture, copied before the scene was drawn.)
export const APRON = Object.freeze({ step: 8, lift: [.12, .6], reach: 1500 }); // metres between its rings and points; how far above the ground (in the band, beyond it); how far it follows the ground at most
export function apronRings(bounds, heightAt = () => 0, { far = 4000 } = {}) {
  const b = bounds.edge || bounds, w = bounds.apron ?? SWITCH.apron, h = heightAt;
  const round = b.radius > 0, n = round ? Math.max(96, Math.ceil(2 * Math.PI * (b.radius + w) / APRON.step)) : 0;
  // a polygon edge ({ points: [[x, z], …] }, star-shaped about the origin): each corner moves out along its mitre
  const P = b.points, side = P && Math.sign(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0));
  const mitre = P && P.map((p, i) => { const a = P[(i + P.length - 1) % P.length], c = P[(i + 1) % P.length], nrm = (u, v) => { const L = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(v[1] - u[1]) / L * side, -(v[0] - u[0]) / L * side]; };
    const n1 = nrm(a, p), n2 = nrm(p, c), m = [n1[0] + n2[0], n1[1] + n2[1]], k = Math.max(.4, (m[0] * n1[0] + m[1] * n1[1])); return [m[0] / k, m[1] / k]; });
  const ring = d => { const pts = []; // the edge grown by d, as a closed line of points some APRON.step apart (the same count every ring)
    if (round) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; pts.push([Math.cos(a) * (b.radius + d), Math.sin(a) * (b.radius + d)]); } return pts; }
    if (P) { const big = d > 1e3, o = P.map((p, i) => big ? [p[0] / Math.hypot(...p) * d, p[1] / Math.hypot(...p) * d] : [p[0] + mitre[i][0] * d, p[1] + mitre[i][1] * d]); // (far out: each corner along its direction from the origin)
      for (let s = 0; s < P.length; s++) { const p = o[s], q = o[(s + 1) % P.length], k = Math.max(4, Math.ceil((Math.hypot(P[(s + 1) % P.length][0] - P[s][0], P[(s + 1) % P.length][1] - P[s][1]) + 2 * w) / APRON.step));
        for (let i = 0; i < k; i++) { const f = i / k; pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } }
      return pts; }
    const c = [[b.x0 - d, b.z0 - d], [b.x1 + d, b.z0 - d], [b.x1 + d, b.z1 + d], [b.x0 - d, b.z1 + d]];
    for (let s = 0; s < 4; s++) { const p = c[s], q = c[(s + 1) % 4], k = Math.max(6, Math.ceil(((s % 2 ? b.z1 - b.z0 : b.x1 - b.x0) + 2 * w) / APRON.step));
      for (let i = 0; i < k; i++) { const f = i / k; pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } }
    return pts; };
  const rings = [];
  // the band: a ring every few metres, the take rising over it; then on over the ground at the full take until the
  // scene's ground is level with the map's (or APRON.reach), a little higher so nothing of that ground comes through
  for (let d = 0; ; d = d < w ? Math.min(d + APRON.step, w) : d + APRON.step) {
    const inBand = d < w, pts = ring(d).map(([x, z]) => { const y = h(x, z); return [x, y + APRON.lift[inBand ? 0 : 1], z, inBand ? d / w : 1, y]; });
    rings.push(pts);
    if (d >= w && (pts.every(p => Math.abs(p[4]) < .1) || d > w + APRON.reach)) break;
  }
  rings.push(ring(far).map(([x, z]) => [x, 0, z, 1]));
  return rings;
}
function makeApron(e) {
  const rings = apronRings(e.content.bounds, e.built.heightAt), n = rings[0].length, pos = [], alpha = [], index = [];
  for (const r of rings) for (const [x, y, z, a] of r) { pos.push(x, y, z); alpha.push(a); }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, c = k * n + (i + 1) % n, d = a + n, f = c + n; index.push(a, d, c, c, d, f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTake', new THREE.Float32BufferAttribute(alpha, 1)); g.setIndex(index);
  const m = createStreetApronMaterial();
  const mesh = new THREE.Mesh(g, m); mesh.name = 'apron'; mesh.renderOrder = 1e4; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.take = m; return mesh;
}
// Inside a scene (renderLayered) the map and the scene are drawn into one picture, the map first. The band then puts
// the map's picture back where it lies over the scene, from a copy taken between the two (one full-screen copy a frame).
let mapCopy = null, restoreMaterial = null, mapCopyNode = null; // (the node made when first needed: the module loads without TSL)
function restoreApron() {
  return restoreMaterial ||= new MeshBasicNodeMaterial({
    fragmentNode: vec4(mapCopyNode.rgb, smoothstep(0, 1, attribute('aTake', 'float'))),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
}
// copy the picture drawn so far (the map) for the band; false if this renderer cannot
function copyMap(r) {
  if (!r.isWebGPURenderer || !r.copyFramebufferToTexture || RESTORE_OFF) return false; // (the classic WebGLRenderer draws no node material: there the band takes the picture away, as before)
  const size = r.getRenderTarget() ? _size.set(r.getRenderTarget().width, r.getRenderTarget().height) : r.getDrawingBufferSize(_size);
  if (!mapCopy || mapCopy.image.width !== size.x || mapCopy.image.height !== size.y) {
    mapCopy?.dispose(); mapCopy = new THREE.FramebufferTexture(size.x, size.y); mapCopy.minFilter = mapCopy.magFilter = THREE.NearestFilter; mapCopy.generateMipmaps = false;
  }
  try { r.copyFramebufferToTexture(mapCopy); } catch (error) { console.warn('scene edge: no copy of the map, the band falls back to taking the picture away', error); RESTORE_OFF = true; return false; }
  (mapCopyNode ||= texture(mapCopy, screenUV)).value = mapCopy; return true;
}
let RESTORE_OFF = new URLSearchParams(globalThis.location?.search || '').get('sceneedge') === 'take'; // ?sceneedge=take: as before (the band only takes away)
const _size = new THREE.Vector2();
// the circles of the map that the scene stands over now (its bounds and half its apron, as shown: magnified): two or
// three along the longer side, a little more than covering it
function sceneHoles(e) {
  const bounds = e.content.bounds, b = bounds.edge || bounds, w = (bounds.apron ?? SWITCH.apron) * .5, out = [];
  const toMap = (x, z) => _v.set(x, 0, z).applyMatrix4(e.pivot.matrixWorld), k = e.root.scale.x;
  if (b.radius > 0) { const p = toMap(0, 0); return [[p.x, p.z, (b.radius + w) * k]]; }
  if (b.points) { const p = toMap(0, 0); return [[p.x, p.z, (Math.max(...b.points.map(q => Math.hypot(...q))) + w) * k]]; }
  const X = (b.x1 - b.x0) / 2 + w, Z = (b.z1 - b.z0) / 2 + w, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, long = Math.max(X, Z), short = Math.min(X, Z), n = Math.max(1, Math.min(4, Math.round(long / short)));
  for (let i = 0; i < n; i++) { const o = (i + .5) / n * 2 * long - long, p = X >= Z ? toMap(cx + o, cz) : toMap(cx, cz + o); out.push([p.x, p.z, Math.hypot(long / n, short) * k]); }
  return out;
}
function holeHouses(e) {
  const holes = CITY_VIEW_UNIFORMS.uPlaceHoles.value; let i = holes.length / 3 - 1;
  for (const [x, z, r] of sceneHoles(e)) { while (i >= 0 && holes[i * 3 + 2] > 0) i--; if (i < 0) break; holes[i * 3] = x; holes[i * 3 + 1] = z; holes[i * 3 + 2] = r; i--; }
}

// the view in the scene's own axes (metres), for the blocks
const _frustum=new THREE.Frustum(),_m4=new THREE.Matrix4(),_box=new THREE.Box3(),_v=new THREE.Vector3(),_high=new THREE.Vector3();
function viewOf(e, inside) {
  _frustum.setFromProjectionMatrix(_m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(e.pivot.matrixWorld));
  const eye = _v.copy(camera.position).applyMatrix4(e.toScene.value).toArray(), target = _v.copy(controls.target).applyMatrix4(e.toScene.value).toArray();
  return { eye, target, inside, focalPx: renderer.domElement.height * .5 * camera.projectionMatrix.elements[5],
    distance: Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]),
    sees: (x0, z0, x1, z1, y0 = 0, y1 = 40) => _frustum.intersectsBox(_box.set(_v.set(x0,y0,z0),_high.set(x1,y1,z1))) };
}
function place(e) {
  const at = scenePlacement(targetXZ(), e.anchor, e.def.magnify);
  // Raising the aim for a doorway or roof must not raise the whole model along with it.
  const p = e.root.position, y = SURF + heightAtXZ(controls.target.x, controls.target.z);
  if (!STATIC_TREE || !e.built.staticTransforms || e.backdrop || at.x !== p.x || y !== p.y || at.z !== p.z || at.scale !== e.root.scale.x) {
    p.set(at.x, y, at.z); e.root.scale.setScalar(at.scale); e.root.updateMatrixWorld(true);
    e.toScene.value.copy(e.pivot.matrixWorld).invert();
  }
  return at;
}
// A study page's materials often measure in world space (a ground that paints its roads by position, a grain that
// repeats every so many metres). Drawn scaled into the map, world space is map units, so the code such a material adds
// to three's own shaders (onBeforeCompile) is given the scene's metres instead: where it writes modelMatrix, it gets
// the matrix to the scene's own space. three's own chunks are not touched (they are still #include lines then), and
// neither is a ShaderMaterial, which must work in the object's space by itself.
const patched = new WeakSet();
function inSceneSpace(root, uToScene) {
  root.traverse(o => { for (const m of [].concat(o.material || [])) {
    if (patched.has(m) || !m.onBeforeCompile || m.isShaderMaterial) continue;
    patched.add(m);
    const own = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
    m.onBeforeCompile = (shader, r) => {
      own.call(m, shader, r);
      if (!/\bmodelMatrix\b/.test(shader.vertexShader)) return;
      shader.uniforms.uToScene = uToScene;
      shader.vertexShader = 'uniform mat4 uToScene;\n' + shader.vertexShader.replace(/\bmodelMatrix\b/g, '( uToScene * modelMatrix )');
    };
    m.customProgramCacheKey = () => (key ? key() : '') + '|scene-space'; m.needsUpdate = true;
  } });
}
function onLayer(root) { root.traverse(o => { if (o.layers.mask !== 1 << SWITCH.layer) o.layers.set(SWITCH.layer); }); }
// the map's lights light the scenes too (three leaves out a light the camera's layers do not include)
const lightLayers = new Map();
function lightsOnLayer() { for (const o of scene.children) if (o.isLight) {
  if (!lightLayers.has(o)) lightLayers.set(o, !!(o.layers.mask & (1 << SWITCH.layer)));
  o.layers.enable(SWITCH.layer);
} }

// ---------- the map's things that stand up, left out near the camera while a scene shows ----------
let standing = [], listed = -1e9;
function standingThings() {
  if (st.time - listed < 2 && standing.length) return standing;
  listed = st.time; standing = [];
  scene.traverse(o => { if (SWITCH.hidden.includes(o.userData.layer) && (o.isMesh || o.isLine || o.isPoints || o.isSprite)) standing.push(o); });
  return standing;
}
function withoutStanding(draw) {
  const off = standingThings().filter(o => o.layers.mask & 1);
  for (const o of off) o.layers.disable(0);
  const out = draw();
  for (const o of off) o.layers.enable(0);
  return out;
}

// ---------- the scene's heights, so the camera stays out of its buildings ----------
// Capture the ground and solids without trees. Use the texel under the eye only; looking through
// vegetation is handled independently and never changes the requested camera angle or distance.
const HEIGHT = { pixels: 1024, margin: 80 };
let heightMaterial = null;
const ASYNC_HEIGHTS = new URLSearchParams(globalThis.location?.search || '').get('streetheight') !== 'sync';
function measureHeights(e) {
  const b = e.content.bounds, r = b.radius > 0 ? b.radius : 0, x0 = (r ? -r : b.x0) - HEIGHT.margin, x1 = (r ? r : b.x1) + HEIGHT.margin, z0 = (r ? -r : b.z0) - HEIGHT.margin, z1 = (r ? r : b.z1) + HEIGHT.margin;
  const n = HEIGHT.pixels, target = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, format: THREE.RGBAFormat });
  heightMaterial ||= createStreetHeightMaterial();
  const eye = new THREE.OrthographicCamera(x0, x1, -z0, z1 * -1, 1, 4000); // looking down, up = −z: left/right are x, top/bottom are −z
  eye.position.set(0, 2000, 0); eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0); eye.layers.set(SWITCH.layer); eye.updateMatrixWorld();
  const native = renderer.backend?.isWebGPUBackend;
  const solid = o => streetSolid(o, e.pivot);
  function draw(clear) {
    const kept = { p: e.root.position.clone(), s: e.root.scale.x, turn: e.pivot.rotation.y, shown: e.root.visible, over: scene.overrideMaterial, bg: scene.background, auto: renderer.shadowMap.autoUpdate, need: renderer.shadowMap.needsUpdate, was: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear };
    try {
      e.root.position.set(0, 0, 0); e.root.scale.setScalar(1); e.pivot.rotation.y = 0; e.root.visible = true; e.root.updateMatrixWorld(true);
      scene.overrideMaterial = heightMaterial; scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
      renderer.autoClear = false; renderer.setRenderTarget(target);
      if (clear) { renderer.setClearColor(0, 0); renderer.clear(); }
      renderer.render(scene, eye);
    } finally {
      renderer.setRenderTarget(kept.was); renderer.setClearColor(kept.clear, kept.alpha); renderer.autoClear = kept.autoClear;
      scene.overrideMaterial = kept.over; scene.background = kept.bg; renderer.shadowMap.autoUpdate = kept.auto; renderer.shadowMap.needsUpdate = kept.need;
      e.root.position.copy(kept.p); e.root.scale.setScalar(kept.s); e.pivot.rotation.y = kept.turn; e.root.visible = kept.shown; e.root.updateMatrixWorld(true);
    }
  }
  const read = () => readMapPixels(renderer, target, n, n, Float32Array, { async: ASYNC_HEIGHTS && !e.syncHeights });
  async function nativePixels() {
    // The height camera sees the entire town. Keep its depth attachment across
    // batches and give the queue time to finish before adding the next one.
    eye.layers.set(HEIGHT_CAPTURE_LAYER);
    const complete = await drawHeightBatches(e.pivot, renderer.backend.device.queue, draw, () => !e.released, undefined, solid);
    return complete ? read() : null;
  }
  let pixels, pending;
  try {
    if (native) pixels = nativePixels();
    else {
      const omitted = [];
      e.pivot.traverse(o => { if (o.geometry && !solid(o) && o.layers.isEnabled(SWITCH.layer)) { o.layers.disable(SWITCH.layer); omitted.push(o); } });
      try { draw(true); pixels = read(); }
      finally { for (const o of omitted) o.layers.enable(SWITCH.layer); }
    }
    if (pixels?.then) pending = pixels;
  } finally {
    if (!pending) target.dispose();
  }
  if (!pending) { useHeights(e, pixels, n, x0, x1, z0, z1); return; }
  e.heightPending = true;
  pending.then(data => { if (!e.released && data) useHeights(e, data, n, x0, x1, z0, z1); }, () => {
    // A driver that can't read this format asynchronously can use the old path.
    e.syncHeights = true; e.measured = -1; e.measuredAt = -Infinity;
  }).finally(() => { e.heightPending = false; target.dispose(); });
}
function useHeights(e, data, n, x0, x1, z0, z1) {
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = data[i * 4 + 3] ? data[i * 4] : -Infinity;
  // Row 0 of what was read is the bottom of the picture: the largest z.
  e.heights = { at(x, z) {
    const i = Math.floor((x - x0) / (x1 - x0) * n), j = Math.floor((z1 - z) / (z1 - z0) * n);
    return i >= 0 && j >= 0 && i < n && j < n ? h[j * n + i] : -Infinity;
  } };
}
const _eye = new THREE.Vector3(), _aim = new THREE.Vector3();
function keepEyeOut(e) {
  _eye.copy(camera.position).applyMatrix4(e.toScene.value);
  const lift = streetEyeLift(_eye, e.heights);
  if (!lift) return;
  camera.position.y += lift * e.root.scale.x;
  controls.update();
}

// Disabling is immediate, including while the map clock is paused. Stop queues before releasing their owners;
// a generation plus AbortSignal also prevents old imports/builds from mounting after another enable/disable cycle.
function disableStreetMode() {
  const hadScene = !!st.now;
  active = false;
  SWITCH_STATE.floorAt = (_x, _z, fallback) => fallback;
  generation++;
  st.now = null; st.id = null; st.inside = false; st.k = 0; st.laid = 0;
  SWITCH_STATE.inside = false; SWITCH_STATE.floor = YAHIKO_VISIT.enter; CAMERA_NAV.gain = 1;
  for (const e of new Set(entries.values())) releaseEntry(e);
  entries.clear(); SEEN.clear(); standing = []; listed = -1e9;
  for (const [light, wasOn] of lightLayers) if (!wasOn) light.layers.disable(SWITCH.layer);
  lightLayers.clear(); suns = null;
  mapHouseMask?.dispose(); mapHouseMask = null;
  releaseFarCache();
  shadowCache = null;
  heightMaterial?.dispose(); heightMaterial = null;
  if (quad) { quad.scene.traverse(o => o.geometry?.dispose()); quad.material.dispose(); quad = null; }
  mapCopy?.dispose(); mapCopy = null; restoreMaterial?.dispose(); restoreMaterial = null;
  SCENE_DRAW.fn = null;
  if (hadScene) {
    stopCameraMotion();
    const distance = camera.position.distanceTo(controls.target), floor = zoomFloor();
    if (distance > 0 && distance < floor) camera.position.sub(controls.target).multiplyScalar(floor / distance).add(controls.target);
    if (CAMERA_NAV.mode === 'map') controls.minDistance = floor;
    controls.update();
  }
  renderer.shadowMap.needsUpdate = true;
}

// ---------- each frame ----------
const targetXZ = () => [controls.target.x, controls.target.z];
// the scene whose edge the point in view is inside
function sceneHere() { const [x, z] = targetXZ(); return SWITCH_SCENES.find(s => sceneDistance(s, x, z) <= 0); }
// Before the camera's own update: what the camera may do this frame.
export function updateSceneSwitch(dt, dist, t, elapsed = dt) {
  if (!enabled()) return;
  st.time = t;
  const [x, z] = targetXZ();
  for (const def of SWITCH_SCENES) if (sceneDistance(def, x, z) < def.feather && dist < SWITCH.preload) prepare(entryOf(def), dist);
  const here = sceneHere(), e = here && entries.get(here.id), built = e?.state === 'ready';
  // Start while still on the map, so collision data is available from the first
  // street frame. For later blocks the last complete map stays in use.
  if (ASYNC_HEIGHTS && built && !e.heights && !e.heightPending && dist < SWITCH.note) {
    e.measured = e.blocks?.state.live ?? 0; e.measuredAt = t; measureHeights(e);
  }
  const ready = built && (!ASYNC_HEIGHTS || !!e.heights);
  if (!st.inside && ready && dist < here.enter && (!st.now || st.now === e)) { if (st.now !== e) st.laid = 0; st.now = e; st.id = here.id; st.inside = true; lightsOnLayer(); }
  if (st.inside && dist > st.now.def.exit) st.inside = false;
  // The dissolve follows the map clock even when a frame stalls. Simulation below keeps its bounded step.
  // With "reduce motion" set in the system the picture changes over at once, as the camera jumps instead of flying.
  const goal = st.inside ? 1 : 0, jump = elapsed > 0 && st.k !== goal && reducedMotion();
  st.k = jump ? goal : Math.max(0, Math.min(1, st.k + (st.inside ? elapsed : -elapsed) / SWITCH.seconds));
  if (!st.inside && st.k <= 0 && st.now) { st.now.treeSight?.clear(); st.now.root.visible = false; st.now = null; st.id = null; }
  const now = st.now;
  if (built && !now && e.blocks && dist < SWITCH.build) { place(e); e.blocks.step(viewOf(e, false), t, dt); } // (coming in: the first blocks are built under the map)
  // the camera's floor in a switch scene: the scene's own nearest once inside; before that, just inside where it takes
  // over if it is ready, and just outside if it is not (the map is not for looking at nearer than that)
  SWITCH_STATE.floor = st.inside ? (now.content.bounds.near || SWITCH.near) * now.def.magnify / M_PER_UNIT
    : (here || SWITCH_SCENES[0]).enter * (ready ? .9 : 1.02);
  CAMERA_NAV.gain = st.inside ? 1 / now.def.magnify : 1; SWITCH_STATE.inside = st.inside;
  if (!now) return;
  if (st.inside) { // the point in view stays inside the scene's bounds
    const m = M_PER_UNIT, c = Math.cos(now.turn), s = Math.sin(now.turn), dx = (x - now.anchor[0]) * m, dz = (z - now.anchor[1]) * m;
    const lx = dx * c - dz * s, lz = dx * s + dz * c, [qx, qz] = clampToBounds(now.content.bounds, lx, lz);
    if (Math.hypot(qx - lx, qz - lz) > SWITCH.leap) { SWITCH_STATE.inside = false; st.inside = false; st.k = 0; now.treeSight?.clear(); now.root.visible = false; st.now = null; st.id = null; SWITCH_STATE.floor = now.def.enter; CAMERA_NAV.gain = 1; return; } // carried elsewhere (a flight): the map
    if (qx !== lx || qz !== lz) {
      const ex = (qx - lx) / m, ez = (qz - lz) / m, mx = ex * c + ez * s, mz = -ex * s + ez * c;
      controls.target.x += mx; controls.target.z += mz; camera.position.x += mx; camera.position.z += mz; controls.update();
    }
  }
  const at = place(now); now.root.visible = true;
  const count = now.blocks ? now.blocks.state.live : 0;
  if (!now.heightPending && (!now.heights || (count !== now.measured && t - (now.measuredAt ?? -9) > 2))) { now.measured = count; now.measuredAt = t; measureHeights(now); }
  if (st.inside) keepEyeOut(now);
  if (t - st.laid > 1) { st.laid = t; onLayer(now.root); inSceneSpace(now.root, now.toScene); }
  const dir = DAY_STATE.sunDir, c = Math.cos(-now.turn), s = Math.sin(-now.turn);
  const env = { dt, season: S.season, roofSnow: ROOF_SNOW.value, snowLies: SNOW_LIES.value, night: DAY_STATE.night, hour: DAY.hour, sunDir: new THREE.Vector3(dir.x * c + dir.z * s, dir.y, -dir.x * s + dir.z * c), distance: dist / at.scale };
  const replaced = now.built.update?.(t, env);
  if (replaced?.isObject3D) { onLayer(replaced); inSceneSpace(replaced, now.toScene); }
  now.backdrop?.update?.(t, env);
  if (now.blocks) { now.blocks.step(viewOf(now, true), t, dt); now.blocks.update(t, env); }
  if (st.inside) {
    (now.treeSight ||= new StreetTreeSight(THREE)).update(now.pivot, now.toScene.value,
      _eye.copy(camera.position).applyMatrix4(now.toScene.value), _aim.copy(controls.target).applyMatrix4(now.toScene.value),
      !!replaced || now.sightBlocks !== count || now.sightSeason !== S.season);
    now.sightBlocks = count; now.sightSeason = S.season;
  }
}

// ---------- drawing ----------
let quad = null;
function overlay(texture, weight) {
  if (!quad) {
    const pass = createStreetPicturePass({ overlay: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass.material); mesh.frustumCulled = false;
    quad = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), ...pass }; quad.scene.add(mesh);
  }
  quad.picture.value = texture; quad.weight.value = weight;
  const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(quad.scene, quad.camera); renderer.autoClear = auto;
}
function withCamera(change, draw) {
  const near = camera.near, far = camera.far, mask = camera.layers.mask;
  change(); camera.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true; // (each part casts its own shadows: the lights' shadow pictures follow the camera's layers)
  const out = draw();
  camera.near = near; camera.far = far; camera.layers.mask = mask; camera.updateProjectionMatrix();
  return out;
}
// Fully inside a scene, the three parts are drawn one over the other into the lens pass's one picture (near-light.js
// SCENE_DRAW), the depth cleared between them, and the grounding, blur and film passes run once. Measured 11-18: laid
// over each other as three finished pictures, the whole chain of full-screen passes ran three times a frame and the
// sun's shadow picture was drawn three times; a frame in the scene took about 45 ms against 25 ms in a village.
// The depth left for the passes is the scene's own: the map's ground outside the scene counts as far away there.
// The map round the scene is drawn without the sun's shadows, so the shadow picture is drawn once, for the scene. ?scenepasses=3 draws the three pictures as before.
const streetDraw = new URLSearchParams(globalThis.location?.search || '');
if (streetDraw.get('streetpcf') === 'rotate') {
  THREE.ShaderChunk.shadowmap_pars_fragment = rotateShadowDisk(THREE.ShaderChunk.shadowmap_pars_fragment);
}
const ONE_BY_ONE = streetDraw.get('scenepasses') === '3', MASK_HOUSES = streetDraw.get('streethousemask') === 'on';
const STATIC_TREE = streetDraw.get('streetstatic') === 'on';
// Whole-layer snapshots include snow, water, stars and traffic. Keep this a
// diagnostic opt-in until static scenery and animated objects are drawn separately.
const CACHE_FAR = streetDraw.get('streetfar') === 'on', CROP_NEAR = streetDraw.get('streetnear') !== 'off';
let farCache = null, shadowCache = null;
function releaseFarCache() { farCache?.dispose(); farCache = null; }
const cardDepthMode = streetDraw.get('streetcarddepth');
const cardDepth = ['leaf', 'grass', 'both'].includes(cardDepthMode) ? new StreetCardDepth(cardDepthMode) : null;
const CACHE_SHADOW = streetDraw.get('streetshadow') === 'cache';
function drawStreetShadow(r, cam, now, light, draw) {
  const sm = r.shadowMap;
  if (!CACHE_SHADOW || !light || !sm.enabled || now.backdrop || !now.built.shadowStamp) { shadowCache?.invalidate(); return draw(); }
  const revision = now.built.shadowStamp(light.shadow.getFrustum());
  const stamp = revision == null ? null : `${revision}/${S.season}/${ROOF_SNOW.value}/${SNOW_LIES.value}`;
  const memo = shadowCache ||= new StreetShadowCache();
  if (!memo.matches(now.root, light, stamp, sm.type)) {
    memo.misses++; const result = draw(); memo.record(now.root, light, stamp, sm.type); return result;
  }
  memo.hits++;
  const auto = sm.autoUpdate; sm.autoUpdate = false; sm.needsUpdate = false;
  try { return draw(); } finally { sm.autoUpdate = auto; }
}
const cropCamera = new THREE.PerspectiveCamera(), nearWindow = new THREE.Vector4(), oldScissor = new THREE.Vector4(), oldViewport = new THREE.Vector4();
const CULL_NEAR = streetDraw.get('streetnear') === 'frustum';
function drawMapNear(renderer, cam, now, dist, draw) {
  const out = renderer.getRenderTarget(), ground = now.built.opaqueGround;
  if (!CROP_NEAR || !out || !ground || out.scissorTest) return draw();
  cropCamera.copy(cam, false);
  cropCamera.near = Math.max(.003, dist * .04); cropCamera.far = Math.max(60, dist * 40);
  cropCamera.updateMatrixWorld(); cropCamera.updateProjectionMatrix();
  const w = out.width, h = out.height;
  streetMapWindow(cropCamera, now.toScene.value, ground, w, h, nearWindow);
  if (nearWindow.z === 0 || nearWindow.w === 0) return;
  if (nearWindow.z === w && nearWindow.w === h) return draw();
  oldScissor.copy(out.scissor); out.scissor.copy(nearWindow); out.scissorTest = true;
  // Keep window coordinates identical, but give Three the smaller actual
  // frustum, not just a raster scissor after all the geometry has submitted.
  const frustum = CULL_NEAR && !cam.view?.enabled && cam.aspect === w / h &&
    out.viewport.x === 0 && out.viewport.y === 0 && out.viewport.z === w && out.viewport.w === h;
  const view = cam.view;
  if (frustum) {
    oldViewport.copy(out.viewport); out.viewport.copy(nearWindow);
    cam.view = null; cam.setViewOffset(w, h, nearWindow.x, h - nearWindow.y - nearWindow.w, nearWindow.z, nearWindow.w);
  }
  try { renderer.setRenderTarget(out); return draw(); }
  finally {
    if (frustum) { cam.view = view; cam.updateProjectionMatrix(); out.viewport.copy(oldViewport); }
    out.scissor.copy(oldScissor); out.scissorTest = false; renderer.setRenderTarget(out);
  }
}
const streetChildren = [];
function renderStreetLayer(r, sc, cam, now) {
  if (!STATIC_TREE || !now.built.staticTransforms || now.backdrop) { r.render(sc, cam); return; }
  // The map pass above already updated the lights and targets. Their own layer
  // tags are unchanged. Don't traverse the whole map in a street-only pass.
  const children = sc.children;
  streetChildren.length = 0;
  for (const light of lightLayers.keys()) if (light.parent === sc) streetChildren.push(light);
  streetChildren.push(now.root);
  sc.children = streetChildren;
  try { r.render(sc, cam); } finally { sc.children = children; streetChildren.length = 0; }
}
let suns = null, mapHouseMask = null;
function renderLayered(now, dist) {
  const unit = now.def.magnify / M_PER_UNIT, kept = { radius: GROUND.radius, reach: GROUND.reach, ao: GROUND.ao, contact: GROUND.contact };
  Object.assign(GROUND, { radius: Math.max(SWITCH.corner * unit, dist * .012), reach: Math.max(SWITCH.contact * unit, dist * .02), ao: SWITCH.ao, contact: SWITCH.contactDark });
  SCENE_DRAW.fn = (r, sc, cam) => {
    const auto = r.autoClear, bg = sc.background, world = sc.matrixWorldAutoUpdate, shadows = r.shadowMap.autoUpdate;
    const holes = CITY_VIEW_UNIFORMS.uPlaceHoles.value, before = holes.slice();
    now.root.visible = false; holeHouses(now);
    // (the map round a scene is drawn without the sun's shadows: its far side is more than SWITCH.farNear away and the
    // scene's own buildings stand before most of it; the one shadow picture a frame is the scene's)
    if (!suns) { suns = []; sc.traverse(o => { if (o.isLight && o.castShadow && o.shadow) suns.push(o); }); }
    const strength = suns.map(l => l.shadow.intensity); for (const l of suns) l.shadow.intensity = 0;
    r.shadowMap.autoUpdate = false;
    // Even at zero shadow strength the background shaders sample the PCF comparison texture.
    // A camera can enter on the first rendered frame, before Three has allocated that texture.
    const needsShadowMap = () => r.shadowMap.enabled && suns.some(light => !light.shadow.map?.depthTexture);
    const drawMap = () => {
      withCamera(() => { camera.near = SWITCH.farNear; }, () => {
        r.shadowMap.needsUpdate = needsShadowMap();
        if (!CACHE_FAR || seasonTransition.active) { releaseFarCache(); r.render(sc, cam); return; }
        const key = `${now.def.id}/${DAY.hour}/${DAY_STATE.lightingMix}/${S.season}/${S.showCities}/${cloudControls.enabled}/${cloudControls.speed}/${sc.children.length}`;
        (farCache ||= new StreetFarCache()).render(r, cam, key, st.time, () => r.render(sc, cam), () => { if (world) sc.updateMatrixWorld(); });
      }); // far side
      r.autoClear = false; sc.background = null; sc.matrixWorldAutoUpdate = false; // (nothing has moved since the first part)
      r.clearDepth();
      withCamera(() => { camera.far = SWITCH.farNear * 1.03; }, () => {
        r.shadowMap.needsUpdate = needsShadowMap();
        drawMapNear(r, cam, now, dist, () => withoutStanding(() => r.render(sc, cam)));
      }); // near ground, water and roads
    };
    try {
      withStreetBackdrop(r,()=>{
        if (MASK_HOUSES) (mapHouseMask ||= new StreetMapHouseMask(sc)).withHoles(holes, drawMap);
        else drawMap();
      });
      if (copyMap(r)) now.apron.material = restoreApron(); // (the scene's edge puts the map's picture back: see makeApron)
    } finally {
      suns.forEach((l,i)=>{l.shadow.intensity=strength[i];}); r.shadowMap.autoUpdate=shadows;
      holes.set(before); now.root.visible=true;
    }
    if (!STATIC_TREE || !now.built.staticTransforms || now.backdrop) now.root.updateMatrixWorld(true);
    r.clearDepth();
    // the scene; the camera stays as it drew it until the frame's passes are done: they read the depth it left
    camera.layers.set(SWITCH.layer); camera.near = Math.max(.003, dist * .04); camera.far = Math.max(60, dist * 40); camera.updateProjectionMatrix(); r.shadowMap.needsUpdate = true;
    let reveal;
    try {
      const light = suns.length === 1 && suns[0].isDirectionalLight ? suns[0] : null;
      if (now.built.prepareDraw || CACHE_SHADOW) light?.shadow.updateMatrices(light);
      now.built.prepareDraw?.(cam, light?.shadow.camera);
      reveal = now.built.occlude?.(cam, r, now.blocks?.live.values() || [], sc);
      const draw = () => drawStreetShadow(r, cam, now, light, () => renderStreetLayer(r, sc, cam, now));
      if (cardDepth && r.getRenderTarget() && !r.localClippingEnabled) cardDepth.render(r, now.root, cam, draw);
      else draw();
    } finally {
      reveal?.(); r.autoClear = auto; sc.background = bg; sc.matrixWorldAutoUpdate = world;
      now.apron.material = now.apron.userData.take;
    }
  };
  const near = camera.near, far = camera.far, mask = camera.layers.mask;
  try { renderMap(); } finally { SCENE_DRAW.fn = null; Object.assign(GROUND, kept); camera.near = near; camera.far = far; camera.layers.mask = mask; camera.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true; }
}
// The frame: the map as it is, or a scene with the map round it.
// Inside a scene the map is drawn in two parts: beyond SWITCH.farNear all of it (the far view), and nearer than that
// only its ground, water and roads, which stay exactly where they were; over them the scene. During the change the
// whole map is laid over that at a falling weight and the scene at a rising one.
export function renderView() {
  const now = enabled() && st.k > 0 ? st.now : null;
  if (!now) { releaseFarCache(); shadowCache?.invalidate(); renderMap(); return; }
  const dist = camera.position.distanceTo(controls.target), k = smooth(st.k);
  if (st.k >= 1 && NEAR_LIGHT.post > .002 && !ONE_BY_ONE) { renderLayered(now, dist); return; }
  releaseFarCache(); // no layered draw will use these short-lived full-size targets during the transition
  shadowCache?.invalidate(); // ordinary/transition drawing may replace this shared map light's picture
  now.root.visible = false;
  const holes = CITY_VIEW_UNIFORMS.uPlaceHoles.value, before = holes.slice();
  holeHouses(now);
  withCamera(() => { camera.near = SWITCH.farNear; }, () => renderMap());
  overlay(withCamera(() => { camera.far = SWITCH.farNear * 1.03; }, () => withoutStanding(() => renderMap({ offscreen: true }))), 1);
  holes.set(before);
  if (k < 1) overlay(withCamera(() => {}, () => renderMap({ offscreen: true })), 1 - k);
  now.root.visible = true;
  // the grounding of the scene's own picture (near-light.js: corners darkened, the short shadow toward the sun) is
  // measured in the scene's metres, as on the study pages, and never finer than a few pixels
  const unit = now.def.magnify / M_PER_UNIT, kept = { radius: GROUND.radius, reach: GROUND.reach, ao: GROUND.ao, contact: GROUND.contact };
  Object.assign(GROUND, { radius: Math.max(SWITCH.corner * unit, dist * .012), reach: Math.max(SWITCH.contact * unit, dist * .02), ao: SWITCH.ao, contact: SWITCH.contactDark });
  overlay(withCamera(() => { camera.layers.set(SWITCH.layer); camera.near = Math.max(.003, dist * .04); camera.far = Math.max(60, dist * 40); }, () => { now.built.prepareDraw?.(camera); return renderMap({ offscreen: true }); }), k);
  Object.assign(GROUND, kept);
  renderer.shadowMap.needsUpdate = true;
}
globalThis.addEventListener?.('pagehide', event => { if (!event.persisted && active) disableStreetMode(); });
export const sceneSwitchReport = () => ({ on: enabled(), enabled: enabled(), available: AVAILABLE, inside: st.inside, weight: st.k, now: st.id, floor: SWITCH_STATE.floor, gain: CAMERA_NAV.gain,
  farCache: farCache ? { ...farCache.stats } : null,
  shadowCache: shadowCache ? { hits: shadowCache.hits, misses: shadowCache.misses } : null,
  cardDepth: cardDepth ? { mode: cardDepthMode, candidates: cardDepth.last } : null,
  scenes: Object.fromEntries(SWITCH_SCENES.map(s => [s.id, entries.get(s.id)?.state || 'idle'])),
  blocks: Object.fromEntries([...entries].filter(([, e]) => e.blocks).map(([id, e]) => [id, e.blocks.state])) });
