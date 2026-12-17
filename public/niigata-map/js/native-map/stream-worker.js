import { openFieldTiles } from './stream-fields.js';
import { openHouseTiles } from './stream-houses.js';
import { transferBuffers } from './stream-client.js';
import { packForestTiles } from './forest/stream-forest.js';

export function serveNativeMapWorker(port, { fetchSource = fetch } = {}) {
  const streams = new Map();
  let nextStream = 1, opening = 0;
  async function dispatch(data) {
    let result;
    switch(data.op) {
      case 'openFields':
      case 'openHouses': {
        if (streams.size+opening>=4) throw new RangeError('地图后台数据源过多');
        opening++;
        try {
          const source = data.op==='openFields' ? await openFieldTiles(data,fetchSource) : openHouseTiles(data.input);
          const stream = nextStream++;
          streams.set(stream,source);
          result={stream,catalog:source.catalog};
        } finally { opening--; }
        break;
      }
      case 'packForest': result=packForestTiles(data.input); break;
      case 'read': {
        const source=streams.get(data.stream);
        if (!source) throw new RangeError('地图后台数据源已关闭');
        result=source.read(data.key);
        break;
      }
      case 'close': result=streams.delete(data.stream); break;
      default: throw new TypeError('未知的地图后台任务');
    }
    return result;
  }
  port.addEventListener('message', async ({ data }) => {
    if (!Number.isSafeInteger(data?.id)) return;
    try {
      const result=await dispatch(data);
      port.postMessage({id:data.id,result},transferBuffers(result));
    } catch (error) {
      port.postMessage({id:data.id,error:String(error?.message || error)});
    }
  });
  port.start?.();
}

if (typeof WorkerGlobalScope!=='undefined' && globalThis instanceof WorkerGlobalScope) serveNativeMapWorker(globalThis);
