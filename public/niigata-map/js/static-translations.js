import { InstancedMesh, Matrix4 } from 'three';

// Only for an explicitly static, opaque cohort: same geometry, material,
// parent, layers and shadow flags. Keep translation separate from vertices
// so colour and depth both use the stock Three instance transform.
export function staticTranslations(geometry,material,positions,{name='',castShadow=false,receiveShadow=false}={}){
  const mesh=new InstancedMesh(geometry,material,positions.length),matrix=new Matrix4();
  for(let i=0;i<positions.length;i++){
    const [x,y,z]=positions[i];mesh.setMatrixAt(i,matrix.makeTranslation(x,y,z));
  }
  mesh.name=name;mesh.castShadow=castShadow;mesh.receiveShadow=receiveShadow;
  mesh.computeBoundingSphere();
  return mesh;
}
