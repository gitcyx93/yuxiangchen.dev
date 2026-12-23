import { MapSunShadow } from './map-sun-shadow.js';
import { cloudDepth } from './cloud-shadow-cache.js';
import { installStaticWorldPruning } from './static-matrices.js';
import { installHousePCFBatches } from './three-house-pcf-batch.js';
import { installSunRenderKeys } from './sun-render-keys.js';
import { mapSunPCF, stableMapShadowChunk } from './map-sun-pcf.js';
import { snapShadowAnchor, shadowPanMargin } from './shadow-anchor.js';
import { createMapHaze } from './haze-nodes.js';
import { Fn, output, positionView, positionWorld } from 'three/tsl';
// Renderer, camera, lights and the map projection shared by everything that draws.
import * as THREE from 'three';
import { SWITCH_STATE } from './art-scene-state.js';
import { QUALITY, QUALITY_BUILD, LITE, LARGE_AUTO_MAP, liveDprCap, liveRenderScale, liveShadowDistance, liveDynamicRes, liveFrameCap, mapViewFar, advanceAutomaticQuality, automaticQualityPending, graphicsGPUHint, SOFTWARE_GRAPHICS, SOFTWARE_TIER } from './quality.js';
import { makeDynamicResolution } from './dynamic-resolution.js';
import { graphicsPixelRatio } from './graphics-options.js';
import { ART, MINI_GLSL } from './art.js';
import { LITE_FILM_GLSL, LENS, liteToneMapping } from './cozy-lens.js';
import { VIEW } from './render-policy.js';
import { CITY_VIEW, CITY_VIEW_UNIFORMS, CAMERA_INSPECTION_ENABLED } from './city-view.js';
import { S } from './state.js';
import { BLOOM, seasonUniforms, SNOW_LIES, SNOW_SLIDE } from './season-blend.js';
import { houseScale, houseTypify, treeTypify } from './scale-law.js';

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
export const tmat = (hex, opts = {}, Material = THREE.MeshStandardMaterial) => {
  const m = new Material(Object.assign({ color: hex, roughness: .9 }, opts));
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
import { renderer } from './map-renderer.js';
export { renderer };
// plain desktop screens render at 1.5× and get scaled down: far fewer jagged edges for little cost
export const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) <= 820;
// lite: fewer things, not fewer pixels — on a 2× screen one pixel per point was half the screen's sharpness (user 11-26).
// It starts at 1.5 where the screen has the pixels; slow frames give pixels back a step at a time (adaptResolution below,
// dynamic-resolution.js).
// The screen's own pixels (user 12-13: drawn smaller and stretched, every edge was jagged whatever the antialiasing).
// Fewer pixels are a choice in the graphics panel (renderScale, dprCap, dynamicRes), never the default.
const basePixelRatio = () => SOFTWARE_GRAPHICS ? Math.min(devicePixelRatio, 1.5) : QUALITY.sharp ? Math.max(devicePixelRatio, 1.5) : devicePixelRatio;
const dynamicResolution = makeDynamicResolution(SOFTWARE_GRAPHICS ? { min: SOFTWARE_TIER.dynamicMin } : undefined); // (a software renderer starts at half the pixels already: quality.js)
export const dynamicResolutionScale = () => dynamicResolution.scale;
let motionLimit = 1;
export const applyPixelRatio = () => {
  const ratio=graphicsPixelRatio(devicePixelRatio,basePixelRatio(),liveDprCap(),liveRenderScale());
  if (LARGE_AUTO_MAP) motionLimit = Math.sqrt(1_440_000 / (innerWidth * innerHeight)) / ratio;
  const drawn=ratio*dynamicResolution.scale;
  if(renderer.getPixelRatio()!==drawn)renderer.setPixelRatio(drawn);
};
applyPixelRatio();
// Close views have their own light (near-light.js; ?nearlight=off: the map as it was). Without the shadows option
// the shadows are still there for close views only: every material can take them, but they are drawn (and the
// map's casters handed to the graphics card for them) only while the camera is close; on the open map nothing is.
export const NEAR_LIGHT = { on: !LITE, amount: 0, post: 0, shadow: 0 };
LENS.bloomThreshold = 1.5; // The map's white roads and walls must not glow by day.
const NEAR_SHADOWS_ONLY = QUALITY_BUILD.shadowSize>0 && NEAR_LIGHT.on && !QUALITY.shadows;
renderer.shadowMap.enabled = QUALITY_BUILD.shadowSize>0 && (QUALITY.shadows || NEAR_LIGHT.on); renderer.shadowMap.type = THREE.PCFShadowMap; // filtered (soft-edged) shadows; sun.shadow.radius sets how soft
const CACHE_MAP_SHADOWS = renderer.isWebGPURenderer && renderer.shadowMap.enabled;
if (NEAR_SHADOWS_ONLY || CACHE_MAP_SHADOWS) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
// a gentle film-like curve: bright colours keep their hue instead of washing out to white
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
// The light scene in the miniature art (art.js): no picture pass, so every material grades its own colour right after the
// tone curve — warm shade and light, no colour louder than a painted model's, olive greens, teal water.
if (LITE && ART.mini) {
  // the same film look as the whole scene's picture pass, in each material (cozy-lens.js LITE_FILM_GLSL)
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.library?.addToneMapping(liteToneMapping, THREE.CustomToneMapping);
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
    .replace('vec3 CustomToneMapping( vec3 color ) { return color; }', MINI_GLSL + LITE_FILM_GLSL);
}
document.getElementById('stage').appendChild(renderer.domElement);

export const scene = new THREE.Scene();
installStaticWorldPruning(scene);
scene.fog = new THREE.Fog(0xd8e8f0, 120, 300); // the aerial-perspective haze (see above); colour from the season's sky
export const mapDistanceHaze = ART.model ? .55 : ART.mini ? LITE_HAZE_MAX : HAZE_MAX;
export const mapHaze = createMapHaze({ fog: scene.fog, project: P, world: WORLD,
  distanceMax: mapDistanceHaze, edgeHaze: !ART.mini, mist: ART.model && !!renderer.isWebGPURenderer }); // (the model's low mist, haze-nodes.js MIST: WebGPU only)
if(renderer.isWebGPURenderer) {
  scene.fogNode=Fn(()=>mapHaze(output,positionWorld,positionView.z.negate()))();
}


export const camera = new THREE.PerspectiveCamera(32, 1, .5, mapViewFar(600));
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
sun.castShadow = QUALITY_BUILD.shadowSize>0;
sun.shadow.filterNode = mapSunPCF;
if(renderer.isWebGLRenderer) THREE.ShaderChunk.shadowmap_pars_fragment = stableMapShadowChunk(THREE.ShaderChunk.shadowmap_pars_fragment);
// (8192 on WebGPU alone: there the map is kept between frames; the WebGL fallback stays as it was)
const largestMap = renderer.backend?.device?.limits.maxTextureDimension2D ?? Math.min(4096, renderer.capabilities.maxTextureSize);
{ const size = Math.min(QUALITY_BUILD.shadowSize||1024, PHONE ? 1024 : innerWidth <= 820 || largestMap < 4096 ? 2048 : largestMap < 8192 ? 4096 : 8192); sun.shadow.mapSize.set(size, size); }
Object.assign(sun.shadow.camera, { near: 10, far: 260 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sun.shadow.radius = 3;
scene.add(sun, sun.target);
if (renderer.backend?.isWebGPUBackend && sun.castShadow) {
  sun.shadow.shadowNode = new MapSunShadow(sun);
  installHousePCFBatches(renderer, scene, sun);
  if (new URLSearchParams(location.search).get('sunKeys') !== 'reference') installSunRenderKeys(renderer, scene, sun);
}

// Shadows only cover the area around what you're looking at, so they stay sharp up close
// (the same idea as cascaded shadows in games). The covered size moves in steps and the centre
// snaps to the shadow texel grid, so edges don't shimmer while panning.
let shadowHalf = 0;
const shadowDirection = new THREE.Vector3();
const snappedAnchor = new THREE.Vector3();
let shadowProfile = [], shadowScale = [], pendingScale = [], dynamicShadows = false;
let profileWasChanging = false, trackCasters = true, wasSplit = false, anchorMoves = 0;
const movingCasters = new Map();
export function markMovingCaster(mesh, { preserveVisible = false } = {}) {
  mesh.userData.movingCaster = true;
  if (CACHE_MAP_SHADOWS) {
    movingCasters.set(mesh, preserveVisible);
    mesh.castShadow = false;
    invalidateShadows();
  }
}
const mapShadowMask = () => (sun.shadow.camera.layers.mask & ~1) ? sun.shadow.camera.layers.mask : camera.layers.mask;
const viewFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
const moverMatrix = new THREE.Matrix4(), moverWorld = new THREE.Matrix4();
const moverBounds = new THREE.Sphere(), shadowEnd = new THREE.Vector3();
const lightFrustum = new THREE.Frustum();
const lightProjection = new THREE.Matrix4(), lightView = new THREE.Matrix4();
const lightTarget = new THREE.Vector3(), lightPosition = new THREE.Vector3();
function lightFrustumAt(frustum, anchor, dir) {
  const src = sun.shadow.camera;
  lightPosition.copy(lightTarget.copy(anchor)).addScaledVector(dir, SUN_DIR.length());
  lightView.lookAt(lightPosition, lightTarget, src.up).setPosition(lightPosition).invert();
  frustum.setFromProjectionMatrix(lightProjection.multiplyMatrices(src.projectionMatrix, lightView), src.coordinateSystem, src.reversedDepth);
}
const sphereIsKnown = ({ center, radius }) => radius >= 0 && Number.isFinite(radius) &&
  Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z);
function sphereMayIntersect(frustum, { center, radius }, pad) {
  const limit = -radius - pad;
  for (const plane of frustum.planes) if (plane.distanceToPoint(center) < limit) return false;
  return true;
}
function sweptSphereInView(center, end, limit) {
  for (const p of viewFrustum.planes) {
    // A single endpoint inside the plane suffices. Keep the original NaN rejection.
    const start = p.distanceToPoint(center);
    if (!(Math.max(start, p.distanceToPoint(end)) >= limit)) return false;
  }
  return true;
}
function shadowStretch({ elements: e }) {
  // Bound the largest eigenvalue of AᵀA by its max absolute row sum.
  // Unlike max-axis scale, this still encloses the vertices with parent shear.
  const dot = (a, b) => e[a] * e[b] + e[a + 1] * e[b + 1] + e[a + 2] * e[b + 2];
  const xy = Math.abs(dot(0, 4)), xz = Math.abs(dot(0, 8)), yz = Math.abs(dot(4, 8));
  return Math.sqrt(Math.max(dot(0, 0) + xy + xz, dot(4, 4) + xy + yz, dot(8, 8) + xz + yz));
}
function movingShadowInView(mesh, dir, pad) {
  let root = mesh;
  for (let owner = mesh; owner; owner = owner.parent) {
    if (!owner.visible) return false;
    root = owner;
  }
  if (root !== scene || !(mesh.layers.mask & mapShadowMask())) return false;
  // Colour opacity (including a faded cloud) is not a shadow-depth test.
  if (mesh.material?.visible === false || (Array.isArray(mesh.material) && mesh.material.every(m => m?.visible === false))) return false;
  const count = mesh.isInstancedMesh ? mesh.count : 1;
  if (!count) return false;
  mesh.updateWorldMatrix(true, false);
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  for (let i = 0; i < count; i++) {
    let world = mesh.matrixWorld;
    if (mesh.isInstancedMesh) {
      mesh.getMatrixAt(i, moverMatrix); world = moverWorld.multiplyMatrices(world, moverMatrix);
    }
    const stretch = shadowStretch(world);
    if (stretch === 0 && !mesh.isSkinnedMesh && !mesh.morphTargetInfluences) continue;
    moverBounds.copy(mesh.geometry.boundingSphere);
    moverBounds.center.applyMatrix4(world); moverBounds.radius *= stretch;
    const { center, radius } = moverBounds;
    if (!sphereIsKnown(moverBounds)) return true;
    if (!sphereMayIntersect(lightFrustum, moverBounds, pad)) continue;
    // A shadow can be on screen even when the caster is not. Test the whole swept
    // sphere in the light direction, down past the lowest map surface, with a PCF margin.
    const reach = dir.y > 0 ? Math.min(260, Math.max(0, (center.y + radius - Math.min(SEA, TOP) + 1) / dir.y)) : 260;
    shadowEnd.copy(center).addScaledVector(dir, -reach);
    if (sweptSphereInView(center, shadowEnd, -radius - pad)) return true;
  }
  return false;
}
const popcount8 = n => { let c = 0; for (; n; n &= n - 1) c++; return c; };
function updateMovingShadows(dist, dir, texel) {
  if (movingCasters.size) {
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    // Test the same snapped projection the depth pass will actually draw.
    lightFrustumAt(lightFrustum, snappedAnchor, dir);
  }
  let live = false;
  for (const [mesh, preserveVisible] of movingCasters) {
    // Don't bake frozen silhouettes. Clouds are not traffic; preserve their larger
    // shadows when they can reach the view. Likewise for swans at their actual lake.
    const cast = preserveVisible && (mesh.isInstancedMesh || dist <= 3.8) && movingShadowInView(mesh, dir, 8 * texel + .02);
    if (mesh.castShadow !== cast) { mesh.castShadow = cast; invalidateShadows(); }
    live ||= cast;
  }
  return live;
}
// WebGPU ShadowNode reads the light's flags; the renderer flags are the public policy.
if (CACHE_MAP_SHADOWS) { sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true; }
export function invalidateShadows({ dynamic = false } = {}) {
  if (!CACHE_MAP_SHADOWS) return;
  renderer.shadowMap.needsUpdate = sun.shadow.needsUpdate = true;
  if (dynamic) { dynamicShadows = true; sun.shadow.autoUpdate = true; }
}

function moved(values, previous) {
  if (values.length !== previous.length) return true;
  for (let i = 0; i < values.length; i++) {
    const v = values[i], old = previous[i];
    if (Object.is(v, old)) continue;
    if (typeof v === 'number' && typeof old === 'number' && Math.abs(v - old) <= 1e-9) continue;
    return true;
  }
  return false;
}

function moveShadowAnchor(anchor, dir) {
  sun.target.position.copy(anchor); sun.position.copy(anchor).addScaledVector(dir, SUN_DIR.length());
  shadowDirection.copy(dir);
}

export function updateShadow(dist, { rebuilt = false } = {}) {
  const close = Math.max(CITY_VIEW.strength, CAMERA_INSPECTION_ENABLED ? 1 : 0) * CITY_VIEW.near;
  // Keep the magnified visit's shadow frustum local to the camera target;
  // the ordinary map's wider frustum puts the bridge foreground in shade.
  const want = SWITCH_STATE.inside
    ? THREE.MathUtils.clamp(dist * 1.7, .12, 2.4)
    : Math.max(THREE.MathUtils.clamp(dist * .6, 2.5 - 1.6 * close, 75), NEAR_LIGHT.on ? 2.4 * (1 - THREE.MathUtils.smoothstep(dist, 3.2, 5.5)) : 0);
  // An exact band edge (e.g. distance 12) must not oscillate from float roundoff while panning.
  const half = 9 * Math.pow(1.25, Math.ceil(Math.log(want * (SWITCH_STATE.inside ? 1 : liveShadowDistance()) / 9) / Math.log(1.25) - 1e-12));
  const cam = sun.shadow.camera;
  // Keep the city close-view profile within this frame's terrain-safe near clip.
  // (the tabletop, art.js: from far above the board the near plane moves out with the camera, or the depth cannot tell
  // the plaster from the sea a hair under it)
  const near = ART.model && dist > 120 ? dist * .03 : Math.min(THREE.MathUtils.lerp(THREE.MathUtils.clamp(dist * .08, .03, .5), .012, close), camera.userData.terrainNear ?? .5);
  sun.shadow.normalBias = THREE.MathUtils.lerp(.02, .0025, close);
  sun.shadow.bias = THREE.MathUtils.lerp(-.0006, -.00012, close);
  if (camera.near > near || near - camera.near > near * .1) { camera.near = near; camera.updateProjectionMatrix(); }
  const resized = half !== shadowHalf;
  if (resized) { shadowHalf = half; Object.assign(cam, { left: -half, right: half, top: half, bottom: -half }); cam.updateProjectionMatrix(); }
  const texel = 2 * half / sun.shadow.mapSize.x, t = controls.target, dir = sun.userData.dir || SUN_N;
  const turned = dir.distanceToSquared(shadowDirection) > 1e-18;
  updateNearShadows(dist, texel);
  const alwaysDynamic = SWITCH_STATE.inside || (NEAR_SHADOWS_ONLY && dist < SHADOW_RANGE[1]);
  let changing = false;
  let profileChanged = false;
  if (CACHE_MAP_SHADOWS) {
    const sh = sun.shadow, u = CITY_VIEW_UNIFORMS;
    // The model's sky fill modulates the receiver continuously as the view zooms.
    // Only a change to the light itself can invalidate the stored depth here.
    const strength = ART.model && NEAR_LIGHT.on ? baseShadow : sh.intensity;
    const profile = [half, cam.near, cam.far, sh.bias, sh.normalBias, sh.radius, strength, sh.mapSize.x, sh.mapSize.y,
      S.season, SNOW_LIES.value, SNOW_SLIDE.value, BLOOM.value, ...seasonUniforms.uSeasonWeights.value,
      camera.layers.mask, mapShadowMask(), sun.castShadow,
      u.uCityViewStrength.value, u.uCityHouseScaleY.value, u.uCityTreeScale.value, u.uCityViewProportions.value];
    pendingScale = [houseScale(dist), houseTypify(dist), treeTypify(dist)];
    // Compare against the last depth pass, not the preceding frame: slow zooms must accumulate.
    const scaled = shadowScale.length !== pendingScale.length || pendingScale.some((v, i) =>
      Math.abs(v - shadowScale[i]) > .005 * Math.abs(shadowScale[i]));
    profileChanged = scaled || profile.some((v, i) => !Object.is(v, shadowProfile[i]));
    // A zoom or a moving sun already forces full renders. Don't collect caster
    // snapshots during that run; the first quiet frame rebuilds the snapshot.
    changing = profileChanged || turned;
    shadowProfile = profile;
  }
  snapShadowAnchor(snappedAnchor,t,dir,cam.up,texel,2*half/sun.shadow.mapSize.y);
  // Hold BOTH the light matrix and its map on small pans. Never slide a
  // lookup over stale depth. Keep all light, caster and rebuild invalidations.
  const margin = shadowPanMargin(dist, half, texel, ART.model);
  // The model's margin scales with the light footprint (at most 1/64 of
  // its width). Use it for the same pan on oblique and county views too.
  // Grazing views can see the edge of that footprint, so still track them.
  if (CACHE_MAP_SHADOWS && (ART.model || dist <= 10) && camera.position.y - t.y > dist * (ART.model ? .38 : .42) &&
      !alwaysDynamic && !changing && !resized && !rebuilt && !sun.shadow.needsUpdate &&
      !dynamicShadows && sun.target.position.distanceToSquared(snappedAnchor) <= margin * margin) {
    snappedAnchor.copy(sun.target.position);
  }
  const movingInView = CACHE_MAP_SHADOWS && updateMovingShadows(dist,dir,texel);
  const centreChanged = !sun.target.position.equals(snappedAnchor);
  // (the last eight frames, one bit each: did the light move?)
  anchorMoves = ((anchorMoves << 1) | +(centreChanged || turned)) & 255;
  const node = sun.shadow.shadowNode;
  let split = false;
  if (node instanceof MapSunShadow) {
    node.spotOverlay = false;
    // A pan across a cell already invalidates depth below. Save the new
    // static map on that frame, not a second full pass on the next one.
    // Landmarks that keep resizing as the camera pans (spotmodels.js: they grow with their distance) take the same
    // overlay: one static pass without them, then per change a restore and their own draw, not
    // a whole map's depth each frame. Not where the light itself follows the camera (close, low views move it most
    // frames): the whole map is drawn again there anyway, and a saved copy on top would only add to it.
    const spotsAlone = movingSpots.size && popcount8(anchorMoves) <= 2;
    if ((movingInView || spotsAlone) && !alwaysDynamic && !dynamicShadows && !changing && cloudDepth(renderer, sun.shadow)) {
      // Swans, street views and nonstandard casters keep the full depth pass. (The clouds once drew over the saved map
      // here too; they cast no depth now, their shade is a drifting function: cloud-shade.js, 12-17 redo-sky.)
      let movers = false;
      for (const [mesh, preserve] of movingCasters) if (preserve && mesh.castShadow) movers = true;
      if (spotsAlone && !movers) {
        node.spotOverlay = true; node.overlayScene = scene; node.overlayView = camera;
        node.spotRoots = movingSpots; node.spotsDrawn = spotsDrawn; node.spotLightRect = objectLightRect;
        split = true;
      }
    }
  }
  // A saved static copy is only as old as the last split: entering one draws it afresh.
  if (split && !wasSplit) invalidateShadows();
  wasSplit = split;
  if (!split && movingSpots.size) {
    movingSpots.clear();
    invalidateShadows();
    spotDrawn.clear();
  }
  const dynamic = alwaysDynamic || (movingInView && !split);
  if (CACHE_MAP_SHADOWS) {
    trackCasters = !dynamic && (sun.shadow.autoUpdate || !(changing && profileWasChanging));
    profileWasChanging = changing;
  }
  if (centreChanged || turned) moveShadowAnchor(snappedAnchor, dir);
  if (CACHE_MAP_SHADOWS) {
    if (rebuilt || centreChanged || turned || profileChanged || dynamic || dynamicShadows) invalidateShadows();
    sun.shadow.autoUpdate = dynamic;
    dynamicShadows = false;
  }
}

// Compare the actual depth-pass draw set, not scene.children.length: streaming
// builds may add a nested mesh, reveal a batch or update its instances in place.
// ShadowNode updates the shadow frustum before its recursive scene render.
const CASTER_AUDIT_INTERVAL = 30;
let bakedCasters = null, bakedLayer = null, framesSinceAudit = 0;
const bakedRoadFrustum = new THREE.Frustum();
let bakedRoadMask, bakedRoadPad;
// Road pieces are static in world space. Test the footprint that could still
// be cached, even when updateRoads runs before updateShadow: a new light
// footprint independently dirties the map in the very same frame.
export function roadBoundsMayAffectShadow(bounds, layers) {
  if (!CACHE_MAP_SHADOWS || !((mapShadowMask() | bakedRoadMask) & layers)) return false;
  if (bakedRoadMask === undefined || !bounds || !sphereIsKnown(bounds)) return true;
  return sphereMayIntersect(bakedRoadFrustum, bounds, bakedRoadPad);
}
const changedSpotCasters = new Map(), movingSpots = new Set();
let stillSpotFrames = 0;
// How a landmark changed, when it says (spotShadowChanged's second argument): SPOT_MOVED, it was only moved, turned or
// grown (its matrix); { box }, only what is in that world box changed (an empty box: nothing worth a texel). Without
// one, anything about it may have changed.
export const SPOT_MOVED = Object.freeze({ moved: true });
// Each such landmark's matrix as it was when last drawn into the sun map (the overlay): what its shadow there shows.
const spotDrawn = new Map();
const spotBox = new THREE.Box3(), spotSphere = new THREE.Sphere(), spotWas = new THREE.Vector3(), spotInverse = new THREE.Matrix4();
const shadowTexel = () => 2 * shadowHalf / sun.shadow.mapSize.x;
export const sunShadowTexel = () => CACHE_MAP_SHADOWS ? shadowTexel() : Infinity;
const scaleOf = (m, pick) => { const e = m.elements;
  return pick(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])); };
// The sun map's texels [x0, y0, x1, y1) (rows from the top) a world sphere's shadow can fall in, two texels wider.
function lightRect(centre, radius, out = [Infinity, Infinity, -Infinity, -Infinity]) {
  const cam = sun.shadow.camera, size = sun.shadow.mapSize, v = spotWas.copy(centre).applyMatrix4(cam.matrixWorldInverse);
  const kx = size.x / (cam.right - cam.left), ky = size.y / (cam.top - cam.bottom);
  const x = (v.x - cam.left) * kx, y = (cam.top - v.y) * ky, rx = radius * kx + 2, ry = radius * ky + 2;
  out[0] = Math.min(out[0], x - rx); out[1] = Math.min(out[1], y - ry); out[2] = Math.max(out[2], x + rx); out[3] = Math.max(out[3], y + ry);
  return out;
}
function objectLightRect(o) {
  spotBox.setFromObject(o);
  return spotBox.isEmpty() ? null : (spotBox.getBoundingSphere(spotSphere), lightRect(spotSphere.center, spotSphere.radius));
}
// Where a changed landmark's shadow moved since it was last drawn: 'still' under one texel, else the texels its old
// and new shadow cover, or 'whole' when that is not known.
function spotShift(root, change, rect) {
  if (change?.box) {
    if (change.box.isEmpty()) return 'still';
    change.box.getBoundingSphere(spotSphere); lightRect(spotSphere.center, spotSphere.radius, rect); return rect;
  }
  if (!change?.moved) return 'whole';
  const was = spotDrawn.get(root);
  if (!was) { spotDrawn.set(root, null); return 'whole'; }
  const now = root.matrixWorld, a = now.elements, b = was.elements;
  spotBox.setFromObject(root);
  if (spotBox.isEmpty()) return 'still';
  spotBox.getBoundingSphere(spotSphere);
  const least = scaleOf(now, Math.min);
  if (!(least > 1e-9)) return 'whole';
  // every point of it moved at most: its origin's move, and the change of its axes times how far it reaches from that
  const reach = (spotSphere.center.distanceTo(spotWas.set(a[12], a[13], a[14])) + spotSphere.radius) / least;
  let axes = 0; for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) axes += (a[i] - b[i]) ** 2;
  const shift = Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) + Math.sqrt(axes) * reach;
  if (shift < shadowTexel()) return 'still';
  lightRect(spotSphere.center, spotSphere.radius, rect);
  const centre = spotSphere.center.clone().applyMatrix4(spotInverse.copy(now).invert()).applyMatrix4(was);
  return lightRect(centre, spotSphere.radius * scaleOf(was, Math.max) / least, rect);
}
function spotsDrawn(tops) {
  for (const [root, was] of spotDrawn) if (!tops || tops.has(sceneChild(root)))
    spotDrawn.set(root, (was ?? new THREE.Matrix4()).copy(root.matrixWorld));
}
function sceneChild(o) {
  while (o.parent && o.parent !== scene) o = o.parent;
  return o;
}
// Keep a moving landmark out of the static copy for the entire pan, even
// on frames when its displacement is below the notification threshold.
function updateSpotShadows(mask) {
  const node = sun.shadow.shadowNode, split = !!node?.spotOverlay;
  // Outside a split a changed landmark still joins movingSpots: the next frame's updateShadow then splits it off.
  const canSplit = split || (node instanceof MapSunShadow && !sun.shadow.autoUpdate && !!cloudDepth(renderer, sun.shadow));
  let moving = false, redraw = false, whole = false;
  const rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [root, change] of changedSpotCasters) {
    if (!canSplit && (sun.shadow.needsUpdate || sun.shadow.autoUpdate)) break;
    const top = sceneChild(root);
    if (split && movingSpots.has(top)) {
      // Still on the move (it stays in the overlay), but its shadow is drawn again only if it moved a texel or more.
      moving = true;
      const shift = spotShift(root, change, rect);
      if (shift !== 'still') { redraw = true; whole ||= shift === 'whole'; }
      continue;
    }
    if (!changedSpotInShadow(root, mask)) continue;
    if (canSplit && top.isGroup && top.parent === scene) {
      movingSpots.add(top);
      moving = true;
    }
    invalidateShadows(); // remove the old silhouette before the first overlay
  }
  changedSpotCasters.clear();
  if (split && redraw) {
    node.spotsMoved = true;
    if (whole) node.spotRectFull = true;
    else { const r = node.spotRect ??= [Infinity, Infinity, -Infinity, -Infinity];
      r[0] = Math.min(r[0], rect[0]); r[1] = Math.min(r[1], rect[1]); r[2] = Math.max(r[2], rect[2]); r[3] = Math.max(r[3], rect[3]); }
  }
  if (moving) stillSpotFrames = 0;
  else if (movingSpots.size && ++stillSpotFrames >= CASTER_AUDIT_INTERVAL) {
    movingSpots.clear();
    invalidateShadows(); // return resting landmarks to the static map
    spotDrawn.clear();
  }
}
export function spotShadowChanged(root, change = null) {
  if (!CACHE_MAP_SHADOWS || sun.shadow.autoUpdate || sun.shadow.needsUpdate) return;
  const had = changedSpotCasters.get(root);
  if (had === undefined) changedSpotCasters.set(root, change);
  else if (had?.box && change?.box) changedSpotCasters.set(root, { box: had.box.clone().union(change.box) });
  else if (had !== change) changedSpotCasters.set(root, null);
}
function changedSpotInShadow(root, mask) {
  let visible = true;
  let owner = root;
  for (; owner && owner !== scene; owner = owner.parent) visible &&= owner.visible;
  return changedSpotSubtreeInShadow(root, visible && owner === scene && scene.visible, mask);
}
function changedSpotSubtreeInShadow(o, visible, mask) {
  // A hidden, removed or departing caster can still have depth in the old map.
  if (bakedCasters?.has(o)) return true;
  if (visible && o.castShadow && o.geometry && (o.layers.mask & mask) &&
      (!o.frustumCulled || sun.shadow.getFrustum().intersectsObject(o))) return true;
  for (const child of o.children) if (changedSpotSubtreeInShadow(child, visible && child.visible, mask)) return true;
  return false;
}
function visitShadowCasters(mask, visit) {
  const frustum = sun.shadow.getFrustum();
  scene.traverseVisible(o => {
    if (!o.castShadow || !o.geometry || !(o.layers.mask & mask)) return;
    if (movingSpots.size && movingSpots.has(sceneChild(o))) return;
    if (o.roadDepthPieces) {
      const pieces = o.roadDepthPieces(frustum);
      if (pieces.length) visit(o, [o.material, o.customDepthMaterial, ...pieces]);
    } else if (!o.frustumCulled || (o.isSprite ? frustum.intersectsSprite(o) : frustum.intersectsObject(o))) visit(o);
  });
}
const shadowUniformKeys = ['uFade', 'uRoofSnow', 'uNearEnabled', 'uLowGrow', 'uSnow'];
function casterState(o, state = []) {
  const g = o.geometry;
  state.length = 0;
  state.push(g, g.drawRange.start, g.drawRange.count, g.instanceCount, o.material, o.customDepthMaterial,
    o.count, o.instanceMatrix, o.instanceMatrix?.version, ...o.matrixWorld.elements);
  if (g.hasAttribute('aCityLimit')) state.push(CITY_VIEW.distance);
  if (o.morphTargetInfluences) state.push(...o.morphTargetInfluences);
  state.push(g.index, g.index?.version ?? g.index?.data?.version);
  for (const name in g.attributes) {
    if (!Object.hasOwn(g.attributes, name)) continue;
    const a = g.attributes[name];
    state.push(a, a?.version ?? a?.data?.version);
  }
  const materials = Array.isArray(o.material) ? o.material : null;
  for (let i = 0, n = materials ? materials.length : 1; i < n; i++) {
    const m = materials ? materials[i] : o.material;
    state.push(m?.visible, m?.version, m?.userData.fade?.value, m?.alphaTest,
      m?.map, m?.map?.version, m?.alphaMap, m?.alphaMap?.version);
    // Map materials that deform the depth pass without moving the mesh.
    const u = m?.uniforms;
    if (u) for (const key of shadowUniformKeys) state.push(u[key]?.value);
    // Close forest models sway in the shadow vertex shader.
    if (g.hasAttribute('aSway') && u?.uWind?.value) state.push(u.uWindT?.value, u.uWind.value, u.uWindDir.value.x, u.uWindDir.value.y);
    if (m?.userData.bake && u?.uNearEnabled?.value && u.uViewPos) state.push(...u.uViewPos.value.toArray());
  }
  return state;
}
if (CACHE_MAP_SHADOWS) {
  scene.onBeforeRender = (r, _scene, cam) => {
    if (r !== renderer) return;
    if (cam === sun.shadow.camera) {
      shadowScale = pendingScale;
      bakedRoadFrustum.copy(sun.shadow.getFrustum()); bakedRoadMask = cam.layers.mask;
      bakedRoadPad = 8 * (cam.right - cam.left) / sun.shadow.mapSize.x + .02;
      framesSinceAudit = 0;
      if (!trackCasters || sun.shadow.autoUpdate) { bakedCasters = null; return; }
      bakedLayer = cam.layers.mask;
      bakedCasters = new Map();
      visitShadowCasters(bakedLayer, (o, state) => bakedCasters.set(o, state ?? casterState(o)));
    } else if (cam === camera && !scene.overrideMaterial) {
      const mask = mapShadowMask();
      if (!sun.shadow.needsUpdate && !sun.shadow.autoUpdate && (!bakedCasters || mask !== bakedLayer)) invalidateShadows();
      updateSpotShadows(mask);
      // Streamed geometry invalidates explicitly. Audit other in-place changes (e.g. fades)
      // at a bounded cadence, not during ordinary cache hits.
      if (!sun.shadow.needsUpdate && !sun.shadow.autoUpdate && ++framesSinceAudit >= CASTER_AUDIT_INTERVAL) {
        framesSinceAudit = 0;
        let count = 0, dirty = false;
        // Audit reads one candidate at a time. Only the depth pass retains
        // snapshots; never reuse this temporary array for bakedCasters.
        const candidate = [];
        visitShadowCasters(mask, (o, state) => {
          count++;
          if (!dirty) { const old = bakedCasters.get(o); dirty = !old || moved(state ?? casterState(o, candidate), old); }
        });
        if (dirty || count !== bakedCasters.size) invalidateShadows();
      }
    }
  };
  scene.onAfterRender = (r, _scene, cam) => {
    if (r === renderer && cam === camera && !sun.shadow.autoUpdate) renderer.shadowMap.needsUpdate = sun.shadow.needsUpdate;
  };
}

// Keep the same sun (or moon) and sky fill at every zoom. Only local shadow detail and the near post pass fade in.
const SHADOW_RANGE = [4.5, 6.5];
const fadeOut = (x, a, b) => 1 - THREE.MathUtils.smoothstep(x, a, b);
// daytime.js updates the baseline shadow strength when time changes. Don't compound our multiplier each frame.
let baseShadow = sun.shadow.intensity, shownShadow = NaN;
function updateNearShadows(dist, texel) {
  // The tabletop keeps its shadow detail and picture pass at every distance, but fades shadows far above the board.
  const farOut = ART.model ? 1 - THREE.MathUtils.smoothstep(dist, 160*liveShadowDistance(), 320*liveShadowDistance()) : 1;
  const skyFill = ART.model ? 1 - (.045+.12*THREE.MathUtils.smoothstep(dist,3,21)) *
    (1-THREE.MathUtils.smoothstep(dist,22,38)) * (1-seasonUniforms.uSeasonWeights.value[3]) : 1;
  if (ART.model) dist = 0;
  const k = Number(NEAR_LIGHT.on && ART.model);
  NEAR_LIGHT.amount = NEAR_LIGHT.post = k;
  const s = NEAR_SHADOWS_ONLY ? fadeOut(dist, SHADOW_RANGE[0]*liveShadowDistance(), SHADOW_RANGE[1]*liveShadowDistance()) : 1;
  if (NEAR_SHADOWS_ONLY && s > 0) renderer.shadowMap.needsUpdate = true;
  if (!NEAR_LIGHT.on) return;
  if (sun.shadow.intensity !== shownShadow) baseShadow = sun.shadow.intensity;
  // (the model, 12-09 b4-shadow: no tenth of the sun left in the shadow; its shade is the warm sky and bounce alone, art.js MODEL_LIGHT)
  sun.shadow.intensity = shownShadow = baseShadow * s * (1 - (ART.model ? 0 : .1) * k) * farOut * skyFill;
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

export const LIVE_PACING = !globalThis.NIIGATA_SCENE_RECIPE && !['clean', 'perf'].some(key => new URLSearchParams(location.search).has(key));
let held=false;
// Idle rendering intentionally skips frames; those gaps are not GPU pressure.
export function holdResolutionPace() { held=true; }
// The normal feedback window is longer than many drags. Cap the scene, not
// DOM labels or pointer coordinates, as soon as the view starts moving.
export function updateMotionResolution(now, moved) {
  if (!LARGE_AUTO_MAP || !LIVE_PACING || automaticQualityPending()) return;
  const limit = liveDynamicRes() && !held ? motionLimit : 1;
  if (dynamicResolution.motion(now, moved, limit)) applyPixelRatio();
}
const DYNAMIC_FROM = 6000; // (the first seconds are slow for the builds still coming in, not for the pixels)
let dynamicStart=null;
// Tools, ?clean and ?perf keep the resolution they asked for; so does the one-time calibration while it measures.
function adaptDynamicResolution(now,paused) {
  if(!LIVE_PACING||automaticQualityPending())return false;
  dynamicStart??=now;
  const want=liveDynamicRes(),cap=liveFrameCap();
  return dynamicResolution.sample(now,want&&cap?Math.min(want,cap):want,paused||now-dynamicStart<DYNAMIC_FROM);
}
export function adaptResolution(now) {
  if(advanceAutomaticQuality(now,held||document.hidden,graphicsGPUHint(renderer)))applyPixelRatio();
  if(adaptDynamicResolution(now,held||document.hidden))applyPixelRatio();
  held=false;
}
export function resize() {
  applyPixelRatio();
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
// Tabletop art keeps the lens at every distance. The light miniature only uses it in a low view.
export function updateMapLens(dist) {
  // (a software renderer goes without the low view's lens: it is the whole map drawn again through four more passes)
  LENS.amount = LITE ? (ART.mini && !SOFTWARE_GRAPHICS ? lowView() : 0) : Number(ART.model);
  LENS.focus = Math.max(.05, dist);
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
