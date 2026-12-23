import { PADDY_BASIN, PADDY_SINK, paddyFloor, FIELD_BURY } from '../field-policy.js';

// Packed floor plus a continuous grass shoulder / wet toe. Use the same
// terrain height, floor and depression policy as the stock field placement.
export const MODEL_FIELD_LAYOUT=Object.freeze({stride:48,position:0,normal:12,paddy:24,snowLift:40,surface:44});
// bury (地面线 12-10, ?snowlook, field-policy.js FIELD_BURY): the snow lies as one sheet over the block, the ridges
// and the block's inner shoulders buried in it a little higher; the outer edge, where the meadow's snow has no
// thickness, keeps its old lift
export function modelFieldGeometry(rows, offsets, ground, sinkOn, bury = false) {
  const vertices=[], indices=[], bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(const i of offsets){
    const [x0,z0,x1,z1,x2,z2,x3,z3]=rows.subarray(i+3,i+11),dry=rows[i+11]===1;
    const width=Math.hypot(x1-x0,z1-z0),height=Math.hypot(x3-x0,z3-z0);
    const nu=Math.max(1,Math.min(4,Math.ceil(width/.12))),nv=Math.max(1,Math.min(4,Math.ceil(height/.12)));
    const flip=(x1-x0)*(z3-z0)-(z1-z0)*(x3-x0)<0;
    const at=(u,v)=>[(x0+(x1-x0)*u)*(1-v)+(x3+(x2-x3)*u)*v,(z0+(z1-z0)*u)*(1-v)+(z3+(z2-z3)*u)*v];
    const sink=sinkOn&&!dry&&rows[i+2]<=PADDY_SINK.plain?PADDY_SINK.depth:0;
    // The rim covers the terrain's inset hole; its toe is inside that hole.
    const shoulder=sink?PADDY_SINK.inset+.0008:.003, toe=shoulder+(sink?sink*PADDY_SINK.slope:.0025);
    const uv=(u,v,m)=>[u+(1-2*u)*Math.min(.23,m/Math.max(width,.001)),v+(1-2*v)*Math.min(.23,m/Math.max(height,.001))];
    let low=Infinity,high=-Infinity;
    for(let j=0;j<=4;j++)for(let k=0;k<=4;k++){
      const y=ground(...at(...uv(k/4,j/4,toe)));low=Math.min(low,y);high=Math.max(high,y);
    }
    const floor=(x,z)=>sink?low+PADDY_BASIN.floor-sink:paddyFloor(ground(x,z),low,dry?0:high-low);
    const put=(u,v,m,y,lift,tag,bank=null)=>{
      const [x,z]=at(...uv(u,v,m)), h=y(x,z), n=vertices.length/12;
      vertices.push(x,h,z,0,1,0,...(bank??[u,v,Math.min(.499,width),Math.min(.499,height)+(dry?.5:0)]),lift,tag);
      bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],h);bounds[2]=Math.min(bounds[2],z);
      bounds[3]=Math.max(bounds[3],x);bounds[4]=Math.max(bounds[4],h+lift);bounds[5]=Math.max(bounds[5],z);
      return n;
    };
    const tri=(a,b,c)=>indices.push(a,flip?c:b,flip?b:c);
    const base=vertices.length/12, snow=.016, sheet=snow*FIELD_BURY.flat, buried=h=>Math.max(0,sheet-h*FIELD_BURY.hump);
    const swell=lift=>bury?sheet+(lift-sheet)*FIELD_BURY.swell:lift;
    for(let j=0;j<=nv;j++)for(let k=0;k<=nu;k++){
      const u=k/nu,v=j/nv;
      put(u,v,toe,floor,swell(snow*(.3+.7*Math.sin(Math.PI*u)*Math.sin(Math.PI*v))),0);
    }
    for(let j=0;j<nv;j++)for(let k=0;k<nu;k++){
      const a=base+j*(nu+1)+k,b=a+1,c=a+nu+1,d=c+1;tri(a,c,b);tri(b,c,d);
    }
    const rim=(x,z)=>sink?ground(x,z)+PADDY_BASIN.floor:floor(x,z)+(dry?PADDY_BASIN.dry:PADDY_BASIN.bank);
    // Round the perimeter in the same order as the quad. The gated long
    // edge keeps its earth track; the other outer shoulders are grass.
    const alongU=width>=height, long=Math.max(width,height),short=Math.min(width,height),twoRows=short>.30;
    const edges=[[nu,t=>[t,0]],[nv,t=>[1,t]],[nu,t=>[1-t,1]],[nv,t=>[0,1-t]]];
    for(let side=0;side<4;side++){
      const [steps,edge]=edges[side], track=alongU?side===0||(twoRows&&side===2):side===3||(twoRows&&side===1);
      const first=vertices.length/12, tag=track?4:2, along=side%2?height:width;
      for(let k=0;k<=steps;k++){
        const t=k/steps,[u,v]=edge(t), atTop=at(...uv(u,v,shoulder)),atToe=at(...uv(u,v,toe));
        const depth=Math.max(.0001,rim(...atTop)-floor(...atToe))/.05, wet=sink?.25:0;
        // Separate top vertices from their slope: aPaddy.z/w carry width on
        // a top and (zero, depth) on a bank face, as in the stock material.
        const top=bury?buried(rim(...atTop)-floor(...atToe)):snow*.3;
        put(u,v,0,rim,snow*.3,tag,[t,0,sink&&!track?1:along,shoulder]);
        put(u,v,shoulder,rim,top,tag+.18,[t,1,sink&&!track?1:along,shoulder]);
        put(u,v,shoulder,rim,top,tag+.18,[wet,0,0,depth]);
        put(u,v,toe,floor,bury?sheet:snow*.3,tag+.99,[wet,1,0,depth]);
      }
      for(let k=0;k<steps;k++)for(const layer of [0,2]){
        const a=first+k*4+layer,b=a+4,c=a+1,d=b+1;tri(a,c,b);tri(b,c,d);
      }
    }
    if(!dry){
      const shift=(x,z)=>floor(x,z)+PADDY_BASIN.bank;
      const across=(u,v)=>alongU?[u,v]:[v,u];
      const strip=(a,b,c,d)=>{
        const lo=Math.min(.23,toe/long),hi=Math.min(.23,toe/short);
        const sample=(u,v,h,tag)=>put(...across(lo+u*(1-2*lo),hi+v*(1-2*hi)),0,h,bury?(h===shift?buried(PADDY_BASIN.bank):sheet):snow*.3,tag,[sink?.25:0,tag>2.9?1:0,0,PADDY_BASIN.bank/.05]);
        // A narrow green crest with a wet clay toe on each face. The ends
        // stay inside the containing paddy, never in the terrain cutout rim.
        const s=vertices.length/12;
        for(const [u,v,r,q] of [[a,b,c,d],[c,d,a,b]])for(const edge of [-1,1]){
          const du=Math.abs(r-u)>.5||Math.abs(r-u)>Math.abs(q-v)?0:Math.min(.12,.003/long)*edge;
          const dv=du===0?Math.min(.12,.003/short)*edge:0;
          if(edge>0)sample(u+du*.32,v+dv*.32,shift,2.07);
          sample(u+du,v+dv,floor,2.97);
          if(edge<0)sample(u+du*.32,v+dv*.32,shift,2.07);
        }
        // Transposing along/across reverses winding.
        if((Math.abs(c-a)>Math.abs(d-b))===alongU){tri(s,s+1,s+4);tri(s+1,s+5,s+4);tri(s+1,s+2,s+5);tri(s+2,s+6,s+5);tri(s+2,s+3,s+6);tri(s+3,s+7,s+6);}
        else{tri(s,s+4,s+1);tri(s+1,s+4,s+5);tri(s+1,s+5,s+2);tri(s+2,s+5,s+6);tri(s+2,s+6,s+3);tri(s+3,s+6,s+7);}
      };
      if(twoRows)strip(0,.5,1,.5);
      const columns=Math.min(6,Math.round(long/.15));
      for(let k=1;k<columns;k++)strip(k/columns,0,k/columns,1);
    }
  }
  return {vertices:Float32Array.from(vertices),indices:Uint32Array.from(indices),bounds,vertexStride:12,vertexLayout:MODEL_FIELD_LAYOUT,layout:'model-paddy'};
}
