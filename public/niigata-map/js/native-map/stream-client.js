// The loader is constructed only by the experimental native renderer. One
// request per visible page allows the owner to pace both CPU work and uploads.
export function createNativeMapStream({ WorkerClass = globalThis.Worker, timeoutMs = 30000 } = {}) {
  if (!WorkerClass) throw new Error('浏览器不支持地图后台加载');
  const worker = new WorkerClass(new URL('./stream-worker.js', import.meta.url), { type:'module', name:'native-map-tiles' });
  const pending = new Map();
  let nextId = 1, stopped = null;
  const fail = error => {
    if (stopped) return;
    stopped = error;
    worker.terminate();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); }
    pending.clear();
  };
  worker.addEventListener('error', event => fail(new Error(event.message || '地图后台任务异常')));
  worker.addEventListener('messageerror', () => fail(new Error('地图后台数据无法读取')));
  worker.addEventListener('message', ({ data }) => {
    if (!data || !pending.has(data.id)) return;
    const p = pending.get(data.id); pending.delete(data.id); clearTimeout(p.timer);
    if (data.error) p.reject(new Error(data.error));
    else p.resolve(data.result);
  });
  function request(op, payload = {}, transfer = []) {
    if (stopped) return Promise.reject(stopped);
    // Do not let two rapidly moving cameras grow an unlimited queue in the worker.
    if (pending.size >= 8) return Promise.reject(new Error('地图后台队列已满'));
    const id = nextId++;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => fail(new Error('地图后台任务逾时')),timeoutMs);
      pending.set(id,{ timer,resolve,reject });
      try { worker.postMessage({ id,op,...payload },transfer); }
      catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
    });
  }
  return {
    openFields({ fieldsURL = new URL('../../data/fields-layout.json',import.meta.url), terrainURL = new URL('../../data/terrain-surface.json',import.meta.url), surface, layout, plots, sink, bury = false } = {}) {
      return request('openFields',{ fieldsURL:String(fieldsURL), terrainURL:String(terrainURL), surface, layout, plots, sink, bury },transferBuffers(plots));
    },
    openHouses(input) { return request('openHouses', { input }, transferBuffers(input)); },
    packForest(input) { return request('packForest', { input }, transferBuffers(input)); },
    read(stream,key) { return request('read',{ stream,key }); },
    close(stream) { return request('close',{ stream }); },
    dispose() { fail(new DOMException('地图流式加载已关闭','AbortError')); },
  };
}

// Only buffers actually owned by a packet cross the boundary. Typed views
// with a shared backing array are transferred together, exactly once.
export function transferBuffers(packet) {
  const found = new Set();
  function scan(value) {
    if (value instanceof ArrayBuffer) found.add(value);
    else if (ArrayBuffer.isView(value)) { if (value.buffer instanceof ArrayBuffer) found.add(value.buffer); }
    else if (value && typeof value==='object') for (const item of Object.values(value)) scan(item);
  }
  scan(packet); return [...found];
}
