// Static simplification of nearly planar patches. The fine lattice is updated
// to the SAME triangles, so placement/raycast heights do not change with zoom.
// Curved ridges/gullies keep their 100–200m vertices; boundaries and holes stay fine.
// A filtered normal/ridge field for quiet overview lighting.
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

// The far colour pass folds fine triangles onto the b–c diagonal of a 2×2 patch.
// Keep the original geometry for placement, shadows, and every near view.
export function overviewSurface(g, position) {
  const {nx, ny, coverage, h, normal, cav} = g, w = nx+1;
  const target = new Float32Array(position.length), shape = new Int16Array(h.length*4);
  const set = (k,t) => {
    for (let c=0;c<3;c++) {
      target[3*k+c] = position[3*t+c];
      shape[4*k+c] = Math.round(32767*normal[3*t+c]);
    }
    shape[4*k+3] = Math.round(32767*Math.min(1,Math.max(-1,cav[t]/8)));
  };
  // Preserve the low plain and sharp folds. At the end of the fade .026 is
  // about .72 CSS pixels of height above or below the coarser edge.
  const move = (k,d) => {
    if (h[k]>=.20 && Math.abs(h[k]-(h[k+d]+h[k-d])*.5)<=.026) set(k,k+d);
  };
  for (let k=0;k<h.length;k++) set(k,k);
  // Move edge midpoints along their own edge (+x or -row). Never cross a
  // partial cell, the perimeter, or the rim around a finer inset grid.
  for (let j=1;j<ny;j++) for (let i=1+(j&1);i<nx;i+=2) {
    const c=j*nx+i;
    if (coverage[c]===3 && coverage[c-1]===3 && coverage[c-nx]===3 && coverage[c-nx-1]===3) move(j*w+i,i&1?1:-w);
  }
  // A centre may follow only when all four edges fold too. Otherwise the
  // triangles at a retained midpoint could turn into a vertical sliver.
  const slidesX = k => target[3*k]!==position[3*k];
  const slidesZ = k => target[3*k+2]!==position[3*k+2];
  for (let j=1;j<ny;j+=2) for (let i=1;i<nx;i+=2) {
    const k=j*w+i;
    if (slidesX(k-w) && slidesX(k+w) && slidesZ(k-1) && slidesZ(k+1)) move(k,1-w);
  }
  return {target, shape};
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
