// A seated wayside Jizō, palms together, eyes lowered. +z faces the pilgrim.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial, seasonColor } from '../core/look.js';

export function stoneJizo(ctx,{height=.98}={}) {
  const r=rng(ctx.seed), parts=[],C=ctx.look.colors,A=ctx.look.albedo;
  const skin=new THREE.Color(r.pick(C.stone)).multiplyScalar(.92), moss=new THREE.Color(seasonColor(C.moss,ctx.season));
  const dark=skin.clone().multiplyScalar(.59),robe=skin.clone().multiplyScalar(.85),bib=new THREE.Color(...A.red);
  function add(geo,color) {const g=geo.index?geo.toNonIndexed():geo, rgb=[];for(let i=0;i<g.attributes.position.count;i++)rgb.push(...color.toArray());
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));g.deleteAttribute('uv');parts.push(g);}
  function egg(x,y,z,w,h,d,col,rz=0) {add(new THREE.SphereGeometry(1,18,12).scale(w,h,d).rotateZ(rz).translate(x,y,z),col);}
  function turned(points,depth,col) {add(new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)),24).scale(1,1,depth),col);}
  function line(points,width,col) {const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));add(new THREE.TubeGeometry(curve,9,width,6,false),col);}
  const foot=skin.clone().lerp(moss,.29), shoulder=r.jit(.012);
  turned([[.02,.012],[.295,.012],[.319,.041],[.299,.12],[.261,.149],[.02,.149]],r.range(.74,.85),foot);
  egg(0,.23,0,.264,.125,.207,robe); // the fold of the legs under the robe
  turned([[.22,.21],[.244,.25],[.224,.365],[.197,.49],[.184,.567],[.115,.623],[.076,.634]],.79,robe);
  for(const side of [-1,1]) {
    egg(side*.136,.432,.04,.078,.158,.087,robe,-side*.15);
    line([[side*.218,.26,.103],[side*.173,.31,.137],[side*.143,.38,.132]],.009,skin);
  }
  egg(shoulder,.756,.003,.168,.182,.153,skin);
  for(const side of [-1,1]){
    egg(shoulder+side*.155,.726,0,.031,.055,.036,skin,side*.11);
    line([[shoulder+side*.099,.769,.123],[shoulder+side*.068,.759,.146],[shoulder+side*.035,.766,.151]],.006,dark);
  }
  egg(shoulder,.734,.148,.026,.026,.025,skin);
  line([[shoulder-.034,.701,.144],[shoulder,.696,.150],[shoulder+.034,.701,.144]],.0045,dark);
  // Cloth collar and folded apron follow the chest. Irregular lower scallops instead of a flat red box.
  turned([[.117,.587],[.130,.597],[.115,.626],[.104,.632]],.90,bib);
  const cloth=[],cols=18,rows=7;
  function knot(i,j){const t=i/cols*2-1,v=j/rows,theta=t*(1.20-.19*v),length=(.142-.047*t*t+.007*Math.cos(t*13))*v;
    const rad=.116+.082*v+.006*Math.cos(t*15)*v;return [Math.sin(theta)*rad,.614-length,.014+Math.cos(theta)*rad*.87];}
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)cloth.push(...knot(i,j),...knot(i+1,j+1),...knot(i+1,j),...knot(i,j),...knot(i,j+1),...knot(i+1,j+1));
  const apron=new THREE.BufferGeometry();apron.setAttribute('position',new THREE.Float32BufferAttribute(cloth,3));apron.computeVertexNormals();add(apron,bib);
  for(const side of [-1,1]) {line([[side*.165,.424,.102],[side*.094,.403,.153],[side*.043,.451,.174]],.040,robe);
    egg(side*.023,.478,.181,.027,.057,.032,skin,-side*.12);}
  const mesh=new THREE.Mesh(mergeGeometries(parts),assetMaterial(ctx,{albedo:true,roughness:.94}));mesh.castShadow=mesh.receiveShadow=true;
  mesh.geometry.scale(height/.94,height/.94,height/.94);mesh.position.y=ctx.heightAt(0,0);mesh.scale.setScalar(ctx.unit);return mesh;
}
defineAsset({name:'stone-jizo',label:'红围兜石地藏',params:{height:{label:'像高（米）',min:.55,max:1.4,step:.05,value:.98}},budget:{triangles:8500},build:(p,c)=>stoneJizo(c,p)});
