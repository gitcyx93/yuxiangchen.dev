import {houseInstanceMatrix} from './map-material-nodes.js';
import {houseNodeShareEnabled} from './webgpu-house-node-sharing.js';

const params=new Map([['frontage','frontageNodes'],['village','villagePropNodes'],['pine','pineNodes']]);
// These producer-owned meshes have no private material hook or colour buffer
// to rebind. Do this before setFade; other producers keep their old path.
export function stageTileObjectFade(mesh,renderer,kind,search=globalThis.location?.search){
  const param=params.get(kind),m=mesh.material;
  if(!param||!mesh.isInstancedMesh||!renderer.backend?.isWebGPUBackend||!houseNodeShareEnabled(search)||
      new URLSearchParams(search).get(param)==='off'||!m?.isMeshStandardMaterial||m.isNodeMaterial||m.transparent||
      m.alphaTest>0||m.alphaMap||m.clippingPlanes?.length||mesh.instanceColor||mesh.userData.hole)return false;
  mesh.userData.tileObjectFade=kind;
  if(!mesh.instanceMatrix.isStorageInstancedBufferAttribute){
    mesh.instanceMatrix=houseInstanceMatrix(renderer,mesh.instanceMatrix.array);
  }
  mesh.instanceMatrix.needsUpdate=true;
  return true;
}
