// A high ridge's rock (火打山, 妙高山, 越后山脉 …): a few frost-split blocks leaning on one another, with fallen pieces
// at the foot. It takes the place of Kenney's rock_tallB, a stack of six-sided drums which, stretched to 1.3–1.9 times its
// height by placeRocks (mountain.js), read as brown pillars standing on the ridges. Same frame as the other rocks: about 2
// units across, its foot sunk to y = −.45, flat faces.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// [x, z, half width, half depth, height, lean x, lean z]: heights before the ×1.3–1.9
const BLOCKS = [[-.08, -.05, .56, .46, .84, .16, -.06], [.42, .1, .42, .36, .66, .14, .05], [-.52, .14, .4, .34, .52, -.12, .08], [.08, .42, .44, .28, .34, .04, .1],
  [.86, .34, .17, .15, .02, 0, 0], [-.88, -.24, .15, .18, .0, 0, 0], [-.4, .72, .14, .12, -.06, 0, 0]];
export function cragGeometry() {
  let seed = 41; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, j = s => (r() * 2 - 1) * s;
  const parts = BLOCKS.map(([x, z, w, d, h, lx, lz]) => {
    const points = [], foot = -.45;
    // three uneven rings, each narrower and pushed along the lean, and a crest that is an edge, not a point or a lid
    for (const [t, k, n] of [[0, 1, 7], [.42, .86, 6], [.78, .52, 5]]) { const turn = r() * 6.28; for (let i = 0; i < n; i++) {
      const a = turn + (i + j(.3)) / n * 6.283, q = k * (1 + j(.2)); points.push(new THREE.Vector3(x + lx * t + Math.cos(a) * w * q, foot + (h - foot) * (t ? t + j(.09) : 0), z + lz * t + Math.sin(a) * d * q)); } }
    const a = r() * 3.14; for (const s of [-1, 1]) points.push(new THREE.Vector3(x + lx + Math.cos(a) * w * .24 * s, h - (s > 0 ? .1 * (h - foot) : 0), z + lz + Math.sin(a) * d * .24 * s));
    return new ConvexGeometry(points);
  });
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}
