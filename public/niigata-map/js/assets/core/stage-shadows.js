// Opt-in for the asset stage, not a global ShaderChunk patch. Three r186 SunLight
// owns two snapped, overlapping light cameras and a single horizontal depth atlas.
import * as THREE from 'three';
import { bakeFootContacts } from './contact-field.js';
import { bakeShelter } from './shelter-field.js';

// Fixed disk quadrature: the pattern lives on the light plane, not the screen or a clock.
const disk = Array.from({length:16}, (_, i) => {
  const r = Math.sqrt((i+.5)/16), a = i * 2.399963;
  return `vec2(${(r*Math.cos(a)).toFixed(6)},${(r*Math.sin(a)).toFixed(6)})`;
}).join(',');
const pcss = `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_BASIC) && NUM_SUN_LIGHT_SHADOWS > 0
uniform float stageSunSlope, stageGI;
uniform sampler2D stageFeet;
uniform vec4 stageFootUV, stageShelterUV;
uniform sampler2D stageShelter;
// Four short sky probes outside the surface. A roof blocks fill, not sunlight twice.
float roofProbe(vec3 p, vec3 n, vec2 d) {
  vec2 uv=(p.xz+d-stageShelterUV.xy)*stageShelterUV.zw;
  float dy=texture2D(stageShelter,uv).r-p.y;
  return smoothstep(.30,1.50,dy)*smoothstep(-.08,.18,dot(n,vec3(d.x,dy,d.y)));
}
const vec2 disk[16] = vec2[16](${disk});
// Bilinear interpolation of comparisons (not depths). Integer fetches are clamped to this tile.
float litQuad(sampler2D atlas, vec2 p, float z, ivec2 lo, ivec2 hi) {
  vec2 f = fract(p); ivec2 b = ivec2(floor(p));
  vec4 d = vec4(texelFetch(atlas,clamp(b,lo,hi),0).r, texelFetch(atlas,clamp(b+ivec2(1,0),lo,hi),0).r,
                texelFetch(atlas,clamp(b+ivec2(0,1),lo,hi),0).r, texelFetch(atlas,clamp(b+ivec2(1),lo,hi),0).r);
  vec4 l = step(vec4(z),d); return mix(mix(l.x,l.y,f.x),mix(l.z,l.w,f.x),f.y);
}
float tileVisibility(sampler2D atlas, int tile, vec3 receiver) {
  mat4 m = sunShadowMatrix[tile]; ivec2 dims = textureSize(atlas,0);
  // Orthographic rows give texture units per metre (including the atlas viewport inset).
  float pxPerM = length(vec3(m[0].y,m[1].y,m[2].y)) * float(dims.y);
  float dzPerM = length(vec3(m[0].z,m[1].z,m[2].z));
  vec3 uvz = (m*vec4(receiver,1.)).xyz;
  vec2 p = uvz.xy*vec2(dims)-.5;
  ivec2 lo = ivec2(tile*(dims.x/2),0), hi = lo+ivec2(dims.x/2,dims.y)-1;
  float z = uvz.z - dzPerM*(.008 + .24/pxPerM);
  float dist = 0., blockers = 0.;
  for(int i=0;i<9;i++) {
    vec2 offset = i==8 ? vec2(0.) : disk[(2*i+1)%16]*.586*pxPerM;
    float d = texelFetch(atlas,clamp(ivec2(floor(p+offset+.5)),lo,hi),0).r;
    if(d<z){dist += z-d; blockers += 1.;}
  }
  float penumbra = min(.586,stageSunSlope*dist/(max(blockers,1.)*dzPerM)) * pxPerM;
  // In contact, one texel filters the hard edge; higher blockers cover a wider disk in metres.
  if(penumbra <= 1.) {
    // Integrate a 2x2 footprint even at the foot: the existing grass pass writes 1/4 texels.
    return .25*(litQuad(atlas,p+vec2(.5,.5),z,lo,hi)+litQuad(atlas,p+vec2(-.5,.5),z,lo,hi)+
                litQuad(atlas,p+vec2(.5,-.5),z,lo,hi)+litQuad(atlas,p-vec2(.5),z,lo,hi));
  }
  float lit = 0.;
  for(int i=0;i<16;i++) lit += litQuad(atlas,p+disk[i]*penumbra,z,lo,hi);
  return lit/16.;
}
float stageDirect = 1.;
float atlasVisibility(sampler2D atlas, SunLightShadow sun, int index) {
  float depth = vSunShadowWorldPosition.w; vec3 pos = vSunShadowWorldPosition.xyz + vSunShadowWorldNormal*sun.shadowNormalBias;
  vec4 nearBand = sunShadowCascade[0], farBand = sunShadowCascade[1];
  if(depth>=farBand.y) return 1.;
  if(depth<=nearBand.z) return tileVisibility(atlas,0,pos);
  float farLit = tileVisibility(atlas,1,pos);
  if(depth<nearBand.y) return mix(tileVisibility(atlas,0,pos),farLit,smoothstep(nearBand.z,nearBand.y,depth));
  return mix(farLit,1.,smoothstep(farBand.z,farBand.y,depth));
}
float stageVisibility(sampler2D atlas, SunLightShadow sun, int index) {
  stageDirect=atlasVisibility(atlas,sun,index); return stageDirect;
}
#define getSunShadow stageVisibility
#endif`;

export function makeStageShadows(sun) {
  const slope = {value: .026}, feet = {value:null}, footUV = {value:new THREE.Vector4()};
  const gi = {value:0}, shelter = {value:null}, shelterUV = {value:new THREE.Vector4()};
  const bounds = new THREE.Sphere(), prepared = new WeakSet();
  function prepare(material) {
    if (!material?.isMeshStandardMaterial || prepared.has(material)) return;
    prepared.add(material);
    const base = material.onBeforeCompile.bind(material), baseKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => baseKey+'-stage-pcss';
    material.onBeforeCompile = (s,r) => {
      base(s,r);
      Object.assign(s.uniforms, { stageSunSlope:slope, stageGI:gi, stageFeet:feet, stageFootUV:footUV, stageShelter:shelter, stageShelterUV:shelterUV });
      s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n'+pcss)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_BASIC) && NUM_SUN_LIGHT_SHADOWS > 0
          if(receiveShadow && stageGI>0.){
            vec3 n=normalize(vSunShadowWorldNormal), p=vSunShadowWorldPosition.xyz+.12*n;
            vec2 d=vec2(.65,0.), outward=.42*n.xz;
            float cover=.25*(roofProbe(p,n,outward+d)+roofProbe(p,n,outward-d)+roofProbe(p,n,outward+d.yx)+roofProbe(p,n,outward-d.yx));
            // Between posts the overhead opening matters more than the remote edges of the eave.
            cover=mix(cover,max(cover,roofProbe(p,n,.24*n.xz)),.62*(1.-abs(n.y)));
            // Sheltered walls lose the sky lobe, not all the warm reflected light from below.
            #if NUM_HEMI_LIGHTS > 0
              float w=clamp(.5+.5*n.y,0.,1.);
              vec3 top=w*hemisphereLights[0].skyColor, bot=(1.-w)*hemisphereLights[0].groundColor;
              reflectedLight.indirectDiffuse *= (bot+top*(1.-.89*cover))/max(bot+top,vec3(.0001));
            #endif
            // A sun-facing floor behind an occluder also receives less nearby bounce. Use the
            // existing filtered shadow, including moving crowns; don't darken a back-facing roof.
            float facing=dot(mat3(viewMatrix)*n,sunLights[0].direction);
            float elevation=(sunLights[0].direction*mat3(viewMatrix)).y;
            reflectedLight.indirectDiffuse *= 1.-.38*smoothstep(.18,.50,elevation)*(1.-stageDirect)*smoothstep(.12,.65,n.y)*smoothstep(.04,.23,facing);
          }
          if(receiveShadow && vSunShadowWorldPosition.y<.30){
            vec2 uv=(vSunShadowWorldPosition.xz-stageFootUV.xy)*stageFootUV.zw;
            float ao=texture2D(stageFeet,uv).r*(1.-smoothstep(0.,.30,vSunShadowWorldPosition.y));
            reflectedLight.indirectDiffuse *= 1.-mix(.48,.54,stageGI)*ao; reflectedLight.directDiffuse *= 1.-mix(.28,.18,stageGI)*ao;
          }
          #endif`);
    };
  }
  return { slope, gi, prepare,
    rebuild(root, box) {
      box.getBoundingSphere(bounds);
      root.traverse(o => {
        if (!o.isMesh && !o.isPoints) return; // the meadow's distant samples use a standard lit material too
        if (Array.isArray(o.material)) o.material.forEach(prepare); else prepare(o.material);
        const depth = o.customDepthMaterial;
        if (depth?.userData.leafLayers && !depth.defines.STAGE_LEAF_LAYERS) {
          depth.defines.STAGE_LEAF_LAYERS = 1;
          depth.needsUpdate = true;
        }
      });
      const field = bakeFootContacts(root,box);
      feet.value?.dispose(); feet.value=field.texture; footUV.value.copy(field.uv);
      const roof = bakeShelter(root);
      shelter.value?.dispose(); shelter.value=roof.texture; shelterUV.value.copy(roof.uv);
    },
    update(camera) {
      // End the fade beyond the model (not camera.far and not the much larger presentation disc).
      sun.shadow.camera.far = Math.max(45,(camera.position.distanceTo(bounds.center)+bounds.radius+1)/.89);
    },
  };
}
