// 自制件窗玻璃（surface window，编号 11）：窗里的东西全在这里按窗现算，零件只给一块玻璃面和洞口数据。
// 数据约定见 parts/windows 交接的 CONTRACT.md：
//   u = xn + 2*(Wc + 512*I)，v = yn + 2*(Hc + 512*(K + 16*S))
//   xn、yn 是洞口内 0–1 坐标，Wc、Hc 是洞口净宽高（厘米），I 是件内窗号，K 是窗类，S＝1 表示外有雨户或シャッター。
// 每扇窗的随机数 = 房子实例的位置 × 件内窗号，所以同型同配色的不同栋也各不一样，包数不变。
// 白天：玻璃后面一间假房间（视差），蕾丝帘、布帘、百叶、卷帘、障子、型板玻璃各按真实用法抽。
// 营业时店堂全天开灯，住宅傍晚和夜里按在家比例逐窗开灯。
// 输出走不打光直出（albedo.w＝−1），反天空由光照 pass 按菲涅耳全量叠（法线标志位 1<<20 | 1<<22）。
// 夜里关上的雨户／シャッター按普通材质出，让场景的光照去照它。

export const OWN_WINDOW = 11;
export const WINDOW_SKY_FLAGS = 1048576 + 4194304; // 1<<20 叠反天空，1<<22 按菲涅耳全量（不是复刻铝窗的 22%）

// 真店堂和门内视差共用的照度梯度、灯管亮度与色温保留量。光源对应 night-lights.json 的 display。
export const SHOP_LIGHT = Object.freeze({base:.16, rise:.32, tube:2.4, tint:.8});

// 线性 sRGB，按最大通道归一（night-lights.mjs lampRGB 算出）。住宅灯再按亮度归一。
const K2800 = '1.,.4383,.1173', K3500 = '1.,.5709,.2590', K5000 = '1.,.7926,.6293', K6500 = '1.,.9436,.9926';

// 玻璃和有实体纵深的店堂共用街景。只估一排树和屋子，不把雾后的屏幕颜色贴回玻璃。
export const STREET_WGSL=/* wgsl */`
fn streetReflection(p:vec3f,n:vec3f,r:vec3f,cv:f32,sky:vec3f)->vec4f{
 let across=p+r*(8./max(.3,cv));
 let u=dot(across.xz,vec2f(n.z,-n.x));let y=across.y;
 let cell=floor(u/7.);let x=u-7.*(cell+.5);
 let seed=fract(sin(cell*31.7+dot(n.xz,vec2f(2.,3.)))*134.7);
 let sun=clamp(g.sunColor.rgb*.065,vec3f(.05),vec3f(1.2));
 let light=mix(sun,sky,.45);
 // 对面矮屋的墙、檐和深窗。抬高反射线越过屋顶才反到天空。
 let roof=3.7+.65*seed-.20*abs(x);
 let bay=abs(fract(u*.47)-.5);
 let opening=(1.-smoothstep(.21,.34,bay))*smoothstep(.82,1.12,y)*(1.-smoothstep(2.05,2.32,y));
 let wall=light*(.48-.22*opening)*(.42+.58*smoothstep(0.,.64,roof-y));
 let street=mix(wall,light*.46,1.-smoothstep(.1,.35,y));
 var env=mix(street,sky,smoothstep(roof-.04,roof+.05,y));
 // 每株一个主冠、两个旁冠，枝干与叶缘在同一个世界平面上。细节在远处自然融掉。
 let h=4.1+2.65*seed;
 let crown=vec2f(x,y-h);
 let lobe=min(length(crown-vec2f(-1.18,-.58)),length(crown-vec2f(1.2,-.32)));
 let shape=min(length(crown*vec2f(.95,.78))-1.72,lobe-1.18);
 let leaf=sin(8.*x+sin(11.*y))*sin(7.*y+sin(16.*x)+.8*sin(5.*x+3.*y));
 let leaves=1.-smoothstep(-.09,.09,shape+.20*leaf+.075*sin(21.*(x+y)));
 let trunk=abs(x-.12*sin(y*.86))-.075;
 let fork=abs(abs(x)-.49*(y-h+3.1))-.055;
 let wood=(1.-smoothstep(-.035,.045,min(trunk,fork)))*(1.-smoothstep(h-.8,h,y))*smoothstep(.0,.25,y);
 env=mix(env,light*.075,wood);
 env=mix(env,light*vec3f(.095,.175,.080)*(.94+.34*leaf),leaves);
 let grazing=1.-cv;
 let f=.04+.96*pow(grazing,5.);
 let weight=f+(1.-f)*(.055+.46*grazing+.07*(1.-smoothstep(.04,.31,abs(r.y))));
 return vec4f(env*weight,1.-weight);
}
`;

export const WINDOW_WGSL = /* wgsl */`
const OWN_WINDOW=${OWN_WINDOW}u;
fn wHash(x0:u32)->u32{var x=x0;x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return x;}
fn wRnd(s:u32,k:u32)->f32{return f32(wHash(s^wHash(k*0x9e3779b9u+0x632be5abu))>>8u)/16777216.;}
fn wSrgb(c:vec3f)->vec3f{return pow(c,vec3f(2.2));}
fn wLum(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
fn wPick3(r:f32,a:vec3f,b:vec3f,c:vec3f)->vec3f{return select(select(c,b,r<.6667),a,r<.3333);}
// 布帘颜色：日本家用常见的米、灰、灰褐、浅绿、藏青、茶、象牙、灰粉（sRGB，出处见交接的 real/README.md）。
fn wDrape(r:f32)->vec3f{
 var c=vec3f(.78,.72,.60);
 if(r<.16){c=vec3f(.78,.72,.60);}else if(r<.29){c=vec3f(.66,.62,.57);}else if(r<.40){c=vec3f(.55,.55,.53);}
 else if(r<.50){c=vec3f(.73,.71,.69);}else if(r<.59){c=vec3f(.49,.52,.40);}else if(r<.66){c=vec3f(.29,.33,.41);}
 else if(r<.75){c=vec3f(.48,.39,.31);}else if(r<.88){c=vec3f(.86,.83,.75);}else if(r<.94){c=vec3f(.72,.60,.57);}else{c=vec3f(.60,.63,.54);}
 return wSrgb(c);
}
fn wLamp(kind:u32,r:f32,detailLoss:f32)->vec3f{
 // 洞口没有房间标签。腰窗、和室按卧室估，楼梯高窗按走廊估；其余居室冷白、温白、电球色 55:15:30。
 let bedroom=kind==0u||kind==2u||kind==3u;
 var c=select(vec3f(${K5000}),vec3f(${K6500}),r>=.45);
 if(r<.15){c=vec3f(${K3500});}
 if(r>=select(.70,.40,bedroom)||kind==5u){c=vec3f(${K2800});}
 if(kind==4u){c=select(vec3f(${K5000}),vec3f(${K2800}),r<.7);}
 // 小窗混进周围冷色后，少做一部分白平衡。
 let m=mix(vec3f(1.),c,.6+.24*detailLoss);
 return m/wLum(m);
}
// 夜灯档位（天暗、开店、在家比例）由渲染器写在窗材质的底色槽 material.colorRough.xyz（scene.mjs windowNight）。
struct WinIn { xn:f32, yn:f32, W:f32, H:f32, idx:u32, kind:u32, shutter:bool }
fn wDecode(uv:vec2f)->WinIn{
 let a=floor(uv.x*.5);let b=floor(uv.y*.5);
 let W=(a%512.)*.01;let H=(b%512.)*.01;let idx=u32(floor(a/512.));let kc=u32(floor(b/512.));
 return WinIn(clamp(uv.x-2.*a,0.,1.),clamp(uv.y-2.*b,0.,1.),max(W,.05),max(H,.05),idx,kc&15u,(kc&16u)!=0u);
}
struct WinOut { col:vec3f, lit:bool, albedo:vec3f, rough:f32 }
fn wSlab(ro:vec3f,rd:vec3f,lo:vec3f,hi:vec3f)->vec2f{
 let inv=1./select(rd,vec3f(1e-6),abs(rd)<vec3f(1e-6));let t0=(lo-ro)*inv;let t1=(hi-ro)*inv;
 let a=min(t0,t1);let b=max(t0,t1);return vec2f(max(max(a.x,a.y),a.z),min(min(b.x,b.y),b.z));
}
// 室内一点受到的光：窗进来的天光（越往里越暗）＋吸顶灯。
fn wLight(q:vec3f,nq:vec3f,dayL:f32,lamp:vec3f,lp:vec3f)->vec3f{
 let day=dayL*(.32+.68*exp(-q.z*.55));
 let d=lp-q;let dd=dot(d,d);let ln=clamp(dot(nq,d*inverseSqrt(max(dd,1e-4))),0.,1.);
 return vec3f(day)+lamp*(.25+.75*ln)*(4.2/(1.+.3*dd));
}
// 对齐 shop/_lib/interior.mjs 的浅店堂：门槛 6 cm，后墙在 2.26 m 处，前后景共用 3500 K 店灯。
fn wShop(ro:vec3f,rd:vec3f,w:WinIn,seed:u32,dayL:f32,shopOn:f32)->vec3f{
 let halfW=.5*w.W+2.2;let top=max(2.4,w.H+.25);
 let hi=vec3f(halfW,top,2.26);
 let t=wSlab(ro,rd,vec3f(-halfW,0.,0.),hi).y;
 var q=ro+rd*t;
 var alb=wSrgb(vec3f(.90,.90,.85));
 if(q.y<.001){alb=wSrgb(vec3f(.73,.72,.66));}
 else if(abs(q.x)>halfW-.001){alb=wSrgb(vec3f(.78,.78,.73));}
 let lamp=mix(vec3f(1.),vec3f(${K3500}),${SHOP_LIGHT.tint})*1.65*shopOn;
 // 两支直管，灯箱比发光面宽一圈。
 for(var i=0;i<2;i++){
  let cx=select(-1.44,1.44,i==1);
  let f=wSlab(ro,rd,vec3f(cx-1.08,top-.19,1.21),vec3f(cx+1.08,top,1.43));
  if(f.x<f.y&&f.x>0.&&f.x<t){
   let p=ro+rd*f.x;
   if(abs(p.x-cx)<1.045&&p.y>top-.18&&p.y<top-.065){return vec3f(dayL)+lamp*${SHOP_LIGHT.tube};}
   return wSrgb(vec3f(.74,.68,.57))*(dayL+lamp*${SHOP_LIGHT.base+SHOP_LIGHT.rise});
  }
 }
 // 后墙前的矮柜，台面下两层货品，层板和立柱留出厚度。
 let shelf=wSlab(ro,rd,vec3f(-1.3,0.,1.82),vec3f(1.3,.98,2.24));
 if(shelf.x<shelf.y&&shelf.x>0.&&shelf.x<t){
  q=ro+rd*shelf.x;
  alb=wSrgb(vec3f(.65,.49,.34));
  if(q.y>.92){alb=wSrgb(vec3f(.89,.82,.67));}
  else if(abs(q.x)<1.26&&q.y>.08){
   let uv=vec2f((q.x+1.26)/.18,(q.y-.08)/.42);let cell=fract(uv);
   let key=seed^u32(floor(uv.x))^(u32(floor(uv.y))<<8u);
   let plank=cell.y<.10||abs(q.x)<.025;
   alb=select(vec3f(.11,.08,.055),alb,plank);
   let height=.52+.38*wRnd(key,1u);
   if(!plank&&abs(cell.x-.5)<.38&&cell.y<height){
    alb=wSrgb(wPick3(wRnd(key,2u),vec3f(.68,.43,.31),vec3f(.45,.60,.50),vec3f(.84,.74,.52)));
    if(cell.y>height-.06){alb*=1.35;}
   }
  }
 }else if(q.y<.001){
  let d=length(max(vec2f(abs(q.x)-1.3,1.82-q.z),vec2f(0.)));
  alb*=.55+.45*smoothstep(0.,.22,d);
 }
 let daylight=dayL*(.32+.68*exp(-q.z*.55));
 return alb*(daylight+lamp*(${SHOP_LIGHT.base}+${SHOP_LIGHT.rise}*q.y/top));
}
// 同栋按窗号轮换半开、拉上、全开。纱在窗侧，布在室内侧，只有少数用束带。
fn wDayCloth(w:WinIn,seed:u32,key:u32,state:u32,ro:vec3f,rd:vec3f,px:f32,light:f32,room:vec3f)->vec3f{
 let halfW=w.W*.5;
 let detail=1.-smoothstep(.022,.065,px/rd.z);
 let thinOnly=wRnd(seed,38u)<.18;
 var col=room;
 if(!thinOnly){
  let p=ro.xy+rd.xy*(.15/rd.z);
  let h=clamp(p.y/w.H,0.,1.);
  let gather=min(.42,halfW*.36)*(.84+.31*wRnd(seed,31u));
  let tuck=select(0.,smoothstep(.04,.60,abs(h-.36)),wRnd(seed,37u)<.075&&wRnd(seed,25u)<.5);
  let width=gather*(1.+.6*tuck);
  let edge=halfW-width+.012*sin(h*4.+wRnd(seed,40u)*6.);
  let fold=p.x*48.+sign(p.x)*tuck*3.+sin(p.x*9.+h);
  let weave=1.+detail*(.32*cos(fold)+.10*sin(2.*fold));
  let cloth=mix(wDrape(wRnd(seed^(key*7u),27u)),vec3f(.74,.68,.58),.23);
  col=mix(col,cloth*light*weave,smoothstep(edge-px,edge+px,abs(p.x)));
 }
 if(state!=2u||thinOnly){
  let p=ro.xy+rd.xy*(.065/rd.z);
  let h=p.y/w.H;
  let gap=select(select(.39+.18*wRnd(seed,30u),0.,state==1u),.88,state==2u);
  let center=(wRnd(seed,41u)-.5)*min(.67,1.-gap)*halfW;
  let phase=42.*p.x+1.4*sin(6.*p.x+h)+.7*h;
  let hem=.035+.04*wRnd(seed,42u)+.012*cos(phase);
  let edge=abs(p.x-center)-halfW*gap*(.94+.12*h)+.012*sin(5.*h);
  let veil=select(smoothstep(-px,px,edge),1.,state==1u)*smoothstep(hem-px,hem+px,p.y);
  let lace=wSrgb(select(vec3f(.94,.93,.90),vec3f(.92,.89,.82),wRnd(seed,28u)<.35));
  let weave=1.+detail*(.23*cos(phase)+.075*sin(phase*2.));
  let seam=1.-smoothstep(.012,.035+px,min(p.y-hem,abs(edge)));
  col=mix(col,lace*light*weave,veil*(.60+.20*seam+.09*detail*cos(phase+.7)));
 }
 return col;
}
fn ownWindow(v:Out,p:vec3f,nIn:vec3f,sU:f32,px:f32)->WinOut{
 let w=wDecode(v.uv);
 let seed=wHash(v.key^wHash(w.idx*0x45d9f3bu+w.kind*0x27d4eb2du+17u));
 let cam=g.world[3].xyz;let rdW=safeNorm(p-cam);
 let n=faceForward(nIn,rdW,nIn);
 let up=vec3f(0.,1.,0.);let t=safeNorm(cross(up,n))*sU;
 let rd=vec3f(dot(rdW,t),dot(rdW,up),max(.04,-dot(rdW,n)));
 let X=(w.xn-.5)*w.W;let Y=w.yn*w.H;
 // ---- 时刻 ----
 let nl=clamp(material.colorRough.xyz,vec3f(0.),vec3f(1.));let dark=nl.x;let shopOn=nl.y;let home=nl.z;
 let sunUp=clamp(g.sun.y*2.5+.15,0.,1.);
 // 室内受的天光：按主光亮度折算，约为阳面外墙的一成半（窗外看进屋里是暗的）。夜里主光是月亮，乘 (1−dark) 去掉。
 let dayL=(.004+.016*sunUp)*wLum(g.sunColor.rgb)*(1.-dark)+.0015;
 // 天暗过渡前半段收掉白天增量，之后沿用原灯光。门和橱窗保留货架、灯管的高光。
 let day=1.-smoothstep(.04,.40,dark);
 // ---- 店面橱窗里的平贴景片：按景片自己的颜色受店里的光，不做视差 ----
 if(w.kind==8u){
  let shopLamp=vec3f(${K3500})/wLum(vec3f(${K3500}));
  let lum=wLum(v.a);let alb=mix(vec3f(lum),v.a,.75);
  let display=alb*(dayL*1.4+shopLamp*shopOn*1.5);
  let through=.26+.47*smoothstep(.09,.46,lum);
  return WinOut(display*mix(1.,through,day),false,vec3f(0.),-1.);
 }
 // 少数雨户整天关着，仍是夜间关户的子集。板面不反天空，交给场景光照。
 if(w.shutter&&wRnd(seed,3u)<max(.08*day,.55*smoothstep(.55,.95,dark))){
  let rib=abs(fract(Y/.075)-.5);
  let slat=.86+.14*smoothstep(.35,.5,rib)-day*.38*(1.-smoothstep(.01,.03,px))*(1.-smoothstep(.04,.18,rib));
  let tone=select(vec3f(.52,.51,.48),vec3f(.40,.36,.31),wRnd(v.key,4u)<.4);
  return WinOut(vec3f(0.),true,wSrgb(tone)*slat,.62);
 }
 if(w.kind==9u){
  let shop=wShop(vec3f(X,Y+.06,0.),rd,w,seed,dayL,shopOn);
  let through=.14+.30*(1.-smoothstep(.35,.62,w.yn))+.47*smoothstep(1.2,2.6,wLum(shop));
  return WinOut(shop*.86*mix(1.,through,day),false,vec3f(0.),-1.);
 }
 // ---- 住宅 ----
 var kindOn=1.;
 if(w.kind==4u){kindOn=.28;}else if(w.kind==5u){kindOn=.45;}else if(w.kind==2u||w.kind==3u){kindOn=.8;}else if(w.kind==6u){kindOn=.95;}
 let on=dark*step(wRnd(seed,1u),home*kindOn);
 let detailLoss=smoothstep(.008,.016,px)*on;
 let lampC=wLamp(w.kind,wRnd(seed^v.key,2u),detailLoss)*on;
 var sill=.9;
 if(w.kind==1u||w.kind==3u){sill=.02;}else if(w.kind==4u){sill=1.25;}else if(w.kind==5u){sill=1.1;}else if(w.kind==6u){sill=1.0;}
 let wa=w.kind==2u||w.kind==3u;
 let side=.35+1.4*wRnd(seed,5u);let D=2.6+2.2*wRnd(seed,6u);
 // 窗台按窗类估算，洞口高度是实测值。天花板不能低于窗顶，否则上沿的视线会在玻璃外反向命中。
 let ceilY=max(2.4-sill,w.H);let floorY=-sill;
 let lo=vec3f(-w.W*.5-side,floorY,0.);let hi=vec3f(w.W*.5+side*(.6+.8*wRnd(seed,7u)),ceilY,D);
 let ro=vec3f(X,Y,0.);
 let tr=wSlab(ro,rd,lo,hi).y;var q=ro+rd*tr;
 var nq=vec3f(0.,0.,-1.);var alb=vec3f(.86,.84,.80);
 let wallTint=wRnd(seed,8u);
 alb=wSrgb(select(select(vec3f(.93,.91,.86),vec3f(.90,.86,.78),wallTint<.5),vec3f(.95,.95,.93),wallTint<.25));
 if(wa){alb=wSrgb(vec3f(.80,.72,.57));}
 let eps=1e-3;
 if(abs(q.y-floorY)<eps){nq=vec3f(0.,1.,0.);
  let fr=wRnd(seed,9u);alb=wSrgb(select(select(vec3f(.55,.41,.29),vec3f(.70,.58,.43),fr<.6),vec3f(.38,.28,.21),fr<.2));
  if(wa){alb=wSrgb(vec3f(.72,.69,.47))*(.94+.06*step(.5,fract(q.x/.9+.25*floor(q.z/1.8))));}}
 else if(abs(q.y-ceilY)<eps){nq=vec3f(0.,-1.,0.);alb=wSrgb(select(vec3f(.93,.92,.90),vec3f(.62,.50,.36),wa));}
 else if(abs(q.x-lo.x)<eps){nq=vec3f(1.,0.,0.);}else if(abs(q.x-hi.x)<eps){nq=vec3f(-1.,0.,0.);}
 // 一件靠后墙的家具（柜、沙发、书架）。
 let fx=mix(lo.x,hi.x,.15+.5*wRnd(seed,10u));let fw=.8+1.4*wRnd(seed,11u);
 let fh=.45+1.3*wRnd(seed,12u);let fd=.45;
 let fb=wSlab(ro,rd,vec3f(fx,floorY,D-fd),vec3f(fx+fw,floorY+fh,D));
 if(fb.x<fb.y&&fb.x>0.&&fb.x<tr){q=ro+rd*fb.x;nq=vec3f(0.,0.,-1.);
  let fc=wRnd(seed,13u);alb=wSrgb(select(select(vec3f(.46,.36,.27),vec3f(.80,.78,.74),fc<.6),vec3f(.35,.37,.40),fc<.25));
  if(abs(q.y-(floorY+fh))<1e-3){nq=vec3f(0.,1.,0.);}}
 // 吸顶灯在房间中间偏里；灯罩本身发光。
 let lp=vec3f(mix(lo.x,hi.x,.5),ceilY-.08,D*.48);
 var room=alb*wLight(q,nq,dayL,lampC,lp);
 // 小窗里墙面与灯罩容易一起落在色调曲线的亮端。按灯距和墙角遮挡保留亮度层次。
 let sideGap=min(q.x-lo.x,hi.x-q.x);
 let wallGap=select(sideGap,D-q.z,abs(nq.x)>.5);
 let clearance=select(min(ceilY-q.y,wallGap),min(sideGap,D-q.z),abs(nq.y)>.5);
 let falloff=(.48+.52*smoothstep(0.,.46,clearance))/(1.+.32*dot(q-lp,q-lp));
 room*=mix(1.,falloff,detailLoss);
 if(abs(q.y-ceilY)<eps&&length(q.xz-lp.xz)<.28){room=vec3f(dayL*.9)+lampC*9.;}
 // ---- 窗边的帘子、障子、百叶（由近到远：蕾丝在窗侧，布帘在室内侧）----
 let pleat=1.-smoothstep(.004,.02,px);
 let style=wRnd(seed,20u);let night=smoothstep(.35,.85,dark);
 // 洞口内沿遮光，越往屋里天光越少。窗台在玻璃后，低头看时露出上表面。
 let edge=min(w.W*.5-abs(X),min(Y,w.H-Y));
 let reveal=(.48+.52*smoothstep(0.,.13,edge))*(.65+.35*smoothstep(0.,.42,w.H-Y));
 let light=dayL*(1.65+.65*max(0.,dot(n,g.sun.xyz)))*reveal;
 var col=room;
 if(day>0.){
  let depth=exp(-q.z*1.3);
  let recess=room*(.48+.45*depth)+dayL*vec3f(.135,.105,.072);
  let sillTop=.075+.24*max(0.,-rd.y)/rd.z;
  let ledge=vec3f(.94,.72,.45)*light*(.62+.66*smoothstep(.028,.052,Y));
  let inside=mix(ledge,recess*reveal,smoothstep(sillTop-px,sillTop+px,Y));
  col=mix(room,inside,day);
 }
 // 型板玻璃：浴室、厕所、洗面、部分楼梯窗。看不进去，只透一层模糊的亮。
 let frosted=w.kind==4u||(w.kind==5u&&style<.55);
 if(frosted){
  let lum=alb*wLight(vec3f(X,Y,.6),vec3f(0.,0.,-1.),dayL,lampC,lp);
  let pat=.93+.07*sin(X*170.+sin(Y*90.)*2.)*pleat;
  let haze=lum*1.1*pat*vec3f(.97,.99,1.)+dayL*.12;
  let ripple=sin(X*89.+sin(Y*43.))*sin(Y*96.+2.*sin(X*50.));
  let glass=vec3f(.58,.72,.74)*light*(.7+.35*w.yn+.12*ripple*(1.-smoothstep(.008,.024,px)));
  return WinOut(mix(haze,glass,day),false,vec3f(0.),-1.);
 }
 // 公寓一户占三个窗号，直接对 3 取余会让整排同开同关。每三号多走一档。
 let state=(v.key%3u+w.idx+(w.idx+2u)/3u+2u)%3u;
 // 障子（和室）：玻璃后 0.14 m，一扇可能拉开。
 if(wa){
  let zs=.14;let s=ro+rd*(zs/rd.z);
  let openShoji=select(wRnd(seed,21u)<select(.35,.12,night>.5),state==2u,day>.5);
  let rightSide=s.x>0.;let covered=!(openShoji&&rightSide==(wRnd(seed,22u)<.5));
  if(covered){
   let gx=abs(fract(s.x/.29)-.5);let gy=abs(fract((s.y+sill)/.24)-.5);
   let bar=max(1.-smoothstep(.035,.06,gx),1.-smoothstep(.04,.07,gy))*pleat;
   let paper=wSrgb(vec3f(.90,.88,.80));let wood=wSrgb(vec3f(.52,.40,.27));
   let lightIn=lampC*1.1*exp(-.15*abs(s.x));
   let pap=paper*(dayL*1.35+lightIn*1.5);let woodC=wood*(dayL*.8+lightIn*.12);
   let bars=max(1.-smoothstep(.02,.055+px/.58,gx),1.-smoothstep(.02,.06+px/.48,gy));
   let grid=mix(paper,wood*.48,bars*(1.-smoothstep(.025,.065,px)));
   return WinOut(mix(mix(pap,woodC,bar*.8)*.86,grid*light,day),false,vec3f(0.),-1.);
  }
 }
 // 厨房、店里楼上：百叶或卷帘；居室里少数也用卷帘。
 let blindP=select(select(.10,.45,w.kind==7u),.6,w.kind==6u);
 if(!wa&&style<blindP){
  let down=select(.25+.6*wRnd(seed,23u),.85+.15*wRnd(seed,23u),night>.5&&wRnd(seed,24u)<.7);
  let venetian=wRnd(seed,25u)<.5;
  let drop=select(select(.36+.18*wRnd(seed,23u),.94,state==1u),.08,state==2u);
  // 居室的遮阳卷帘下已有布帘。入夜收起卷帘，改关布帘；厨房和百叶仍按原来的降幅。
  let layered=!venetian&&(w.kind==0u||w.kind==1u||w.kind==7u);
  let bottom=w.H*(1.-mix(select(down,mix(down,.06,night),layered),drop,day));
  let above=Y-bottom;
  if(above>0.){
   let bc=wSrgb(select(vec3f(.84,.82,.77),vec3f(.74,.75,.74),wRnd(seed,26u)<.5));
   var sl=1.;if(venetian){sl=mix(1.,.80+.2*smoothstep(.2,.45,abs(fract(Y/.025)-.5)),pleat);}
   let lit=bc*(dayL*1.1+lampC*1.1)*sl*mix(1.,reveal*(.45+.4*w.yn)*smoothstep(0.,.05,above),detailLoss);
   let gap=select(0.,.25,venetian);
   let slats=1.-.46*(1.-smoothstep(.012,.033,px))*smoothstep(.2,.48,abs(fract(above/.05)-.5));
   let rail=mix(.42,1.,smoothstep(.022,.038,above));
   let shade=bc*light*rail*select(.88,slats,venetian);
   return WinOut(mix(mix(lit,col,gap*on),shade,day),false,vec3f(0.),-1.);
  }
  if(day>0.&&!venetian&&w.kind!=6u){col=mix(col,wDayCloth(w,seed,v.key,2u,ro,rd,px,light,col),day);}
  if(!layered||night==0.){return WinOut(col*.86,false,vec3f(0.),-1.);}
 }
 // 双层帘（蕾丝＋布帘）：日本住宅最常见的做法。白天蕾丝多半拉上、布帘收在两边；天黑后多数把布帘拉上。
 var daylight=col*.86;
 if(!wa&&w.kind!=5u&&day>0.){
  daylight=wDayCloth(w,seed,v.key,state,ro,rd,px,light,col)*.86;
 }
 if(day==1.){return WinOut(daylight,false,vec3f(0.),-1.);}
 if(w.kind!=5u&&style<.93){
  let drapeC=wDrape(wRnd(seed^(v.key*7u),27u));
  let lace=wSrgb(select(vec3f(.90,.89,.86),vec3f(.88,.85,.78),wRnd(seed,28u)<.35));
  let closedAtNight=wRnd(seed,29u)<.72;
  let laceDrawn=wRnd(seed,30u)<.55;
  let gather=.24+.22*wRnd(seed,31u);
  let span=w.W*.5+.06;
  let shut=select(gather,span*(.86+.14*wRnd(seed,32u)),closedAtNight&&night>wRnd(seed,33u)*.6+.2);
  let shutL=select(shut,gather+(span-gather)*.4*wRnd(seed,34u),wRnd(seed,35u)<.12&&shut<span*.5);
  // 布帘：玻璃后 0.13 m。
  let zd=.13;let sd=ro+rd*(zd/rd.z);
  let inL=sd.x< -span+shutL;let inR=sd.x>span-shut;
  let dropBottom=select(-.18,floorY+.02,w.kind==1u);
  if((inL||inR)&&sd.y>dropBottom){
   let w0=select(shut,shutL,inL);
   let comp=clamp((span*1.9)/max(w0,.05),1.,6.);
   // 按每褶实际覆盖的像素数过滤。收拢的窄褶先消失，整幅布的宽褶保留更久。
   let pitch=.11*2.2/comp;
   let phase=sd.x*6.2832/pitch;
   let fold=.78+.22*cos(phase);
   let resolved=smoothstep(2.,5.,pitch*rd.z/px);
   let broad=.72+.28*cos(phase+.68*sin(sd.x*8.+w.yn));
   let folds=mix(mix(1.,fold,pleat),mix(.72,broad,resolved),detailLoss);
   let inner=select(sd.x-span+shut,-span+shutL-sd.x,inL);
   let hem=smoothstep(.085,.145+px,sd.y-.014*cos(phase)*resolved);
   let seam=smoothstep(.012,.048+px,inner);
   let clothLight=reveal*(.54+.55*w.yn)*(.32+.68*hem)*(.4+.6*seam);
   let trans=.28+.3*wRnd(seed,36u);
   let c=drapeC*(dayL*(.55+.25*folds)+lampC*trans*(.7+.3*folds)*2.2)*folds;
   return WinOut(mix(c*mix(1.,clothLight,detailLoss),daylight,day),false,vec3f(0.),-1.);
  }
  // 蕾丝：玻璃后 0.06 m，半透。
  if(laceDrawn){
   let zl=.06;let sl=ro+rd*(zl/rd.z);
   let lf=mix(1.,.93+.07*cos(sl.x*6.2832/.09+1.7*sin(sl.x*2.3+sl.y*.7)),pleat);
   let laceLit=lace*(dayL*1.25+lampC*.9)*lf;
   col=mix(col,laceLit*mix(1.,reveal*.65,detailLoss),.5-.18*detailLoss);
  }
  return WinOut(mix(col*.86,daylight,day),false,vec3f(0.),-1.);
 }
 return WinOut(mix(col*.86,daylight,day),false,vec3f(0.),-1.);
}
`;
