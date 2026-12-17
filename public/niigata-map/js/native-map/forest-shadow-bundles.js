// Forest's shadow prefix has a separate generated Three shader (season,
// card deformation, dither, wind). Borrow that exact validated pipeline and
// its bindings, but submit the prefix with a cached native indirect bundle.
// This is deliberately not an approximation using the main-colour crowns.
const sources=new WeakSet();
export function rememberForestShadowPrefix(mesh){sources.add(mesh);}
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const clean=()=>({attributes:{},bindingGroups:[],pipeline:null,index:null});

export function makeForestShadowBundles(backend,{pass}){
  const d=backend.device,draw=backend.draw,records=new Map();
  const retire=record=>d.queue.onSubmittedWorkDone().then(()=>record.buffer.destroy(),()=>record.buffer.destroy());
  const release=object=>{const record=records.get(object);if(record){records.delete(object);retire(record);}};
  function nativeDraw(renderObject,info){
    const {object,context,pipeline,camera,material}=renderObject,p=pass();
    if(!p||p.c!==context||p.c.camera!==camera||!sources.has(object)||!object.castShadow||
      !material?.isShadowPassMaterial||!object.geometry?.isInstancedBufferGeometry||context.stencil||context.occlusionQueryCount||
      context.depthReadOnly||object.geometry.indirect||object.isBatchedMesh||camera.isArrayCamera)return draw.call(this,renderObject,info);
    let issued;
    try{issued=recordDraw.call(this,renderObject,p);}
    catch(e){p.prefixError=String(e?.message??e);}
    if(!issued)return draw.call(this,renderObject,info);
    p.nativePrefixes=(p.nativePrefixes??0)+1;
    info.update(object,issued.vertexCount,issued.instanceCount);
  }
  function recordDraw(renderObject,p){
      const {object,context,pipeline}=renderObject;
      const target=this.get(context),pipe=this.get(pipeline),params=renderObject.getDrawParameters();
      if(pipe.error||!pipe.pipeline||!params||!target.currentPass?.executeBundles)return null;
      const {vertexCount,instanceCount,firstVertex}=params;
      if(![vertexCount,instanceCount,firstVertex].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffffff)||!instanceCount||!vertexCount)
        return null;
      const index=renderObject.getIndex(),groups=renderObject.getBindings().map(b=>this.get(b).group),vertices=renderObject.getVertexBuffers().map(b=>this.get(b).buffer);
      const indexBuffer=index&&this.get(index).buffer,indexType=index?(index.array instanceof Uint16Array?'uint16':'uint32'):null;
      if(groups.some(x=>!x)||vertices.some(x=>!x)||index&&!indexBuffer)return null;
      const {color,depth,samples}=p.format,signature=[color,depth,samples,pipe.pipeline,indexBuffer,indexType,groups.length,...groups,...vertices];
      let record=records.get(object);
      if(!record||!same(signature,record.signature)){
        const buffer=d.createBuffer({label:'native-map/forest-shadow-prefix-args',size:index?20:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.INDIRECT});
        try{
          const encoder=d.createRenderBundleEncoder({label:'native-map/forest-shadow-prefix',colorFormats:[color],depthStencilFormat:depth,sampleCount:samples});
          encoder.setPipeline(pipe.pipeline);groups.forEach((g,i)=>encoder.setBindGroup(i,g));vertices.forEach((g,i)=>encoder.setVertexBuffer(i,g));
          if(index){encoder.setIndexBuffer(indexBuffer,indexType);encoder.drawIndexedIndirect(buffer,0);}
          else encoder.drawIndirect(buffer,0);
          const bundle=encoder.finish();
          release(object);record={signature,bundle,buffer,args:new Uint32Array(index?5:4)};records.set(object,record);
        }catch(e){buffer.destroy();throw e;}
      }
      const args=record.args;
      if(args[0]!==vertexCount||args[1]!==instanceCount||args[2]!==firstVertex){
        const next=Uint32Array.from(args);next[0]=vertexCount;next[1]=instanceCount;next[2]=firstVertex;
        d.queue.writeBuffer(record.buffer,0,next);args.set(next);
      }
      target.currentPass.executeBundles([record.bundle]);target.currentSets=clean();
      return params;
  }
  if(typeof draw==='function')backend.draw=nativeDraw;
  return {dispose(){if(backend.draw===nativeDraw)backend.draw=draw;for(const object of records.keys())release(object);}};
}
