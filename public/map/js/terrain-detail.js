// Real DEM10B folds, baked offline. Does not modify the shared height surface,
// named peaks, object placement, or mountain.js's woods. Two non-repeating maps.
import * as THREE from 'three';
import { P, renderer } from './scene.js';
import { CITY_DISTANCE } from './fade.js';
import { fetchResource, resourceFailure, withDeadline } from './resource-loader.js';
import { TERRAIN_FADE, validateTerrainMetadata } from './terrain-detail-contract.js';
import { FINE_SURFACE } from './fine-surface.js';

export const TERRAIN_DETAIL = { enabled: { value: new URLSearchParams(location.search).get('terrain') === '0' ? 0 : 1 },
  strength: { value: 1.65 }, materials: { value: 1 } };
const U = {
  uTerrainNormal: { value: null }, uTerrainFeatures: { value: null }, uTerrainReady: { value: 0 },
  uTerrainGrid: { value: new THREE.Vector4(0, 0, 1, 1) }, uTerrainScales: { value: new THREE.Vector2(.55, .9) },
  uTerrainDistance: CITY_DISTANCE, uTerrainEnabled: TERRAIN_DETAIL.enabled,
  uTerrainStrength: TERRAIN_DETAIL.strength, uTerrainMaterials: TERRAIN_DETAIL.materials, uTerrainGeometry: FINE_SURFACE
};
let metadata = null;
export const terrainUniforms = () => U;
export const terrainDetailDiagnostics = () => ({ ready: U.uTerrainReady.value === 1, metadata,
  enabled: TERRAIN_DETAIL.enabled.value, distance: CITY_DISTANCE.value,
  // RGBA8 + full mip chains, not measured whole-scene VRAM.
  estimatedTextureMiB: metadata ? +(metadata.width * metadata.height * 8 * 4 / 3 / 2 ** 20).toFixed(2) : 0 });

export async function loadTerrainDetail() {
  const metaPath = 'data/pilot-terrain.json';
  const meta = await fetchResource(metaPath, { optional: true });
  if (!meta) return;
  try { validateTerrainMetadata(meta); }
  catch (error) { resourceFailure(metaPath, error); return; }
  async function texture(name) {
    const resource = `data/pilot-terrain-${name}.png`;
    const bytes = await fetchResource(resource, { type: 'buffer', optional: true });
    if (!bytes) return null;
    let bitmap;
    try {
      bitmap = await withDeadline(async signal => {
        const image = await createImageBitmap(new Blob([bytes]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'none' });
        if (signal.aborted) { image.close(); throw signal.reason; }
        return image;
      });
      if (bitmap.width !== meta.width || bitmap.height !== meta.height) throw new Error('Unexpected pilot terrain dimensions');
      // Do not round-trip through a canvas: alpha is DATA, canvas premultiplying
      // it would corrupt the other channels. Keep the bitmap for context restore.
      const tex = new THREE.Texture(bitmap);
      tex.colorSpace = THREE.NoColorSpace; tex.flipY = false;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true; tex.anisotropy = Math.min(8, (renderer.getMaxAnisotropy?.() ?? renderer.capabilities.getMaxAnisotropy()));
      tex.needsUpdate = true;
      return tex;
    } catch (error) { bitmap?.close(); resourceFailure(resource, error); return null; }
  }
  const textures = await Promise.all([texture('normal'), texture('features')]);
  if (textures.some(tex => !tex)) {
    for (const tex of textures) { tex?.dispose(); tex?.image?.close(); }
    return; // All-or-nothing: a half-loaded bake must look exactly like the old map.
  }
  for (const uniform of [U.uTerrainNormal, U.uTerrainFeatures]) { uniform.value?.dispose(); uniform.value?.image?.close(); }
  [U.uTerrainNormal.value, U.uTerrainFeatures.value] = textures;
  const [w, e, s, n] = meta.bounds, [x0, z0] = P(w, n), [x1, z1] = P(e, s);
  U.uTerrainGrid.value.set(x0, z0, x1 - x0, z1 - z0);
  U.uTerrainScales.value.set(meta.fineGradientScale, meta.mediumGradientScale);
  metadata = meta; U.uTerrainReady.value = 1;
}

export const TERRAIN_GLSL = `
uniform sampler2D uTerrainNormal, uTerrainFeatures;
uniform vec4 uTerrainGrid;
uniform vec2 uTerrainScales;
uniform float uTerrainReady, uTerrainEnabled, uTerrainDistance, uTerrainStrength, uTerrainMaterials, uTerrainGeometry;
// Branch only on uniforms. Explicit gradients and clamped UVs are defined at
// the pilot edge too; no implicit-LOD derivatives inside a per-pixel branch.
float terrainWeightAt(vec2 p) {
  vec2 edge = min(p - uTerrainGrid.xy, uTerrainGrid.xy + uTerrainGrid.zw - p);
  return uTerrainReady * uTerrainEnabled * (1. - smoothstep(${TERRAIN_FADE.start.toFixed(1)}, ${TERRAIN_FADE.end.toFixed(1)}, uTerrainDistance))
    * smoothstep(0., .65, min(edge.x, edge.y));
}
void terrainRead(vec2 p, vec2 dx, vec2 dy, out vec2 slope, out vec4 features) {
  slope = vec2(0.); features = vec4(0., 0., 0., 1.);
  if (uTerrainReady * uTerrainEnabled < .001 || uTerrainDistance >= ${TERRAIN_FADE.end.toFixed(1)}) return;
  vec2 uv = (p - uTerrainGrid.xy) / uTerrainGrid.zw;
  vec4 encoded = textureGrad(uTerrainNormal, uv, dx / uTerrainGrid.zw, dy / uTerrainGrid.zw);
  vec4 gradients = (encoded * 255. - 128.) / 127.;
  float fine = (1. - smoothstep(${TERRAIN_FADE.fineStart.toFixed(1)}, ${TERRAIN_FADE.fineEnd.toFixed(1)}, uTerrainDistance))
    * (1. - smoothstep(.016, .06, length(abs(dx) + abs(dy))));
  slope = gradients.zw * uTerrainScales.y * mix(1., .2, uTerrainGeometry) + gradients.xy * uTerrainScales.x * fine;
  features = textureGrad(uTerrainFeatures, uv, dx / uTerrainGrid.zw, dy / uTerrainGrid.zw);
}
`;
