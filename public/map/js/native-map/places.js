import { Object3D } from 'three';
import { layerShown } from '../far-layers.js';
import { registerNativeMapLayer } from './layers.js';
import { NATIVE_MAP_REQUESTED } from './registry.js';
import { buildPlacesGPU } from './places-gpu.js';
import { NATIVE_SUN_CASTERS_REQUESTED } from './sun-layer.js';
import { NATIVE_OWNERSHIP_CPU } from './ownership-cpu.js';
const poseOf=o=>({p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone()});
const poseMatches=(o,p)=>o.position.equals(p.p)&&o.quaternion.equals(p.q)&&o.scale.equals(p.s);
function rememberPose(o){return {...poseOf(o),local:o.matrix.clone(),world:o.matrixWorld.clone(),auto:o.matrixAutoUpdate,worldAuto:o.matrixWorldAutoUpdate};}
function sameRootPose(o,p){return p&&p.auto===o.matrixAutoUpdate&&p.worldAuto===o.matrixWorldAutoUpdate&&poseMatches(o,p)&&o.matrix.equals(p.local)&&o.matrixWorld.equals(p.world);}
import { packPlaces, PLACE_STATE_FLOATS, solidPlaceReason } from './places-pack.js';
export const NATIVE_PLACES_REQUESTED=NATIVE_MAP_REQUESTED&&new URLSearchParams(globalThis.location?.search||'').get('nativemapplaces')==='1';
const sameGeometry=r=>r.geometry===r.mesh.geometry&&Object.entries(r.attributes).every(([name,{attribute,version}])=>
  r.geometry.attributes[name]===attribute&&attribute.version===version);
const count=(into,reason)=>{into[reason]=(into[reason]??0)+1;};
// Registered once from the POI producer, after placement. Only direct, baked
// meshes of a plain stock material can leave Three. A model may keep other
// moving or special-rendered children; those never go into this atlas.
export function collectNativePlaces(scene,spots,plain){
  const roots=[],rejected={};
  for(const s of spots){
    const root=s.model;
    if(root?.parent!==scene||s.site||s.area||s.cityModel){if(root)count(rejected,'special-site-root');continue;}
    const rows=[];
    for(const mesh of root.children){
      if(!mesh.isMesh){count(rejected,'nested-or-dynamic');continue;}
      const material=mesh.material;
      const reason=!plain(material)?'special-material':solidPlaceReason(mesh,material);
      if(reason){count(rejected,reason);continue;}
      mesh.updateMatrix();
      if(mesh.matrix.determinant()<=0||mesh.onBeforeRender!==Object3D.prototype.onBeforeRender||mesh.onAfterRender!==Object3D.prototype.onAfterRender){count(rejected,'transform-or-hook');continue;}
      const attributes=Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name,attribute])=>[name,{attribute,version:attribute.version}]));
      rows.push({mesh,material,geometry:mesh.geometry,attributes,matrix:mesh.matrix.clone(),color:material.color.clone(),
        pose:NATIVE_OWNERSHIP_CPU?poseOf(mesh):null});
    }
    if(rows.length)roots.push({root,rows});
  }
  return {roots,rejected};
}
export function selectNativePlaces(scene,roots,state,placed=new Set(),rejected={},memo=null){
  placed.clear();let pages=0;
  if(memo){
    scene.updateWorldMatrix(true,false);
    if(!memo.world?.equals(scene.matrixWorld)){
      if(memo.world)memo.world.copy(scene.matrixWorld);else memo.world=scene.matrixWorld.clone();
      memo.epoch=(memo.epoch??0)+1;
    }
  }
  for(const [i,{root,rows}] of roots.entries()){
    const base=i*PLACE_STATE_FLOATS;
    state[base+20]=0;
    const scale=root.scale;
    if(root.parent!==scene||!root.visible||root.layers.mask!==1||!(scale.x>0&&scale.x===scale.y&&scale.y===scale.z)){
      count(rejected,'inactive-root');continue;
    }
    // One indirect command covers a whole page: publish none of it if a
    // member has changed material/geometry/ownership or is transitioning.
    if(!rows.every(r=>{
      const m=r.mesh;
      if(m.matrixAutoUpdate&&(!memo||!r.pose||!poseMatches(m,r.pose)||!m.matrix.equals(r.matrix)))m.updateMatrix();
      return m.parent===root&&m.visible&&m.layers.mask===1&&(m.userData.fade??1)===1&&m.matrix.equals(r.matrix)&&
        m.material.color?.equals(r.color)&&(m.material===r.material||m.material.userData.fade?.value===1&&
          m.material.customProgramCacheKey()===`fade:city-regions:marks:typify:holes:rise:near:inverse:scene:${r.material.customProgramCacheKey()}`)&&
        !solidPlaceReason(m,m.material)&&sameGeometry(r)&&
        m.onBeforeRender===Object3D.prototype.onBeforeRender&&m.onAfterRender===Object3D.prototype.onAfterRender;
    })){count(rejected,'leaf-transition-or-mutation');continue;}
    const previous=memo?.roots.get(root);
    if(!memo||previous?.epoch!==memo.epoch||!sameRootPose(root,previous)){
      root.updateWorldMatrix(!memo,false);
      const matrix=root.matrixWorld.elements;
      if(!matrix.every(Number.isFinite)){count(rejected,'invalid-pose');continue;}
      state.set(matrix,base);
      if(memo){
        const p=previous??rememberPose(root);
        p.p.copy(root.position);p.q.copy(root.quaternion);p.s.copy(root.scale);p.local.copy(root.matrix);p.world.copy(root.matrixWorld);
        p.auto=root.matrixAutoUpdate;p.worldAuto=root.matrixWorldAutoUpdate;p.epoch=memo.epoch;memo.roots.set(root,p);
      }
    }
    state[base+20]=1;
    for(const {mesh} of rows)placed.add(mesh);pages++;
  }
  return {members:placed,stats:{instances:placed.size,pages}};
}
export function selectPlaceSun(roots,state,owned,list){
  const members=new Set();
  for(const [i,{rows}] of roots.entries()){
    const at=i*PLACE_STATE_FLOATS+21;
    const safe=rows.every(({mesh})=>owned.has(mesh)&&list.get(mesh)===true);
    state[at]=+safe;
    if(safe)for(const {mesh} of rows)members.add(mesh);
  }
  return members;
}
export function registerNativePlaces(scene,spots,plain){
  if(!NATIVE_PLACES_REQUESTED)return;
  const {roots,rejected}=collectNativePlaces(scene,spots,plain);
  let runtime={};
  registerNativeMapLayer(scene,'places',{
    revision:1,rejectReason:()=>!roots.length?'no-eligible-place':!layerShown('places')?'layer-hidden':null,
    rejected:()=>({...rejected,...runtime}),
    async prepare(scope){
      const packed=packPlaces(roots),gpu=await buildPlacesGPU(scope,packed),members=new Set();
      const memo=NATIVE_OWNERSHIP_CPU?{roots:new WeakMap()}:null;
      const sun=NATIVE_SUN_CASTERS_REQUESTED?{prepare:gpu.prepareSun,select:(owned,list)=>selectPlaceSun(roots,packed.state,owned,list)}:null;
      return {...gpu,sun,members,select(){runtime={};return selectNativePlaces(scene,roots,packed.state,members,runtime,memo);}};
    },
  });
}
