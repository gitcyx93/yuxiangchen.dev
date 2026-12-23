import { Box3, Frustum, Matrix4, Mesh, Vector3 } from 'three';
import { IndirectStorageBufferAttribute } from 'three/webgpu';

// All pieces already share their attributes and material. Keep the same
// indexed seam vertices and original winding, but collapse neighbouring
// visible spans into one draw. No index uploads while moving the camera.
export function beachPage(geometry, material, pieces) {
  const p = geometry.attributes.position, index = geometry.index.array;
  const spans = [], v = new Vector3();
  let start = 0;
  for (const piece of pieces.values()) {
    const stop = start + piece.length;
    while (start < stop) {
      const box = new Box3(), end = Math.min(start + 3 * 1024, stop);
      for (let j = start; j < end; j++) box.expandByPoint(v.fromBufferAttribute(p, index[j]));
      spans.push({ start, end, box: box.expandByScalar(.001) });
      start = end;
    }
  }
  const n = spans.length;
  if (!n || n > 640 || start !== index.length) return null;
  const commands = new Uint32Array(5 * n * (n + 1) / 2);
  for (let j = 0; j < n; j++) for (let i = 0; i <= j; i++) {
    const offset = 5 * (j * (j + 1) / 2 + i);
    commands[offset] = spans[j].end - spans[i].start;
    commands[offset + 1] = 1;
    commands[offset + 2] = spans[i].start;
  }
  const offsets = [], clip = new Matrix4(), view = new Frustum();
  geometry.setIndirect(new IndirectStorageBufferAttribute(commands, 5), offsets);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'beaches';
  mesh.receiveShadow = true;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    view.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
    offsets.length = 0;
    let first = -1;
    for (let j = 0; j <= n; j++) {
      if (j < n && view.intersectsBox(spans[j].box)) {
        if (first < 0) first = j;
      } else if (first >= 0) {
        offsets.push(20 * (j * (j - 1) / 2 + first));
        first = -1;
      }
    }
  };
  return mesh;
}
