// A railway painted into the ground (rail-paint.js): its bed is not a raised strip with wide pale shoulders (the taste
// review 12-16: 「像胶带」) but a narrow band of ballast lying on the land, its edge soft and wandering into the ground as
// a path's is (artlab rules-plain/地面与路 §2–3: a way does not lift the ground, it follows it; its edge is blurred
// ~.5 m and pushed aside by one noise, up to ~.5 m; study-ground「道路｜平地的路边有碎变化」), with a thin fringe of
// earth first (study-ground「地面｜先泥带再路心」). On it the track, given as far as the eye can take it:
//   · close (a sleeper's spacing ≥ ~6 px): the sleepers' rhythm across the ballast and the two rails along it;
//   · further: their mean, the track as one darker band down the ballast;
//   · far (the bed under ~2.5 px): one thin dark line, at least ~1.5 px wide (rail-paint.js widens the sheet to it),
//     fainter as the real line thins: the railway stays a thread across the map, not a model shrunk to nothing.
// Under snow the ballast is snow and the rails stay two dark lines (they are swept, and they are steel).
// (the Three wgslFn reads the first function as the entry; the helpers follow it)
const RAIL_PAINT_HELPERS=/* wgsl */`
fn mapRailHash(p:vec2f)->f32 {return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
fn mapRailNoise(p:vec2f)->f32 {
  let i=floor(p); let f=fract(p); let v=f*f*(3.0-2.0*f);
  return mix(mix(mapRailHash(i),mapRailHash(i+vec2f(1.0,0.0)),v.x),mix(mapRailHash(i+vec2f(0.0,1.0)),mapRailHash(i+1.0),v.x),v.y);
}`;
export const RAIL_PAINT_WGSL=/* wgsl */`
// offset: the point from the line's middle in its half widths (signed, across); line: half width (map units), tracks
// (1 single, 2 double), distance along (map units), map units under a CSS pixel seen straight on at this distance
// px: map units under a canvas pixel across the line (x) and on the ground (y); metre: map units per model metre
// winter: x how much snow lies here, y how far into winter; colours before the light
fn mapRailPaint(offset:f32,rw:vec2f,line:vec4f,px:vec2f,metre:f32,ballast:vec3f,sleeper:vec3f,steel:vec3f,earth:vec3f,snow:vec3f,winter:vec2f)->vec4f {
  let hw=line.x; let double=line.y>1.5; let s=line.z; let css=max(line.w,1e-7);
  let aa=max(px.x,1e-7)/hw; let ground=max(px.y,1e-7);
  let o=abs(offset);
  let q=rw/metre;
  // the edge's wander and the ballast's grain, each only where it is over ~2 px (else its mean)
  let edgeK=smoothstep(1.5,4.0,1.0*metre/ground); let grainK=smoothstep(1.5,4.0,0.25*metre/ground);
  let wander=(mapRailNoise(q*0.8+5.0)*0.6+mapRailNoise(q*1.7+vec2f(2.3,8.1))*0.4-0.5)*1.0*metre/hw*edgeK;
  let grain=mix(0.5,mapRailNoise(q*4.0)*0.6+mapRailNoise(q*9.0+1.7)*0.4,grainK);
  // the earth fringe, then the ballast over it (a soft edge ~.5 m, the lab's blur)
  let soft=max(0.5*metre/hw,aa);
  let fringe=(1.0-smoothstep(1.0-soft,1.3+soft,o+wander))*0.4;
  let bed=1.0-smoothstep(1.0-soft,1.0+soft*0.5,o+wander*0.6);
  // the track(s): a single track down the middle, a double one each side of it
  let c=select(o,abs(o-0.5),double); let half=select(0.42,0.24,double); let gauge=select(0.3,0.17,double);
  let inTrack=1.0-smoothstep(half-aa,half+aa,c);
  // a sleeper every so far along, and the rails. The spacing is the map's, not life's (a real track's ~.6 m in ~2 m would
  // be under 3 px even in the closest view): about a third of the track's width, so the rhythm reads (编)
  let period=hw*select(0.7,0.45,double);
  let sleeperK=smoothstep(3.0,5.0,period/ground);
  let ph=fract(s/period);
  let sleepers=(1.0-smoothstep(0.42-0.5*ground/period,0.42+0.5*ground/period,abs(ph-0.5)*2.0))*inTrack;
  let railW=max(0.045,aa*0.7);
  let rails=1.0-smoothstep(railW,railW+aa,abs(c-gauge));
  let railK=smoothstep(3.0,6.0,2.0*gauge*hw/ground); // (once the two rails stand apart)
  // under snow: the ballast and the sleepers under it, the rails dark through it
  let lies=winter.x*winter.y; let bare=winter.y*(1.0-winter.x); let wet=1.0-0.25*bare;
  let stone=mix(ballast*(0.86+0.28*grain)*wet,snow*(0.92+0.08*grain),lies);
  // the mean of the track where its parts are not drawn: sleepers over ~45% of it, the rails' steel a sliver
  let trackMean=mix(mix(stone,sleeper*wet,0.6*(1.0-lies)),steel*0.55,0.1);
  var col=mix(stone,trackMean,inTrack*(1.0-sleeperK));
  col=mix(col,sleeper*wet*(0.85+0.3*grain),sleepers*sleeperK*(1.0-lies));
  let steelNow=mix(steel*wet,steel*0.42,lies);
  col=mix(col,steelNow,rails*railK);
  // the stroke over the ground: the fringe, then the bed
  let soil=mix(earth*(0.85+0.3*grain)*wet,snow,lies);
  var a=fringe; var rgb=soil*fringe;
  rgb=col*bed+rgb*(1.0-bed); a=bed+a*(1.0-bed);
  rgb=rgb/max(a,1e-4);
  // far: one thin dark line at least ~1.5 CSS px wide (the sheet is widened to it), as dark as the track's mean,
  // fainter the thinner the real one is (down to .75: still a thread to follow, the map's main one)
  let widePx=2.0*hw/css;
  let far=1.0-smoothstep(1.6,3.0,widePx);
  let dist=abs(offset)*hw/css;
  let hair=(1.0-smoothstep(0.55,1.05,dist))*clamp(widePx/1.5,0.75,1.0);
  let hairCol=mix(mix(ballast,sleeper,0.8)*0.8*wet,sleeper*0.7,lies);
  rgb=mix(rgb,hairCol,far); a=mix(a,hair,far);
  return vec4f(rgb,a);
}
${RAIL_PAINT_HELPERS}`;
