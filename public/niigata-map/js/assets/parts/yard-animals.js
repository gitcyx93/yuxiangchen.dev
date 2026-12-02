// Yard animals in metres; the Shiba's pale underside (urajiro), cat's tucked paws,
// and cock's curved sickles carry their silhouettes even without a texture.
import { Critter } from './critter.js';
const sides=[-1,1];
function eyes(s,x,y,z,size,c) {for(const k of sides)s.oval(x,y,k*z,size,size*.94,size*.56,c);}
function ears(s,x,y,z,h,w,c,inside) {
  for(const k of sides){const tip=[x-.018,y+h,k*(z+w*.51)],base=[x+.017,y,k*z];
    const rim=[[x+.016,y,k*(z-w*.58)],tip,[x-.003,y,k*(z+w*.78)],[x-w*.69,y,k*z]];
    s.fan(base,rim,c);s.fan([x-w*.55,y+.017,k*z],rim,c);
    s.fan([x+.009,y+.019,k*z],[[x+.017,y+.012,k*(z-w*.34)],[tip[0]+.004,y+h*.76,k*(z+w*.34)],[x+.004,y+.008,k*(z+w*.46)]],inside);
  }
}
export function shiba(C,r) {
  const s=new Critter(),height=r.range(.985,1.025),white=C.ivory,red=C.ginger;
  s.hull([[-.266,.31,.015,.016],[-.222,.292,.105,.098],[-.13,.294,.135,.115],[.0,.31,.111,.104],[.13,.313,.149,.112],[.22,.34,.108,.077],[.239,.35,.011,.018]],(x,y)=>y<.244?white:red);
  for(const k of sides)for(const front of [false,true]){
    const x=front?.148:-.174,z=k*.071;
    s.oval(x,.237,z,.064,front?.095:.11,.047,red,front?.03:-.27);
    s.cord([[x,.22,z],[x+(front?.012:-.045),.122,z],[x-(front?0:.018),.036,z]],[.043,.031,.021],t=>t<.5?red:white,8);
    s.oval(x+.005,.023,z,.039,.023,.028,white);
  }
  s.joint=2; // thick curled brush: inside the curl is real empty space
  s.cord([[-.21,.366,0],[-.297,.411,-.006],[-.322,.486,0],[-.29,.548,.016],[-.23,.566,.033],[-.181,.529,.044],[-.184,.483,.049],[-.22,.464,.055]],
    [.041,.053,.049,.047,.043,.039,.031,.013],t=>t>.65?white:red,10);
  s.joint=1;s.oval(.167,.389,0,.106,.133,.109,white,.30);
  s.oval(.217,.475*height,0,.132,.118,.125,red,.03);
  for(const k of sides){s.oval(.254,.447,k*.083,.078,.052,.05,white,.16);
    s.oval(.288,.505,k*.089,.023,.014,.017,white,.2);}
  s.oval(.319,.445,0,.084,.046,.068,white);s.oval(.386,.46,0,.026,.021,.038,C.ink);
  ears(s,.188,.542,.067,.103,.068,red,C.chestnut);eyes(s,.294,.498,.093,.014,C.ink);return s;
}
export function cat(C,r) {
  const s=new Critter(),h=r.range(.103,.113),coat=(x,y,z)=>{
    if((x+.12)**2+(z-.078)**2<.012&&y>.09)return C.ginger;
    if((x+.035)**2+(z+.098)**2<.014&&y>.088)return C.ink;
    return C.snow;};
  s.hull([[-.25,.081,.014,.016],[-.216,.096,.078,.094],[-.14,.112,h,.121],[-.06,.116,.105,.121],[.045,.102,.088,.10],[.129,.108,.066,.074],[.161,.115,.012,.016]],coat,18);
  for(const k of sides){s.oval(-.15,.055,k*.089,.098,.049,.054,k>0?C.ginger:C.snow);s.oval(.138,.036,k*.078,.104,.033,.041,C.snow);}
  s.oval(.14,.139,0,.104,.092,.098,C.ivory);s.oval(.128,.193,-.031,.083,.048,.067,C.ginger);
  ears(s,.118,.193,.063,.077,.064,C.ginger,C.salmon);
  for(const k of sides){s.oval(.204,.135,k*.041,.047,.033,.048,C.snow);
    s.cord([[.221,.165,k*.052],[.219,.161,k*.065],[.205,.166,k*.076]],[.003,.004,.002],C.ink,5);}
  s.oval(.247,.15,0,.012,.009,.016,C.salmon);
  s.joint=2;s.cord([[-.183,.087,.066],[-.258,.070,.10],[-.277,.047,.166],[-.239,.043,.235],[-.162,.05,.282],[-.069,.068,.301],[-.015,.097,.327]],
    [.032,.036,.033,.03,.027,.021,.012],t=>t>.81?C.ink:t>.48&&t<.70?C.ivory:C.ginger,9);return s;
}
export function chicken(C,r,cock) {
  const s=new Critter(),b=cock?C.chestnut:C.buff,neck=cock?C.ochre:C.ivory;
  s.hull([[-.198,.257,.016,.012],[-.143,.254,.083,.07],[-.061,.25,.126,.112],[.044,.248,.12,.11],[.117,.263,.092,.08],[.155,.285,.035,.043]],b);
  for(const k of sides){s.oval(-.03,.261,k*.086,.144,.075,.033,cock?C.teal:C.chestnut,.22);
    for(let i=0;i<3;i++)s.oval(-.106+i*.031,.244,k*(.10+i*.004),.067,.016,.012,cock?C.slate:C.buff,.34);}
  for(let i=-2;i<=2;i++){const z=i*.025,L=(1-Math.abs(i)*.105)*(cock?1:.64);
    s.cord([[-.117,.281,z*.45],[-.15-.07*L,.34+.075*L,z],[-.17-.13*L,.34+.125*L,z*1.48],[-.19-.16*L,.31+(cock?.075:.17)*L,z*1.7]],
      [.027,.035,.026,.004],i%2?C.teal:(cock?C.ink:b),7);}
  for(const k of sides){s.joint=k<0?3:4;const z=k*.05,x=k*.015;
    s.cord([[x,.193,z],[x-.007,.103,z],[x+.003,.013,z]],[.031,.012,.009],t=>t<.45?b:C.ochre);
    for(const toe of [-1,0,1])s.cord([[x+.003,.013,z],[x+.065-Math.abs(toe)*.012,.006,z+toe*.029]],[.009,.0025],C.ochre,5);}
  s.joint=1;s.oval(.104,.33,0,.086,.144,.078,neck,-.25);
  const y=(cock?.49:.452)+r.jit(.009);s.oval(.149,y,0,.071,.066,.061,neck);
  s.cord([[.194,y-.004,0],[.224,y-.002,0],[.26,y-.015,0]],[.029,.02,.002],C.ochre,7);
  for(const k of sides)s.oval(.187,y-.048,k*.023,.016,cock?.045:.027,.019,C.comb);
  eyes(s,.18,y+.012,.051,.010,C.ink);
  s.oval(.147,y+.056,0,.047,.025,.015,C.comb);
  for(let i=0;i<4;i++)s.oval(.109+i*.024,y+.067,0,.014,(cock?.044:.023)-i*.002,.011,C.comb,-.18);return s;
}
