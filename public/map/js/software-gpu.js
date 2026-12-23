// Is this browser drawing with a software rasteriser (a cloud container, a remote desktop, a virtual machine with no
// graphics card)? There the map's own shaders take seconds a frame, and WebGPU may lose its device at the first picture:
// renderer-backend.js then starts on WebGL at once, and quality.js draws the simplified scene (software-scene.js).
// The answer is needed before quality.js fixes its constants, which is long before the map has a renderer, so it is
// asked here, synchronously, of a throwaway 1 × 1 WebGL context. No imports: quality.js loads this first.
//   globalThis.NIIGATA_SOFTWARE_GPU   the rasteriser's name, or '' on a real graphics card. Set before the page's
//                                     scripts run (tools/lib/page.cjs sets ''), it is used as it stands.
//   ?software=off                     never asked, never the simplified scene
// Only a name that says "software" counts: a renderer that hides its name stays on the ordinary path.
const NAMES = /swiftshader|llvmpipe|lavapipe|softpipe|software rasterizer|microsoft basic render/i;
export const softwareRendererName = name => NAMES.test(String(name ?? '')) ? String(name) : '';
export function probeSoftwareGPU(scope = globalThis) {
  if (new URLSearchParams(scope.location?.search || '').get('software') === 'off') return '';
  if (typeof scope.NIIGATA_SOFTWARE_GPU === 'string') return scope.NIIGATA_SOFTWARE_GPU;
  // Apple devices never get the extra context: their one known virtual adapter has its own rule (renderer-backend.js
  // chromiumMetalCompatibility). Node tests have no canvas to ask.
  if (/Macintosh|iPhone|iPad/.test(scope.navigator?.userAgent || '') || typeof scope.document?.createElement !== 'function') return '';
  let gl;
  try {
    const canvas = scope.document.createElement('canvas');
    canvas.width = canvas.height = 1;
    gl = canvas.getContext('webgl2', { antialias: false }) || canvas.getContext('webgl', { antialias: false });
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return softwareRendererName(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch { return ''; /* Without a positive name, the ordinary path. */ }
  finally { try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* the context is dropped with its canvas */ } }
}
globalThis.NIIGATA_SOFTWARE_GPU = probeSoftwareGPU();
