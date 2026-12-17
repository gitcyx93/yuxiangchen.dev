import { CITY_VIEW } from './city-view.js';
import { HOUSE_SIZE, MODEL_FORMS, PIXELS, WITHIN } from './show-law.js';

// Mirror the mark test in fadeNodes before submitting the tile. Use the nearest
// possible foot, not the tile centre: a low roof and its walls must agree.
export function houseMark(mesh, view = CITY_VIEW) {
  if (!mesh.isInstancedMesh || !mesh.count) return;
  const u = mesh.userData, detail = mesh.geometry.attributes.aCityDetailHeight;
  const icon = u.tier === 'always' && u.cityViewRole === 'house' && u.midSide !== 1 && u.nearSwap !== 'fine';
  if (!icon && !detail && !u.villageHeight) return;
  const a = mesh.instanceMatrix.array, p = mesh.position;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  let height = icon ? HOUSE_SIZE : 0;
  for (let i = 0; i < mesh.count; i++) {
    const j = 16 * i, x = a[j + 12] + p.x, y = a[j + 13] + p.y, z = a[j + 14] + p.z;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    if (detail) height = Math.max(height, detail.getX(i));
    if (u.villageHeight) height = Math.max(height, u.villageHeight * a[j + 5]);
  }
  // Windows fade in from 6px. Small village icons below 2.5px have less
  // than 16% coverage. Keep blocks and towers from the first mark.
  const small = u.midSide === -1 || u.villageHeight;
  const threshold = detail ? 6 : PIXELS.mark[0] + (small ? .5 : 0);
  const nearest = () => {
    const f = view.forward, eye = view.cameraPosition;
    return ((f[0] < 0 ? x1 : x0) - eye[0]) * f[0] + ((f[1] < 0 ? y1 : y0) - eye[1]) * f[1] + ((f[2] < 0 ? z1 : z0) - eye[2]) * f[2];
  };
  // Frontage details follow their own law in every view, not only the overview (far-layers.js): fadeNodes keeps
  // a detail only from 6 px (CITY_VIEW_DETAIL, smoothstep(6, 16, px)), so when even the tallest at the nearest
  // corner is under that, every fragment in the picture and in the sun's map is discarded. Leave both draws out.
  if (detail) {
    const mark = () => height * view.pixelScale >= threshold * nearest();
    mark.everyView = true;
    return mark;
  }
  return () => {
    // Restore the full near scene gradually, before the two model forms swap.
    if (view.distance <= MODEL_FORMS.plainBeyond) return true;
    const weight = Math.min(1, (view.distance - MODEL_FORMS.plainBeyond) / (WITHIN.houses - MODEL_FORMS.plainBeyond));
    return height * view.pixelScale >= threshold * nearest() * weight;
  };
}
