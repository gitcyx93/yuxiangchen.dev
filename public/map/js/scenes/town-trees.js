import * as THREE from 'three';
import { intersectsTownBounds } from './town-geometry.js';

// Use the same eye and focal length as tierRange() in the tree shader. Leave a
// rounding margin; every tree in the batch must already have zero near weight.
export function treeBatchMayUseNear(trees, eye, focal, nearStart, mode) {
  if (mode > .5) return Math.abs(mode - 1) < .1;
  return trees.some(({ x, y, z, h }) => h * focal >= (nearStart - .25) * Math.max(.1, Math.hypot(eye.x - x, eye.y - (y + h * .5), eye.z - z)));
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function treeTierWeight({ tier, noNear }, pixels, cut, mode) {
  let near = smooth(cut.x, cut.y, pixels), far = (1 - smooth(cut.z, cut.w, pixels)) * (1 - near);
  if (mode > .5) { near = +(Math.abs(mode - 1) < .1); far = +(Math.abs(mode - 3) < .1); }
  if (noNear) near = 0;
  return tier === 0 ? near : tier === 2 ? far : 1 - near - far;
}

// Decide only outside a conservative rounding band; inside keep the original
// overlapping draws. The uniforms used here are also used by colour and shadows.
export function treeDrawTier(root, eye, focal, cut, mode) {
  const { x, y, z, height } = root;
  const px = height * focal / Math.max(.1, Math.hypot(eye.x - x, eye.y - (y + height * .5), eye.z - z));
  const a = treeTierWeight(root, px - .25, cut, mode), b = treeTierWeight(root, px, cut, mode), c = treeTierWeight(root, px + .25, cut, mode);
  if (a <= 0 && b <= 0 && c <= 0) return 'hidden';
  return a >= 1 && b >= 1 && c >= 1 ? 'solid' : 'blend';
}

// Keep unchanged packed vertices/cards, split by tree and the already-baked
// tier. Wood triangles have one aTree over all three vertices.
export function splitTreeDrawTiers(mesh) {
  const g = mesh.geometry, instanced = g.isInstancedBufferGeometry;
  const tr = g.getAttribute(instanced ? 'iTree' : 'aTree'), tw = g.getAttribute(instanced ? 'iTw' : 'aTw');
  if (!tr?.count || !tw) return [mesh];
  const groups = new Map(), step = instanced ? 1 : 3;
  for (let i = 0; i < tr.count; i += step) {
    const x = tr.getX(i), z = tr.getY(i), tier = tr.getZ(i), noNear = tr.getW(i) > .5, y = tw.getX(i), height = tw.getY(i);
    const key = `${x},${y},${z},${height},${tier},${noNear}`;
    if (!groups.has(key)) groups.set(key, { root: { x, y, z, tier, height, noNear }, ids: [] });
    const { ids } = groups.get(key);
    for (let j = 0; j < step; j++) ids.push(i + j);
  }
  if (groups.size === 1) { mesh.userData.townTreeTier = groups.values().next().value.root; return [mesh]; }
  const out = [...groups.values()].map(({ root, ids }) => {
    const sub = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    sub.setIndex(g.index?.clone() || null);
    for (const [name, attr] of Object.entries(g.attributes)) {
      if (instanced && !attr.isInstancedBufferAttribute) { sub.setAttribute(name, attr.clone()); continue; }
      const n = attr.itemSize, src = attr.array, dst = new src.constructor(ids.length * n);
      for (let j = 0; j < ids.length; j++) for (let c = 0; c < n; c++) dst[j * n + c] = src[ids[j] * n + c];
      sub.setAttribute(name, instanced ? new THREE.InstancedBufferAttribute(dst, n, attr.normalized) : new THREE.BufferAttribute(dst, n, attr.normalized));
    }
    if (instanced) sub.instanceCount = ids.length;
    const part = mesh.clone(); part.geometry = sub; part.customDepthMaterial = mesh.customDepthMaterial;
    part.userData.townTreeTier = root; return part;
  });
  g.dispose(); return out;
}

// Keep every original card and its packed attributes; only narrow the bounds
// submitted to each camera. Sparse cells share their old draw.
export function treeCardBatches(mesh, side = 6, minimum = 2048) {
  const g = mesh.geometry, card = g.getAttribute('iPos'), tier = g.getAttribute('iTree');
  if (!card || card.count < minimum * 2 || !tier) return [mesh];
  const cells = new Map(), sparse = [], batches = [];
  for (let i = 0; i < card.count; i++) {
    if (tier.getZ(i) >= .5) return [mesh]; // the already-cheap crown clusters stay together
    const key = `${Math.floor(card.getX(i) / side)},${Math.floor(card.getZ(i) / side)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  for (const ids of cells.values()) {
    if (ids.length >= minimum) batches.push(ids); else for (const i of ids) sparse.push(i);
  }
  if (sparse.length) batches.push(sparse.sort((a, b) => a - b));
  if (batches.length < 2) return [mesh];
  const pieces = batches.map(ids => {
    const sub = new THREE.InstancedBufferGeometry(); sub.setIndex(g.index?.clone() || null);
    for (const [name, attr] of Object.entries(g.attributes)) {
      if (!attr.isInstancedBufferAttribute) { sub.setAttribute(name, attr.clone()); continue; }
      const n = attr.itemSize, src = attr.array, dst = new src.constructor(ids.length * n);
      for (let j = 0; j < ids.length; j++) for (let c = 0; c < n; c++) dst[j * n + c] = src[ids[j] * n + c];
      sub.setAttribute(name, new THREE.InstancedBufferAttribute(dst, n, attr.normalized, attr.meshPerAttribute));
    }
    sub.instanceCount = ids.length;
    const part = mesh.clone(); part.geometry = sub; part.customDepthMaterial = mesh.customDepthMaterial; return part;
  });
  g.dispose(); return pieces;
}

// The crown may billboard in either render camera. Bound the card corners for
// every facing, and the common sway for a normalized wind at amplitude ≤ 1.
export function boundTownTree(mesh, height) {
  const g = mesh.geometry, cards = g.getAttribute('iPos');
  g.computeBoundingBox();
  const box = mesh.boundingBox = g.boundingBox.clone();
  if (cards) {
    const size = g.getAttribute('iSize'), extra = g.getAttribute('iTree');
    box.setFromBufferAttribute(cards);
    const a = g.boundingBox, x = Math.max(Math.abs(a.min.x), Math.abs(a.max.x)), y = Math.max(Math.abs(a.min.y), Math.abs(a.max.y));
    let radius = 0, nearOnly = true;
    for (let i = 0; i < size.count; i++) {
      radius = Math.max(radius, x * (1 + .35 * y * 1.6) * size.getY(i) + y * size.getX(i));
      if (extra.getZ(i) >= .5) nearOnly = false;
    }
    mesh.userData.nearOnly = nearOnly;
    box.expandByScalar(radius);
  }
  box.expandByScalar(.04 * height + .02);
  mesh.intersectsFrustum = intersectsTownBounds;
}
