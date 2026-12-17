import { atlasCardNodes } from '../near-nature-nodes.js';
import * as T from 'three';
const AZIMUTHS=8, ELEVATIONS=[25,50,75].map(a=>a*Math.PI/180),TILE=256;
// All tiles are rendered from the derived mid model, with one existing renderer and restored state.
export function bakeVillageAtlas(renderer,source,lightSource){
 const world=new T.Scene(),model=source.clone(true);model.visible=true;world.add(model);world.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(model),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),extent=size.length()*1.04;
 const sun=lightSource.sun.clone();sun.castShadow=false;sun.position.copy(lightSource.direction).multiplyScalar(extent);sun.target.position.copy(center);world.add(sun,sun.target);
 const sky=lightSource.hemi.clone();world.add(sky);
 const rt=new T.WebGLRenderTarget(TILE*AZIMUTHS,TILE*ELEVATIONS.length,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});rt.texture.colorSpace=T.LinearSRGBColorSpace;
 const cam=new T.OrthographicCamera(-extent/2,extent/2,extent/2,-extent/2,.01,extent*6);
 const viewport=new T.Vector4(),scissor=new T.Vector4(),clear=new T.Color();renderer.getViewport(viewport);renderer.getScissor(scissor);renderer.getClearColor(clear);
 const previous={ratio:renderer.getPixelRatio(),target:renderer.getRenderTarget(),test:renderer.getScissorTest(),alpha:renderer.getClearAlpha(),auto:renderer.autoClear,tone:renderer.toneMapping,shadows:renderer.shadowMap.enabled};
 try{renderer.setPixelRatio(1);renderer.shadowMap.enabled=false;renderer.toneMapping=T.NoToneMapping;renderer.setRenderTarget(rt);renderer.setClearColor(0,0);renderer.autoClear=false;renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
  for(let row=0;row<ELEVATIONS.length;row++)for(let col=0;col<AZIMUTHS;col++){const a=col/AZIMUTHS*Math.PI*2,e=ELEVATIONS[row];cam.position.copy(center).add(new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar(extent*2));cam.lookAt(center);cam.updateMatrixWorld();renderer.setViewport(col*TILE,row*TILE,TILE,TILE);renderer.setScissor(col*TILE,row*TILE,TILE,TILE);renderer.clear();renderer.render(world,cam);}
 }catch(error){rt.dispose();throw error;}finally{renderer.setPixelRatio(previous.ratio);renderer.setRenderTarget(previous.target);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(previous.test);renderer.setClearColor(clear,previous.alpha);renderer.autoClear=previous.auto;renderer.toneMapping=previous.tone;renderer.shadowMap.enabled=previous.shadows;}
 return{target:rt,center,extent,azimuths:AZIMUTHS,elevations:ELEVATIONS};
}
export function createAtlasBillboard(atlas,range,native=false){
 // This whole-neighbourhood card is only used in elevated distant views. It does not
 // write a fictitious flat depth across the terrain; low views retain the 3D mid model.
 const bindings={uAtlas:{value:atlas.target.texture},uAngles:{value:new T.Vector4()},uRange:range,uGain:{value:1}};
 const material=native?atlasCardNodes(bindings,T.DoubleSide):new T.ShaderMaterial({uniforms:{...bindings,...T.UniformsUtils.clone(T.UniformsLib.fog)},transparent:false,depthWrite:false,depthTest:false,side:T.DoubleSide,fog:true,
 vertexShader:`varying vec2 vUv;\n#include <fog_pars_vertex>\nvoid main(){vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform sampler2D uAtlas;uniform vec4 uAngles;uniform vec2 uRange;uniform float uGain;varying vec2 vUv;\n#include <fog_pars_fragment>\nvec4 tile(float x,float y){vec2 uv=(vec2(mod(x,8.),y)+clamp(vUv,vec2(.003),vec2(.997)))/vec2(8.,3.);return texture2D(uAtlas,uv);}
 void main(){float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(n<uRange.x||n>=uRange.y)discard;float a=floor(uAngles.x),e=floor(uAngles.y);vec4 c=mix(mix(tile(a,e),tile(a+1.,e),fract(uAngles.x)),mix(tile(a,min(2.,e+1.)),tile(a+1.,min(2.,e+1.)),fract(uAngles.x)),fract(uAngles.y));if(c.a<.25)discard;gl_FragColor=vec4(c.rgb/max(c.a,.01)*uGain,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}`});
 const mesh=new T.Mesh(new T.PlaneGeometry(atlas.extent,atlas.extent),material);mesh.position.copy(atlas.center);mesh.name='cozy-far-same-asset-atlas';mesh.renderOrder=1;
 return{mesh,update(camera,root){const center=root.localToWorld(atlas.center.clone()),d=camera.position.clone().sub(center);mesh.quaternion.copy(camera.quaternion);const a=(Math.atan2(d.x,d.z)/Math.PI/2+1)%1*8,e=T.MathUtils.clamp((Math.asin(d.y/d.length())-ELEVATIONS[0])/(ELEVATIONS[1]-ELEVATIONS[0]),0,2);material.uniforms.uAngles.value.set(a,e,0,0);},replace(next){const old=atlas;atlas=next;mesh.geometry.dispose();mesh.geometry=new T.PlaneGeometry(next.extent,next.extent);mesh.position.copy(next.center);material.uniforms.uAtlas.value=next.target.texture;old.target.dispose();}};
}
