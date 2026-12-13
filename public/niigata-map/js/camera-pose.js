// Saved and scripted poses share the same small, renderer-independent contract.
export const MODEL_CAMERA_DISTANCE = 1400;
export const CAMERA_ZOOM_OVERSHOOT = .15;
// Preserve the map's elastic zoom and four-decimal share-link rounding as well as its settled view.
export const CAMERA_POSE_LIMITS = Object.freeze({ minDistance: .001,
  maxDistance: MODEL_CAMERA_DISTANCE * (1 + CAMERA_ZOOM_OVERSHOOT) + .0002,
  coordinate: 10000, minFov: 5, maxFov: 120 });
export const FREE_CAMERA_LIMITS = Object.freeze({
  minDistance: .15, maxDistance: 240, minPolarAngle: .01, maxPolarAngle: Math.PI - .01, clearance: .02
});

export function normalizeCameraPose(value, fallbackFov = 32) {
  if (!value || typeof value !== 'object') return null;
  const vector = a => Array.isArray(a) && a.length === 3 && a.every(n => Number.isFinite(n) && Math.abs(n) <= CAMERA_POSE_LIMITS.coordinate);
  if (!vector(value.position) || !vector(value.target)) return null;
  const distance = Math.hypot(...value.position.map((n, i) => n - value.target[i]));
  const fov = value.fov ?? fallbackFov;
  if (!Number.isFinite(distance) || distance < CAMERA_POSE_LIMITS.minDistance || distance > CAMERA_POSE_LIMITS.maxDistance ||
      !Number.isFinite(fov) || fov < CAMERA_POSE_LIMITS.minFov || fov > CAMERA_POSE_LIMITS.maxFov) return null;
  return { position: [...value.position], target: [...value.target], fov };
}
