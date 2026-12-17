// Landmark models move with their owning site. Their merged far meshes cannot
// use map-space billboards; sample the same outer branches in model space.
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { branchForms } from './canopy-samples.js';

const hulls = new Map();
// Unit half-extents about the crown centre. A caller may scale the mesh, never the shared buffer.
export function landmarkCrown(id) {
  if (hulls.has(id)) return hulls.get(id);
  const tree = branchForms()[id],
    pine = tree.type === 'sugi';
  const n = 13,
    verts = [],
    indices = [];
  const tips = tree.cards.slice(0, 92);
  // Two staggered rings. Use directionally extreme tips and their heights, not
  // a radially symmetric ellipsoid. The tips' normal field gives a soft outline.
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < n; i++) {
      const angle = ((i + 0.39 * row) * Math.PI * 2) / n,
        c = Math.cos(angle),
        s = Math.sin(angle);
      let best = -Infinity,
        h = 0;
      for (const [x, y, z] of tips) {
        const score = x * c + z * s - Math.abs(y - (row ? 0.82 : 0.53)) * 0.74;
        if (score > best) {
          best = score;
          h = y;
        }
      }
      const reach = Math.max(0.04, best) + (pine ? 0.053 : 0.095);
      verts.push(c * reach, (row ? 0.82 : 0.5) + 0.43 * (h - (row ? 0.82 : 0.5)), s * reach);
    }
  verts.push(0, pine ? 0.23 : 0.34, 0, 0.04, 0.99, 0.025);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(2 * n, i, j, i, i + n, j, j, i + n, j + n, 2 * n + 1, j + n, i + n);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(verts, 3));
  g.setIndex(indices);
  g.computeBoundingBox();
  const centre = g.boundingBox.getCenter(new Vector3()),
    size = g.boundingBox.getSize(new Vector3());
  g.translate(-centre.x, -centre.y, -centre.z);
  g.scale(2 / size.x, 2 / size.y, 2 / size.z);
  g.computeVertexNormals();
  const mesh = g.toNonIndexed();
  g.dispose();
  const xyz = mesh.attributes.position,
    colours = [];
  for (let i = 0; i < xyz.count; i++) {
    const v = 0.91 + 0.075 * xyz.getY(i) + 0.014 * Math.sin(7 * xyz.getX(i) + 3 * xyz.getZ(i));
    colours.push(v, v, v);
  }
  mesh.setAttribute('color', new Float32BufferAttribute(colours, 3));
  hulls.set(id, mesh);
  return mesh;
}
