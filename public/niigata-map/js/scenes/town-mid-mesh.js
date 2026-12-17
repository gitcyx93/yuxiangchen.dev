import { middleNodes, boardNodes } from '../town-material-nodes.js';
// The middle town's opaque shell. A recorder consumes the same builders as the detailed town: repetitions of
// cladding and roofing become a surface, with metric coordinates for the seam pattern. Large attachments stay solid.
import * as THREE from 'three';
import { CITY_STUFF, CityRecorder } from '../city-pieces.js';
import { STUFF, PIECE_KINDS, ROLE, TILE, roofTileNormalSamples } from '../piece-kit.js';
import { lotRuns } from './town-lot-lod.js';
import { buildHouse } from '../piece-build.js';
import { formSpecs } from '../piece-types.js';
import { PIECE_NOISE_GLSL, PIECE_WEATHER_GLSL } from '../piece-material.js';

const I = new THREE.Matrix4(), M = new THREE.Matrix4(), M3 = new THREE.Matrix3();
const V = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color();
const base = new Map(), box = new THREE.BoxGeometry();
const get = kind => { if (['prism', 'wedge', 'cut'].includes(kind) && PIECE_KINDS[kind]) {
  if (!base.has(kind)) base.set(kind, PIECE_KINDS[kind].make());
  return base.get(kind);
} return box; };
const SKIN = { none: 0, seam: 1, board: 2, tiles: 3, tileRoof: 4, course: 5 };
const tileLUT = roofTileNormalSamples().map(([x,y])=>`vec2(${x.toFixed(7)},${y.toFixed(7)})`).join(',');

export class MiddleShell {
  constructor() { this.pos=[]; this.norm=[]; this.rgb=[]; this.uv=[]; this.skin=[]; this.indices=[]; this.hidden=0; this.course=[]; this.palette=[]; }
  vertex(x,y,z,nx,ny,nz,m,c,u,v,kind,glow=0,course=[0,0]) {
    V.set(x,y,z).applyMatrix4(m); N.set(nx,ny,nz).applyNormalMatrix(M3);
    this.pos.push(V.x,V.y,V.z); this.norm.push(N.x,N.y,N.z); this.rgb.push(c.r,c.g,c.b);
    this.uv.push(u,v); this.skin.push(kind,glow); this.course.push(...course);
  }
  tileCourse(f, {tiles,zc,y,pitch}) {
    // Same course range, order and seeded colors as layTiles. Keep the first course/ornamental eave separate.
    const left=tiles[0].x0, right=tiles.at(-1).x1, count=tiles.length, at=this.pos.length/3;
    if (!(right>left)) return;
    const param=[this.palette.length/4,count], color=new THREE.Color(0xffffff), cos=Math.cos(pitch), sin=Math.sin(pitch);
    for (const {col} of tiles) this.palette.push(col.r,col.g,col.b,1);
    M3.getNormalMatrix(f);
    for (const [x,z] of [[left,-.5],[right,-.5],[right,.5],[left,.5]]) {
      const offset=z*TILE.l;
      this.vertex(x,y-offset*sin,zc+offset*cos,0,cos,sin,f,color,(x-left)/(right-left),z+.5,SKIN.course,0,param);
    }
    this.indices.push(at,at+2,at+1,at,at+3,at+2);
  }
  wall(f, x0,x1,y0,y1,z,color,kind) {
    if (!(x1>x0 && y1>y0)) return;
    const m=f || I, at=this.pos.length/3, c=C.set(color);
    M3.getNormalMatrix(m);
    for (const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]) this.vertex(x,y,z,0,0,1,m,c,x,y,kind);
    this.indices.push(at,at+1,at+2,at,at+2,at+3);
  }
  cladding(f,x0,x1,y0,y1,z,color,kind,open=[]) {
    const skin = SKIN[kind] || SKIN.none, edges = [...new Set([y0,y1,...open.flatMap(o=>[o.y0,o.y1]).filter(y=>y>y0 && y<y1)])].sort((a,b)=>a-b);
    for (let i=1;i<edges.length;i++) {
      const a=edges[i-1], b=edges[i], y=(a+b)*.5;
      const cut=open.filter(o=>o.y0<y && o.y1>y && o.x1>x0 && o.x0<x1).sort((p,q)=>p.x0-q.x0);
      let x=x0;
      for (const o of cut) { this.wall(f,x,Math.min(x1,o.x0),a,b,z,color,skin); x=Math.max(x,o.x1); }
      this.wall(f,x,x1,a,b,z,color,skin);
    }
  }
  roof(f,range,z0,L,color,kind,breaks=[],underside=true) {
    const m=f || I, zs=[z0,...breaks.filter(z=>z>z0 && z<L),L], c=C.set(color);
    M3.getNormalMatrix(m);
    for(let j=1;j<zs.length;j++) {
      const a=zs[j-1], b=zs[j], [x0,x1]=range(a), [x2,x3]=range(b), at=this.pos.length/3;
      for (const [x,z] of [[x0,a],[x1,a],[x3,b],[x2,b]]) this.vertex(x,.029,z,0,1,0,m,c,x,z,SKIN[kind]);
      if(x1-x0>.0001) this.indices.push(at,at+2,at+1);
      if(x3-x2>.0001) this.indices.push(at,at+3,at+2);
      // The original soffit is still drawn when just the tile courses are replaced.
      if (underside) {
        for (const [x,z] of [[x0,a],[x1,a],[x3,b],[x2,b]]) this.vertex(x,-.022,z,0,-1,0,m,c,x,z,0);
        if(x1-x0>.0001) this.indices.push(at+4,at+5,at+6);
        if(x3-x2>.0001) this.indices.push(at+4,at+6,at+7);
      }
    }
  }
  add(stuff,f,pos,size,color,rot,opt={}) {
    if (this.hidden || stuff==='proxy' || stuff==='snow' || stuff==='glassT' || opt.tier==='near') return;
    const spec=CITY_STUFF[stuff] || STUFF[stuff];
    if (spec?.glow || spec?.snow) return; // retain the original emissive and snow instances at both distances
    const [x,y,z]=size.map(Math.abs), dims=[x,y,z].sort((a,b)=>a-b);
    // Thin, sub-10 cm profile trim is painted by cladding/roof; keep taller posts and silhouettes.
    if(dims[2]<.12 || (dims[1]<.09 && dims[2]<.48)) return;
    E.set(rot?.[0] || 0,rot?.[1] || 0,rot?.[2] || 0,'YXZ');
    M.compose(V.fromArray(pos),Q.setFromEuler(E),N.set(x,y,z)); if(f) M.premultiply(f);
    const c=C.set(color), g=get(spec?.kind), p=g.getAttribute('position'), n=g.getAttribute('normal'), at=this.pos.length/3;
    M3.getNormalMatrix(M);
    const skin=stuff==='sheet' ? SKIN.seam : stuff==='board' ? SKIN.board : stuff==='rsheet' && opt.role===ROLE.roof ? SKIN.seam : SKIN.none;
    for(let i=0;i<p.count;i++) {
      const nx=n.getX(i), ny=n.getY(i), nz=n.getZ(i), px=p.getX(i),py=p.getY(i),pz=p.getZ(i);
      this.vertex(px,py,pz,nx,ny,nz,M,c,Math.abs(nx)>.5 ? pz*z : px*x,Math.abs(ny)>.5 ? pz*z : py*y,skin);
    }
    const ix=g.index;
    for(let i=0;i<(ix?.count ?? p.count);i++) this.indices.push(at+(ix ? ix.getX(i) : i));
  }
}

// Capture the very same roof planes as buildHouse. Keep its exact facade (especially the openings),
// eave tiles, trim, ridge, snow and lighting. Only repeated tile courses are replaced.
const traditional = new Map();
export function traditionalRoof(h) {
  const key = `${h.type}:${h.form}:${h.tone}:${h.metal}`;
  if (!traditional.has(key)) {
    const shell = new MiddleShell();
    const recorder = { put() {}, tileCourse: (frame, row) => shell.tileCourse(frame, row) };
    for (const spec of formSpecs(h.type,h.form,h.tone,h.metal)) buildHouse(recorder,spec);
    traditional.set(key, shell);
  }
  return traditional.get(key);
}

// Reuse the tile-strip recorder's seeded colors and sampled normals independently for each roof slope.
export function roofCourseSurface(plane, matrix) {
  const shell=new MiddleShell(), corners=[];
  const transformed=new THREE.Matrix4().multiplyMatrices(matrix,plane.frame);
  for (const row of plane.courses) shell.tileCourse(plane.frame,row);
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
  for (const row of plane.courses) {
    x0=Math.min(x0,row.tiles[0].x0); x1=Math.max(x1,row.tiles.at(-1).x1);
    z0=Math.min(z0,row.zc-TILE.l/2); z1=Math.max(z1,row.zc+TILE.l/2);
  }
  for(const x of [x0,x1]) for(const z of [z0,z1]) for(const y of [-.04,.09])
    corners.push(new THREE.Vector3(x,y,z).applyMatrix4(transformed));
  const center=new THREE.Vector3((x0+x1)/2,0,(z0+z1)/2).applyMatrix4(transformed);
  const normal=new THREE.Vector3(0,1,0).transformDirection(transformed);
  return {shell,matrix,corners,center,normal};
}

// Bake only the original outward face of an interior clad piece. The shader still receives each
// board's original tilted normal and seeded/tinted color. Trim, openings and outer rows stay solid.
export function boardFrontSurface(part, band) {
  const shell=new MiddleShell(), corners=[], center=new THREE.Vector3(), normal=new THREE.Vector3();
  const sum=new THREE.Vector3(), tint=new THREE.Color(), bounds=new THREE.Box3();
  const finish=[], grain=[], local=[], foot=[];
  for(let i=band.start;i<band.start+band.size;i++) {
    M.fromArray(part.m,i*16); M3.getNormalMatrix(M); tint.fromArray(part.c,i*3);
    const m=M.elements, sx=Math.hypot(m[0],m[1],m[2]), sy=Math.hypot(m[4],m[5],m[6]), sz=Math.hypot(m[8],m[9],m[10]), longest=Math.max(sx,sy,sz);
    const k=i*4, [bevel,wood,mottle,scale]=part.pw.subarray(k,k+4), metre=part.house?.[k+3] || 1;
    const fract=x=>x-Math.floor(x), bx=Math.min(bevel/sx,.28), by=Math.min(bevel/sy,.28);
    const at=shell.pos.length/3;
    for(const [x,y] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]) {
      const tx=x-Math.sign(x)*bx, ty=y-Math.sign(y)*by;
      shell.vertex(tx,ty,.5,0,0,1,M,tint,x+.5,y+.5,SKIN.none);
      const a=tx*sx/metre+fract(m[12]*7.13)*40,b=ty*sy/metre+fract(m[13]*7.13)*40,c=.5*sz/metre+fract(m[14]*7.13)*40;
      local.push(a,b,c); grain.push(a*(sx>=longest-.0001?1.4:34),b*(sy>=longest-.0001?1.4:34),c*(sz>=longest-.0001?1.4:34));
      finish.push(part.pm[k],wood,mottle,scale);
      foot.push(part.house?.[k]??0,part.house?.[k+1]??0,part.house?.[k+2]??0,metre);
    }
    shell.indices.push(at,at+1,at+2,at,at+2,at+3);
    normal.add(sum.set(0,0,1).applyNormalMatrix(M3));
    for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]) bounds.expandByPoint(sum.set(x,y,z).applyMatrix4(M));
  }
  bounds.getCenter(center); normal.normalize();
  const {min,max}=bounds;
  for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]) corners.push(new THREE.Vector3(x,y,z));
  shell.board={finish,grain,local,foot};
  return {shell,matrix:I,corners,center,normal};
}

export class TownCityRecorder extends CityRecorder {
  constructor(shell) { super(); this.middle=shell; }
  put(...args) { super.put(...args); this.middle.add(...args); }
}

// Board fronts use the exact detailed piece finish, including wood grain, sheet roughness and weather.
// Painted metal is dielectric in pieceMaterial (metalness 0); keep that, not a new metal finish.
export function boardMaterial(U, {foot={reach:1.3,dark:.3}}={}) {
  const m=new THREE.MeshStandardMaterial({vertexColors:true,metalness:0});
  m.userData.nearLit='house'; m.userData.kind='house';
  m.onBeforeCompile=sh=>{
    boardNodes(sh,foot);
    sh.uniforms.uRoofSnow=U.uRoofSnow; sh.uniforms.uNearLight=U.uNearLight;
    const vary='varying vec3 vPw, vPwG, vPwWo, vPwM; varying vec4 vPwP; varying float vNearUp;\n';
    sh.vertexShader=`attribute vec4 aBoardFinish,aBoardFoot; attribute vec3 aBoardLocal,aBoardGrain;\n${vary}`+sh.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vPw=aBoardLocal; vPwG=aBoardGrain; vPwP=vec4(0.,aBoardFinish.yzw); vPwM=vec3(aBoardFinish.x,0.,0.);`)
      .replace('#include <project_vertex>',`#include <project_vertex>
        vec3 worldP=(modelMatrix*vec4(transformed,1.)).xyz;
        vNearUp=worldP.y-aBoardFoot.y;
        vPwWo=(worldP-aBoardFoot.xyz)/aBoardFoot.w+vec3(fract(aBoardFoot.x*37.1)*60.,0.,fract(aBoardFoot.z*41.3)*60.);`);
    sh.fragmentShader=`uniform float uRoofSnow,uNearLight;\n${vary}${PIECE_NOISE_GLSL}\n`+sh.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        float pwV=(pwNoise(vPw*vPwP.w)-.5)*vPwP.z+(pwNoise(vPw*vPwP.w*4.3)-.5)*vPwP.z*.5;
        pwV+=(pwNoise(vPwG)-.5)*vPwP.y+(pwNoise(vPwG*2.7)-.5)*vPwP.y*.6;
        diffuseColor.rgb*=1.+pwV;`)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=vPwM.x;')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${PIECE_WEATHER_GLSL}
        {float up=inverseTransformDirection(normal,viewMatrix).y; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,.97),.9*min(1.,uRoofSnow*1.35)*smoothstep(.55,.85,up));}`)
      .replace('#include <aomap_fragment>',`{float nearFoot=1.-${foot.dark.toFixed(3)}*uNearLight*(1.-smoothstep(0.,${foot.reach.toFixed(4)},vNearUp));
        reflectedLight.indirectDiffuse*=nearFoot; reflectedLight.directDiffuse*=mix(1.,nearFoot,.6);}
        #include <aomap_fragment>`);
  };
  m.customProgramCacheKey=()=> 'town-board-front';
  return m;
}

export function middleMaterial(U, tileColors = null) {
  const m=new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.82 });
  m.userData.nearLit='house'; m.userData.kind='house';
  m.onBeforeCompile=sh=>{
    middleNodes(sh,tileColors);
    sh.uniforms.uRoofSnow=U.uRoofSnow; sh.uniforms.uTileColors={value:tileColors};
    sh.vertexShader='attribute vec2 aSkin; attribute vec2 aCourse; varying vec2 vSkin, vMetric; flat out ivec2 vCourse;\n'+sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkin=aSkin; vMetric=uv; vCourse=ivec2(round(aCourse));');
    sh.fragmentShader=`uniform float uRoofSnow; uniform sampler2D uTileColors; varying vec2 vSkin,vMetric; flat in ivec2 vCourse;
float seamMid(float q) { return (1.-smoothstep(.015,.1,min(fract(q),1.-fract(q))))*(1.-smoothstep(.35,.8,fwidth(q))); }
vec2 roofCourseNormal(float u) { vec2 n[6]=vec2[6](${tileLUT}); float k=clamp(u,0.,1.)*5.; int i=min(4,int(k)); return mix(n[i],n[i+1],k-float(i)); }
`+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float pane = vSkin.x;
if(pane>.5 && pane<1.5) diffuseColor.rgb *= 1.-.16*seamMid(vMetric.x/.42);
else if(pane>1.5 && pane<2.5) diffuseColor.rgb *= 1.-.22*seamMid(vMetric.y/.135);
else if(pane>2.5 && pane<3.5) { float row=floor(vMetric.y/.1); diffuseColor.rgb*=1.-.11*(seamMid(vMetric.y/.1)+seamMid(vMetric.x/.3+.5*mod(row,2.))); }
else if(pane>4.5) { int stepX=clamp(int(floor(vMetric.x*float(vCourse.y))),0,vCourse.y-1); int i=vCourse.x+stepX; int w=textureSize(uTileColors,0).x; diffuseColor.rgb *= texelFetch(uTileColors,ivec2(i%w,i/w),0).rgb; }
else if(pane>3.5) { float q=vMetric.x/.28; diffuseColor.rgb *= (1.+.12*cos(q*6.283185)*(1.-smoothstep(.25,.7,fwidth(q))))*(1.-.14*seamMid(vMetric.y/.23)); }
`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vSkin.x > 4.5) roughnessFactor = .64;').replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
// Differentiate before the material branch, so quads cutting a course boundary still get valid derivatives.
vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
vec2 ux = dFdx(vMetric), uy = dFdy(vMetric);
if (vSkin.x > 4.5) {
  float count = float(vCourse.y), q = vMetric.x*count;
  float dw = (abs(ux.x)+abs(uy.x))*count;
  vec2 n = roofCourseNormal(fract(q));
  vec3 t = px*uy.y-py*ux.y;
  float det = ux.x*uy.y-ux.y*uy.x;
  if (dot(t,t)>1e-14 && abs(det)>1e-10) normal=normalize(normal*n.y+normalize(t)*sign(det)*n.x*(1.-smoothstep(.45,1.1,dw)));
}
// The same frost response as piece-material. Physical snow is still the original pieces.
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,.97), .9*min(1.,uRoofSnow*1.35)*smoothstep(.55,.85,inverseTransformDirection(normal,viewMatrix).y));`);
  };
  m.customProgramCacheKey=()=> 'town-middle-shell';
  return m;
}

// Static shared vertices, one index run per lot. Changing representation submits only drawn lots' triangles.
export function middleMesh(entries, sphere, material, makeMaterial = null) {
  const geo=new THREE.BufferGeometry(), pos=[], n=[], c=[], u=[], skin=[], ix=[], rows=[], course=[], colors=[];
  const board={finish:[],grain:[],local:[],foot:[]};
  for(const {shell:s,matrix,lot,tint=[1,1,1]} of entries) {
    if(!s.indices.length) continue;
    const base=pos.length/3, start=ix.length;
    M3.getNormalMatrix(matrix);
    for(let i=0;i<s.pos.length;i+=3) {
      V.fromArray(s.pos,i).applyMatrix4(matrix); N.fromArray(s.norm,i).applyNormalMatrix(M3);
      pos.push(V.x,V.y,V.z); n.push(N.x,N.y,N.z); c.push(s.rgb[i]*tint[0],s.rgb[i+1]*tint[1],s.rgb[i+2]*tint[2]);
    }
    for(const v of s.uv) u.push(v); for(const v of s.skin) skin.push(v);
    if(s.board) for(const key in board) for(const value of s.board[key]) board[key].push(value);
    for(let i=0;i<s.course.length;i+=2) course.push(s.course[i]+colors.length/4,s.course[i+1]);
    for(let i=0;i<s.palette.length;i+=4) colors.push(s.palette[i],s.palette[i+1],s.palette[i+2],1);
    for(const i of s.indices) ix.push(i+base);
    rows.push({lot,start,size:ix.length-start});
  }
  if(!rows.length) { geo.dispose(); return null; }
  for(const [key,v,d] of [['position',pos,3],['normal',n,3],['color',c,3],['uv',u,2],['aSkin',skin,2],['aCourse',course,2]]) geo.setAttribute(key,new THREE.Float32BufferAttribute(v,d));
  if(board.finish.length) for(const [name,v,d] of [['aBoardFinish',board.finish,4],['aBoardFoot',board.foot,4],['aBoardLocal',board.local,3],['aBoardGrain',board.grain,3]]) geo.setAttribute(name,new THREE.Float32BufferAttribute(v,d));
  const index=(pos.length/3>65535 ? new THREE.Uint32BufferAttribute(ix,1) : new THREE.Uint16BufferAttribute(ix,1)).setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(index); geo.boundingSphere=sphere;
  let palette=null;
  if (colors.length && makeMaterial) {
    const width=256, height=Math.ceil(colors.length/(4*width)), data=new Float32Array(4*width*height);
    data.set(colors); palette=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
    palette.needsUpdate=true; material=makeMaterial(palette);
  }
  const mesh=new THREE.Mesh(geo,material); mesh.receiveShadow=true; mesh.userData.kind='house';
  const select=lotRuns(rows,[index]);
  return {mesh,palette,select(active) { const count=select(active); if(count!==null) { mesh.visible=count>0; geo.setDrawRange(0,count); } }};
}
