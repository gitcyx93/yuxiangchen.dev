export const HEIGHT_CAPTURE_LAYER = 8;

// Group an unchanged set of visible meshes for the offscreen camera. A large
// instanced mesh stays intact so its instance IDs and transforms remain valid.
function heightDrawBatches(root, budget = 750000, include) {
  const batches = [];
  let batch = [], total = 0;
  root.traverseVisible(object => {
    const geometry = object.geometry;
    if (!geometry || (include && !include(object))) return;
    const capacity = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
    const range = geometry.drawRange;
    const vertices = Math.max(0, Math.min(capacity - range.start, range.count));
    const instances = object.isInstancedMesh ? object.count : geometry.instanceCount ?? 1;
    const cost = Number.isFinite(instances) ? vertices * instances : budget;
    if (batch.length && total + cost > budget) { batches.push(batch); batch = []; total = 0; }
    batch.push(object); total += cost;
  });
  if (batch.length || !batches.length) batches.push(batch);
  return batches;
}

export async function drawHeightBatches(root, queue, draw, active, budget, include) {
  const batches = heightDrawBatches(root, budget, include);
  for (let i = 0; i < batches.length; i++) {
    if (!active()) return false;
    const batch = batches[i];
    for (const object of batch) object.layers.enable(HEIGHT_CAPTURE_LAYER);
    try { draw(i === 0); }
    finally { for (const object of batch) object.layers.disable(HEIGHT_CAPTURE_LAYER); }
    if (i + 1 < batches.length) await queue.onSubmittedWorkDone();
  }
  return true;
}
