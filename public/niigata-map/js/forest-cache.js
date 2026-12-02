import * as THREE from 'three';
import { NATURE_SPECS } from './nature-species.js';
import { optionalBake, unpackArray } from './baked-data.js';
import { fetchResource, resourceFailure, withDeadline } from './resource-loader.js';
export const FOREST_BOUNDS = [137.55,140.25,36.68,38.63]; // east to 140.25: the Aizu basin (user 11-13)
export const forestBakeMode = new URLSearchParams(location.search).has('bakeForest');
let layout=null, atlases=null;
export const cachedForest = () => layout;
export const cachedAtlases = () => atlases;
export function releaseForestLayout(){layout=null;}
export async function loadForestCache(){
 if(forestBakeMode || new URLSearchParams(location.search).has('bakeTerrain'))return;
 let atlasRequests;
 layout=await optionalBake('data/forest-layout.json',async d=>{
  if(d.version!==3||JSON.stringify(d.bounds)!==JSON.stringify(FOREST_BOUNDS)||!Number.isInteger(d.count)||d.count<0||d.count>1e6)throw Error('Invalid forest cache');
  if(!Array.isArray(d.atlases)||d.atlases.length!==NATURE_SPECS.length||d.atlases.some((a,i)=>a.file!==NATURE_SPECS[i].file))throw Error('Forest atlas selection changed');
  if(!Array.isArray(d.ranges)||d.ranges.length!==11||d.ranges.some(r=>r.length!==2||!r.every(Number.isFinite)||r[1]<=r[0]))throw Error('Invalid tree quantization');
  atlasRequests=d.atlases.map(a=>Promise.allSettled(['colour','normal'].map(kind=>
   fetchResource(`assets/forest-atlas/${a.file}-${kind}.png`,{type:'buffer',optional:true}))));
  const [packed,rocks,woods]=await Promise.all([unpackArray(d.trees,Uint16Array,d.count*11),unpackArray(d.rocks,Float32Array,d.rockCount*6),unpackArray(d.woods,Uint8Array,d.width*d.height*4)]);
  const trees=new Float32Array(packed.length);
  for(let i=0;i<packed.length;i++){const range=d.ranges[i%11];trees[i]=range[0]+(range[1]-range[0])*packed[i]/65535;}
  if(trees.some(v=>!Number.isFinite(v))||rocks.some(v=>!Number.isFinite(v)))throw Error('Invalid cached tree position');
  return {...d,trees,rocks,woods};
 });
 if(!layout)return;
 const made=[];
 try{
  const results=await Promise.allSettled(layout.atlases.map(async (a,index)=>{
   const pair=await Promise.allSettled((await atlasRequests[index]).map(async result=>{
    const bytes=result.status==='fulfilled'?result.value:null;
    if(!bytes)throw Error('Tree atlas unavailable');
    const image=await withDeadline(()=>createImageBitmap(new Blob([bytes]),{colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'none'}));
    if(image.width!==576||image.height!==576){image.close();throw Error('Unexpected tree atlas dimensions');}
    const t=new THREE.Texture(image);t.colorSpace=THREE.NoColorSpace;t.flipY=false;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;made.push(t);return t;
   }));
   if(pair.some(r=>r.status==='rejected'))throw Error('Tree atlas pair unavailable');
   const textures=pair.map(r=>r.value);
   return {colour:textures[0],normal:textures[1],centre:new THREE.Vector3(...a.centre),radius:a.radius,sprites:a.sprites,offline:true};
  }));
  if(results.some(r=>r.status==='rejected'))throw Error('Tree atlas set unavailable');
  atlases=results.map(r=>r.value);
 }catch(e){made.forEach(t=>{t.dispose();t.image.close();});atlases=null;resourceFailure('data/forest-layout.json',e);}
}
