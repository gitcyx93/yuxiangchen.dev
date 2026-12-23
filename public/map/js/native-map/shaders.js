import * as house from '../look-wgsl/house.wgsl.js';
import { MODEL_NIGHT } from '../art.js';
import { HOUSE_PAINT_SCALE } from './house-paint-abi.js';
import { MAP_SNOW_COVER_WGSL } from '../look-wgsl/snow-cover.wgsl.js'; // (地面线 12-10)
import { MID_SWAP, FINE_REACH, FINE_SPAN } from '../mid-swap.js';
import { nativeCloudSunlightWGSL } from '../cloud-shade.js';
import { EPS } from '../sun-coarse.js';
const COARSE_EPS = EPS.toFixed(7);

const ABI = /* wgsl */`
// sunDir.w = snow slide; weather = (time, night, roof snow, snow lies).
const HOUSE_SNOW_KIND:u32 = 3u;
struct Frame { vp:mat4x4<f32>, eye:vec4f, sunDir:vec4f, sunColor:vec4f, weather:vec4f }
struct House { x:vec4f, y:vec4f, z:vec4f, color:vec4f, tag:vec4f }
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> houses:array<House>;
// how far a village house standing at \`at\` has turned to its middle-distance form: 1 mid … 0 icon (mid-swap.js: by its
// own distance from the eye, each at its own point of the span)
fn houseMidK(at:vec3f)->f32 {
  let o=floor(at.xz*997.0);
  let lot=.15+.7*fract(sin(dot(o,vec2f(27.17,61.43)))*43758.5453);
  return smoothstep(lot-.1,lot+.1,1.0-smoothstep(${MID_SWAP[0].toFixed(1)},${MID_SWAP[1].toFixed(1)},distance(frame.eye.xyz,at)));
}
// how much of a house's finer level shows, by how large it stands on the screen (mid-swap.js FINE_PIXELS)
fn houseFineK(h:House)->f32 {
  let reach=length(vec3f(h.x.x,h.y.x,h.z.x))*${(FINE_REACH*.01).toFixed(5)};
  return 1.0-smoothstep(${FINE_SPAN[0].toFixed(3)},${FINE_SPAN[1].toFixed(3)},distance(frame.eye.xyz,vec3f(h.x.w,h.y.w,h.z.w))/reach);
}
`;

const LOOK_ABI = /* wgsl */`
struct HouseLook {
  snow:vec4f, board:vec4f, glass:vec4f, skyGlass:vec4f, wallSnow:vec4f,
  lamp:vec4f, lampRules:vec4f, spacing:vec4f,
  aa:vec4f, wave:vec4f, seam:vec4f, shades:vec4f, eave:vec4f,
  sky:vec4f, ground:vec4f, fog:vec4f,
  snowSpace:vec4f, snowRule:vec4f, // (地面线 12-10: where snow lies, snow-cover.wgsl.js)
  farTown:vec4f, farRange:vec4f, // (summer line 12-11: a town's pale block from afar, greens.js town)
}
`+MAP_SNOW_COVER_WGSL+/* wgsl */`
// (地面线 12-10) the roof snow of a house is the snow of the ground it stands on, as Three's (house-look-nodes.js)
fn houseRoofSnow(at:vec3f)->f32 {
  if(frame.weather.z==0.0){return 0.0;}
  return frame.weather.z*mapSnowCover(at,look.snowSpace,look.snowRule);
}
`;
export const HOUSE_CULL_WGSL = ABI + LOOK_ABI + /* wgsl */`
struct DrawArgs { indexCount:u32, instanceCount:atomic<u32>, firstIndex:u32, baseVertex:i32, firstInstance:u32 }
@group(0) @binding(2) var<storage,read_write> visible:array<u32>;
@group(0) @binding(3) var<storage,read_write> draws:array<DrawArgs>;
@group(0) @binding(4) var<storage,read> bases:array<u32>;
@group(0) @binding(5) var<storage,read> sourceFlags:array<u32>;
@group(0) @binding(6) var<uniform> look:HouseLook;
@compute @workgroup_size(64) fn reset(@builtin(global_invocation_id) id:vec3u) {
  if(id.x<arrayLength(&draws)) { atomicStore(&draws[id.x].instanceCount,0u); }
}
fn row(m:mat4x4<f32>, i:u32)->vec3f { return vec3f(m[0][i],m[1][i],m[2][i]); }
override stockHouseDepth:bool=false;
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&houses)) { return; }
  let h=houses[id.x];
  let packed=u32(h.tag.z);
  let sourceSlot=packed/4u;
  if(sourceSlot>=arrayLength(&sourceFlags)||sourceFlags[sourceSlot]==0u||(!stockHouseDepth&&frame.sunColor.w>=h.color.a)){return;}
  if(packed%4u==HOUSE_SNOW_KIND&&houseRoofSnow(vec3f(h.x.w,h.y.w,h.z.w))<=look.board.w){return;} // (地面线 12-10: by place)
  let c=frame.vp*vec4f(h.x.w,h.y.w,h.z.w,1.0);
  let r=h.tag.x;
  let x=row(frame.vp,0);let y=row(frame.vp,1);let z=row(frame.vp,2);let w=row(frame.vp,3);
  if(c.w+c.x < -r*length(w+x) || c.w-c.x < -r*length(w-x) ||
     c.w+c.y < -r*length(w+y) || c.w-c.y < -r*length(w-y) ||
     c.z < -r*length(z) || c.w-c.z < -r*length(w-z)) { return; }
  // Skip projectively sub-pixel houses only when the entire sphere is in front.
  if(frame.eye.w>0.0 && c.w>r && r*length(y)*frame.eye.w < 0.85*c.w) { return; }
  // (midview 12-13) a village house in the form it does not show here is not drawn: the fragment stage below would
  // discard every pixel of it (the stock-depth cull reads other flags: a material's side)
  // (4, 5: the two near levels of one part, the plainer and the finer: mid-swap.js FINE_PIXELS)
  let level=sourceFlags[sourceSlot];
  let midSide=select(level,2u,level>=4u);
  if(!stockHouseDepth&&midSide>=2u){
    let k=houseMidK(vec3f(h.x.w,h.y.w,h.z.w));
    if((midSide==2u&&k<=0.0)||(midSide==3u&&k>=1.0)){return;}
  }
  if(!stockHouseDepth&&level>=4u){
    let f=houseFineK(h);
    if((level==4u&&f>=1.0)||(level==5u&&f<=0.0)){return;}
  }
  let batch=u32(h.tag.w);
  let slot=atomicAdd(&draws[batch].instanceCount,1u);
  visible[bases[batch]+slot]=id.x;
}
`;

const DRAW_ABI = /* wgsl */`
struct Batch { visibleBase:u32, snowDrop:f32, hasTile:u32, pad:u32 }
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(1) @binding(0) var<uniform> batch:Batch;
fn houseWorld(h:House,position:vec3f)->vec3f {
  let p=vec4f(position,1.0);return vec3f(dot(h.x,p),dot(h.y,p),dot(h.z,p));
}
`;
export const HOUSE_SUN_WGSL = ABI+DRAW_ABI+/* wgsl */`
override partialSun:bool=false;
@group(0) @binding(3) var<storage,read> sunFlags:array<u32>;
struct SunOut { @builtin(position) clip:vec4f,@location(0) @interpolate(flat) face:u32 }
@vertex fn vs(@location(0) position:vec3f, @builtin(instance_index) i:u32)->SunOut {
  let h=houses[visible[batch.visibleBase+i]];
  var face=1u;
  if(partialSun){face=sunFlags[u32(h.tag.z)/4u];}
  return SunOut(frame.vp*vec4f(houseWorld(h,position),1.0),face);
}
// PCF flips the culling side unless a material explicitly sets shadowSide.
// Partial ownership handles mixed sides in one indirect range without a split.
@fragment fn fs(v:SunOut,@builtin(front_facing) front:bool)->@location(0) vec4f {
  if((v.face==2u&&front)||(v.face==3u&&!front)){discard;}
  return vec4f(0.0);
}
`;
// The sun's shadow as Three baked it, read with the house's own taps. Houses bind it at group 2, the land at group 1.
// coarse (sun-coarse.js): x its block in depth texels (0: none), z its side, w the depth map's side. Each coarse texel holds
// the nearest and farthest caster over its block widened by k ≥ 2 blocks, more than these taps ever reach (under five
// texels): a point before all of them is lit by every tap, one behind all of them shadowed by every tap, without a tap.
// The clouds' drifting shade (cloud-shade.js) takes its share of the sun here too, as it does in Three's shadow node.
export const receiveSunWGSL = (group=2) => nativeCloudSunlightWGSL() + /* wgsl */`
struct SunRead { matrix:mat4x4<f32>, settings:vec4f, texel:vec4f, coarse:vec4f }
@group(${group}) @binding(0) var<uniform> sunRead:SunRead;
@group(${group}) @binding(1) var sunDepth:texture_depth_2d;
@group(${group}) @binding(2) var sunCompare:sampler_comparison;
@group(${group}) @binding(3) var sunCoarse:texture_2d<f32>;
fn houseSun(world:vec3f,n:vec3f)->f32 { return houseSunShadow(world,n)*nativeCloudSunlight(world); }
fn houseSunShadow(world:vec3f,n:vec3f)->f32 {
  if(sunRead.settings.w<0.5){return 1.0;}
  let safeNormal=n*inverseSqrt(max(dot(n,n),1e-8));
  let projected=sunRead.matrix*vec4f(world+safeNormal*sunRead.settings.y,1.0);
  let raw=projected.xyz/projected.w;
  let uv=vec2f(raw.x,1.0-raw.y);let z=raw.z+sunRead.settings.x;
  if(any(uv<vec2f(0.0))||any(uv>vec2f(1.0))||z>1.0||z<0.0){return 1.0;}
  if(sunRead.coarse.x>0.0){
    let side=i32(sunRead.coarse.z);
    let range=textureLoad(sunCoarse,clamp(vec2i(floor(uv*sunRead.coarse.w/sunRead.coarse.x)),vec2i(0),vec2i(side-1)),0).xy;
    if(z<=range.x-${COARSE_EPS}){return 1.0;}
    if(z>range.y+${COARSE_EPS}){return 1.0-clamp(sunRead.settings.z,0.0,1.0);}
  }
  let r=sunRead.texel.xy;
  let taps=sunRead.texel.z;
  var visibility=0.0;
  if(taps<=1.0){
    visibility=textureSampleCompareLevel(sunDepth,sunCompare,uv,z);
  }else if(taps<=2.0){
    let delta=vec2f(0.6124,0.3536)*r;
    visibility=(textureSampleCompareLevel(sunDepth,sunCompare,uv+delta,z)+textureSampleCompareLevel(sunDepth,sunCompare,uv-delta,z))*0.5;
  }else{
    let a=textureSampleCompareLevel(sunDepth,sunCompare,uv+vec2f( 0.0000,-0.7071)*r,z);
    let b=textureSampleCompareLevel(sunDepth,sunCompare,uv+vec2f( 0.6124, 0.3536)*r,z);
    let c=textureSampleCompareLevel(sunDepth,sunCompare,uv+vec2f(-0.6124, 0.3536)*r,z);
    visibility=(a+b+c)/3.0;
  }
  return mix(1.0,visibility,clamp(sunRead.settings.z,0.0,1.0));
}
`;
const RECEIVE_SUN = receiveSunWGSL(2);
export const houseRenderWGSL = () => ABI + DRAW_ABI + RECEIVE_SUN + LOOK_ABI + Object.values(house).join('\n') + /* wgsl */`
const MAP_HOUSE_BODY:u32=1u;
const MAP_HOUSE_ROOF:u32=2u;
@group(0) @binding(4) var<uniform> look:HouseLook;
struct VertexOutput { @builtin(position) position:vec4f, @location(0) world:vec3f,
  @location(1) normal:vec3f, @location(2) color:vec3f, @location(3) tile:vec3f,
  @location(4) paint:vec3f, @location(5) @interpolate(flat) kind:u32,
  @location(6) @interpolate(flat) anchor:vec3f,
  @location(7) @interpolate(flat) side:u32,
  @location(8) @interpolate(flat) fine:f32 }
@group(0) @binding(3) var<storage,read> sourceFlags:array<u32>;
@vertex fn vs(@location(0) position:vec3f, @location(1) normal:vec3f, @location(2) paint:u32,
  @location(3) tile:vec3f, @builtin(instance_index) i:u32)->VertexOutput {
  let h=houses[visible[batch.visibleBase+i]];
  let packed=u32(h.tag.z);
  let stand=1.0-smoothstep(h.color.a*.95,h.color.a,frame.sunColor.w);
  var local=position;
  var n=vec3f(0.0);
  if(batch.snowDrop>0.0){
    // The reused normal slot is (lift, slideX, slideZ) for caps only.
    let depth=mapHouseSnowDepth(frame.weather.z,frame.weather.w*mapSnowDepth(vec3f(h.x.w,h.y.w,h.z.w),look.snowSpace,look.snowRule),look.board.w,look.glass.w); // (地面线 12-10: as deep as the snow there)
    local=mapHouseSnowPosition(position,normal.x,vec3f(normal.y,batch.snowDrop,normal.z),depth,frame.sunDir.w);
  }else{
    let x=vec3f(h.x.x,h.y.x,h.z.x);let y=vec3f(h.x.y,h.y.y,h.z.y);let z=vec3f(h.x.z,h.y.z,h.z.z);
    n=x*(normal.x/max(dot(x,x),1e-8))+y*(normal.y/max(dot(y,y),1e-8))+z*(normal.z/max(dot(z,z),1e-8));
  }
  let world=houseWorld(h,vec3f(local.x,local.y*stand,local.z));
  let kind=packed%4u;
  let rgb=vec3f(vec3u(paint,paint>>10u,paint>>20u)&vec3u(1023u))/${HOUSE_PAINT_SCALE};
  var colour=rgb*h.color.xyz;
  if(kind==MAP_HOUSE_BODY){colour=mapHousePaint(rgb,f32(paint>>30u),h.color.xyz,h.tag.y,look.board.xyz);}
  return VertexOutput(frame.vp*vec4f(world,1.0),world,n,colour,tile,rgb,kind,
    vec3f(h.x.w,h.y.w,h.z.w),sourceFlags[packed/4u],houseFineK(h));
}
@fragment fn fs(input:VertexOutput,@builtin(front_facing) front:bool)->@location(0) vec4f {
  let kind=input.kind;
  // Snow side walls start collapsed; differentiate the displaced geometry,
  // not its rest normals. Screen Y points down, so reverse the cross order.
  var n=select(-input.normal,input.normal,front);
  if(batch.snowDrop>0.0){n=cross(dpdy(input.world),dpdx(input.world));}
  // Roof UV derivatives must execute before face and LOD discard.
  var roofShade=1.0;
  if(batch.hasTile!=0u){roofShade=mapHouseTile(input.tile,look.spacing.xyz,look.aa,look.wave,look.seam,look.shades,look.eave);}
  // Derivatives above need the full quad. Below this point shadow taps use
  // explicit LOD, so discarded faces and handoff pixels need no lighting.
  if(!front&&kind!=MAP_HOUSE_ROOF&&kind!=HOUSE_SNOW_KIND){discard;}
  if(input.side>=2u){
    let side=select(input.side,2u,input.side>=4u);
    let k=houseMidK(input.anchor);
    let pixel=floor(input.position.xy)+vec2f(31.0);
    let d=fract(52.9829189*fract(dot(pixel,vec2f(.06711056,.00583715))));
    if((side==2u&&d>=k)||(side==3u&&d<k)){discard;}
    if((input.side==4u&&d<input.fine)||(input.side==5u&&d>=input.fine)){discard;}
  }
  let normal=n*inverseSqrt(max(dot(n,n),1e-8));
  let direct=max(0.0,dot(normal,normalize(frame.sunDir.xyz)));
  var shadow=1.0;
  if(batch.snowDrop<=0.0 && direct>0.0){shadow=houseSun(input.world,n);}
  var paint=input.color;
  var emission=vec3f(0.0);
  let roofSnow=houseRoofSnow(input.anchor); // (地面线 12-10: the snow of the ground it stands on)
  if(kind==MAP_HOUSE_ROOF){paint=mapHouseRoofFrost(paint,look.snow.xyz,roofSnow,look.snow.w)*roofShade;}
  if(kind==MAP_HOUSE_BODY){
    paint=mapHouseSnowColour(paint,look.snow.xyz,roofSnow,normal.y,look.wallSnow);
    if(frame.weather.y>0.0){emission=mapHouseWindow(input.paint,input.world,look.glass.xyz,look.skyGlass.xyz,look.lamp,frame.weather.y,look.lampRules)
      +mapHouseStreet(paint,normal.y,look.lamp,look.spacing.w,frame.weather.y,input.world.y-input.anchor.y,vec2f(${MODEL_NIGHT.streetWall.reach},${MODEL_NIGHT.streetWall.high}));}
  }
  // (summer line 12-11, greens.js town) from afar a house is its town's pale block colour, lit and shaded as it stands
  paint=mix(paint,look.farTown.xyz,look.farTown.w*smoothstep(look.farRange.x,look.farRange.y,distance(frame.eye.xyz,input.world)));
  let light=mix(look.ground.xyz,look.sky.xyz,clamp(normal.y*0.5+0.5,0.0,1.0))+
    frame.sunColor.xyz*(direct*shadow);
  let haze=smoothstep(look.sky.w,look.ground.w,1.0/input.position.w)*look.fog.w;
  let lit=paint*light+emission;
  let colour=mix(mix(lit,vec3f(dot(lit,vec3f(.2126,.7152,.0722))),haze*look.skyGlass.w),look.fog.rgb,haze);
  return vec4f(colour,1.0);
}
`;
