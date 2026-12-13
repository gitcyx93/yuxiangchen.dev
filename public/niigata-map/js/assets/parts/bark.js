// Seamless scalar masks, not painted colours. R: plate relief; G: the fine fibre cuts.
// Packing both maps means one filtered texture read per projection, including at a distance.
import * as THREE from 'three';

let tile;
const tau = 2 * Math.PI;
function barkTile() {
  if (tile) return tile;
  const size = 256, data = new Uint8Array(size * size * 2);
  const cols = 11, rows = 4, sites = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    // Fixed irregular stamp; no per-tree random stream or texture allocation.
    sites.push([.5 + .39 * Math.sin(21 * i + 5 * j), .5 + .42 * Math.cos(7 * i - 12 * j)]);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size;
    const s = u * cols + .24 * Math.sin(tau * (2*v + u)) + .08 * Math.sin(tau * (4*v - 2*u));
    const t = v * rows + .12 * Math.sin(tau * (3*u + v));
    let first = Infinity, second = Infinity, face = 0;
    for (let j = Math.floor(t)-1; j <= Math.floor(t)+1; j++) for (let i = Math.floor(s)-1; i <= Math.floor(s)+1; i++) {
      const k = ((j+rows)%rows)*cols + (i+cols)%cols, [dx,dy] = sites[k];
      const d = (s-i-dx)**2 + (t-j-dy)**2;
      if (d < first) { second = first; first = d; face = dx; } else second = Math.min(second,d);
    }
    const edge = Math.sqrt(second) - Math.sqrt(first), rise = Math.min(1, edge * 6);
    const fibre = .5 + .5 * Math.cos(tau * (3*s + .37*Math.sin(tau*(u+3*v))));
    const at = 2*(y*size+x);
    data[at] = 255 * (.72+.28*face) * rise * (2-rise);
    data[at+1] = 255 * fibre**8 * (.45+.55*Math.cos(tau*(2*u+v))**2);
  }
  tile = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter;
  tile.generateMipmaps = tile.needsUpdate = true;
  return tile;
}

// Run before the shared gain/snow layers. Rest-world position keeps the grain attached during sway;
// per-vertex height from the tree's own root also works for a grove on a slope.
export function applyBark(shader, ctx, species = true) {
  // Stretch the same generated cracks along cedar fibres; shorten them into plates on a pine.
  const aspect = species === 'sugi' ? [1.7, .32, 1.7] : species === 'matsu' ? [1.05, 1.9, 1.05] : [1, 1, 1];
  shader.uniforms.barkAspect = { value: new THREE.Vector3(...aspect) };
  shader.uniforms.barkMask = { value: barkTile() };
  shader.uniforms.barkSoil = { value: new THREE.Vector3(...ctx.look.albedo.barkRoot) };
  shader.vertexShader = 'varying vec4 barkAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  // A hamlet builds in metres, then scales the whole planting in its parent group.
  barkAt = vec4((modelMatrix * vec4(position, 1.)).xyz / length(modelMatrix[0].xyz), aSway);`);
  shader.fragmentShader = 'varying vec4 barkAt; uniform sampler2D barkMask; uniform vec3 barkSoil, barkAspect;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  vec3 p = barkAt.xyz * barkAspect / 1.45;
  vec3 w = pow(abs(normalize(vUpN)), vec3(4.)); w /= w.x + w.y + w.z;
  vec2 mask = texture2D(barkMask, p.zy).rg * w.x + texture2D(barkMask, p.xz).rg * w.y + texture2D(barkMask, p.xy).rg * w.z;
  diffuseColor.rgb = mix(barkSoil, diffuseColor.rgb, smoothstep(0., .5, barkAt.w));
  diffuseColor.rgb *= (.53 + .55 * mask.r) * (1. - .18 * mask.g);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  // A shallow (4 mm) lip catches the actual key light, not a painted sun direction.
  vec3 n = normalize(vUpN), dx = dFdx(barkAt.xyz), dy = dFdy(barkAt.xyz);
  vec3 across = cross(dy,n), along = cross(n,dx);
  float area = dot(dx,across), height = .004 * (mask.r - .22 * mask.g);
  vec3 slope = (across * dFdx(height) + along * dFdy(height)) * sign(area) / max(abs(area), 1.e-9);
  normal = normalize(normal - mat3(viewMatrix) * slope);`);
}
