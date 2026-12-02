// Reflection of the actual bank, including things outside the main camera. A level is shared
// by all visible mirrors in a scene at that height. Sloping/rapid water uses the sky instead.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

import { mirrorWindow, outsideMirror } from './mirror-window.js';

const pools = new WeakMap(), planes = new WeakMap();
const heightOf = (o, level) => o.matrixWorld.elements[13] + level*o.matrixWorld.elements[5];
function mirrorFor(scene, renderer, y) {
  let scenes = pools.get(renderer); if (!scenes) pools.set(renderer, scenes = new WeakMap());
  let levels = scenes.get(scene); if (!levels) scenes.set(scene, levels = new Map());
  let entry = levels.get(y);
  if (!entry) {
    const probe = new Reflector(new THREE.BufferGeometry(), { textureWidth: 768, textureHeight: 512, multisample: 0 });
    probe.matrixWorld.makeRotationX(-Math.PI / 2).setPosition(0, y, 0);
    levels.set(y, entry = { probe, refs: 0, frame: -1, release() {
      if (--this.refs === 0) { levels.delete(y); probe.geometry.dispose(); probe.dispose(); }
    } });
  }
  return entry;
}

const vertex = `
  #include <common>
  #include <fog_pars_vertex>
  attribute vec2 waterUV, flowDir; attribute float column;
  uniform mat4 mirrorVP;
  varying vec2 vMark, vDir; varying vec3 vWorld; varying vec4 vMirror; varying float vDepth;
  void main(){
    vec4 world = modelMatrix * vec4(position,1.);
    vec4 mvPosition = viewMatrix * world;
    vWorld = world.xyz; vMark = waterUV; vDepth = column;
    vDir = normalize((mat3(modelMatrix)*vec3(flowDir.x,0.,flowDir.y)).xz);
    vMirror = mirrorVP * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const fragment = `
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D bank; uniform vec3 sky, ice, frost, deep, zenith;
  uniform float clock, wind, hasMirror, isCurrent, isIce, snow, stillness, salt;
  varying vec2 vMark, vDir; varying vec3 vWorld; varying vec4 vMirror; varying float vDepth;
  float hash(vec2 p){ return fract(sin(dot(p,vec2(51.7,27.3))) * 13241.31); }
  vec2 smallWaves(vec2 p){
    // Travelling crests follow chainage around every bend; not a world-aligned scrolling map.
    float adv = p.x-clock*.78;
    float feather = sin(adv*4.1+.8*sin(p.y*3.1+p.x*.57)) + .48*sin(adv*8.3-p.y*4.7);
    float resolve = 1.-smoothstep(.11,.46,max(fwidth(p.x),fwidth(p.y)));
    vec2 current = vec2(.084*feather,.048*sin(p.y*4.8+adv*2.9+feather*.6));
    vec2 breeze = vec2(.019*sin(p.x*2.7+p.y*1.4-clock*1.3),.011*sin(p.y*4.7+clock*.9+p.x*.6));
    vec2 cell=floor(p/4.5), delta=fract(p/4.5)*4.5-vec2(1.3+1.8*hash(cell+salt),1.3+1.8*hash(cell-salt));
    float d=length(delta), age=mod(clock+14.*hash(cell+salt+9.),14.);
    float band=(d-age*.46)/.19;
    vec2 ring=delta/max(.01,d)*sin(7.*band)*exp(-band*band)*smoothstep(.1,.5,age)*(1.-smoothstep(1.9,3.,age));
    return resolve*mix((breeze*wind+.065*ring)*stillness,current*(.7+.3*wind),isCurrent)*(1.-isIce);
  }
  void main(){
    if(vDepth<=0.) discard;
    vec2 d=smallWaves(vMark), axis=normalize(vDir);
    vec2 slope=axis*d.x+vec2(-axis.y,axis.x)*d.y;
    vec3 n=normalize(vec3(slope.x,1.,slope.y));
    vec3 eye=isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]) : normalize(cameraPosition-vWorld);
    float facing=clamp(dot(eye,n),0.,1.), F=.04+.96*pow(1.-facing,5.);
    vec3 R=reflect(-eye,n), reflected=sky*mix(vec3(1.),zenith,smoothstep(0.,.85,R.y));
    if(hasMirror>.5){
      vec2 uv=vMirror.xy/vMirror.w + slope*.021;
      reflected=mix(reflected,texture2D(bank,clamp(uv,0.,1.)).rgb,
        smoothstep(0.,.024,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))));
    }
    // The lit substrate below already lost light by exp(-absorption * column).
    // Add only water-leaving light and the specular interface here, in that order.
    float veil=.21*(1.-exp(-max(0.,vDepth)*1.55)); vec3 body=deep*sky;
    // Short, broken lines of aerated light over the gravel riffles, never on still water.
    if(isCurrent>.5){
      float shoal=.5+.5*sin(vMark.x*1.31+.9*sin(vMark.y*3.2));
      float crest=sin(vMark.x*8.1-clock*6.3+1.8*sin(vMark.y*2.6+vMark.x*.57));
      float glint=.24*smoothstep(.76,1.,crest)*smoothstep(.43,.94,shoal)*(1.-smoothstep(.08,.36,fwidth(vMark.x)));
      body=mix(body,sky,.66);veil+=glint;
    }
    if(isIce>.5){
      vec2 q=vMark*.78+vec2(.16*sin(vMark.y*1.4),.18*sin(vMark.x*1.2));
      float seam=abs(sin(q.x*.63+sin(q.y*.92)+.65*sin(q.x+q.y)));
      float line=1.-smoothstep(.006,.014+fwidth(seam),seam);
      float speck=.5+.5*sin(q.x*8.6+sin(q.y*7.1))*sin(q.y*5.9);
      float rime=(1.-smoothstep(.02,.36,vDepth))*(.36+.64*snow);
      body=mix(ice,frost,clamp(.40*line+.10*speck+rime,0.,1.))*sky;
      veil=.49+.36*rime+.13*line; F*=.67;
    }
    float alpha=F+(1.-F)*veil;
    gl_FragColor=vec4((reflected*F+body*veil*(1.-F))/max(alpha,.0001),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export function waterMaterial(ctx, kind) {
  const C=ctx.look.albedo.water, u=Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
    bank:{value:null}, mirrorVP:{value:new THREE.Matrix4()}, hasMirror:{value:0},
    sky:{value:new THREE.Color(ctx.look.light.morning.sky)}, zenith:{value:new THREE.Color(...C.zenith)},
    ice:{value:new THREE.Color(...C.ice)}, frost:{value:new THREE.Color(ctx.look.colors.snow)}, deep:{value:new THREE.Color(...C.body)},
    snow:ctx.snow, clock:ctx.wind.time, wind:ctx.wind.strength, salt:{value:ctx.seed%719},
    isCurrent:{value:+['stream','channel'].includes(kind)}, isIce:{value:+(kind==='pond' && ctx.season==='winter')}, stillness:{value:kind==='paddy'?.18:1},
  });
  return new THREE.ShaderMaterial({ uniforms:u, vertexShader:vertex, fragmentShader:fragment, transparent:true, depthWrite:false, fog:true });
}

// Reflection updates in the object's hook (before Three computes its main-camera matrices).
export function waterMesh(geometry, material, kind, level, planar) {
  const m=new THREE.Mesh(geometry,material), u=material.uniforms, inverse=new THREE.Matrix4();
  if (planar) planes.set(m,level);
  let held=null; m.userData.omitWaterReflection=true; m.renderOrder=1; m.name=kind;
  material.addEventListener('dispose',()=>{held?.release(); held=null;});
  m.onBeforeRender=(renderer,scene,camera)=>{
    if(scene.background?.isColor) u.sky.value.copy(scene.background);
    if(!planar || !renderer.isWebGLRenderer) return;
    const y=heightOf(m,level);
    if(camera.matrixWorld.elements[13]<=y) {u.hasMirror.value=0;return;}
    const entry=mirrorFor(scene,renderer,y), probe=entry.probe;
    if(held!==entry){held?.release();entry.refs++;held=entry;}
    if(entry.camera!==camera || entry.frame!==renderer.info.render.frame){
      const hidden=[], readers=[];
      scene.traverseVisible(o=>{
        if(planes.has(o) && heightOf(o,planes.get(o))===y) readers.push(o);
        if(o.userData.omitWaterReflection || o.name==='grass' || o.name==='edge-plants') hidden.push(o);
      });
      const aperture=!scene.overrideMaterial && !renderer.shadowMap.needsUpdate && mirrorWindow(probe.getRenderTarget(),camera,y,readers);
      if(aperture)scene.traverseVisible(o=>{if(outsideMirror(o,aperture)) hidden.push(o);});
      for(const o of hidden)o.visible=false;
      try {probe.onBeforeRender(renderer,scene,camera);} finally {for(const o of hidden)o.visible=true;}
      entry.camera=camera; entry.frame=renderer.info.render.frame;
    }
    u.mirrorVP.value.copy(probe.material.uniforms.textureMatrix.value).multiply(inverse.copy(probe.matrixWorld).invert());
    u.bank.value=probe.getRenderTarget().texture;u.hasMirror.value=1;
  };
  return m;
}
