// A shared visual profile for the Niigata camera trial. Positions stay in the
// existing world; viewing distance and inclination only change presentation.
import { PLACE_HOLES } from './show-law.js';
import { closeViewProportions, closeViewWeight } from './scale-law.js';

const query = new URLSearchParams(globalThis.location?.search || '');
export const CITY_VIEW_ENABLED = query.get('cityview') !== '0' && query.get('city') !== '0';
export const CAMERA_INSPECTION_ENABLED = query.has('dev') || query.get('review') === 'city';
export const CITY_VIEW_TUNING = { proportions: true };
export const CITY_VIEW_REGION = Object.freeze({ x: 9.60, z: -11.96, radiusX: 1.65, radiusZ: 1.35, feather: .8 });
export const CITY_VIEW_CLOSEST = 1.35;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = (n, fallback) => Number.isFinite(n) ? n : fallback;
const smooth = (n, lo, hi) => { const t = clamp((n - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
const nearWeight = closeViewWeight;

// The same static falloff is used by camera limits and object adapters.
export function cityViewWeight(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const r = CITY_VIEW_REGION;
  return 1 - smooth(Math.hypot((x - r.x) / r.radiusX, (z - r.z) / r.radiusZ), 1, 1 + r.feather);
}

// How far a thing takes on the close-view proportions depends on where it stands,
// never on where the camera happens to be looking.
export const cityProportionWeight = (x, z) => CITY_VIEW_ENABLED ? cityViewWeight(x, z) : 0;

const focalLength = (height, fov) => height / (2 * Math.tan(fov * Math.PI / 360));
export const CITY_VIEW = {
  distance: 85, polarAngle: .72, pitch: Math.PI / 2 - .72,
  targetX: 0, targetZ: 0, localWeight: 0, strength: 0,
  near: 0, oblique: 0, overview: 1, neighborhood: 0, sightseeing: 0,
  houseScaleY: 1, treeScale: 1, landmarkScale: 1,
  pixelScale: focalLength(800, 32), cameraPosition: [0, 0, 0], forward: [0, 0, -1]
};
export const CITY_VIEW_UNIFORMS = {
  uCityViewStrength: { value: 0 }, uCityHouseScaleY: { value: 1 },
  uCityTreeScale: { value: 1 }, uCityViewPixelScale: { value: CITY_VIEW.pixelScale }, uHouseTypify: { value: 1 }, uPlaceHoles: { value: new Float32Array(PLACE_HOLES * 3) },
  uCityViewCameraPosition: { value: CITY_VIEW.cameraPosition }, uCityViewForward: { value: CITY_VIEW.forward },
  uCityViewProportions: { value: 0 },
  // a close-up scene built for its place (saito-scene.js) clears the map's own small things where it stands: x, z, radius
  // (0: none), w unused. Inside the circle the map's grass, stones, street things (fade.js, all but SCENE_OWN) and trees
  // (tree-lod.js treeShown, all but those whose tone is 100 or more: the scene's own) are not drawn
  uSceneClear: { value: [0, 0, 0, 0] },
  // … and only on its side of a line: nx, nz, d (cleared where x·nx + z·nz ≤ d; 0, 0, 0: everywhere in the circle)
  uSceneEdge: { value: [0, 0, 0] }
};

function vectorComponents(value) {
  const xyz = value && (value.x === undefined ? value : [value.x, value.y, value.z]);
  return xyz?.length === 3 && Number.isFinite(xyz[0]) && Number.isFinite(xyz[1]) && Number.isFinite(xyz[2]) ? xyz : null;
}

export function updateCityView({ distance, polarAngle, targetX, targetZ, viewportHeight, fov, cameraPosition, cameraTarget } = {}) {
  const v = CITY_VIEW;
  v.distance = Math.max(.05, finite(distance, v.distance));
  v.polarAngle = clamp(finite(polarAngle, v.polarAngle), 0, Math.PI / 2);
  v.pitch = Math.PI / 2 - v.polarAngle;
  v.targetX = finite(targetX, v.targetX); v.targetZ = finite(targetZ, v.targetZ);
  v.localWeight = CITY_VIEW_ENABLED ? cityViewWeight(v.targetX, v.targetZ) : 0;
  v.strength = v.localWeight;
  v.near = nearWeight(v.distance);
  v.oblique = smooth(v.polarAngle, .55, 1.43);
  const wide = smooth(Math.log(v.distance), Math.log(7), Math.log(22));
  const plan = 1 - smooth(v.polarAngle, .45, 1.1);
  v.overview = 1 - (1 - wide) * (1 - .55 * plan);
  v.sightseeing = (1 - v.overview) * v.near * v.oblique;
  v.neighborhood = 1 - v.overview;

  // Bounded curves settle into a stable close view. A roof, a tree and a
  // landmark all read the same profile, with their own modest exaggeration.
  const amount = CITY_VIEW_TUNING.proportions ? 1 : 0;
  Object.assign(v, closeViewProportions(v.near * amount));
  v.pixelScale = focalLength(Math.max(1, finite(viewportHeight, 800)), clamp(finite(fov, 32), 10, 120));
  const position = vectorComponents(cameraPosition), target = vectorComponents(cameraTarget);
  if (position) for (let i = 0; i < 3; i++) v.cameraPosition[i] = position[i];
  if (position && target) {
    const dx = target[0] - position[0], dy = target[1] - position[1], dz = target[2] - position[2], length = Math.hypot(dx, dy, dz);
    if (length > 1e-6) { v.forward[0] = dx / length; v.forward[1] = dy / length; v.forward[2] = dz / length; }
  }
  CITY_VIEW_UNIFORMS.uCityViewStrength.value = CITY_VIEW_ENABLED ? 1 : 0;
  CITY_VIEW_UNIFORMS.uCityHouseScaleY.value = v.houseScaleY;
  CITY_VIEW_UNIFORMS.uCityTreeScale.value = v.treeScale;
  CITY_VIEW_UNIFORMS.uCityViewPixelScale.value = v.pixelScale;
  // Legacy distance-shrinking trees ease into this common close-view scale.
  CITY_VIEW_UNIFORMS.uCityViewProportions.value = amount * v.near;
  return v;
}

// Depth can come from each object's camera-space centre; CSS pixels keep the
// detail threshold independent of display pixel ratio.
export function projectedCityPixels(size, depth = CITY_VIEW.distance) {
  if (!Number.isFinite(size) || size <= 0 || !Number.isFinite(depth) || depth <= 0) return 0;
  return size * CITY_VIEW.pixelScale / Math.max(.01, depth);
}

export function cityViewZoomFloor(x, z, baseFloor = 9) {
  if (CAMERA_INSPECTION_ENABLED) return Math.min(baseFloor, CITY_VIEW_CLOSEST);
  const w = CITY_VIEW_ENABLED ? cityViewWeight(x, z) : 0;
  return Math.min(baseFloor, baseFloor + (CITY_VIEW_CLOSEST - baseFloor) * w);
}
const cameraViewWeight = (x, z) => CAMERA_INSPECTION_ENABLED ? 1 : CITY_VIEW_ENABLED ? cityViewWeight(x, z) : 0;
export function cityViewPitchOffset(distance, x, z) {
  return .11 * nearWeight(distance) * cameraViewWeight(x, z);
}
export function cityViewMaxTilt(distance, x, z, baseTilt) {
  const w = nearWeight(distance) * cameraViewWeight(x, z);
  return baseTilt + (1.48 - baseTilt) * w;
}
export function cityViewClearance(distance, x, z, baseClearance) {
  const w = nearWeight(distance) * cameraViewWeight(x, z);
  return baseClearance + (Math.min(baseClearance, .055) - baseClearance) * w;
}

// Inspection changes the camera's range and inclination around its current target.
export const VIEW_INSPECTION_PROFILES = Object.freeze({
  overview: Object.freeze({ distance: 13, polarAngle: .38 }),
  neighborhood: Object.freeze({ distance: 4.4, polarAngle: 1.02 }),
  sightseeing: Object.freeze({ distance: 1.65, polarAngle: 1.47 })
});
