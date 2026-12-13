// Snow-country farm buildings, street facade to +z. Separate construction, not
// recolours of the farmhouses: hip cladding, a public covered street, an open tool bay.
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { at,tone,mixc } from '../parts/pieces.js';
import { Joinery,F,gable } from '../parts/joinery.js';
import { minkaParts } from '../parts/minka.js';
import { hipRoof } from '../parts/hip-roof.js';
import { implementsRack,strawBundles,snowFence,tiller } from '../props/farmyard.js';

const pi=Math.PI, turn=at(F,0,0,0,pi);
const finish=(J,ctx)=>{const g=J.finish();g.scale.setScalar(ctx.unit);return g;};
defineAsset({name:'minka-totan',label:'铁皮覆茅农家',params:{paint:{label:'屋面（红／蓝／褐）',min:0,max:2,step:1,value:0}},budget:{triangles:26000},build({paint},ctx){
  const r=rng(ctx.seed),J=new Joinery(ctx),C=J.C,K=minkaParts(C),a=5.6,b=2.85,h=2.65;
  K.foundation(J.cut,F,a,b,r,.12);
  K.walls(J,turn,a,b,h,r,(s,i)=>s===0?(i===1?'door':i<4?'shoji':{kind:'wall',window:true}):s===1?'boards':{kind:'wall',window:i===1},{low:1.1});
  const metal=[C.totanRed,C.totanBlue,C.totanBrown][Math.round(paint)];
  hipRoof(J,F,r,{a:a+.93,b:b+.86,eave:h+.32,rise:3.92,inset:2.78,base:metal});
  // A shallow glazed lean-to and an entry stoop below the heavy eaves.
  K.engawa(J,turn,-a+2.0,a-.8,b,h-.24,r,-1,1.08);
  for(const s of [-1,1]) {const m=at(F,s*(a+.04),0,.02,s*pi/2);J.box(at(m,0,1.55,0),1.08,.7,.07,C.glass);
    for(let i=-2;i<=2;i++)J.box(at(m,i*.22,1.55,.05),.035,.74,.04,C.woodPale);}
  if(ctx.season==='winter') {for(const x of [-3.8,-1,1.8])snowFence(J,at(F,x,0,-b-.48,pi),r);snowFence(J,at(F,-3.85,0,b+1.44),r);}
  return finish(J,ctx);
}});

function machiya(J,K,F0,r,i) {
  const C=J.C,a=2.57,b=3.55,h=2.84,upper=1.42+[.12,.43,0][i%3], e=h+upper+.14;
  K.foundation(J.cut,F0,a,b,r,.12);
  const front=(s,k)=>s===1?(k===i%3?{kind:'door',cloth:i%2?C.totanBrown:C.cloth}:k===1?'glass':'shoji'):s===0?'boards':'wall';
  K.walls(J,F0,a,b,h,r,front,{ken:1.76,low:.82});
  const upperF=at(F0,0,h+.04,0),plaster=i%2?C.plaster:C.plasterWhite;
  K.walls(J,upperF,a,b,upper,r,(s,k)=>s===1?{kind:'wall',window:true}:s===0?'boards':{kind:'wall',window:k===1},{ken:1.82,low:.36,plaster});
  // Deep, finely spaced projecting timber grilles (de-goshi) distinguish each frontage.
  const left=(i%2?1:-1)*1.51;
  J.box(at(F0,left,1.34,b+.14),1.36,1.7,.23,C.dark);
  for(let k=0;k<15;k++)J.box(at(F0,left-.63+.09*k,1.34+r.jit(.007),b+.28),.031,1.69,.056,tone(C.woodPale,r.range(.41,.7)));
  for(const y of [.51,1.07,2.17])J.box(at(F0,left,y,b+.29),1.42,.065,.08,C.wood);
  const roof=at(F0,0,0,0,pi/2),rise=1.31+r.range(0,.18);
  for(const s of [-1,1])gable(J,at(F0,0,0,s*b,s<0?pi:0),a,e-.04,rise,r);
  K.rafters(J,roof,b+.43,2.698,e,rise,a,r);
  K.tiledRoof(J,roof,b+.43,2.698,e,rise,r,{color:i%2?mixc(C.tile,C.tileWarm,.42):C.tile});
}
function arcade(J,r,n) {
  const C=J.C, pitch=5.4,L=n*pitch,postZ=5.56,inside=3.46,outer=5.92,ang=.23,mid=(inside+outer)/2;
  // One continuous clearance, no end walls or partitions at the property lines.
  J.box(at(F,0,.055,(inside+outer)/2),L,.13,outer-inside,C.soilPacked);
  for(let k=0;k<=n*2;k++) {const x=-L/2+pitch*k/2,z=postZ+r.jit(.025);
    J.cut.box(at(F,x,.13,z,r.jit(.065)),.32,.26,.34,tone(C.stone,r.range(.8,1.14)));
    J.box(at(F,x,1.31,z,0,0,r.jit(.005)),.155,2.22,.16,tone(C.wood,r.range(.82,1.26)));
    J.box(at(F,x,2.4,z),.3,.13,.25,C.woodPale);
    if(k<n*2) J.box(at(F,x+pitch/4,2.46,z),pitch/2+.02,.19,.16,C.wood);
  }
  for(let i=0;i<n;i++) {const x0=(i-n/2)*pitch, col=i%2?C.tileWarm:C.slate;
    const strips=12;
    for(let k=0;k<strips;k++){const x=x0+(k+.5)*pitch/strips, m=at(F,x,2.83+r.jit(.006),mid,0,ang);
      J.box(m,pitch/strips+.004,.08,(outer-inside)/Math.cos(ang),tone(col,r.range(.87,1.13)));
      J.box(at(m,-pitch/strips/2,.052,0),.026,.054,(outer-inside)/Math.cos(ang),tone(col,1.19));
      if(k%2===0)J.box(at(m,0,-.115,0),.09,.14,(outer-inside+.09)/Math.cos(ang),tone(C.woodPale,.72));
    }
    J.box(at(F,x0+pitch/2,2.48,outer-.01),pitch-.02,.17,.09,tone(C.wood,r.range(.8,1.2)));
    // Small box lantern hung *inside* the continuous eave, not in the path of travel.
    const m=at(F,x0+pitch*.33,2.15,4.15); J.part('oval',m,.28,.44,.28,i%2?C.paper:mixc(C.paper,C.red,.55));
    for(const y of [-.185,.185])J.box(at(m,0,y,0),.17,.056,.17,C.wood);
  }
}
defineAsset({name:'gangi-row',label:'雁木町屋街',params:{houses:{label:'相连的町屋',min:2,max:4,step:1,value:3}},budget:{triangles:92000},build({houses},ctx){
  const r=rng(ctx.seed),J=new Joinery(ctx),K=minkaParts(J.C),n=Math.round(houses);
  for(let i=0;i<n;i++)machiya(J,K,at(F,(i-(n-1)/2)*5.4,0,0),r,i);
  arcade(J,r,n); return finish(J,ctx);
}});

defineAsset({name:'work-barn',label:'开敞农具房',budget:{triangles:19000},build(_,ctx){
  const r=rng(ctx.seed),J=new Joinery(ctx,0),roof=new Joinery(ctx),C=J.C,K=minkaParts(C),a=3.62,b=2.37,h=2.71,rise=1.53;
  // Separate padstones leave the front threshold low enough to roll out the tiller.
  for(const x of [-a,0,a])for(const z of [-b,b])J.cut.box(at(F,x,.08,z,r.jit(.1)),.34,.22,.37,C.stone);
  // Packed earth and three board walls. Do not run the usual minka sill across
  // the open side: the wheels need to cross that opening, not climb a beam.
  J.box(at(F,0,-.025,0),2*a+.09,.15,2*b+.18,tone(C.soilPacked,.87));
  const sides=[[at(F,0,0,-b,pi),2*a,2],[at(F,-a,0,0,-pi/2),2*b,2],[at(F,a,0,0,pi/2),2*b,2]];
  for(const [m,len,n] of sides){
    J.box(at(m,0,h/2,-.041),len,h,.042,tone(C.wood,.82));
    for(let j=0;j<n;j++)K.bay(J,at(m,-len/2+(j+.5)*len/n,0,0),len/n-.08,h,'boards',r);
    for(let j=0;j<=n;j++)J.box(at(m,-len/2+j*len/n,h/2,0),.15,h,.15,tone(C.wood,r.range(.88,1.15)));
    J.box(at(m,0,h+.045,0),len+.12,.18,.17,C.wood);
  }
  J.box(at(F,0,h/2,b),.17,h,.17,tone(C.wood,1.11));
  J.box(at(F,0,h+.045,b),2*a+.16,.19,.17,C.wood);
  for(const s of [-1,1])gable(J,at(F,s*a,0,0,s*pi/2),b,h+.09,rise,r);
  K.rafters(J,F,a+.5,b+.63,h+.11,rise,b,r);K.boardRoof(roof,F,a+.5,b+.63,h+.11,rise,r);
  // Transverse tie beams, braces and a half loft for dry straw at the closed end.
  for(const x of [-a,0,a]) {J.box(at(F,x,h-.12,0),.13,.2,2*b,C.woodPale);
    for(const s of [-1,1])J.line(F,[x,2.04,s*b],[x,h-.19,s*(b-.58)],.11,.1,C.wood);}
  for(let k=0;k<13;k++)J.box(at(F,-a+.16+k*.228,1.38+r.jit(.008),-.86),.22,.1,2.48,tone(C.woodPale,r.range(.52,.8)));
  for(const x of [-3.18,-1.1])J.box(at(F,x,.7,.27),.13,1.4,.13,C.wood);
  for(const x of [-2.84,-1.62])strawBundles(J,at(F,x,1.44,-.47),r,4);
  strawBundles(J,at(F,-2.56,.06,1.33),r,4); implementsRack(J,at(F,-.95,.08,1.56,-.12),r);
  tiller(J,at(F,1.65,.07,1.75,.6),r);
  const group=finish(J,ctx);group.add(roof.finish());return group;
}});
