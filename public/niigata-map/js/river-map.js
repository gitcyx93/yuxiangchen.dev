// One schematic water footprint for ground shading and scenery clearance.
// Existing 1 km water cells guide the route; gaps are inferred, not surveyed river geometry.
export function traceRiver(grid, guide, project) {
  const rows=grid.rows.length,cols=Math.max(...grid.rows.map(r=>r.length));
  const origin=project(grid.west,grid.north),corner=project(grid.west+grid.cellLon,grid.north-grid.cellLat);
  const dx=corner[0]-origin[0],dz=corner[1]-origin[1];
  const cell=p=>[Math.max(0,Math.min(cols-1,Math.floor((p.x-origin[0])/dx))),Math.max(0,Math.min(rows-1,Math.floor((p.z-origin[1])/dz)))];
  const position=(c,r)=>({x:origin[0]+(c+.5)*dx,z:origin[1]+(r+.5)*dz});
  const distance=p=>{
    let best=Infinity;
    for(let i=1;i<guide.length;i++){
      const a=guide[i-1],b=guide[i],vx=b.x-a.x,vz=b.z-a.z,l=vx*vx+vz*vz;
      const t=l?Math.max(0,Math.min(1,((p.x-a.x)*vx+(p.z-a.z)*vz)/l)):0;
      best=Math.min(best,Math.hypot(p.x-a.x-t*vx,p.z-a.z-t*vz));
    }
    return best;
  };
  const [sc,sr]=cell(guide[0]),[ec,er]=cell(guide.at(-1)),start=sr*cols+sc,end=er*cols+ec;
  const costs=new Float64Array(cols*rows).fill(Infinity),previous=new Int32Array(cols*rows).fill(-1),heap=[];
  function push(id,cost){let i=heap.length;heap.push({id,cost});while(i){const p=(i-1)>>1;if(heap[p].cost<=cost)break;heap[i]=heap[p];i=p;}heap[i]={id,cost};}
  function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1].cost<heap[c].cost)c++;if(heap[c].cost>=last.cost)break;heap[i]=heap[c];i=c;}heap[i]=last;}return first;}
  const routeDistance=new Float32Array(cols*rows).fill(-1);
  costs[start]=0;push(start,0);
  while(heap.length){
    const {id,cost}=pop();if(cost!==costs[id])continue;if(id===end)break;
    const r=Math.floor(id/cols),c=id%cols;
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
      if(!dr&&!dc)continue;const nr=r+dr,nc=c+dc;if(nr<0||nr>=rows||nc<0||nc>=cols)continue;
      const next=nr*cols+nc;let d=routeDistance[next];if(d<0)d=routeDistance[next]=distance(position(nc,nr));
      if(d>1.8)continue;
      const kind=grid.rows[nr][nc]||'.';
      const step=Math.hypot(dc*dx,dr*dz)*((kind==='w'?.18:kind==='.'?4:kind==='f'?1.6:1)+d*d*1.4);
      if(cost+step<costs[next]){costs[next]=cost+step;previous[next]=id;push(next,cost+step);}
    }
  }
  if(!Number.isFinite(costs[end]))return guide;
  const path=[];for(let id=end;id!==-1;id=previous[id])path.push(position(id%cols,Math.floor(id/cols)));
  path.reverse();path[0]=guide[0];path[path.length-1]=guide.at(-1);
  // Keep turns inside their source cells instead of a cubic curve overshooting banks.
  return path.map((p,i)=>i===0||i===path.length-1?p:{x:(path[i-1].x+p.x*2+path[i+1].x)/4,z:(path[i-1].z+p.z*2+path[i+1].z)/4});
}

export function createRiverField(lines,grid,project,scale=4) {
  const cols=Math.max(...grid.rows.map(r=>r.length)),rows=grid.rows.length;
  const width=cols*scale,height=rows*scale,[x0,z0]=project(grid.west,grid.north);
  const [x1,z1]=project(grid.west+cols*grid.cellLon,grid.north-rows*grid.cellLat);
  const sx=(x1-x0)/width,sz=(z1-z0)/height,data=new Float32Array(width*height*4);
  // RG = downstream distance and unsigned bank distance; BA = downstream direction.
  // Unsigned distance prevents interpolation from inventing a channel at a -distance/+sentinel boundary.
  for(let i=1;i<data.length;i+=4)data[i]=32;
  const best=new Float32Array(width*height).fill(Infinity);
  for(const line of lines){
    let along=0;
    for(let j=1;j<line.length;j++){
      const a=line[j-1],b=line[j],vx=b.x-a.x,vz=b.z-a.z,len=Math.hypot(vx,vz);if(len<1e-6)continue;
      const reach=Math.max(1.5,Math.max(a.radius,b.radius)*5);
      const minC=Math.max(0,Math.floor((Math.min(a.x,b.x)-reach-x0)/sx)),maxC=Math.min(width-1,Math.ceil((Math.max(a.x,b.x)+reach-x0)/sx));
      const minR=Math.max(0,Math.floor((Math.min(a.z,b.z)-reach-z0)/sz)),maxR=Math.min(height-1,Math.ceil((Math.max(a.z,b.z)+reach-z0)/sz));
      for(let r=minR;r<=maxR;r++)for(let c=minC;c<=maxC;c++){
        const px=x0+(c+.5)*sx-a.x,pz=z0+(r+.5)*sz-a.z,t=Math.max(0,Math.min(1,(px*vx+pz*vz)/(len*len)));
        const dist=Math.hypot(px-t*vx,pz-t*vz),radius=a.radius+(b.radius-a.radius)*t;
        const index=(height-1-r)*width+c;if(dist>reach||dist>=best[index])continue;best[index]=dist;
        const k=index*4;
        data[k]=along+t*len;data[k+1]=dist/radius;data[k+2]=vx/len;data[k+3]=vz/len;
      }
      along+=len;
    }
  }
  return {data,width,height,bounds:[x0,z0,x1-x0,z1-z0]};
}

// Classify a connected source-water body as a whole, so a river's wide backwaters
// do not turn lake-green just because they lie outside the narrow inferred centerline.
export function classifyRiverWater(grid,lines,project){
  const width=Math.max(...grid.rows.map(r=>r.length)),height=grid.rows.length,data=new Uint8Array(width*height),seen=new Set();
  const touches=(c,r)=>{
    const [x,z]=project(grid.west+(c+.5)*grid.cellLon,grid.north-(r+.5)*grid.cellLat);
    for(const line of lines)for(let j=1;j<line.length;j++){
      const a=line[j-1],b=line[j],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
      const t=l?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l)):0;
      if(Math.hypot(x-a.x-t*dx,z-a.z-t*dz)<.45+Math.max(a.radius,b.radius))return true;
    }
    return false;
  };
  for(let r=0;r<height;r++)for(let c=0;c<width;c++){
    const start=r*width+c;if(grid.rows[r][c]!=='w'||seen.has(start))continue;
    const queue=[start];seen.add(start);let river=false;
    for(let i=0;i<queue.length;i++){
      const id=queue[i],rr=Math.floor(id/width),cc=id%width;river ||= touches(cc,rr);
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
        const nr=rr+dr,nc=cc+dc,next=nr*width+nc;
        if(nr>=0&&nr<height&&nc>=0&&nc<width&&grid.rows[nr][nc]==='w'&&!seen.has(next)){seen.add(next);queue.push(next);}
      }
    }
    if(river)for(const id of queue)data[(height-1-Math.floor(id/width))*width+id%width]=255;
  }
  return {data,width,height};
}

// Conservative source-mask clearance; padding also keeps geometry away from softened banks.
const waterSamplers=new WeakMap();
function makeWaterSampler(grid,project){
  const [x0,z0]=project(grid.west,grid.north),[x1,z1]=project(grid.west+grid.cellLon,grid.north-grid.cellLat);
  function sample(px,pz){
    const c=(px-x0)/(x1-x0)-.5,r=(pz-z0)/(z1-z0)-.5,ic=Math.floor(c),ir=Math.floor(r),fx=c-ic,fz=r-ir;
    const w=(dc,dr)=>grid.rows[ir+dr]?.[ic+dc]==='w'?1:0;
    return (w(0,0)*(1-fx)+w(1,0)*fx)*(1-fz)+(w(0,1)*(1-fx)+w(1,1)*fx)*fz;
  }
  return (x,z,p)=>sample(x,z)>.35 || (p>0 && (
    sample(x+p,z)>.35||sample(x-p,z)>.35||sample(x,z+p)>.35||sample(x,z-p)>.35||
    sample(x+p,z+p)>.35||sample(x-p,z+p)>.35||sample(x+p,z-p)>.35||sample(x-p,z-p)>.35));
}
export function landWaterAt(grid,project,x,z,padding=0){
  let cached=waterSamplers.get(grid);
  if(!cached||cached.project!==project){cached={project,sample:makeWaterSampler(grid,project)};waterSamplers.set(grid,cached);}
  return cached.sample(x,z,padding);
}
