// Only the identity-transformed, non-casting, ground-conforming lawn/paving produced by layGround.
// No generic registration by display name. Every draw keeps its OWN vertex buffers/vertex count.
import { Matrix4, Object3D } from 'three';
const identity=new Matrix4();
export function siteTile(mesh,root,grids){
  const g=mesh.geometry,m=mesh.material;if(!g||!m?.isMeshStandardMaterial||!m.vertexColors||!m.alphaHash||!m.polygonOffset||m.transparent)return null;
  const fields=Object.entries(g.attributes).sort(([a],[b])=>a.localeCompare(b));
  if(fields.map(([k])=>k).join(',')!=='color,normal,position'||fields.some(([k,a])=>a.itemSize!==(k==='color'?4:3)||a.count!==g.attributes.position.count||!(a.array instanceof Float32Array)||a.normalized||a.isInterleavedBufferAttribute))return null;
  let grid=grids.get(m);const t={mesh,geo:g,root,material:m,fields,versions:fields.map(([,a])=>a.version),grid,layer:'places',firstColour:true};
  if(!grid){grid=t.grid={anchor:t};grids.set(m,grid);}return t;
}
export function siteIntact(t,scene){const m=t.mesh,g=t.geo;return m.parent===t.root&&t.root.parent===scene&&m.geometry===g&&m.material===t.material&&m.type==='Mesh'&&!m.castShadow&&m.receiveShadow&&m.count===1&&m.matrixWorld.equals(identity)&&
  !m.morphTargetInfluences&&!m.occlusionTest&&m.onBeforeRender===Object3D.prototype.onBeforeRender&&m.onAfterRender===Object3D.prototype.onAfterRender&&
  !g.index&&!g.indirect&&!g.groups.length&&g.drawRange.start===0&&g.drawRange.count===Infinity&&Object.keys(g.attributes).length===t.fields.length&&t.fields.every(([k,a],i)=>g.attributes[k]===a&&a.version===t.versions[i]);}
