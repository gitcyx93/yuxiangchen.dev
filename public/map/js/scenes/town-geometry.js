import * as THREE from 'three';

// The same vertex in an instanced primitive may be processed and shaded more than once.
// Index exact attribute tuples so seams, normals and triangle order are unchanged.
export function indexTownPiece(geometry) {
  if (geometry.index) return geometry;
  const attributes = Object.values(geometry.attributes), count = geometry.attributes.position.count;
  const byTuple = new Map(), kept = [], index = count <= 65536 ? new Uint16Array(count) : new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const tuple = attributes.map(({ array, itemSize }) => Array.from(array.subarray(i * itemSize, (i + 1) * itemSize), x => Object.is(x, -0) ? '-0' : x).join(',')).join(';');
    if (!byTuple.has(tuple)) { byTuple.set(tuple, kept.length); kept.push(i); }
    index[i] = byTuple.get(tuple);
  }
  for (const [name, { array, itemSize, normalized }] of Object.entries(geometry.attributes)) {
    const compact = new array.constructor(kept.length * itemSize);
    kept.forEach((v, i) => compact.set(array.subarray(v * itemSize, (v + 1) * itemSize), i * itemSize));
    geometry.setAttribute(name, new THREE.BufferAttribute(compact, itemSize, normalized));
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

// Group expensive draws by frontage (the baked house anchor) or by the piece
// itself for long runs of street furniture. Sparse cells keep one shared draw.
export function clusterTownPieces(parts, { size = 24, minimum = 192, byLot = false, onSlice = null } = {}) {
  if (parts.reduce((n, p) => n + p.n, 0) < minimum * 2) return [parts];
  const cells = new Map(), sparse = [], bins = [];
  for (const part of parts) {
    const pos = byLot ? part.house : part.m, stride = byLot ? 4 : 16, offset = byLot ? 0 : 12;
    for (let i = 0; i < part.n; i++) {
      const j = stride * i + offset, key = `${Math.floor(pos[j] / size)},${Math.floor(pos[j + 2] / size)}`;
      if (!cells.has(key)) cells.set(key, []);
      const members = cells.get(key), last = members.at(-1);
      if (last?.part === part && last.end === i) last.end++;
      else members.push({ part, start: i, end: i + 1 });
    }
  }
  const packed = ranges => ranges.map(({ part, start, end }) => {
    const take = (k, step) => part[k].subarray(start * step, end * step);
    const slice = { n: end - start, m: take('m', 16), c: take('c', 3), pw: take('pw', 4), pm: take('pm', 4), house: take('house', 4) };
    onSlice?.(slice, part, start);
    return slice;
  });
  for (const members of cells.values()) {
    if (members.reduce((n, r) => n + r.end - r.start, 0) < minimum) sparse.push(...members);
    else bins.push(members);
  }
  if (sparse.length) bins.push(sparse);
  return bins.length > 1 ? bins.map(packed) : [parts];
}

// This also runs against the light's camera; a mesh outside the eye's picture may still cast into it.
const worldBounds = new THREE.Box3();
export function intersectsTownBounds(frustum) {
  return frustum.intersectsBox(worldBounds.copy(this.boundingBox).applyMatrix4(this.matrixWorld));
}
