// The windows of the art lab's parts (part-pack.js windowSets[].panes, .inside), drawn as the art lab draws them: a
// made-up room behind each pane, its curtains, shoji, blinds, shutters and frosted glass, the street in the glass by
// day, and lamps that come on window by window at night.
//
// lab-windows.js is the art lab's own file, byte for byte (tests/panes.test.mjs checks its SHA-256). The map's WebGPU
// renderer runs its WGSL as it stands (js/pane-nodes.js). WebGL cannot, so LAB_WINDOWS_GLSL below says the same lines
// again in GLSL: change neither by hand; when the art lab's file is copied again, carry its changes over here.
//
// What is the map's own: the light that goes in (ctx.panes) and the sky the glass shows. The art lab's units are not
// the map's: there the afternoon sun is about 14 (its night-lights.mjs divides by that), here it is the light's own
// strength, and lamps are set by eye to the night's exposure. `day` and `lamp` are what one art-lab unit is worth here.
import * as THREE from 'three';
import { SHOP_LIGHT } from './lab-windows.js';

export const LAB_SUN = 14;

// ctx.panes, read live every frame:
//   sunDir, sunColor   toward the light; its colour × intensity (the moon's at night)
//   skyTop, skyLow, ground   radiance the glass reflects: straight up, at the horizon, below it
//   night   x how dark it is 0 … 1 · y shops open 0 … 1 · z share of homes with a lamp on 0 … 1 (before `dark`)
//   unit    x one art-lab unit by day · y the same for a lamp at night
export function paneLight(o = {}) {
  const v3 = (v, d) => v ?? { value: new THREE.Vector3(...d) };
  return { sunDir: v3(o.sunDir, [0, 1, 0]), sunColor: v3(o.sunColor, [3, 3, 3]), skyTop: v3(o.skyTop, [.4, .6, .9]), skyLow: v3(o.skyLow, [.8, .85, .9]),
    ground: v3(o.ground, [.1, .1, .08]), night: v3(o.night, [0, 1, 0]), unit: o.unit ?? { value: new THREE.Vector2(3 / LAB_SUN, 1) } };
}

// The day's plan of the lamps (night-lights.mjs nightSchedule, night-lights.json hours, commit 80cdf5b4): shops open
// 7–8 and shut 21:30–22:30; the share of homes with a lamp on by the hour. How dark it is comes from the map's light.
const HOME = [[0, .25], [1, .10], [4, .08], [5, .10], [6.5, .50], [7, .70], [9, .25], [16, .25], [18.5, .75], [21, .85], [23, .45], [24, .25]];
const ramp = (x, a, b) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
export function paneNight(hour, dark, out = new THREE.Vector3()) {
  const h = (hour % 24 + 24) % 24, j = HOME.findIndex(([t]) => t > h), [a, lo] = HOME[j - 1], [b, hi] = HOME[j];
  return out.set(dark, ramp(h, 7, 8) * (1 - ramp(h, 21.5, 22.5)), lo + (hi - lo) * ramp(h, a, b));
}

const f = n => { const s = String(n); return /[.e]/.test(s) ? s : s + '.'; };
export const LAB_WINDOWS_GLSL = /* glsl */`
struct LabSun { vec3 dir; vec3 color; } labSun; vec3 labNight;
float wSat(float x){ return clamp(x,0.,1.); }
vec4 streetReflection(vec3 p,vec3 n,vec3 r,float cv,vec3 sky){
  vec3 across=p+r*(8./max(.3,cv));
  float u=dot(across.xz,vec2(n.z,-n.x)),y=across.y;
  float cell=floor(u/7.),x=u-7.*(cell+.5);
  float seed=fract(sin(cell*31.7+dot(n.xz,vec2(2.,3.)))*134.7);
  vec3 sun=clamp(labSun.color*.065,vec3(.05),vec3(1.2));
  vec3 light=mix(sun,sky,.45);
  float roof=3.7+.65*seed-.20*abs(x);
  float bay=abs(fract(u*.47)-.5);
  float opening=(1.-smoothstep(.21,.34,bay))*smoothstep(.82,1.12,y)*(1.-smoothstep(2.05,2.32,y));
  vec3 wall=light*(.48-.22*opening)*(.42+.58*smoothstep(0.,.64,roof-y));
  vec3 street=mix(wall,light*.46,1.-smoothstep(.1,.35,y));
  vec3 env=mix(street,sky,smoothstep(roof-.04,roof+.05,y));
  float h=4.1+2.65*seed;
  vec2 crown=vec2(x,y-h);
  float lobe=min(length(crown-vec2(-1.18,-.58)),length(crown-vec2(1.2,-.32)));
  float shape=min(length(crown*vec2(.95,.78))-1.72,lobe-1.18);
  float leaf=sin(8.*x+sin(11.*y))*sin(7.*y+sin(16.*x)+.8*sin(5.*x+3.*y));
  float leaves=1.-smoothstep(-.09,.09,shape+.20*leaf+.075*sin(21.*(x+y)));
  float trunk=abs(x-.12*sin(y*.86))-.075;
  float fork=abs(abs(x)-.49*(y-h+3.1))-.055;
  float wood=(1.-smoothstep(-.035,.045,min(trunk,fork)))*(1.-smoothstep(h-.8,h,y))*smoothstep(.0,.25,y);
  env=mix(env,light*.075,wood);
  env=mix(env,light*vec3(.095,.175,.080)*(.94+.34*leaf),leaves);
  float grazing=1.-cv;
  float f=.04+.96*pow(grazing,5.);
  float weight=f+(1.-f)*(.055+.46*grazing+.07*(1.-smoothstep(.04,.31,abs(r.y))));
  return vec4(env*weight,1.-weight);
}
uint wHash(uint x){ x^=x>>16u; x*=0x7feb352du; x^=x>>15u; x*=0x846ca68bu; x^=x>>16u; return x; }
float wRnd(uint s,uint k){ return float(wHash(s^wHash(k*0x9e3779b9u+0x632be5abu))>>8u)/16777216.; }
vec3 wSrgb(vec3 c){ return pow(c,vec3(2.2)); }
float wLum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 wPick3(float r,vec3 a,vec3 b,vec3 c){ return r<.3333?a:r<.6667?b:c; }
vec3 wDrape(float r){
  vec3 c;
  if(r<.16)c=vec3(.78,.72,.60); else if(r<.29)c=vec3(.66,.62,.57); else if(r<.40)c=vec3(.55,.55,.53);
  else if(r<.50)c=vec3(.73,.71,.69); else if(r<.59)c=vec3(.49,.52,.40); else if(r<.66)c=vec3(.29,.33,.41);
  else if(r<.75)c=vec3(.48,.39,.31); else if(r<.88)c=vec3(.86,.83,.75); else if(r<.94)c=vec3(.72,.60,.57); else c=vec3(.60,.63,.54);
  return wSrgb(c);
}
const vec3 K2800=vec3(1.,.4383,.1173),K3500=vec3(1.,.5709,.2590),K5000=vec3(1.,.7926,.6293),K6500=vec3(1.,.9436,.9926);
vec3 wLamp(uint kind,float r,float detailLoss){
  bool bedroom=kind==0u||kind==2u||kind==3u;
  vec3 c=r>=.45?K6500:K5000;
  if(r<.15)c=K3500;
  if(r>=(bedroom?.40:.70)||kind==5u)c=K2800;
  if(kind==4u)c=r<.7?K2800:K5000;
  vec3 m=mix(vec3(1.),c,.6+.24*detailLoss);
  return m/wLum(m);
}
struct WinIn { float xn,yn,W,H; uint idx,kind; bool shutter; };
WinIn wDecode(vec2 uv){
  float a=floor(uv.x*.5),b=floor(uv.y*.5);
  float W=mod(a,512.)*.01,H=mod(b,512.)*.01; uint idx=uint(floor(a/512.)),kc=uint(floor(b/512.));
  return WinIn(wSat(uv.x-2.*a),wSat(uv.y-2.*b),max(W,.05),max(H,.05),idx,kc&15u,(kc&16u)!=0u);
}
struct WinOut { vec3 col; bool lit; vec3 albedo; float rough; };
WinOut wOpen(vec3 col){ return WinOut(col,false,vec3(0.),-1.); }
vec2 wSlab(vec3 ro,vec3 rd,vec3 lo,vec3 hi){
  vec3 inv=1./vec3(abs(rd.x)<1e-6?1e-6:rd.x,abs(rd.y)<1e-6?1e-6:rd.y,abs(rd.z)<1e-6?1e-6:rd.z);
  vec3 t0=(lo-ro)*inv,t1=(hi-ro)*inv,a=min(t0,t1),b=max(t0,t1);
  return vec2(max(max(a.x,a.y),a.z),min(min(b.x,b.y),b.z));
}
vec3 wLight(vec3 q,vec3 nq,float dayL,vec3 lamp,vec3 lp){
  float day=dayL*(.32+.68*exp(-q.z*.55));
  vec3 d=lp-q; float dd=dot(d,d),ln=wSat(dot(nq,d*inversesqrt(max(dd,1e-4))));
  return vec3(day)+lamp*(.25+.75*ln)*(4.2/(1.+.3*dd));
}
vec3 wShop(vec3 ro,vec3 rd,WinIn w,uint seed,float dayL,float shopOn){
  float halfW=.5*w.W+2.2,top=max(2.4,w.H+.25);
  vec3 hi=vec3(halfW,top,2.26);
  float t=wSlab(ro,rd,vec3(-halfW,0.,0.),hi).y;
  vec3 q=ro+rd*t;
  vec3 alb=wSrgb(vec3(.90,.90,.85));
  if(q.y<.001)alb=wSrgb(vec3(.73,.72,.66));
  else if(abs(q.x)>halfW-.001)alb=wSrgb(vec3(.78,.78,.73));
  vec3 lamp=mix(vec3(1.),K3500,${f(SHOP_LIGHT.tint)})*1.65*shopOn;
  for(int i=0;i<2;i++){
    float cx=i==1?1.44:-1.44;
    vec2 f=wSlab(ro,rd,vec3(cx-1.08,top-.19,1.21),vec3(cx+1.08,top,1.43));
    if(f.x<f.y&&f.x>0.&&f.x<t){
      vec3 p=ro+rd*f.x;
      if(abs(p.x-cx)<1.045&&p.y>top-.18&&p.y<top-.065)return vec3(dayL)+lamp*${f(SHOP_LIGHT.tube)};
      return wSrgb(vec3(.74,.68,.57))*(dayL+lamp*${f(SHOP_LIGHT.base + SHOP_LIGHT.rise)});
    }
  }
  vec2 shelf=wSlab(ro,rd,vec3(-1.3,0.,1.82),vec3(1.3,.98,2.24));
  if(shelf.x<shelf.y&&shelf.x>0.&&shelf.x<t){
    q=ro+rd*shelf.x;
    alb=wSrgb(vec3(.65,.49,.34));
    if(q.y>.92)alb=wSrgb(vec3(.89,.82,.67));
    else if(abs(q.x)<1.26&&q.y>.08){
      vec2 uv=vec2((q.x+1.26)/.18,(q.y-.08)/.42),cell=fract(uv);
      uint key=seed^uint(floor(uv.x))^(uint(floor(uv.y))<<8u);
      bool plank=cell.y<.10||abs(q.x)<.025;
      alb=plank?alb:vec3(.11,.08,.055);
      float height=.52+.38*wRnd(key,1u);
      if(!plank&&abs(cell.x-.5)<.38&&cell.y<height){
        alb=wSrgb(wPick3(wRnd(key,2u),vec3(.68,.43,.31),vec3(.45,.60,.50),vec3(.84,.74,.52)));
        if(cell.y>height-.06)alb*=1.35;
      }
    }
  }else if(q.y<.001){
    float d=length(max(vec2(abs(q.x)-1.3,1.82-q.z),vec2(0.)));
    alb*=.55+.45*smoothstep(0.,.22,d);
  }
  float daylight=dayL*(.32+.68*exp(-q.z*.55));
  return alb*(daylight+lamp*(${f(SHOP_LIGHT.base)}+${f(SHOP_LIGHT.rise)}*q.y/top));
}
vec3 wDayCloth(WinIn w,uint seed,uint key,uint state,vec3 ro,vec3 rd,float px,float light,vec3 room){
  float halfW=w.W*.5;
  float detail=1.-smoothstep(.022,.065,px/rd.z);
  bool thinOnly=wRnd(seed,38u)<.18;
  vec3 col=room;
  if(!thinOnly){
    vec2 p=ro.xy+rd.xy*(.15/rd.z);
    float h=wSat(p.y/w.H);
    float gather=min(.42,halfW*.36)*(.84+.31*wRnd(seed,31u));
    float tuck=(wRnd(seed,37u)<.075&&wRnd(seed,25u)<.5)?smoothstep(.04,.60,abs(h-.36)):0.;
    float width=gather*(1.+.6*tuck);
    float edge=halfW-width+.012*sin(h*4.+wRnd(seed,40u)*6.);
    float fold=p.x*48.+sign(p.x)*tuck*3.+sin(p.x*9.+h);
    float weave=1.+detail*(.32*cos(fold)+.10*sin(2.*fold));
    vec3 cloth=mix(wDrape(wRnd(seed^(key*7u),27u)),vec3(.74,.68,.58),.23);
    col=mix(col,cloth*light*weave,smoothstep(edge-px,edge+px,abs(p.x)));
  }
  if(state!=2u||thinOnly){
    vec2 p=ro.xy+rd.xy*(.065/rd.z);
    float h=p.y/w.H;
    float gap=state==2u?.88:state==1u?0.:.39+.18*wRnd(seed,30u);
    float center=(wRnd(seed,41u)-.5)*min(.67,1.-gap)*halfW;
    float phase=42.*p.x+1.4*sin(6.*p.x+h)+.7*h;
    float hem=.035+.04*wRnd(seed,42u)+.012*cos(phase);
    float edge=abs(p.x-center)-halfW*gap*(.94+.12*h)+.012*sin(5.*h);
    float veil=(state==1u?1.:smoothstep(-px,px,edge))*smoothstep(hem-px,hem+px,p.y);
    vec3 lace=wSrgb(wRnd(seed,28u)<.35?vec3(.92,.89,.82):vec3(.94,.93,.90));
    float weave=1.+detail*(.23*cos(phase)+.075*sin(phase*2.));
    float seam=1.-smoothstep(.012,.035+px,min(p.y-hem,abs(edge)));
    col=mix(col,lace*light*weave,veil*(.60+.20*seam+.09*detail*cos(phase+.7)));
  }
  return col;
}
// p: from the eye to the pane, metres, along the world's axes
WinOut ownWindow(vec2 paneUv,uint vkey,vec3 va,vec3 p,vec3 nIn,float sU,float px){
  WinIn w=wDecode(paneUv);
  uint seed=wHash(vkey^wHash(w.idx*0x45d9f3bu+w.kind*0x27d4eb2du+17u));
  vec3 rdW=normalize(p);
  vec3 n=faceforward(nIn,rdW,nIn);
  vec3 up=vec3(0.,1.,0.),t=normalize(cross(up,n))*sU;
  vec3 rd=vec3(dot(rdW,t),dot(rdW,up),max(.04,-dot(rdW,n)));
  float X=(w.xn-.5)*w.W,Y=w.yn*w.H;
  vec3 nl=clamp(labNight,vec3(0.),vec3(1.)); float dark=nl.x,shopOn=nl.y,home=nl.z;
  float sunUp=wSat(labSun.dir.y*2.5+.15);
  float dayL=(.004+.016*sunUp)*wLum(labSun.color)*(1.-dark)+.0015;
  float day=1.-smoothstep(.04,.40,dark);
  if(w.kind==8u){
    vec3 shopLamp=K3500/wLum(K3500);
    float lum=wLum(va); vec3 alb=mix(vec3(lum),va,.75);
    vec3 display=alb*(dayL*1.4+shopLamp*shopOn*1.5);
    float through=.26+.47*smoothstep(.09,.46,lum);
    return wOpen(display*mix(1.,through,day));
  }
  if(w.shutter&&wRnd(seed,3u)<max(.08*day,.55*smoothstep(.55,.95,dark))){
    float rib=abs(fract(Y/.075)-.5);
    float slat=.86+.14*smoothstep(.35,.5,rib)-day*.38*(1.-smoothstep(.01,.03,px))*(1.-smoothstep(.04,.18,rib));
    vec3 tone=wRnd(vkey,4u)<.4?vec3(.40,.36,.31):vec3(.52,.51,.48);
    return WinOut(vec3(0.),true,wSrgb(tone)*slat,.62);
  }
  if(w.kind==9u){
    vec3 shop=wShop(vec3(X,Y+.06,0.),rd,w,seed,dayL,shopOn);
    float through=.14+.30*(1.-smoothstep(.35,.62,w.yn))+.47*smoothstep(1.2,2.6,wLum(shop));
    return wOpen(shop*.86*mix(1.,through,day));
  }
  float kindOn=1.;
  if(w.kind==4u)kindOn=.28; else if(w.kind==5u)kindOn=.45; else if(w.kind==2u||w.kind==3u)kindOn=.8; else if(w.kind==6u)kindOn=.95;
  float on=dark*step(wRnd(seed,1u),home*kindOn);
  float detailLoss=smoothstep(.008,.016,px)*on;
  vec3 lampC=wLamp(w.kind,wRnd(seed^vkey,2u),detailLoss)*on;
  float sill=.9;
  if(w.kind==1u||w.kind==3u)sill=.02; else if(w.kind==4u)sill=1.25; else if(w.kind==5u)sill=1.1; else if(w.kind==6u)sill=1.0;
  bool wa=w.kind==2u||w.kind==3u;
  float side=.35+1.4*wRnd(seed,5u),D=2.6+2.2*wRnd(seed,6u);
  float ceilY=max(2.4-sill,w.H),floorY=-sill;
  vec3 lo=vec3(-w.W*.5-side,floorY,0.),hi=vec3(w.W*.5+side*(.6+.8*wRnd(seed,7u)),ceilY,D);
  vec3 ro=vec3(X,Y,0.);
  float tr=wSlab(ro,rd,lo,hi).y; vec3 q=ro+rd*tr;
  vec3 nq=vec3(0.,0.,-1.);
  float wallTint=wRnd(seed,8u);
  vec3 alb=wSrgb(wallTint<.25?vec3(.95,.95,.93):wallTint<.5?vec3(.90,.86,.78):vec3(.93,.91,.86));
  if(wa)alb=wSrgb(vec3(.80,.72,.57));
  float eps=1e-3;
  if(abs(q.y-floorY)<eps){ nq=vec3(0.,1.,0.);
    float fr=wRnd(seed,9u); alb=wSrgb(fr<.2?vec3(.38,.28,.21):fr<.6?vec3(.70,.58,.43):vec3(.55,.41,.29));
    if(wa)alb=wSrgb(vec3(.72,.69,.47))*(.94+.06*step(.5,fract(q.x/.9+.25*floor(q.z/1.8)))); }
  else if(abs(q.y-ceilY)<eps){ nq=vec3(0.,-1.,0.); alb=wSrgb(wa?vec3(.62,.50,.36):vec3(.93,.92,.90)); }
  else if(abs(q.x-lo.x)<eps)nq=vec3(1.,0.,0.); else if(abs(q.x-hi.x)<eps)nq=vec3(-1.,0.,0.);
  float fx=mix(lo.x,hi.x,.15+.5*wRnd(seed,10u)),fw=.8+1.4*wRnd(seed,11u);
  float fh=.45+1.3*wRnd(seed,12u),fd=.45;
  vec2 fb=wSlab(ro,rd,vec3(fx,floorY,D-fd),vec3(fx+fw,floorY+fh,D));
  if(fb.x<fb.y&&fb.x>0.&&fb.x<tr){ q=ro+rd*fb.x; nq=vec3(0.,0.,-1.);
    float fc=wRnd(seed,13u); alb=wSrgb(fc<.25?vec3(.35,.37,.40):fc<.6?vec3(.80,.78,.74):vec3(.46,.36,.27));
    if(abs(q.y-(floorY+fh))<1e-3)nq=vec3(0.,1.,0.); }
  vec3 lp=vec3(mix(lo.x,hi.x,.5),ceilY-.08,D*.48);
  vec3 room=alb*wLight(q,nq,dayL,lampC,lp);
  float sideGap=min(q.x-lo.x,hi.x-q.x);
  float wallGap=abs(nq.x)>.5?D-q.z:sideGap;
  float clearance=abs(nq.y)>.5?min(sideGap,D-q.z):min(ceilY-q.y,wallGap);
  float falloff=(.48+.52*smoothstep(0.,.46,clearance))/(1.+.32*dot(q-lp,q-lp));
  room*=mix(1.,falloff,detailLoss);
  if(abs(q.y-ceilY)<eps&&length(q.xz-lp.xz)<.28)room=vec3(dayL*.9)+lampC*9.;
  float pleat=1.-smoothstep(.004,.02,px);
  float style=wRnd(seed,20u),night=smoothstep(.35,.85,dark);
  float edge=min(w.W*.5-abs(X),min(Y,w.H-Y));
  float reveal=(.48+.52*smoothstep(0.,.13,edge))*(.65+.35*smoothstep(0.,.42,w.H-Y));
  float light=dayL*(1.65+.65*max(0.,dot(n,labSun.dir)))*reveal;
  vec3 col=room;
  if(day>0.){
    float depth=exp(-q.z*1.3);
    vec3 recess=room*(.48+.45*depth)+dayL*vec3(.135,.105,.072);
    float sillTop=.075+.24*max(0.,-rd.y)/rd.z;
    vec3 ledge=vec3(.94,.72,.45)*light*(.62+.66*smoothstep(.028,.052,Y));
    vec3 inside=mix(ledge,recess*reveal,smoothstep(sillTop-px,sillTop+px,Y));
    col=mix(room,inside,day);
  }
  bool frosted=w.kind==4u||(w.kind==5u&&style<.55);
  if(frosted){
    vec3 lum=alb*wLight(vec3(X,Y,.6),vec3(0.,0.,-1.),dayL,lampC,lp);
    float pat=.93+.07*sin(X*170.+sin(Y*90.)*2.)*pleat;
    vec3 haze=lum*1.1*pat*vec3(.97,.99,1.)+dayL*.12;
    float ripple=sin(X*89.+sin(Y*43.))*sin(Y*96.+2.*sin(X*50.));
    vec3 glass=vec3(.58,.72,.74)*light*(.7+.35*w.yn+.12*ripple*(1.-smoothstep(.008,.024,px)));
    return wOpen(mix(haze,glass,day));
  }
  uint state=(vkey%3u+w.idx+(w.idx+2u)/3u+2u)%3u;
  if(wa){
    float zs=.14; vec3 s=ro+rd*(zs/rd.z);
    bool openShoji=day>.5?state==2u:wRnd(seed,21u)<(night>.5?.12:.35);
    bool rightSide=s.x>0.; bool covered=!(openShoji&&rightSide==(wRnd(seed,22u)<.5));
    if(covered){
      float gx=abs(fract(s.x/.29)-.5),gy=abs(fract((s.y+sill)/.24)-.5);
      float bar=max(1.-smoothstep(.035,.06,gx),1.-smoothstep(.04,.07,gy))*pleat;
      vec3 paper=wSrgb(vec3(.90,.88,.80)),wood=wSrgb(vec3(.52,.40,.27));
      vec3 lightIn=lampC*1.1*exp(-.15*abs(s.x));
      vec3 pap=paper*(dayL*1.35+lightIn*1.5),woodC=wood*(dayL*.8+lightIn*.12);
      float bars=max(1.-smoothstep(.02,.055+px/.58,gx),1.-smoothstep(.02,.06+px/.48,gy));
      vec3 grid=mix(paper,wood*.48,bars*(1.-smoothstep(.025,.065,px)));
      return wOpen(mix(mix(pap,woodC,bar*.8)*.86,grid*light,day));
    }
  }
  float blindP=w.kind==6u?.6:w.kind==7u?.45:.10;
  if(!wa&&style<blindP){
    float down=(night>.5&&wRnd(seed,24u)<.7)?.85+.15*wRnd(seed,23u):.25+.6*wRnd(seed,23u);
    bool venetian=wRnd(seed,25u)<.5;
    float drop_=state==2u?.08:state==1u?.94:.36+.18*wRnd(seed,23u);
    bool layered=!venetian&&(w.kind==0u||w.kind==1u||w.kind==7u);
    float bottom=w.H*(1.-mix(layered?mix(down,.06,night):down,drop_,day));
    float above=Y-bottom;
    if(above>0.){
      vec3 bc=wSrgb(wRnd(seed,26u)<.5?vec3(.74,.75,.74):vec3(.84,.82,.77));
      float sl=1.; if(venetian)sl=mix(1.,.80+.2*smoothstep(.2,.45,abs(fract(Y/.025)-.5)),pleat);
      vec3 lit=bc*(dayL*1.1+lampC*1.1)*sl*mix(1.,reveal*(.45+.4*w.yn)*smoothstep(0.,.05,above),detailLoss);
      float gap=venetian?.25:0.;
      float slats=1.-.46*(1.-smoothstep(.012,.033,px))*smoothstep(.2,.48,abs(fract(above/.05)-.5));
      float rail=mix(.42,1.,smoothstep(.022,.038,above));
      vec3 shade=bc*light*rail*(venetian?slats:.88);
      return wOpen(mix(mix(lit,col,gap*on),shade,day));
    }
    if(day>0.&&!venetian&&w.kind!=6u)col=mix(col,wDayCloth(w,seed,vkey,2u,ro,rd,px,light,col),day);
    if(!layered||night==0.)return wOpen(col*.86);
  }
  vec3 daylight=col*.86;
  if(!wa&&w.kind!=5u&&day>0.)daylight=wDayCloth(w,seed,vkey,state,ro,rd,px,light,col)*.86;
  if(day==1.)return wOpen(daylight);
  if(w.kind!=5u&&style<.93){
    vec3 drapeC=wDrape(wRnd(seed^(vkey*7u),27u));
    vec3 lace=wSrgb(wRnd(seed,28u)<.35?vec3(.88,.85,.78):vec3(.90,.89,.86));
    bool closedAtNight=wRnd(seed,29u)<.72;
    bool laceDrawn=wRnd(seed,30u)<.55;
    float gather=.24+.22*wRnd(seed,31u);
    float span=w.W*.5+.06;
    float shut=(closedAtNight&&night>wRnd(seed,33u)*.6+.2)?span*(.86+.14*wRnd(seed,32u)):gather;
    float shutL=(wRnd(seed,35u)<.12&&shut<span*.5)?gather+(span-gather)*.4*wRnd(seed,34u):shut;
    float zd=.13; vec3 sd=ro+rd*(zd/rd.z);
    bool inL=sd.x< -span+shutL,inR=sd.x>span-shut;
    float dropBottom=w.kind==1u?floorY+.02:-.18;
    if((inL||inR)&&sd.y>dropBottom){
      float w0=inL?shutL:shut;
      float comp=clamp((span*1.9)/max(w0,.05),1.,6.);
      float pitch=.11*2.2/comp;
      float phase=sd.x*6.2832/pitch;
      float fold=.78+.22*cos(phase);
      float resolved=smoothstep(2.,5.,pitch*rd.z/px);
      float broad=.72+.28*cos(phase+.68*sin(sd.x*8.+w.yn));
      float folds=mix(mix(1.,fold,pleat),mix(.72,broad,resolved),detailLoss);
      float inner=inL?-span+shutL-sd.x:sd.x-span+shut;
      float hem=smoothstep(.085,.145+px,sd.y-.014*cos(phase)*resolved);
      float seam=smoothstep(.012,.048+px,inner);
      float clothLight=reveal*(.54+.55*w.yn)*(.32+.68*hem)*(.4+.6*seam);
      float trans=.28+.3*wRnd(seed,36u);
      vec3 c=drapeC*(dayL*(.55+.25*folds)+lampC*trans*(.7+.3*folds)*2.2)*folds;
      return wOpen(mix(c*mix(1.,clothLight,detailLoss),daylight,day));
    }
    if(laceDrawn){
      float zl=.06; vec3 sl=ro+rd*(zl/rd.z);
      float lf=mix(1.,.93+.07*cos(sl.x*6.2832/.09+1.7*sin(sl.x*2.3+sl.y*.7)),pleat);
      vec3 laceLit=lace*(dayL*1.25+lampC*.9)*lf;
      col=mix(col,laceLit*mix(1.,reveal*.65,detailLoss),.5-.18*detailLoss);
    }
    return wOpen(mix(col*.86,daylight,day));
  }
  return wOpen(mix(col*.86,daylight,day));
}`;

// The map's side of it, the same in both languages (pane-nodes.js PANE_WGSL). What the glass shows of the sky, and how
// the art lab lays a reflection over what is behind the glass: by day the street opposite (streetReflection), at night
// plain glass (Fresnel, n = 1.5).
const PANE_GLSL = /* glsl */`
uniform vec3 uPaneSunDir, uPaneSun, uPaneSkyTop, uPaneSkyLow, uPaneGround, uPaneNight; uniform vec2 uPaneUnit;
varying vec3 vPaneRel, vPaneFoot, vPaneNormal; flat varying float vPaneKey; varying float vPaneMetre;
${LAB_WINDOWS_GLSL}
vec3 paneSky(vec3 r){ return mix(uPaneSkyLow,uPaneSkyTop,sqrt(clamp(r.y,0.,1.)))/uPaneUnit.x; }
void paneLights(){ labSun.dir=uPaneSunDir; labSun.color=uPaneSun/uPaneUnit.x; labNight=uPaneNight; }
float paneUnit(){ return mix(uPaneUnit.x,uPaneUnit.y,smoothstep(.04,.40,uPaneNight.x)); }
vec4 paneGlass(vec3 at,vec3 d,vec3 n){
  vec3 r=reflect(d,n); float cv=clamp(dot(-d,n),0.,1.),day=1.-smoothstep(.04,.40,uPaneNight.x);
  vec3 sky=paneSky(normalize(vec3(r.x,max(.001,r.y),r.z)));
  vec4 street=streetReflection(at,n,r,cv,sky);
  float f=.04+.96*pow(1.-cv,5.);
  vec3 env=mix(uPaneGround/uPaneUnit.x,sky,smoothstep(-.19,.035,r.y))*uPaneUnit.x/paneUnit();
  return mix(vec4(env*f,1.-f),street,day);
}`;
const PANE_VERTEX = /* glsl */`
attribute float aPaneKey; varying vec3 vPaneRel, vPaneFoot, vPaneNormal; flat varying float vPaneKey; varying float vPaneMetre;`;
const PANE_PLACE = /* glsl */`
{ mat4 paneAt=modelMatrix;
#ifdef USE_INSTANCING
  paneAt=modelMatrix*instanceMatrix;
#endif
  float metre=length(paneAt[1].xyz); vec4 at=paneAt*vec4(position,1.);
  vPaneMetre=metre; vPaneKey=aPaneKey; vPaneRel=(at.xyz-cameraPosition)/metre;
  vPaneNormal=mat3(paneAt)*normal/metre;
  vPaneFoot=mat3(paneAt)*position/metre+vec3(mod(aPaneKey,97.)*7.3,0.,mod(aPaneKey,89.)*5.9); }`;

function lights(shader, L) {
  Object.assign(shader.uniforms, { uPaneSunDir: L.sunDir, uPaneSun: L.sunColor, uPaneSkyTop: L.skyTop, uPaneSkyLow: L.skyLow, uPaneGround: L.ground, uPaneNight: L.night, uPaneUnit: L.unit });
}

// The panes. Geometry: windowSets[].panes, with the house's number in `aPaneKey` (instanced; part-pack.js houseKey).
export function paneMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: 0 });
  m.name = 'lab-panes';
  m.onBeforeCompile = shader => {
    lights(shader, ctx.panes);
    if (shader.mapPanes) { shader.mapPanes('panes'); return; }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPane; varying vec2 vPane; varying vec3 vPaneInk;' + PANE_VERTEX)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane=aPane; vPaneInk=color;' + PANE_PLACE);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane; varying vec3 vPaneInk; uniform vec2 uPaneScreen;' + PANE_GLSL)
      .replace('#include <color_fragment>', `
  paneLights();
  vec3 paneN=normalize(vPaneNormal), paneD=normalize(vPaneRel); paneN=faceforward(paneN,paneD,paneN);
  vec3 paneT=normalize(cross(vec3(0.,1.,0.),paneN));
  float paneS=dot(paneT,dFdx(vPaneRel))*dFdx(vPane.x)+dot(paneT,dFdy(vPaneRel))*dFdy(vPane.x)>=0.?1.:-1.;
  // (a pixel's size at the pane, metres: the art lab's 2 z ÷ (projection × height), from the depth's own slope)
  float panePx=2.*vViewPosition.z/(projectionMatrix[1][1]*uPaneScreen.y*vPaneMetre);
  WinOut pane=ownWindow(vPane,uint(vPaneKey+.5),vPaneInk,vPaneRel,paneN,paneS,panePx);
  diffuseColor.rgb=pane.lit?pane.albedo:vec3(0.);`)
      .replace('#include <opaque_fragment>', `
  if(!pane.lit){ vec4 paneGl=paneGlass(vPaneFoot,paneD,paneN); outgoingLight=(pane.col*paneGl.w+paneGl.rgb)*paneUnit(); }
  #include <opaque_fragment>`)
      .replace('uniform vec2 uPaneScreen;', 'uniform vec2 uPaneScreen; uniform mat4 projectionMatrix;');
    shader.uniforms.uPaneScreen = screen;
  };
  const screen = { value: new THREE.Vector2(1, 1) }, box = new THREE.Vector4();
  m.onBeforeRender = renderer => { if (renderer.getCurrentViewport) { renderer.getCurrentViewport(box); screen.value.set(box.z, box.w); m.uniformsNeedUpdate = true; } };
  m.customProgramCacheKey = () => 'lab-panes';
  return m;
}

// What stands behind a shop's real opening (part.inside): the goods' own colours under the map's light, the shop's
// lamps on them while it is open, and by day the street in the glass in front of them (night-lights.mjs `faces`).
export function shopInsideMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0 });
  m.name = 'lab-shop-inside';
  m.onBeforeCompile = shader => {
    lights(shader, ctx.panes);
    if (shader.mapPanes) { shader.mapPanes('inside'); return; }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; attribute float aBehind; varying vec3 vGlow, vFront; varying float vBehind;' + PANE_VERTEX)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + PANE_PLACE.replace(/\}\s*$/, ' vGlow=aGlow; vBehind=aBehind; vFront=mat3(paneAt)*vec3(0.,0.,1.)/metre; }'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow, vFront; varying float vBehind;' + PANE_GLSL)
      .replace('#include <opaque_fragment>', `
  { paneLights(); vec3 glow=vGlow*uPaneNight.y, d=normalize(vPaneRel), n=normalize(vFront); float cv=dot(-d,n), day=uPaneNight.y*(1.-smoothstep(.04,.40,uPaneNight.x)), unit=paneUnit();
    vec4 add=vec4(glow,0.);
    if(day>0.&&cv>.02&&vBehind>0.){
      vec3 at=vPaneFoot-d*(vBehind/cv), r=reflect(d,n);
      vec4 gl=streetReflection(at,n,r,cv,paneSky(normalize(vec3(r.x,max(.001,r.y),r.z))));
      float tube=smoothstep(1.,2.,glow.r), through=mix(.42,.13,smoothstep(-.08,.20,r.y));
      add=vec4(mix(glow,glow*mix(through,.7,tube)*gl.w+gl.rgb,day),day*(1.-through*gl.w));
    }
    outgoingLight=outgoingLight*(1.-add.w)+add.rgb*unit; }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'lab-shop-inside';
  return m;
}

// Lays a part at each place: { matrix (Matrix4: the part's metres to the parent's units), key (houseKey), set
// (windowSetOf) }. The body is one draw for all; the windows one draw (and one for their woodwork) per choice in use.
// materials: { body, panes, inside }.
export function placePart(part, places, materials) {
  const group = new THREE.Group(); group.name = part.id;
  const lay = (geometry, material, at, keyed) => {
    if (!geometry || !at.length) return;
    let g = geometry;
    if (keyed) { // (the same buffers, with this group's own house numbers)
      g = new THREE.BufferGeometry(); g.setIndex(geometry.index); g.boundingSphere = geometry.boundingSphere;
      for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
      g.setAttribute('aPaneKey', new THREE.InstancedBufferAttribute(Float32Array.from(at, p => p.key), 1));
    }
    const mesh = new THREE.InstancedMesh(g, material, at.length);
    at.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
    mesh.castShadow = part.castShadow; mesh.receiveShadow = true; mesh.computeBoundingSphere();
    group.add(mesh);
  };
  lay(part.geometry, materials.body, places);
  lay(part.inside, materials.inside, places, true);
  part.windowSets.forEach((set, k) => {
    const at = places.filter(p => (p.set ?? 0) === k);
    lay(set.frames, materials.body, at); lay(set.panes, materials.panes, at, true);
  });
  return group;
}
