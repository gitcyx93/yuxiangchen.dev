// Upper envelope of nearby rigid geometry, in stage metres. Unlike a shadow or a
// colour bake, this records only the heights of solid surfaces: no sun, pigment,
// moving cards, seasonal leaves or snow. Rebuilt when the stage replaces its model.
import * as THREE from 'three';

export function bakeShelter(root) {
  const bounds = new THREE.Box3(), meshes = [], box = new THREE.Box3();
  root.updateWorldMatrix(true,true);
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !o.material?.userData.contactCaster || o.material.alphaMap || o.material.map) return;
    const g=o.geometry; if (g.attributes.aSway || g.attributes.wing) return;
    if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    // Exclude flat receiver sheets and field levees; do not spend the yard's resolution on the surrounding plain.
    const rise=box.max.y-box.min.y, span=Math.max(box.max.x-box.min.x,box.max.z-box.min.z);
    if (rise<.85 || rise<.035*span) return;
    meshes.push(o); bounds.union(box);
  });
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(),new THREE.Vector3());
  bounds.expandByScalar(2);
  const {min,max}=bounds, cell=Math.max(.12,(max.x-min.x)/512,(max.z-min.z)/512);
  const w=Math.max(1,Math.ceil((max.x-min.x)/cell)),h=Math.max(1,Math.ceil((max.z-min.z)/cell));
  const base=Math.min(-8,min.y-8), heights=new Float32Array(w*h).fill(base), v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  for (const mesh of meshes) {
    const {index,attributes:{position}}=mesh.geometry, n=index?.count ?? position.count;
    for(let i=0;i<n;i+=3){
      for(let k=0;k<3;k++){
        const p=v[k].fromBufferAttribute(position,index?index.getX(i+k):i+k).applyMatrix4(mesh.matrixWorld);
        p.x=(p.x-min.x)/cell-.5; p.z=(p.z-min.z)/cell-.5;
      }
      const [a,b,c]=v, bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z,area=bx*cz-bz*cx;
      if(Math.abs(area)<1e-6) continue;
      const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),x1=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)));
      const z0=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z))),z1=Math.min(h-1,Math.floor(Math.max(a.z,b.z,c.z)));
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        const s=((x-a.x)*cz-(z-a.z)*cx)/area,t=(bx*(z-a.z)-bz*(x-a.x))/area;
        if(s>=0&&t>=0&&s+t<=1){const j=z*w+x;heights[j]=Math.max(heights[j],a.y+(b.y-a.y)*s+(c.y-a.y)*t);}
      }
    }
  }
  // Half-floats support bilinear sampling in WebGL 2 without float32 filtering extensions.
  const texture=new THREE.DataTexture(Uint16Array.from(heights,THREE.DataUtils.toHalfFloat),w,h,THREE.RedFormat,THREE.HalfFloatType);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
  return {texture,uv:new THREE.Vector4(min.x,min.z,1/(w*cell),1/(h*cell))};
}
