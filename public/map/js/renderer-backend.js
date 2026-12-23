// The map selects native WebGPU when available and retains WebGL compatibility.
// WebGLNodesHandler lets those node materials coexist with the remaining GLSL
// hooks. A successful WebGPURenderer.init() alone does not prove WebGPU: Three
// can initialize its WebGL fallback, which strict probes must report as failure.
import { WebGLRenderer } from 'three';
import { MapWebGLNodesHandler } from './webgl-node-bindings.js';

const defaults = {
  WebGLRenderer,
  WebGLNodesHandler: MapWebGLNodesHandler,
  loadWebGPU: () => import('three/webgpu'),
  compatibilityReason: () => chromiumMetalCompatibility() || softwareCompatibility(),
  gpuAvailable: () => typeof globalThis.navigator?.gpu?.requestAdapter === 'function'
};

// A Metal command timeout on Apple's virtual adapter can make Chromium block
// further graphics contexts for the whole page. Detect this specific driver
// while WebGL is still available. Strict WebGPU always exercises the driver.
export function chromiumMetalCompatibility(navigator = globalThis.navigator, document = globalThis.document) {
  if (!/Macintosh/.test(navigator?.userAgent) || !/Chrom(?:e|ium)\//.test(navigator?.userAgent) || !document) return null;
  let gl;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    gl = canvas.getContext('webgl2', { antialias: false });
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (ext && /Apple Paravirtual/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) {
      return 'Chromium / Apple Paravirtual Metal';
    }
  } catch { /* Without a positive driver identity, try the normal backend. */ }
  finally { gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
  return null;
}
// A software rasteriser (software-gpu.js names it) draws the map's WebGPU path a frame every few seconds, and in a
// headless browser that composites in software the device is lost at the first picture, after which the page reloads
// on WebGL anyway. Start there. Only `auto` asks: ?backend=webgpu still exercises WebGPU.
export function softwareCompatibility(scope = globalThis) {
  const name = scope.NIIGATA_SOFTWARE_GPU;
  return typeof name === 'string' && name ? 'Software renderer: ' + name : null;
}
const nodesInstalled = new WeakSet();
const modes = new Set(['webgl', 'webgpu', 'auto']);

function disposeFailedWebGL(renderer) {
  // The legacy renderer disposes synchronously. Attach a rejection handler too
  // so an injected/test implementation cannot hide the original startup error.
  try { Promise.resolve(renderer?.dispose()).catch(() => {}); } catch { /* Preserve the startup error. */ }
}

async function disposeFailedWebGPU(renderer, initialBackend, initialized) {
  if (!renderer) return;
  const currentBackend = renderer.backend;
  const quietDispose = async value => { try { await value?.dispose?.(); } catch { /* Preserve the startup error. */ } };
  // r186 Renderer.dispose() calls setAnimationLoop(null). Before successful
  // init(), that call tries init() again and leaves its rejection unobserved.
  // Failed initialization has only backend resources, so dispose them directly.
  if (initialized) await quietDispose(renderer);
  else await quietDispose(currentBackend);
  // Three can replace its failed native backend with WebGL without disposing
  // the original backend/device. Both are owned by this unsuccessful attempt.
  if (initialBackend && initialBackend !== currentBackend) await quietDispose(initialBackend);
}

export class RendererBackendError extends Error {
  constructor(message, { code = 'webgpu-unavailable', cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'RendererBackendError';
    this.code = code;
  }
}

// Existing scenes can install the bridge after their singleton renderer exists,
// before loading material modules. Repeated calls must retain the same handler.
export function enableNodeMaterials(renderer, dependencies = {}) {
  if (nodesInstalled.has(renderer)) return renderer;
  if (renderer?.isWebGLRenderer !== true) {
    throw new RendererBackendError('TSL 兼容桥需要 WebGLRenderer。', { code: 'invalid-renderer' });
  }
  const types = { ...defaults, ...dependencies };
  renderer.setNodesHandler(new types.WebGLNodesHandler());
  nodesInstalled.add(renderer);
  return renderer;
}

// Synchronous so scene.js does not introduce top-level-await into its import
// cycles. Module imports do not construct a canvas; only this factory does.
// Dependency injection keeps startup/failure tests independent of a GPU or DOM.
export function createWebGLRenderer(options = {}, dependencies = {}) {
  const types = { ...defaults, ...dependencies };
  const renderer = new types.WebGLRenderer({ antialias: true, alpha: true, ...options });
  try {
    return enableNodeMaterials(renderer, types);
  } catch (cause) {
    disposeFailedWebGL(renderer);
    throw new RendererBackendError('无法初始化 WebGL 的 TSL 材质支持。', { code: 'tsl-init-failed', cause });
  }
}

// Read the backend that actually initialized, never infer it from the requested
// mode or navigator.gpu. A WebGPURenderer using WebGL is labelled separately
// because it does not support the map's remaining onBeforeCompile hooks.
export function rendererBackendReport(renderer, { requested, fallbackReason = null, canvasReplaced = false } = {}) {
  const native = renderer?.backend?.isWebGPUBackend === true;
  const legacy = renderer?.isWebGLRenderer === true;
  const nodeWebGL = renderer?.backend?.isWebGLBackend === true;
  const backend = native ? 'webgpu' : legacy || nodeWebGL ? 'webgl' : 'unknown';
  return Object.freeze({
    requested: requested || backend,
    backend,
    renderer: legacy ? 'WebGLRenderer' : renderer?.isWebGPURenderer ? 'WebGPURenderer' : 'unknown',
    nativeWebGPU: native,
    tsl: nodesInstalled.has(renderer) || renderer?.isWebGPURenderer === true,
    legacyShaders: legacy,
    fallbackReason,
    canvasReplaced
  });
}

// 不开口要，设备只给规范的最低值：单个缓冲 256 MB、存储绑定 128 MB。显卡肯给多少就要多少，封顶 1 GB。
export async function largeBufferLimits({ powerPreference } = {}, gpu = globalThis.navigator?.gpu) {
  try {
    const { limits } = await gpu.requestAdapter({ powerPreference, featureLevel: 'compatibility' });
    const all = ['maxBufferSize', 'maxStorageBufferBindingSize'].map(k => [k, Math.min(limits[k], 2 ** 30)]);
    return Object.fromEntries(all.filter(([, v]) => Number.isSafeInteger(v) && v > 0));
  } catch { return {}; } // 问不到就用默认值，不拦启动
}

async function createNativeWebGPU(options, dependencies) {
  if (!dependencies.gpuAvailable()) {
    throw new RendererBackendError('当前环境未提供 WebGPU。请在支持 WebGPU 的浏览器中通过 HTTPS 或 localhost 打开。');
  }
  let renderer, initialBackend, initialized = false;
  try {
    const { WebGPURenderer } = await dependencies.loadWebGPU();
    const requiredLimits = await largeBufferLimits(options);
    renderer = new WebGPURenderer({ antialias: true, alpha: true, requiredLimits, ...options, forceWebGL: false });
    initialBackend = renderer.backend;
    await renderer.init();
    initialized = true;
    if (renderer.backend?.isWebGPUBackend !== true) {
      throw new RendererBackendError('WebGPU 初始化未成功；Three.js 使用了 WebGL 后端。本次严格验证不接受该回退。', { code: 'webgpu-fell-back' });
    }
    return renderer;
  } catch (cause) {
    await disposeFailedWebGPU(renderer, initialBackend, initialized);
    if (cause instanceof RendererBackendError) throw cause;
    throw new RendererBackendError('WebGPU 初始化失败。', { code: 'webgpu-init-failed', cause });
  }
}

// Attach only the returned renderer.domElement, after this promise resolves.
// `auto` may create a fresh canvas: a canvas already bound to WebGPU cannot be
// rebound to WebGL. The map entry requests auto; strict probes request webgpu.
export async function createRenderer({ backend = 'webgl', ...options } = {}, dependencies = {}) {
  if (!modes.has(backend)) throw new RendererBackendError('未知的渲染后端：' + backend, { code: 'invalid-backend' });
  const types = { ...defaults, ...dependencies };
  if (backend === 'webgl') {
    const renderer = createWebGLRenderer(options, types);
    return { renderer, report: rendererBackendReport(renderer, { requested: backend }) };
  }
  if (options.forceWebGL === true) {
    throw new RendererBackendError('WebGPU 验证不能同时指定 forceWebGL。', { code: 'conflicting-options' });
  }
  const compatibility = backend === 'auto' && types.compatibilityReason();
  if (compatibility) {
    const renderer = createWebGLRenderer(options, types);
    return { renderer, report: rendererBackendReport(renderer, { requested: backend, fallbackReason: compatibility }) };
  }
  try {
    const renderer = await createNativeWebGPU(options, types);
    return { renderer, report: rendererBackendReport(renderer, { requested: backend }) };
  } catch (cause) {
    if (backend === 'webgpu') throw cause;
    const { canvas, context, ...fallbackOptions } = options;
    const renderer = createWebGLRenderer(fallbackOptions, types);
    return { renderer, report: rendererBackendReport(renderer, {
      requested: backend,
      fallbackReason: cause.message,
      canvasReplaced: canvas !== undefined || context !== undefined
    }) };
  }
}
