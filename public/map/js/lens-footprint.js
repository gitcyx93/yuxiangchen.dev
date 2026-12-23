// Invert fast-map-post's circle of confusion at a little *less* than .65 px.
// z is positive view depth, not distance along the ray. On either side of
// the sharp band the radius is monotone, so only the two ends matter.
export function sharpFootprint(camera,focus,band,aperture,height,sea,clearForeground){
  if(!camera?.isPerspectiveCamera||camera.isArrayCamera||camera.reversedDepth||
     !(focus>0&&aperture>0&&height>0)||!sea?.visible||!sea.material?.depthWrite||
     !sea.material.visible||!sea.layers.test(camera.layers)||!sea.geometry?.parameters||
     sea.scale.x!==1||sea.scale.z!==1||Math.abs(sea.quaternion.w)!==1)return false;
  const m=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
  if(!(p[0]>0&&p[5]>0)||p[8]||p[9]||p[1]||p[4])return false;
  const ratio=.6/(aperture*3.4*.017*height);
  const front=focus*band[0]/(1+ratio),back=ratio>=1?Infinity:focus*band[1]/(1-ratio);
  const {width, height:depth}=sea.geometry.parameters;
  const x=m[12],y=m[13],z=m[14],drop=y-sea.position.y;
  if(!(drop>0&&width>0&&depth>0))return false;
  let x0=x,x1=x,z0=z,z1=z,floor=y;
  // Every ray has to hit the board's depth-writing water quad before the
  // far blur begins. A grazing angle, sky or the board edge stays on MRT.
  for(let i=-1;i<=1;i+=2)for(let j=-1;j<=1;j+=2){
    const u=i/p[0],v=j/p[5];
    const dx=u*m[0]+v*m[4]-m[8],dy=u*m[1]+v*m[5]-m[9],dz=u*m[2]+v*m[6]-m[10];
    const hit=-drop/dy;
    if(!(hit>camera.near&&hit<Math.min(camera.far,back)-.01&&
         Math.abs(x+hit*dx-sea.position.x)<width*.5-.01&&Math.abs(z+hit*dz-sea.position.z)<depth*.5-.01))return false;
    x0=Math.min(x0,x+front*dx);x1=Math.max(x1,x+front*dx);
    z0=Math.min(z0,z+front*dz);z1=Math.max(z1,z+front*dz);floor=Math.min(floor,y+front*dy);
  }
  return front<camera.near||clearForeground(x0,x1,z0,z1,floor);
}

// Visit the vertices of every terrain cell touching the foreground cone,
// including overlapping fine grids. Interpolation cannot exceed the highest
// corner. Reserve headroom for the ground dressing; independent objects
// above it still get a real per-pixel depth test and gather in the composite.
export function belowLens(grids,west,east,south,north,limit){
  if(!(limit>0&&grids.length))return false;
  for(const g of grids){
    if(g.west>east||g.east<west||g.south>north||g.north<south)continue;
    const dx=g.nx/(g.east-g.west),dz=g.ny/(g.north-g.south);
    const i0=Math.max(0,Math.floor((west-g.west)*dx)),i1=Math.min(g.nx,Math.ceil((east-g.west)*dx));
    const j0=Math.max(0,Math.floor((south-g.south)*dz)),j1=Math.min(g.ny,Math.ceil((north-g.south)*dz));
    for(let j=j0;j<=j1;j++){
      const row=j*(g.nx+1);
      for(let i=i0;i<=i1;i++)if(!(g.h[row+i]<limit))return false;
    }
  }
  return true;
}
