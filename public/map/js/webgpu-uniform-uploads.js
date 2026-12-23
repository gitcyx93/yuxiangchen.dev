import { REVISION, StaticDrawUsage } from 'three';
import { buffer } from 'three/tsl';

// Keep these immutable copies separate from live UniformArrayNodes (holes,
// water and season inputs). A new look has a new source, not a mutable bank.
const fixedTables=new WeakSet();
export function fixedLookTable(rows){
  const data=Float32Array.from(rows.flat());
  fixedTables.add(data);
  return buffer(data,'vec4',rows.length);
}

// r186's Buffer.update() always returns true, unlike UniformsGroup.update().
// Track each private destination independently, including shadow pass clones.
function installSourceVersions(renderer){
  const {backend}=renderer,create=backend.createUniformBuffer;
  if(typeof create!=='function')return;
  backend.createUniformBuffer=function(binding){
    const result=create.call(this,binding);
    if(!binding.isNodeUniformBuffer||binding.groupNode?.shared!==false||binding.groupNode.updateType!=='object')return result;
    const data=binding.buffer;
    if(fixedTables.has(data)){
      let initialized=false;
      binding.update=function(){
        if(this.buffer!==data||this.updateRanges.length){initialized=false;return true;}
        if(initialized)return false;
        initialized=true;return true;
      };
    }else if(binding.nodeUniform.bufferType==='mat4'){
      let last=null,version;
      binding.update=function(){
        const matrix=renderer._nodes?.nodeFrame?.object?.instanceMatrix;
        if(!matrix?.isInstancedBufferAttribute||matrix.usage!==StaticDrawUsage||matrix.itemSize!==16||
            matrix.array!==data||this.buffer!==data||this.updateRanges.length){
          last=null;return true;
        }
        if(last===matrix&&version===matrix.version)return false;
        last=matrix;version=matrix.version;return true;
      };
    }
    return result;
  };
}

// Within a single renderer-owned uniform update, untouched holes already
// contain authoritative bytes. Bound the entire update's additional data
// and the size of each fused span, even when an outlier stays separate.
const MAX_HOLE_FLOATS=32, MAX_SPAN_FLOATS=128;
function appendSpan(out,pool,start,end){
  const i=out.length,span=pool[i]??(pool[i]={start:0,count:0});
  span.start=start;span.count=end-start;out.push(span);
}
export function compactUniformRanges(ranges,length,out=[],pool=[]){
  out.length=0;
  if(ranges.length<2)return null;
  let first=-1,end=0,holes=0;
  for(let i=0;i<ranges.length;i++){
    const {start,count}=ranges[i];
    const next=start+count;
    if(!Number.isInteger(start)||!Number.isInteger(count)||start<end||count<=0||next>length)return null;
    const gap=start-end;
    if(first>=0&&gap>0&&holes+gap<=MAX_HOLE_FLOATS&&next-first<=MAX_SPAN_FLOATS){
      // r186 already joins adjacent ranges. Only materialize the unchanged
      // prefix once a positive gap actually saves a write, excluding i-1.
      if(!holes)for(let j=0;j<i-1;j++){
        const r=ranges[j];appendSpan(out,pool,r.start,r.start+r.count);
      }
      holes+=gap;
    }else{
      if(holes)appendSpan(out,pool,first,end);
      first=start;
    }
    end=next;
  }
  if(!holes)return null;
  appendSpan(out,pool,first,end);
  return out;
}

export function installWebGPUUniformUploads(renderer){
  const {backend}=renderer,stock=backend?.updateBinding;
  if(REVISION!=='186'||!backend?.isWebGPUBackend||typeof stock!=='function')return;
  installSourceVersions(renderer);
  const scratch=[],pool=[];let compacting=false;
  backend.updateBinding=function(binding){
    const group=binding.groupNode,ranges=binding.updateRanges;
    if(!compacting&&binding.isNodeUniformsGroup&&ranges?.length>1&&binding._updateRanges===ranges&&
        (group?.shared===true&&group.name==='render'&&group.updateType==='render'||
         group?.shared===false&&group.name==='object'&&group.updateType==='object')){
      const source=binding.buffer;
      if(source instanceof Float32Array&&compactUniformRanges(ranges,source.length,scratch,pool)){
        // Same CPU array, same destination buffer, same update. The r186
        // uploader reads the lease synchronously; neither bank nor draw is crossed.
        compacting=true;binding._updateRanges=scratch;
        try{return stock.apply(this,arguments);}finally{binding._updateRanges=ranges;compacting=false;}
      }
    }
    return stock.apply(this,arguments);
  };
}
