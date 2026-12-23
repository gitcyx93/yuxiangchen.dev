import {BufferAttribute,BufferGeometry,FrontSide,LessEqualDepth,Material,Matrix4,Mesh,MeshStandardMaterial,NormalBlending,Object3D,REVISION} from 'three';
import {IndirectStorageBufferAttribute} from 'three/webgpu';
import {hasMorphAttributes} from './batch-attributes.js';

const hooks=Object3D.prototype;
const identity=new Matrix4();
export const placeColourBatchRequested=(webgpu,nativePlaces,search)=>
  !!webgpu&&!nativePlaces&&new URLSearchParams(search).get('placecolorbatch')!=='0';
const floats=(a)=>a?.itemSize===3&&a.array instanceof Float32Array&&!a.normalized&&!a.isInterleavedBufferAttribute;

function eligible(o,authored){
  if(!o.isMesh||o.isInstancedMesh||o.isBatchedMesh||o.isSkinnedMesh||!authored(o)||o.name||o.children.length||!o.visible||
     Object.keys(o.userData).length||o.customDepthMaterial||o.customDistanceMaterial||o.onBeforeRender!==hooks.onBeforeRender||
     o.onAfterRender!==hooks.onAfterRender||o.onBeforeShadow!==hooks.onBeforeShadow||o.onAfterShadow!==hooks.onAfterShadow)return false;
  const {material:m,geometry:g}=o,{position:p,normal:n}=g.attributes;
  if(o.matrixAutoUpdate)o.updateMatrix();
  return o.matrix.equals(identity)&&m.isMeshStandardMaterial&&!m.isNodeMaterial&&m.visible&&!m.transparent&&m.opacity===1&&
    !m.vertexColors&&m.flatShading&&m.roughness===.8&&m.metalness===0&&m.side===FrontSide&&m.shadowSide===null&&m.blending===NormalBlending&&m.depthFunc===LessEqualDepth&&
    !m.stencilWrite&&!m.alphaToCoverage&&m.fog&&m.toneMapped&&Object.keys(m.userData).every(key=>key==='toyHex')&&
    !m.emissive.r&&!m.emissive.g&&!m.emissive.b&&m.allowOverride&&m.depthTest&&m.depthWrite&&m.colorWrite&&
    !m.alphaMap&&!m.alphaTest&&!m.alphaHash&&!m.polygonOffset&&!m.map&&!m.normalMap&&!m.roughnessMap&&!m.metalnessMap&&
    !m.emissiveMap&&!m.displacementMap&&!m.envMap&&!m.lightMap&&!m.aoMap&&!m.bumpMap&&!m.wireframe&&!m.clippingPlanes?.length&&
    !m.positionNode&&!m.colorNode&&!m.normalNode&&!m.maskNode&&!m.maskShadowNode&&!m.castShadowNode&&!m.castShadowPositionNode&&!m.depthNode&&
    m.onBeforeCompile===Material.prototype.onBeforeCompile&&m.onBeforeRender===Material.prototype.onBeforeRender&&
    !g.index&&!g.indirect&&!g.groups.length&&g.drawRange.start===0&&g.drawRange.count===Infinity&&
    Object.keys(g.attributes).length===2&&!hasMorphAttributes(g.morphAttributes)&&floats(p)&&floats(n)&&
    p.count>0&&p.count%3===0&&n.count===p.count;
}

function merge(rows){
  const size=rows.reduce((n,m)=>n+m.geometry.attributes.position.array.length,0),position=new Float32Array(size),
    normal=new Float32Array(size),color=new Float32Array(size),geometry=new BufferGeometry();
  let offset=0;
  for(const {geometry:{attributes:a},material:{color:c}} of rows){
    position.set(a.position.array,offset);normal.set(a.normal.array,offset);
    const end=offset+a.position.array.length;
    for(;offset<end;offset+=3){color[offset]=c.r;color[offset+1]=c.g;color[offset+2]=c.b;}
  }
  for(const [name,array] of Object.entries({position,normal,color}))geometry.setAttribute(name,new BufferAttribute(array,3));
  const first=rows[0],mesh=new Mesh(geometry,new MeshStandardMaterial({color:0xffffff,roughness:.8,flatShading:true,vertexColors:true}));
  mesh.name='place-color-batch';mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
  mesh.layers.mask=first.layers.mask;mesh.renderOrder=first.renderOrder;mesh.frustumCulled=first.frustumCulled;
  return mesh;
}

// Only freshly baked plain meshes owned by the place builder. Never bake across
// a part root: view-layer visibility, fade, scaling and culling stay local.
export function batchPlaceColours(root,authored){
  let sources=0,batches=0;
  const visit=parent=>{
    if(parent.userData.anim)return;
    const groups=new Map();
    for(const o of parent.children){
      if(o.isGroup)visit(o);
      if(!eligible(o,authored))continue;
      const key=[o.castShadow,o.receiveShadow,o.layers.mask,o.renderOrder,o.frustumCulled].join('/');
      let rows=groups.get(key);if(!rows)groups.set(key,rows=[]);rows.push(o);
    }
    for(const rows of groups.values())if(rows.length>1){
      parent.add(merge(rows));parent.remove(...rows);
      for(const o of rows)o.geometry.dispose();
      sources+=rows.length;batches++;
    }
  };
  visit(root);return {sources,batches};
}

const authoredRows=new WeakMap();
export function registerResidualPlaceColour(root,authored){
  root.traverse(o=>{
    if(!o.parent||!eligible(o,authored))return;
    const {position,normal}=o.geometry.attributes;
    authoredRows.set(o,{parent:o.parent,root,source:o.material,g:o.geometry,position,normal,pv:position.version,nv:normal.version});
  });
}
export const residualPlaceColourSupported=(renderer,search=globalThis.location?.search)=>{
  const q=new URLSearchParams(search);
  return REVISION==='186'&&renderer.backend?.isWebGPUBackend===true&&!renderer.highPrecision&&
    q.get('placecolorbatch')!=='0'&&q.get('residualplacecolorbatch')!=='0';
};

// 上限只防失控，不省显存（主人 12-23：显存无所谓）。
export function makeResidualPlaceColourBatches(fadeSource,fadeMat,{budget=64*1024*1024}={}){
  const cache=new WeakMap();let bytes=0;
  return function(list,scene,owned){
    const groups=new Map(),seen=new Set();let dupes,hasPair=false;
    for(const item of list){
      const o=item.object,r=authoredRows.get(o),m=item.material,g=item.geometry;
      if(!r||owned?.has(o))continue;
      if(seen.has(o))(dupes??=new Set()).add(o);else seen.add(o);
      const fading=m!==r.source,faded=fading&&fadeSource(m),base=g?.attributes.aBase;
      const flags=Object.keys(m.defines??{});
      if(r.parent!==o.parent||r.root.parent!==scene||o.material!==m||g!==r.g||o.geometry!==g||item.group!=null||!o.visible||
          fading&&(!faded||faded.source!==r.source||faded.version!==m.version||faded.compile!==m.onBeforeCompile)||
          flags.some(k=>k!=='STANDARD'&&k!=='FADE_RISE'&&k!=='FADE_INVERSE')||m.color!==r.source.color||m.roughness!==.8||m.metalness||m.vertexColors||m.transparent||
          m.opacity!==1||m.alphaTest||m.alphaMap||m.alphaHash||m.polygonOffset||m.side!==FrontSide||m.map||m.emissive.r||m.emissive.g||m.emissive.b||
          !m.depthTest||!m.depthWrite||!m.colorWrite||m.stencilWrite||m.clippingPlanes?.length||!m.flatShading||m.wireframe||
          m.onBeforeRender!==Material.prototype.onBeforeRender||o.onBeforeRender!==hooks.onBeforeRender||o.onAfterRender!==hooks.onAfterRender||
          g.indirect||g.index||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||
          Object.keys(g.attributes).length!==2+!!base||!!base!==flags.includes('FADE_RISE')||
          base&&(base.itemSize!==1||base.count!==r.position.count||!(base.array instanceof Float32Array)||base.normalized)||g.attributes.position!==r.position||g.attributes.normal!==r.normal||r.pv!==r.position.version||r.nv!==r.normal.version)continue;
      const fade=fading?m.userData.fade?.value:1;
      if(!Number.isFinite(fade))continue;
      const flagKey=flags.sort().join(',');
      const key=[fading,fade,item.groupOrder,item.renderOrder,o.layers.mask,o.receiveShadow,flagKey].join('/');
      let byKey=groups.get(r.parent);if(!byKey)groups.set(r.parent,byKey=new Map());
      let a=byKey.get(key);if(!a)byKey.set(key,a=[]);
      a.push({item,r,fade,fading,base,flags:flagKey});
      if(a.length===2)hasPair=true;
    }
    if(!hasPair)return list;
    const replace=new Map(),used=new Set();
    for(const [parent,byKey] of groups)for(const members of byKey.values()){
      if(members.length<2)continue;
      const first=members[0],world=first.item.object.matrixWorld;
      if(!(world.determinant()>0)||members.some(({item})=>dupes?.has(item.object)||
          !item.object.matrixWorld.equals(world)||item.clippingContext!==first.item.clippingContext))continue;
      let saved=cache.get(parent);
      if(!saved){
        const cost=members.reduce((n,{r,base})=>n+(base?40:36)*r.position.count+16,0);
        if(bytes+cost>budget)continue;
        const mesh=merge(members.map(({item})=>item.object)),g=mesh.geometry,commands=new Uint32Array(members.length*4),offsets=new Map();
        const bases=first.base?new Float32Array(members.reduce((n,{r})=>n+r.position.count,0)):null;
        let start=0;
        members.forEach(({item,r,base},i)=>{
          if(bases)bases.set(base.array,start);
          commands.set([r.position.count,1,start,0],i*4);start+=r.position.count;
          const {r:red,g:green,b:blue}=r.source.color;offsets.set(item.object,{offset:i*16,red,green,blue,base,baseVersion:base?.version});
        });
        if(bases)g.setAttribute('aBase',new BufferAttribute(bases,1));
        g.setIndirect(new IndirectStorageBufferAttribute(commands,4),[]);
        mesh.name='Residual place colour batch';mesh.userData.layer='places';mesh.castShadow=false;
        mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
        const plain=mesh.material,fade={value:1},faded=plain.clone();faded.defines={...first.item.material.defines};
        fadeMat(faded,fade);
        saved={mesh,plain,faded,fade,offsets,flags:first.flags};cache.set(parent,saved);bytes+=cost;
      }
      if(used.has(saved)||saved.flags!==first.flags)continue;
      const keep=[],offsets=[];
      for(const {item,r,base} of members){
        const s=saved.offsets.get(item.object),c=r.source.color;
        if(s&&s.red===c.r&&s.green===c.g&&s.blue===c.b&&s.base===base&&s.baseVersion===base?.version){keep.push(item);offsets.push(s.offset);}
      }
      if(keep.length<2)continue;
      used.add(saved);
      const mesh=saved.mesh,anchor=keep[0],g=mesh.geometry;
      mesh.material=first.fading?saved.faded:saved.plain;saved.fade.value=first.fade;
      mesh.matrixWorld.copy(world);mesh.receiveShadow=anchor.object.receiveShadow;mesh.layers.mask=anchor.object.layers.mask;g.indirectOffset=offsets;
      replace.set(anchor,{...anchor,id:mesh.id,object:mesh,material:mesh.material,geometry:g});
      for(let i=1;i<keep.length;i++)replace.set(keep[i],null);
    }
    if(!replace.size)return list;
    const output=[];
    for(const item of list){
      const replacement=replace.get(item); // null: consumed by an earlier anchor; undefined: untouched
      if(replacement!==null)output.push(replacement??item);
    }
    return output;
  };
}
