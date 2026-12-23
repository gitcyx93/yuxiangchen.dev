// Ahead of the frustum, prepare the same vertex buffers and material programs
// the map would encounter on its first pan. Use the actual pass (including the
// sun's override and the map input adapter), but never submit a draw.
import { REVISION, Sphere, Vector3 } from 'three';

export function installMapAhead(renderer,scene,camera,controls,sun) {
  if (REVISION!=='186' || !renderer.backend?.isWebGPUBackend || !renderer._createObjectPipeline) return;
  const colour={seen:new WeakSet(),queue:[]}, shade={seen:new WeakSet(),queue:[]};
  const last=new Vector3(Infinity,0,0),sphere=new Sphere();
  const base=renderer._renderObjects;
  let previous=0, distance=0, rest=0;
  const stats=scene.userData.mapAhead={colour:0,shade:0,examined:0};
  function inspect(now,d) {
    if (last.distanceToSquared(controls.target)>1e-8 || Math.abs(distance-d)>1e-4) {
      last.copy(controls.target); distance=d; rest=now; previous=0;
    }
    if (now-rest<220 || previous && now-previous<2800) return;
    previous=now;
    const pad=Math.min(34,Math.max(12,d*1.65));
    colour.queue.length=shade.queue.length=0;
    const railMaterials=new Set();
    scene.traverse(o=>{
      if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
      const caster=o.castShadow || o.userData.shadow;
      if (colour.seen.has(o) && (!caster || shade.seen.has(o))) return;
      const g=o.geometry, m=o.material, layer=o.userData.layer;
      // The surrounding board first enters around distance 90. One rail
      // section per material also warms its transparent, shared batch program.
      const board=o.name==='japan-relief'||o.name==='japan-plate';
      const rail=o.name==='railway' && !!g?.attributes.aRoadCoord;
      if (!g?.attributes.position || !m || Array.isArray(m) || (m.transparent&&!rail) || g.indirect || !m.visible) return;
      const tree=g.attributes.rootH || g.attributes.hill;
      const sight=m.userData.sightForm || m.userData.nativeFirst || layer==='details';
      if (!tree && !sight && !rail && !board && layer!=='houses' && layer!=='terrain' && layer!=='places') return;
      if (rail) { if (railMaterials.has(m)) return; railMaterials.add(m); }
      if (o.isInstancedMesh && !o.boundingSphere) return;
      if (!tree && !o.isInstancedMesh && !g.boundingSphere) g.computeBoundingSphere();
      let range=-1;
      if (!tree && !board && !rail) {
        sphere.copy(o.isInstancedMesh?o.boundingSphere:g.boundingSphere).applyMatrix4(o.matrixWorld);
        range=sphere.distanceToPoint(controls.target);
        if (range>(sight ? Math.max(23,pad) : pad)) return;
      }
      const priority=tree ? -2 : sight ? range*.28 : range;
      const item={o,priority};
      if(!colour.seen.has(o))colour.queue.push(item);
      if(caster&&!shade.seen.has(o))shade.queue.push(item);
    });
    for(const slot of [colour,shade])slot.queue.sort((a,b)=>b.priority-a.priority);
    stats.examined+=colour.queue.length;
  }
  renderer._renderObjects=function(list,view,world,lights,id=null){
    const result=base.call(this,list,view,world,lights,id);
    if(world!==scene||id!==null||!list.length||list[0].material.transparent||this._compilationPromises||this._currentRenderBundle)return result;
    const depth=view===sun.shadow.camera && scene.overrideMaterial?.isShadowPassMaterial;
    if(!depth && (view!==camera||scene.overrideMaterial||this._callDepth!==0))return result;
    const slot=depth?shade:colour;
    for(const item of list)slot.seen.add(item.object);
    const now=performance.now();
    if(!depth)inspect(now,camera.position.distanceTo(controls.target));
    if(now-rest<220||!slot.queue.length)return result;
    const saved=this._handleObjectFunction;
    try {
      this._handleObjectFunction=this._createObjectPipeline;
      for(let n=0;slot.queue.length && n<16 && performance.now()-now<5;){
        const {o}=slot.queue.pop();
        if(slot.seen.has(o))continue;
        let root=o;
        while(root.parent && root!==scene)root=root.parent;
        if(root!==scene)continue;
        this.renderObject(o,scene,view,o.geometry,o.material,null,lights,list[0].clippingContext);
        slot.seen.add(o); stats[depth?'shade':'colour']++; n++;
      }
    } finally { this._handleObjectFunction=saved; }
    return result;
  };
}
