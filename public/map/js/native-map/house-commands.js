import { MID_SWAP, FINE_REACH, FINE_SPAN } from '../mid-swap.js';
import { HOUSE_SNOW_KIND } from './house-snow-abi.js';
import { INSTANCE_BYTES } from './abi.js';

// The worker and the synchronous packer put each source's instances together
// inside a prototype range. Enclose the very spheres used by HOUSE_CULL_WGSL,
// not the less conservative bounding box of the original unscaled model.
// (no house stands at twice its plain size: houses.js FINE_MAX)
const FINE_MAX=Math.min(MID_SWAP[1],FINE_REACH*.01*FINE_SPAN[1]*2);
const STRIDE=INSTANCE_BYTES/4;
export function houseCommandBounds(instance,ranges){
  const spheres=new Float32Array(instance.length/STRIDE*4);
  return ranges.map(({visibleBase,count})=>{
    const runs=[];
    for(let i=visibleBase*STRIDE,end=i+count*STRIDE;i<end;){
      const tag=instance[i+18],first=i/STRIDE*4;
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity,limit=-Infinity;
      do{
        const x=instance[i+3],y=instance[i+7],z=instance[i+11],r=instance[i+16];
        const at=i/STRIDE*4;
        spheres[at]=x;spheres[at+1]=y;spheres[at+2]=z;spheres[at+3]=r;
        x0=Math.min(x0,x-r);y0=Math.min(y0,y-r);z0=Math.min(z0,z-r);
        x1=Math.max(x1,x+r);y1=Math.max(y1,y+r);z1=Math.max(z1,z+r);
        limit=Math.max(limit,instance[i+15]);i+=STRIDE;
      }while(i<end&&instance[i+18]===tag);
      runs.push({slot:Math.floor(tag/4),snow:tag%4===HOUSE_SNOW_KIND,limit,x0,y0,z0,x1,y1,z1,
        spheres,first,end:i/STRIDE*4});
    }
    return runs;
  });
}

// WebGPU clip space is -w..w in x/y and 0..w in z. Keep ambiguous
// intersections, including roundoff at the edge of the float32 GPU frustum.
function planes(out,m){
  for(let p=0;p<6;p++){
    const at=p*5;
    for(let j=0;j<4;j++){
      const k=j*4;
      out[at+j]=(p===4?0:m[k+3])+(p%2?-1:1)*m[k+(p>>1)];
    }
    out[at+4]=Math.hypot(out[at],out[at+1],out[at+2]);
  }
}
function possible(box,clip,frame,flags,stockDepth){
  const side=flags[box.slot];
  if(side===0||(!stockDepth&&frame[27]>=box.limit)||(box.snow&&frame[30]===0))return false;
  for(let j=0;j<30;j+=5){
    const a=clip[j],b=clip[j+1],c=clip[j+2];
    if(a*(a<0?box.x0:box.x1)+b*(b<0?box.y0:box.y1)+c*(c<0?box.z0:box.z1)+clip[j+3]<-.001)return false;
  }
  if(!stockDepth&&side>=2){
    // Only the endpoints of the stochastic mid/icon transition are certain.
    const x=frame[16],y=frame[17],z=frame[18];
    if(side!==3){
      const dx=Math.max(0,box.x0-x,x-box.x1),dy=Math.max(0,box.y0-y,y-box.y1),dz=Math.max(0,box.z0-z,z-box.z1);
      if(dx*dx+dy*dy+dz*dz>((side===5?FINE_MAX:MID_SWAP[1])+.001)**2)return false;
    }else{
      const dx=Math.max(x-box.x0,box.x1-x),dy=Math.max(y-box.y0,box.y1-y),dz=Math.max(z-box.z0,box.z1-z);
      if(dx*dx+dy*dy+dz*dz<(MID_SWAP[0]-.001)**2)return false;
    }
  }
  // A tile can straddle a narrow view with no houses inside. Only refine
  // surviving runs, and stop at the first possible instance of the batch.
  const {spheres:s,first,end}=box;
  if(end===first+4)return true;
  next:for(let i=first;i<end;i+=4){
    for(let j=0;j<30;j+=5){
      if(clip[j]*s[i]+clip[j+1]*s[i+1]+clip[j+2]*s[i+2]+clip[j+3]<-s[i+3]*clip[j+4]-.001)continue next;
    }
    return true;
  }
  return false;
}

// A house command contains many instances, often in distant towns. A single
// near outlier is a poor key. Only when recording a colour bundle, estimate
// each batch's mean view depth from its active, on-screen root spheres.
// The estimate is NOT a visibility test. Keep even a command with no estimate.
export function frontHouseCommands(bounds,active,m,flags){
  const keys=new Float64Array(bounds.length),ids=[];
  const sx=Math.ceil(Math.hypot(m[0],m[4],m[8],1)),sy=Math.ceil(Math.hypot(m[1],m[5],m[9],1));
  for(let id=0;id<bounds.length;id++)if(active[id]){
    let total=0,n=0;
    for(const {spheres:s,slot,first,end} of bounds[id]){
      if(!flags[slot])continue;
      for(let i=first;i<end;i+=4){
        const x=s[i],y=s[i+1],z=s[i+2],r=s[i+3];
        const depth=m[3]*x+m[7]*y+m[11]*z+m[15];
        if(depth<=0||Math.abs(m[0]*x+m[4]*y+m[8]*z+m[12])>depth+sx*r||
            Math.abs(m[1]*x+m[5]*y+m[9]*z+m[13])>depth+sy*r)continue;
        total+=depth;n++;
      }
    }
    keys[id]=n?total/n:Infinity;ids.push(id);
  }
  return ids.sort((a,b)=>keys[a]-keys[b]);
}

// A positive result is only permission to submit the original indirect
// command. The GPU still decides the instance count, LOD, and visible list.
export function houseCommandSet(bounds,stockDepth=false){
  const clip=new Float64Array(30),active=new Uint8Array(bounds.length).fill(1);
  return {active,update(frame,flags){
    if(frame&&flags)planes(clip,frame);
    let changed=false;
    for(let i=0;i<bounds.length;i++){
      const runs=bounds[i];let keep=!frame||!flags;
      for(let j=0;!keep&&j<runs.length;j++)keep=possible(runs[j],clip,frame,flags,stockDepth);
      if(active[i]!==+keep){active[i]=+keep;changed=true;}
    }
    return changed;
  }};
}
