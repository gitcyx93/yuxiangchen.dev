import { BufferAttribute } from 'three';
import { CARD_SHAPE } from './card-trees.js';
import { TREE_LOD, treeDetailScale } from './nature-species.js';
import { atlasOwnsTree } from './forest-depth.js';

// Above 26 CSS pixels a clump crown can hand straight to the directional
// atlas. Its near factor is already zero at TREE_LOD.end * treeDetailScale.
// Keep the mesh/close fade outside that interval, including on the largest tree.
const last = TREE_LOD.end * treeDetailScale(Infinity);
export const CANOPY_RANGE = Object.freeze([last + .01, last + .05]);

// Spend the middle tier on the largest 80 projections. Keep a soft limit:
// no amount of crowding should push a foreground tree into the rear tier.
const midBudget = 80;
export const canopyMidFloor = (sorted, count) => count > midBudget ? Math.min(160, sorted[count - 1 - midBudget]) : 0;

// The initial sphere test admits extra rows for the caster and for camera
// motion. At this distance neither the mesh nor the cards can contribute to
// colour or shadow. The atlas draws from the unchanged source, not these IDs.
export function retainNearTrees(ids, pos, info, eye, winterLots = false) {
  let n = 0;
  for (let j = 0; j < ids.length; j++) {
    const i = ids[j], p = i * 3;
    const x = pos[p] - eye.x, y = pos[p+1] - eye.y, z = pos[p+2] - eye.z;
    const scale = treeDetailScale(info[i*4]), end = TREE_LOD.end * scale + .002;
    const d2 = x*x + y*y + z*z;
    if (d2 >= end*end) continue;
    if (winterLots && atlasOwnsTree(Math.sqrt(d2) / scale, info[i*4+2])) continue;
    ids[n++] = i;
  }
  ids.length = n;
}

// Keep the original twigs, fruit and individual leaves. The many overlapping
// octagons are the fill of the crown. Sample its outer lobes once per template,
// in model space, so wind, rotation, shadows and season changes use the same set.
export function canopyIndex(template, tier) {
  const { position, color, aCard, aSize } = template.attributes;
  const clumps = [];
  for (let i = 0; i < position.count; i++) {
    const kind = aCard.getZ(i);
    if (kind !== CARD_SHAPE.clump && kind !== CARD_SHAPE.sprayClump && kind !== CARD_SHAPE.tuftClump) continue;
    if (aCard.getX(i) || aCard.getY(i)) continue;
    clumps.push({ i, x: position.getX(i), y: position.getY(i), z: position.getZ(i),
      width: Math.sqrt(aSize.getX(i) * aSize.getY(i)), open: color.getX(i), gap: Infinity });
  }
  if (!clumps.length) return template.index;
  const broad = aCard.getZ(clumps[0].i) === CARD_SHAPE.clump;
  const limit = (broad ? [104, 34, 6] : [96, 48, 13])[tier];
  if (clumps.length <= limit) return template.index;

  // Seed at the lit top, then fill the largest gap relative to the clump
  // covering it. Favour broad, lit lobes over buried filler.
  const keep = new Set();
  let pick = clumps.reduce((a,b) => a.open > b.open ? a : b);
  for (let n = 0; n < limit; n++) {
    keep.add(pick.i);
    let next, best = -1;
    for (const c of clumps) {
      if (keep.has(c.i)) continue;
      const dx = c.x - pick.x, dy = c.y - pick.y, dz = c.z - pick.z;
      c.gap = Math.min(c.gap, (dx*dx + dy*dy + dz*dz) / (pick.width * pick.width));
      const value = c.gap * (.5 + c.open) * Math.sqrt(c.width);
      if (value > best) { next = c; best = value; }
    }
    pick = next;
  }
  // Each clump is a fan. Every triangle starts at its centre vertex.
  const drop = new Set(clumps.filter(c => !keep.has(c.i)).map(c => c.i));
  const src = template.index.array, out = [];
  for (let i = 0; i < src.length; i += 3) {
    if (!drop.has(src[i])) out.push(src[i], src[i+1], src[i+2]);
  }
  return new BufferAttribute(new src.constructor(out), 1);
}
