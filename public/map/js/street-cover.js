import * as THREE from 'three';

const near = new THREE.Vector3(), far = new THREE.Vector3(), footprint = new THREE.Box3();

// All frustum rays must cross one continuous, opaque heightfield in front of the
// camera's far plane. Their part before intersection must stay inside its inner
// bounds (so an apron can't erase it) and clear of the garden cutout. A viewport
// corner suffices for the extrema on the near plane and the lower horizontal
// plane: their footprints are convex quadrilaterals. Fall back at the horizon,
// borders and seams, not merely when the place under the crosshair is outside.
export function streetCoversView(camera, toStreet, { core, cutout }, left = -1, bottomY = -1, right = 1, topY = 1) {
  footprint.makeEmpty();
  const bottom = core.min.y - .1, top = core.max.y + .1;
  for (const x of [left, right]) for (const y of [bottomY, topY]) {
    near.set(x, y, -1).unproject(camera).applyMatrix4(toStreet);
    far.set(x, y, 1).unproject(camera).applyMatrix4(toStreet);
    if (!(near.y > top && far.y < bottom)) return false;
    footprint.expandByPoint(near);
    footprint.expandByPoint(near.lerp(far, (near.y - bottom) / (near.y - far.y)));
  }
  const { min, max } = footprint;
  if (!(min.x > core.min.x + 2 && max.x < core.max.x - 2 && min.z > core.min.z + 2 && max.z < core.max.z - 2)) return false;
  return !cutout || min.x > cutout.max.x || max.x < cutout.min.x || min.z > cutout.max.z || max.z < cutout.min.z;
}

// One rectangle avoids resubmitting map geometry for every uncovered tile.
// Includes all tiles with any uncertainty (outside core, horizon, or garden seam).
export function streetMapWindow(camera, toStreet, ground, width, height, output) {
  const cols = 12, rows = 8;
  let x0 = cols, y0 = rows, x1 = 0, y1 = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (streetCoversView(camera, toStreet, ground, x * 2 / cols - 1, y * 2 / rows - 1, (x + 1) * 2 / cols - 1, (y + 1) * 2 / rows - 1)) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (x0 > x1 || y0 > y1) return output.set(0, 0, 0, 0);
  const l = Math.max(0, Math.floor(x0 * width / cols) - 1), b = Math.max(0, Math.floor(y0 * height / rows) - 1);
  return output.set(l, b, Math.min(width, Math.ceil(x1 * width / cols) + 1) - l, Math.min(height, Math.ceil(y1 * height / rows) + 1) - b);
}
