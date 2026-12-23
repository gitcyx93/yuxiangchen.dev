import { Box3, Vector3, Vector4, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';

const bounds = new Box3();
const clip = new Vector4();
const corners = Array.from({ length: 8 }, () => new Vector3());
const MARGIN = .02;

// The frustum clipped by two horizontal planes is convex. Its vertices are
// surviving frustum corners and the intersections of its 12 edges with the
// planes. X/Z extrema occur at those vertices, not necessarily on the ground.
export function plateFullyDiscarded(camera, mesh, west, east, north, south, band) {
  const system = camera.coordinateSystem;
  if (camera.isArrayCamera || camera.reversedDepth || !(camera.isPerspectiveCamera || camera.isOrthographicCamera) ||
      (system !== WebGPUCoordinateSystem && system !== WebGLCoordinateSystem)) return false;
  const box = bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
  const low = box.min.y - MARGIN, high = box.max.y + MARGIN;
  if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) return false;
  west += band + MARGIN; north += band + MARGIN;
  east -= band + MARGIN; south -= band + MARGIN;
  let hits = 0;
  for (let i = 0; i < 8; i++) {
    clip.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : system === WebGPUCoordinateSystem ? 0 : -1, 1)
      .applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld);
    if (!(clip.w > 0)) return false;
    const { x, y, z } = corners[i].set(clip.x / clip.w, clip.y / clip.w, clip.z / clip.w);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    if (y >= low && y <= high) {
      if (!(x > west && x < east && z > north && z < south)) return false;
      hits++;
    }
  }
  for (let i = 0; i < 8; i++) for (let bit = 1; bit <= 4; bit <<= 1) {
    if (i & bit) continue;
    const a = corners[i], b = corners[i | bit];
    for (let side = 0; side < 2; side++) {
      const y = side === 0 ? low : high;
      if ((a.y < y && b.y > y) || (b.y < y && a.y > y)) {
        const t = (y - a.y) / (b.y - a.y);
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (!(x > west && x < east && z > north && z < south)) return false;
        hits++;
      }
    }
  }
  return hits > 0;
}

export function installPlateCull(scene, mapRenderer, material, rectangle, band) {
  const entries = [];
  let cameraLayers = null;
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  scene.onBeforeRender = function(renderer, drawnScene, camera, target) {
    before.call(this, renderer, drawnScene, camera, target);
    cameraLayers = null;
    if (renderer !== mapRenderer || !renderer.backend?.isWebGPUBackend || renderer.xr?.isPresenting ||
        drawnScene !== scene || scene.overrideMaterial) return;
    cameraLayers = camera.layers;
    for (const entry of entries) {
      const { mesh } = entry;
      entry.cull = mesh.material === material && !mesh.castShadow &&
        plateFullyDiscarded(camera, mesh, rectangle[0], rectangle[1], rectangle[2], rectangle[3], band);
    }
  };
  scene.onAfterRender = function(renderer, drawnScene, camera, target) {
    cameraLayers = null;
    after.call(this, renderer, drawnScene, camera, target);
  };
  return mesh => {
    mesh.geometry.computeBoundingBox();
    const entry = { mesh, cull: false };
    entries.push(entry);
    // Exclude the draw at render-list construction without changing visibility
    // or masks (a nested shadow/override pass remains free to test its own layers).
    const test = mesh.layers.test;
    mesh.layers.test = function(layers) {
      return !(layers === cameraLayers && entry.cull && !scene.overrideMaterial) && test.call(this, layers);
    };
  };
}
