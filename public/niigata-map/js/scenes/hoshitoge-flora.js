// Planting adapter for this hillside only. Geometry, organ colours, snow and wind stay in the library.
import * as THREE from 'three';
import { buildAsset, makeContext } from '../assets/index.js';
import { WIND } from '../season-blend.js';
import { riceSpray, sprayCount } from './hoshitoge-rice.js';

const TILE = 18, STEP = .34, UP = new THREE.Vector3(0, 1, 0);
export function fieldKind(s, underRoof) {
  if (s.r > 178 || s.road < 1.75 || s.kind === 4 || s.kind === 6 || underRoof) return null;
  if (!s.kind) return s.f < .665 ? 'paddies' : null;
  return 'grass';
}

// Subpixel rice resolves into the floor, but hills can still be distinguished after individual blades
// disappear. Filter the two planting axes independently so there is no moiré along a grazing bank.
export function paddyPigment(mesh, kinds) {
  const amount={value:1}, pitch=TILE / Math.round(TILE / STEP);
  mesh.geometry.setAttribute('aPlanted',new THREE.Uint8BufferAttribute(kinds.map(k=>k===0?1:0),1));
  mesh.material.onBeforeCompile=s=>{
    s.uniforms.uCropMark=amount;
    s.hoshitogeNodes?.paddyPigment(s, pitch);
    s.vertexShader='attribute float aPlanted; varying vec3 vCrop;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vCrop=vec3(position.xz,aPlanted);');
    s.fragmentShader='varying vec3 vCrop; uniform float uCropMark;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 row=vCrop.xy/${pitch}; row.y-=.7/${pitch}*sin(vCrop.x*.046+row.y*.003);
      vec2 mark=cos(row*6.28318)*(1.-smoothstep(vec2(.18),vec2(.85),fwidth(row)));
      // The far sprays now supply the canopy highlights above the water. What shows between them
      // is the shaded bed, not a second bright rice canopy. Leave the near planted rows unchanged.
      vec2 footprint=fwidth(row);
      float rootShade=.51*smoothstep(.20,.74,max(footprint.x,footprint.y));
      diffuseColor.rgb*=1.+uCropMark*vCrop.z*(.23*mark.y+.10*mark.x-rootShade);
    `);
  };
  mesh.material.customProgramCacheKey=()=> 'hoshi-planted-floor'; return amount;
}

// Meshes built by these tree assets own their companion depth material via the surface's dispose event.
// Leaf masks/dye textures are library singletons; disposing a season must not invalidate another tree's atlas.
function releaseWood(group) {
  if (!group) return;
  const geometries = new Set(), materials = new Set();
  group.traverse(o => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry) geometries.add(o.geometry);
    if (o.material) materials.add(o.material);
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  group.removeFromParent(); group.clear();
}

export async function buildFlora({ cells, siteAt, ground, houses, yard, hash, season, gain, rest, resources }) {
  const root = new THREE.Group(), ever = new THREE.Group(); root.name = '星峠植被'; root.add(ever);
  const snow = { value: 0 }, wind = { ...WIND, time: {value:0} };
  const ctx = (seed, heightAt = ground) => makeContext({ seed, season, heightAt, gain, wind, snow });
  const asset = (id, params, seed, surface) => buildAsset(id, params, ctx(seed, surface)).object;
  const put = (parent, id, params, seed, x, z) => {
    const y = ground(x,z), o = asset(id, params, seed, (dx,dz) => ground(x+dx,z+dz)-y);
    o.position.set(x,y,z); parent.add(o);
  };
  const tiles = [], materials = {}, plants = ['grass','yardGrass','paddies']; let wood;
  // Register ownership before yielding: aborting the build must also release detached seasonal subtrees.
  resources.own(root, { onDispose() {
    releaseWood(wood); releaseWood(ever); root.removeFromParent();
    for (const {mesh,far} of tiles) for (const m of far?[mesh,far]:[mesh]) { m.geometry.dispose(); m.dispose(); }
    for (const m of Object.values(materials)) m.dispose(); root.clear();
  } });
  const roofs = houses.map(h => ({...h, c:Math.cos(h.ry), s:Math.sin(h.ry)}));
  const roofAt = (x,z) => roofs.some(h => { const dx=x-h.x, dz=z-h.z;
    return Math.abs(h.c*dx-h.s*dz)<h.w+.45 && Math.abs(h.s*dx+h.c*dz)<h.d+.45; });
  const stock = id => {
    const o=asset(id==='yardGrass'?'grass':id,{plantingStock:true},17);
    if(id!=='yardGrass')return o;
    // Short, compact tufts on ochre earth. Don't squeeze each leaf into a pale subpixel hair:
    // widen each left/right row around its midrib without changing its height or root position.
    const p=o.geometry.attributes.position, c=o.geometry.attributes.color;
    for(let i=0;i<p.count;i+=2){
      const dx=(p.getX(i+1)-p.getX(i))*.95, dz=(p.getZ(i+1)-p.getZ(i))*.95;
      p.setXYZ(i,p.getX(i)-dx,p.getY(i),p.getZ(i)-dz);
      p.setXYZ(i+1,p.getX(i+1)+dx,p.getY(i+1),p.getZ(i+1)+dz);
    }
    if(season==='spring'||season==='summer')for(let i=0;i<c.count;i++)c.setXYZ(i,c.getX(i)*.29,c.getY(i)*.72,c.getZ(i)*.50);
    o.material.roughness=1; return o;
  };
  let stocks = Object.fromEntries(plants.map(id=>[id,stock(id)]));
  for (const id of plants) materials[id] = stocks[id].material;
  function tileGeometry(src, slope) {
    // The ribbon attributes/index are shared across all tiles. Only ground slope and planting matrices differ.
    const g = new THREE.BufferGeometry(); g.setIndex(src.index);
    for (const [k,a] of Object.entries(src.attributes)) g.setAttribute(k,a);
    g.setAttribute('aGroundSlope',slope); return g;
  }
  sizeStock(stocks.paddies);
  let sprayStock=riceSpray(stocks.paddies.geometry,season);
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), scale = new THREE.Vector3(), pos = new THREE.Vector3();
  const per = Math.round(TILE / STEP), pitch = TILE / per;
  for (let iz=-10; iz<10; iz++) for (let ix=-10; ix<10; ix++) {
    await rest();
    const cx=(ix+.5)*TILE, cz=(iz+.5)*TILE;
    if (Math.hypot(cx,cz)>178+TILE*.71) continue;
    const slots = {grass:[], yardGrass:[], paddies:[]};
    for (let j=0;j<per;j++) for(let i=0;i<per;i++) {
      const col=ix*per+i, row=iz*per+j, rank=hash(col,row), turn=hash(col+731,row-181);
      // Rows gently follow the hillside. Keep consecutive stations legible instead of jittering every hill.
      const x=(col+.5+(turn-.5)*.22)*pitch, z=(row+.5+(rank-.5)*.19)*pitch+.7*Math.sin(x*.046+row*.003);
      const s=siteAt(x,z), home=Math.hypot(x-yard.x,z-yard.z)<22;
      const id=fieldKind(s,home && roofAt(x,z));
      // The worked yard is packed earth, with small islands of short grass nearer the margin.
      if (!id || (s.kind===5 && (Math.hypot(x-yard.x,z-yard.z)<8 || rank>.35 || Math.sin(x*1.17)+Math.sin(z*.85)<.25))) continue;
      const inYard=s.kind===5, quadrant=(col&1)+2*(row&1);
      const sample=id==='paddies' && quadrant===Math.floor(4*hash(col>>1,(row>>1)+819));
      const size=inYard?.26+.12*turn:id==='grass'?(s.kind===1?.32:.45)*(.6+1.15*rank**2):.87+.23*rank;
      const shade=sample ? (.63+.52*hash(s.level,37))*(.65+.70*rank) : 1;
      slots[inYard?'yardGrass':id].push({x,z,rank:hash(col-99,row+141),turn,size,sample,shade});
    }
    for (const id of plants) {
      const spots=slots[id], n=spots.length; if(!n)continue;
      spots.sort((a,b)=>a.rank-b.rank); // every prefix is an even, stable subsample (no moving random mask)
      const slopes=new THREE.InstancedBufferAttribute(new Float32Array(n*2),2);
      const mesh=new THREE.InstancedMesh(tileGeometry(stocks[id].geometry,slopes), materials[id], n);
      mesh.name=id==='paddies'?'梯田稻株':'田埂草丛'; mesh.userData.planting=id; mesh.receiveShadow=true;
      mesh.visible=false; // don't submit sub-metre foliage to the scene's initial overhead collision scan
      const ranks=[];
      for(let i=0;i<n;i++) {
        const {x,z,turn,size,sample}=spots[i], y=ground(x,z), w=id==='yardGrass'?.51+.15*turn:(id==='grass'?.78:1.02)+.36*turn;
        if(sample)ranks.push(i);
        matrix.compose(pos.set(x,y+(id==='paddies'?.025:-.014),z), q.setFromAxisAngle(UP,turn*2*Math.PI),scale.set(w,size,w)); mesh.setMatrixAt(i,matrix);
        slopes.setXY(i,(ground(x+.25,z)-ground(x-.25,z))*2,(ground(x,z+.25)-ground(x,z-.25))*2);
      }
      mesh.computeBoundingSphere(); mesh.boundingSphere.radius+=1; root.add(mesh);
      let far, farSlope;
      if(ranks.length) {
        ranks.reverse();farSlope=new THREE.InstancedBufferAttribute(new Float32Array(ranks.length*2),2);
        far=new THREE.InstancedMesh(tileGeometry(sprayStock,farSlope),materials.paddies,ranks.length);
        far.name='远稻叶束';far.visible=false;far.receiveShadow=true;
        const tint=new THREE.Color();
        ranks.forEach((j,i)=>{mesh.getMatrixAt(j,matrix);far.setMatrixAt(i,matrix);farSlope.setXY(i,slopes.getX(j),slopes.getY(j));
          far.setColorAt(i,tint.setScalar(spots[j].shade));});
        far.boundingSphere=mesh.boundingSphere.clone(); root.add(far);
      }
      tiles.push({mesh,id,n,slopes,far,farSlope,ranks:Uint16Array.from(ranks)});
    }
  }
  // Put the seasonal plant height in the prototype; don't touch a million planting matrices each season.
  function sizeStock(o) { const sy=o.scale.y; if(sy===1)return;
    o.geometry.scale(1,sy,1); const a=o.geometry.getAttribute('aSway'); for(let i=0;i<a.count;i++)a.setX(i,a.getX(i)*sy); }

  const groves=new Map(), orchard=[], cedars=[], bamboo=[];
  for(const {list} of cells.values()) for(const p of list) {
    if(p.kind==='sugi') cedars.push(p);
    else if(Math.hypot(p.x-yard.x,p.z-yard.z)<21) orchard.push(p);
    else if(p.noNear && hash(p.x,p.z)>.965) bamboo.push(p);
    else {
      const sector=Math.floor((Math.atan2(p.z,p.x)+Math.PI)*6/Math.PI);
      if(!groves.has(sector))groves.set(sector,[]); groves.get(sector).push(p);
    }
  }
  // Keep the original cedar positions/heights. Reuse two complete specimens rather than generating a new
  // needle mesh per trunk. Their spread is large, so split the instances by quadrant for frustum culling.
  for(let v=0;v<2;v++) {
    await rest(); const src=asset('sugi',{height:12},41+v,()=>0);
    for(let side=0;side<4;side++) {
      const rows=cedars.filter((p,i)=>i%2===v && ((p.x<0?1:0)+(p.z<0?2:0))===side);
      if(!rows.length)continue;
      for(const part of src.children) {
        const m=new THREE.InstancedMesh(part.geometry,part.material,rows.length); m.customDepthMaterial=part.customDepthMaterial;
        rows.forEach((p,i)=>m.setMatrixAt(i,matrix.makeRotationY(hash(p.x,p.z)*6.28).scale(scale.setScalar(p.h/12)).setPosition(p.x,ground(p.x,p.z),p.z)));
        m.name='日本杉：'+part.name; m.castShadow=m.receiveShadow=true; m.computeBoundingSphere(); ever.add(m);
      }
    }
  }
  for(const [i,p] of bamboo.entries()) { await rest(); put(ever,'bamboo-grove',{count:5,height:9,spread:1.8},81+i,p.x,p.z); }
  function growWood() {
    wood=new THREE.Group(); wood.name='四季杂木林'; root.add(wood);
    for(const [s,ps] of groves) for(let i=0;i<ps.length;i+=40) {
      const stems=ps.slice(i,i+40); wood.add(asset('oak-copse',{trees:stems.length,stems},441+17*s+i));
    }
    // The old layout sometimes rejects every broadleaf on the compacted yard. Plant two just outside it.
    const border=orchard.length>=2?orchard:[...orchard,{x:yard.x-16,z:yard.z+5,h:5.3},{x:yard.x-9,z:yard.z-12,h:4.6}];
    // The persimmons are tree-round's, planted as a grove (flora/tree-grove.js) so a far one keeps its sprays (b5-scenetrees)
    const kaki=border.filter((p,i)=>!(i%2)).map(p=>({x:p.x,z:p.z,y:ground(p.x,p.z),h:p.h,kind:'kaki'}));
    if(kaki.length) wood.add(asset('tree-grove',{stems:kaki,variants:2},141));
    for(const [i,p] of border.entries()) if(i%2) put(wood,'ume',{},141+i,p.x,p.z);
  }
  growWood();
  const eye=new THREE.Vector3();
  function prepareDraw(camera, pixels) {
    root.worldToLocal(eye.copy(camera.position)); const focal=.5*pixels*camera.projectionMatrix.elements[5];
    for(const {mesh,id,n,far,ranks} of tiles) {
      const b=mesh.boundingSphere, distance=Math.max(1,eye.distanceTo(b.center)-b.radius);
      // Keep full blades when resolved. Distant grass hands off to terrain; rice first hands its
      // above-water highlights to coarse sprays drawn at a subset of the same root positions.
      const px=focal*(id==='paddies'?.024:.032)/distance, t=THREE.MathUtils.smoothstep(px,.12,.85);
      mesh.count=Math.floor(n*t*t); mesh.visible=mesh.count>0 && (id!=='paddies'||season!=='winter');
      if(far){far.count=sprayCount(ranks,mesh.count); far.visible=far.count>0 && season!=='winter';}
    }
  }
  return {root,wind,snow,prepareDraw, setSeason(next) {
    season=next; releaseWood(wood); growWood();
    stocks=Object.fromEntries(plants.map(id=>[id,stock(id)])); sizeStock(stocks.paddies);
    sprayStock=riceSpray(stocks.paddies.geometry,season);
    for(const {mesh,id,slopes,far,farSlope} of tiles) {
      mesh.geometry.dispose(); mesh.geometry=tileGeometry(stocks[id].geometry,slopes); mesh.visible=id!=='paddies'||season!=='winter';
      if(far){far.geometry.dispose();far.geometry=tileGeometry(sprayStock,farSlope);far.visible=false;}
    }
    for(const id of plants)stocks[id].material.dispose();
    return wood; // reapply the mounted scene's render layer and metre-space material transform immediately
  } };
}
