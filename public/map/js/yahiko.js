// Site-specific geometry only. The map's renderer is chosen by ART.model, not the location.
export const SHRINE = [138.82602, 37.70671]; // data/spots.json, local +z points down the approach
export const YAHIKO_VIEWS = { near: [138.835,37.705,2.8], mid: [138.855,37.712,8], far: [138.93,37.785,27] };

function ramp(a,b,x) {
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

// Work on the common height field *before* selecting triangles. No second sheet over the road:
// the two outbuildings once stood on independently levelled pads with a .43 step between them.
export function approachLevel(x,z) {
  const descent = ramp(.34,.73,z);
  const shoulder = ramp(.055,.213,Math.abs(x));
  const forecourt = ramp(.285,.585,z);
  return .122 - .078 * (descent + (forecourt-descent) * shoulder);
}

export function shapeYahiko(g,project) {
  if (!['Yahiko','Mainland'].includes(g.name)) return;
  const {west,east,south,north,nx,ny,h}=g,W=nx+1;
  const [sx,sz]=project(...SHRINE),[x0,z0]=project(west,south),[x1,z1]=project(east,north);
  const dx=(x1-x0)/nx,dz=(z1-z0)/ny;
  const col=x=>Math.round((sx+x-x0)/dx),row=z=>Math.round((sz+z-z0)/dz);
  // Compact separable binomial smoothing on the exaggerated mountain only. Leave the coastline,
  // mapped plain and the outer collar of the fine grid untouched. Same lattice on its parent.
  const l=Math.max(4,col(-1.65)),r=Math.min(nx-4,col(1.4));
  const lo=Math.max(4,row(2.42)),hi=Math.min(ny-4,row(-4.45));
  if(l>r||lo>hi)return;
  // The bake elided the original parking bay at plate height (28 empty cells).
  // A raised approach also needs those faces for the road, tree roots and sun shadows.
  // Never fill the parent's hole: it belongs to this child, not a second copy of the land.
  if(g.name==='Yahiko' && g.coverage){
    for(let j=lo;j<=hi;j++)for(let i=l;i<=r;i++){
      const x=x0+(i+.5)*dx-sx,z=z0+(j+.5)*dz-sz;
      if(x>.35&&x<.75&&z>.42&&z<.69)g.coverage[j*nx+i]=3;
    }
  }
  const weights=[1,8,28,56,70,56,28,8,1],stride=r-l+1,rows=new Float32Array((hi-lo+9)*stride);
  for(let j=lo-4;j<=hi+4;j++)for(let i=l;i<=r;i++){
    let sum=0;for(let n=-4;n<=4;n++)sum+=weights[n+4]*h[j*W+i+n];
    rows[(j-lo+4)*stride+i-l]=sum/256;
  }
  for(let j=lo;j<=hi;j++)for(let i=l;i<=r;i++){
    const k=j*W+i,x=x0+i*dx-sx,z=z0+j*dz-sz;
    // Stop at the real paddy edge. The eastern parking bay is a small lobe below the station.
    const east=.395+.34*ramp(.31,.51,z);
    const pad=(1-ramp(-.03,.165,x-east))*(1-ramp(.73,1.06,-x)) *
      (1-ramp(.765,.855,z))*ramp(-1.12,-.39,z);
    let mean=0;for(let n=0;n<9;n++)mean+=weights[n]*rows[(j-lo+n)*stride+i-l];
    const w=ramp(.03,.13,h[k])*(1-ramp(.24,.52,x))*(1-ramp(1.05,1.48,Math.abs(x)))*(1-ramp(1.05,1.55,z)) * ramp(-4.32,-3.9,z);
    let ridge=h[k]+(mean/256-h[k])*.94*w;
    // The southern spur is a narrow ridge between a coastal road and a river.
    // Taper the exaggerated summit towards both banks without lifting the shore
    // or putting a second mesh under the road. Work on the same DEM for roots.
    const spur=ramp(.35,.99,z)*(1-ramp(1.94,2.35,z))*ramp(-1.64,-1.32,x)*(1-ramp(-.62,-.25,x));
    if(spur>0 && h[k]>.012){
      const gentle=.035+.265*Math.tanh(Math.max(0,mean/256-.035)/.33);
      ridge+=(gentle-ridge)*spur*ramp(.012,.12,h[k]);
    }
    const apron=approachLevel(x,z);
    h[k]=ridge+(apron-ridge)*pad;
  }
}
