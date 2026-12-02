// What lies beyond Niigata, besides the white model of the terrain (relief.js, ground.js), user 11-06:
//  - the names of a few famous mountains (the mountains themselves are sculpted into the ground: terrain-peaks.js)
//  - past the border the land is a printed paper map (paper.js): tints by height, contour lines, a boundary line
import * as THREE from 'three';
import { camera, controls, P, SURF } from './scene.js';
import { buildLocalBeyond, updateLocalBeyond } from './beyond-local.js';
import { heightAtXZ } from './relief.js';
import { OUTSIDE_PEAKS } from './terrain-peaks.js';

// where the rest of Japan lies, written on the map at the region's edge (user 11-06): no arrows (the map turns), just the
// direction in words
export const FAR_LABELS = [
  { name: { zh: '往东京', en: 'To Tokyo', ja: '東京方面' }, at: [139.55, 36.05] },
  { name: { zh: '往北海道', en: 'To Hokkaido', ja: '北海道方面' }, at: [139.75, 39.15] },
];
// where each peak's name goes (labels.js): just over its top. The peaks themselves are part of the ground's height field
// (terrain-peaks.js, relief.js), not a mesh of their own that would cut through it (PR #9)
export const PEAK_LABELS = [];
function buildPeaks() {
  PEAK_LABELS.length = 0;
  for (const [ja, lon, lat, , , zh, en] of OUTSIDE_PEAKS) {
    const [x, z] = P(lon, lat);
    PEAK_LABELS.push({ name: { zh, en, ja }, pos: new THREE.Vector3(x, SURF + heightAtXZ(x, z) + .35, z) });
  }
}

export function buildBeyond() { buildLocalBeyond(); buildPeaks(); }
export function updateBeyond() { updateLocalBeyond(camera.position.distanceTo(controls.target)); }
