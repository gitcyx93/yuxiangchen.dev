// A removable inspection basin for koi on the flat stage. Not the satoyama's real pond.
// Vertex rings carry the stones' worn lip down into a continuous shaded bottom.
import * as THREE from 'three';
import { assetMaterial, paddyWaterMaterial } from '../core/look.js';
import { place } from './soft.js';
export const WATERLINE=.34;
export function gardenPool(ctx,r) {
  const C=ctx.look.albedo,n=48,pos=[],colors=[],indices=[],rim=[];
  for(let j=0;j<n;j++){const a=j*2*Math.PI/n,warp=1+.035*Math.sin(3*a)+.023*Math.sin(7*a+.7);
    rim.push([2.15*Math.cos(a)*warp,1.53*Math.sin(a)*warp]);}
  // Inside faces slope up; fish swim below a single transparent, non-depth-writing skin.
  for(const [i,[k,y,c]] of [[.001,.024,C.fauna.poolBed],[.61,.026,C.fauna.poolBed],[.87,.15,C.fauna.poolShelf],[1,.40,C.stone],[1.13,.005,C.soilWorn]].entries())
    for(let j=0;j<n;j++) {const [x,z]=rim[j];pos.push(k*x,y,k*z);colors.push(...c);
      if(i){const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;indices.push(a,b,a+n,b,b+n,a+n);}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  const group=new THREE.Group(),bed=new THREE.Mesh(g,assetMaterial(ctx,{albedo:true,side:THREE.DoubleSide}));bed.receiveShadow=true;group.add(bed);
  const rockGeo=new THREE.IcosahedronGeometry(1,0), tint=[];for(let i=0;i<rockGeo.attributes.position.count;i++)tint.push(...C.stone);
  rockGeo.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));const rocks=new THREE.InstancedMesh(rockGeo,assetMaterial(ctx,{albedo:true,flat:true}),n);
  rim.forEach(([x,z],i)=>{const [xx,zz]=rim[(i+1)%n],m=place(x,.33+r.jit(.035),z,Math.atan2(z-zz,xx-x),r.jit(.2),r.jit(.12));m.scale(new THREE.Vector3(r.range(.16,.21),r.range(.09,.14),r.range(.13,.18)));rocks.setMatrixAt(i,m);rocks.setColorAt(i,new THREE.Color().setScalar(r.range(.7,1.18)));});
  rocks.castShadow=rocks.receiveShadow=true;group.add(rocks);
  const wg=new THREE.BufferGeometry(),wp=[0,WATERLINE,0],wi=[];for(const [i,[x,z]] of rim.entries()){wp.push(.98*x,WATERLINE,.98*z);wi.push(0,(i+1)%n+1,i+1);}
  wg.setAttribute('position',new THREE.Float32BufferAttribute(wp,3));wg.setIndex(wi);wg.computeVertexNormals();
  const water=paddyWaterMaterial(ctx);water.transparent=true;water.opacity=.38;water.depthWrite=false;
  // Broken, near-horizontal reflections make the inspection surface legible over a dark fish.
  const base=water.onBeforeCompile.bind(water);
  water.onBeforeCompile=(s,renderer)=>{base(s,renderer);s.uniforms.poolTime=ctx.wind.time;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 poolAt;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\npoolAt=position.xz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 poolAt; uniform float poolTime;')
      .replace('#include <opaque_fragment>',`float band=poolAt.y*35.+2.2*sin(poolAt.x*3.7+poolTime*.57)+poolTime*.8;
      float glint=smoothstep(.86,.99,sin(band))*smoothstep(.38,.92,sin(poolAt.x*6.8-poolAt.y*8.+poolTime*.39));
      outgoingLight=mix(outgoingLight,uSky,.32*glint);diffuseColor.a+=.18*glint;
      #include <opaque_fragment>`);};water.customProgramCacheKey=()=>'koi-inspection-pool';
  const skin=new THREE.Mesh(wg,water);skin.renderOrder=1;skin.receiveShadow=true;group.add(skin);return group;
}
