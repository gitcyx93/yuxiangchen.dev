import { Frustum, Matrix4, Vector3 } from 'three';

export function createBuildView(camera, { viewportHeight = 1080 } = {}) {
  camera.updateProjectionMatrix?.();
  camera.updateWorldMatrix(true, false);
  const worldToView = camera.matrixWorldInverse.clone(), projection = camera.projectionMatrix.clone();
  return {
    worldToView, projection,
    frustum: new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(projection, worldToView), camera.coordinateSystem, camera.reversedDepth),
    position: new Vector3().setFromMatrixPosition(camera.matrixWorld),
    focal: Math.abs(projection.elements[5]) * viewportHeight / 2,
    near: camera.near ?? 0,
    orthographic: !!camera.isOrthographicCamera,
    scale: worldToView.getMaxScaleOnAxis(),
  };
}

export function tilePriority(view, sphere, { maxDistance = Infinity, minPixels = 0, objectRadius = null } = {}) {
  if (sphere.radius < 0 || !view.frustum.intersectsSphere(sphere)) return Infinity;
  const distance = Math.max(0, view.position.distanceTo(sphere.center) - sphere.radius);
  if (distance > maxDistance) return Infinity;
  const center = sphere.center.clone().applyMatrix4(view.worldToView);
  const radius = sphere.radius * view.scale, depth = -center.z, nearestDepth = depth - radius;
  if (nearestDepth <= view.near) return distance * 1e-6;
  const denominator = view.orthographic ? 1 : Math.max(1e-6, nearestDepth);
  // Bound perspective magnification across the whole tile, including off-axis objects.
  const magnification = view.orthographic ? 1 : Math.hypot(1,
    (Math.abs(center.x) + radius) / denominator, (Math.abs(center.y) + radius) / denominator);
  if (objectRadius !== null && minPixels > 0 &&
    2 * objectRadius * view.scale * view.focal * magnification / denominator < minPixels) return Infinity;
  const ndc = center.applyMatrix4(view.projection), p = view.projection.elements;
  const rx = radius * Math.abs(p[0]) / denominator, ry = radius * Math.abs(p[5]) / denominator;
  const dx = Math.max(0, Math.abs(ndc.x) - rx), dy = Math.max(0, Math.abs(ndc.y) - ry);
  const coverage = Math.max(1e-9, Math.min(2, 2 * rx) * Math.min(2, 2 * ry));
  return (1 + dx * dx + dy * dy) / coverage + distance * 1e-6;
}
