// An original, periodic mineral wash. Broad lichen islands, flecks and occasional thin
// quartz lenses share one mipmapped tile, sampled in the asset's metres, not screen pixels.
import * as THREE from 'three';
import { assetMaterial, seasonColor } from '../core/look.js';
let tile;
function mineralWash() {
  if(tile) return tile;
  const n=128, pixels=new Uint8Array(n*n*4), wave=Math.sin;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
    const x=i/n*Math.PI*2,y=j/n*Math.PI*2, bend=wave(2*x-y)+.56*wave(x+3*y);
    const broad=(wave(2*x+.9*bend)+wave(2*y-x+bend)+.55*wave(5*x+4*y+bend))/2.55;
    const speck=(wave(25*x+11*y+3*bend)*wave(9*x-28*y)+.5*wave(45*x+34*y))/1.5;
    const seam=Math.abs(wave(x+3*y+.39*bend));
    pixels.set([128+112*broad,128+117*speck,255*Math.max(0,1-seam/.075)*Math.max(0,broad+.32),255],(j*n+i)*4);
  }
  tile=new THREE.DataTexture(pixels,n,n);tile.wrapS=tile.wrapT=THREE.RepeatWrapping;tile.generateMipmaps=true;
  tile.minFilter=THREE.LinearMipmapLinearFilter;tile.magFilter=THREE.LinearFilter;tile.needsUpdate=true;return tile;
}

export function stoneSurface(ctx) {
  const m=assetMaterial(ctx,{roughness:.91,albedo:true});m.vertexColors=false;
  const base=m.onBeforeCompile.bind(m);
  m.customProgramCacheKey=()=>'fractured-stone-v1';
  m.onBeforeCompile=(s,renderer)=>{
    base(s,renderer);
    s.uniforms.uMineralWash={value:mineralWash()};s.uniforms.uStoneMoss={value:new THREE.Color(seasonColor(ctx.look.colors.moss,ctx.season))};
    const vary='varying vec3 vStoneP,vStoneLocal,vWornN; varying vec2 vStoneWeather; varying float vGap,vBreadth;';
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>\n${vary}\nattribute vec3 wornNormal,gapAxis; attribute float edgeGap; attribute vec2 stoneWeather;`)
      .replace('#include <defaultnormal_vertex>',`#include <defaultnormal_vertex>
        mat3 basis=mat3(instanceMatrix); vec3 dims=vec3(length(basis[0]),length(basis[1]),length(basis[2]));
        vWornN=normalize(normalMatrix*basis*(wornNormal/(dims*dims)));
        vUpN=inverseTransformDirection(transformedNormal,viewMatrix);
        vStoneP=(instanceMatrix*vec4(position,1.)).xyz; vStoneLocal=position;
        vGap=edgeGap*length(dims*gapAxis); vBreadth=max(dims.x,dims.z); vStoneWeather=stoneWeather;`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\n${vary}\nuniform sampler2D uMineralWash; uniform vec3 uStoneMoss;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 up=normalize(vUpN); vec3 wt=abs(up); wt=wt*wt; wt/=max(.0001,wt.x+wt.y+wt.z);
        vec3 p=vStoneP*.72;
        vec3 wash=texture2D(uMineralWash,p.zy).rgb*wt.x+texture2D(uMineralWash,p.xz).rgb*wt.y+texture2D(uMineralWash,p.xy).rgb*wt.z;
        float detail=smoothstep(22.,34.,1./max(.0001,length(fwidth(vStoneLocal))));
        float bevel=(1.-smoothstep(0.,min(.15,.13*vBreadth)*(.76+.40*wash.r),vGap))*detail;
        float wet=vStoneWeather.y;
        diffuseColor.rgb*=(.89+.17*wash.r+.084*(wash.g-.5)*detail+.23*wash.b*detail)*(1.-.35*wet)*(1.+.075*bevel);
        float growth=wash.r*.67+wash.g*.13+.35*up.y+.16*vStoneLocal.y;
        float moss=smoothstep(1.-vStoneWeather.x*.64,1.12-vStoneWeather.x*.64,growth)*min(1.,vStoneWeather.x*3.);
        diffuseColor.rgb=mix(diffuseColor.rgb,uStoneMoss*(.78+.36*wash.g),moss*.94);`)
      .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>\nnormal=normalize(mix(normal,normalize(vWornN),bevel));`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.22*wet;');
  };return m;
}
