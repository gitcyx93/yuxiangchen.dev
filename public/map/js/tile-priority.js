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
  // Match Vector3.applyMatrix4 in two stages, without allocating or sharing scratch vectors.
  const { x, y, z } = sphere.center, e = view.worldToView.elements;
  const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
  const cx = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
  const cy = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
  const cz = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
  const radius = sphere.radius * view.scale, depth = -cz, nearestDepth = depth - radius;
  if (nearestDepth <= view.near) return distance * 1e-6;
  const denominator = view.orthographic ? 1 : Math.max(1e-6, nearestDepth);
  if (objectRadius !== null && minPixels > 0) {
    // Bound perspective magnification across the whole tile, including off-axis objects.
    const magnification = view.orthographic ? 1 : Math.hypot(1,
      (Math.abs(cx) + radius) / denominator, (Math.abs(cy) + radius) / denominator);
    if (2 * objectRadius * view.scale * view.focal * magnification / denominator < minPixels) return Infinity;
  }
  const p = view.projection.elements;
  const pw = 1 / (p[3] * cx + p[7] * cy + p[11] * cz + p[15]);
  const ndcX = (p[0] * cx + p[4] * cy + p[8] * cz + p[12]) * pw;
  const ndcY = (p[1] * cx + p[5] * cy + p[9] * cz + p[13]) * pw;
  const rx = radius * Math.abs(p[0]) / denominator, ry = radius * Math.abs(p[5]) / denominator;
  const dx = Math.max(0, Math.abs(ndcX) - rx), dy = Math.max(0, Math.abs(ndcY) - ry);
  const coverage = Math.max(1e-9, Math.min(2, 2 * rx) * Math.min(2, 2 * ry));
  return (1 + dx * dx + dy * dy) / coverage + distance * 1e-6;
}
