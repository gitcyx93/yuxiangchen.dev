import * as THREE from 'three';

// Several hills seen together. Take actual ribbons from the current paddies stock, not a separate
// green/yellow palette or a camera-facing card. Each wider stroke carries the roots, shoulders and
// tips of leaves facing that way. At a few pixels tall their light sides and dark roots still resolve.
export function riceSpray(stock, season) {
  // The low autumn panicles reach much farther sideways than green leaves. A remote stroke
  // already stands for several plants; don't enlarge that reach again or turn it into a gold mat.
  const reach=season==='autumn'?.91:1.45, sunlit=season==='autumn'?.71:1;
  const { position:p, color:c, normal:n }=stock.attributes, dirs=new Array(5);
  const mid=i=>new THREE.Vector3((p.getX(i)+p.getX(i+1))*.5,p.getY(i),(p.getZ(i)+p.getZ(i+1))*.5);
  for(let first=0;first<p.count;) {
    let end=first+2;
    while(end<p.count && p.getY(end)>1e-6)end+=2; // paired rows of one indexed blade, root to tip
    const a=mid(first), tip=mid(end-2), d=tip.clone().sub(a);
    const bucket=Math.floor((Math.atan2(d.z,d.x)/(2*Math.PI)+1)*dirs.length)%dirs.length;
    if(!dirs[bucket]||dirs[bucket].reach<d.lengthSq())dirs[bucket]={first,end,reach:d.lengthSq()};
    first=end;
  }
  const pos=[], nor=[], col=[], sway=[], indices=[];
  for(const {first,end} of dirs.filter(Boolean)) {
    const root=mid(first), k=first+2*Math.floor((end-first)/4), shoulder=mid(k), tip=mid(end-2);
    const side=new THREE.Vector3(p.getX(first+1)-p.getX(first),0,p.getZ(first+1)-p.getZ(first)).normalize();
    // The footprint represents a 2×2 group, not a single near ribbon. Thin the foot so it doesn't
    // make a continuous bright band across the water; keep the coloured tip above the summer water.
    const height=Math.max(shoulder.y,tip.y), width=.083*Math.min(1,height/.44), base=pos.length/3;
    function vertex(at, offset, colourRow, shade) {
      pos.push(at.x*reach+offset*side.x,at.y,at.z*reach+offset*side.z); sway.push(at.y);
      shade*=sunlit;
      nor.push(n.getX(colourRow),n.getY(colourRow),n.getZ(colourRow));
      col.push(c.getX(colourRow)*shade,c.getY(colourRow)*shade,c.getZ(colourRow)*shade);
    }
    vertex(root,0,first,.38); vertex(shoulder,-width,k,.38); vertex(shoulder,width,k,1.14); vertex(tip,0,end-2,1.38);
    indices.push(base,base+1,base+2,base+2,base+1,base+3);
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);
  for(const [key,values,size] of [['position',pos,3],['normal',nor,3],['color',col,3],['aSway',sway,1]]) g.setAttribute(key,new THREE.Float32BufferAttribute(values,size));
  return g;
}

// The coarse entries are in reverse near-rank order. Never draw a spray on top of its full hill.
export function sprayCount(indices,nearCount) {
  let lo=0,hi=indices.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(indices[mid]>=nearCount)lo=mid+1;else hi=mid;}
  return lo;
}
