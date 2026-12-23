import * as THREE from 'three';
import { buildAsset } from '../core/registry.js';
import { mixc, tone } from '../parts/pieces.js';
import { V, C, along, range, strip, ripple, pool, deep } from './valley.js';

// The survey gives the two long sides at matching stations. Continue their
// curvature through each row instead of filling the field's bounding box.
function rice(b, a, c, index, rows, spacing) {
  const {season,far,detail:r}=b, cut=season==='autumn' && index%5<=1;
  const base={spring:pool, summer:mixc(C.riceGreen,C.riceSun,.24), autumn:cut?C.stubble:C.riceGold, winter:C.village.snowShade};
  const color=tone(base[season],.8+.075*(index%5));
  strip(b.turf,a,c,color);
  if(far || cut || season==='winter') return;
  for(let j=1;j<=rows;j++) {
    const path=a.map((v,i)=>along(v,c[i],j/(rows+1)));
    const across=c[Math.floor(c.length/2)].clone().sub(a[Math.floor(a.length/2)]).normalize();
    const raised=path.map(v=>v.clone().addScaledVector(across,.21).add(V(0,.14,0)));
    strip(b.turf,path,raised,tone(color,1.18));
    strip(b.turf,raised,path.map(v=>v.clone().addScaledVector(across,.41)),tone(color,.81));
    for(let i=1;i<path.length;i++) {
      const len=path[i].distanceTo(path[i-1]);
      for(let d=spacing*.5;d<len;d+=spacing) b.hills.push(along(path[i-1],path[i],d/len));
    }
  }
}

export function riceStock(ctx,hills) {
  const stock=buildAsset('paddies',{plantingStock:true},{...ctx,unit:1}).object;
  const mesh=new THREE.InstancedMesh(stock.geometry,stock.material,hills.length);
  const matrix=new THREE.Matrix4(), axis=V(0,1,0), q=new THREE.Quaternion();
  hills.forEach((v,i)=>mesh.setMatrixAt(i,matrix.compose(v,q.setFromAxisAngle(axis,i*2.4),V(3.4,stock.scale.y*(1.4+.22*Math.sin(i)),3.4))));
  mesh.name='弯埂稻行'; mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

// An eight-station strip on the stage when the terrain survey is absent.
function examplePlots() {
  return [-1,0,1].map((i,j)=>{
    const y=3-i*3;
    return {x:17*i,z:0,y,points:Array.from({length:32},(_,k)=>{
      const t=k*Math.PI/16-Math.PI/4, z=17*Math.sin(t);
      return [17*i-7*Math.sign(Math.cos(t))*Math.abs(Math.cos(t))**.5+1.8*Math.cos(z*.18+j),z,y];
    })};
  });
}
export function hoshi(b,stage,fields=examplePlots()) {
  fields.forEach(({x,z,y,points},index)=>{
    const {detail:r,far}=b;
    const rim=points.map(([u,v,h])=>V(u,h,v));
    const inside=rim.map((p,i)=>{
      const k=.11+.042*Math.cos(i*.71+index)+r.jit(.012);
      return V(p.x+k*(x-p.x),y,p.z+.42*k*(z-p.z));
    });
    const closed=line=>[...line,line[0]].filter((_,i)=>!far||i%2===0);
    const crest=inside.map((p,i)=>along(p,rim[i],.5).add(V(0,.32+r.jit(.09),0)));
    if(far) strip(b.turf,closed(rim),closed(crest),C.leaf);
    else {
      strip(b.turf,closed(rim),closed(crest),C.moss);
      strip(b.turf,closed(crest),closed(inside),C.leafPale);
      for(let i=0;i<32;i+=index<5?2:5) b.tuft(crest[i],r.range(.58,1.22));
    }
    if(stage) strip(b.rock,closed(rim),closed(rim.map(v=>V(v.x,0,v.z))),C.water.silt);
    const edge=far?crest:inside;
    const a=range(16,(_,i)=>edge[(28+i)%32]), c=range(16,(_,i)=>edge[28-i]);
    const thin=l=>far?l.filter((_,i)=>i%2===0):l;
    rice(b,thin(a),thin(c),index,index<5?8:5,index<5?1.8:3.6);
  });
}

function koi(b,x,y,z,turn,red) {
  const pose=(u,v,h=0)=>V(x+u*Math.cos(turn)-v*Math.sin(turn),y+h,z+u*Math.sin(turn)+v*Math.cos(turn));
  const white=C.village.snow, vermilion=tone(C.spot.vermilion,1.65);
  const spine=[[-1.25,.13,.22],[-.8,.23,.06],[-.45,.39,0],[.06,.5,0],[.53,.46,0],[.96,.3,.03],[1.12,.05,.04]];
  for(const side of [-1,1]) {
    const edge=spine.map(([u,w,v])=>pose(u,v+side*w));
    strip(b.water,edge,spine.map(([u,,v])=>pose(u,v,.22)),i=>i===5||i===2||red&&i===3?vermilion:white);
    b.water.tri(pose(-1.06,.2),pose(-1.82,.38+side*.55),pose(-1.68,.38),white);
    b.water.tri(pose(.36,.35*side),pose(-.3,.8*side),pose(-.12,.36*side),white);
  }
  ripple(b,x,y-.02,z+1.08,1.9,.37,C.water.ice);
}

export function yamakoshi(b) {
  const {detail:r,far,turf,rock,beam}=b;
  const front=(x,j)=>-23+8.6*j+2.2*Math.sin(x*.14+j*.32)+.0046*x*x;
  for(let j=0;j<5;j++) {
    const y=2.28*(5-j), w=[18,23,25,26,22][j], h=x=>front(x,j), end=x=>front(x,j+1);
    const axis=range(far?10:28,t=>(2*t-1)*w);
    const back=axis.map(x=>V(x,y,h(x))), lip=axis.map(x=>V(x,y,end(x)));
    strip(turf,back,lip,i=>tone(C.leaf,.8+.18*Math.cos(i*.73)));
    const lower=lip.map(v=>V(v.x,y-2.28,v.z+1.03));
    strip(rock,lip,lower,i=>tone(mixc(C.water.silt,C.moss,.44),.86+.15*Math.cos(i*.81+j)));
    if(!far) for(let i=0;i<lip.length;i++) {
      if(i%2) b.tuft(lip[i],r.range(.84,1.4));
      if(i<3||i>25||j===4&&(i===3||i===4||i===12||i>21)) {
        const v=lower[i]; b.stone(v.x+r.jit(.34),v.y+.18,v.z+r.jit(.46),r.range(.78,1.7),r.range(.48,1.51),1.12);
      }
    }
    if(j===0) strip(turf,back,back.map(v=>V(v.x*.88,0,v.z-3.8)),C.village.shrub);
    for(const side of [-1,1]) {
      const x=w*side;
      const line=[V(x,y,h(x)),V(x,y,end(x))];
      const base=line.map((v,i)=>V(x+side*(2.2+.62*Math.cos(j+i)),0,v.z+i));
      strip(turf,line,base,C.moss);
      for(let i=0;i<4;i++) {
        const v=along(base[0],base[1],i*.28);
        b.stone(v.x-.65*side,.3,v.z,1.11,1.6+1.5*r(),1.65,.88);
      }
      for(let i=0;i<6;i++) b.tuft(along(...line,r()),1.6);
    }
    const cuts=[[-16,2],[-21,-7,21],[-23,5,23],[-24,6,24],[-20,-6,20]][j];
    for(let k=1;k<cuts.length;k++) {
      const pond=j===1&&k===2||j===3&&k===1||j===4&&k===2;
      const n=far?8:24;
      const edge=(side)=>range(n,t=>{
        const x=cuts[k-1]+.52+t*(cuts[k]-cuts[k-1]-1.04);
        const mid=(h(x)+end(x))*.5, half=(end(x)-h(x))*.39*Math.sin(Math.PI*t)**.29;
        return V(x,y+.1,mid+side*half);
      });
      const a=edge(-1),c=edge(1);
      for(const [line,side] of [[a,-1],[c,1]]) {
        const bank=line.map(v=>v.clone().add(V(0,.25,side*.4)));
        strip(turf,line,bank,C.leafPale);
        if(!far) {
          strip(turf,bank,bank.map(v=>v.clone().add(V(0,-.36,side*.26))),C.moss);
          for(let i=2;i<n;i+=5) {
            b.tuft(bank[i],r.range(.7,1.54));
            if(pond) { const v=line[i]; b.stone(v.x,v.y,v.z,.68,.28,.45); }
          }
        }
      }
      if(!pond) rice(b,a,c,j*2+k,5,1.2);
      else {
        strip(b.water,a,c,j===3?deep:mixc(pool,deep,.62));
        const fish=j===1?[.17,.43,.59,.78]:j===3?[.31,.46,.68]:[.32,.51];
        if(!far && b.season!=='winter') for(const [i,t] of fish.entries()) {
          const x=cuts[k-1]+t*(cuts[k]-cuts[k-1]);
          koi(b,x,y+.24,(h(x)+end(x))*.5+r.jit(1.1),(i%2?0:Math.PI)+r.jit(.92),i===0);
        }
      }
    }
  }
  for(const x of [-15,-11,15]) b.tree(V(x,11.4,front(x,0)+3.6),x===15?5.4:7.2,x===-11?'keyaki':'sugi');
  const z=front(9,0)+4.1;
  if(far) {
    beam(V(5,12.74,z),V(13,12.74,z),2.75,4.4,C.woodGrey);
    beam(V(4.5,14.32,z),V(13.5,14.32,z),.68,5.3,C.tile);
  } else b.shed=V(9,11.4,z);
}
