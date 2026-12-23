// An ordinary road painted into the ground (road-paint.js): the art lab's one stroke with three things in it
// (artlab study-ground/rules.json「地面｜先泥带再路心」「草边｜路只占一部分时先变矮」「道路｜平地的路边有碎变化」):
//   · (the verge, the grass beside it pressed low, is the ground's own: ground-wear.js presses it into the grass carpet
//     with the same numbers, so the stroke does not lay a second one over it and stops at the dirt band's edge);
//   · the dirt band: coarse earth, shown through the ground's micro-relief («让土按微地形露出»), not by a flat edge;
//   · the road's middle: asphalt on a national road, packed gravel on a lane, again through the same relief.
// What lies under it is the map's own ground, lit by the same light: this returns a colour and how much of it covers.
// One function for the stroke, so a later native ground can take the same lines (docs/art-baseline「外观只写一份」).
// (the Three wgslFn reads the first function as the entry; the helpers follow it, as road-surface.wgsl.js does)
const ROAD_PAINT_HELPERS=/* wgsl */`
fn mapPaintHash(p:vec2f)->f32 {return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
fn mapPaintNoise(p:vec2f)->f32 {
  let i=floor(p); let f=fract(p); let v=f*f*(3.0-2.0*f);
  return mix(mix(mapPaintHash(i),mapPaintHash(i+vec2f(1.0,0.0)),v.x),mix(mapPaintHash(i+vec2f(0.0,1.0)),mapPaintHash(i+1.0),v.x),v.y);
}
// how much of a layer of cover m shows where the micro-relief is h (study-ground「地面｜让土按微地形露出」, 原)
fn mapPaintExpose(m:f32,h:f32)->f32 {
  let a=0.6*sqrt(clamp(m,0.0,1.0)); let u=0.15*(1.0-a); let v=h*a; let t=max(u,v)-0.1;
  let x=max(v-t,0.0); let y=max(u-t,0.0);
  return x/max(x+y,1e-5);
}`;
export const ROAD_PAINT_WGSL=/* wgsl */`
// offset: the point from the road's middle line in its half widths (x across; y beyond a rounded end)
// road: half width (map units), kind (1 national, 3 lane), map units under a pixel, how much of the road is shown
// reach: map units per model metre, the dirt band's reach past the edge (half widths), how much the trip tool lights the
// road up at any distance (0 to 1: shown even under 2 px, as the old roads were), the edge's wander (metres)
// winter: x how much snow lies here, y how far into winter the roads are (bare where no snow lies)
// across: map units under a pixel straight across the road, x the canvas's pixel (for the edge's smoothing), y the page's
// pixel seen straight on at this distance (for when the road shows: the same distance on any screen, any way it runs) (the grain's pixel, road.z, is the larger of the two
// ways along the ground: a road running away from the eye is foreshortened along its length, not across it)
fn mapRoadPaint(offset:vec2f,rw:vec2f,road:vec4f,reach:vec4f,soil:vec3f,track:vec3f,asphalt:vec3f,verge:vec3f,snow:vec3f,winter:vec2f,across:vec2f)->vec4f {
  let hw=road.x; let lane=road.y>2.0; let px=max(road.z,1e-7); let metre=reach.x;
  let q=rw/metre;
  // the pixel sizes at which each size of grain is drawn: under ~2 px it is its mean
  let edgeK=smoothstep(1.5,4.0,1.3*metre/px); let soilK=smoothstep(1.5,4.0,0.45*metre/px); let pathK=smoothstep(1.5,4.0,1.2*metre/px);
  // the edge wanders (lab: .6 m of two noise bands on flat ground), the dirt band farther than the middle
  let wander=(mapPaintNoise(q*0.75+7.0)*0.5+mapPaintNoise(q*1.425+vec2f(3.1,9.7))*0.275-0.3875)*2.0*reach.w*edgeK;
  let w=wander*metre/hw;
  let aa=max(across.x,1e-7)/hw;
  let r=length(offset);
  // coarse earth and the path's own earth, each with its micro-relief (lab: .24 and .10 repeats a metre)
  let h1=mix(0.5,mapPaintNoise(q*2.2)*0.65+mapPaintNoise(q*5.3+3.3)*0.35,soilK);
  let h2=mix(0.5,mapPaintNoise(q*0.8+11.0)*0.7+mapPaintNoise(q*2.6+5.0)*0.3,pathK);
  let middle=1.0-smoothstep(0.55-aa,1.0+aa,r+w*0.5);
  let dirt=1.0-smoothstep(0.75-aa,1.0+reach.y+aa,r+w);
  let coreK=smoothstep(0.6,1.0,mix(middle,mapPaintExpose(middle,h2),pathK));
  let dirtK=smoothstep(0.2,0.65,mix(dirt,mapPaintExpose(dirt,h1),soilK));
  // the materials: the earth darker where it lies lower, the middle worn into two tracks on a lane and on a
  // national road dust drifted to its edges; a lane keeps a strip of grass down its middle (農道)
  let earth=soil*(0.82+0.36*h1);
  var middleColour=asphalt*(0.9+0.2*h2);
  if(lane){
    let tracks=1.0-smoothstep(0.12,0.3,abs(abs(offset.x)-0.5));
    middleColour=mix(track*(0.88+0.24*h2),verge*0.85,(1.0-smoothstep(0.08,0.26,abs(offset.x)))*0.55*pathK)*(1.0-0.08*tracks*pathK);
  }else{
    middleColour=mix(middleColour,earth,smoothstep(0.45,1.0,r)*0.35);
  }
  // winter: where snow lies the verge is snow (the ground's own), the dirt band a bank of it pushed off the road,
  // a national road's middle cleared and wet (消雪パイプ), a lane's packed snow with the wheels' darker tracks;
  // where none lies the earth is wet and darker
  let lies=winter.x*winter.y;
  let bare=winter.y*(1.0-winter.x);
  let wet=1.0-0.28*bare;
  var e=mix(earth*wet,snow*(0.9+0.1*h1),lies);
  if(lane){
    let ruts=1.0-smoothstep(0.1,0.24,abs(abs(offset.x)-0.5));
    middleColour=mix(middleColour*wet,mix(snow*0.93,track*0.7,ruts*0.55),lies);
  }else{
    middleColour=mix(middleColour*wet,asphalt*0.58,lies);
  }
  // over, in order: the dirt band, the middle
  var a=dirtK; var c=e*dirtK;
  c=middleColour*coreK+c*(1.0-coreK); a=coreK+a*(1.0-coreK);
  // shown once the road is wide enough to read as one (under 2 px it is not there; whole from 3 px)
  let seen=max(smoothstep(2.0,3.0,2.0*hw/max(across.y,1e-7)),reach.z)*road.w;
  return vec4f(c/max(a,1e-4),a*seen);
}
${ROAD_PAINT_HELPERS}`;
