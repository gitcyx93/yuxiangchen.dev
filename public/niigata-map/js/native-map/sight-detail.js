import { BackSide, BufferAttribute, BufferGeometry, FrontSide, Matrix4, Mesh, Vector3 } from 'three';

// Only rigid, flat-shaded architectural pieces. Trees, swaying plants,
// windows and their custom depth materials keep the original drawing path.
function prepare(o,g){
  const p=g.attributes.position,geometry=new BufferGeometry();
  for(const k of Object.keys(g.attributes))geometry.setAttribute(k,g.attributes[k]);
  const indices=new BufferAttribute(p.count<65535?new Uint16Array(p.count):new Uint32Array(p.count),1);
  geometry.setIndex(indices);
  if(!g.boundingSphere)g.computeBoundingSphere();
  if(!g.boundingBox)g.computeBoundingBox();
  const normals=new Float32Array(p.count),tiny=new Uint8Array(p.count/3);
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),diameter=g.boundingSphere.radius*2;
  for(let i=0;i<p.count;i+=3){
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);
    const edge=Math.max(a.distanceToSquared(b),b.distanceToSquared(c),c.distanceToSquared(a));
    b.sub(a).cross(c.sub(a));
    tiny[i/3]=edge<diameter*diameter*.002**2;
    b.normalize().toArray(normals,i);
  }
  const mesh=new Mesh(geometry,o.material);
  mesh.name=`fine-sight:${o.name}`;mesh.userData=o.userData;
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  g.addEventListener('dispose',()=>geometry.dispose());
  return {g,p,version:p.version,mesh,normals,tiny,indices,last:new Vector3(),margin:-1,small:false};
}
const inverse=new Matrix4(),eye=new Vector3(),centre=new Vector3();
export function sightDetail(cache,item,camera,frustum,shadow,height){
  const {object:o,geometry:g,material:m}=item;
  if(m.side!==FrontSide||o.customDepthMaterial||m.displacementMap||m.positionNode||m.wireframe||
     o.matrixWorld.determinant()<=0||g.index||g.attributes.aSway||o.isInstancedMesh||o.isSkinnedMesh)return item;
  if(!g.boundingBox)g.computeBoundingBox();
  if(!frustum.intersectsBox(g.boundingBox))return null;
  const side=shadow?(m.shadowSide??BackSide):m.side;
  if(side!==FrontSide&&side!==BackSide)return item;
  let q=cache.get(o);
  if(!q){q=prepare(o,g);cache.set(o,q);}
  if(q.g!==g||q.p!==g.attributes.position||q.p.version!==q.version)return item;
  const {mesh,normals,tiny,indices,last}=q,{radius,center}=g.boundingSphere;
  inverse.copy(o.matrixWorld).invert().multiply(camera.matrixWorld);
  if(camera.isOrthographicCamera)eye.setFromMatrixColumn(inverse,2);
  else eye.setFromMatrixPosition(inverse).sub(center);
  const extent=camera.isOrthographicCamera?0:radius/eye.length();
  if(!(extent<1))return item;
  eye.normalize();if(side===BackSide)eye.negate();
  // The moving overlay tracks the original silhouette. Never thin its
  // shadow on a camera zoom, even if the colour detail drops below a pixel.
  centre.copy(center).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  const worldRadius=radius*o.matrixWorld.getMaxScaleOnAxis();
  const pixels=worldRadius*height*camera.projectionMatrix.elements[5]/Math.max(.001,-centre.z-worldRadius);
  const small=!shadow&&camera.isPerspectiveCamera&&pixels<(q.small?150:115);
  // Keep all grazing faces through the angular width of the entire object
  // plus some slack. Reuse only while the new view fits inside that cone.
  if(q.small!==small||last.distanceTo(eye)+extent+.002>q.margin){
    q.margin=extent+(small ? .045 : .12);last.copy(eye);q.small=small;
    let n=0;
    for(let i=0;i<normals.length;i+=3){
      if(small&&tiny[i/3])continue;
      if(normals[i]*eye.x+normals[i+1]*eye.y+normals[i+2]*eye.z<-q.margin)continue;
      indices.array[n++]=i;indices.array[n++]=i+1;indices.array[n++]=i+2;
    }
    indices.clearUpdateRanges();indices.addUpdateRange(0,n);indices.needsUpdate=true;
    mesh.geometry.setDrawRange(0,n);
  }
  mesh.matrixWorld.copy(o.matrixWorld);mesh.material=m;mesh.layers.mask=o.layers.mask;
  mesh.castShadow=o.castShadow;mesh.receiveShadow=o.receiveShadow;
  return {...item,object:mesh,geometry:mesh.geometry,id:mesh.id};
}
