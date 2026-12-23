// Own cut-paper twig silhouettes. Coordinates are local to one short shoot, not world texture data.
import * as THREE from 'three';

export const leafType = { fan:0, serrate:1, willow:2, plum:3, konara:4, kunugi:5, wax:6, small:7 };
let sheet;
export function satoyamaLeaves() {
  if (sheet) return sheet;
  const side=128, tiles=Object.keys(leafType).length, width=side*tiles, data=new Uint8Array(width*side*4);
  for(const [name,id] of Object.entries(leafType)) {
    const blades=[];
    const pairs = name==='fan' ? 2 : name==='willow' ? 5 : name==='small' ? 4 : 3;
    for(let k=0;k<pairs;k++) for(const sign of [-1,1]) {
      const a=sign*(name==='fan' ? .92-k*.25 : 1.08-k*.08), len=(name==='fan' ? .89 : .94)-.07*k;
      blades.push([0,-.90+k*(1.22/pairs)+(sign>0?.06:0),Math.sin(a),Math.cos(a),len]);
    }
    blades.push([0,.34,0,1,.61]);
    for(let j=0;j<side;j++) for(let i=0;i<side;i++) {
      const x=(i+.5)/side*2-1, y=(j+.5)/side*2-1;
      let on=Math.abs(x)<.019 && y>-.93 && y<.54;
      for(const [bx,by,dx,dy,len] of blades) {
        const s=((x-bx)*dx+(y-by)*dy)/len, t=Math.abs((x-bx)*dy-(y-by)*dx)/len;
        if(s<=0 || s>=1) continue;
        if(name==='fan') {
          // A long petiole and an opening fan with a cleft, scalloped outer lip.
          const theta=Math.atan2(t,s-.12), radius=Math.hypot(t,s-.12);
          on ||= t<.014 || (s>.35 && theta<.64 && radius<.84-.13*Math.exp(-theta*theta/.010)+.018*Math.sin(theta*52));
        } else {
          const breadth=({serrate:.175,willow:.084,plum:.26,konara:.235,kunugi:.145,wax:.29,small:.215})[name];
          const widest=name==='konara' ? s**1.35 : s;
          const teeth=name==='wax' ? 1 : name==='konara' ? .9+.10*Math.cos(s*33) : .89+.11*((s*13)%1);
          on ||= t<breadth*Math.sin(Math.PI*widest)**(name==='plum' ? .72 : .85)*teeth;
        }
        if(on) break;
      }
      if(on) data.fill(255,4*(j*width+id*side+i),4*(j*width+id*side+i+1));
    }
  }
  const texture=new THREE.DataTexture(data,width,side);texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true; texture.minFilter=THREE.LinearMipmapLinearFilter; texture.needsUpdate=true;
  return sheet={tiles,texture};
}
