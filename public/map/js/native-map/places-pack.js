import { Box3, Matrix3, Sphere, Vector3 } from 'three';
export const PLACE_VERTEX_BYTES=44, PLACE_STATE_FLOATS=24;
const FORBIDDEN=['map','alphaMap','normalMap','bumpMap','displacementMap','roughnessMap','metalnessMap','emissiveMap','envMap','aoMap','lightMap'];
export function solidPlaceReason(mesh,material){
  const m=material,g=mesh.geometry,u=mesh.userData;
  if(mesh.type!=='Mesh'||mesh.count!==1||mesh.morphTargetInfluences||mesh.occlusionTest)return 'object-type';
  if(u.anim||u.part||u.rise||u.shrink||u.hole||u.nearSwap||u.fadeInverse||u.sceneOwn||u.nearScene||u.seasonWeight!==undefined||u.cityViewRole||mesh.customDepthMaterial)return 'animated-or-variant';
  if(!m?.isMeshStandardMaterial||m.isMeshPhysicalMaterial||m.visible===false||m.transparent||m.alphaTest||m.alphaHash||m.alphaToCoverage||m.side!==0||m.polygonOffset||m.wireframe||
    !m.depthWrite||!m.depthTest||!m.colorWrite||m.stencilWrite||m.clippingPlanes?.length||m.blending!==1||m.depthFunc!==3||m.roughness<.65||m.metalness!==0||(m.emissive.r!==0||m.emissive.g!==0||m.emissive.b!==0)||FORBIDDEN.some(k=>m[k]))return 'material-state';
  const {position,normal,color}=g.attributes;
  if(g.index||g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||position?.itemSize!==3||normal?.itemSize!==3||
    position.count!==normal.count||!position.count||position.count%3||(g.hasAttribute('aHome')||g.hasAttribute('aCityLimit')||g.hasAttribute('aCityDetailHeight')||g.hasAttribute('aCityRegion'))||m.vertexColors&&(!color||color.itemSize!==3||color.count!==position.count))return 'geometry-layout';
  return null;
}
export function packPlaces(source){
  let vertices=0;
  for(const spot of source)for(const row of spot.rows)vertices+=row.mesh.geometry.attributes.position.count;
  if(!vertices||vertices*PLACE_VERTEX_BYTES>512*1024*1024)throw Error('景点页顶点超出预算');
  const bytes=new ArrayBuffer(vertices*PLACE_VERTEX_BYTES),f=new Float32Array(bytes),u=new Uint32Array(bytes);
  const draws=new Uint32Array(4*source.length),state=new Float32Array(PLACE_STATE_FLOATS*source.length);
  const p=new Vector3(),n=new Vector3(),normal=new Matrix3(),box=new Box3(),sphere=new Sphere();
  let i=0;
  for(const [id,{rows}] of source.entries()){
    const start=i;box.makeEmpty();
    for(const {mesh,matrix,material,color} of rows){
      const a=mesh.geometry.attributes;normal.getNormalMatrix(matrix);
      for(let k=0;k<a.position.count;k++,i++){
        p.fromBufferAttribute(a.position,k).applyMatrix4(matrix);box.expandByPoint(p);
        n.fromBufferAttribute(a.normal,k).applyNormalMatrix(normal);
        const c=material.vertexColors?a.color:null,o=i*11;
        f[o]=p.x;f[o+1]=p.y;f[o+2]=p.z;f[o+3]=n.x;f[o+4]=n.y;f[o+5]=n.z;
        f[o+6]=color.r*(c?.getX(k)??1);f[o+7]=color.g*(c?.getY(k)??1);f[o+8]=color.b*(c?.getZ(k)??1);
        f[o+9]=+material.flatShading;u[o+10]=id;
        if(!Number.isFinite(p.x+p.y+p.z+n.x+n.y+n.z))throw Error('景点页顶点无效');
      }
    }
    box.getBoundingSphere(sphere);draws.set([i-start,0,start,0],id*4);
    state.set([sphere.center.x,sphere.center.y,sphere.center.z,sphere.radius],id*PLACE_STATE_FLOATS+16);
  }
  return {bytes,draws,state,vertices};
}
