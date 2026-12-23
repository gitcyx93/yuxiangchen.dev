// Kenney Nature Kit 2.1 (CC0). Geometry only: original palette is replaced with
// the mountain's seasonal palette. Keep these same geometries for near + bake.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fetchResource, resourceFailure, resourceRecovered, withDeadline } from './resource-loader.js';
import { NATURE_SPECS, ROCK_FILES } from './nature-species.js';

import { ART } from './art.js';
import { cragGeometry } from './mountain-crag.js';
// The model's middle-distance tree (art.js): the same downloaded shape, lit as one soft crown and not as facets. Each
// leaf vertex takes mostly the direction out from the crown's middle (the close card trees light their leaves by the
// crown's rounded normal the same way, card-trees.js), so a tree is a rounded mass with a lit and a shaded side, and a
// wood of them is soft, like the close view's. Trunks keep their faces.
const CROWN_ROUND = .8;
function roundCrown(g) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, mid = new THREE.Vector3(), v = new THREE.Vector3(), f = new THREE.Vector3(); let count = 0;
  for (let i = 0; i < p.count; i++) if (c.getZ(i) > .5) { mid.add(v.fromBufferAttribute(p, i)); count++; }
  if (!count) return; mid.divideScalar(count); mid.y -= .08; // (a little below the middle: the crown's top faces up, its skirt out)
  for (let i = 0; i < p.count; i++) {
    if (c.getZ(i) <= .5) continue;
    v.fromBufferAttribute(p, i).sub(mid).normalize(); f.fromBufferAttribute(n, i).lerp(v, CROWN_ROUND).normalize(); n.setXYZ(i, f.x, f.y, f.z);
  }
}
export const NATURE = NATURE_SPECS.map(entry => ({ ...entry }));
export const ROCKS = ROCK_FILES.map(file => ({ file, rock: true }));
export async function loadNatureModels() {
  const loader = new GLTFLoader();
  await Promise.all([...NATURE, ...ROCKS].map(async entry => {
    // (the tall rock is built, not loaded: mountain-crag.js says why)
    if (ART.model && entry.file === 'rock_tallB') { entry.geometry = cragGeometry(); return; }
    const resource = `assets/nature/${entry.file}.glb${globalThis.KIT_JSON ? '.json' : ''}`;
    try {
      const bytes = globalThis.KIT_JSON
        ? Uint8Array.from(atob((await fetchResource(resource)).glb), c => c.charCodeAt(0)).buffer
        : await fetchResource(resource, { type: 'buffer' });
      const gltf = await withDeadline(() => loader.parseAsync(bytes, ''));
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
      // Trees stand one unit tall; scrub retains a low, spreading silhouette.
      const scale = entry.scrub ? 1 / Math.max(size.x, size.z) : entry.rock ? 2 / Math.max(size.x, size.y, size.z) : 1 / size.y;
      const parts = [];
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        if (g.index) { const old = g; g = g.toNonIndexed(); old.dispose(); }
        if (!g.attributes.normal) g.computeVertexNormals();
        g.translate(-centre.x, -box.min.y, -centre.z); g.scale(scale, entry.scrub ? .32 / size.y : scale, scale);
        if (entry.rock) g.translate(0, -.45, 0);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
        const p = g.attributes.position, data = new Float32Array(p.count * 3);
        const leaf = /leaf|grass/i.test(o.material.name) || entry.scrub ? 1 : 0;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          // Soft vertical occlusion and spatial patches, not a noisy per-face pattern.
          data[i * 3] = THREE.MathUtils.clamp(.35 + y * .65, .25, 1);
          data[i * 3 + 1] = .5 + .3 * Math.sin(x * 5 + z * 4 + y * 3);
          data[i * 3 + 2] = leaf;
        }
        g.setAttribute('color', new THREE.BufferAttribute(data, 3)); parts.push(g);
      });
      if (!parts.length) throw new Error('Empty nature model');
      entry.geometry = mergeGeometries(parts); parts.forEach(g => g.dispose());
      if (ART.model) roundCrown(entry.geometry);
      gltf.scene.traverse(o => { if (o.isMesh) {
        o.geometry.dispose();
        for (const material of [o.material].flat()) {
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      } });
      resourceRecovered(resource);
    } catch (e) { resourceFailure(resource, e); }
  }));
}
