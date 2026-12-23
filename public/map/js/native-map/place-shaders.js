import { MAP_FRUSTUM_SPHERE_WGSL } from '../map-frustum-sphere.js';
// Per-place world pose, sharing the native core Frame and main attachments.
const PLACE_ABI=`struct Frame {vp:mat4x4f,eye:vec4f,sunDir:vec4f,sunColor:vec4f,weather:vec4f}
struct Place {world:mat4x4f,bounds:vec4f,state:vec4f}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> places:array<Place>;
`;
export const PLACE_CULL_WGSL=PLACE_ABI+MAP_FRUSTUM_SPHERE_WGSL+`
struct Draw {vertexCount:u32,count:u32,firstVertex:u32,firstInstance:u32}
@group(0) @binding(2) var<storage,read_write> draws:array<Draw>;
override sunView:bool=false;
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=arrayLength(&places)){return;}
  let s=places[id.x];draws[id.x].count=0u;
  if(s.state.x<.5||(sunView&&s.state.y<.5)){return;}
  let p=s.world*vec4f(s.bounds.xyz,1.);let r=s.bounds.w*length(s.world[0].xyz);
  if(mapSphereOutside(frame.vp,p,r)){return;}
  draws[id.x].count=1u;
}
`;
export const PLACE_RENDER_WGSL=PLACE_ABI+`
struct Lights { sky:vec4f,ground:vec4f,fog:vec4f,range:vec4f }
@group(0) @binding(2) var<uniform> look:Lights;
struct Out {@builtin(position) clip:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) color:vec4f}
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) color:vec4f,@location(3) id:u32)->Out{
  let m=places[id].world;let w=m*vec4f(p,1.);
  return Out(frame.vp*w,w.xyz,(m*vec4f(n,0.)).xyz,color);
}
@fragment fn fs(v:Out)->@location(0) vec4f{
  let smoothNormal=normalize(v.normal);
  let face=normalize(cross(dpdy(v.world),dpdx(v.world)));
  let oriented=select(-face,face,dot(face,smoothNormal)>=0.);
  let n=select(smoothNormal,oriented,v.color.w>.5);
  let fill=mix(look.ground.rgb,look.sky.rgb,n.y*.5+.5);
  let sun=frame.sunColor.rgb*max(0.,dot(n,frame.sunDir.xyz));
  let fog=smoothstep(look.range.x,look.range.y,distance(frame.eye.xyz,v.world))*look.range.z;
  return vec4f(mix(v.color.rgb*(fill+sun),look.fog.rgb,fog),1.);
}
`;
