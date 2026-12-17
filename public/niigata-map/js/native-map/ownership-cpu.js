import { NATIVE_MAP_REQUESTED } from './registry.js';

export const NATIVE_OWNERSHIP_CPU=NATIVE_MAP_REQUESTED&&new URLSearchParams(globalThis.location?.search||'').get('nativemapcpu')==='1';

export function sameFrameUniform(a,b){
  for(let i=0;i<a.length;i++)if(!Object.is(a[i],b[i]))return false;
  return true;
}

export function newForestShadowMemo(matrix){return {matrix:matrix.clone(),revision:-1,system:null,reversed:false};}
export function refreshForestShadow(memo,matrix,revision,system,reversed,publish){
  if(memo.revision===revision&&memo.system===system&&memo.reversed===reversed&&memo.matrix.equals(matrix))return false;
  publish();
  memo.matrix.copy(matrix);memo.revision=revision;memo.system=system;memo.reversed=reversed;
  return true;
}
