// Evidence for publishing a staged r186 main-colour NodeBuilderState. A material
// version alone cannot identify a shader permutation or its captured bindings.
// This witness is checked against the actual render object, not a camera-ray guess.
// It is an adoption guard, not an assertion that arbitrary TSL builds are isolated.
const shape=a=>[a,a.itemSize,a.count,a.normalized,a.offset,a.data,a.data?.stride,a.meshPerAttribute,a.array?.constructor,a.gpuType];
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
export function mainStageWitness(ro,renderer){
  const {object,geometry,material,context,scene,camera,lightsNode}=ro;
  const target=context.renderTarget, node=renderer.contextNode;
  const drawState=()=>[object.geometry,object.receiveShadow,object.instanceMatrix,object.instanceColor,
    object.morphTexture,geometry.index,geometry.indirect,material.version,material.side,material.transparent,
    material.customProgramCacheKey,renderer.contextNode,node?.version,target?.samples,target?.depthTexture,
    target?.texture?.type,target?.texture?.format,target?.texture?.colorSpace,scene.environment,scene.fog];
  const previous=drawState(), key=ro.initialCacheKey,dynamic=ro.initialNodesCacheKey,clip=ro.clippingContextCacheKey;
  const attrs=Object.entries(geometry.attributes).map(([name,a])=>[name,shape(a)]);
  const reason=actual=>{
    if(actual.object!==object||actual.geometry!==geometry||actual.material!==material)return 'object';
    if(actual.context!==context||actual.scene!==scene||actual.camera!==camera||actual.lightsNode!==lightsNode||context.renderTarget!==target)return 'pass';
    if(actual.initialNodesCacheKey!==dynamic)return 'nodes';
    if(actual.clippingContextCacheKey!==clip)return 'clip';
    if(actual.initialCacheKey!==key)return 'key';
    if(!same(previous,drawState()))return 'state';
    if(attrs.length!==Object.keys(geometry.attributes).length||!attrs.every(([name,a])=>geometry.attributes[name]&&same(a,shape(geometry.attributes[name]))))return 'attributes';
    return null;
  };
  return Object.assign(actual=>reason(actual)===null,{reason});
}
