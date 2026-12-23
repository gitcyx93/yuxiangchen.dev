import { Box3,Frustum,InstancedBufferAttribute,InstancedMesh,Matrix4,Object3D,Sphere,Vector3 } from 'three';
import { StorageInstancedBufferAttribute } from 'three/webgpu';
import { sightDetail } from './sight-detail.js';

// Residual models after native ownership and sorting. Each view keeps its
// own buffers; a span always keeps the source's triangle order.
const stock=Object3D.prototype;
function sectionSize(o,g){
  const a=g.attributes;
  if(o.name==='breakwaters'&&o.userData.layer==='terrain')return 36;
  if(o.name==='stations'&&o.parent?.name==='transport-station'&&a.color)return 36;
  if(o.name==='bridges'&&o.userData.wide&&a.color)return 36;
  if(o.userData.layer==='routes'&&a.aRail&&a.aCentre&&a.aCityRail)return 36;
  return 0;
}
function compile(g,size){
  const p=g.attributes.position,c=g.attributes.aCentre,index=g.index,n=index?.count??p.count;
  const groups=[],v=new Vector3(),centre=new Vector3();
  for(let first=0;first<n;first+=size){
    const box=new Box3(),end=Math.min(n,first+size);
    for(let j=first;j<end;j++){
      const i=index?index.getX(j):j;
      v.fromBufferAttribute(p,i);box.expandByPoint(v);
      if(c){
        // Rail thickness changes in the vertex shader. Include both the
        // centreline and the widest permitted zoom (1400/110 plus overshoot).
        centre.fromBufferAttribute(c,i);box.expandByPoint(centre);
        box.expandByPoint(v.sub(centre).multiplyScalar(16).add(centre));
      }
    }
    groups.push({first,end,box:box.expandByScalar(.001)});
  }
  return {g,p,c,index,groups,pv:p.version,cv:c?.version,iv:index?.version};
}
// Separate per-view prefixes. Animation, light-rectangle tracking and source
// visibility still operate on every original pose, not on these short lists.
const matrix=new Matrix4(),sphere=new Sphere();
function anyRock(o,g,frustum){
  if(!g.boundingSphere)g.computeBoundingSphere();
  for(let i=0;i<o.count;i++){
    o.getMatrixAt(i,matrix);
    if(frustum.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(matrix)))return o;
  }
  return null;
}
function instancePrefix(o,g,frustum,local,cache){
  const attr=o.instanceMatrix,colour=o.instanceColor;
  let q=cache.get(o);
  if(!q||q.attr!==attr||q.colour!==colour||q.g!==g||q.count!==o.count){
    const mesh=new InstancedMesh(g,o.material,o.count);
    if(colour){
      // Both the vertex transform and the window bands read the same pose.
      // A second, origin-only copy would upload every block on a short pan.
      mesh.instanceMatrix=new StorageInstancedBufferAttribute(mesh.instanceMatrix.array,16);
      mesh.instanceColor=new InstancedBufferAttribute(new Float32Array(o.count*3),3);
    }
    mesh.userData=o.userData;mesh.name=o.name;mesh.castShadow=o.castShadow;mesh.receiveShadow=o.receiveShadow;
    mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
    if(!g.boundingSphere)g.computeBoundingSphere();
    if(q)q.mesh.dispose();
    cache.set(o,q={attr,colour,count:o.count,g,mesh,clip:new Matrix4(),
      ids:new Int32Array(o.count).fill(-1),visible:new Uint32Array(o.count)});
  }
  const {mesh,ids,visible}=q;
  mesh.matrixWorld.copy(o.matrixWorld);mesh.material=o.material;mesh.layers.mask=o.layers.mask;
  mesh.castShadow=o.castShadow;mesh.receiveShadow=o.receiveShadow;mesh.renderOrder=o.renderOrder;
  const moved=q.version!==attr.version,paint=q.paint!==colour?.version;
  if(!moved&&!paint&&q.clip.equals(local))return q.whole?o:mesh.count?mesh:null;
  q.clip.copy(local);q.version=attr.version;q.paint=colour?.version;
  // In broad views even one block entering near the head used to upload
  // almost the whole city again. Keep the resident draw above a quarter.
  const limit=colour?Math.max(16,o.count/4):Infinity;
  let count=0;
  for(let i=0;i<o.count;i++){
    // Both cleared shore rocks and fully lowered blocks have zero scale.
    const k=i*16,a=attr.array;
    if(!a[k]&&!a[k+1]&&!a[k+2])continue;
    o.getMatrixAt(i,matrix);
    if(!frustum.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(matrix)))continue;
    if(count>=limit){q.whole=true;return o;}
    visible[count++]=i;
  }
  let first=Infinity,end=0,repaint=false;
  for(let n=0;n<count;n++){
    const i=visible[n],replace=q.whole||ids[n]!==i||paint;
    if(replace||moved&&matrixNeedsCopy(mesh.instanceMatrix.array,n*16,attr.array,i*16)){
      ids[n]=i;first=Math.min(first,n);end=n+1;
      o.getMatrixAt(i,matrix);mesh.setMatrixAt(n,matrix);
      if(colour&&replace){
        repaint=true;
        mesh.instanceColor.setXYZ(n,colour.getX(i),colour.getY(i),colour.getZ(i));
      }
    }
  }
  if(count<mesh.count)ids.fill(-1,count,mesh.count);
  q.whole=false;mesh.count=count;
  if(end)for(const a of [mesh.instanceMatrix,repaint&&mesh.instanceColor])if(a){
    a.clearUpdateRanges();a.addUpdateRange(first*a.itemSize,(end-first)*a.itemSize);a.needsUpdate=true;
  }
  return count?mesh:null;
}
function matrixNeedsCopy(a,i,b,j){
  for(let k=0;k<16;k++)if(a[i+k]!==b[j+k])return true;
  return false;
}
export function modelSections(){
  const cache=new WeakMap(),vp=new Matrix4(),local=new Matrix4(),frustum=new Frustum();
  return (list,camera,shadow=false,height=globalThis.innerHeight)=>{
    let result,at=0;
    for(let i=0;i<list.length;i++){
      const item=list[i],o=item.object,g=item.geometry;
      if(!o?.isMesh||!g?.attributes?.position)continue;
      if(o.userData.sightStructure&&o.geometry===g&&!g.indirect&&item.group==null&&!g.groups.length&&
          g.drawRange.start===0&&g.drawRange.count===Infinity&&!o.occlusionTest&&
          o.onBeforeRender===stock.onBeforeRender&&o.onBeforeShadow===stock.onBeforeShadow&&!Object.keys(g.morphAttributes).length){
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(local.multiplyMatrices(vp,o.matrixWorld),camera.coordinateSystem,camera.reversedDepth);
        const drawn=sightDetail(cache,item,camera,frustum,shadow,height);
        if(drawn===item)continue;
        result??=[];
        for(;at<i;at++)result.push(list[at]);at=i+1;
        if(drawn)result.push(drawn);
        continue;
      }
      const rocks=o.userData.layer==='terrain'&&(o.name==='sea stacks'||o.name==='shore rocks')&&!o.instanceColor;
      const blocks=o.userData.layer==='townmass'&&o.name==='town-mass'&&o.instanceColor?.itemSize===3;
      if(o.isInstancedMesh&&(rocks||blocks)&&o.geometry===g&&!g.indirect&&!o.morphTexture&&
          o.onBeforeRender===stock.onBeforeRender&&o.onBeforeShadow===stock.onBeforeShadow){
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(local.multiplyMatrices(vp,o.matrixWorld),camera.coordinateSystem,camera.reversedDepth);
        // Keep the original flat-lit rocks for colour. Repacking even a
        // partially visible batch changed the shading of the cliff faces.
        const mesh=rocks&&!shadow?anyRock(o,g,frustum):instancePrefix(o,g,frustum,local,cache);
        if(mesh===o)continue;
        result??=[];
        for(;at<i;at++)result.push(list[at]);at=i+1;
        if(mesh)result.push({...item,object:mesh,id:mesh.id});
        continue;
      }
      if(!(o.userData.layer==='routes'||o.name==='bridges'||o.name==='breakwaters'))continue;
      const size=sectionSize(o,g);
      if(!size||o.isInstancedMesh||o.isSkinnedMesh||o.geometry!==g||item.group!=null||g.groups.length||g.indirect||
          o.onBeforeRender!==stock.onBeforeRender||o.onBeforeShadow!==stock.onBeforeShadow||o.occlusionTest||
          g.drawRange.start!==0||g.drawRange.count!==Infinity||Object.keys(g.morphAttributes).length)continue;
      let q=cache.get(o);
      if(!q){q=compile(g,size);cache.set(o,q);}
      const {p,c,index,groups}=q;
      if(q.g!==g||g.index!==index||g.attributes.position!==p||g.attributes.aCentre!==c||
          p.version!==q.pv||c?.version!==q.cv||index?.version!==q.iv)continue;
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(local.multiplyMatrices(vp,o.matrixWorld),camera.coordinateSystem,camera.reversedDepth);
      // Trim the ends of the ordered run, keeping one draw, the real
      // object (including its current fade and casting state) and indices.
      let first=0,last=groups.length-1;
      while(first<=last&&!frustum.intersectsBox(groups[first].box))first++;
      while(last>=first&&!frustum.intersectsBox(groups[last].box))last--;
      // A partial high-speed track range can change the lighting of a
      // narrow strip along its side. Only drop complete invisible runs.
      if((c&&first<=last)||(first===0&&last===groups.length-1))continue;
      result??=[];
      for(;at<i;at++)result.push(list[at]);at=i+1;
      if(first<=last){
        const start=groups[first].first,count=groups[last].end-start;
        result.push({...item,group:{start,count,materialIndex:0}});
      }
    }
    if(!result)return list;
    for(;at<list.length;at++)result.push(list[at]);
    return result;
  };
}
