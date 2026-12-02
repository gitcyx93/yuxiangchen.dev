// Once a mesh that never changes is on the graphics card, the page's own copy of its numbers is dead weight. Roads
// and fields alone kept about 175 MB of it, and a phone's browser reloads a page that holds too much.
// Only for geometry nothing reads again (no picking, no later edits): its bounds are fixed first, because they
// can no longer be worked out afterwards. After a lost graphics context such a mesh cannot be sent again; the page
// reloads after the browser restores its graphics context (boot.js).
const query = new URLSearchParams(globalThis.location?.search || '');
const keepCPU = !!globalThis.NIIGATA_SCENE_RECIPE || ['clean', 'dev', 'review', 'perf', 'bakeForest', 'bakeTerrain'].some(key => query.has(key));
const scheduled = new WeakSet();
let released = false;
export const hasReleasedGeometry = () => released;
function release(attribute) {
  if (!attribute || attribute.isInterleavedBufferAttribute || scheduled.has(attribute)) return;
  const uploaded = attribute.onUploadCallback;
  attribute.onUpload(function () { uploaded?.call(this); this.array = null; released = true; });
  scheduled.add(attribute);
}
export function releaseAfterUpload(geometry) {
  if (keepCPU) return;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  for (const a of Object.values(geometry.attributes)) release(a);
  release(geometry.index);
}
