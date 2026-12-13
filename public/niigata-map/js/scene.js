// Renderer, camera, lights and the map projection shared by everything that draws.
import * as THREE from 'three';
import { QUALITY, LITE } from './quality.js';
import { ART, MINI_GLSL } from './art.js';
import { LITE_FILM_GLSL, LENS } from './cozy-lens.js';
import { VIEW } from './render-policy.js';
import { CITY_VIEW, CAMERA_INSPECTION_ENABLED } from './city-view.js';
import { nearWeight } from './near-site.js';
import { SWITCH_STATE } from './near-scenes.js';

// ---------- projection: lon/lat → map units (1 unit ≈ 2.8 km) ----------
export const C0 = [138.75, 37.62], K = 40, KX = K * Math.cos(37.6 * Math.PI / 180);
export const P = (lon, lat) => [(lon - C0[0]) * KX, -(lat - C0[1]) * K];
// and back: map x → longitude, map z → latitude
export const lonOf = x => x / KX + C0[0], latOf = z => C0[1] - z / K;
export const KM_PER_UNIT = 111 / K, TOP = 0, SURF = TOP + .06; // the land sits just above the sea (user 11-05: no step at the coast; it was .35 with a 45° edge, 11-01) // SURF = height of the land's top face
// the sea's surface (the land is a raised slab above it, with pale cliff edges)
export const SEA = 0;
// The region the map has data for (data/land.json box: land, relief) and the part of it that is open to look at
// (Niigata, the detail range; east to 140.15 so the Aizu basin can be seen, user 11-13). The camera stays over OPEN and never sees past WORLD's edge (user 11-05): when
// the map grows, these grow. [west, east, south, north]
export const WORLD = [136.3, 141.7, 35.8, 39.3], OPEN = [137.62, 140.15, 36.73, 38.55];
export const lift = (lon, lat, y = SURF + .45) => { const [x, z] = P(lon, lat); return new THREE.Vector3(x, y, z); };

// seeded random numbers, so the scenery comes out the same on every visit
let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// materials whose colour follows the season
export const tinted = [];
export const tmat = (hex, opts = {}) => {
  const m = new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: .9 }, opts));
  m.userData.to = new THREE.Color(hex); tinted.push(m); return m;
};
// a bare colour that follows the season the same way (for shader uniforms)
export const tcol = hex => { const o = { color: new THREE.Color(hex), userData: { to: new THREE.Color(hex) } }; tinted.push(o); return o; };

// aerial perspective: things further from the camera than what you are looking at fade toward the sky and lose some
// colour, so the far land is quieter and bluish and the place in view stands out (updateHaze sets the range each frame).
// fogNear..fogFar are camera depths; at fogFar the haze reaches HAZE_MAX. Patched before any material compiles.
// (This replaces an unused "spotlight" haze around Sado; it is in the history if that feature comes back.)
const HAZE_MAX = 1;
// (the light scene in the miniature art: far land pales and cools but never vanishes into the sky — its camera never shows
// the horizon, and the rest of Japan and the one sea now lie out there, so the air need not hide an edge, user 11-26)
const LITE_HAZE_MAX = .78; // far enough out the land and sea melt into the sky, so the horizon has no edge (art-v2, 11-05)
// Toward WORLD's edge everything closes into the haze (the region simply ends there; the camera keeps it out of view,
// this only covers a far tilted view, so the map never shows a cut edge)
const [EX0, EZ0] = P(WORLD[0], WORLD[3]), [EX1, EZ1] = P(WORLD[1], WORLD[2]);
// Only where the region's edge cuts through land (over the open sea the water simply goes on): the whole south edge,
// the west edge south of the Kaga coast, the north edge east of the Akita coast, the east edge north of Ofunato.
const f = v => v.toFixed(2), [, KZ] = P(0, 36.45), [AX] = P(140.0, 0), [, OZ] = P(0, 38.95);
const EDGE = `vec2 hzW = vFogW;
 float edgeHaze = smoothstep( ${f(EZ1 - 16)}, ${f(EZ1 - 2)}, hzW.y );
 edgeHaze = max( edgeHaze, smoothstep( ${f(EX0 + 16)}, ${f(EX0 + 2)}, hzW.x ) * smoothstep( ${f(KZ - 6)}, ${f(KZ)}, hzW.y ) );
 edgeHaze = max( edgeHaze, smoothstep( ${f(EZ0 + 16)}, ${f(EZ0 + 2)}, hzW.y ) * smoothstep( ${f(AX - 6)}, ${f(AX)}, hzW.x ) );
 edgeHaze = max( edgeHaze, smoothstep( ${f(EX1 - 16)}, ${f(EX1 - 2)}, hzW.x ) * smoothstep( ${f(OZ + 6)}, ${f(OZ)}, hzW.y ) );`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec2 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogW = ( inverse( viewMatrix ) * mvPosition ).xz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor;\n varying float vFogDepth; varying vec2 vFogW;\n uniform float fogNear;\n uniform float fogFar;\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\n ${EDGE}\n float fogFactor = max( smoothstep( fogNear, fogFar, vFogDepth ) * ${ART.model ? '.55' : ART.mini ? LITE_HAZE_MAX.toFixed(2) : HAZE_MAX.toFixed(2)}, ${ART.mini ? '0.' : 'edgeHaze'} ); // (the model, tabletop.js: the region's edge is the board's, not a haze, and the far air only thins the colours)\n vec3 hazeC = gl_FragColor.rgb;\n hazeC = mix( hazeC, vec3( dot( hazeC, vec3( .2126, .7152, .0722 ) ) ), fogFactor * .3 );\n gl_FragColor.rgb = mix( hazeC, fogColor, fogFactor );\n#endif`;

// ---------- renderer ----------
export const renderer = new THREE.WebGLRenderer({ antialias: !LITE, alpha: true });
// plain desktop screens render at 1.5× and get scaled down: far fewer jagged edges for little cost
export const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) <= 820;
// lite: fewer things, not fewer pixels — on a 2× screen one pixel per point was half the screen's sharpness (user 11-26).
// It starts at 1.5 where the screen has the pixels; slow frames step it back down to 1 (adaptResolution below).
renderer.setPixelRatio(LITE ? Math.min(devicePixelRatio, 1.5) : QUALITY.sharp ? Math.min(2, Math.max(devicePixelRatio, 1.5)) : Math.min(devicePixelRatio, 1.25)); // quality.js
// Close views have their own light (near-light.js; ?nearlight=off: the map as it was). Without the shadows option
// the shadows are still there for close views only: every material can take them, but they are drawn (and the
// map's casters handed to the graphics card for them) only while the camera is close; on the open map nothing is.
export const NEAR_LIGHT = { on: !LITE && new URLSearchParams(location.search).get('nearlight') !== 'off', amount: 0, post: 0, shadow: 0 };
const NEAR_SHADOWS_ONLY = NEAR_LIGHT.on && !QUALITY.shadows;
renderer.shadowMap.enabled = QUALITY.shadows || NEAR_LIGHT.on; renderer.shadowMap.type = THREE.PCFShadowMap; // filtered (soft-edged) shadows; sun.shadow.radius sets how soft
if (NEAR_SHADOWS_ONLY) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; } // (drawn once, so the map exists)
// a gentle film-like curve: bright colours keep their hue instead of washing out to white
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
// The light scene in the miniature art (art.js): no picture pass, so every material grades its own colour right after the
// tone curve — warm shade and light, no colour louder than a painted model's, olive greens, teal water.
if (LITE && ART.mini) {
  // the same film look as the whole scene's picture pass, in each material (cozy-lens.js LITE_FILM_GLSL)
  renderer.toneMapping = THREE.CustomToneMapping;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
    .replace('vec3 CustomToneMapping( vec3 color ) { return color; }', MINI_GLSL + LITE_FILM_GLSL);
}
document.getElementById('stage').appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd8e8f0, 120, 300); // the aerial-perspective haze (see above); colour from the season's sky

export const camera = new THREE.PerspectiveCamera(32, 1, .5, 600);
// desktop: look north from the south; tall phone screens: turn so the prefecture's SW–NE length runs top to bottom.
// The camera always looks at a point on the land's surface, so grabbing the ground keeps it under the finger.
const tall = innerWidth < 600 && innerHeight > innerWidth;
export const HOME_TGT = tall ? new THREE.Vector3(0, SURF, -2) : new THREE.Vector3(0, SURF, 4);
export const HOME_POS = tall
  ? new THREE.Vector3().setFromSpherical(new THREE.Spherical(85, .42, -.85)).add(HOME_TGT)
  : new THREE.Vector3(3, 59 + SURF, 63);
camera.position.copy(HOME_POS);
export const controls = {
  target: HOME_TGT.clone(), minPolarAngle: .15, maxPolarAngle: 1.15, minDistance: VIEW.minDistance, maxDistance: VIEW.maxDistance, // not so far out (user 11-05; 85, with a little give past it, user 11-06); maxPolarAngle follows the distance (camera.js)
  // set each frame: closer only inside a finished close-up (areas.js zoomFloor)
  update() { camera.lookAt(this.target); camera.updateMatrixWorld(); }
};

// ---------- lights (intensities ×π: three.js now uses physical light units) ----------
// A lower, warmer sun (about 35° up, from the south-west) and a weaker, cooler sky: longer shadows and a clear
// lit side and shade side, so slopes, roofs and trees read as solid instead of flat
export const hemi = new THREE.HemisphereLight(0xdbeaff, 0x8c9a78, .62 * Math.PI); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffe7c8, 1.05 * Math.PI);
const SUN_DIR = new THREE.Vector3(-74, 54, 14); // from the west, a little behind the usual view: side light, so the ranges show a lit and a shaded flank (art-v2, 11-05)
const SUN_N = SUN_DIR.clone().normalize(); // the default direction, until daytime.js moves the sun
sun.castShadow = true;
const big = renderer.capabilities.maxTextureSize >= 4096 && innerWidth > 820;
{ const size = PHONE ? 1024 : big ? 4096 : 2048; sun.shadow.mapSize.set(size, size); }
Object.assign(sun.shadow.camera, { near: 10, far: 260 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sun.shadow.radius = 3;
scene.add(sun, sun.target);

// Shadows only cover the area around what you're looking at, so they stay sharp up close
// (the same idea as cascaded shadows in games). The covered size moves in steps and the centre
// snaps to the shadow texel grid, so edges don't shimmer while panning.
let shadowHalf = 0;
export function updateShadow(dist) {
  const close = Math.max(CITY_VIEW.strength, CAMERA_INSPECTION_ENABLED ? 1 : 0) * CITY_VIEW.near;
  // (a close view looks low across the land: its shadows cover at least 2.4 units around the place in view, also in a city)
  // (inside a scene the picture has changed over to, scene-switch.js, everything in view is within a few camera
  // distances and is built to be looked at from a street: the shadows cover just that, so a shadow texel is a few
  // centimetres of the scene there, not the 40 cm it is over the map's 2.4 units)
  const want = SWITCH_STATE.inside ? THREE.MathUtils.clamp(dist * 1.7, .12, 2.4) : Math.max(THREE.MathUtils.clamp(dist * .6, 2.5 - 1.6 * close, 75), NEAR_LIGHT.on ? 2.4 * (1 - THREE.MathUtils.smoothstep(dist, 3.2, 5.5)) : 0), half = 9 * Math.pow(1.25, Math.ceil(Math.log(want / 9) / Math.log(1.25)));
  const cam = sun.shadow.camera;
  // Keep the city close-view profile within this frame's terrain-safe near clip.
  // (the tabletop, art.js: from far above the board the near plane moves out with the camera, or the depth cannot tell
  // the plaster from the sea a hair under it)
  const near = ART.model && dist > 120 ? dist * .03 : Math.min(THREE.MathUtils.lerp(THREE.MathUtils.clamp(dist * .08, .03, .5), .012, close), camera.userData.terrainNear ?? .5);
  sun.shadow.normalBias = THREE.MathUtils.lerp(.02, .0025, close);
  sun.shadow.bias = THREE.MathUtils.lerp(-.0006, -.00012, close);
  if (camera.near > near || near - camera.near > near * .1) { camera.near = near; camera.updateProjectionMatrix(); }
  if (half !== shadowHalf) { shadowHalf = half; Object.assign(cam, { left: -half, right: half, top: half, bottom: -half }); cam.updateProjectionMatrix(); }
  const texel = 2 * half / sun.shadow.mapSize.x, t = controls.target;
  const x = Math.round(t.x / texel) * texel, z = Math.round(t.z / texel) * texel;
  // Only the shadow map's centre follows the camera; the direction and light levels are set by daytime.js.
  sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(sun.userData.dir || SUN_N, SUN_DIR.length());
  updateNearShadows(dist, texel);
}

// Keep the same sun (or moon) and sky fill at every zoom. Only local shadow detail and the near post pass fade in.
const NEAR_RANGE = [3.2, 5.5], SHADOW_RANGE = [4.5, 6.5];
const fadeOut = (x, a, b) => 1 - THREE.MathUtils.smoothstep(x, a, b);
const NEAR_EVERYWHERE = ART.model || new URLSearchParams(location.search).get('nearlight') === 'all'; // (art.js: the model has the close view's shadow detail and picture pass at every distance)
// daytime.js updates the baseline shadow strength when time changes. Don't compound our multiplier each frame.
let baseShadow = sun.shadow.intensity, shownShadow = NaN;
function updateNearShadows(dist, texel) {
  const where = NEAR_EVERYWHERE ? 1 : nearWeight(controls.target.x, controls.target.z);
  // (the tabletop, art.js: far above the board the shadow map's cells are kilometres wide and only stripe the land)
  const farOut = ART.model ? 1 - THREE.MathUtils.smoothstep(dist, 160, 320) : 1;
  if (NEAR_EVERYWHERE) dist = 0; // diagnostic only: show near shadow detail and post at every zoom, not different lights
  const k = NEAR_LIGHT.on ? fadeOut(dist, ...NEAR_RANGE) * where : 0;
  NEAR_LIGHT.amount = NEAR_LIGHT.post = k;
  const s = NEAR_SHADOWS_ONLY ? fadeOut(dist, ...SHADOW_RANGE) : 1;
  if (NEAR_SHADOWS_ONLY && s > 0) renderer.shadowMap.needsUpdate = true;
  if (!NEAR_LIGHT.on) return;
  if (sun.shadow.intensity !== shownShadow) baseShadow = sun.shadow.intensity;
  sun.shadow.intensity = shownShadow = baseShadow * s * (1 - .1 * k) * farOut;
  const fine = SWITCH_STATE.inside ? .22 : 1; // (a scene is shown ten times larger than the map's houses are true: its shadows' edge and offsets are that much finer)
  sun.shadow.radius = THREE.MathUtils.lerp(3, THREE.MathUtils.clamp(.0045 * fine / texel, 2, 7), k);
  // The shadow's depth is measured over the whole map's heights (250 units), and its offset against self-shadowing is
  // 0.15 units of that: more than a house is tall, so up close houses and trees cast nothing. A close view measures
  // only the few units around the place in view and offsets by a few thousandths.
  const cam = sun.shadow.camera, D = SUN_DIR.length(), R = Math.max(4, shadowHalf * 2);
  const near = THREE.MathUtils.lerp(10, D - R, k), far = THREE.MathUtils.lerp(260, D + R, k);
  if (cam.near !== near || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
  if (k > 0) {
    sun.shadow.bias = THREE.MathUtils.lerp(sun.shadow.bias * 250, -Math.max(.003 * fine, texel * 1.2), k) / (far - near);
    sun.shadow.normalBias = THREE.MathUtils.lerp(sun.shadow.normalBias, Math.max(.004 * fine, texel * 1.6), k);
  }
  NEAR_LIGHT.shadow = sun.shadow.intensity;
}

// Slower computers (user 11-11): when frames stay slow the map is drawn with fewer pixels, a step at a time, down to
// one per screen point. A screen cannot show that a frame had time to spare, so going back up is a trial: after a
// calm spell it tries the sharper step, and if that is slow again it waits twice as long before the next try.
// Pictures made by tools keep their fixed size (a recipe, ?clean, ?perf), and so does a still map.
// A close view may go one step sharper than the map (tg4/air, 11-18): there a house is a few hundred pixels wide and its
// boards and tiles are what you came to see, so where the screen has the pixels (devicePixelRatio) and frames have room
// to spare, a close view is drawn at up to 1.5 pixels per point. It is the same trial as above, one step higher, tried
// sooner (a few calm seconds after arriving), and given up as soon as the view opens out again or frames turn slow.
// Costs about 1.44× the pixels of the plain picture, close views only; nothing on the open map.
const SHARP = renderer.getPixelRatio(), RATIOS = [SHARP];
while (RATIOS.at(-1) > 1) RATIOS.push(Math.max(1, Math.round(RATIOS.at(-1) * 80) / 100));
const CLOSE_SHARP = NEAR_LIGHT.on && Math.min(devicePixelRatio, 1.5) > SHARP + .01 ? Math.min(devicePixelRatio, 1.5) : 0;
const ratioAt = level => level < 0 ? CLOSE_SHARP : RATIOS[level];
export const LIVE_PACING = !globalThis.NIIGATA_SCENE_RECIPE && !['clean', 'perf'].some(key => new URLSearchParams(location.search).has(key));
const adaptive = LIVE_PACING;
const pace = { level: 0, last: 0, since: 0, frames: 0, slow: 0, calm: 0, patience: 20, close: false };
// the idle pace (render-lifecycle.js) draws fewer frames on purpose: those gaps say nothing about the machine
export function holdResolutionPace() { pace.held = true; }
export function adaptResolution(now) {
  if (!adaptive || (RATIOS.length < 2 && !CLOSE_SHARP)) return;
  pace.close = !!CLOSE_SHARP && NEAR_LIGHT.amount > (pace.close ? .5 : .95);
  if (!pace.close && pace.level < 0) { pace.level = 0; pace.calm = 0; renderer.setPixelRatio(SHARP); }
  const gap = now - pace.last; pace.last = now;
  if (pace.held || !(gap > 0 && gap < 1000)) { pace.held = false; pace.since = now; pace.frames = 0; return; } // a pause is not a pace
  if (++pace.frames < 2 || now - pace.since < 1500) return;
  const frame = (now - pace.since) / pace.frames; pace.since = now; pace.frames = 0;
  if (frame > 26) {
    pace.calm = 0;
    if (++pace.slow >= 2 && pace.level < RATIOS.length - 1) {
      if (pace.tried) pace.patience = Math.min(240, pace.patience * 2);
      pace.level++; pace.slow = 0; pace.tried = false; renderer.setPixelRatio(ratioAt(pace.level));
    }
  } else {
    pace.slow = 0; pace.calm += 1.5; if (frame < 19 && pace.calm > 6) pace.tried = false; // the sharper step has held
    const top = pace.close ? -1 : 0, wait = pace.level === 0 && top < 0 ? Math.min(pace.patience, 4.5) : pace.patience;
    if (frame < 19 && pace.level > top && pace.calm >= wait) { pace.level--; pace.calm = 0; pace.tried = true; renderer.setPixelRatio(ratioAt(pace.level)); }
  }
}
export function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.userData.fixedFov ?? (innerWidth < 700 ? 48 : 32); camera.updateProjectionMatrix();
}
// the haze starts a little beyond the point in view and is full at a little over twice as far; a palette can turn it
// off (haze.on = false pushes it out of reach)
export const haze = { on: true };
// (11-05: it starts well beyond the place in view, so what you look at keeps its colours — user 10-31 — and only the far
// land and the horizon melt into the sky)
// A close view (NEAR_LIGHT.amount) keeps its air clear much further (tg4/air, 11-18): the haze started at 1.8× the
// distance to the place in view and was full at 4.5×, so from a street the next village was already a milky veil and
// the hills beyond were flat pale cut-outs against the sky. Up close it starts at twice that distance and is full only
// some 20–45 units out, toward the horizon: the village around you keeps its colours, the land a few kilometres off
// takes a gentle blue, and the far hills stand as soft shapes in it (Tiny Glade keeps a depth haze, never a veil).
const CLOSE_HAZE = { near: 2, far: 12, horizon: 14 }; // near and far: × the distance; far plus `horizon` units
const MODEL_HAZE = { near: 1.6, far: 5.5, horizon: 14 };
// The open map's air (user 11-26: the far land read smeared, its coarse shapes and colour patches in full colour; the haze
// that should soften it began about where the land ran out, 1.8× the distance at the opening view). It now begins
// just past the place in view and is full a little over three times as far out, as from a plane: what you look at
// keeps its colours, the land behind it pales and cools. ?airnear= / ?airfar= to compare.
const airParam = (k, v) => { const x = parseFloat(new URLSearchParams(location.search).get(k)); return Number.isFinite(x) ? x : v; };
const OPEN_AIR = { near: airParam('airnear', 1.05), far: airParam('airfar', 3.2) };
// A low view sees much further over the land than a steep one, and the far ranges then read smeared (user 11-26): the
// lower the view, the sooner the air begins and the thicker it lies — as from a plane window low over the hills. Steep
// views keep the air above. LOW_VIEW: the tilt (from straight down) over which this comes in; LOW_AIR: near and far
// are multiplied by these when fully low.
const LOW_VIEW = [.85, 1.25], LOW_AIR = { near: .78, far: .85 };
const lowView = () => { const o = camera.position.clone().sub(controls.target), l = o.length();
  return l > 0 ? THREE.MathUtils.smoothstep(Math.acos(THREE.MathUtils.clamp(o.y / l, -1, 1)), LOW_VIEW[0], LOW_VIEW[1]) : 0; };
// …and the lens: the whole scene has its depth of field at every distance (near-houses.js); the light scene takes it
// only in a low view, where far hills would show their coarse shapes (it costs a picture pass; a steep view draws none).
// It is the same lens and film look as the whole scene's, so the colours do not change when it comes in.
export function updateLiteLens(dist) {
  if (!LITE || !ART.mini) return;
  LENS.amount = lowView(); LENS.focus = Math.max(.05, dist);
}
export function updateHaze(dist) {
  const k = haze.on ? 1 : 1e4, c = NEAR_LIGHT.amount;
  // The model (art.js) has one air at every distance: what you look at is clear, and the land beyond it cools and pales
  // toward the horizon by the same measure far and near (the close view's own numbers reach too far out for the open map).
  const low = lowView(), an = THREE.MathUtils.lerp(1, LOW_AIR.near, low), af = THREE.MathUtils.lerp(1, LOW_AIR.far, low);
  if (ART.model) { const o = THREE.MathUtils.smoothstep(dist, 8, 25); // (the open map's air from afar; up close the model's own, as before)
    scene.fog.near = dist * THREE.MathUtils.lerp(MODEL_HAZE.near, OPEN_AIR.near * an, o) * k;
    scene.fog.far = (dist * THREE.MathUtils.lerp(MODEL_HAZE.far, OPEN_AIR.far * af, o) + MODEL_HAZE.horizon * (1 - o)) * k; return; }
  scene.fog.near = THREE.MathUtils.lerp(dist * OPEN_AIR.near * an, dist * CLOSE_HAZE.near, c) * k;
  scene.fog.far = THREE.MathUtils.lerp(dist * OPEN_AIR.far * af, dist * CLOSE_HAZE.far + CLOSE_HAZE.horizon, c) * k;
}
