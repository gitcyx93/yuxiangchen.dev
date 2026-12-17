import {makeForestWorkerPacker,nativeForestSource} from './forest-source.js';
import {NativeForestGPU} from './forest-gpu.js';

// The map core owns publication, projection, the shared Frame, and command
// submission. This adapter only packs an exact forest generation and builds
// resources for the attachment format requested by that core.
export function makeNativeForestAdapter(scene,{makeGPU=(d,frame)=>new NativeForestGPU(d,frame),pack=makeForestWorkerPacker(),
  readSource=nativeForestSource,now=()=>performance.now(),visible=()=>true,requested=true}={}){
  let gpu,deviceOwner,frameOwner,epoch=0;
  const sourceOf=()=>readSource(scene);
  const rejectReason=ctx=>{
    const source=sourceOf();
    if(!requested)return 'forest-opt-in-off';
    if(ctx.scene!==scene||!visible(ctx))return 'layer-hidden';
    if(source?.invalid)return 'source-removed';
    if(!source?.rows.size||!source.members.size)return 'no-published-tiles';
    if(now()-source.changedAt<120)return 'streaming-settle';
    return null;
  };
  return {
    get revision(){return sourceOf()?.generation??0;},
    rejectReason,
    rejected:()=>({...sourceOf()?.rejected}),
    async prepare(scope){
      const {device,frameBuffer,format}=scope,source=sourceOf();
      if(rejectReason(scope)||!device||!frameBuffer||!format?.color||!format.depth||!format.samples)return null;
      const revision=source.generation,rows=[...source.rows],ids=rows.map(([id])=>id),members=new Set(source.members);
      if(!members.size||[...members].some(o=>o.parent!==scene))return null;
      if(device!==deviceOwner||frameBuffer!==frameOwner){gpu=makeGPU(device,frameBuffer);deviceOwner=device;frameOwner=frameBuffer;}
      const boundGPU=gpu,boundEpoch=epoch;
      const fresh=()=>boundEpoch===epoch&&boundGPU===gpu&&sourceOf()===source&&!source.invalid&&revision===source.generation;
      let packet;
      try{packet=await pack(rows,revision);}catch(e){if(!fresh())return null;throw e;}
      if(!fresh())return null;
      if(packet.kind!=='forest-packed'||packet.generation!==revision||!Array.isArray(packet.memberIds)||
          packet.memberIds.length!==ids.length||!ids.every((id,i)=>packet.memberIds[i]===id))throw Error('原生森林接管回执不符');
      const built=await boundGPU.build(packet,format);
      if(!fresh()){
        // A discarded build may have issued queue.writeBuffer calls even
        // though its bundle never reached the core. Retire after those writes.
        device.queue.onSubmittedWorkDone().then(built.destroy,built.destroy);
        return null;
      }
      return {revision,bundle:built.bundle,encode:built.encode,commitCull:built.commitCull,members,dispose:built.destroy,
        stats:{tiles:ids.length,pages:ids.length,instances:built.instances,batches:built.batches}};
    },
    // The core can drop a scene and later return to the same registration.
    // The next prepare gets a fresh Worker/GPU cache; the core owns old jobs.
    dispose(){epoch++;gpu=deviceOwner=frameOwner=null;pack.dispose?.();},
  };
}
