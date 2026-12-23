// A perch on the actual tree-round skeleton, in its local coordinates (not a point on the leaf cards).
export function branchSeat(tree) {
  const a=tree.geometry.attributes.position;let best=-Infinity,seat=[0,0,0];
  for(let i=0;i<a.count;i++) {const x=a.getX(i),y=a.getY(i),z=a.getZ(i),score=.72*y+.82*z+.34*x;
    if(score>best){best=score;seat=[x,y,z];}}
  return seat;
}
