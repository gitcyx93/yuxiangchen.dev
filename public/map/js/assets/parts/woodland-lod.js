import * as THREE from 'three';

// Physical crown height in pixels. Use the observer's camera in BOTH the colour and sun pass;
// an orthographic camera's footprint is independent of depth. No map zoom/distance constants.
export function treePixels(metreHeight,unit,halfLens,eyeDepth,ortho) {
  return metreHeight*unit*halfLens/(ortho?1:Math.max(.001,eyeDepth));
}
export const oakBand={far:72,near:126};
export function woodlandLod(mesh,places,height,role) {
  const mv={value:new THREE.Matrix4()}, lens={value:new THREE.Vector3()}, v=new THREE.Vector3(),vp=new THREE.Vector4();
  const {far,near}=oakBand, coarse=role==='far'||role==='clusters', cutoff=role==='clusters'?near:far;
  function select(renderer,camera) {
    mv.value.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
    const unit=mv.value.getMaxScaleOnAxis(), pixels=(camera.viewport?.w ?? renderer.getViewport(vp).w*renderer.getPixelRatio());
    const half=.5*pixels*camera.projectionMatrix.elements[5], ortho=!!camera.isOrthographicCamera;
    lens.value.set(unit*half,height,+ortho);
    const active=places.some(({matrix,scale})=>{
      v.setFromMatrixPosition(matrix);v.y+=height*scale*.60;v.applyMatrix4(mv.value);
      const px=treePixels(height,unit*scale,half,-v.z,ortho);return coarse?px<cutoff:px>=cutoff;
    });
    // Skip even the vertex work when the WHOLE repeated prototype is outside this level.
    mesh.geometry.setDrawRange(0,active?Infinity:0);
  }
  mesh.onBeforeRender=(r,s,c)=>select(r,c);
  mesh.onBeforeShadow=(r,o,c)=>select(r,c);
  for(const m of [mesh.material,mesh.customDepthMaterial]) {
    // The map's native renderer reads the same band from here (asset-surface-nodes.js); the stage ignores it.
    m.userData.oakLod={role,coarse,cutoff,far,near}; m.userData.nativeFirst=true;
    const prior=m.onBeforeCompile.bind(m), key=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>key+'-oak-'+role;
    m.onBeforeCompile=(s,r)=>{
      prior(s,r);s.uniforms.oakView=mv;s.uniforms.oakLens=lens;
      s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
        uniform mat4 oakView; uniform vec3 oakLens;`)
        .replace('void main() {',`void main() {
          float instanceH=length(instanceMatrix[1].xyz)*oakLens.y;
          vec3 root=instanceMatrix[3].xyz+vec3(0.,.60*instanceH,0.);
          float px=oakLens.x*instanceH/mix(max(.001,-(oakView*vec4(root,1.)).z),1.,oakLens.z);
          if (${coarse?'px>=':'px<'}${cutoff}.) {gl_Position=vec4(2.,2.,2.,1.);return;}`);
      if(role==='cards'||role==='clusters'){
        // Interpolate covered area, not radius; avoid an empty band when both representations change size.
        const fine=`smoothstep(${far}.,${near}.,px)`;
        s.vertexShader=s.vertexShader.replace('*wing.xy;',`*wing.xy*sqrt(${coarse?'1.-':''}${fine});`);
      }
    };
  }
}
