import * as T from 'three';
import {createHouse,HOUSE_BOUNDS} from './buildings.js';
import {createTree} from './vegetation.js';
import {createMeadow,heightAt as oldHeight} from './meadow.js';
import {addSurfaceDetail} from './surface-detail.js';

export const HOUSE_LAYOUT=[{variant:'stoneTall',x:-2,z:-4,seed:7},{variant:'cottage',x:-7,z:2,seed:19},{variant:'timber',x:5,z:-2,seed:42},{variant:'cottage',x:7,z:5,seed:29}];
const TREES=[[-11,-1,6.6,'blossom',11],[-12,5,6.1,'broadleaf',27],[-10,10,5.5,'broadleaf',38],[11,-1,6.8,'blossom',72],[12,7,6,'broadleaf',91],[6,-8,5.7,'broadleaf',14],[-7,-9,7,'broadleaf',89],[-1,-11,6.5,'blossom',24],[10,-10,7,'broadleaf',40],[-14,-10,7.5,'broadleaf',66]];

// Bilinear terrain cache: hundreds of thousands of grass/leaf anchors must not each resample the DEM.
export function cachedSurface(sample){const n=81,a=new Float32Array(n*n),lo=-20,step=.5;for(let z=0;z<n;z++)for(let x=0;x<n;x++)a[z*n+x]=sample(lo+x*step,lo+z*step);return(x,z)=>{const u=T.MathUtils.clamp((x-lo)/step,0,n-1.001),v=T.MathUtils.clamp((z-lo)/step,0,n-1.001),i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j;return T.MathUtils.lerp(T.MathUtils.lerp(a[j*n+i],a[j*n+i+1],f),T.MathUtils.lerp(a[(j+1)*n+i],a[(j+1)*n+i+1],f),g);};}
export function conformMeadow(group,surface){const m=new T.Matrix4();group.traverse(o=>{if(!o.isMesh)return;if(o.isInstancedMesh){for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);const x=m.elements[12],z=m.elements[14];m.elements[13]+=surface(x,z)-oldHeight(x,z)+.025;o.setMatrixAt(i,m);}o.instanceMatrix.needsUpdate=true;o.computeBoundingBox();o.computeBoundingSphere();}else{const g=o.geometry.clone(),p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,p.getY(i)+surface(x,z)-oldHeight(x,z)+.025);}p.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();o.geometry=g;}});}
export function cloneMaterials(group){const cache=new Map();group.traverse(o=>{if(!o.isMesh)return;const clone=m=>{if(!cache.has(m))cache.set(m,m.clone());return cache.get(m);};o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);});}
export function buildPatch(sampleSurface=()=>0){
 const surface=cachedSurface(sampleSurface),near=new T.Group();near.name='cozy-near-mother';
 const exclusions=HOUSE_LAYOUT.map(p=>{const b=HOUSE_BOUNDS[p.variant];return{x:p.x+(b.min.x+b.max.x)/2,z:p.z+(b.min.z+b.max.z)/2,halfWidth:b.width/2+.13,halfDepth:b.depth/2+.13};});
 const meadow=createMeadow({seed:38,exclusions});conformMeadow(meadow,surface);meadow.userData.cozyKind='meadow';near.add(meadow);
 for(const p of HOUSE_LAYOUT){const house=createHouse(p),b=HOUSE_BOUNDS[p.variant];const heights=[surface(p.x+b.min.x,p.z+b.min.z),surface(p.x+b.min.x,p.z+b.max.z),surface(p.x+b.max.x,p.z+b.min.z),surface(p.x+b.max.x,p.z+b.max.z)];const y=Math.max(...heights);house.position.set(p.x,y,p.z);house.userData.cozyKind='house';house.userData.anchor=[p.x,p.z];near.add(house);
  const h=y-Math.min(...heights)+.05;const base=new T.Mesh(new T.BoxGeometry(b.width*.80,h,b.depth*.82),new T.MeshStandardMaterial({color:0x777d70,roughness:.95}));base.position.set(p.x+(b.min.x+b.max.x)/2,y-h/2,p.z+(b.min.z+b.max.z)/2);base.castShadow=base.receiveShadow=true;base.name='terrain-foundation';near.add(base);}
 for(const [x,z,height,species,seed] of TREES){const tree=createTree({height,species,seed});tree.position.set(x,surface(x,z),z);tree.userData.cozyKind='tree';tree.userData.anchor=[x,z];near.add(tree);}
 cloneMaterials(near);addSurfaceDetail(near);return{near,exclusions};
}

function selectInstances(o,stride){const count=Math.ceil(o.count/stride),m=new T.InstancedMesh(o.geometry,o.material,count),matrix=new T.Matrix4(),c=new T.Color();for(let i=0;i<count;i++){const j=i*stride;o.getMatrixAt(j,matrix);m.setMatrixAt(i,matrix);if(o.instanceColor){o.getColorAt(j,c);m.setColorAt(i,c);}}m.name=o.name;m.position.copy(o.position);m.quaternion.copy(o.quaternion);m.scale.copy(o.scale);m.castShadow=o.castShadow;m.receiveShadow=o.receiveShadow;m.userData={...o.userData};m.computeBoundingBox();m.computeBoundingSphere();return m;}
// The original leaves are each 12 vertices (4 stations x 3). Keep their original positions,
// but collapse the folded rib to two triangles. No second random tree is generated.
function flatLeaves(g){const pos=g.attributes.position,col=g.attributes.color;if(pos.count%12)return g;const p=[],c=[],indices=[];for(let base=0;base<pos.count;base+=12){const start=p.length/3;for(const k of [1,3,10,5]){const i=base+k;p.push(pos.getX(i),pos.getY(i),pos.getZ(i));if(col)c.push(col.getX(i),col.getY(i),col.getZ(i));}indices.push(start,start+1,start+2,start,start+2,start+3);}const out=new T.BufferGeometry();out.setAttribute('position',new T.Float32BufferAttribute(p,3));if(c.length)out.setAttribute('color',new T.Float32BufferAttribute(c,3));out.setIndex(indices);out.computeVertexNormals();out.computeBoundingSphere();return out;}
export function deriveMid(near){const mid=near.clone(true);mid.name='cozy-mid-derived';cloneMaterials(mid);const replacements=[];mid.traverse(o=>{if(!o.isMesh)return;
 if(o.isInstancedMesh){if(o.name.includes('-stone-instances')||o.name.includes('-roofTile-instances'))o.geometry=new T.BoxGeometry(1,1,1);const n=o.name;const stride=n.includes('short-grass')?12:n.includes('grass-clump')?5:n.includes('wildflower')?3:n.includes('shrub-leav')||n.includes('fern-leaf')?3:1;if(stride>1)replacements.push([o,selectInstances(o,stride)]);}
 else if(o.name==='leaf-clusters')o.geometry=flatLeaves(o.geometry);
 });for(const [o,m]of replacements){o.parent.add(m);o.removeFromParent();}return mid;}
export function geometryBudget(group){let triangles=0,draws=0;group.traverse(o=>{if(!o.isMesh)return;draws++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);});return{triangles:Math.round(triangles),draws};}
