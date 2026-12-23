import { Color, Matrix3, Matrix4, Object3D, Vector3 } from 'three';
export const TRAFFIC_VERTEX_BYTES=48,TRAFFIC_ROW_FLOATS=20;
const paintWhite=new Color(1,1,1);
const MATERIAL_TEXTURES=['map','alphaMap','normalMap','bumpMap','displacementMap','aoMap','lightMap','emissiveMap','envMap','metalnessMap','roughnessMap'];
const fadeKey='fade:city-regions:marks:typify:holes:rise:near:inverse:scene:';
const hooks=mesh=>mesh.onBeforeRender===Object3D.prototype.onBeforeRender&&mesh.onAfterRender===Object3D.prototype.onAfterRender;
const transparent=m=>m?.transparent||m?.alphaHash||m?.alphaTest||m?.alphaToCoverage;
function solid(m){return m?.isMeshStandardMaterial&&!m.isMeshPhysicalMaterial&&!transparent(m)&&m.visible!==false&&m.side===0&&m.depthWrite&&m.depthTest&&m.colorWrite&&
  !m.polygonOffset&&!m.wireframe&&!m.stencilWrite&&m.blending===1&&m.depthFunc===3&&!m.clippingPlanes?.length&&
  !m.emissive.r&&!m.emissive.g&&!m.emissive.b&&!MATERIAL_TEXTURES.some(k=>m[k]);}
function vertexData(g,m){
  const {position,normal,color}=g.attributes;
  return position?.itemSize===3&&position.count>0&&normal?.itemSize===3&&normal.count===position.count&&
    (!m.vertexColors||color?.itemSize===3&&color.count===position.count)&&
    !g.indirect&&g.drawRange.start===0&&g.drawRange.count===Infinity&&(g.index?.count??position.count)%3===0;
}
const add=(bag,key,n=1)=>{bag[key]=(bag[key]??0)+n;};
function snapshot(mesh,matrix){
  const geometry=mesh.geometry,material=mesh.material;
  const names=['position','normal',...(material.vertexColors?['color']:[])];
  return {mesh,matrix,material,geometry,color:material.color.clone(),flat:material.flatShading,colors:material.vertexColors,key:material.customProgramCacheKey(),
    attrs:names.map(name=>[name,geometry.attributes[name],geometry.attributes[name].version]),idx:geometry.index,iv:geometry.index?.version};
}
function intact(row){
  const {mesh,geometry,idx,iv}=row,m=mesh.material;
  return mesh.geometry===geometry&&geometry.index===idx&&idx?.version===iv&&hooks(mesh)&&!mesh.occlusionTest&&!mesh.morphTargetInfluences&&
    solid(m)&&m.color.equals(row.color)&&m.flatShading===row.flat&&m.vertexColors===row.colors&&vertexData(geometry,m)&&
    (m===row.material&&m.customProgramCacheKey()===row.key||m.userData.fade?.value===1&&m.customProgramCacheKey()===fadeKey+row.key)&&
    row.attrs.every(([name,a,v])=>geometry.attributes[name]===a&&a.version===v);
}
export function collectTraffic(scene,movers){
  const pages=[],rejected={};
  const inv=new Matrix4(),relative=new Matrix4();
  for(const root of movers){
    if(root.parent!==scene){add(rejected,'detached-actor');continue;}
    root.updateWorldMatrix(true,true);inv.copy(root.matrixWorld).invert();
    const rows=[],nodes=new Map();
    root.traverse(m=>{
      if(!m.isMesh)return;
      if(transparent(m.material)){add(rejected,'transparent-wake');return;}
      if(m.type!=='Mesh'||!hooks(m)||m.occlusionTest||m.morphTargetInfluences||!solid(m.material)||!vertexData(m.geometry,m.material)||
        m.material.onBeforeCompile!==m.material.constructor.prototype.onBeforeCompile){add(rejected,'special-body');return;}
      relative.multiplyMatrices(inv,m.matrixWorld);
      if(relative.determinant()<=0){add(rejected,'inverted-body');return;}
      for(let p=m;p!==root;p=p.parent)nodes.set(p,{parent:p.parent,matrix:p.matrix.clone()});
      rows.push(snapshot(m,relative.clone()));
    });
    if(rows.length)pages.push({kind:'assembly',root,capacity:1,rows,nodes});
  }
  return {pages,rejected};
}
export function packTraffic(pages){
  let count=0,capacity=0;
  for(const p of pages){
    p.start=count;p.base=capacity;capacity+=p.capacity;
    for(const {geometry:g} of p.rows)count+=g.index?.count??g.attributes.position.count;
    p.end=count;
  }
  if(!count||capacity<1||count*TRAFFIC_VERTEX_BYTES>128*1024*1024||capacity>10000)throw Error('原生交通页超出预算');
  const vertices=new ArrayBuffer(count*TRAFFIC_VERTEX_BYTES),data=new Float32Array(vertices),keys=new Uint32Array(vertices);
  const indirect=new Uint32Array(pages.length*4),state=new Float32Array(capacity*TRAFFIC_ROW_FLOATS);
  const point=new Vector3(),normal=new Vector3(),nm=new Matrix3();
  for(const [page,p] of pages.entries()){
    indirect.set([p.end-p.start,0,p.start,0],page*4);
    let i=p.start;
    for(const r of p.rows){
      const g=r.geometry,a=g.attributes,n=g.index?.count??a.position.count;nm.getNormalMatrix(r.matrix);
      for(let j=0;j<n;j++,i++){
        const vi=g.index?.getX(j)??j,o=i*12,c=r.colors?a.color:null;
        point.fromBufferAttribute(a.position,vi).applyMatrix4(r.matrix);normal.fromBufferAttribute(a.normal,vi).applyNormalMatrix(nm);
        if(!Number.isFinite(point.x+point.y+point.z+normal.x+normal.y+normal.z))throw Error('原生交通顶点无效');
        data[o]=point.x;data[o+1]=point.y;data[o+2]=point.z;data[o+3]=normal.x;data[o+4]=normal.y;data[o+5]=normal.z;
        data[o+6]=r.color.r*(c?.getX(vi)??1);data[o+7]=r.color.g*(c?.getY(vi)??1);data[o+8]=r.color.b*(c?.getZ(vi)??1);
        data[o+9]=0;data[o+10]=+r.flat;keys[o+11]=p.base;
      }
    }
  }
  return {vertices,indirect,state,poseStarts:Uint32Array.from(pages,p=>p.base)};
}
export function selectTraffic(scene,pages,data,members=new Set(),rejected={}){
  members.clear();let actors=0,active=0,assemblies=0;
  for(let page=0;page<pages.length;page++){
    const p=pages[page],offset=page*4+1,{root}=p;
    data.indirect[offset]=0;
    if(root.parent!==scene||!root.visible||root.layers.mask!==1){add(rejected,'inactive-actor');continue;}
    let safe=true;
    for(const [m,{parent,matrix}] of p.nodes){
      if(m.matrixAutoUpdate)m.updateMatrix();
      if(m.parent!==parent||!m.visible||m.layers.mask!==1||!m.matrix.equals(matrix)){safe=false;break;}
    }
    const s=root.scale;
    if(!safe||!(s.x>0&&s.x===s.y&&s.y===s.z)||!p.rows.every(r=>(r.mesh.userData.fade??1)===1&&intact(r))){add(rejected,'body-fade-or-mutation');continue;}
    root.updateWorldMatrix(true,false);
    const pose=root.matrixWorld.elements,at=p.base*TRAFFIC_ROW_FLOATS;
    if(!pose.every(Number.isFinite)){add(rejected,'body-invalid-pose');continue;}
    data.state.set(pose,at);paintWhite.toArray(data.state,at+16);data.state[at+19]=1;
    for(const {mesh} of p.rows)members.add(mesh);
    data.indirect[offset]=1;actors++;active++;assemblies++;
  }
  return {members,stats:{instances:actors,pages:active,assemblies}};
}
