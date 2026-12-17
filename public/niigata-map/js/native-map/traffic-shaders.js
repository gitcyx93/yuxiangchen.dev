import { MAP_VEHICLE_PAINT_WGSL,MAP_VEHICLE_VISIBILITY_WGSL } from '../look-wgsl/vehicle.wgsl.js';
export const TRAFFIC_RENDER_WGSL=MAP_VEHICLE_PAINT_WGSL+'\n'+MAP_VEHICLE_VISIBILITY_WGSL+`
struct Frame {vp:mat4x4f,eye:vec4f,sunDir:vec4f,sunColor:vec4f,weather:vec4f}
struct Actor {pose:mat4x4f,paint:vec4f}
struct Lights {sky:vec4f,ground:vec4f,fog:vec4f,range:vec4f}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> actors:array<Actor>;
@group(0) @binding(2) var<uniform> look:Lights;
struct Out {@builtin(position) clip:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,
  @location(2) color:vec3f,@location(3) @interpolate(flat) flags:vec2f,@location(4) depth:f32}
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) color:vec3f,@location(3) flags:vec2f,
  @location(4) base:u32,@builtin(instance_index) instance:u32)->Out {
  let actor=actors[base+instance];let w=actor.pose*vec4f(p,1.);let clip=frame.vp*w;
  return Out(clip,w.xyz,(actor.pose*vec4f(n,0.)).xyz,mapVehiclePaint(color,actor.paint.rgb,flags.x),vec2f(flags.y,actor.paint.w),clip.w);
}
@fragment fn fs(v:Out)->@location(0) vec4f {
  let n=normalize(v.normal);let face=normalize(cross(dpdy(v.world),dpdx(v.world)));
  let N=select(n,select(-face,face,dot(face,n)>=0.),v.flags.x>.5);
  if(!mapVehicleVisible(v.clip.xy,v.flags.y)){discard;}
  let lit=mix(look.ground.rgb,look.sky.rgb,N.y*.5+.5)+frame.sunColor.rgb*max(0.,dot(N,frame.sunDir.xyz));
  let fog=smoothstep(look.range.x,look.range.y,v.depth)*look.range.z;
  return vec4f(mix(v.color*lit,look.fog.rgb,fog),1.);
}
`;
