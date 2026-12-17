// Shared Three WebGPU/native road paint. The callers compute derivatives in
// uniform fragment control flow and sample the same village mask before here.
const ROAD_SURFACE_HELPERS=/* wgsl */`
fn mapRoadHash(p:vec2f)->f32 {return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
fn mapRoadGrain(p:vec2f)->f32 {
  let i=floor(p); let f=fract(p); let v=f*f*(3.0-2.0*f);
  return mix(mix(mapRoadHash(i),mapRoadHash(i+vec2f(1,0)),v.x),mix(mapRoadHash(i+vec2f(0,1)),mapRoadHash(i+1.0),v.x),v.y);
}
fn mapRoadCracks(p:vec2f)->f32 {
  let i=floor(p); let f=fract(p); var nearest=9.0; var next=9.0;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    let g=vec2f(f32(x),f32(y)); let c=i+g;
    let d=length(g+vec2f(mapRoadHash(c),mapRoadHash(c+31.7))-f);
    next=min(next,max(nearest,d)); nearest=min(nearest,d);
  }}
  return next-nearest;
}`;
export const ROAD_SURFACE_WGSL=/* wgsl */`
// metric: distance, world pixel width, lateral AA, dash AA.
// state: geometry paint amount, village mask, snow, road kind (expressway / national / local / lane).
// asphalt.w: 1 for a surface, 0 for a junction apron. Concrete.w: map units per metre.
fn mapRoadSurface(base:vec3f,rw:vec2f,coord:vec2f,metric:vec4f,state:vec4f,asphalt:vec4f,dust:vec3f,moss:vec3f,concrete:vec4f)->vec4f {
  let d=metric.x; let px=metric.y; let aa=metric.z; let daa=metric.w;
  let kind=state.w; let local=kind>=2.0; let lane=kind==3.0; let motorway=kind==0.0;
  let surface=asphalt.w>0.5; let x=abs(coord.x); let roadNear=1.0-smoothstep(3.6,9.0,d);
  var colour=base;
  if(roadNear>0.003){
    let broad=mapRoadGrain(rw*46.0); let fine=mapRoadGrain(rw*190.0+7.3);
    let grain=(mapRoadHash(floor(rw*1100.0))-0.5)*(1.0-smoothstep(0.0004,0.0013,px));
    var paving=asphalt.xyz*(select(0.9,0.94,local)+broad*select(0.17,0.1,local)+(fine-0.5)*0.05+grain*select(0.05,0.11,local));
    if(surface){
      if(local){
        let track=1.0-smoothstep(0.1,0.24,abs(x-0.48));
        paving=mix(paving,moss,(1.0-smoothstep(0.04,fine*0.14+0.2,x))*(broad*0.35+0.25))*(track*0.07+1.0);
      }else{
        let track=max(1.0-smoothstep(0.07,0.17,abs(x-0.28)),1.0-smoothstep(0.07,0.17,abs(x-0.64)));
        paving*=1.0+track*0.06*(fine*0.5+0.5);
        paving*=1.0-0.1*smoothstep(0.62,0.75,mapRoadGrain(vec2f(coord.y*9.0,floor(coord.x+1.0))+3.1))*(1.0-smoothstep(0.0,0.12,abs(x-0.45)-0.3));
      }
      // (redo-road 3) the expressway's paving runs clean to its edge: the dust toward the edge read as a red-brown tape
      paving=mix(paving,dust,smoothstep(fine*0.24+0.6,1.02,x)*select(select(0.55,0.7,local),0.0,motorway));
      if(!motorway){
        let along=coord.y/concrete.w; let pxm=px/concrete.w; let rm=rw/concrete.w;
        let domain=vec2f(along/6.0,coord.x+1.0); let cell=floor(domain); let f=fract(domain);
        let lo=vec2f(mapRoadHash(cell+1.1)*0.3+0.1,mapRoadHash(cell+2.2)*0.25+0.08);
        let hi=vec2f(mapRoadHash(cell+4.4)*0.45+0.5,mapRoadHash(cell+5.5)*0.4+0.55);
        let q=min(f-lo,hi-f)*vec2f(6,1.6);
        let pd=min(q.x,q.y)+(mapRoadGrain(rm*8.0)-0.5)*0.04;
        let repair=step(select(0.7,0.8,kind==2.0),mapRoadHash(cell+3.3))*(1.0-smoothstep(0.82,0.96,x));
        let inside=repair*smoothstep(0.0,pxm+0.03,pd);
        paving*=mix(vec3f(1),vec3f(0.76,0.76,0.79),inside)*(1.0-repair*(1.0-smoothstep(0.0,pxm+0.05,abs(pd)))*0.42);
        if(pxm<0.5){
          let cp=rm*1.1+(vec2f(mapRoadGrain(rm*1.9),mapRoadGrain(rm*1.9+5.0))-0.5)*0.7;
          let crack=(1.0-smoothstep(0.008,pxm+0.022,mapRoadCracks(cp)/1.1))*smoothstep(0.55,0.66,mapRoadGrain(rm*0.11+9.0))*smoothstep(0.3,0.5,mapRoadGrain(rm*0.8+3.0))*(1.0-inside)*(1.0-smoothstep(0.2,0.5,pxm));
          paving*=1.0-crack*0.3;
        }
        if(kind!=2.0){
          let inVillage=select(state.y*smoothstep(0.3,0.8,state.x),1.0,lane);
          let pipe=select(0.045,0.09,lane); let band=(1.0-smoothstep(pipe,pipe*1.25,x))*inVillage;
          let seam=1.0-smoothstep(0.0,0.02,abs(fract(along/3.0)-0.5)*3.0);
          paving=mix(paving,concrete.xyz*(fine*0.14+0.9)*(1.0-seam*0.3),band);
          let sprayer=abs(fract(along/1.5+0.5)-0.5)*1.5;
          let streak=mapRoadGrain(vec2f(along*5.0,x*2.0+3.0))*(mapRoadGrain(vec2f(along*19.0,1))*0.4+0.6);
          let fan=exp(-1.7*x)*(streak*0.65+0.35)*(exp(-2.0*sprayer)*0.4+0.6)*(mapRoadGrain(rm*0.1+4.0)*0.6+0.65);
          paving*=mix(vec3f(1),vec3f(1.2,0.86,0.58),clamp(fan*1.45,0.0,1.0)*0.8*inVillage);
          paving*=1.0-band*(1.0-smoothstep(0.05,pxm+0.09,length(vec2f(sprayer,x*1.2))))*0.55;
          if(lane){
            paving*=1.0-smoothstep(0.86,1.0,x)*0.16;
            if(x>mix(2.32,(mapRoadGrain(rm*1.5)-0.5)*0.3+1.06+(mapRoadGrain(rm*6.0)-0.5)*0.1,roadNear)){return vec4f(0);}
          }
        }
      }
    }
    colour=mix(colour,paving,roadNear);
  }
  if(!surface){return vec4f(colour,1);}
  var edge=1.0-smoothstep(0.017-aa,0.017+aa,abs(x-0.88));
  let weight=state.x*(1.0-smoothstep(17.0,31.0,d)); var centre=0.0;
  if(motorway){
    let median=1.0-smoothstep(0.055-aa,0.055+aa,x);
    colour=mix(colour,vec3f(0.22,0.29,0.25),median*weight*0.48);
    centre=1.0-smoothstep(0.016-aa,0.016+aa,abs(x-0.105));
    // (redo-road 3) a fine dashed line between each carriageway's two lanes, midway from the median to the edge line
    let laneDash=1.0-smoothstep(0.27-daa,0.27+daa,abs(fract(coord.y/0.12)-0.5));
    centre=max(centre,(1.0-smoothstep(0.012-aa,0.012+aa,abs(x-0.49)))*laneDash);
  }else{
    let dash=1.0-smoothstep(0.27-daa,0.27+daa,abs(fract(coord.y/0.12)-0.5));
    centre=(1.0-smoothstep(0.025-aa,0.025+aa,x))*dash*select(1.0-state.y,1.0-roadNear,kind==2.0);
    edge*=select(1.0-0.45*state.y,1.0-roadNear,kind==2.0);
  }
  let coverage=1.0-smoothstep(0.14,0.65,aa);
  let wear=smoothstep(0.22,0.6,mapRoadGrain(rw*vec2f(140,820))*0.55+mapRoadGrain(rw*2300.0)*0.45);
  let paint=max(edge*0.78,centre*0.85)*coverage*weight*mix(1.0,wear,roadNear*0.85);
  let rut=max(1.0-smoothstep(0.07,0.12,abs(x-0.28)),1.0-smoothstep(0.07,0.12,abs(x-0.64)));
  let patchy=sin(coord.y*37.0+sin(coord.y*11.0)*2.0)*0.25+0.75;
  let winter=(1.0-rut*0.85)*patchy*state.z*(1.0-smoothstep(9.0,16.0,d))*coverage;
  return vec4f(mix(mix(colour,vec3f(0.88,0.88,0.79),paint),vec3f(0.93,0.95,0.97),winter),1);
}
${ROAD_SURFACE_HELPERS}`;
