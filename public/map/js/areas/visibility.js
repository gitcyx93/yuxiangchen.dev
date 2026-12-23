// Area details use distance to their own fixed footprint, independent of the
// orbit target and of neighbouring packs. Distances are map units.
import { areaLandmarkGrow, SPOT_GROW_MAX } from '../scale-law.js';
import { AREA_FAR } from '../show-law.js';

const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};

// (a place anchored on its own spot is its own `area`, and there `near` is its close-up form, not a distance)
export const areaNearDistance = (area, minimumDistance = 9) =>
  Math.max(minimumDistance, typeof area.near === 'number' ? area.near : minimumDistance);

export function areaDistance(area, camera) {
  return Math.max(0, Math.hypot(camera.x - area.x, camera.y - area.y, camera.z - area.z) - area.radius);
}

export function areaProgress(area, distance, minimumDistance = 9) {
  const near = areaNearDistance(area, minimumDistance), far = Math.max(near + .001, area.far ?? AREA_FAR);
  return 1 - smooth(distance, near, far);
}

export function areaRingOpacity(progress, index, count) {
  const at = .25 + .6 * index / Math.max(1, count - 1);
  return smooth(progress, at - .08, at + .08);
}

// The landmark reaches its area footprint at the same reachable near distance.
// Its projected size still increases continuously as the camera comes closer.
export function areaLandmarkScale(distance, area, baseScale, pk = 1, minimumDistance = 9) {
  const native = (area.levels?.realUnit ?? area.unit) * pk;
  const near = areaNearDistance(area, minimumDistance);
  return clamp(native * areaLandmarkGrow(distance, near), native, Math.max(native, baseScale * SPOT_GROW_MAX));
}
