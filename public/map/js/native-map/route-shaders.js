import { ROAD_SURFACE_WGSL } from '../look-wgsl/road-surface.wgsl.js';
import { MAP_SNOW_COVER_WGSL } from '../look-wgsl/snow-cover.wgsl.js'; // (地面线 12-10)
import { ROAD_LAMPS_WGSL } from '../look-wgsl/road-lamps.wgsl.js';
import { ROUTE_COVERAGE_WGSL,ROUTE_DETAIL_WGSL,ROUTE_NOISE_WGSL,ROUTE_MATTE_WGSL } from '../look-wgsl/route.wgsl.js';

export const ROUTE_RENDER_WGSL=/* wgsl */`
${ROUTE_COVERAGE_WGSL}${ROUTE_DETAIL_WGSL}${ROUTE_NOISE_WGSL}${ROUTE_MATTE_WGSL}${ROAD_SURFACE_WGSL}${MAP_SNOW_COVER_WGSL}${ROAD_LAMPS_WGSL}
struct Frame { vp:mat4x4<f32>, eye:vec4f, sunDir:vec4f, sunColor:vec4f, weather:vec4f }
struct Style { paint:vec4f, visibility:vec4f, detail:vec4f, asphalt:vec4f, dust:vec4f, moss:vec4f, concrete:vec4f, bare:vec4f }
// (nightroad 12-12) lamp…half: the street lamps on the road (route-look.js readRoadLamps); houseGrid: the houses' map
struct Atmosphere { sky:vec4f, ground:vec4f, fog:vec4f, villageGrid:vec4f, snowSpace:vec4f, snowRule:vec4f,
  lamp:vec4f, lampRule:vec4f, lampLook:vec4f, lampShare:vec4f, lampHalf:vec4f, lampEase:vec4f, houseGrid:vec4f }
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> styles:array<Style>;
@group(0) @binding(2) var<uniform> air:Atmosphere;
@group(0) @binding(3) var villageTexture:texture_2d<f32>;
@group(0) @binding(4) var villageSampler:sampler;
@group(0) @binding(5) var houseTexture:texture_2d<f32>;
struct VertexOut {
  @builtin(position) position:vec4f, @location(0) world:vec3f,
  @location(1) normal:vec3f, @location(2) @interpolate(flat) id:u32, @location(3) coord:vec3f,
}
@vertex fn vs(@location(0) position:vec3f,@location(1) normal:vec3f,@location(2) id:u32,@location(3) coord:vec3f)->VertexOut {
  return VertexOut(frame.vp*vec4f(position,1.0),position,normal,id,coord);
}
@fragment fn fs(v:VertexOut,@builtin(front_facing) front:bool)->@location(0) vec4f {
  let m=styles[v.id];
  let rw=v.world.xz; let uv=v.coord.xy;
  let d=distance(v.world,frame.eye.xyz);
  let metric=vec4f(d,max(fwidth(rw.x),fwidth(rw.y)),max(fwidth(uv.x),0.012),min(0.26,fwidth(uv.y/0.12)));
  // (地面线 12-10) where no snow lies (the same rule as the land, snow-cover.wgsl.js) the part keeps its winter colour
  // without snow, and the packed snow up close lies only where snow lies
  let lies=mapSnowCover(v.world,air.snowSpace,air.snowRule);
  var paint=mix(m.paint.xyz,m.bare.xyz,m.bare.w*(1.0-lies));
  var lamps=vec3f(0);
  if(m.visibility.w>0.5){
    var visibility=mapRoadCoverage(d,m.visibility.xy,m.visibility.z,1.0,m.paint.w);
    if(m.detail.z>0.5){visibility*=mapRoadDetail(d,m.detail.xy);}
    if(visibility<0.012||mapRouteNoise(v.position.xy)>=visibility){discard;}
    if(m.detail.w>0.5){
      if(m.detail.w>1.5&&!front){discard;}
      var mask=0.0;
      if(m.moss.w==1.0||m.moss.w==3.0){mask=textureSampleLevel(villageTexture,villageSampler,(rw-air.villageGrid.xy)/air.villageGrid.zw,0.0).r;}
      let result=mapRoadSurface(paint,rw,uv,metric,vec4f(v.coord.z,mask,m.dust.w*lies,m.moss.w),m.asphalt,m.dust.xyz,m.moss.xyz,m.concrete);
      if(result.a<0.5){discard;}
      paint=result.rgb;
      // (nightroad 12-12) the street lamps' light on the road and its junctions' pads (look-wgsl/road-lamps.wgsl.js)
      if(air.lamp.x>0.0){
        let houses=textureSampleLevel(houseTexture,villageSampler,(rw-air.houseGrid.xy)/air.houseGrid.zw,0.0).r;
        lamps=mapRoadLamps(uv,air.lampHalf[min(u32(m.moss.w),3u)],select(v.coord.z,1.0,m.moss.w==3.0),1.0-m.asphalt.w,houses,metric.y,air.lamp,air.lampRule,air.lampLook,air.lampShare,air.lampEase);
      }
    }
  }else if(!front){discard;}
  let n=normalize(select(-v.normal,v.normal,front));
  let colour=mapRouteMatte(paint,n,normalize(frame.sunDir.xyz),frame.sunColor.xyz,air.sky.xyz,air.ground.xyz)+lamps;
  let haze=air.fog.w*smoothstep(air.sky.w,air.ground.w,1.0/v.position.w);
  return vec4f(mix(colour,air.fog.xyz,haze),1.0);
}
`;
