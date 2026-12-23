import {BufferAttribute,BufferGeometry,Mesh,Object3D,Material,REVISION,FrontSide} from 'three';
import {IndirectStorageBufferAttribute} from 'three/webgpu';
import {hasMorphAttributes} from './batch-attributes.js';
const byRoot=new WeakMap(),rows=new WeakMap(),hooks=Object3D.prototype,names=['position','normal','aRoadCoord'];
const enabled=search=>new URLSearchParams(search).get('railcolorbatch')!=='0';
export const railColourBatchSupported=(renderer,search=globalThis.location?.search)=>enabled(search)&&REVISION==='186'&&
  renderer.backend?.isWebGPUBackend===true&&!renderer.highPrecision;
export function registerRailColour(mesh,root){
  const g=mesh.geometry,index=g.index,attrs=names.map(k=>g.attributes[k]);
  if(!index?.count||index.count%3||index.itemSize!==1||index.normalized||!(index.array instanceof Uint16Array||index.array instanceof Uint32Array)||
     Object.keys(g.attributes).length!==3||attrs.some((a,j)=>a?.itemSize!==(j===2?2:3)||a.normalized||
        a.count!==attrs[0].count||!(a.array instanceof Float32Array)))return;
  let mats=byRoot.get(root);if(!mats)byRoot.set(root,mats=new Map());
  let page=mats.get(mesh.material);if(!page)mats.set(mesh.material,page=[]);
  const r={mesh,root,page,g,index,material:mesh.material,attrs:[...attrs,index].map(a=>[a,a.array,a.version])};
  page.push(r);rows.set(mesh,r);
}
function eligible(item,scene,owns){
  const o=item.object,r=rows.get(o),g=item.geometry,m=item.material;
  if(!r||owns?.has(o)||r.root.parent!==scene||o.parent!==r.root||!o.visible||!o.receiveShadow||o.castShadow||o.occlusionTest||
      o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||m.onBeforeRender!==Material.prototype.onBeforeRender||
      r.material!==m||o.material!==m||r.g!==g||o.geometry!==g||g.groups.length||g.indirect||g.drawRange.start!==0||g.drawRange.count!==Infinity||
      hasMorphAttributes(g.morphAttributes)||item.group!=null||!m.transparent||m.depthWrite||m.side!==FrontSide||
      m.wireframe||m.alphaHash||m.alphaTest||m.alphaMap||m.map||m.displacementMap||m.clippingPlanes?.length||
      m.depthNode||m.positionNode||m.backdropNode||m.transmission||m.stencilWrite||m.depthTest!==true)return;
  for(let i=0;i<r.attrs.length;i++){
    const a=i<names.length?g.attributes[names[i]]:g.index,old=r.attrs[i];
    if(a!==old[0]||a.array!==old[1]||a.version!==old[2])return null;
  }
  return r;
}
function makePage(page){
  const vertices=page.reduce((n,r)=>n+r.attrs[0][0].count,0),triangles=page.reduce((n,r)=>n+r.attrs[3][1].length,0);
  const g=new BufferGeometry(),data=[new Float32Array(vertices*3),new Float32Array(vertices*3),new Float32Array(vertices*2)],
    indices=new Uint32Array(triangles),commands=new Uint32Array(page.length*5),offsets=new Map();
  let v=0,i=0;
  page.forEach((r,j)=>{
    for(let k=0;k<3;k++)data[k].set(r.attrs[k][1],v*(k===2?2:3));
    const ix=r.attrs[3][1];for(let t=0;t<ix.length;t++)indices[i+t]=v+ix[t];
    commands.set([ix.length,1,i,0,0],j*5);offsets.set(r,j*20);v+=r.attrs[0][0].count;i+=ix.length;
  });
  data.forEach((a,i)=>g.setAttribute(names[i],new BufferAttribute(a,i===2?2:3)));
  g.setIndex(new BufferAttribute(indices,1));g.setIndirect(new IndirectStorageBufferAttribute(commands,5),[]);
  return {g,offsets,proxies:[]};
}
// Transparent strips can overlap on bends/elevated crossings. Even for
// identical paint, keep the renderer's exact sorted order and every fence.
// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
export function makeRailColourBatches({budget=64*1024*1024}={}){
  const cache=new WeakMap();let bytes=0;
  return (list,scene,owned)=>{
    const seen=new Set();let duplicates;
    for(const {object} of list)if(rows.has(object)){
      if(seen.has(object))(duplicates??=new Set()).add(object);else seen.add(object);
    }
    if(seen.size-(duplicates?.size??0)<2)return list;
    // Copy untouched spans only when a run actually becomes a proxy.
    let output,used,copied=0;
    for(let i=0;i<list.length;){
      const anchor=list[i],r=!duplicates?.has(anchor.object)&&eligible(anchor,scene,owned);
      if(!r){i++;continue;}
      const run=[r],world=anchor.object.matrixWorld;let end=i+1;
      for(;end<list.length;end++){
        const it=list[end],next=!duplicates?.has(it.object)&&eligible(it,scene,owned);
        if(!next||next.page!==r.page||it.groupOrder!==anchor.groupOrder||it.renderOrder!==anchor.renderOrder||
           it.clippingContext!==anchor.clippingContext||it.object.layers.mask!==anchor.object.layers.mask||!it.object.matrixWorld.equals(world))break;
        run.push(next);
      }
      if(run.length<2||!(world.determinant()>0)){i++;continue;}
      let saved=cache.get(r.page);
      if(!saved){
        const cost=r.page.reduce((n,row)=>n+32*row.attrs[0][0].count+4*row.attrs[3][1].length+20,0);
        if(bytes+cost<=budget){saved=makePage(r.page);bytes+=cost;cache.set(r.page,saved);}
      }
      if(!saved||run.some(a=>!saved.offsets.has(a))){i=end;continue;}
      if(!output){output=list.slice(0,i);used=new Map();}
      else for(;copied<i;copied++)output.push(list[copied]);
      const slot=used.get(saved)??0;
      let mesh=saved.proxies[slot];
      if(!mesh){
        const g=new BufferGeometry();for(const k of names)g.setAttribute(k,saved.g.attributes[k]);
        g.setIndex(saved.g.index);g.setIndirect(saved.g.indirect,[]);
        mesh=new Mesh(g,anchor.material);mesh.name='Residual railway colour batch';mesh.userData.layer='routes';
        mesh.receiveShadow=true;mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;saved.proxies[slot]=mesh;
      }
      used.set(saved,slot+1);mesh.matrixWorld.copy(world);mesh.layers.mask=anchor.object.layers.mask;
      mesh.geometry.indirectOffset=run.map(entry=>saved.offsets.get(entry));
      output.push({...anchor,id:mesh.id,object:mesh,geometry:mesh.geometry});copied=i=end;
    }
    if(!output)return list;
    for(;copied<list.length;copied++)output.push(list[copied]);
    return output;
  };
}
