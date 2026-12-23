// Whether a view looks out over the board's edge low enough to see the sky (12-16, redo-sky).
// The model stands on a play table in a room (tabletop.js). From above that is the picture: the board, its yellow frame,
// the table and the toys. But a low view across the land saw, over the far sea, the table's tray and rim edge-on
// through the haze: a grey-white band with two seams where the sky should be (taste/shots/sky-low.png; the 12-16 probe
// found the tray and rim at 540–880 units in the upper third of that view). In such a view the room steps aside: the
// whole 'tabletop' group is hidden, and past the sea's edge there is only the sky (sky-dome.js), which meets the haze at
// the horizon.
// A view is low when a corner of it looks past the board's frame at less than LOW below the horizon. That far out the
// table lies deep in the haze (whole haze, the far air's own colour), so the swap is not seen: the sky below the horizon
// is that same colour.
import { Vector3, Vector4 } from 'three';

const LOW = .2;   // the sine of how far below the horizon (about 11.5°)
const EDGE = 1.04; // a little wider than the view, as sky-cover.js
const eye = new Vector3(), ray = new Vector3(), clip = new Vector4();
let room = null;

// board: [x0, z0, x1, z1] in map units, the board's frame (tabletop.js TABLE.board, projected); level: the sea's height
export function looksPastBoard(camera, board, level = 0) {
  if (!camera?.isPerspectiveCamera || !board) return false;
  camera.updateMatrixWorld();
  eye.setFromMatrixPosition(camera.matrixWorld);
  for (let i = 0; i < 4; i++) {
    clip.set(i & 1 ? EDGE : -EDGE, i & 2 ? EDGE : -EDGE, .5, 1).applyMatrix4(camera.projectionMatrixInverse);
    ray.set(clip.x / clip.w, clip.y / clip.w, clip.z / clip.w).transformDirection(camera.matrixWorld);
    if (ray.y >= 0) return true; // the horizon is in view
    if (ray.y < -LOW) continue;
    const t = (eye.y - level) / -ray.y, x = eye.x + ray.x * t, z = eye.z + ray.z * t;
    if (!(x > board[0] && x < board[2] && z > board[1] && z < board[3])) return true;
  }
  return false;
}

// The board's frame in map units, from tabletop.js's own numbers. Read once the room is there (tabletop.js imports
// daytime.js, which imports this: a static import would go round in a circle).
let board = null, asked = false;
function findBoard(project) {
  if (asked) return board; asked = true;
  import('./tabletop.js').then(({ TABLE }) => {
    const [x0, z0] = project(TABLE.board[0], TABLE.board[3]), [x1, z1] = project(TABLE.board[1], TABLE.board[2]);
    board = [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
  }).catch(() => {});
  return board;
}
// every frame (daytime.js placeSky): hide the room while the view is low, show it again after. project: scene.js P
export function stepRoomAside(scene, camera, project, level = 0) {
  if (!room || room.parent !== scene) room = scene.getObjectByName('tabletop') ?? null;
  if (!room || !findBoard(project)) return false;
  const low = looksPastBoard(camera, board, level);
  if (room.visible === low) room.visible = !low;
  return low;
}
