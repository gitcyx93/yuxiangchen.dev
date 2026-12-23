// Final ground reservations. The reusable forest bake predates the actual village
// lots, city replacements and farm tracks. Check those on this launch, not in the bake.
import { HOUSE_FOOTPRINTS } from './house-footprints.js';

const cell = .25, key = (i,j) => i + 8192*j;
const edge = .003; // trunk clearance beyond the eaves or drainage channel
export function rootPlan() {
  const grid = new Map();
  const counts = { buildings:0, lanes:0 };
  function add(kind, x,z,c,s,w,d) {
    const dx=Math.abs(c)*w+Math.abs(s)*d, dz=Math.abs(c)*d+Math.abs(s)*w;
    const box={kind,x,z,c,s,w,d};
    for(let j=Math.floor((z-dz)/cell);j<=Math.floor((z+dz)/cell);j++)
      for(let i=Math.floor((x-dx)/cell);i<=Math.floor((x+dx)/cell);i++) {
        const k=key(i,j);
        if(!grid.has(k)) grid.set(k,[]);
        grid.get(k).push(box);
      }
  }
  function house(h, scale=1) {
    const f=HOUSE_FOOTPRINTS[h.type];
    if(!f || ['trees','plot','pocket','garden','grove','parking'].includes(h.type)) return;
    const k=(h.s||1)*scale, a=h.a||0;
    add('house',h.x,h.z,Math.cos(a),Math.sin(a),f.halfWidth*k+edge,f.halfDepth*k+edge);
    counts.buildings++;
  }
  function path(points,halfWidth) {
    const r=halfWidth+edge;
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(!len)continue;
      add('lane',(a.x+b.x)/2,(a.z+b.z)/2,dx/len,-dz/len,len/2+r,r);
      counts.lanes++;
    }
  }
  function conflict(x,z) {
    const list=grid.get(key(Math.floor(x/cell),Math.floor(z/cell)));
    if(!list)return null;
    for(const b of list) {
      const u=x-b.x, v=z-b.z;
      if(Math.abs(u*b.c-v*b.s)<=b.w && Math.abs(u*b.s+v*b.c)<=b.d)return b.kind;
    }
    return null;
  }
  return {house,path,conflict,counts};
}
export const treeGround=rootPlan();

// A number of the plot templates put a trunk just inside the eaves envelope.
// Move it to the closest free strip on that same lot, normal to the facade
// first, then along the sides. No random retry, never discard a whole row.
export function yardSlot(x,z,turn,free) {
  const c=Math.cos(turn),s=Math.sin(turn);
  if(free(x,z))return [x,z];
  for(const r of [.009,.016,.024,.035,.049,.063]){
    for(const [i,j] of [[0,-1],[-1,0],[1,0],[0,1],[-.7,-.7],[.7,-.7],[-.7,.7],[.7,.7]]){
      const u=Math.fround(x+(i*c+j*s)*r), v=Math.fround(z+(j*c-i*s)*r);
      if(free(u,v))return [u,v];
    }
  }
  return null;
}

// Trees proposed before the roads and yards have all been registered are accepted
// only at forest assembly. World coordinates, not a second renderer or an old mesh.
const roadside=[];
export function requestTree(x,y,z,size,kind,tone) {
  roadside.push({x,y,z,size,kind,tone,band:.18,nrm:{y:1},yard:true,planted:true});
}
export function takeRoadsideTrees(){return roadside.splice(0);}
