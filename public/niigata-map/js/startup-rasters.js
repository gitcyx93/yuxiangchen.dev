import { fetchResource } from './resource-loader.js';
// Two fixed byte rasters; the original Canvas paths remain the fallback. Regenerate after changing their inputs:
//   node tools/build-startup-rasters.mjs
// The key covers the data, projection and raster code. Missing, stale or damaged data never blocks the map.
export function rasterLand(rings, box) {
  const [w, e, s, n] = box, st = .002, W = Math.ceil((e - w) / st), H = Math.ceil((n - s) / st);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff';
  rings.forEach(r => {
    g.beginPath(); r.forEach(([lo, la], i) => {
      const a = (lo - w) / st, b = (n - la) / st;
      i ? g.lineTo(a, b) : g.moveTo(a, b);
    }); g.closePath(); g.fill();
  });
  const px = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  return { data: m, W, H, w, n, st };
}

export function rasterSea(rings, P) {
  const N=2048, half=50, canvas=document.createElement('canvas'); canvas.width=canvas.height=N;
  const g=canvas.getContext('2d'), land=document.createElement('canvas'); land.width=land.height=N;
  const ctx=land.getContext('2d');
  ctx.fillStyle='#000';ctx.fillRect(0,0,N,N);ctx.fillStyle='#fff';ctx.strokeStyle='#fff';ctx.lineJoin='round';
  ctx.lineWidth=2*.52/100*N;
  rings.forEach(r=>{
    ctx.beginPath();r.forEach(([lon,lat],i)=>{const [x,z]=P(lon,lat), a=(x+half)/100*N,b=(z+half)/100*N;i?ctx.lineTo(a,b):ctx.moveTo(a,b);});ctx.closePath();ctx.fill();ctx.stroke();
  });
  g.globalCompositeOperation='lighter';
  [[2,'red'],[13,'lime']].forEach(([blur,color])=>{
    const c=document.createElement('canvas');c.width=c.height=N;const q=c.getContext('2d');
    // Opaque black underneath the blur prevents coloured transparent borders from becoming false coasts.
    q.fillStyle='#000';q.fillRect(0,0,N,N);
    q.filter=`blur(${blur}px)`;q.drawImage(land,0,0);q.filter='none';q.globalCompositeOperation='multiply';q.fillStyle=color;q.fillRect(0,0,N,N);g.drawImage(c,0,0);
  });
  const rgba=g.getImageData(0,0,N,N).data, rg=new Uint8Array(N*N*2);
  for(let i=0,j=0;i<rgba.length;i+=4,j+=2){rg[j]=rgba[i];rg[j+1]=rgba[i+1];}
  return { data: rg, W: N, H: N };
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function startupRasterKey({ rings, box, P, C0, K, KX }) {
  const source = fn => fn.toString().replace(/\r\n?/g, '\n');
  return sha256(new TextEncoder().encode(JSON.stringify({
    format: 1, rings, box, projection: source(P), constants: [C0, K, KX],
    land: source(rasterLand), sea: source(rasterSea)
  })));
}

// Both request and decode have a bounded wait. An optional shared AbortSignal can impose an overall deadline.
async function bounded(task, { signal, timeoutMs = 500 } = {}) {
  if (signal?.aborted) return null;
  const controller = new AbortController();
  let timer, abort;
  const stopped = new Promise(resolve => {
    abort = () => { controller.abort(); resolve(null); };
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(abort, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => task(controller.signal)).catch(() => null), stopped]);
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
  }
}

// Keep the prefetch alive while the essential data downloads. Once that data is ready, loadStartupRasters
// still limits the extra wait/decode to 500 ms; the shared signal then cancels any unfinished request.
export function fetchStartupRasters({ url = new URL('../data/startup-rasters.json', import.meta.url), timeoutMs = 10000, ...options } = {}) {
  return fetchResource(url, { ...options, timeoutMs, optional: true, fallback: null });
}

export function loadStartupRasters(source, inputs, options) {
  return bounded(async signal => {
    if (!globalThis.crypto?.subtle || typeof DecompressionStream !== 'function') return null;
    const cached = await source;
    if (!cached || cached.format !== 1 || signal.aborted) return null;
    const [w, e, s, n] = inputs.box, st = .002, W = Math.ceil((e - w) / st), H = Math.ceil((n - s) / st);
    const seaW = 2048, seaH = 2048, landBytes = W * H, rawLength = landBytes + seaW * seaH * 2;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(rawLength) ||
        cached.landWidth !== W || cached.landHeight !== H || cached.seaWidth !== seaW || cached.seaHeight !== seaH ||
        typeof cached.gzip !== 'string' || !/^[a-f0-9]{64}$/.test(cached.sha256) ||
        cached.key !== await startupRasterKey(inputs) || signal.aborted) return null;
    const packed = Uint8Array.from(atob(cached.gzip), c => c.charCodeAt(0));
    const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'), { signal }).getReader();
    const bytes = new Uint8Array(rawLength);
    let offset = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (signal.aborted || offset + value.length > rawLength) return null;
        bytes.set(value, offset); offset += value.length;
      }
    } finally {
      reader.cancel().catch(() => {}); reader.releaseLock();
    }
    if (signal.aborted || offset !== rawLength || await sha256(bytes) !== cached.sha256 || signal.aborted) return null;
    return {
      land: { data: bytes.subarray(0, landBytes), W, H, w, n, st },
      sea: { data: bytes.subarray(landBytes), W: seaW, H: seaH }
    };
  }, options);
}
