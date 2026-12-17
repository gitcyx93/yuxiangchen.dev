// The close scenes' trees from the asset library (b5-scenetrees). Tsuruga castle, Ouchi-juku, the Niigata town and
// Hoshitoge's old planting drew their trees with app/pilots/piecewise/trees.js (buildTreeSet: its own GLSL leaves,
// bark and tiers, and a yearly() colour patch of each scene's own); the map's native renderer runs none of that GLSL,
// so there the trees stood bare. Now each scene keeps its own layout (where, how tall, which kind) and plants the
// library's trees there (flora/tree-grove.js): the same wood, leaf cards and light as Yahiko and the asset stage, the
// leaves of the season grown by the asset (spring flowers and young green, the autumn's colours, bare in winter).
import * as THREE from 'three';
import { buildAsset, makeContext } from '../assets/index.js';

// the study's kinds → the library's. A pine taller than a garden's (over 8 m) is the castle's or the shore's tall pine.
export function libraryKind(kind, h) {
  switch (kind) {
    case 'cherry': return 'sakura';
    case 'maple': return 'momiji';
    case 'kaki': return 'kaki';
    case 'willow': return 'willow';
    case 'sugi': return 'sugi';
    case 'pine': return h > 8 ? 'matsu-tall' : 'matsu';
    default: return 'keyaki';
  }
}
export const toStems = list => list.map(t => ({ x: t.x, y: t.y, z: t.z, h: t.h, kind: libraryKind(t.kind, t.h), tone: t.tone }));

export function freeTrees(o) {
  if (!o) return;
  o.traverse(m => { if (!m.isMesh) return; m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose(); m.dispose?.(); });
  o.removeFromParent();
}

// One planting a season: plant(season) → a Group; season(next) swaps it and returns the new Group for scene-switch.js
// to put on the scene's layer (update()'s "replaced" subtree). seed fixes which of the variants each stem draws.
export function seasonalTrees({ stems, seed, gain, snow, wind, variants = 3, cell = 96, name = 'trees' }) {
  const holder = new THREE.Group(); holder.name = name; let now = null;
  const plant = season => buildAsset('tree-grove', { stems, variants, cell }, makeContext({ seed, season, gain, snow, wind, heightAt: () => 0 })).object;
  return {
    group: holder,
    get trees() { return now?.userData.trees ?? 0; },
    set(season) {
      const next = plant(season); next.name = name + ' ' + season;
      freeTrees(now); now = next; holder.add(next);
      if (holder.parent) next.updateWorldMatrix(true, true);
      return next;
    },
    dispose() { freeTrees(now); now = null; }
  };
}
