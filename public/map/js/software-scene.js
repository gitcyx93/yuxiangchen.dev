// The software tier's scene (quality.js SOFTWARE_GRAPHICS): what the map draws differently when the "graphics card" is
// the processor (SwiftShader, llvmpipe: a cloud session, a machine with no driver).
// Why: there every pixel of every shader is paid for on the processor, and the ground's shader is most of the bill:
// measured on SwiftShader at 448×280, the terrain alone was 200 of a frame's 320 ms, and hiding everything else on
// the map still left 240. Fewer pixels or fewer things cannot fix that; only not running that shader each frame can.
// So the ground is drawn once, from straight above, with its own materials, into a picture, and the map then shows
// the picture on the same triangles with a shader of one texture read. The haze is not in the picture: it is laid over
// it each frame, by the camera's own distance, as on everything else. The tone curve is, while the map is drawn straight
// to the screen (by day): the curve alone was 10 of the 66 ms a frame still took. Where the map is drawn into a linear
// picture first (the night's grade, night-grade.js) the ground's picture is linear too, and the curve comes after.
//   · the ground: the terrain tiles, the tops of the land slabs, the beaches and the paths, one picture for all of them
//     (they lie on each other, and from above there is one colour at every place);
//   · the rest of Japan: the flat plate keeps its paper colour and its dissolve but not the paper's grain, and its
//     raised relief (a third of the map's triangles, all under the haze) is left out; so are the snowflakes, and the
//     shore rocks from further than a close view.
// What it costs: the ground's water stands still, a close view is as sharp as the picture (12 pixels a map unit), and a
// change of season, hour or snow shows on the ground when the change has come to rest (software-bake.js), first as a
// coarse picture, drawn at once, then as the full one, drawn a band a frame while the view holds still. The clock
// moving the sun along is not such a change: the full picture is drawn again over itself, and the ground stays sharp.
// Nothing here changes what anyone else sees of the scene: materials and visibility are swapped for the duration of
// each draw and put back, so picking, the tools and every module that looks at a mesh see what they always saw. What
// stays: the ground's meshes and the lights are also on layer 9, which only the picture's camera looks at.
import * as THREE from 'three';
import { renderer, scene, camera, sun, hemi, holdResolutionPace } from './scene.js';
import { LITE, SOFTWARE_GRAPHICS } from './quality.js';
import { CITY_DISTANCE } from './fade.js';
import { DAY_UNIFORMS } from './daytime.js';
import { movingNow } from './motion-law.js';
import { PAPER } from './paper.js';
import { bakeSize, bakeBands, bandFrustum, stateOf, createBakePolicy } from './software-bake.js';

// SEEN_FROM: the camera distance the picture is drawn for (the ground thins and thickens a few things by distance;
// the picture has one answer, the overview's). LAYER: what only the picture's camera sees.
// FULL / DRAFT: pixels a map unit and the longest side; BAND: pixels of the full picture drawn in one frame.
const SEEN_FROM = 60, LAYER = 9, FULL = { perUnit: 12, limit: 2048 }, DRAFT = { perUnit: 3, limit: 512 }, BAND = 160000;
const REST = 200, HURRY = 2000; // ms the view must hold still before a redraw; a redraw that is due waits no longer than this
// A state this near the picture's (software-bake.js's distance; a redraw falls due at .02) is drawn over the full picture
// in place: bands of the old light and the new then lie side by side for a second or two, too alike to show a seam.
const GENTLE = .06;
const HIDDEN = new Set(['snowfall', 'shore rocks']), ROCKS_WITHIN = 30; // (the rocks come back for a close view: without them their grey beds lie bare)

const VERTEX = /* glsl */`
#include <fog_pars_vertex>
varying vec2 vPlace;
void main() {
  vec4 world = modelMatrix * vec4( position, 1. ), mvPosition = viewMatrix * world;
  vPlace = world.xz;
  gl_Position = projectionMatrix * mvPosition;
  #ifdef USE_FOG
  vFogDepth = - mvPosition.z; vFogW = world.xz; // (scene.js's fog_vertex, without inverting the view matrix at every vertex)
  #endif
}`;
// (FINISHED: the picture already holds what goes to the screen, the tone curve and the sRGB curve applied)
const FINISH = /* glsl */`
  #ifndef FINISHED
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #endif
  #include <fog_fragment>
}`;
// The picture holds colour times coverage, so where a texel's neighbours are empty (the coast, a river through a
// beach) the reading is divided back; nothing of it at all means nothing lies there.
const PICTURE = /* glsl */`
#include <fog_pars_fragment>
uniform sampler2D uPicture; uniform vec4 uPlace;
varying vec2 vPlace;
void main() {
  vec4 drawn = texture2D( uPicture, ( vPlace - uPlace.xy ) * uPlace.zw );
  if ( drawn.a < .002 ) discard;
  gl_FragColor = vec4( drawn.rgb / drawn.a, 1. );` + FINISH;
// tabletop.js's plate: paper lit flat by the day's light, dissolved pixel by pixel into the made region along its edge
const PAPERED = /* glsl */`
#include <fog_pars_fragment>
uniform vec3 uPaper, uDayLight; uniform vec4 uInside; uniform float uBand;
varying vec2 vPlace;
void main() {
  float inDepth = min( min( vPlace.x - uInside.x, uInside.y - vPlace.x ), min( vPlace.y - uInside.z, uInside.w - vPlace.y ) );
  if ( inDepth > 0. ) { float keep = 1. - inDepth / uBand;
    if ( keep <= 0. || fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ) > keep ) discard; }
  gl_FragColor = vec4( uPaper * uDayLight, 1. );` + FINISH;
const plain = (fragmentShader, uniforms, side = THREE.FrontSide) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, side, fog: true,
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms } });

let tier; // undefined: not asked yet; null: not this tier; otherwise everything it holds
function begin() {
  if (!SOFTWARE_GRAPHICS || !LITE || renderer.isWebGPURenderer || !renderer.properties) return null;
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const t = { top: null, entries: new WeakMap(), ground: [], own: [], hidden: [], put: [], plate: null, plateOwn: null, count: 0, sum: 0,
    picture: plain(PICTURE, { uPicture: { value: null }, uPlace: { value: new THREE.Vector4() } }),
    // (the paper's lowest tint, and its mottling's mean: paper.js)
    paper: plain(PAPERED, { uPaper: { value: new THREE.Vector3(...PAPER.tints[0].map(v => Math.pow(v, 2.2) * PAPER.light * (1 - PAPER.mottle * .22))) },
      uDayLight: DAY_UNIFORMS.uDayLight, uInside: { value: new THREE.Vector4() }, uBand: { value: 1 } }, THREE.DoubleSide),
    nothing: new THREE.MeshBasicMaterial({ visible: false }),
    camera: new THREE.OrthographicCamera(), rect: null, small: target(), full: target(), shown: null, finished: false, linearUntil: 0, fullCurrent: false, job: null, clock: {},
    policy: createBakePolicy(), state: [], view: new Float64Array(16), movedAt: 0, dueFrom: null,
    showing: false, drawing: false, broken: false, drafts: 0, inPlace: 0, fulls: 0, bands: 0 };
  t.camera.layers.set(LAYER);
  // (tabletop-cull.js chains the scene's hooks the same way)
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  scene.onBeforeRender = function(...drawn) { before.apply(this, drawn); if (drawn[1] === scene && !t.drawing) show(t); };
  scene.onAfterRender = function(...drawn) { unshow(t); after.apply(this, drawn); };
  // a restored context has its targets back, but empty
  renderer.domElement.addEventListener('webglcontextrestored', () => { t.policy.forget(); t.shown = t.job = null; t.fullCurrent = false; });
  return t;
}

// What is ground now. Asked every frame: tiles are replaced as finer ones load, the plate arrives late, and a mesh
// whose material someone has changed since is taken as it is now.
function collect(t) {
  const top = t.top ??= scene.children.find(o => o.isMesh && o.name.startsWith('terrain:') && !Array.isArray(o.material))?.material;
  if (!top) return false;
  const { ground, own, hidden, entries } = t;
  ground.length = own.length = hidden.length = 0; t.plate = null; t.count = t.sum = 0;
  const add = mesh => {
    const material = mesh.material; let e = entries.get(mesh);
    if (!e) entries.set(mesh, e = { mesh, own: null, shown: null, drawn: null, swapped: false });
    // (a slab's sides are not in the picture, but on the map they take it too: the land stands .06 above the sea, so
    // its side is a fraction of a pixel of whatever the land's edge is there, and its own shader is a full one)
    if (e.own !== material) {
      e.own = material;
      e.shown = Array.isArray(material) ? material.map(() => t.picture) : t.picture;
      e.drawn = Array.isArray(material) ? material.map(m => m === top ? m : t.nothing) : material;
    }
    ground.push(e); t.count++; t.sum += mesh.id + 7 * mesh.geometry.id;
    for (const m of Array.isArray(material) ? [top] : [material]) if (!own.includes(m)) own.push(m);
  };
  for (const o of scene.children) {
    if (o.isMesh) {
      const m = o.material;
      if (m === top || o.name === 'paths' || (Array.isArray(m) && m.includes(top))) add(o);
      else if (HIDDEN.has(o.name)) hidden.push(o);
    } else if (o.name === 'beaches') { for (const piece of o.children) if (piece.isMesh && !Array.isArray(piece.material)) add(piece); }
    else if (o.name === 'japan') for (const part of o.children) {
      if (part.name === 'japan-relief') hidden.push(part);
      else if (part.name === 'japan-plate' && part.userData.dissolve) { t.plate = part; if (part.material !== t.paper) t.plateOwn = part.material; }
    }
  }
  return ground.length > 0;
}

// The state the picture depends on (software-bake.js): the ground material's uniforms once it has compiled, the season
// colours of the others, the two lights, and which meshes there are.
const aim = new THREE.Vector3();
function state(t, finished) {
  const out = t.state; out.length = 0;
  const uniforms = renderer.properties.get(t.top).uniforms;
  if (uniforms) stateOf(uniforms, out);
  for (const m of t.own) if (m.color) out.push(m.color.r, m.color.g, m.color.b);
  aim.copy(sun.position).sub(sun.target.position).normalize();
  const s = sun.intensity, h = hemi.intensity;
  out.push(finished ? 1 : 0, t.count, t.sum, aim.x, aim.y, aim.z, sun.color.r * s, sun.color.g * s, sun.color.b * s,
    hemi.color.r * h, hemi.color.g * h, hemi.color.b * h, hemi.groundColor.r * h, hemi.groundColor.g * h, hemi.groundColor.b * h);
  return out;
}

const box = new THREE.Box3(), piece = new THREE.Box3(), colour = new THREE.Color();
function frame(t) {
  box.makeEmpty();
  for (const { mesh } of t.ground) { const g = mesh.geometry; if (!g.boundingBox) g.computeBoundingBox(); box.union(piece.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld)); }
  const rect = [box.min.x, box.max.x, box.min.z, box.max.z];
  if (t.rect && rect.every((v, i) => Math.abs(v - t.rect[i]) < 1e-3)) return;
  t.rect = rect;
  const [west, east, north, south] = rect, c = t.camera, x = (west + east) / 2, z = (north + south) / 2;
  for (const [target, size] of [[t.small, DRAFT], [t.full, FULL]]) { const { width, height } = bakeSize(rect, size.perUnit, size.limit); target.setSize(width, height); }
  // north up, east right: the picture's u runs with x, its v against z
  c.left = (west - east) / 2; c.right = -c.left; c.near = .1; c.far = SEEN_FROM + 80;
  c.position.set(x, SEEN_FROM, z); c.up.set(0, 0, -1); c.lookAt(x, 0, z); c.updateMatrixWorld();
  t.shown = null; t.fullCurrent = false; t.job = null;
}

// Rows from..from+rows of a target, from straight above, with the ground's own materials. Everything it touches on the
// renderer and the scene is put back, also when the draw throws.
function draw(t, target, from, rows, finish) {
  // (three applies the renderer's tone curve and the texture's colour space in a target marked as XR's, and only there)
  target.isXRRenderTarget = t.finished; target.texture.colorSpace = t.finished ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const c = t.camera, half = (t.rect[3] - t.rect[2]) / 2, slice = bandFrustum(half, -half, target.height, from, rows);
  c.top = slice.top; c.bottom = slice.bottom; c.updateProjectionMatrix();
  target.viewport.set(0, from, target.width, rows); target.scissor.copy(target.viewport); target.scissorTest = true;
  target.texture.generateMipmaps = finish; // (the smaller sizes are made once, after the last band)
  const uniforms = renderer.properties.get(t.top).uniforms, undo = [];
  const pin = (object, key, value) => { if (object && object[key] !== undefined) { undo.push(object, key, object[key]); object[key] = value; } };
  // one answer for what follows the camera; no haze (it is laid over the picture each frame); the water as it stood
  // when the picture was begun, so its bands meet
  pin(CITY_DISTANCE, 'value', SEEN_FROM); pin(uniforms?.uSeaZoom, 'value', SEEN_FROM); pin(uniforms?.uLakeWakeCount, 'value', 0);
  pin(uniforms?.uFieldNear?.value, 'z', 0); pin(uniforms?.uFieldNear?.value, 'w', 0);
  pin(scene.fog, 'near', 1e9); pin(scene.fog, 'far', 2e9); pin(scene, 'background', null);
  for (const name in t.clock) pin(uniforms?.[name], 'value', t.clock[name]);
  for (const e of t.ground) { e.mesh.layers.enable(LAYER); if (e.drawn !== e.own && e.mesh.material === e.own) e.mesh.material = e.drawn; }
  const was = { target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), level: renderer.getActiveMipmapLevel(),
    clear: renderer.autoClear, alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate };
  renderer.getClearColor(colour);
  t.drawing = true;
  try {
    renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target); renderer.render(scene, c);
  } finally {
    t.drawing = false;
    renderer.setRenderTarget(was.target, was.face, was.level); renderer.setClearColor(colour, was.alpha);
    renderer.autoClear = was.clear; renderer.shadowMap.autoUpdate = was.shadows;
    for (const e of t.ground) if (e.mesh.material === e.drawn && e.drawn !== e.own) e.mesh.material = e.own;
    for (let i = undo.length - 3; i >= 0; i -= 3) undo[i][undo[i + 1]] = undo[i + 2];
  }
  holdResolutionPace(); // (a frame that drew part of the picture is not the map's pace: scene.js)
}
function use(t, target) {
  const [west, east, north, south] = t.rect, u = t.picture.uniforms;
  u.uPicture.value = target.texture; u.uPlace.value.set(west, south, 1 / (east - west), -1 / (south - north));
  if (('FINISHED' in t.picture.defines) !== t.finished) { if (t.finished) t.picture.defines.FINISHED = ''; else delete t.picture.defines.FINISHED; t.picture.needsUpdate = true; }
  t.shown = target;
}
// The coarse picture, whole and at once: the ground is never a season behind for longer than this takes.
function draft(t, finished) {
  frame(t); t.finished = finished;
  scene.traverse(o => { if (o.isLight) o.layers.enable(LAYER); }); // (the same lights as on the map, or the ground would compile a second time for fewer)
  draw(t, t.small, 0, t.small.height, true);
  use(t, t.small); t.drafts++; t.job = null; t.fullCurrent = false;
  const uniforms = renderer.properties.get(t.top).uniforms; t.clock = {};
  for (const name in uniforms) if (/^u\w*T$/.test(name) && typeof uniforms[name]?.value === 'number') t.clock[name] = uniforms[name].value;
}
// The full picture, a band a frame.
function refine(t) {
  t.job ??= { bands: bakeBands(t.full.height, BAND / t.full.width), at: 0 };
  const { bands } = t.job, [from, rows] = bands[t.job.at++], last = t.job.at === bands.length;
  draw(t, t.full, from, rows, last); t.bands++;
  if (last) { use(t, t.full); t.fullCurrent = true; t.job = null; t.fulls++; }
}

function show(t) {
  if (!t.shown || t.broken) return;
  for (const e of t.ground) if (e.mesh.material === e.own) { e.mesh.material = e.shown; e.swapped = true; }
  for (const o of t.hidden) if (o.visible && (o.name !== 'shore rocks' || CITY_DISTANCE.value > ROCKS_WITHIN)) { o.visible = false; t.put.push(o); }
  const plate = t.plate;
  if (plate && plate.material === t.plateOwn) {
    const { rectangle: [west, east, north, south], band } = plate.userData.dissolve, u = t.paper.uniforms;
    u.uInside.value.set(west, east, north, south); u.uBand.value = band; plate.material = t.paper;
  }
  t.showing = true;
}
function unshow(t) {
  if (!t.showing) return;
  for (const e of t.ground) if (e.swapped) { if (e.mesh.material === e.shown) e.mesh.material = e.own; e.swapped = false; }
  for (const o of t.put) o.visible = true; t.put.length = 0;
  if (t.plate?.material === t.paper) t.plate.material = t.plateOwn;
  t.showing = false;
}

// Before each picture of the map (night-grade.js renderMap), outside the renderer's own draw: see whether the ground's
// picture still holds, and draw what is due.
// direct: this picture of the map goes straight to the screen.
export function prepareSoftwareScene(direct = true, now = performance.now()) {
  if (tier === undefined) tier = begin();
  const t = tier;
  if (!t || t.broken) return;
  unshow(t); // (a draw that threw may have left the swap in)
  if (!collect(t)) return;
  const e = camera.matrixWorld.elements;
  for (let i = 0; i < 16; i++) if (Math.abs(e[i] - t.view[i]) > 1e-6) { t.view.set(e); t.movedAt = now; break; }
  // (a few seconds of linear pictures before the ground's goes back to the finished kind: dusk does not flicker between them)
  if (!direct) t.linearUntil = now + 5000;
  const finished = direct && now >= t.linearUntil, still = now - t.movedAt >= REST, verdict = t.policy.check(state(t, finished), now, movingNow().length > 0);
  try {
    const gentle = verdict === 'bake' && t.shown === t.full && finished === t.finished && t.policy.drift(t.state) <= GENTLE;
    if (gentle) frame(t); // (ground of another extent takes the picture away: the coarse one then, below)
    if (gentle && t.shown === t.full) {
      // the same bands with the water as it stood (t.clock), from the first one; whatever was half drawn is drawn again
      t.job = null; t.fullCurrent = false; t.inPlace++; t.policy.drawn(t.state); t.dueFrom = null;
    } else if (verdict === 'bake' || (!direct && t.shown && t.finished)) { // (a finished picture cannot go through the tone curve again: redrawn now)
      t.dueFrom ??= now;
      if (still || !t.shown || !direct || now - t.dueFrom >= HURRY) { draft(t, finished); t.policy.drawn(state(t, finished)); t.dueFrom = null; }
    } else {
      t.dueFrom = null;
      if (verdict === 'wait') t.job = null; // (what was being drawn is for a state that has gone)
      else if (!t.fullCurrent && t.shown && still) refine(t);
    }
  } catch (error) {
    // (the map without the picture is the light scene as it always was: slow here, but whole)
    t.broken = true; console.warn('software tier: the ground picture could not be drawn', error);
  }
}
// Whether the ground still has drawing to do (main.js: the deep idle pace waits for it).
export const softwareSceneBusy = () => !!tier && !tier.broken && (tier.policy.stale || !tier.fullCurrent);
export const softwareSceneReport = () => tier ? { on: !tier.broken, ground: tier.ground.length, hidden: tier.hidden.map(o => o.name), plate: !!tier.plate,
  picture: tier.shown ? [tier.shown.width, tier.shown.height] : null, sharp: !!tier.shown && tier.shown === tier.full, full: tier.fullCurrent, stale: tier.policy.stale,
  bandsLeft: tier.job ? tier.job.bands.length - tier.job.at : 0, drafts: tier.drafts, inPlace: tier.inPlace, fulls: tier.fulls, bands: tier.bands } : { on: false };
