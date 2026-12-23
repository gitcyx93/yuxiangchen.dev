import {BufferAttribute,Material,Mesh,MeshStandardMaterial,Object3D} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Only the plain, procedural parts explicitly authored by traffic.js. Keep
// named assembly groups, custom glass/tints, and transparent wakes as-is.
export function batchTrafficParts(root,authored){
  const parents=[];root.traverse(o=>{if(o.isGroup)parents.push(o);});
  let sources=0,batches=0;
  for(const parent of parents){
    const groups=new Map();
    for(const mesh of parent.children){
      if(!authored.has(mesh)||mesh.name||mesh.children.length||!mesh.visible)continue;
      const m=mesh.material,g=mesh.geometry;
      if(m.visible===false||m.transparent||m.opacity!==1||m.vertexColors||m.side!==0||m.shadowSide!==null||
          !m.flatShading||m.emissive.getHex()!==0||m.onBeforeCompile!==Material.prototype.onBeforeCompile||
          mesh.customDepthMaterial||mesh.onBeforeRender!==Object3D.prototype.onBeforeRender||mesh.onBeforeShadow!==Object3D.prototype.onBeforeShadow||
          g.drawRange.start!==0||g.drawRange.count!==Infinity||!g.attributes.normal)continue;
      const key=[m.roughness,m.metalness,mesh.castShadow,mesh.receiveShadow,mesh.layers.mask,mesh.renderOrder].join('/');
      let rows=groups.get(key);if(!rows)groups.set(key,rows=[]);rows.push(mesh);
    }
    for(const rows of groups.values()){
      if(rows.length<2)continue;
      const geos=[];
      for(const mesh of rows){
        mesh.updateMatrix();
        if(!(mesh.matrix.determinant()>0))break;
        const source=mesh.geometry,g=source.index?source.toNonIndexed():source.clone();
        g.clearGroups();
        for(const name of Object.keys(g.attributes))if(name!=='position'&&name!=='normal')g.deleteAttribute(name);
        g.applyMatrix4(mesh.matrix);
        const color=new Float32Array(g.attributes.position.count*3),c=mesh.material.color;
        for(let i=0;i<color.length;i+=3){color[i]=c.r;color[i+1]=c.g;color[i+2]=c.b;}
        g.setAttribute('color',new BufferAttribute(color,3));geos.push(g);
      }
      const geometry=geos.length===rows.length?mergeGeometries(geos):null;
      for(const g of geos)g.dispose();
      if(!geometry)continue;
      const first=rows[0],m=first.material;
      const material=new MeshStandardMaterial({color:0xffffff,roughness:m.roughness,metalness:m.metalness,flatShading:true,vertexColors:true});
      const mesh=new Mesh(geometry,material);mesh.name='traffic-rigid-batch';
      mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;mesh.layers.mask=first.layers.mask;mesh.renderOrder=first.renderOrder;
      mesh.matrixAutoUpdate=false;parent.add(mesh);parent.remove(...rows);
      sources+=rows.length;batches++;
    }
  }
  return {sources,batches};
}
