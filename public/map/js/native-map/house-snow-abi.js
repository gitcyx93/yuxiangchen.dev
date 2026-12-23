// Snow caps are flat shaded after deformation. Reuse the three normal floats
// for lift and horizontal slide; the vertical drop is constant per prototype.
// Keep the house atlas stride unchanged for both the main thread and worker.
export const HOUSE_SNOW_KIND = 3;

export function snowCapAttributes(geometry) {
  const p=geometry.getAttribute('position'),lift=geometry.getAttribute('aSnowLift'),slide=geometry.getAttribute('aSnowSlide');
  const drop=slide?.itemSize===3?slide.getY(0):0;
  return p?.count && lift?.itemSize===1 && lift.count===p.count && slide?.count===p.count && Number.isFinite(drop) && drop>0
    ? {lift,slide,drop} : null;
}

export function snowVertexRadiusSq(x,y,z,lift,dx,dz,drop) {
  // Conservative for independent cover and slide in [0,1]; cover may lift
  // while the thaw pushes the edges out and drops the slab into the roof.
  const a=Math.abs(x)+Math.abs(dx), b=Math.max(Math.abs(y+lift),Math.abs(y-drop)), c=Math.abs(z)+Math.abs(dz);
  return a*a+b*b+c*c;
}
