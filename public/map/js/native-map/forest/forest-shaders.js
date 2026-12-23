import { MAP_FOREST_HUE_WGSL,MAP_FOREST_MUTED_WGSL,MAP_FOREST_LIT_WGSL,MAP_FOREST_WRAP_WGSL,MAP_FOREST_TIER_WGSL } from '../../look-wgsl/forest.wgsl.js';
import { MAP_FOREST_CROWN_WGSL } from '../../look-wgsl/crown.wgsl.js';
import { FOREST_LOOK_ROWS,FOREST_QUALITY_ROW } from '../../look-wgsl/tables.js';
import { FAR_DETAIL } from '../../far-detail.js';
import { nativeCloudSunlightWGSL } from '../../cloud-shade.js';
const f=n=>Number(n).toFixed(4);
// from afar no grain of trees (far-detail.js FAR_DETAIL.trees: the Three forest's rule, forest-nodes.js)
const farTrees=FAR_DETAIL.on?`{let far=smoothstep(${f(FAR_DETAIL.trees.range[0])},${f(FAR_DETAIL.trees.range[1])},distance(frame.eye.xyz,pose.xyz));
    if(fract(trees[g.x].tags.y*${f(FAR_DETAIL.trees.lot[0])}+${f(FAR_DETAIL.trees.lot[1])})<far*${f(FAR_DETAIL.trees.over)}){return;}}`:'';

const shared=`
struct Frame { vp:mat4x4f, eye:vec4f, sunDir:vec4f, sunColor:vec4f, weather:vec4f }
struct Tree { pose:vec4f, tags:vec4f }
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> trees:array<Tree>;
`;
export const FOREST_COMPUTE_WGSL=`${shared}${MAP_FOREST_TIER_WGSL}
struct Draw { indexCount:u32, count:atomic<u32>, firstIndex:u32, baseVertex:i32, firstInstance:u32 }
@group(0) @binding(2) var<storage,read_write> visible:array<u32>;
@group(0) @binding(3) var<storage,read_write> draws:array<Draw,3>;
@group(0) @binding(4) var<uniform> look:array<vec4f,${FOREST_LOOK_ROWS}>;
@compute @workgroup_size(3) fn reset(@builtin(local_invocation_index) lod:u32){
  atomicStore(&draws[lod].count,0u);
}
fn outside(p:vec4f,plane:vec4f,r:f32)->bool {
  return dot(p,plane) < -r*length(plane.xyz);
}
@compute @workgroup_size(64) fn classify(@builtin(global_invocation_id) g:vec3u){
  let n=arrayLength(&trees);
  if(g.x>=n){return;}
  let pose=trees[g.x].pose;
  let center=pose.xyz+vec3f(0.,pose.w*.48,0.);
  let point=vec4f(center,1.);
  let r=pose.w*.85;
  let m=transpose(frame.vp);
  if(outside(point,m[3]+m[0],r)||outside(point,m[3]-m[0],r)||outside(point,m[3]+m[1],r)||
    outside(point,m[3]-m[1],r)||outside(point,m[2],r)||outside(point,m[3]-m[2],r)){return;}
  let quality=look[${FOREST_QUALITY_ROW}];
  let d=distance(frame.eye.xyz,center);
  if(d>150.*quality.z+r){return;}
  ${farTrees}
  let focal=length(m[1].xyz)*frame.eye.w*.5;
  let pixels=pose.w*focal/max(d,.01)*quality.y;
  let lod=mapForestTier(pixels,u32(quality.x));
  let slot=atomicAdd(&draws[lod].count,1u);
  visible[lod*n+slot]=g.x;
}
`;
export const FOREST_RENDER_WGSL=`${shared}${nativeCloudSunlightWGSL()}
${MAP_FOREST_HUE_WGSL}${MAP_FOREST_MUTED_WGSL}${MAP_FOREST_LIT_WGSL}${MAP_FOREST_WRAP_WGSL}${MAP_FOREST_CROWN_WGSL}
struct Tier { value:u32 }
@group(0) @binding(2) var<storage,read> visible:array<u32>;
@group(0) @binding(3) var<uniform> look:array<vec4f,${FOREST_LOOK_ROWS}>;
@group(1) @binding(0) var<uniform> tier:Tier;
struct Out {
  @builtin(position) pos:vec4f,
  @location(0) shape:vec2f,
  @location(1) tone:vec3f,
  @location(2) world:vec3f,
  @location(3) crown:vec3f,
}
@vertex fn vs(@location(0) local:vec4f,@builtin(instance_index) i:u32)->Out{
  let tree=trees[visible[tier.value*arrayLength(&trees)+i]];
  var p=local.xyz;
  if(tier.value==2u){
    let view=frame.eye.xz-tree.pose.xz;
    let len=length(view);
    let forward=select(vec2f(0.,1.),view/max(len,.001),len>.001);
    let right=vec2f(-forward.y,forward.x);
    let lean=clamp((frame.eye.y-tree.pose.y)/max(len,.001),0.,1.)*.55;
    // Keep a base on the ground but tilt distant cards for overhead views.
    let up=vec3f(-forward.x*sin(lean),cos(lean),-forward.y*sin(lean));
    p=vec3f(right.x,0.,right.y)*p.x+up*p.y;
  }else{
    if(tier.value==0u&&tree.tags.x<.5&&local.w>-1.5){
      let taper=mix(1.1,.43,smoothstep(.39,1.,p.y));
      p.x*=taper;p.z*=taper;p.y=.20+.82*p.y;
    }
    let a=tree.tags.y*37.2;
    p=vec3f(p.x*cos(a)-p.z*sin(a),p.y,p.x*sin(a)+p.z*cos(a));
  }
  let low=clamp(tree.tags.w,0.,1.);
  let height=tree.pose.w*mix(1.,.65,low);
  let world=tree.pose.xyz+p*height;
  var out:Out;
  out.pos=frame.vp*vec4f(world,1.);out.shape=vec2f(local.w,local.y);out.tone=tree.tags.xyz;out.world=world;out.crown=local.xyz;
  return out;
}
@fragment fn fs(v:Out,@builtin(front_facing) front:bool)->@location(0) vec4f{
  let face=normalize(cross(dpdy(v.world),dpdx(v.world))+vec3f(.00001));
  let pine=v.tone.x<.5;
  var normal=select(-face,face,front);
  var overlap=0.;
  var trunk=v.shape.x< -1.5;
  if(tier.value!=0u){
    let y=v.shape.y;
    var x=v.shape.x*look[36].x;
    trunk=abs(x)<.026&&y<.55;
    var end=-1.; var second=-1.;
    if(pine){x/=mix(1.1,.43,smoothstep(.39,1.,y));}
    let cy=select(y,(y-.20)/.82,pine);
    for(var i=0u;i<3u;i++){
      let l=look[33u+i];let q=(vec2f(x,cy)-l.xy)/l.zw;
      let m=1.-dot(q,q);
      if(m>end){second=end;end=m;}else{second=max(second,m);}
    }
    // Stable silhouette at a distance. Only break the edge at useful sizes.
    let leafEdge=select(0.,.035*sin(x*184.)*sin(y*166.),tier.value==1u);
    if(end<leafEdge&&!trunk){discard;}
    trunk=trunk&&end<=0.;
    overlap=smoothstep(.04,.65,second);
    normal=normalize(normal*max(.18,sqrt(max(0.,end)))+vec3f(x,(y-.63)*.62,0.));
  }else if(!trunk){
    // Close tiers use the same overlapping lobes. Shade interior/seams darker
    // without assigning a different base hue to individual leaf patches.
    var hits=0.;
    for(var i=0u;i<3u;i++){
      let l=look[33u+i];let q=(v.crown-vec3f(l.x,l.y,0.))/vec3f(l.z,l.w,l.z);
      hits+=1.-smoothstep(.62,1.05,dot(q,q));
    }
    overlap=clamp(hits-.64,0.,1.);
  }
  let season=look[0];let species=select(1.,0.,pine);
  let con=look[2].xyz*season.x+look[3].xyz*season.y+look[4].xyz*season.z+look[5].xyz*season.w;
  let band=clamp(v.tone.z,0.,1.)*3.;let ramp=u32(min(2.,floor(band)));
  let autumn=mix(look[10u+ramp].xyz,look[11u+ramp].xyz,band-f32(ramp));
  let hue=mapForestHue(look[14].xyz,look[15].xyz,look[16].xyz,look[17].xyz,season,fract(v.tone.y*11.3),look[19].w);
  let broad=(look[6].xyz*season.x+look[7].xyz*season.y+autumn*season.z+look[9].xyz*season.w)*hue;
  let base=mix(con,broad,species)*(.9+.2*fract(v.tone.y*7.));
  let green=clamp((season.x+season.y)*(1.-species*(season.z+season.w)),0.,1.);
  let muted=mapForestMuted(base,green,species,look[18],look[19].x);
  let crownTop=smoothstep(.31,.92,v.shape.y);
  let light=mix(.54,.97,crownTop)*(1.-.26*overlap);
  let sun=frame.sunDir.xyz;
  // (the clouds' drifting shade takes its share of the sun, as on the land: cloud-shade.js)
  let wrap=mapForestWrap(normal,sun,look[19].yz)*look[1].w*nativeCloudSunlight(v.world);
  let colour=mapForestLit(muted,green,species,wrap,look[20].xyz,look[21].xyz,look[22].xyz,look[23].xyz,look[24].xyz);
  let view=normalize(frame.eye.xyz-v.world);
  let leaves=mapForestCrown(colour,base,sun,normal,view,season,wrap,look[1].w,crownTop,0.,1.-.26*overlap,crownTop,
    look[26],look[27].xy,look[28].xyz,look[29].xyz,look[30].xyz,look[31].xyz);
  let snow=select(clamp(frame.weather.z*crownTop*.65,0.,.68),0.,trunk);
  let bark=look[25].xyz*mix(.32,1.1,wrap)*light;
  let day=mix(select(leaves,bark,trunk),look[32].xyz,snow);
  return vec4f(day*look[1].xyz,1.);
}
`;
