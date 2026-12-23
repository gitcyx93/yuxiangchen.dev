// A distance field for wheel wear. The same survey drives the soil colour, cut into the
// height field, and grass mask. Fade wheels out along the last metre, never join them in a U.
export function surveyLanes(lines) {
  return lines.flatMap(points=>{
    let station=0;
    const run=points.slice(1).map(([x,z],i)=>{
      const [ax,az]=points[i],dx=x-ax,dz=z-az,len=Math.hypot(dx,dz),s=station;station+=len;
      return {ax,az,dx,dz,len,s,inv:1/(len*len||1),xmin:Math.min(x,ax)-3,xmax:Math.max(x,ax)+3,zmin:Math.min(z,az)-3,zmax:Math.max(z,az)+3};
    });
    return run.map(seg=>({...seg,total:station}));
  });
}
export function sampleLane(x,z,segments) {
  let d2=9, end=0;
  for(const s of segments) {
    if(x<s.xmin||x>s.xmax||z<s.zmin||z>s.zmax)continue;
    const px=x-s.ax,pz=z-s.az,t=Math.min(1,Math.max(0,(px*s.dx+pz*s.dz)*s.inv));
    const d=(px-s.dx*t)**2+(pz-s.dz*t)**2;
    if(d<d2){d2=d;const station=s.s+t*s.len;end=Math.min(1,station/1.6,(s.total-station)/1.6);}
  }
  return {distance:Math.sqrt(d2),strength:end*end*(3-2*end)};
}
