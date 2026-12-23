import { MAP_VEHICLE_VISIBILITY_WGSL } from '../look-wgsl/vehicle.wgsl.js';
import { MAP_FRUSTUM_SPHERE_WGSL } from '../map-frustum-sphere.js';
const ABI=`
struct Frame {vp:mat4x4f}
struct Actor {pose:mat4x4f,paint:vec4f}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> actors:array<Actor>;
`;
export const TRAFFIC_SUN_CULL_WGSL=ABI+MAP_FRUSTUM_SPHERE_WGSL+`
struct Candidate {bounds:vec4f, flags:vec4u}
struct Draw {vertices:u32,count:u32,first:u32,base:u32}
@group(0) @binding(2) var<storage,read> candidates:array<Candidate>;
@group(0) @binding(3) var<storage,read_write> draws:array<Draw>;
@group(0) @binding(4) var<storage,read_write> visible:array<u32>;
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=arrayLength(&candidates)){return;}
  let row=candidates[id.x];draws[id.x].count=0u;
  var count=0u;
  for(var i=0u;i<row.flags.y;i++){
    let index=row.flags.x+i;
    let pose=actors[index].pose;
    let center=pose*vec4f(row.bounds.xyz,1.);
    if(!mapSphereOutside(frame.vp,center,row.bounds.w*length(pose[0].xyz))){
      visible[row.flags.x+count]=index;count++;
    }
  }
  draws[id.x].count=count;
}`;
export const TRAFFIC_SUN_RENDER_WGSL=ABI+MAP_VEHICLE_VISIBILITY_WGSL+`
@group(0) @binding(4) var<storage,read> visible:array<u32>;
struct Out {@builtin(position) clip:vec4f,@location(0) @interpolate(flat) alpha:f32}
@vertex fn vs(@location(0) p:vec3f,@location(4) base:u32,@builtin(instance_index) instance:u32)->Out {
  let a=actors[visible[base+instance]];
  return Out(frame.vp*a.pose*vec4f(p,1.),a.paint.w);
}
@fragment fn fs(v:Out)->@location(0) vec4f {
  if(!mapVehicleVisible(v.clip.xy,v.alpha)){discard;}
  return vec4f(0.);
}
`;
