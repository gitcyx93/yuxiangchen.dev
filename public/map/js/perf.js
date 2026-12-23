// Shared recorder for agent captures and the collapsed-by-default performance panel.
// Tools call niigataMap.agent.record/run from a browser or tools/map.cjs.
import { renderer, camera, controls } from './scene.js';
import { S } from './state.js';
import { palette } from './seasons.js';
import { PAINT } from './ground.js';
import { createPerfRecorder } from './perf-recorder.js';
import { devError } from './dev-text.js';

let agent = null;
let captureSize = null;
const gl = renderer.isWebGLRenderer ? renderer.getContext() : null;
const recorder = createPerfRecorder({ gl, metadata });
let panelActive=false, panelEpoch=0, gpuPending=false, gpuMs=null, previousTimestamp;
const webGPUTimer=()=>renderer.backend?.isWebGPUBackend && renderer.backend.device?.features?.has('timestamp-query');

export function setPerfTelemetry(active){
  if(panelActive===active)return;
  panelActive=active;panelEpoch++;gpuMs=null;recorder.setLive(active);
  if(active&&webGPUTimer()){
    previousTimestamp=renderer.backend.trackTimestamp;
    renderer.backend.trackTimestamp=true;
  }else if(!active&&previousTimestamp!==undefined){
    renderer.backend.trackTimestamp=previousTimestamp;previousTimestamp=undefined;
  }
}

export function samplePerfTelemetry(){
  if(!panelActive)return null;
  const summary=recorder.snapshot(),webgpu=!!renderer.backend?.isWebGPUBackend;
  if(webGPUTimer()&&!gpuPending&&renderer.backend.timestampQueryPool?.render){
    const epoch=panelEpoch;gpuPending=true;
    // r186 reports the last completed render frame, not elapsed CPU time.
    renderer.resolveTimestampsAsync('render').then(ms=>{
      if(epoch===panelEpoch&&Number.isFinite(ms)&&ms>=0)gpuMs=ms;
    }).catch(()=>{if(epoch===panelEpoch)gpuMs=null;}).finally(()=>{gpuPending=false;});
  }
  return {frameMs:summary.frame.p50,cpuMs:summary.cpu.p50,gpuMs:summary.frames?(webgpu?gpuMs:summary.gpu.p50):null,
    gpuScope:webgpu?'渲染通道':'渲染提交区间',draws:summary.calls.p50};
}
const viewportKey = () => [innerWidth, innerHeight, renderer.getPixelRatio()].join('/');
const captureKey = adaptive => adaptive ? [innerWidth, innerHeight].join('/') : viewportKey();

export function startupReport() {
  const marks = performance.getEntriesByType('mark').filter(m => m.name.startsWith('niigata:'));
  const phases = ['boot', 'modules', 'data', 'ground', 'early-frame', 'world', 'models', 'fields', 'details', 'banks', 'ready', 'first-frame'];
  let previous = 0;
  const stages = {};
  for (const name of phases) {
    const mark = marks.find(m => m.name === 'niigata:' + name);
    if (mark) {
      stages[name] = +(mark.startTime - previous).toFixed(1);
      previous = mark.startTime;
    }
  }
  return {
    totalMs: +previous.toFixed(1),
    rasters: marks.some(m => m.name === 'niigata:rasters:hit') ? 'hit' : 'fallback',
    stages
  };
}

function metadata() {
  const debug = gl?.getExtension('WEBGL_debug_renderer_info');
  const gpuName = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER)
    : renderer.backend.adapter?.info?.description || renderer.backend.device?.adapterInfo?.description || 'WebGPU';
  return {
    build: globalThis.NIIGATA_BUILD || { branch: 'unversioned', commit: null, dirty: null },
    environment: {
      browser: navigator.userAgent, renderer: gpuName, viewport: [innerWidth, innerHeight],
      pixelRatio: renderer.getPixelRatio(),
      clock: typeof window.__step === 'function' ? 'manual' : 'realtime',
      softwareRenderer: /swiftshader|llvmpipe|software|softpipe/i.test(gpuName)
    },
    view: { position: camera.position.toArray(), target: controls.target.toArray() },
    season: S.season, palette, paint: PAINT.value,
    effects: agent?.effectValues() || {}, startup: startupReport()
  };
}

export function initPerfTools(api) { agent = api; }

export async function recordPerformance(options = {}) {
  if (recorder.recording) throw devError('error.recording');
  if (document.hidden) throw devError('error.hidden');
  if (typeof window.__step === 'function') throw devError('error.manualClock');
  // The native-DPR benchmark observes in-app resolution changes instead of interrupting on them.
  const adaptive = options.allowAdaptiveResolution === true, key = captureKey(adaptive);
  captureSize = { adaptive, key };
  try {
    return await recorder.record({ ...options, metadata: { ...options.metadata, captureSize: viewportKey() } });
  } finally {
    captureSize = null;
  }
}
export const cancelPerformance = reason => recorder.cancel(reason);
export const isPerformanceRecording = () => recorder.recording;
export function perfBegin(now) {
  if (recorder.recording && captureSize && captureSize.key !== captureKey(captureSize.adaptive)) interrupt('viewport-change');
  recorder.beginFrame(now);
}
export const perfStage = name => recorder.mark(name);
export const perfRenderBegin = () => recorder.beginGPU();
export function perfEnd() {
  if (!recorder.active) return;
  recorder.endFrame({ ...renderer.info.render, ...renderer.info.memory,
    calls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
    programs: renderer.info.programs?.length ?? null });
}
function interrupt(reason) { agent?.cancel(reason); recorder.cancel(reason); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt('hidden');
});
addEventListener('resize', () => interrupt('resize'));
renderer.domElement.addEventListener('webglcontextlost', () => interrupt('context-lost'));
