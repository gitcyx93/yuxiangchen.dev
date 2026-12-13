// The model art (art.js): a town seen from afar has volume. Where the houses are too small to draw, the built-up land
// of the 100 m land-use map (lu100.js) carries low blocks, one for every MASS.cells × MASS.cells cells that are mostly
// built. A block is as tall as the town is dense around it (the share of built land within MASS.core cells), so a
// village is a low crust and the middle of Niigata, Nagaoka or Joetsu stands up as a cluster; each takes the roof
// colours of the houses it stands for, the model's sun and its shadows. They rise as the camera goes out past where
// the houses give way (MASS.within) and sink again coming in, so a house and its block are never both there.
// Nothing here is a real building: the blocks say how much is built, not what.
import * as THREE from 'three';
import { scene, P, SURF } from './scene.js';
import { G100, LU } from './lu100.js';
import { heightAtXZ } from './relief.js';
import { ART } from './art.js';
import { nameLayer } from './far-layers.js';

export const MASS = Object.freeze({ cells: 3, built: .6, core: 9, low: .02, high: .13, within: [9, 16] });
const uRise = { value: 0 };
let mesh = null;

export function buildTownMass() {
  if (!ART.model || !G100.cls || mesh) return;
  const { cols, rows, cls, west, north, cellLon, cellLat } = G100, n = MASS.cells, bc = Math.floor(cols / n), br = Math.floor(rows / n);
  const built = new Float32Array(bc * br);
  for (let r = 0; r < br; r++) for (let c = 0; c < bc; c++) { let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (cls[(r * n + j) * cols + c * n + i] === LU.BUILT) k++;
    built[r * bc + c] = k / (n * n); }
  // how built the surroundings are: a summed-area table over the blocks
  const sat = new Float32Array((bc + 1) * (br + 1));
  for (let r = 0; r < br; r++) for (let c = 0, row = 0; c < bc; c++) { row += built[r * bc + c]; sat[(r + 1) * (bc + 1) + c + 1] = sat[r * (bc + 1) + c + 1] + row; }
  const around = (c, r, h) => { const c0 = Math.max(0, c - h), c1 = Math.min(bc, c + h + 1), r0 = Math.max(0, r - h), r1 = Math.min(br, r + h + 1);
    return (sat[r1 * (bc + 1) + c1] - sat[r0 * (bc + 1) + c1] - sat[r1 * (bc + 1) + c0] + sat[r0 * (bc + 1) + c0]) / ((c1 - c0) * (r1 - r0)); };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const list = [];
  for (let r = 0; r < br; r++) for (let c = 0; c < bc; c++) if (built[r * bc + c] >= MASS.built) list.push(c, r);
  if (!list.length) return;
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0 });
  material.onBeforeCompile = sh => { sh.uniforms.uRise = uRise;
    sh.vertexShader = 'uniform float uRise;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y *= uRise;'); };
  mesh = new THREE.InstancedMesh(geometry, material, list.length / 2);
  const [x0, z0] = P(west, north), [x1, z1] = P(west + cellLon * n, north - cellLat * n), sx = x1 - x0, sz = z1 - z0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), colour = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  // the houses' roof colours (houses.js ROOF_COLOURS), mostly slate
  const ROOFS = [0x76787c, 0x76787c, 0x6c7076, 0x87523a, 0x4e6a85, 0x8a8d90, 0x6f3d33];
  for (let i = 0; i < list.length / 2; i++) {
    const c = list[i * 2], r = list[i * 2 + 1], h1 = hash(c, r), h2 = hash(c + 31, r + 7), h3 = hash(c + 5, r + 91);
    const core = THREE.MathUtils.smoothstep(around(c, r, MASS.core), .28, .78);
    const x = x0 + (c + .5 + (h1 - .5) * .3) * sx, z = z0 + (r + .5 + (h2 - .5) * .3) * sz;
    // a tall one now and then in a town's middle, so its outline is a skyline and not a slab
    const tall = core > .55 && h3 > .86 ? 1.7 + h1 : 1;
    scale.set(Math.abs(sx) * (.52 + .3 * h2), (MASS.low + (MASS.high - MASS.low) * core * core) * (.7 + .6 * h3) * tall, Math.abs(sz) * (.52 + .3 * h1));
    pos.set(x, SURF + heightAtXZ(x, z), z); q.setFromAxisAngle(up, (h3 - .5) * .5);
    mesh.setMatrixAt(i, m.compose(pos, q, scale));
    mesh.setColorAt(i, colour.setHex(ROOFS[Math.floor(h1 * ROOFS.length)]).multiplyScalar(.85 + .3 * h2));
  }
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'town-mass';
  const group = new THREE.Group(); group.add(mesh); scene.add(group); nameLayer(scene, 'townmass');
  return list.length / 2;
}
export function updateTownMass(dist) {
  if (!mesh) return;
  const k = THREE.MathUtils.smoothstep(dist, MASS.within[0], MASS.within[1]);
  uRise.value = k; mesh.visible = k > .01;
}
