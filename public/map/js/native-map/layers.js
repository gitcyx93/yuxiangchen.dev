const byScene=new WeakMap();
const empty=new Map();
const formatKey=f=>f&&`${f.color}/${f.depth}/${f.samples}`;
export const nativeMapLayers=scene=>byScene.get(scene)??empty;

// Only layer producers register here; they must not hook Three or submit GPU
// work. Resources are prepared asynchronously, then committed as one cohort.
export function registerNativeMapLayer(scene,name,adapter) {
  if(typeof name!=='string'||!name||name==='houses'||typeof adapter?.prepare!=='function')throw Error('原生地图层注册无效');
  let layers=byScene.get(scene);if(!layers){layers=new Map();byScene.set(scene,layers);}
  if(layers.has(name)||[...layers.values()].includes(adapter))throw Error('原生地图层已注册：'+name);
  layers.set(name,adapter);
  return ()=>{if(layers.get(name)===adapter)layers.delete(name);};
}

export function makeNativeLayerStages(device,{now=()=>performance.now()}={}) {
  const states=new Map();let dead=false;
  const retire=ready=>{
    if(!ready?.dispose)return;
    const release=()=>ready.dispose();
    Promise.resolve(device.queue.onSubmittedWorkDone()).then(release,release).catch(()=>{});
  };
  const forget=s=>{states.delete(s.adapter);retire(s.ready);s.adapter.dispose?.();};
  const isCurrent=(s,revision,scene)=>!dead&&states.get(s.adapter)===s&&nativeMapLayers(scene).get(s.name)===s.adapter&&(s.adapter.revision??0)===revision;
  function gather(scene,camera,target) {
    const layers=nativeMapLayers(scene), scope={scene,camera,target}, active=[],ready=[],known=[];
    for(const s of states.values())if(layers.get(s.name)!==s.adapter)forget(s);
    for(const [name,adapter] of layers) {
      let s=states.get(adapter);
      if(!s){s={name,adapter,pending:false,ready:null,error:null,attempted:null,notBefore:0};states.set(adapter,s);}
      known.push(s);
      try{s.disabled=adapter.rejectReason?.(scope)??null;
        if(s.disabled)continue;
        if(adapter.enabled&&!adapter.enabled(scope)){s.disabled='disabled';continue;}
      }catch(e){s.error=String(e?.message??e);s.disabled='source-error';continue;}
      active.push(s);
      if(s.ready?.revision===(adapter.revision??0)){
        if(!s.ready.select)ready.push(s.ready);
        else try{
          const selection=s.ready.select(scope);
          if(selection?.members.size)ready.push({...s.ready,...selection});else s.disabled='no-stable-members';
        }catch(e){s.error=String(e?.message??e);s.disabled='selection-error';}
      }
    }
    return {scope,active,ready,known};
  }
  function stage(frame,format,frameBuffer) {
    const formatId=formatKey(format);
    if(!formatId||!frameBuffer)return;
    for(const s of frame.active) {
      const revision=s.adapter.revision??0, token=`${revision}:${formatId}`;
      if(s.pending||s.ready?.token===token||s.attempted===token||s.notBefore>now())continue;
      s.pending=true;s.error=null;
      Promise.resolve().then(()=>isCurrent(s,revision,frame.scope.scene)?s.adapter.prepare({device,frameBuffer,format,...frame.scope}):null).then(item=>{
        if(!item){s.notBefore=now()+90;return;}
        if(!isCurrent(s,revision,frame.scope.scene)){retire(item);return;}
        const bundles=item.bundles??[item.bundle];
        if(!Array.isArray(bundles)||!bundles.length||bundles.some(b=>!b)||!(item.members instanceof Set)){
          retire(item);throw Error('原生地图层未提交有效绘制与接管成员');
        }
        retire(s.ready);
        s.ready={name:s.name,adapter:s.adapter,revision,token,format:formatId,bundles,members:new Set(item.members),
          sun:item.sun,bundlesFor:item.bundlesFor?.bind(item),encode:item.encode?.bind(item),commitCull:item.commitCull?.bind(item),upload:item.upload?.bind(item),select:item.select?.bind(item),dispose:item.dispose?.bind(item),stats:item.stats??null};
      }).catch(e=>{if(isCurrent(s,revision,frame.scope.scene)){s.error=String(e?.message??e);s.attempted=token;}})
        .finally(()=>{s.pending=false;});
    }
  }
  const current=(frame,ready)=>nativeMapLayers(frame.scope.scene).get(ready.name)===ready.adapter&&
    (ready.adapter.revision??0)===ready.revision;
  return {gather,stage,formatKey,current,report(frame,drawn,format=null){
    const result={},key=formatKey(format);
    for(const s of frame.known){
      let ready=null;
      for(const r of frame.ready)if(r.name===s.name){ready=r;break;}
      const live=drawn&&!!ready;
      const reason=live?null:s.disabled??(s.error?'prepare-error':!format?'unsupported-pass':
        ready?(ready.format!==key?'format-change':!current(frame,ready)?'source-revision-changed':'pass-fallback'):
        s.pending?'preparing':s.ready?'source-revision-changed':'not-ready');
      const row={drawn:live,sources:live?ready.members.size:0,error:s.error,stats:live?ready.stats:null,reason,rejected:s.adapter.rejected?.()??{}};
      if(s.name==='__proto__')Object.defineProperty(result,s.name,{value:row,enumerable:true,configurable:true,writable:true});
      else result[s.name]=row;
    }
    return result;
  },dispose(){dead=true;for(const s of states.values())forget(s);}};
}
