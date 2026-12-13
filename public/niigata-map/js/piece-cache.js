// Instance buffers of piece-built houses belong to a map patch. The base vertex attributes and materials are shared
// by every patch: releasing one patch must leave those alive. Count allocated capacity, even while mesh.count is zero.
export function pieceBufferBytes(mesh) {
  let bytes = mesh.instanceMatrix.array.byteLength + (mesh.instanceColor?.array.byteLength || 0);
  for (const a of Object.values(mesh.geometry.attributes)) if (a.isInstancedBufferAttribute) bytes += a.array.byteLength;
  return bytes;
}

export function disposePieceMesh(mesh) {
  mesh.removeFromParent();
  // InstancedMesh owns its matrix/color buffers separately from BufferGeometry. Three listens to this event to
  // release them; geometry.dispose() alone would leave them on the GPU after a patch grows or is evicted.
  mesh.dispose();
  const g = mesh.geometry, base = mesh.userData.pieceBase;
  if (base) {
    for (const [name, attr] of Object.entries(base.attributes)) if (g.attributes[name] === attr) g.deleteAttribute(name);
    if (g.index && g.index === base.index) g.setIndex(null);
  }
  g.dispose();
  // The shared material, depth material and base geometry are owned by the piece templates, not this mesh.
}

// A nonempty signature means the patch still has houses in range: never evict it or change their detail.
// Inactive patches keep their buffers only while the cache fits; returning to an evicted patch rebuilds its meshes
// from the separately bounded CPU house cache (piece-houses.js). Empty patch records are cheap and keep placement.
export function trimIdlePiecePatches(patches, limit) {
  const idle = [];
  let bytes = 0;
  for (const patch of patches.values()) {
    if (patch.sig) continue;
    const size = Object.values(patch.meshes).reduce((n, mesh) => n + pieceBufferBytes(mesh), 0);
    if (size) { idle.push({ patch, size }); bytes += size; }
  }
  if (bytes <= limit) return bytes;
  idle.sort((a, b) => a.patch.lastUsed - b.patch.lastUsed);
  for (const { patch, size } of idle) {
    if (bytes <= limit) break;
    for (const mesh of Object.values(patch.meshes)) disposePieceMesh(mesh);
    patch.meshes = {};
    bytes -= size;
  }
  return bytes;
}
