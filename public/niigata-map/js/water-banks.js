import { bankNodes } from './world-detail-nodes.js';
// Sparse dry-bank stones only: never a water surface or a continuous embankment.
import { landWaterAt } from './river-map.js';
import { WITHIN } from './show-law.js';
import { mixSeasonColour, landWeights } from './season-blend.js';

const hash = (x, z, salt = 0) => {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

// Pure placement seam. nearRiver must be world.nearRiver (source water + inferred channels).
// eligible additionally excludes coast, railway, place models, ridges and relief.
export function sampleWaterBanks({ grid, project, riverLines, nearRiver, eligible }) {
  const [x0, z0] = project(grid.west, grid.north);
  const [x1, z1] = project(grid.west + grid.cellLon, grid.north - grid.cellLat);
  const dx = x1 - x0, dz = z1 - z0, cells = new Set(), result = [];
  const add = (c, r) => {
    if (grid.rows[r]?.[c] && grid.rows[r][c] !== '.') cells.add(`${c},${r}`);
  };
  grid.rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] === 'w') {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) add(c + a, r + b);
    }
  });
  for (const line of riverLines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], pad = Math.max(a.radius, b.radius) + .2;
    for (let c = Math.floor((Math.min(a.x, b.x) - pad - x0) / dx); c <= Math.floor((Math.max(a.x, b.x) + pad - x0) / dx); c++)
      for (let r = Math.floor((Math.min(a.z, b.z) - pad - z0) / dz); r <= Math.floor((Math.max(a.z, b.z) + pad - z0) / dz); r++) add(c, r);
  }
  const nx = Math.max(1, Math.ceil(dx / .09)), nz = Math.max(1, Math.ceil(dz / .09));
  for (const key of cells) {
    const [c, r] = key.split(',').map(Number);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const ix = c * nx + i, iz = r * nz + j;
      // Broad gaps as well as individual omissions prevent dotted retaining walls.
      if (hash(Math.floor(ix / 5), Math.floor(iz / 5), 9) < .48 || hash(ix, iz) < .55) continue;
      const x = x0 + (c + (i + .2 + hash(ix, iz, 1) * .6) / nx) * dx;
      const z = z0 + (r + (j + .2 + hash(ix, iz, 2) * .6) / nz) * dz;
      if (!eligible(x, z, .065) || nearRiver(x, z, .065) || landWaterAt(grid, project, x, z, .065)) continue;
      if (!nearRiver(x, z, .15)) continue;
      result.push({ x, z, radius: .013 + hash(ix, iz, 3) * .012, height: .009 + hash(ix, iz, 4) * .009, angle: hash(ix, iz, 5) * Math.PI * 2 });
    }
  }
  return result;
}

// Dependency injection keeps placement testable without creating scene.js's DOM renderer.
// Build once after buildWorld/buildGround; see integration contract in the task handoff.
export function buildWaterBanks({ THREE, scene, grid, project, riverLines, nearRiver, eligible, surface }) {
  const stones = sampleWaterBanks({ grid, project, riverLines, nearRiver, eligible });
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({ color: 0xa8a695, roughness: 1, flatShading: true });
  const zoom = { value: 190 };
  material.onBeforeCompile = shader => {
    bankNodes(shader);
    shader.uniforms.uBankZoom = zoom;
    shader.vertexShader = 'varying float vBankDistance;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vBankDistance = length(mvPosition.xyz);');
    shader.fragmentShader = 'uniform float uBankZoom; varying float vBankDistance;\n' + shader.fragmentShader.replace('void main() {', `void main() {
      float visibleBank = (1. - smoothstep(12., 28., uBankZoom)) * (1. - smoothstep(6., 22., vBankDistance));
      if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= visibleBank) discard;`);
  };
  material.customProgramCacheKey = () => 'dry-bank-stones-v1';
  const mesh = new THREE.InstancedMesh(geometry, material, stones.length), dummy = new THREE.Object3D();
  mesh.name = 'dry-bank-stones'; mesh.receiveShadow = true; mesh.visible = false;
  stones.forEach((s, i) => {
    // Half-buried flattened stones, no cast shadows that could survive the distance fade.
    dummy.position.set(s.x, surface + s.height * .2, s.z);
    dummy.rotation.y = s.angle; dummy.scale.set(s.radius, s.height, s.radius * .7);
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); scene.add(mesh);
  const palette = [0xaaa998, 0xa3a58f, 0xada393, 0xd1d6d5].map(hex => new THREE.Color(hex)); // spring, summer, autumn, winter
  return {
    mesh,
    update(dt, distance, season) {
      zoom.value = distance; mesh.visible = stones.length > 0 && distance < WITHIN.riverStones;
      mixSeasonColour(material.color, palette, landWeights); // with the land around them, by the season's own weights
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); }
  };
}
