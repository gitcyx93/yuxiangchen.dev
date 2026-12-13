// A portal for object submission, not a crop of the image. Reflector keeps its full target,
// projection, viewport and clear (scissoring changed water pixels by 1/255 on Metal).
import * as THREE from 'three';

const casters = new WeakMap(), scales = new WeakMap();
// Only opt in a finish whose vertex motion is bounded. Unknown shaders and hierarchies pass through.
export function mirrorCaster(material, bend = 0, wind = null) { casters.set(material, { bend, wind }); }

const view = new THREE.Matrix4(), mvp = new THREE.Matrix4(), flipX = new THREE.Matrix4().makeScale(-1,1,1);
const flipY = new THREE.Matrix4().makeScale(1,-1,1), corner = new THREE.Vector4(), crop = new THREE.Matrix4();
const frustum = new THREE.Frustum(), box = new THREE.Box3(), support = new THREE.Vector3(), instance = new THREE.Matrix4();
export function mirrorWindow(target, camera, height, surfaces) {
  if (camera.parent || !surfaces.length || camera.scale.x!==1 || camera.scale.y!==1 || camera.scale.z!==1) return null;
  // Reflect the world in the horizontal plane, then reverse camera-space X to restore
  // handedness. Reflector's oblique near plane changes clip Z only, not sampled XY/W.
  flipY.elements[13] = 2*height;
  view.copy(camera.projectionMatrix).multiply(flipX).multiply(camera.matrixWorldInverse).multiply(flipY);
  let left=1, bottom=1, right=-1, top=-1;
  for (const m of surfaces) {
    const g=m.geometry, u=m.material.uniforms;
    if (!g.boundingBox) g.computeBoundingBox();
    // NDC units. Still-water sine vector length ≤ .022, ripple ≤ .065, UV shift × .021.
    // Include two extra texels for linear filtering and projected-corner rounding.
    const drift=2*.021*Math.abs(u.stillness.value)*(.022*Math.abs(u.wind.value)+.065);
    const padX=drift+4/target.width, padY=drift+4/target.height;
    mvp.multiplyMatrices(view,m.matrixWorld);
    const {min,max}=g.boundingBox;
    for (let i=0;i<8;i++) {
      corner.set(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z,1).applyMatrix4(mvp);
      if (corner.w<=.001) return null;
      const x=corner.x/corner.w, y=corner.y/corner.w;
      left=Math.min(left,x-padX);right=Math.max(right,x+padX);
      bottom=Math.min(bottom,y-padY);top=Math.max(top,y+padY);
    }
  }
  if(left<=-1 && right>=1 && bottom<=-1 && top>=1) return null;
  crop.set(2/(right-left),0,0,-(right+left)/(right-left), 0,2/(top-bottom),0,-(top+bottom)/(top-bottom), 0,0,1,0, 0,0,0,1);
  return frustum.setFromProjectionMatrix(crop.multiply(view));
}

function instanceScale(o) {
  if (!o.isInstancedMesh) return 1;
  let data=scales.get(o);
  if (!data || data.version!==o.instanceMatrix.version || data.count!==o.count) {
    let max=0;
    for(let i=0;i<o.count;i++){o.getMatrixAt(i,instance);max=Math.max(max,instance.getMaxScaleOnAxis());}
    scales.set(o,data={max,version:o.instanceMatrix.version,count:o.count});
  }
  return data.max;
}
export function outsideMirror(o, aperture) {
  const motion=casters.get(o.material);
  if(!aperture || !motion || o.children.length || !o.frustumCulled) return false;
  const shape=o.isInstancedMesh?o:o.geometry;
  if(!shape.boundingBox)shape.computeBoundingBox();
  box.copy(shape.boundingBox).applyMatrix4(o.matrixWorld);
  let pad=0;
  if(motion.wind){
    // Evergreen shader: dir * mat3(model)/length(col0) * bend * sway² * gust (≤1),
    // followed by instance and model matrices. Each operator norm ≤ √3 × longest column.
    const world=o.matrixWorld.getMaxScaleOnAxis(), metres=support.setFromMatrixColumn(o.matrixWorld,0).length();
    pad=6*world*world/metres*instanceScale(o)*motion.bend*Math.abs(motion.wind.strength.value)*motion.wind.direction.value.length();
  }
  for(let i=0;i<4;i++){ // side planes only; the mirror's real near/far clip remains authoritative
    const p=aperture.planes[i],n=p.normal;
    support.set(box[n.x<0?'min':'max'].x,box[n.y<0?'min':'max'].y,box[n.z<0?'min':'max'].z);
    if(p.distanceToPoint(support)<-pad-.001)return true;
  }
  return false;
}
