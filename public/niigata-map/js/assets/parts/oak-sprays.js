// Distant oak foliage is still open foliage: sample actual near anchors, replacing several twigs
// by one cut-paper spray. The distant drawing has neither solid lobes nor a hidden hull.
import * as THREE from 'three';
import { LeafCrowns } from './crown.js';
let sheet;
function clumpSheet() {
  if(sheet)return sheet;
  const side=128, tiles=3, width=side*tiles, bytes=new Uint8Array(width*side*4);
  for(let k=0;k<tiles;k++){
    const blades=[];
    for(let j=0;j<23;j++){
      const a=j*2.4+k*.75, h=Math.sqrt((j+.35)/23), sway=a+.85*Math.sin(j+k*2);
      blades.push([.58*h*Math.cos(a),.59*h*Math.sin(a),Math.cos(sway),Math.sin(sway),.22+.10*Math.sin(j*4.5+k)**2,.10+.045*Math.cos(j*.62)**2]);
    }
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const px=(x+.5)/side*2-1,py=(y+.5)/side*2-1;
      if(!blades.some(([cx,cy,co,si,rx,ry])=>{
        const dx=px-cx,dy=py-cy,along=(dx*co+dy*si)/rx, across=(-dx*si+dy*co)/ry;
        return Math.abs(along)<1 && Math.abs(across)<(1-along*along)*(.89+.11*Math.cos(15*along));
      }))continue;
      const i=4*(y*width+k*side+x);bytes.fill(255,i,i+4);
    }
  }
  const texture=new THREE.DataTexture(bytes,width,side);texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.needsUpdate=true;
  return sheet={texture,tiles};
}
export function clusteredSprays(near) {
  const far=new LeafCrowns(clumpSheet()),f=near.fields, p=new THREE.Vector3(),n=p.clone(),face=p.clone();
  for(let i=0,j=0;i<near.indices.length/6;i+=7,j++){
    const off=i*12,w=i*16,colour=f.color.slice(off,off+3),len=Math.abs(f.wing[w+1])*3.35;
    far.card(p.fromArray(f.position,off),n.fromArray(f.normal,off),face.fromArray(f.leafFace,off),colour,1,j%3,len*.93,len,f.wing[w+2],f.wing[w+3],f.branch[i*8+1]);
  }return far;
}
