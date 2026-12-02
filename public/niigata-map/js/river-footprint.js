// A small spatial index of the actual drawn river ribbons, independent of the coarse land-use map.
// Keeps procedural buildings/trees off the water without moving surveyed landmark locations.
export function createRiverFootprint() {
  const cells=new Map(), key=(x,z)=>`${x},${z}`;
  function addLine(points) {
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],r=Math.max(a.radius,b.radius);
      const segment={a,b};
      for(let x=Math.floor(Math.min(a.x,b.x)-r);x<=Math.floor(Math.max(a.x,b.x)+r);x++)
        for(let z=Math.floor(Math.min(a.z,b.z)-r);z<=Math.floor(Math.max(a.z,b.z)+r);z++){
          const k=key(x,z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(segment);
        }
    }
  }
  function contains(x,z,padding=0) {
    const seen=new Set();
    for(let ix=Math.floor(x-padding);ix<=Math.floor(x+padding);ix++)
      for(let iz=Math.floor(z-padding);iz<=Math.floor(z+padding);iz++)
        for(const s of cells.get(key(ix,iz))||[]){
          if(seen.has(s))continue;seen.add(s);
          const dx=s.b.x-s.a.x,dz=s.b.z-s.a.z,lengthSq=dx*dx+dz*dz;
          const t=lengthSq?Math.max(0,Math.min(1,((x-s.a.x)*dx+(z-s.a.z)*dz)/lengthSq)):0;
          const radius=s.a.radius+(s.b.radius-s.a.radius)*t+padding;
          if(Math.hypot(x-s.a.x-t*dx,z-s.a.z-t*dz)<=radius)return true;
        }
    return false;
  }
  return {addLine,contains};
}
