// Analytic poses, no tick functions. Local phase and tempo belong to the individual,
// not its world position: moving a group into the map doesn't restart it in unison.
import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
import { place } from './soft.js';

const orbit = (rx,rz) => `vec2 path=vec2(${rx},${rz});
  turnY(p,n,vec3(0.),atan(-path.y*cos(a),-path.x*sin(a)));
  p.xz += path*vec2(cos(a),sin(a));`;
const poses = {
  chicken: `float cycle=t/4.8, u=fract(cycle), walk=smoothstep(.02,.44,u), a=(floor(cycle)+walk)*1.25;
    float stride=sin(walk*12.566)*sin(3.14159*walk);
    float feed=smoothstep(.51,.57,u)*(1.-smoothstep(.89,.97,u))*(.74+.26*cos(38.*u));
    if(aJoint>=3.) turnZ(p,n,vec3(0.,.22,0.),(aJoint==3.?1.:-1.)*.37*stride);
    else { if(aJoint==1.) turnZ(p,n,vec3(.10,.31,0.),-.89*feed);
      turnZ(p,n,vec3(0.,.25,0.),-.79*feed+.035*stride); }
    ${orbit('.46','.34')}`,
  cat: `if(aJoint==2.) {float w=smoothstep(.05,.35,p.z);turnY(p,n,vec3(-.19,.10,.07),w*.34*sin(t*1.7));p.y+=w*.024*(1.+sin(t*1.7));}`,
  shiba: `if(aJoint==1.)turnY(p,n,vec3(.16,.39,0.),.22*sin(.72*t));
    if(aJoint==2.)turnY(p,n,vec3(-.22,.39,0.),.36*sin(5.*t)*(.5+.5*sin(.7*t)));`,
  koi: `float w=1.-smoothstep(-.34,.16,p.x);turnY(p,n,vec3(.11,.0,0.),.34*w*sin(5.6*t+7.*p.x));
    float a=t*.49; ${orbit('.86','.58')} p.y+=.018*sin(a*2.);`,
  butterfly: `if(aJoint!=0.)turnX(p,n,vec3(0.),sign(p.z)*(-.67-.61*sin(34.*t)));
    float a=t*1.35; ${orbit('.26','.19')} p.y+=.09*sin(2.*a)+.032*cos(5.*a);`,
  dragonfly: `if(aJoint!=0.)turnX(p,n,vec3(0.),sign(p.z)*.20*sin(46.*t));
    float a=t*1.3+.65*sin(t*1.3); ${orbit('.48','.18')} p.y+=.048*sin(2.*a);`,
  sparrow: `float u=fract(t/3.7), hop=smoothstep(.72,.81,u)*(1.-smoothstep(.81,.91,u));
    p.y+=.075*hop; p.x+=.075*hop;
    if(aJoint==1.)turnY(p,n,vec3(.027,.099,0.),.52*sin(2.*t));`,
  crow: `if(aJoint==1.)turnY(p,n,vec3(.087,.205,0.),.45*sin(t*.7));`,
};
const rotations = `attribute float aJoint; attribute vec2 aRhythm; uniform float faunaTime;
mat2 spin(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void turnX(inout vec3 p,inout vec3 n,vec3 at,float a){mat2 m=spin(a);p.yz=at.yz+m*(p.yz-at.yz);n.yz=m*n.yz;}
void turnY(inout vec3 p,inout vec3 n,vec3 at,float a){mat2 m=spin(-a);p.xz=at.xz+m*(p.xz-at.xz);n.xz=m*n.xz;}
void turnZ(inout vec3 p,inout vec3 n,vec3 at,float a){mat2 m=spin(a);p.xy=at.xy+m*(p.xy-at.xy);n.xy=m*n.xy;}`;

function install(mat,kind,ctx,depth) {
  const base=mat.onBeforeCompile.bind(mat), key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-fauna-'+kind;
  mat.onBeforeCompile=(s,renderer)=>{
    base(s,renderer); s.uniforms.faunaTime=ctx.wind.time;
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>\n${rotations}
      void pose(inout vec3 p,inout vec3 n){float t=faunaTime*aRhythm.y+aRhythm.x; ${poses[kind]} }`);
    if(depth) s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec3 dummy=vec3(0.);pose(transformed,dummy);');
    else s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvec3 posed=position;pose(posed,objectNormal);')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=posed;');
  };
}

// One geometry and one shaded draw per paint/form, however many flight paths use it.
export function brood(shape,kind,rows,ctx,r,margin) {
  const geo=shape.geometry(), mat=assetMaterial(ctx,{albedo:true,snowHold:0,roughness:kind==='koi'?.52:.89,side:THREE.DoubleSide});
  geo.scale(r.range(.978,1.022),r.range(.982,1.018),r.range(.98,1.02));
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
  install(mat,kind,ctx,false);install(depth,kind,ctx,true);
  mat.userData.contactCaster=false; // a static foot mask would stay behind a walking animal
  mat.addEventListener('dispose',()=>depth.dispose());
  const mesh=new THREE.InstancedMesh(geo,mat,rows.length), rhythms=[];
  for(const [i,[x,y,z,yaw,size]] of rows.entries()) {
    const m=place(x,y,z,yaw);m.scale(new THREE.Vector3(size,size,size));mesh.setMatrixAt(i,m);
    rhythms.push(r.range(0,19),r.range(.86,1.16));
  }
  geo.setAttribute('aRhythm',new THREE.InstancedBufferAttribute(new Float32Array(rhythms),2));
  // Geometry bounds include the entire shader path BEFORE Three places each instance.
  geo.computeBoundingBox();geo.boundingBox.expandByScalar(margin);geo.computeBoundingSphere();geo.boundingSphere.radius+=margin;
  mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.castShadow=mesh.receiveShadow=true;mesh.customDepthMaterial=depth;
  mesh.name=kind;return mesh;
}
