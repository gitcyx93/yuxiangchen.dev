// Shared by the live panel and scripted scenes. No map, DOM or storage dependencies.
// Frame intervals are delivered cadence; CPU measures update/submission, GPU measures
// only the commands between beginGPU() and endFrame(). Memory values are object counts.
const COUNTERS = ['calls', 'triangles', 'geometries', 'textures', 'programs'];
const round = n => Math.round(n * 100) / 100;

function stats(values) {
  const a = values.filter(n => Number.isFinite(n) && n >= 0).sort((a, b) => a - b), n = a.length;
  return { samples: n, mean: n ? round(a.reduce((sum, v) => sum + v, 0) / n) : null,
    p50: n ? round(a[Math.ceil(n * .5) - 1]) : null,
    p95: n ? round(a[Math.ceil(n * .95) - 1]) : null, max: n ? round(a[n - 1]) : null };
}

function summarize(samples, gpuStatus) {
  const intervals = samples.map(s => s.frame), stages = new Set(samples.flatMap(s => Object.keys(s.stages)));
  const gpu = stats(gpuStatus === 'disjoint' || gpuStatus === 'context-lost' ? [] : samples.map(s => s.gpu));
  return {
    frames: samples.length, frame: stats(intervals), cpu: stats(samples.map(s => s.cpu)),
    gpu: { ...gpu, status: gpuStatus || (gpu.samples ? 'measured' : 'unavailable') },
    stages: Object.fromEntries([...stages].map(k => [k, stats(samples.map(s => s.stages[k] || 0))])),
    ...Object.fromEntries(COUNTERS.map(k => [k, stats(samples.map(s => s[k]))])),
    slowFrames: intervals.filter(n => n > 33).length, slowFrameMs: 33
  };
}

export function createPerfRecorder({ gl = null, now = () => performance.now(), metadata = () => ({}), limits = {} } = {}) {
  const cap = (n, fallback) => Number.isInteger(n) && n > 0 ? n : fallback;
  const maxSamples = cap(limits.samples, 20000), maxQueries = cap(limits.queries, 8);
  const ring = new Array(cap(limits.live, 240));
  let live = false, disposed = false, cursor = 0, count = 0, previous = null, frame = null, boundary = 0;
  let capture = null, nextId = 0, lastReport = null, drainTimer = null;
  let ext, currentQuery = null, pending = [], disjoint = false, liveInvalid = null;

  function timerExtension() {
    if (ext === undefined) ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') || null;
    return ext;
  }
  function clearQueries(endActive = true) {
    if (currentQuery) {
      if (endActive) gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.deleteQuery(currentQuery.q); currentQuery = null;
    }
    for (const p of pending) gl.deleteQuery(p.q);
    pending = [];
  }
  function resetLive() { ring.fill(undefined); cursor = count = 0; liveInvalid = null; }
  function recent() {
    const out = [], cutoff = now() - 1000;
    for (let i = 0; i < count; i++) {
      const s = ring[(cursor - count + i + ring.length) % ring.length];
      if (s.start >= cutoff) out.push(s);
    }
    return out;
  }
  function finish(status, reason) {
    if (!capture) return null;
    const c = capture; capture = null;
    clearTimeout(drainTimer); drainTimer = null;
    const report = { schema: 1, status, ...(reason ? { reason } : {}), label: c.label,
      startedAt: c.startedAt, requestedMs: c.requestedMs, durationMs: round((c.end ?? now()) - c.start),
      firstFrameMs: c.firstFrameMs, metadata: c.metadata,
      summary: summarize(c.samples, c.gpuInvalid || (!ext ? 'unsupported' : null)) };
    lastReport = report;
    if (!live) { clearQueries(); previous = null; frame = null; }
    c.resolve(report);
    return report;
  }
  function invalidateGPU(reason) {
    liveInvalid = reason;
    for (const s of ring) if (s) s.gpu = null;
    if (capture) {
      capture.gpuInvalid = reason;
      for (const s of capture.samples) s.gpu = null;
    }
    clearQueries(reason !== 'context-lost');
  }
  function pollGPU() {
    if (!ext) return;
    if (gl.isContextLost?.()) { invalidateGPU('context-lost'); finish('cancelled', 'context-lost'); return; }
    disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT);
    if (disjoint) invalidateGPU('disjoint');
    else {
      pending = pending.filter(p => {
        if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) return true;
        const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
        if (Number.isFinite(ms) && ms >= 0) { p.sample.gpu = ms; liveInvalid = null; }
        gl.deleteQuery(p.q); return false;
      });
    }
    if (capture?.end != null && !pending.some(p => p.sample.recordId === capture.id)) finish('complete');
  }
  function drain() {
    if (!capture) return;
    // Read asynchronously: never gl.finish(), busy-wait, or force GPU/CPU synchronization.
    if (capture.gpuInvalid || !pending.some(p => p.sample.recordId === capture.id)) finish('complete');
    else drainTimer = setTimeout(() => { pollGPU(); finish('complete'); }, 250);
  }

  return {
    get active() { return !disposed && (live || !!capture); },
    get recording() { return !!capture; },
    get lastReport() { return lastReport; },
    setLive(enabled) {
      if (disposed || live === !!enabled) return;
      live = !!enabled; resetLive();
      if (live) timerExtension();
      else if (!capture) { clearQueries(); frame = null; previous = null; }
    },
    beginFrame(timestamp) {
      if (disposed || (!live && !capture)) return;
      pollGPU();
      if (!live && (!capture || capture.end != null)) return;
      const start = now(), delta = previous == null ? null : timestamp - previous;
      previous = Number.isFinite(timestamp) ? timestamp : null;
      frame = { start, frame: Number.isFinite(delta) && delta > 0 ? delta : null, cpu: 0, gpu: null,
        stages: Object.create(null), recordId: capture?.end == null ? capture?.id : null };
      boundary = start;
    },
    // Each mark closes the named section since beginFrame() or the preceding mark.
    mark(name) {
      if (!frame) return;
      const t = now();
      frame.stages[name] = (frame.stages[name] || 0) + Math.max(0, t - boundary); boundary = t;
    },
    beginGPU() {
      if (!frame || currentQuery || !timerExtension() || disjoint || pending.length >= maxQueries) return;
      if (capture?.gpuInvalid && !live) return;
      const q = gl.createQuery();
      if (q) { gl.beginQuery(ext.TIME_ELAPSED_EXT, q); currentQuery = { q, sample: frame }; }
    },
    endFrame(info = {}) {
      if (!frame) return;
      const s = frame, end = now(); frame = null;
      s.cpu = Math.max(0, end - s.start);
      const other = Math.max(0, end - boundary);
      if (other) s.stages.other = (s.stages.other || 0) + other;
      for (const k of COUNTERS) s[k] = Number.isFinite(info[k]) ? info[k] : null;
      if (currentQuery) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(currentQuery); currentQuery = null; }
      if (live) { ring[cursor] = s; cursor = (cursor + 1) % ring.length; count = Math.min(count + 1, ring.length); }
      if (capture && capture.end == null && s.recordId === capture.id) {
        capture.samples.push(s);
        capture.firstFrameMs ??= round(end - capture.start);
        if (end - capture.start >= capture.requestedMs) { capture.end = end; drain(); }
        else if (capture.samples.length >= maxSamples) finish('cancelled', 'sample-limit');
      }
    },
    snapshot() { return summarize(recent(), liveInvalid || (!ext ? 'unsupported' : null)); },
    record({ seconds = 10, label = '', metadata: extra = {} } = {}) {
      if (disposed) return Promise.reject(new Error('Performance recorder is disposed'));
      if (capture) return Promise.reject(new Error('A performance recording is already running'));
      if (!Number.isFinite(seconds) || seconds < 1 || seconds > 60) return Promise.reject(new RangeError('Record for 1–60 seconds'));
      // Take a value snapshot: later camera/option changes must not rewrite the report's starting conditions.
      const environment = JSON.parse(JSON.stringify({ ...metadata(), ...extra }));
      timerExtension();
      return new Promise(resolve => {
        capture = { id: ++nextId, start: now(), startedAt: new Date().toISOString(), requestedMs: seconds * 1000,
          firstFrameMs: null, end: null, label, metadata: environment, samples: [], gpuInvalid: null, resolve };
      });
    },
    cancel(reason = 'cancelled') {
      clearQueries(); frame = null; previous = null;
      return finish('cancelled', reason);
    },
    dispose() {
      live = false; this.cancel('disposed'); clearQueries(); resetLive(); disposed = true;
    }
  };
}
