import { TREE_LOD } from './nature-species.js';
import { SNOW_LOOK } from './snow-cover.js';

// Only compact near lists here. The directional atlas already collapses
// rejected quads in forestMaterial, using the actual season at each root.
// For the CPU to drop a tree from both passes, every blend of the four
// anchors must be on the whole-tree side of the winter handoff.
export const winterLots = w => SNOW_LOOK.on && Math.min(w[3],w[7],w[11],w[15]) > .501;

// Main and shadow use the same view eye, unscaled height and lotOf(23.71)
// in winter. Leave space for GPU rounding at the handoff and fract wrap.
const margin = .002;
export function atlasOwnsTree(distance, tone) {
  const value = tone * 23.71 + .371, lot = value - Math.floor(value);
  if (distance <= TREE_LOD.start || lot > 1 - margin || Math.abs(tone) >= 100) return false;
  const t = Math.min(1, (distance - TREE_LOD.start) / (TREE_LOD.end - TREE_LOD.start));
  return lot > 1 - t*t*(3-2*t) + margin;
}
