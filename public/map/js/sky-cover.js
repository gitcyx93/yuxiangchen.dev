// Whether the sky shell around the camera (sky-dome.js, the stars) can show at all in this view. The shell lies at
// .85 of the far plane; the model's room has a floor under the play table (tabletop.js, 40 km square, opaque), so
// whenever every ray of the view reaches that floor before the shell, everything the shell would paint lies behind it
// and fails the depth test. That is the open map and every view that does not look up across the horizon: the
// shell then is not drawn at all (it rasterised the whole screen twice, sky and close-view backdrop, for no pixel).
// The rays that bound the view are its four corners: the rays that meet a convex floor nearer than a given distance
// form a convex set, so if the four corners are in it, every ray between them is too. When the floor is missing,
// hidden or see-through, or anything is unusual about the camera, the shell is drawn as before.
import { Box3, Vector3, Vector4 } from 'three';

const FLOOR_MIN = 10000;  // (the floor's side; nothing else in the room is that wide)
const SHELL_NEAR = .97;   // (the shell's flat faces sit a little inside its radius: 48×24 segments, under 1%)
const EDGE = 1.04;        // (a little wider than the view, for the camera's last-moment nudges)
let floor = null, room = null;
const box = new Box3(), eye = new Vector3(), ray = new Vector3(), clip = new Vector4();

function findFloor(scene) {
  if (floor?.parent === room && room?.parent === scene) return floor;
  room = scene.getObjectByName('tabletop') ?? null; floor = null;
  room?.traverse(o => {
    const p = o.geometry?.parameters;
    if (!floor && o.isMesh && o.geometry.type === 'PlaneGeometry' && p.width >= FLOOR_MIN && p.height >= FLOOR_MIN) floor = o;
  });
  return floor;
}
function opaque(mesh, scene) {
  const m = mesh.material;
  if (!m || Array.isArray(m) || !m.visible || m.transparent || !m.depthWrite || !m.depthTest || m.alphaTest > 0 || (mesh.layers.mask & 1) === 0) return false;
  for (let o = mesh; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; }
  return false;
}

// radius: the shell's radius (daytime.js placeSky)
export function skyShellCanShow(scene, camera, radius) {
  if (!camera?.isPerspectiveCamera || camera.isArrayCamera || !(radius > 0)) return true;
  const f = findFloor(scene);
  if (!f || !opaque(f, scene)) return true;
  if (!f.geometry.boundingBox) f.geometry.computeBoundingBox();
  box.copy(f.geometry.boundingBox).applyMatrix4(f.matrixWorld);
  camera.updateMatrixWorld();
  eye.setFromMatrixPosition(camera.matrixWorld);
  const y = box.max.y, high = eye.y - y, reach = radius * SHELL_NEAR;
  if (!(high > 0) || !Number.isFinite(high)) return true;
  for (let i = 0; i < 4; i++) {
    clip.set(i & 1 ? EDGE : -EDGE, i & 2 ? EDGE : -EDGE, .5, 1).applyMatrix4(camera.projectionMatrixInverse);
    ray.set(clip.x / clip.w, clip.y / clip.w, clip.z / clip.w).transformDirection(camera.matrixWorld);
    if (!(ray.y < 0)) return true;
    const t = high / -ray.y;
    if (!(t < reach)) return true;
    const x = eye.x + ray.x * t, z = eye.z + ray.z * t;
    if (!(x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z)) return true;
  }
  return false;
}
