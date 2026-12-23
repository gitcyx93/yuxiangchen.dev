// Shared, serializable review conditions. Public pose arguments retain look()'s
// existing units: longitude/latitude and bearing in degrees; tilt in radians.
// The browser, scenario runner and fixed-frame tools all use this one catalogue.
import { CAMERA_POSE_LIMITS } from './camera-pose.js';
const degrees = radians => radians * 180 / Math.PI;
const view = (id, label, pose, extra = {}) => Object.freeze({ id, label, pose: Object.freeze(pose), ...extra });
export const SCENE_VIEWS = Object.freeze([
  view('home', 'view.home', [138.9, 37.55, 85, .6, degrees(-.5)], { tour: true }),
  view('far', 'view.home', [138.9, 37.55, 85, .42, degrees(-.85)], { frame: true }),
  view('region', 'view.region', [139.0, 37.8, 60, .8, degrees(-.6)], { tour: true, frame: true }),
  view('niigata-yahiko', 'view.niigata-yahiko', [138.95, 37.8, 25, 1, degrees(-.5)], { frame: true }),
  view('yahiko', 'view.yahiko', [138.84, 37.71, 12, 1.05, degrees(-.4)], { tour: true, frame: true }),
  view('niigata', 'view.niigata', [139.05, 37.91, 9, 1.1, degrees(.3)], { tour: true, frame: true, aliases: ['niigata-city'] }),
  view('sado', 'view.sado', [138.4, 38.05, 30, .9, degrees(.5)], { tour: true, frame: true })
]);
export const SCENE_SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
export const DEFAULT_SCENE_RECIPE = Object.freeze({ format: 1, view: 'region', season: 'autumn', palette: 'birdseye',
  paint: 1, time: 0, seed: 12345, viewport: Object.freeze([1280, 800]), pixelRatio: 1.5 });

export function sceneView(id) {
  const found = SCENE_VIEWS.find(v => v.id === id || v.aliases?.includes(id));
  if (!found) throw new RangeError(`Unknown scene view: ${id}`);
  return found;
}

export function normalizePose(pose) {
  if (!Array.isArray(pose) || pose.length < 3 || pose.length > 5) throw new TypeError('A pose needs lon, lat, distance, tilt, bearing');
  const [lon, lat, distance, tilt = .9, bearing = 0] = pose;
  if (![lon, lat, distance, tilt, bearing].every(Number.isFinite) || Math.abs(lon) > 180 || Math.abs(lat) > 90 ||
      distance < CAMERA_POSE_LIMITS.minDistance || distance > CAMERA_POSE_LIMITS.maxDistance || tilt <= 0 || tilt >= Math.PI) throw new RangeError('Invalid scene pose');
  return [lon, lat, distance, tilt, bearing];
}

// Three.Spherical's convention, expressed as arrays so it can also be unit tested
// without importing a renderer. The shared height sampler controls the target.
export function poseVectors(pose, { project, heightAt = () => 0, surface = 0, minDistance = 0, maxDistance = Infinity }) {
  const [lon, lat, requested, tilt, bearing] = normalizePose(pose);
  const [x, z] = project(lon, lat), y = surface + heightAt(x, z);
  const distance = Math.max(minDistance, Math.min(maxDistance, requested)), theta = bearing * Math.PI / 180;
  const horizontal = Math.sin(tilt) * distance;
  return { target: [x, y, z], position: [x + horizontal * Math.sin(theta), y + Math.cos(tilt) * distance, z + horizontal * Math.cos(theta)] };
}

export function makeSceneRecipe(input = {}) {
  if (!input || typeof input !== 'object' || (input.format != null && input.format !== 1)) throw new TypeError('Unsupported scene recipe');
  const r = { ...DEFAULT_SCENE_RECIPE, ...input };
  const selected = r.view == null ? null : sceneView(r.view);
  const pose = normalizePose(input.pose || selected?.pose);
  if (!SCENE_SEASONS.includes(r.season) || typeof r.palette !== 'string' || !r.palette.length || r.palette.length > 80 ||
      !Number.isFinite(r.paint) || r.paint < 0 || r.paint > 1 ||
      (r.time !== null && (!Number.isFinite(r.time) || r.time < 0)) ||
      (r.seed !== null && (!Number.isSafeInteger(r.seed) || r.seed < 0 || r.seed > 0xffffffff)) ||
      !Array.isArray(r.viewport) || r.viewport.length !== 2 || !r.viewport.every(v => Number.isInteger(v) && v > 0 && v <= 8192) ||
      !Number.isFinite(r.pixelRatio) || r.pixelRatio <= 0 || r.pixelRatio > 4) throw new RangeError('Invalid scene recipe conditions');
  const effects = Object.fromEntries(Object.entries(r.effects || {}).filter(([id, value]) =>
    /^[a-zA-Z][\w-]{0,63}$/.test(id) && (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) ||
      (typeof value === 'string' && value.length <= 100))));
  return { format: 1, view: selected?.id || null, pose, season: r.season, palette: r.palette, paint: r.paint,
    time: r.time, seed: r.seed, viewport: [...r.viewport], pixelRatio: r.pixelRatio, effects };
}
