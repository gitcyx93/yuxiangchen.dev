// Isolate async device startup from scene.js and its synchronous import cycles.
import { createRenderer, chromiumMetalCompatibility, softwareCompatibility } from './renderer-backend.js';
import { installThreeDrawState } from './three-draw-state.js';
import { installWebGPUUniformUploads } from './webgpu-uniform-uploads.js';
import { LITE, LITE_MSAA, QUALITY_BUILD, SOFTWARE_GRAPHICS } from './quality.js';
const requested = new URLSearchParams(globalThis.location?.search || '').get('backend') || 'auto';
// The software tier's ground picture is the WebGL renderer's (software-scene.js). A tier that ?quality=software asks for
// on a machine with a graphics card therefore starts on WebGL too; a back end named in the address still stands.
const softwareTier = SOFTWARE_GRAPHICS ? { compatibilityReason: () => chromiumMetalCompatibility() || softwareCompatibility() || 'Software tier asked for (?quality=software)' } : {};
export const { renderer, report } = await createRenderer({ backend: requested, antialias: LITE ? LITE_MSAA : QUALITY_BUILD.aaSamples>0, alpha: true }, softwareTier);

if (report.nativeWebGPU) {
  const { installMapMaterialNodes } = await import('./map-material-nodes.js');
  installMapMaterialNodes(renderer);
  installThreeDrawState(renderer);
  installWebGPUUniformUploads(renderer);
}
