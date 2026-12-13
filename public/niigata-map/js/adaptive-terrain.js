// Static simplification of nearly planar patches. The fine lattice is updated
// to the SAME triangles, so placement/raycast heights do not change with zoom.
// Curved ridges/gullies keep their 100–200m vertices; boundaries and holes stay fine.
// A filtered normal/ridge field for quiet overview lighting. Only shading fades;
// the canonical positions stay fixed at every camera distance.
export function terrainMacro(g, dx, dz) {
  const W=g.nx+1,H=g.ny+1,r=Math.max(1,Math.min(12,Math.round(.005/((g.north-g.south)/g.ny))));
  let a=g.h,tmp=new Float32Array(a.length),out=new Float32Array(a.length);
  for(let pass=0;pass<2;pass++){
    for(let y=0;y<H;y++){let sum=0;for(let i=-r;i<=r;i++)sum+=a[y*W+Math.max(0,Math.min(W-1,i))];for(let x=0;x<W;x++){tmp[y*W+x]=sum/(r*2+1);sum+=a[y*W+Math.min(W-1,x+r+1)]-a[y*W+Math.max(0,x-r)];}}
    for(let x=0;x<W;x++){let sum=0;for(let j=-r;j<=r;j++)sum+=tmp[Math.max(0,Math.min(H-1,j))*W+x];for(let y=0;y<H;y++){out[y*W+x]=sum/(r*2+1);sum+=tmp[Math.min(H-1,y+r+1)*W+x]-tmp[Math.max(0,y-r)*W+x];}}
    a=out;
  }
  const data=new Int16Array(a.length*4),R=Math.max(1,Math.round(.02/((g.north-g.south)/g.ny)));
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const k=y*W+x,gx=(a[y*W+Math.min(W-1,x+1)]-a[y*W+Math.max(0,x-1)])/(2*dx),gz=(a[Math.max(0,y-1)*W+x]-a[Math.min(H-1,y+1)*W+x])/(2*dz),len=Math.hypot(gx,1,gz);
    const ridge=a[k]-(a[y*W+Math.max(0,x-R)]+a[y*W+Math.min(W-1,x+R)]+a[Math.max(0,y-R)*W+x]+a[Math.min(H-1,y+R)*W+x])/4;
    data.set([Math.round(-gx/len*32767),Math.round(32767/len),Math.round(-gz/len*32767),Math.round(Math.max(-1,Math.min(1,ridge/8))*32767)],k*4);
  }
  return data;
}

export function adaptiveQuads(g, error = .004) {
  const W=g.nx+1,quads=[];
  const plane=(a,b,c,d,x,y)=>x+y<=1?a+(b-a)*x+(c-a)*y:d+(c-d)*(1-x)+(b-d)*(1-y);
  const visit=(i,j,size)=>{
    if(i+size>g.nx||j+size>g.ny){for(let y=j;y<Math.min(g.ny,j+size);y++)for(let x=i;x<Math.min(g.nx,i+size);x++)visit(x,y,1);return;}
    if(size===1){if(g.coverage[j*g.nx+i])quads.push({i,j,size:1,mask:g.coverage[j*g.nx+i]});return;}
    let accept=i>0&&j>0&&i+size<g.nx&&j+size<g.ny;
    for(let y=j-1;accept&&y<=j+size;y++)for(let x=i-1;x<=i+size;x++)if(g.coverage[y*g.nx+x]!==3){accept=false;break;}
    const a=j*W+i,b=a+size,c=a+size*W,d=c+size;
    for(let y=0;accept&&y<=size;y++)for(let x=0;x<=size;x++)if(Math.abs(g.h[(j+y)*W+i+x]-plane(g.h[a],g.h[b],g.h[c],g.h[d],x/size,y/size))>error){accept=false;break;}
    if(accept)quads.push({i,j,size,mask:3});
    else{const half=size/2;for(let y=0;y<2;y++)for(let x=0;x<2;x++)visit(i+x*half,j+y*half,half);}
  };
  for(let j=0;j<g.ny;j+=4)for(let i=0;i<g.nx;i+=4)visit(i,j,4);
  const fill=(values,stride=1)=>{
    for(const q of [...quads].sort((a,b)=>b.size-a.size)){
      if(q.size===1)continue;const {i,j,size}=q,a=j*W+i,b=a+size,c=a+size*W,d=c+size;
      for(let channel=0;channel<stride;channel++){
        const va=values[a*stride+channel],vb=values[b*stride+channel],vc=values[c*stride+channel],vd=values[d*stride+channel];
        for(let y=0;y<=size;y++)for(let x=0;x<=size;x++)values[((j+y)*W+i+x)*stride+channel]=plane(va,vb,vc,vd,x/size,y/size);
      }
    }
  };
  fill(g.h);
  return {quads,fill};
}
