import { layerShown } from '../far-layers.js';
import { registerNativeMapLayer } from './layers.js';
import { NativeLandGPU, validateLandFieldPage } from './land-gpu.js';
import { createNativeMapStream } from './stream-client.js';
import { SNOW_LOOK } from '../snow-cover.js';

const MAX_FIELD_PAGES=1024, MAX_FIELD_BYTES=256*1024*1024;

// The common bridge owns per-format readiness, revisions and fallback. Fields
// and ground share their small style uniform and Worker, never a second pass.
export function registerNativeLandAdapters(scene,source,{makeGPU=(d,f)=>new NativeLandGPU(d,f),streamFactory=createNativeMapStream}={}) {
  let session;
  function acquire(name,device,frameBuffer){
    session??={device,frameBuffer,users:new Set(),pending:0,closed:false};
    session.users.add(name);session.pending++;
    return session;
  }
  function releaseGPU(s){
    if(!s.closed||s.pending||!s.gpu)return;
    const release=()=>s.gpu.dispose();
    Promise.resolve(s.device.queue.onSubmittedWorkDone()).then(release,release);
  }
  async function fieldRows(s, fields) {
    if(s.cachedField?.source===fields)return s.cachedField.rows;
    const stream=s.stream??=streamFactory();
    const {stream:id,catalog}=await stream.openFields({surface:fields.surface,layout:'model-paddy',plots:fields.plots?.slice(),sink:fields.sink,bury:SNOW_LOOK.on}); // (bury: 地面线 12-10, field-policy.js FIELD_BURY)
    const rows=[];let bytes=0, count=0;
    try {
      if(!Array.isArray(catalog)||!catalog.length||catalog.length>MAX_FIELD_PAGES||
          new Set(catalog.map(page=>page?.key)).size!==catalog.length)throw Error('原生田块目录无效');
      for(const {key,count:plots} of catalog) {
        if(s.closed)return null;
        if(fields.plots&&(!Number.isSafeInteger(plots)||plots<1))throw Error('原生田块目录数量无效');
        count+=plots??0;
        const page=validateLandFieldPage(await stream.read(id,key));
        if(page.key!==key)throw Error('原生田块回执不符');
        bytes+=page.vertices.byteLength+page.indices.byteLength;
        if(bytes>MAX_FIELD_BYTES)throw Error('原生田块页超出预算');
        rows.push(page);
      }
      if(fields.plots&&count!==fields.plots.length/13)throw Error('原生田块目录与实铺数量不符');
      if(!s.closed&&source.fields===fields)s.cachedField={source:fields,rows};
      return rows;
    } finally {if(!s.closed)await stream.close(id).catch(()=>{});}
  }
  async function prepare(name,kind,scope,load,members,instances,current) {
    const {device,frameBuffer,format}=scope,s=acquire(name,device,frameBuffer);
    try {
      const rows=await load(s);
      if(s.closed||!rows?.length||!current())return null;
      const gpu=s.gpu??=makeGPU(device,frameBuffer);
      const layer=await gpu.build(kind,rows,format);
      // Currentness is rechecked by the shared bridge before publication.
      return {bundle:layer.bundle,bundlesFor:receiver=>{const b=layer.bundleFor(receiver);return b?[b]:null;},members,stats:{pages:layer.pages,instances},dispose:layer.destroy,commitCull:layer.commitCull,
        encode(encoder,inputs){
          // The same prelude inputs identify one synchronous frame across
          // fields and dry terrain; the session owns their shared style UBO.
          if(s.styledInputs!==inputs){gpu.updateStyle(inputs.clock,inputs.light);s.styledInputs=inputs;}
          layer.encode(encoder,inputs);
        }};
    }finally{s.pending--;releaseGPU(s);}
  }
  function dispose(name) {
    const s=session;
    if(!s?.users.delete(name)||s.users.size)return;
    session=null;s.closed=true;s.stream?.dispose();s.cachedField=null;releaseGPU(s);
  }
  const fields=registerNativeMapLayer(scene,'fields',{
    get revision(){return source.fieldGeneration;},
    rejectReason:()=>!source.fields?'no-field-source':!layerShown('fields')?'layer-hidden':
      ![...source.fields.roots].some(o=>o.parent===scene&&o.visible)?'stock-roots-hidden':null,
    rejected:()=>({...source.fieldRejected}),
    prepare(scope){
      const fields=source.fields;if(!fields)return null;
      return prepare('fields','field',scope,s=>fieldRows(s,fields),fields.members,fields.plots?.length/13||0,()=>source.fields===fields);
    },dispose:()=>dispose('fields'),
  });
  const ground=registerNativeMapLayer(scene,'terrain',{
    get revision(){return source.groundGeneration;},
    rejectReason:()=>!(source.ground.size>(source.groundRejected?.['paddy-cutout']??0))?'no-dry-tile':!layerShown('terrain')?'layer-hidden':null,
    rejected:()=>({...source.groundRejected}),
    prepare(scope){
      const rows=[...source.ground.values()].filter(row=>!row.sunk), generation=source.groundGeneration;
      return prepare('terrain','ground',scope,()=>rows,new Set(rows.map(row=>row.mesh)),rows.length,()=>source.groundGeneration===generation);
    },dispose:()=>dispose('terrain'),
  });
  return ()=>{fields();ground();};
}
