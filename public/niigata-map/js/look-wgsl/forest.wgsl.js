// Native representation budget; each enabled tier can be populated by the
// shared prelude. Disabled costlier tiers fall through to the single card.
export const MAP_FOREST_TIER_WGSL=/* wgsl */`
fn mapForestTier(pixels:f32,mask:u32)->u32 {
  if(pixels>=68.0&&(mask&1u)!=0u){return 0u;}
  if(pixels>=21.0&&(mask&2u)!=0u){return 1u;}
  return 2u;
}
`;
export const MAP_FOREST_MUTED_WGSL=/* wgsl */`
fn mapForestMuted(base:vec3f,green:f32,broad:f32,params:vec4f,conifer:f32)->vec3f {
  let lum=dot(base,vec3f(.3,.59,.11));
  return mix(vec3f(lum),base,mix(params.x,params.y,green))*mix(params.z,params.w,green)*.9*mix(conifer,1.,broad);
}
`;
export const MAP_FOREST_LIT_WGSL=/* wgsl */`
fn mapForestLit(muted:vec3f,green:f32,broad:f32,wrap:f32,dark:vec3f,shade:vec3f,light:vec3f,sun:vec3f,warm:vec3f)->vec3f {
  let lo=muted*mix(dark,shade,green);
  let hi=muted*mix(light,sun,green)*mix(1.25,1.,broad)+warm*broad;
  return mix(lo,hi,wrap);
}
`;
export const MAP_FOREST_WRAP_WGSL=/* wgsl */`
fn mapForestWrap(n:vec3f,sun:vec3f,span:vec2f)->f32 {return smoothstep(span.x,span.y,dot(n,sun));}
`;
export const MAP_FOREST_HUE_WGSL=/* wgsl */`
fn mapForestHue(hueA:vec3f,hueB:vec3f,spring:vec3f,summer:vec3f,season:vec4f,lot:f32,model:f32)->vec3f {
  let hue=mix(vec3f(1.),mix(hueA,hueB,lot),season.x+season.y);
  return hue*(vec3f(1.)+((spring-1.)*season.x+(summer-1.)*season.y)*model);
}
`;
