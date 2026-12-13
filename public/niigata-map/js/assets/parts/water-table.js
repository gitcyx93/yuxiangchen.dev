// Test fixture only: a topographic cutaway. Sample the supplied ground rather than building
// a second valley. Replace with the terrain asset when composing the full satoyama scene.
import * as T from 'three';
import { assetMaterial } from '../core/look.js';
import { mix, tone } from './water-bed.js';
export function topographicTile(ctx,x0,z0,x1,z1){
  const W=x1-x0,D=z1-z0,n=Math.ceil(W/.43),m=Math.ceil(D/.43),g=new T.PlaneGeometry(W,D,n,m).rotateX(-Math.PI/2),a=g.attributes.position,c=[];
  const meadow=new T.Color(ctx.look.colors.grass[ctx.season]).toArray(),C=ctx.look.albedo;
  for(let i=0;i<a.count;i++){
    const x=a.getX(i)+(x0+x1)/2,z=a.getZ(i)+(z0+z1)/2,y=ctx.heightAt(x,z)-.035;
    a.setXYZ(i,x,y,z);const grain=Math.sin(x*.7+Math.sin(z*.8))*Math.cos(z*.35)+.5*Math.sin(x*1.8-z*1.3);
    c.push(...tone(mix(meadow,C.soilPacked,.22),.91+grain*.055));
  }
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.computeVertexNormals();const mat=assetMaterial(ctx,{albedo:true});
  const land=new T.Mesh(g,mat);land.name='里山高程切片';land.receiveShadow=true;
  const rim=[...Array.from({length:n+1},(_,i)=>i),...Array.from({length:m},(_,i)=>(i+1)*(n+1)+n),...Array.from({length:n},(_,i)=>m*(n+1)+n-i-1),...Array.from({length:m},(_,i)=>(m-1-i)*(n+1))];
  const p=[],col=[];for(let i=1;i<rim.length;i++){const b=rim[i-1],e=rim[i];for(const [j,top] of [[b,1],[b,0],[e,1],[e,1],[b,0],[e,0]]){p.push(a.getX(j),top?a.getY(j):.02,a.getZ(j));col.push(...(top?C.soilPacked:C.water.silt));}}
  const side=new T.BufferGeometry();side.setAttribute('position',new T.Float32BufferAttribute(p,3));side.setAttribute('color',new T.Float32BufferAttribute(col,3));side.computeVertexNormals();const sk=new T.Mesh(side,assetMaterial(ctx,{albedo:true,side:T.DoubleSide,snowHold:0}));land.add(sk);return land;
}
